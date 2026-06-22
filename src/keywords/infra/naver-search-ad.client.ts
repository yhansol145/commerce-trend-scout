import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac } from 'crypto';

const BASE_URL = 'https://api.naver.com';
const KEYWORDS_TOOL_PATH = '/keywordstool';

/** keywordstool 한 행: 연관 키워드 + 월간 검색량 */
export interface RelatedKeyword {
  keyword: string;
  monthlySearchVolume: number; // PC + 모바일 합산
}

/**
 * 네이버 검색광고 API. /keywordstool 로 시드 키워드의 연관 키워드와
 * 월간 검색량(=수요)을 가져온다. 한 번에 hintKeywords 최대 5개.
 *
 * 인증: HMAC-SHA256 서명 (X-Timestamp / X-API-KEY / X-Customer / X-Signature)
 * 키가 없으면 결정적 mock 데이터를 반환해 로컬에서 바로 돌려볼 수 있게 한다.
 */
@Injectable()
export class NaverSearchAdClient {
  private readonly logger = new Logger(NaverSearchAdClient.name);
  private readonly apiKey?: string;
  private readonly secretKey?: string;
  private readonly customerId?: string;

  constructor(config: ConfigService) {
    this.apiKey = config.get<string>('NAVER_SEARCHAD_API_KEY');
    this.secretKey = config.get<string>('NAVER_SEARCHAD_SECRET_KEY');
    this.customerId = config.get<string>('NAVER_SEARCHAD_CUSTOMER_ID');
  }

  get isLive(): boolean {
    return Boolean(this.apiKey && this.secretKey && this.customerId);
  }

  /** hintKeywords(최대 5개)의 연관 키워드 + 월간 검색량 */
  async fetchRelatedKeywords(hintKeywords: string[]): Promise<RelatedKeyword[]> {
    if (!this.isLive) {
      return this.mock(hintKeywords);
    }

    const timestamp = String(Date.now());
    const signature = this.sign(timestamp, 'GET', KEYWORDS_TOOL_PATH);
    const query = new URLSearchParams({
      hintKeywords: hintKeywords.join(','),
      showDetail: '1',
    });

    const res = await fetch(`${BASE_URL}${KEYWORDS_TOOL_PATH}?${query}`, {
      method: 'GET',
      headers: {
        'X-Timestamp': timestamp,
        'X-API-KEY': this.apiKey!,
        'X-Customer': this.customerId!,
        'X-Signature': signature,
      },
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`SearchAd API ${res.status}: ${body}`);
    }

    const data = (await res.json()) as { keywordList?: RawKeywordRow[] };
    return (data.keywordList ?? []).map((row) => ({
      keyword: row.relKeyword,
      monthlySearchVolume:
        this.toCount(row.monthlyPcQcCnt) + this.toCount(row.monthlyMobileQcCnt),
    }));
  }

  /** "< 10" 같은 문자열도 안전하게 숫자로 변환 */
  private toCount(v: number | string | undefined): number {
    if (typeof v === 'number') return v;
    if (typeof v === 'string') {
      const n = parseInt(v.replace(/[^0-9]/g, ''), 10);
      return Number.isNaN(n) ? 0 : n;
    }
    return 0;
  }

  private sign(timestamp: string, method: string, path: string): string {
    const message = `${timestamp}.${method}.${path}`;
    return createHmac('sha256', this.secretKey!).update(message).digest('base64');
  }

  /** 키워드 문자열에서 결정적 의사난수를 만들어 그럴듯한 mock 검색량 생성 */
  private mock(hintKeywords: string[]): RelatedKeyword[] {
    this.logger.warn('검색광고 API 키 없음 → mock 데이터 사용');
    const result: RelatedKeyword[] = [];
    for (const hint of hintKeywords) {
      // 시드 자체 + 연관 키워드 2개를 흉내
      for (const suffix of ['', ' 추천', ' 가성비']) {
        const keyword = `${hint}${suffix}`;
        result.push({
          keyword,
          monthlySearchVolume: 500 + (hashString(keyword) % 20000),
        });
      }
    }
    return result;
  }
}

interface RawKeywordRow {
  relKeyword: string;
  monthlyPcQcCnt: number | string;
  monthlyMobileQcCnt: number | string;
}

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}
