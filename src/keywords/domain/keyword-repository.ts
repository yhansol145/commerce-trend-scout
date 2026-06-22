import { KeywordStat } from './keyword-stat';

/**
 * 키워드 통계 저장소 추상화.
 * 지금은 인메모리 구현을 쓰지만, 나중에 Supabase/Postgres 구현으로
 * 이 토큰에 바인딩된 provider만 교체하면 된다. (DB 후순위 전략)
 */
export const KEYWORD_REPOSITORY = Symbol('KEYWORD_REPOSITORY');

export interface KeywordRepository {
  /** 수집한 통계들을 (같은 keyword+date면 덮어쓰며) 저장 */
  saveMany(stats: KeywordStat[]): Promise<void>;

  /** 특정 날짜의 모든 통계 */
  findByDate(date: string): Promise<KeywordStat[]>;

  /** 한 키워드의 시계열 (수집일 오름차순) */
  findByKeyword(keyword: string): Promise<KeywordStat[]>;

  /** 저장된 전체 통계 */
  findAll(): Promise<KeywordStat[]>;
}
