import { Injectable } from '@nestjs/common';
import { KeywordRepository } from '../domain/keyword-repository';
import { KeywordStat } from '../domain/keyword-stat';

/**
 * 프로세스 메모리에만 저장하는 임시 구현. (DB 후순위)
 * 키는 `${keyword}__${collectedDate}` — 같은 날 같은 키워드는 최신값으로 덮어쓴다.
 */
@Injectable()
export class InMemoryKeywordRepository implements KeywordRepository {
  private readonly store = new Map<string, KeywordStat>();

  private key(keyword: string, date: string): string {
    return `${keyword}__${date}`;
  }

  async saveMany(stats: KeywordStat[]): Promise<void> {
    for (const stat of stats) {
      this.store.set(this.key(stat.keyword, stat.collectedDate), stat);
    }
  }

  async findByDate(date: string): Promise<KeywordStat[]> {
    return [...this.store.values()].filter((s) => s.collectedDate === date);
  }

  async findByKeyword(keyword: string): Promise<KeywordStat[]> {
    return [...this.store.values()]
      .filter((s) => s.keyword === keyword)
      .sort((a, b) => a.collectedDate.localeCompare(b.collectedDate));
  }

  async findAll(): Promise<KeywordStat[]> {
    return [...this.store.values()];
  }
}
