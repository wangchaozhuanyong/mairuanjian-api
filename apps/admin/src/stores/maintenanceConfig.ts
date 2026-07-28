import { defineStore } from 'pinia';
import { maintenanceApi } from '@/api/system';

const RUNTIME_CONFIG_STORAGE_KEY = 'apple_business_runtime_maintenance_config';
const RUNTIME_CONFIG_REFRESH_MS = 60_000;
const SAFE_MENU_MODULE_KEYS = new Set(['maintenance', 'feature-flags', 'system-parameters']);

export type RuntimeThemeDensity = 'compact' | 'comfortable' | 'spacious';

export interface RuntimeMenuConfig {
  collapsedByDefault: boolean;
  showBadges: boolean;
  hiddenModules: string[];
  pinnedModules: string[];
  hiddenSections: string[];
  sectionOrder: string[];
  moduleOrder: string[];
}

export interface RuntimeThemeConfig {
  primaryColor: string;
  primaryStrongColor: string;
  density: RuntimeThemeDensity;
  darkSidebar: boolean;
  tableStripe: boolean;
}

interface MaintenanceRuntimeConfigState {
  menuConfig: RuntimeMenuConfig;
  themeConfig: RuntimeThemeConfig;
  loadedAt: number;
  loading: boolean;
  lastErrorAt: number;
}

const DEFAULT_MENU_CONFIG: RuntimeMenuConfig = {
  collapsedByDefault: false,
  showBadges: true,
  hiddenModules: [],
  pinnedModules: ['dashboard', 'renewal'],
  hiddenSections: [],
  sectionOrder: [],
  moduleOrder: []
};

const DEFAULT_THEME_CONFIG: RuntimeThemeConfig = {
  primaryColor: '#2563eb',
  primaryStrongColor: '#1d4ed8',
  density: 'comfortable',
  darkSidebar: true,
  tableStripe: false
};

const densityVariableMap: Record<RuntimeThemeDensity, Record<string, string>> = {
  compact: {
    '--v3-topbar': '64px',
    '--v3-page-padding-x': '20px',
    '--v3-gap': '12px',
    '--v3-control-height': '36px',
    '--v3-control-height-sm': '30px',
    '--workspace-padding': '12px var(--v3-page-padding-x) 24px'
  },
  comfortable: {
    '--v3-topbar': '72px',
    '--v3-page-padding-x': '24px',
    '--v3-gap': '16px',
    '--v3-control-height': '40px',
    '--v3-control-height-sm': '34px',
    '--workspace-padding': '16px var(--v3-page-padding-x) 32px'
  },
  spacious: {
    '--v3-topbar': '80px',
    '--v3-page-padding-x': '28px',
    '--v3-gap': '20px',
    '--v3-control-height': '44px',
    '--v3-control-height-sm': '38px',
    '--workspace-padding': '20px var(--v3-page-padding-x) 40px'
  }
};

let runtimeConfigPromise: Promise<void> | null = null;

function readStoredRuntimeConfig(): Pick<
  MaintenanceRuntimeConfigState,
  'menuConfig' | 'themeConfig'
> {
  try {
    const stored = window.localStorage.getItem(RUNTIME_CONFIG_STORAGE_KEY);
    const value = stored ? (JSON.parse(stored) as unknown) : null;

    if (!value || typeof value !== 'object') {
      return {
        menuConfig: DEFAULT_MENU_CONFIG,
        themeConfig: DEFAULT_THEME_CONFIG
      };
    }

    const record = value as {
      menuConfig?: unknown;
      themeConfig?: unknown;
    };

    return {
      menuConfig: normalizeMenuConfig(record.menuConfig),
      themeConfig: normalizeThemeConfig(record.themeConfig)
    };
  } catch {
    return {
      menuConfig: DEFAULT_MENU_CONFIG,
      themeConfig: DEFAULT_THEME_CONFIG
    };
  }
}

function persistRuntimeConfig(menuConfig: RuntimeMenuConfig, themeConfig: RuntimeThemeConfig) {
  window.localStorage.setItem(
    RUNTIME_CONFIG_STORAGE_KEY,
    JSON.stringify({
      menuConfig,
      themeConfig
    })
  );
}

function normalizeMenuConfig(value: unknown): RuntimeMenuConfig {
  const record = isRecord(value) ? value : {};
  return {
    collapsedByDefault:
      typeof record.collapsedByDefault === 'boolean'
        ? record.collapsedByDefault
        : DEFAULT_MENU_CONFIG.collapsedByDefault,
    showBadges:
      typeof record.showBadges === 'boolean' ? record.showBadges : DEFAULT_MENU_CONFIG.showBadges,
    hiddenModules: normalizeStringArray(record.hiddenModules).filter(
      (key) => !SAFE_MENU_MODULE_KEYS.has(key)
    ),
    pinnedModules: normalizeStringArray(record.pinnedModules),
    hiddenSections: normalizeStringArray(record.hiddenSections),
    sectionOrder: normalizeStringArray(record.sectionOrder),
    moduleOrder: normalizeStringArray(record.moduleOrder)
  };
}

function normalizeThemeConfig(value: unknown): RuntimeThemeConfig {
  const record = isRecord(value) ? value : {};
  const primaryColor = normalizeHexColor(record.primaryColor, DEFAULT_THEME_CONFIG.primaryColor);
  return {
    primaryColor,
    primaryStrongColor: normalizeHexColor(record.primaryStrongColor, primaryColor),
    density: normalizeDensity(record.density),
    darkSidebar:
      typeof record.darkSidebar === 'boolean'
        ? record.darkSidebar
        : DEFAULT_THEME_CONFIG.darkSidebar,
    tableStripe:
      typeof record.tableStripe === 'boolean'
        ? record.tableStripe
        : DEFAULT_THEME_CONFIG.tableStripe
  };
}

function normalizeStringArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [];
  }

  return Array.from(
    new Set(
      value
        .map((item) => (typeof item === 'string' ? item.trim() : ''))
        .filter((item) => item.length > 0)
    )
  );
}

function normalizeDensity(value: unknown): RuntimeThemeDensity {
  if (value === 'compact' || value === 'comfortable' || value === 'spacious') {
    return value;
  }

  return DEFAULT_THEME_CONFIG.density;
}

function normalizeHexColor(value: unknown, fallback: string) {
  if (typeof value !== 'string') {
    return fallback;
  }

  const normalized = value.trim();
  return /^#[0-9a-f]{6}$/i.test(normalized) ? normalized : fallback;
}

function buildPrimarySoftColor(color: string) {
  const rgb = hexToRgb(color);
  if (!rgb) {
    return DEFAULT_THEME_CONFIG.primaryColor;
  }

  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.1)`;
}

function buildFocusRing(color: string) {
  const rgb = hexToRgb(color);
  if (!rgb) {
    return '0 0 0 4px rgba(37, 99, 235, 0.08)';
  }

  return `0 0 0 4px rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, 0.1)`;
}

function hexToRgb(color: string) {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!match) {
    return null;
  }

  return {
    r: Number.parseInt(match[1], 16),
    g: Number.parseInt(match[2], 16),
    b: Number.parseInt(match[3], 16)
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

const storedRuntimeConfig = readStoredRuntimeConfig();

export const useMaintenanceConfigStore = defineStore('maintenanceConfig', {
  state: (): MaintenanceRuntimeConfigState => ({
    menuConfig: storedRuntimeConfig.menuConfig,
    themeConfig: storedRuntimeConfig.themeConfig,
    loadedAt: 0,
    loading: false,
    lastErrorAt: 0
  }),
  getters: {
    isMenuModuleHidden:
      (state) =>
      (key: string): boolean =>
        state.menuConfig.hiddenModules.includes(key),
    isMenuSectionHidden:
      (state) =>
      (key: string): boolean =>
        state.menuConfig.hiddenSections.includes(key),
    shouldShowNavigationBadges: (state): boolean => state.menuConfig.showBadges,
    themeClassNames: (state): string[] => [
      `app-shell--density-${state.themeConfig.density}`,
      state.themeConfig.darkSidebar ? 'app-shell--dark-sidebar' : 'app-shell--light-sidebar',
      state.themeConfig.tableStripe ? 'app-shell--table-stripe' : ''
    ],
    themeStyle: (state): Record<string, string> => ({
      '--v3-primary': state.themeConfig.primaryColor,
      '--v3-primary-2': state.themeConfig.primaryStrongColor,
      '--v3-primary-soft': buildPrimarySoftColor(state.themeConfig.primaryColor),
      '--v3-focus-ring': buildFocusRing(state.themeConfig.primaryColor),
      '--color-primary': state.themeConfig.primaryColor,
      '--color-primary-strong': state.themeConfig.primaryStrongColor,
      '--color-primary-soft': buildPrimarySoftColor(state.themeConfig.primaryColor),
      '--el-color-primary': state.themeConfig.primaryColor,
      ...densityVariableMap[state.themeConfig.density]
    })
  },
  actions: {
    async loadRuntimeConfig(options: { force?: boolean } = {}) {
      if (!options.force && Date.now() - this.loadedAt < RUNTIME_CONFIG_REFRESH_MS) {
        return;
      }

      if (runtimeConfigPromise && !options.force) {
        return runtimeConfigPromise;
      }

      runtimeConfigPromise = (async () => {
        this.loading = true;
        try {
          const [menuParameter, themeParameter] = await Promise.all([
            maintenanceApi.getMenuConfig(),
            maintenanceApi.getThemeConfig()
          ]);
          this.menuConfig = normalizeMenuConfig(menuParameter.value);
          this.themeConfig = normalizeThemeConfig(themeParameter.value);
          this.loadedAt = Date.now();
          this.lastErrorAt = 0;
          persistRuntimeConfig(this.menuConfig, this.themeConfig);
        } catch {
          this.lastErrorAt = Date.now();
        } finally {
          this.loading = false;
          runtimeConfigPromise = null;
        }
      })();

      return runtimeConfigPromise;
    },
    clear() {
      runtimeConfigPromise = null;
      this.menuConfig = DEFAULT_MENU_CONFIG;
      this.themeConfig = DEFAULT_THEME_CONFIG;
      this.loadedAt = 0;
      this.loading = false;
      this.lastErrorAt = 0;
      window.localStorage.removeItem(RUNTIME_CONFIG_STORAGE_KEY);
    }
  }
});
