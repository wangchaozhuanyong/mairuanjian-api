import { AppleWebCheckWorker } from './apple-web-check.worker';

describe('AppleWebCheckWorker', () => {
  function createWorker(
    fieldEncryptionService: { decrypt?: (value: string) => string | null } = {},
    prisma: Record<string, unknown> = {},
    automationTasksService: Record<string, unknown> = {}
  ) {
    return new AppleWebCheckWorker(
      prisma as never,
      automationTasksService as never,
      fieldEncryptionService as never
    ) as unknown as {
      runTask: (task: { id: string; resultPayload: unknown }) => Promise<void>;
      resolveSignedInStatus: (
        page: { frames: () => Array<{ url: () => string }> },
        pageText: string
      ) =>
        | {
            resultStatus: string;
            taskStatus: string;
            message: string;
          }
        | { manualReason: string };
      isWorkerEnabled: () => boolean;
      shouldRunOnStartup: () => boolean;
      getExecutionPlan: (task: { resultPayload: unknown }) => { appleAccountSignInUrl: string };
      summarizeApplePageResult: (pageText: string, fallback: string, appleId?: string) => string;
      redactAppleUrl: (value: string | null | undefined, appleId?: string) => string | null;
      getManualInput: (task: { inputPayloadEncrypted: string | null }) => {
        inputType: string;
        value: string;
      } | null;
    };
  }

  afterEach(() => {
    delete process.env.APPLE_WEB_CHECK_WORKER_ENABLED;
    delete process.env.APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP;
  });

  it('enables the worker by default unless explicitly disabled', () => {
    const worker = createWorker();

    expect(worker.isWorkerEnabled()).toBe(true);

    process.env.APPLE_WEB_CHECK_WORKER_ENABLED = 'false';
    expect(worker.isWorkerEnabled()).toBe(false);
  });

  it('runs once on startup by default unless explicitly disabled', () => {
    const worker = createWorker();

    expect(worker.shouldRunOnStartup()).toBe(true);

    process.env.APPLE_WEB_CHECK_WORKER_RUN_ON_STARTUP = 'false';
    expect(worker.shouldRunOnStartup()).toBe(false);
  });

  it('classifies Apple wrong-password pages as password_error instead of normal', () => {
    const worker = createWorker();
    const result = worker.resolveSignedInStatus(
      { frames: () => [{ url: () => 'https://account.apple.com/sign-in' }] },
      'your apple account or password was incorrect'
    );

    expect(result).toEqual(
      expect.objectContaining({
        resultStatus: 'password_error',
        taskStatus: 'success'
      })
    );
  });

  it('only marks normal after the Apple account management page is reached', () => {
    const worker = createWorker();
    const result = worker.resolveSignedInStatus(
      { frames: () => [{ url: () => 'https://account.apple.com/account/manage' }] },
      'personal information sign-in and security payment methods devices sign out'
    );

    expect(result).toEqual(
      expect.objectContaining({
        resultStatus: 'normal',
        taskStatus: 'success'
      })
    );
  });

  it('redacts Apple IDs and one-time codes from stored page summaries', () => {
    const worker = createWorker();
    const summary = worker.summarizeApplePageResult(
      'Verification code sent to buyer@example.com. Enter 123456 to continue.',
      'Apple 官网要求验证',
      'buyer@example.com'
    );

    expect(summary).toContain('[apple-id]');
    expect(summary).toContain('[code]');
    expect(summary).not.toContain('buyer@example.com');
    expect(summary).not.toContain('123456');
  });

  it('strips query and hash values from stored Apple page URLs', () => {
    const worker = createWorker();
    const url = worker.redactAppleUrl(
      'https://account.apple.com/sign-in?state=secret#frag',
      'buyer@example.com'
    );

    expect(url).toBe('https://account.apple.com/sign-in');
  });

  it('does not store non-Apple page URLs as Apple page evidence', () => {
    const worker = createWorker();

    expect(worker.redactAppleUrl('https://example.com/sign-in?state=secret')).toBeNull();
  });

  it('rejects execution plans whose sign-in URL is not an Apple official HTTPS page', () => {
    const worker = createWorker();

    expect(() =>
      worker.getExecutionPlan({
        resultPayload: {
          executionPlan: {
            countryCode: 'US',
            accountRegion: 'US',
            exitCountry: 'US',
            appleAccountSignInUrl: 'https://example.com/sign-in'
          }
        }
      })
    ).toThrow('APPLE_WEB_CHECK_SIGN_IN_URL 必须指向 Apple 官方 HTTPS 页面');
  });

  it('ignores expired manual input values', () => {
    const worker = createWorker({
      decrypt: () =>
        JSON.stringify({
          manualInput: {
            inputType: 'verification_code',
            value: '123456',
            expiresAt: '2020-01-01T00:00:00.000Z'
          }
        })
    });

    expect(worker.getManualInput({ inputPayloadEncrypted: 'encrypted' })).toBeNull();
  });

  it('marks locked tasks failed when the worker crashes instead of leaving them running', async () => {
    const writeResult = jest.fn().mockResolvedValue({});
    const worker = createWorker(
      {},
      {
        automationTask: {
          updateMany: jest.fn().mockResolvedValue({ count: 1 })
        }
      },
      {
        writeResult
      }
    );

    await worker.runTask({
      id: '11111111-1111-4111-8111-111111111111',
      resultPayload: null
    });

    expect(writeResult).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
      expect.objectContaining({
        status: 'failed',
        errorCode: 'apple_web_worker_runtime_error',
        resultPayload: expect.objectContaining({
          source: 'apple_web_worker',
          workerStatus: 'failed',
          workerConfigFingerprint: expect.stringMatching(/^sha256:[0-9a-f]{64}$/),
          errorStage: 'worker_runtime'
        })
      })
    );
  });
});
