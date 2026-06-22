import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  KEYWORD_REPOSITORY,
  KeywordRepository,
} from '../domain/keyword-repository';
import { isExcludedKeyword } from '../domain/keyword-filter';
import { calcCompetitionStrength, KeywordStat } from '../domain/keyword-stat';
import { NaverSearchAdClient } from '../infra/naver-search-ad.client';
import { NaverShoppingClient } from '../infra/naver-shopping.client';

/** keywordstool 한 번에 hintKeywords 최대 5개 */
const HINT_CHUNK_SIZE = 5;
/** 쇼핑 API 동시 호출 수 (네이버 쇼핑 속도 제한 회피 위해 낮게) */
const SHOPPING_CONCURRENCY = 2;

/** 상품이 아닌 키워드 제외 기본 패턴 (장소·여행·서비스·정보성) */
const DEFAULT_EXCLUDE_PATTERNS =
  '맛집,가볼만한곳,가볼만한,여행,여행지,관광,명소,날씨,데이트,축제,펜션,글램핑,캠핑장,야영장,오토캠핑장,대여,렌트,렌탈,예약,후기,코스,노선,시간표,근처,주변,지도,분양,청약,채용,뜻,무료,다운로드';

export interface CollectResult {
  collectedDate: string;
  collected: number;
  excluded: number;
  live: { searchAd: boolean; shopping: boolean };
}

@Injectable()
export class KeywordCollectorService {
  private readonly logger = new Logger(KeywordCollectorService.name);
  private readonly seedKeywords: string[];
  /** 이 검색량 미만이면 쇼핑 조회를 건너뛴다 (수요가 적어 소싱 가치 낮음) */
  private readonly enrichMinSearchVolume: number;
  /** 한 번의 수집에서 쇼핑 API로 조회할 최대 키워드 수 */
  private readonly maxKeywordsPerCollect: number;
  /** 상품이 아닌 키워드 제외 패턴 (부분 문자열) */
  private readonly excludePatterns: string[];

  constructor(
    private readonly searchAd: NaverSearchAdClient,
    private readonly shopping: NaverShoppingClient,
    private readonly config: ConfigService,
    @Inject(KEYWORD_REPOSITORY)
    private readonly repo: KeywordRepository,
  ) {
    this.seedKeywords = (config.get<string>('SEED_KEYWORDS') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    this.enrichMinSearchVolume = Number(
      config.get('ENRICH_MIN_SEARCH_VOLUME', 1000),
    );
    this.maxKeywordsPerCollect = Number(
      config.get('MAX_KEYWORDS_PER_COLLECT', 100),
    );
    this.excludePatterns = (
      config.get<string>('EXCLUDE_KEYWORD_PATTERNS') ?? DEFAULT_EXCLUDE_PATTERNS
    )
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  /**
   * 시드 키워드 → 연관 키워드(+검색량) → 상품 수 → 경쟁강도 계산 → 저장.
   * keywordstool은 5개씩 청크로 끊어 호출한다.
   */
  async collect(seeds: string[] = this.seedKeywords): Promise<CollectResult> {
    const now = new Date();
    const collectedDate = toDateString(now);
    const collectedAt = now.toISOString();

    // 1) 연관 키워드 + 검색량 (수요) — 5개씩 청크
    const related = new Map<string, number>(); // keyword -> 검색량
    for (const chunk of chunked(seeds, HINT_CHUNK_SIZE)) {
      const rows = await this.searchAd.fetchRelatedKeywords(chunk);
      for (const row of rows) {
        // 같은 키워드가 여러 시드에서 나오면 최대 검색량 유지
        const prev = related.get(row.keyword) ?? 0;
        related.set(row.keyword, Math.max(prev, row.monthlySearchVolume));
      }
    }
    this.logger.log(`연관 키워드 ${related.size}개 수집 (시드 ${seeds.length}개)`);

    // 1-a) 상품이 아닌 키워드(장소·여행·서비스·정보성) 제외 — 쇼핑 조회 전에 걸러 API도 아낀다.
    const beforeExclude = related.size;
    for (const keyword of [...related.keys()]) {
      if (isExcludedKeyword(keyword, this.excludePatterns)) related.delete(keyword);
    }
    const excluded = beforeExclude - related.size;
    if (excluded > 0) {
      this.logger.log(`제외 패턴으로 ${excluded}개 제거 (남은 ${related.size}개)`);
    }

    // 1-b) 쇼핑 조회 대상 선별: 검색량 하한 이상만, 검색량 높은 순, 상한 개수까지.
    //      (검색광고는 시드당 수백~천 개를 주므로 쇼핑 API 호출량/속도 제어 필수)
    const aboveMin = [...related.entries()].filter(
      ([, vol]) => vol >= this.enrichMinSearchVolume,
    );
    const keywords = aboveMin
      .sort((a, b) => b[1] - a[1])
      .slice(0, this.maxKeywordsPerCollect)
      .map(([keyword]) => keyword);
    this.logger.log(
      `쇼핑 조회 대상 ${keywords.length}개 ` +
        `(검색량 ${this.enrichMinSearchVolume}+ : ${aboveMin.length}개 중 상위 ${this.maxKeywordsPerCollect} / ` +
        `하한 미만 ${related.size - aboveMin.length}개 제외)`,
    );

    // 2) 키워드별 상품 수 (공급) — 동시성 제한.
    //    개별 키워드 실패는 건너뛰고 전체 수집은 계속한다.
    const stats: KeywordStat[] = [];
    let failed = 0;
    await mapWithConcurrency(keywords, SHOPPING_CONCURRENCY, async (keyword) => {
      const monthlySearchVolume = related.get(keyword)!;
      try {
        const productCount = await this.shopping.fetchProductCount(keyword);
        stats.push({
          keyword,
          monthlySearchVolume,
          productCount,
          competitionStrength: calcCompetitionStrength(
            productCount,
            monthlySearchVolume,
          ),
          collectedDate,
          collectedAt,
        });
      } catch (err) {
        failed++;
        this.logger.warn(`상품수 조회 실패, 건너뜀 [${keyword}]: ${(err as Error).message}`);
      }
    });
    if (failed > 0) this.logger.warn(`쇼핑 조회 실패 ${failed}건 (건너뜀)`);

    // 3) 저장
    await this.repo.saveMany(stats);
    this.logger.log(`${collectedDate} 통계 ${stats.length}건 저장 완료`);

    return {
      collectedDate,
      collected: stats.length,
      excluded,
      live: { searchAd: this.searchAd.isLive, shopping: this.shopping.isLive },
    };
  }
}

function toDateString(d: Date): string {
  return d.toISOString().slice(0, 10); // YYYY-MM-DD
}

function chunked<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** 동시 실행 수를 제한하며 비동기 작업을 수행 */
async function mapWithConcurrency<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await fn(items[idx]);
    }
  });
  await Promise.all(workers);
}
