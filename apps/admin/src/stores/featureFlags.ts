import { defineStore } from 'pinia';
import { maintenanceApi } from '@/api/system';
import type { EffectiveFeatureFlag } from '@/types/system';

const EFFECTIVE_FEATURE_FLAGS_STORAGE_KEY = 'apple_business_effective_feature_flags';
const FEATURE_FLAG_REFRESH_MS = 60_000;

interface FeatureFlagState {
  flagsByKey: Record<string, EffectiveFeatureFlag>;
  loadedAt: number;
  loading: boolean;
  lastErrorAt: number;
}

let effectiveFeatureFlagsPromise: Promise<void> | null = null;

function readStoredFeatureFlags() {
  try {
    const stored = localStorage.getItem(EFFECTIVE_FEATURE_FLAGS_STORAGE_KEY);
    const value = stored ? (JSON.parse(stored) as unknown) : null;

    if (!Array.isArray(value)) {
      return {};
    }

    return Object.fromEntries(
      value
        .filter(isEffectiveFeatureFlag)
        .map((item): [string, EffectiveFeatureFlag] => [item.key, item])
    );
  } catch {
    return {};
  }
}

function persistFeatureFlags(flags: EffectiveFeatureFlag[]) {
  localStorage.setItem(EFFECTIVE_FEATURE_FLAGS_STORAGE_KEY, JSON.stringify(flags));
}

function isEffectiveFeatureFlag(value: unknown): value is EffectiveFeatureFlag {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const flag = value as EffectiveFeatureFlag;
  return (
    typeof flag.key === 'string' &&
    typeof flag.enabled === 'boolean' &&
    typeof flag.updatedAt === 'string'
  );
}

export const useFeatureFlagStore = defineStore('featureFlags', {
  state: (): FeatureFlagState => ({
    flagsByKey: readStoredFeatureFlags(),
    loadedAt: 0,
    loading: false,
    lastErrorAt: 0
  }),
  getters: {
    isFeatureEnabled:
      (state) =>
      (key?: string): boolean => {
        if (!key) {
          return true;
        }

        const flag = state.flagsByKey[key];
        return flag ? flag.enabled : true;
      }
  },
  actions: {
    async loadEffectiveFeatureFlags(options: { force?: boolean } = {}) {
      if (!options.force && Date.now() - this.loadedAt < FEATURE_FLAG_REFRESH_MS) {
        return;
      }

      if (effectiveFeatureFlagsPromise && !options.force) {
        return effectiveFeatureFlagsPromise;
      }

      effectiveFeatureFlagsPromise = (async () => {
        this.loading = true;
        try {
          const flags = await maintenanceApi.listEffectiveFeatureFlags();
          this.flagsByKey = Object.fromEntries(flags.map((item) => [item.key, item]));
          this.loadedAt = Date.now();
          this.lastErrorAt = 0;
          persistFeatureFlags(flags);
        } catch {
          this.lastErrorAt = Date.now();
        } finally {
          this.loading = false;
          effectiveFeatureFlagsPromise = null;
        }
      })();

      return effectiveFeatureFlagsPromise;
    },
    clear() {
      effectiveFeatureFlagsPromise = null;
      this.flagsByKey = {};
      this.loadedAt = 0;
      this.loading = false;
      this.lastErrorAt = 0;
      localStorage.removeItem(EFFECTIVE_FEATURE_FLAGS_STORAGE_KEY);
    }
  }
});
