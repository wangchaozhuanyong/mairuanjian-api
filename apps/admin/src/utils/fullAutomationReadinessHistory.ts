import type { FullAutomationReadinessRunResult, OpsHealthStatus } from '@/types/system';

const STORAGE_KEY = 'apple-business:last-full-automation-readiness-result';
const MAX_HISTORY_AGE_MS = 24 * 60 * 60 * 1000;
const opsHealthStatuses = new Set<OpsHealthStatus>([
  'normal',
  'warning',
  'error',
  'critical',
  'unknown'
]);

export function loadLastFullAutomationReadinessResult(): FullAutomationReadinessRunResult | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FullAutomationReadinessRunResult>;
    if (!isFullAutomationReadinessRunResult(parsed)) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    if (!isFreshFullAutomationReadinessResult(parsed.finishedAt)) {
      window.localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return {
      ...parsed,
      failedSections: parseFailedSections(parsed.failedSections),
      nextActions: parseStringArray(parsed.nextActions),
      repairSteps: parseRepairSteps(parsed.repairSteps),
      automationEvidenceChecks: parseStatusChecks(parsed.automationEvidenceChecks),
      productionDatabaseChecks: parseStatusChecks(parsed.productionDatabaseChecks),
      appleWebRuntimeChecks: parseStatusChecks(parsed.appleWebRuntimeChecks),
      envPrecedence:
        typeof parsed.envPrecedence === 'string' && parsed.envPrecedence.trim()
          ? parsed.envPrecedence.trim()
          : null,
      envFiles: parseEnvFiles(parsed.envFiles),
      smokeInputDefaultTargetDir:
        typeof parsed.smokeInputDefaultTargetDir === 'string' &&
        parsed.smokeInputDefaultTargetDir.trim()
          ? parsed.smokeInputDefaultTargetDir.trim()
          : null,
      smokeInputFillPlan: parseSmokeInputFillPlan(parsed.smokeInputFillPlan),
      smokeInputChecks: parseSmokeInputChecks(parsed.smokeInputChecks)
    };
  } catch {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // 清理失败不影响页面继续按未运行处理。
    }
    return null;
  }
}

export function saveLastFullAutomationReadinessResult(result: FullAutomationReadinessRunResult) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(result));
  } catch {
    // 浏览器隐私模式或存储满时，不影响门禁真实运行结果展示。
  }
}

function isFreshFullAutomationReadinessResult(finishedAt: string) {
  const timestamp = new Date(finishedAt).getTime();
  if (!Number.isFinite(timestamp)) return false;
  const now = Date.now();
  return timestamp <= now + 5 * 60 * 1000 && now - timestamp <= MAX_HISTORY_AGE_MS;
}

function isFullAutomationReadinessRunResult(
  value: Partial<FullAutomationReadinessRunResult>
): value is FullAutomationReadinessRunResult {
  return (
    typeof value.ok === 'boolean' &&
    typeof value.status === 'string' &&
    (typeof value.exitCode === 'number' || value.exitCode === null) &&
    (typeof value.signal === 'string' || value.signal === null) &&
    typeof value.command === 'string' &&
    Array.isArray(value.args) &&
    typeof value.stdoutTail === 'string' &&
    typeof value.stderrTail === 'string' &&
    typeof value.outputTail === 'string' &&
    typeof value.startedAt === 'string' &&
    typeof value.finishedAt === 'string' &&
    typeof value.latencyMs === 'number' &&
    typeof value.message === 'string'
  );
}

function parseFailedSections(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is { title: string; nextAction: string } =>
      Boolean(
        item &&
        typeof item === 'object' &&
        typeof (item as { title?: unknown }).title === 'string' &&
        typeof (item as { nextAction?: unknown }).nextAction === 'string'
      )
    )
    .map((item) => ({
      title: item.title,
      nextAction: item.nextAction
    }));
}

function parseRepairSteps(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is { status: string; title: string; action: string } =>
      Boolean(
        item &&
        typeof item === 'object' &&
        typeof (item as { status?: unknown }).status === 'string' &&
        typeof (item as { title?: unknown }).title === 'string' &&
        typeof (item as { action?: unknown }).action === 'string'
      )
    )
    .map((item) => ({
      status: item.status,
      title: item.title,
      action: item.action
    }));
}

function parseStatusChecks(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is { key: string; label?: string; status: string; message: string } =>
      Boolean(
        item &&
        typeof item === 'object' &&
        typeof (item as { key?: unknown }).key === 'string' &&
        typeof (item as { status?: unknown }).status === 'string' &&
        typeof (item as { message?: unknown }).message === 'string'
      )
    )
    .map((item) => {
      const status = parseOpsHealthStatus(item.status);
      if (!status) return null;
      return {
        key: item.key,
        label: typeof item.label === 'string' ? item.label : item.key,
        status,
        message: item.message,
        nextActions: parseStringArray((item as { nextActions?: unknown }).nextActions)
      };
    })
    .filter(
      (
        item
      ): item is {
        key: string;
        label: string;
        status: OpsHealthStatus;
        message: string;
        nextActions: string[];
      } => Boolean(item)
    );
}

function parseSmokeInputChecks(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (
        item
      ): item is {
        key: string;
        label?: string;
        status: string;
        message: string;
        path?: string | null;
      } =>
        Boolean(
          item &&
          typeof item === 'object' &&
          typeof (item as { key?: unknown }).key === 'string' &&
          typeof (item as { status?: unknown }).status === 'string' &&
          typeof (item as { message?: unknown }).message === 'string'
        )
    )
    .map((item) => {
      const status = parseOpsHealthStatus(item.status);
      if (!status) return null;
      return {
        key: item.key,
        label: typeof item.label === 'string' ? item.label : item.key,
        status,
        path: typeof item.path === 'string' ? item.path : null,
        message: item.message,
        nextActions: parseStringArray((item as { nextActions?: unknown }).nextActions)
      };
    })
    .filter(
      (
        item
      ): item is {
        key: string;
        label: string;
        status: OpsHealthStatus;
        path: string | null;
        message: string;
        nextActions: string[];
      } => Boolean(item)
    );
}

function parseSmokeInputFillPlan(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (
        item
      ): item is {
        key: string;
        label?: string;
        status: string;
        path?: string | null;
        pathArg?: string | null;
        envKey?: string | null;
        smokeCommand?: string | null;
        guidance?: string;
        placeholderPaths?: unknown;
        missingRequiredPaths?: unknown;
        fullAutoWarnings?: unknown;
      } =>
        Boolean(
          item &&
          typeof item === 'object' &&
          typeof (item as { key?: unknown }).key === 'string' &&
          typeof (item as { status?: unknown }).status === 'string'
        )
    )
    .map((item) => ({
      key: item.key,
      label: typeof item.label === 'string' ? item.label : item.key,
      status: item.status,
      path: typeof item.path === 'string' ? item.path : null,
      pathArg: typeof item.pathArg === 'string' ? item.pathArg : null,
      envKey: typeof item.envKey === 'string' ? item.envKey : null,
      smokeCommand: typeof item.smokeCommand === 'string' ? item.smokeCommand.trim() : null,
      guidance: typeof item.guidance === 'string' ? item.guidance.trim() : '',
      placeholderPaths: parseStringArray(item.placeholderPaths),
      missingRequiredPaths: parseStringArray(item.missingRequiredPaths),
      fullAutoWarnings: parseStringArray(item.fullAutoWarnings)
    }));
}

function parseEnvFiles(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (
        item
      ): item is {
        path: string;
        exists?: unknown;
        keyCount?: unknown;
        appliedCount?: unknown;
        preservedInheritedCount?: unknown;
      } =>
        Boolean(
          item && typeof item === 'object' && typeof (item as { path?: unknown }).path === 'string'
        )
    )
    .map((item) => ({
      path: item.path.trim(),
      exists: item.exists === true,
      keyCount: normalizeCount(item.keyCount),
      appliedCount: normalizeCount(item.appliedCount),
      preservedInheritedCount: normalizeCount(item.preservedInheritedCount)
    }));
}

function normalizeCount(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.trunc(value) : 0;
}

function parseOpsHealthStatus(value: string): OpsHealthStatus | null {
  return opsHealthStatuses.has(value as OpsHealthStatus) ? (value as OpsHealthStatus) : null;
}

function parseStringArray(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && Boolean(item.trim()))
    .map((item) => item.trim());
}
