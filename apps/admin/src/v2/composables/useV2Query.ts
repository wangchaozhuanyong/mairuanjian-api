import {
  computed,
  onActivated,
  onScopeDispose,
  reactive,
  readonly,
  ref,
  shallowRef,
  type ComputedRef,
  type Ref
} from 'vue';
import { abortAllV2Requests } from '@/v2/api/requestControl';
import { getV2ModuleDefinition, type V2ModuleKey } from '@/v2/config/modules';
import type { V2QueryTier } from '@/v2/features/feature';

export type { V2QueryTier } from '@/v2/features/feature';

export interface V2QueryContext {
  signal: AbortSignal;
}

export interface UseV2QueryOptions<T> {
  scope: string;
  key: string | (() => string);
  tier: V2QueryTier;
  query: (context: V2QueryContext) => Promise<T>;
}

export interface PrimeV2QueryOptions<T> {
  scope: string;
  key: string | (() => string);
  data: T;
  updatedAt?: number;
}

export interface UseV2QueryResult<T> {
  data: Ref<T | undefined>;
  hasData: ComputedRef<boolean>;
  isInitialLoading: Ref<boolean>;
  isRefreshing: Ref<boolean>;
  error: Ref<unknown>;
  refreshedAt: Ref<number | null>;
  ensureFresh: () => Promise<T | undefined>;
  refresh: () => Promise<T | undefined>;
  cancel: () => void;
}

interface V2QueryEntry<T = unknown> {
  scope: string;
  data?: T;
  hasData: boolean;
  updatedAt: number;
  invalidated: boolean;
  inFlight?: Promise<T>;
  controller?: AbortController;
  listeners: Set<() => void>;
}

const TIER_FRESHNESS_MS: Record<V2QueryTier, number> = {
  critical: 15_000,
  operational: 60_000,
  reference: 5 * 60_000,
  live: 30_000
};

const queryCache = new Map<string, V2QueryEntry>();
const mutableV2QueryActivity = reactive({
  refreshingCount: 0,
  lastErrorAt: null as number | null,
  refreshedAt: null as number | null
});
export const v2QueryActivity = readonly(mutableV2QueryActivity);

function resolveKey(scope: string, key: string | (() => string)) {
  const value = typeof key === 'function' ? key() : key;
  return `${scope}:${value}`;
}

function getEntry<T>(cacheKey: string, scope: string) {
  const existing = queryCache.get(cacheKey) as V2QueryEntry<T> | undefined;
  if (existing) return existing;

  const entry: V2QueryEntry<T> = {
    scope,
    hasData: false,
    updatedAt: 0,
    invalidated: false,
    listeners: new Set()
  };
  queryCache.set(cacheKey, entry);
  return entry;
}

function notify(entry: V2QueryEntry) {
  for (const listener of entry.listeners) listener();
}

function isFresh(entry: V2QueryEntry, tier: V2QueryTier) {
  return (
    entry.hasData && !entry.invalidated && Date.now() - entry.updatedAt < TIER_FRESHNESS_MS[tier]
  );
}

export function useV2Query<T>(options: UseV2QueryOptions<T>): UseV2QueryResult<T> {
  const data = shallowRef<T>();
  const cached = ref(false);
  const isInitialLoading = ref(false);
  const isRefreshing = ref(false);
  const error = shallowRef<unknown>(null);
  const refreshedAt = ref<number | null>(null);
  let subscribedEntry: V2QueryEntry<T> | null = null;

  function syncFromEntry(entry: V2QueryEntry<T>) {
    data.value = entry.data;
    cached.value = entry.hasData;
    refreshedAt.value = entry.updatedAt || null;
  }

  function subscribe(entry: V2QueryEntry<T>) {
    if (subscribedEntry === entry) return;
    subscribedEntry?.listeners.delete(syncCurrentEntry);
    subscribedEntry = entry;
    entry.listeners.add(syncCurrentEntry);
  }

  function syncCurrentEntry() {
    if (subscribedEntry) syncFromEntry(subscribedEntry);
  }

  async function execute(force: boolean) {
    const cacheKey = resolveKey(options.scope, options.key);
    const entry = getEntry<T>(cacheKey, options.scope);
    subscribe(entry);
    syncFromEntry(entry);

    if (!force && isFresh(entry, options.tier)) return entry.data;
    if (entry.inFlight) {
      isInitialLoading.value = !entry.hasData;
      isRefreshing.value = entry.hasData;
      try {
        return await entry.inFlight;
      } finally {
        isInitialLoading.value = false;
        isRefreshing.value = false;
        syncFromEntry(entry);
      }
    }

    error.value = null;
    isInitialLoading.value = !entry.hasData;
    isRefreshing.value = entry.hasData;
    if (entry.hasData) mutableV2QueryActivity.refreshingCount += 1;
    const controller = new AbortController();
    entry.controller = controller;
    entry.inFlight = options.query({ signal: controller.signal });

    try {
      const result = await entry.inFlight;
      if (!controller.signal.aborted) {
        entry.data = result;
        entry.hasData = true;
        entry.updatedAt = Date.now();
        entry.invalidated = false;
        mutableV2QueryActivity.refreshedAt = entry.updatedAt;
        mutableV2QueryActivity.lastErrorAt = null;
        notify(entry);
      }
      return result;
    } catch (caughtError) {
      if (!controller.signal.aborted) {
        error.value = caughtError;
        if (entry.hasData) mutableV2QueryActivity.lastErrorAt = Date.now();
      }
      return entry.data;
    } finally {
      if (entry.controller === controller) {
        entry.controller = undefined;
        entry.inFlight = undefined;
      }
      isInitialLoading.value = false;
      if (isRefreshing.value) {
        mutableV2QueryActivity.refreshingCount = Math.max(
          0,
          mutableV2QueryActivity.refreshingCount - 1
        );
      }
      isRefreshing.value = false;
      syncFromEntry(entry);
    }
  }

  function cancel() {
    subscribedEntry?.controller?.abort();
  }

  onScopeDispose(() => {
    subscribedEntry?.listeners.delete(syncCurrentEntry);
  });

  return {
    data,
    hasData: computed(() => cached.value),
    isInitialLoading,
    isRefreshing,
    error,
    refreshedAt,
    ensureFresh: () => execute(false),
    refresh: () => execute(true),
    cancel
  };
}

export function useV2ActivationRefresh(options: {
  scope: string;
  tier: V2QueryTier;
  load: () => Promise<unknown>;
}) {
  const query = useV2Query({
    scope: options.scope,
    key: 'activation',
    tier: options.tier,
    query: async () => {
      await options.load();
      return true;
    }
  });

  onActivated(() => {
    void query.ensureFresh();
  });

  return {
    hasLoadedOnce: query.hasData,
    isInitialLoading: query.isInitialLoading,
    isRefreshing: query.isRefreshing,
    error: query.error,
    refreshedAt: query.refreshedAt,
    refreshActivationData: query.refresh
  };
}

export function useV2ModuleRefresh(options: {
  moduleKey: V2ModuleKey;
  scope: string;
  load: () => Promise<unknown>;
}) {
  const moduleDefinition = getV2ModuleDefinition(options.moduleKey);
  if (!moduleDefinition) {
    throw new Error(`未配置的 V2 模块：${options.moduleKey}`);
  }
  return useV2ActivationRefresh({
    scope: options.scope,
    tier: moduleDefinition.loadingTier,
    load: options.load
  });
}

export function invalidateV2Queries(scopes: string | string[]) {
  const requestedScopes = new Set(Array.isArray(scopes) ? scopes : [scopes]);
  for (const entry of queryCache.values()) {
    if (!requestedScopes.has(entry.scope)) continue;
    entry.invalidated = true;
    notify(entry);
  }
}

export async function withV2QueryInvalidation<T>(request: Promise<T>, scopes: string | string[]) {
  const result = await request;
  invalidateV2Queries(scopes);
  return result;
}

export async function fetchV2Query<T>(
  options: UseV2QueryOptions<T>,
  controls: { force?: boolean } = {}
) {
  const cacheKey = resolveKey(options.scope, options.key);
  const entry = getEntry<T>(cacheKey, options.scope);
  if (!controls.force && isFresh(entry, options.tier)) return entry.data as T;
  if (entry.inFlight) return entry.inFlight;

  const controller = new AbortController();
  entry.controller = controller;
  entry.inFlight = options.query({ signal: controller.signal });
  try {
    const result = await entry.inFlight;
    if (!controller.signal.aborted) {
      entry.data = result;
      entry.hasData = true;
      entry.updatedAt = Date.now();
      entry.invalidated = false;
      notify(entry);
    }
    return result;
  } finally {
    if (entry.controller === controller) {
      entry.controller = undefined;
      entry.inFlight = undefined;
    }
  }
}

export function primeV2Query<T>(options: PrimeV2QueryOptions<T>) {
  const cacheKey = resolveKey(options.scope, options.key);
  const entry = getEntry<T>(cacheKey, options.scope);
  entry.data = options.data;
  entry.hasData = true;
  entry.updatedAt = options.updatedAt ?? Date.now();
  entry.invalidated = false;
  notify(entry);
}

export function clearV2QueryCache() {
  abortAllV2Requests();
  for (const entry of queryCache.values()) entry.controller?.abort();
  queryCache.clear();
  mutableV2QueryActivity.refreshingCount = 0;
  mutableV2QueryActivity.lastErrorAt = null;
  mutableV2QueryActivity.refreshedAt = null;
}
