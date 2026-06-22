# CLAUDE.md

스마트스토어 소싱을 위한 네이버 키워드 수요/공급 분석기.

## 핵심 도메인 개념

- **수요** = 월간 검색량 (네이버 검색광고 API `/keywordstool`)
- **공급** = 등록 상품 수 (네이버 쇼핑 검색 API)
- **경쟁 강도 = 공급 / 수요** — 낮을수록 진입하기 좋은 "꿀 키워드"
- **꿀 키워드** = 검색량 3,000~15,000 & 경쟁강도 ≤ 1.2 (임계값은 `.env`로 조정)

목표: 매일 키워드 통계를 시계열로 쌓아 → 어떤 아이템이 뜨는지 대시보드로 파악 → 스마트스토어 소싱 결정.

## 아키텍처 원칙

레이어드 구조를 지킨다. 의존 방향은 항상 안쪽(domain)으로만.

```
controller / scheduler        ← 진입점 (HTTP, cron)
  → application (service)      ← 유스케이스 (수집, 분석)
    → domain                   ← 순수 로직, 외부 의존 0
    → infra (client, repo)     ← 네이버 API, 저장소 구현
```

- **`domain/`에는 NestJS·HTTP·DB를 import하지 않는다.** 경쟁강도/꿀키워드 판정 같은 순수 함수만. 테스트하기 쉬운 곳.
- **저장소는 인터페이스(`KeywordRepository`)로만 쓴다.** 서비스는 `KEYWORD_REPOSITORY` 토큰으로 주입받는다. 구현 교체는 `keyword.module.ts`의 provider 한 줄만 바꾸면 됨.
- **DB는 후순위.** 지금은 `InMemoryKeywordRepository`. 영속화가 필요해지면 `SupabaseKeywordRepository` 등을 새로 만들어 provider만 교체 (서비스 코드는 안 건드림).

## 외부 API 클라이언트 규칙

- 두 클라이언트(`NaverSearchAdClient`, `NaverShoppingClient`)는 **키가 없으면 결정적 mock 데이터를 반환**한다 (`isLive` getter로 구분). 키 발급 전에도 전 구간이 돌아가야 하므로 이 폴백을 깨지 말 것.
- 검색광고 API는 **HMAC-SHA256 서명** 인증 (`X-Timestamp/X-API-KEY/X-Customer/X-Signature`), 쇼핑 API는 **client id/secret 헤더**. 인증 방식이 다르니 섞지 말 것.
- 검색광고 검색량 필드(`monthlyPcQcCnt` 등)는 `"< 10"` 같은 **문자열로 올 수 있다** → 숫자 변환 시 반드시 방어 (`toCount`).

## 수집 제약 (서버리스 대비)

- `keywordstool`은 **한 번에 hintKeywords 최대 5개** → 시드를 5개씩 청크.
- 쇼핑 API는 키워드마다 호출 → **동시성 제한**(`SHOPPING_CONCURRENCY`)으로 rate-limit/타임아웃 방어.
- 수집 트리거(`POST /keywords/collect`)는 **`X-Cron-Token` 헤더 인증**(`CronAuthGuard`). 토큰 미설정 시 개발 편의로 통과.

## 명령어

```bash
npm install
cp .env.example .env       # 키 없어도 mock으로 동작
npm run start:dev          # watch 모드
npm run build              # 타입체크 + 컴파일
```

## 작업 시 주의

- 날짜 키는 `YYYY-MM-DD`(`collectedDate`)로 통일. 같은 키워드+날짜는 덮어쓴다.
- 임계값·시드·키는 전부 `.env` (`ConfigService`)에서 읽는다. 하드코딩 금지.
- 코드 주석/식별자는 기존 코드 톤(한글 설명 주석 + 영문 식별자)을 따른다.
