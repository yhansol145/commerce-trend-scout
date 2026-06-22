import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  KEYWORD_REPOSITORY,
  KeywordRepository,
} from '../domain/keyword-repository';
import {
  CompetitionGrade,
  gradeCompetition,
  HoneyKeywordCriteria,
  isHoneyKeyword,
  KeywordStat,
} from '../domain/keyword-stat';

export interface OverviewItem extends KeywordStat {
  grade: CompetitionGrade;
}

export interface Overview {
  date: string | null;
  criteria: HoneyKeywordCriteria;
  summary: {
    keywordCount: number;
    honeyCount: number;
    totalSearchVolume: number;
    avgProductCount: number;
    avgCompetition: number;
    /** 전일 대비 증감률(%) — 비교할 이전 수집일이 없으면 null */
    totalSearchVolumeDelta: number | null;
    avgProductCountDelta: number | null;
  };
  /** 검색량 상위 키워드 (차트용) */
  topBySearchVolume: OverviewItem[];
  /** 전체 키워드 (경쟁강도 오름차순) */
  items: OverviewItem[];
}

@Injectable()
export class KeywordAnalysisService {
  private readonly criteria: HoneyKeywordCriteria;

  constructor(
    @Inject(KEYWORD_REPOSITORY)
    private readonly repo: KeywordRepository,
    config: ConfigService,
  ) {
    // ConfigService는 .env 값을 문자열로 주므로 Number로 강제 변환한다.
    this.criteria = {
      minSearchVolume: Number(config.get('HONEY_MIN_SEARCH_VOLUME', 3000)),
      maxSearchVolume: Number(config.get('HONEY_MAX_SEARCH_VOLUME', 15000)),
      maxCompetition: Number(config.get('HONEY_MAX_COMPETITION', 1.2)),
    };
  }

  getCriteria(): HoneyKeywordCriteria {
    return this.criteria;
  }

  /** 특정 날짜(기본: 최신 수집일)의 꿀 키워드를 경쟁강도 오름차순으로 */
  async honeyKeywords(date?: string): Promise<KeywordStat[]> {
    const targetDate = date ?? (await this.latestDate());
    if (!targetDate) return [];
    const stats = await this.repo.findByDate(targetDate);
    return stats
      .filter((s) => isHoneyKeyword(s, this.criteria))
      .sort((a, b) => a.competitionStrength - b.competitionStrength);
  }

  /** 대시보드용 종합 데이터 (요약 + 전일 대비 + 등급 분류 목록) */
  async overview(date?: string): Promise<Overview> {
    const dates = await this.collectedDatesDesc();
    const targetDate = date ?? dates[0] ?? null;

    if (!targetDate) {
      return {
        date: null,
        criteria: this.criteria,
        summary: {
          keywordCount: 0,
          honeyCount: 0,
          totalSearchVolume: 0,
          avgProductCount: 0,
          avgCompetition: 0,
          totalSearchVolumeDelta: null,
          avgProductCountDelta: null,
        },
        topBySearchVolume: [],
        items: [],
      };
    }

    const stats = await this.repo.findByDate(targetDate);
    const items: OverviewItem[] = stats
      .map((s) => ({ ...s, grade: gradeCompetition(s, this.criteria) }))
      .sort((a, b) => a.competitionStrength - b.competitionStrength);

    const totalSearchVolume = sum(stats.map((s) => s.monthlySearchVolume));
    const avgProductCount = avg(stats.map((s) => s.productCount));

    // 전일(직전 수집일) 대비 증감
    const prevDate = dates.find((d) => d < targetDate);
    const prevStats = prevDate ? await this.repo.findByDate(prevDate) : [];
    const prevTotalSearch = sum(prevStats.map((s) => s.monthlySearchVolume));
    const prevAvgProduct = avg(prevStats.map((s) => s.productCount));

    return {
      date: targetDate,
      criteria: this.criteria,
      summary: {
        keywordCount: stats.length,
        honeyCount: stats.filter((s) => isHoneyKeyword(s, this.criteria)).length,
        totalSearchVolume,
        avgProductCount,
        avgCompetition: Number(avg(stats.map((s) => s.competitionStrength)).toFixed(2)),
        totalSearchVolumeDelta: pctDelta(totalSearchVolume, prevTotalSearch),
        avgProductCountDelta: pctDelta(avgProductCount, prevAvgProduct),
      },
      topBySearchVolume: [...items]
        .sort((a, b) => b.monthlySearchVolume - a.monthlySearchVolume)
        .slice(0, 6),
      items,
    };
  }

  /** 수집된 날짜 목록 (최신 먼저) + 각 날짜의 키워드/꿀키워드 수 */
  async availableDates(): Promise<
    { date: string; keywordCount: number; honeyCount: number }[]
  > {
    const all = await this.repo.findAll();
    const byDate = new Map<string, KeywordStat[]>();
    for (const s of all) {
      const arr = byDate.get(s.collectedDate) ?? [];
      arr.push(s);
      byDate.set(s.collectedDate, arr);
    }
    return [...byDate.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, stats]) => ({
        date,
        keywordCount: stats.length,
        honeyCount: stats.filter((s) => isHoneyKeyword(s, this.criteria)).length,
      }));
  }

  /** 한 키워드의 일별 시계열 */
  async trend(keyword: string): Promise<KeywordStat[]> {
    return this.repo.findByKeyword(keyword);
  }

  /** 수집일 내림차순 (최신 먼저) */
  private async collectedDatesDesc(): Promise<string[]> {
    const all = await this.repo.findAll();
    return [...new Set(all.map((s) => s.collectedDate))].sort((a, b) =>
      b.localeCompare(a),
    );
  }

  /** 가장 최근 수집일 */
  private async latestDate(): Promise<string | undefined> {
    return (await this.collectedDatesDesc())[0];
  }
}

function sum(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}

function avg(xs: number[]): number {
  return xs.length ? sum(xs) / xs.length : 0;
}

/** (현재-이전)/이전 백분율. 이전값이 0이거나 없으면 null. */
function pctDelta(current: number, previous: number): number | null {
  if (!previous) return null;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}
