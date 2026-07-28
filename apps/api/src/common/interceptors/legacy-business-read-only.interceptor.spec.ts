import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { of } from 'rxjs';
import {
  isLegacyBusinessRoute,
  LegacyBusinessReadOnlyException,
  LegacyBusinessReadOnlyInterceptor
} from './legacy-business-read-only.interceptor';

function buildContext(method: string, originalUrl: string) {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ method, originalUrl })
    })
  } as ExecutionContext;
}

describe('LegacyBusinessReadOnlyInterceptor', () => {
  const next = {
    handle: vi.fn(() => of({ ok: true }))
  } as CallHandler;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    '/api/apple/accounts',
    '/api/codes/orders',
    '/api/customers',
    '/api/source-platforms',
    '/api/message-templates',
    '/api/exchange-rates/order-entry-quote'
  ])('recognizes the legacy business route %s', (path) => {
    expect(isLegacyBusinessRoute(path)).toBe(true);
  });

  it.each(['/api/id-business-v2/orders', '/api/users', '/api/attachments', '/api/audit-logs'])(
    'does not classify shared or V2 route %s as legacy',
    (path) => {
      expect(isLegacyBusinessRoute(path)).toBe(false);
    }
  );

  it('allows legacy reads so historical data remains queryable', () => {
    const interceptor = new LegacyBusinessReadOnlyInterceptor(
      new ConfigService({ LEGACY_BUSINESS_READ_ONLY: 'true' })
    );

    expect(interceptor.intercept(buildContext('GET', '/api/apple/accounts'), next)).toBeDefined();
    expect(next.handle).toHaveBeenCalledOnce();
  });

  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])(
    'blocks %s writes to legacy business routes with a truthful 423 response',
    (method) => {
      const interceptor = new LegacyBusinessReadOnlyInterceptor(
        new ConfigService({
          LEGACY_BUSINESS_READ_ONLY: 'true',
          LEGACY_BUSINESS_FROZEN_AT: '2026-07-26T21:45:00.000Z'
        })
      );

      expect(() =>
        interceptor.intercept(buildContext(method, '/api/apple/accounts'), next)
      ).toThrow(LegacyBusinessReadOnlyException);
      expect(next.handle).not.toHaveBeenCalled();
    }
  );

  it('does not block V2 or shared writes', () => {
    const interceptor = new LegacyBusinessReadOnlyInterceptor(
      new ConfigService({ LEGACY_BUSINESS_READ_ONLY: 'true' })
    );

    interceptor.intercept(buildContext('POST', '/api/id-business-v2/orders'), next);
    interceptor.intercept(buildContext('POST', '/api/attachments'), next);

    expect(next.handle).toHaveBeenCalledTimes(2);
  });

  it('supports an explicit rollback switch', () => {
    const interceptor = new LegacyBusinessReadOnlyInterceptor(
      new ConfigService({ LEGACY_BUSINESS_READ_ONLY: 'false' })
    );

    interceptor.intercept(buildContext('POST', '/api/apple/accounts'), next);

    expect(next.handle).toHaveBeenCalledOnce();
  });
});
