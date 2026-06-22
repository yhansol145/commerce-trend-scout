import { Module } from '@nestjs/common';
import { KeywordAnalysisService } from './application/keyword-analysis.service';
import { KeywordCollectorService } from './application/keyword-collector.service';
import { KEYWORD_REPOSITORY } from './domain/keyword-repository';
import { InMemoryKeywordRepository } from './infra/in-memory-keyword.repository';
import { NaverSearchAdClient } from './infra/naver-search-ad.client';
import { NaverShoppingClient } from './infra/naver-shopping.client';
import { KeywordController } from './keyword.controller';
import { KeywordScheduler } from './keyword.scheduler';

@Module({
  controllers: [KeywordController],
  providers: [
    NaverSearchAdClient,
    NaverShoppingClient,
    KeywordCollectorService,
    KeywordAnalysisService,
    KeywordScheduler,
    // DB 후순위: 저장소 추상화를 인메모리 구현에 바인딩.
    // 나중에 이 한 줄만 SupabaseKeywordRepository 등으로 바꾸면 된다.
    { provide: KEYWORD_REPOSITORY, useClass: InMemoryKeywordRepository },
  ],
})
export class KeywordModule {}
