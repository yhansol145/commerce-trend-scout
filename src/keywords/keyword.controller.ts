import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { CronAuthGuard } from '../common/cron-auth.guard';
import { KeywordAnalysisService } from './application/keyword-analysis.service';
import { KeywordCollectorService } from './application/keyword-collector.service';

@Controller('keywords')
export class KeywordController {
  constructor(
    private readonly collector: KeywordCollectorService,
    private readonly analysis: KeywordAnalysisService,
  ) {}

  /**
   * 수집 트리거. 외부 cron이 호출하는 엔드포인트 (X-Cron-Token 인증).
   * body.seeds 가 있으면 해당 시드만, 없으면 설정된 SEED_KEYWORDS 전체.
   */
  @Post('collect')
  @UseGuards(CronAuthGuard)
  async collect(@Body() body: { seeds?: string[] }) {
    return this.collector.collect(body?.seeds?.length ? body.seeds : undefined);
  }

  /** 수집된 날짜 목록 (날짜 선택기용) */
  @Get('dates')
  async dates() {
    return { dates: await this.analysis.availableDates() };
  }

  /** 대시보드 종합 데이터 (요약 + 전일 대비 + 등급 분류 목록) */
  @Get('overview')
  async overview(@Query('date') date?: string) {
    return this.analysis.overview(date);
  }

  /** 꿀 키워드 (기본: 최신 수집일, ?date=YYYY-MM-DD 로 특정일) */
  @Get('honey')
  async honey(@Query('date') date?: string) {
    const items = await this.analysis.honeyKeywords(date);
    return { criteria: this.analysis.getCriteria(), count: items.length, items };
  }

  /** 한 키워드의 일별 시계열 */
  @Get('trend/:keyword')
  async trend(@Param('keyword') keyword: string) {
    return { keyword, points: await this.analysis.trend(keyword) };
  }
}
