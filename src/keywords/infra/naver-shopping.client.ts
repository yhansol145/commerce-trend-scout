import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const SHOP_URL = 'https://openapi.naver.com/v1/search/shop.json';

/**
 * 네이버 쇼핑 검색 API. 키워드의 등록 상품 총 수(=공급)를 가져온다.
 * 인증: X-Naver-Client-Id / X-Naver-Client-Secret
 * 키가 없으면 결정적 mock 상품 수를 반환한다.
 */
@Injectable()
export class NaverShoppingClient {
  private readonly logger = new Logger(NaverShoppingClient.name);
  private readonly clientId?: string;
  private readonly clientSecret?: string;

  constructor(config: ConfigService) {
    this.clientId = config.get<string>('NAVER_OPENAPI_CLIENT_ID');
    this.clientSecret = config.get<string>('NAVER_OPENAPI_CLIENT_SECRET');
  }

  get isLive(): boolean {
    return Boolean(this.clientId && this.clientSecret);
  }

  /** 키워드의 등록 상품 총 수. 429(속도 제한)는 백오프 후 재시도. */
  async fetchProductCount(keyword: string, maxRetries = 3): Promise<number> {
    if (!this.isLive) {
      return this.mock(keyword);
    }

    const query = new URLSearchParams({ query: keyword, display: '1' });
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${SHOP_URL}?${query}`, {
        method: 'GET',
        headers: {
          'X-Naver-Client-Id': this.clientId!,
          'X-Naver-Client-Secret': this.clientSecret!,
        },
      });

      if (res.ok) {
        const data = (await res.json()) as { total?: number };
        return data.total ?? 0;
      }

      // 429(속도 제한) / 5xx 는 백오프 후 재시도
      if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
        const waitMs = 400 * Math.pow(2, attempt); // 400, 800, 1600ms
        this.logger.warn(
          `쇼핑 API ${res.status} → ${waitMs}ms 후 재시도 (${attempt + 1}/${maxRetries}) [${keyword}]`,
        );
        await sleep(waitMs);
        continue;
      }

      const body = await res.text();
      throw new Error(`Shopping API ${res.status}: ${body}`);
    }
  }

  private mock(keyword: string): number {
    this.logger.warn('쇼핑 API 키 없음 → mock 데이터 사용');
    return 1000 + (hashString(keyword) % 80000);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}
