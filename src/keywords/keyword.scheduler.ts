import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { KeywordCollectorService } from './application/keyword-collector.service';

/**
 * 내장 스케줄러. cron-job.org 외부 웹훅 대신 앱 안에서 매일 수집을 돈다.
 * (상시 호스팅 환경 기준. Vercel 서버리스로 가면 이 스케줄러 대신
 *  외부 cron이 POST /keywords/collect 를 때리는 방식으로 바꾸면 된다.)
 */
@Injectable()
export class KeywordScheduler {
  private readonly logger = new Logger(KeywordScheduler.name);

  constructor(private readonly collector: KeywordCollectorService) {}

  // 매일 새벽 4시 (검색량 지표가 일 단위로 갱신되는 점 고려)
  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async daily() {
    this.logger.log('일일 키워드 수집 시작');
    try {
      const result = await this.collector.collect();
      this.logger.log(`일일 수집 완료: ${result.collected}건`);
    } catch (err) {
      this.logger.error('일일 수집 실패', err as Error);
    }
  }
}
