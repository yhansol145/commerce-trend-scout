import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

/**
 * 수집 트리거 엔드포인트 보호용 가드.
 * 외부 스케줄러(cron-job.org 등)는 `X-Cron-Token` 헤더에 비밀 토큰을 실어 호출한다.
 * 토큰이 설정돼 있지 않으면(로컬 개발) 통과시킨다.
 */
@Injectable()
export class CronAuthGuard implements CanActivate {
  private readonly logger = new Logger(CronAuthGuard.name);
  private readonly token?: string;

  constructor(config: ConfigService) {
    this.token = config.get<string>('CRON_TRIGGER_TOKEN');
  }

  canActivate(context: ExecutionContext): boolean {
    if (!this.token) {
      this.logger.warn('CRON_TRIGGER_TOKEN 미설정 → 인증 없이 통과 (개발 모드)');
      return true;
    }
    const req = context.switchToHttp().getRequest<Request>();
    const provided = req.header('x-cron-token');
    if (provided !== this.token) {
      throw new UnauthorizedException('유효하지 않은 cron 토큰');
    }
    return true;
  }
}
