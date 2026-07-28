import {
  CallHandler,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  NestInterceptor
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface HttpRequestLike {
  method?: string;
  originalUrl?: string;
  url?: string;
}

const SAFE_HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const LEGACY_BUSINESS_ROUTE_PREFIXES = [
  '/apple',
  '/codes',
  '/customers',
  '/source-platforms',
  '/message-templates',
  '/exchange-rates'
] as const;

function normalizeRequestPath(value: string | undefined) {
  const pathname = new URL(value || '/', 'http://localhost').pathname;
  return pathname.replace(/^\/api(?=\/|$)/, '') || '/';
}

export function isLegacyBusinessRoute(value: string | undefined) {
  const path = normalizeRequestPath(value);
  return LEGACY_BUSINESS_ROUTE_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`)
  );
}

export class LegacyBusinessReadOnlyException extends HttpException {
  constructor(frozenAt?: string) {
    super(
      {
        statusCode: HttpStatus.LOCKED,
        code: 'LEGACY_BUSINESS_READ_ONLY',
        message: '旧业务已冻结为历史只读归档，禁止新增、修改、删除或触发自动任务。',
        frozenAt: frozenAt || null
      },
      HttpStatus.LOCKED
    );
    this.name = 'LEGACY_BUSINESS_READ_ONLY';
  }
}

@Injectable()
export class LegacyBusinessReadOnlyInterceptor implements NestInterceptor {
  constructor(private readonly configService: ConfigService) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest<HttpRequestLike>();
    const enabled = this.configService.get<string>('LEGACY_BUSINESS_READ_ONLY', 'true') === 'true';
    const method = String(request.method || 'GET').toUpperCase();
    const requestUrl = request.originalUrl || request.url;

    if (enabled && !SAFE_HTTP_METHODS.has(method) && isLegacyBusinessRoute(requestUrl)) {
      throw new LegacyBusinessReadOnlyException(
        this.configService.get<string>('LEGACY_BUSINESS_FROZEN_AT', '')
      );
    }

    return next.handle();
  }
}
