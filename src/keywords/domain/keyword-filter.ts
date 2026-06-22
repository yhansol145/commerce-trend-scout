/**
 * 상품이 아닌 키워드(장소·여행·서비스·정보성)를 걸러내기 위한 제외 패턴 매칭.
 *
 * 경쟁강도(공급÷수요) 공식의 한계: "남위례역", "부산글램핑", "캠핑카대여"처럼
 * 팔 수 있는 상품이 아닌 키워드는 등록 상품 수가 적어 가짜 꿀 키워드로 잡힌다.
 * 이를 패턴(부분 문자열)으로 걸러낸다. 완벽하진 않으니 운영하며 패턴을 늘려간다.
 */
export function isExcludedKeyword(keyword: string, patterns: string[]): boolean {
  return patterns.some((p) => p.length > 0 && keyword.includes(p));
}
