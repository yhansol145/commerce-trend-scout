/**
 * 특정 날짜 기준, 한 키워드의 수요/공급 스냅샷.
 * 일별로 누적되어 시계열 분석의 기본 단위가 된다.
 */
export interface KeywordStat {
  /** 키워드 (예: "캠핑의자") */
  keyword: string;
  /** 수요: 월간 검색량 (PC + 모바일) */
  monthlySearchVolume: number;
  /** 공급: 네이버 쇼핑 등록 상품 수 */
  productCount: number;
  /** 경쟁 강도 = 공급 / 수요. 낮을수록 진입하기 좋은 블루오션. */
  competitionStrength: number;
  /** 수집 기준일 (YYYY-MM-DD) — 일별 시계열 키 */
  collectedDate: string;
  /** 수집 시각 (ISO) */
  collectedAt: string;
}

/** 경쟁 강도를 계산한다. 검색량이 0이면 진입 의미가 없으므로 Infinity 처리. */
export function calcCompetitionStrength(
  productCount: number,
  monthlySearchVolume: number,
): number {
  if (monthlySearchVolume <= 0) return Number.POSITIVE_INFINITY;
  return Number((productCount / monthlySearchVolume).toFixed(4));
}

/** 꿀 키워드 판정 기준 */
export interface HoneyKeywordCriteria {
  minSearchVolume: number;
  maxSearchVolume: number;
  maxCompetition: number;
}

/** 수요는 충분하고(검색량 구간 내) 공급은 적은(경쟁강도 낮은) 키워드인가? */
export function isHoneyKeyword(
  stat: KeywordStat,
  c: HoneyKeywordCriteria,
): boolean {
  return (
    stat.monthlySearchVolume >= c.minSearchVolume &&
    stat.monthlySearchVolume <= c.maxSearchVolume &&
    stat.competitionStrength <= c.maxCompetition
  );
}

/** 대시보드 표시용 경쟁 등급 */
export type CompetitionBand =
  | 'opportunity' // 꿀 키워드 (검색량 구간 + 경쟁강도 낮음)
  | 'very-low'
  | 'low'
  | 'moderate'
  | 'high';

export interface CompetitionGrade {
  band: CompetitionBand;
  label: string;
  /** 경쟁 강도 막대 폭 (0~100). 강도가 높을수록 길다. */
  barPercent: number;
}

/** 경쟁 강도를 등급/라벨/막대폭으로 분류한다. */
export function gradeCompetition(
  stat: KeywordStat,
  c: HoneyKeywordCriteria,
): CompetitionGrade {
  const comp = stat.competitionStrength;
  // 막대는 경쟁강도 8을 100%로 보고 환산 (8 이상은 꽉 참)
  const barPercent = Math.min(100, Math.round((comp / 8) * 100));

  if (isHoneyKeyword(stat, c)) {
    return { band: 'opportunity', label: '기회', barPercent };
  }
  if (comp <= 0.5) return { band: 'very-low', label: '매우 낮음', barPercent };
  if (comp <= c.maxCompetition) return { band: 'low', label: '낮음', barPercent };
  if (comp <= 4) return { band: 'moderate', label: '보통', barPercent };
  return { band: 'high', label: '매우 높음', barPercent };
}
