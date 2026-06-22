# commerce-trend-scout

네이버 키워드의 **수요(검색량)** 와 **공급(등록 상품 수)** 을 매일 수집해
경쟁이 적은 "꿀 키워드"를 발굴하는 스마트스토어 소싱 분석기.

> 경쟁 강도 = 등록 상품 수(공급) / 월간 검색량(수요) — 낮을수록 진입하기 좋은 블루오션

## 데이터 흐름

```
시드 키워드
  → 검색광고 API /keywordstool   (연관 키워드 + 월간 검색량 = 수요)
  → 쇼핑 검색 API                 (키워드별 등록 상품 수 = 공급)
  → 경쟁강도 계산 + 꿀 키워드 필터
  → 저장 (시계열 누적)
  → 대시보드 (예정)
```

## 스택

- **NestJS / TypeScript** — 모듈/서비스 구조
- **@nestjs/schedule** — 매일 새벽 4시 자동 수집 (외부 cron 불필요)
- 저장소는 `KeywordRepository` 인터페이스로 추상화 → 지금은 **인메모리**,
나중에 Supabase/Postgres 구현으로 한 줄만 교체 (DB 후순위 전략)

## 실행

```bash
npm install
cp .env.example .env   # API 키 없어도 mock 데이터로 동작
npm run start:dev
```

### API 키 (선택)

`.env`에 키를 채우면 실제 네이버 데이터로 동작한다. 비워두면 mock으로 돈다.

- 검색광고 API: [https://manage.searchad.naver.com](https://manage.searchad.naver.com) (도구 → API 사용 관리)
- 쇼핑 검색 API: [https://developers.naver.com](https://developers.naver.com) (검색 API)

## 엔드포인트


| 메서드    | 경로                                | 설명                                                    |
| ------ | --------------------------------- | ----------------------------------------------------- |
| `POST` | `/keywords/collect`               | 수집 트리거 (`X-Cron-Token` 인증). body `{seeds?: string[]}` |
| `GET`  | `/keywords/honey?date=YYYY-MM-DD` | 꿀 키워드 (기본: 최신 수집일)                                    |
| `GET`  | `/keywords/trend/:keyword`        | 키워드 일별 시계열                                            |


```bash
# 수집
curl -X POST localhost:3000/keywords/collect -H 'Content-Type: application/json' \
  -d '{"seeds":["캠핑의자","강아지간식"]}'
# 꿀 키워드 조회
curl localhost:3000/keywords/honey
```

## 다음 단계

- Supabase(Postgres) repository 구현으로 시계열 영속화
- 검색량 급상승 키워드 탐지
- 대시보드 (Looker Studio 연동 or 자체 프론트)

