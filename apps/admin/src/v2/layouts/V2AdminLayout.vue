<template>
  <div class="v2-shell" :class="{ 'is-sidebar-collapsed': sidebarCollapsed }">
    <a class="v2-skip-link" href="#v2-main">跳到主要内容</a>

    <button
      v-if="mobileMenuOpen"
      class="v2-mobile-overlay"
      type="button"
      aria-label="关闭导航"
      @click="closeMobileMenu"
    />

    <aside
      id="v2-navigation-drawer"
      class="v2-sidebar"
      :class="{ 'is-mobile-open': mobileMenuOpen }"
    >
      <div class="v2-brand">
        <span class="v2-brand__mark">ID</span>
        <div class="v2-brand__copy">
          <strong>ID 业务管理</strong>
          <span>业务台账</span>
        </div>
        <button
          class="v2-sidebar-toggle"
          type="button"
          :aria-label="sidebarCollapsed ? '展开侧边栏' : '收起侧边栏'"
          :title="sidebarCollapsed ? '展开侧边栏' : '收起侧边栏'"
          @click="toggleSidebar"
        >
          <el-icon>
            <Expand v-if="sidebarCollapsed" />
            <Fold v-else />
          </el-icon>
        </button>
      </div>

      <nav class="v2-navigation" aria-label="新版业务导航">
        <section
          v-for="section in visibleNavigationSections"
          :key="section.key"
          class="v2-navigation__section"
          :class="{
            'is-open': openSectionKey === section.key,
            'is-active': sectionContainsCurrentRoute(section)
          }"
        >
          <button
            class="v2-navigation__parent"
            type="button"
            :aria-expanded="openSectionKey === section.key"
            :aria-controls="`v2-navigation-section-${section.key}`"
            :title="sidebarCollapsed ? section.title : undefined"
            @click="toggleNavigationSection(section.key)"
          >
            <el-icon class="v2-navigation__parent-icon">
              <component :is="navigationSectionIcons[section.key] ?? Collection" />
            </el-icon>
            <span class="v2-navigation__parent-label">{{ section.title }}</span>
            <el-icon class="v2-navigation__chevron"><ArrowDown /></el-icon>
          </button>

          <div
            v-show="openSectionKey === section.key && !sidebarCollapsed"
            :id="`v2-navigation-section-${section.key}`"
            class="v2-navigation__children"
          >
            <RouterLink
              v-for="item in section.items"
              :key="item.key"
              class="v2-navigation__item"
              :to="item.route"
              @pointerenter="prefetchNavigationItem(item.route)"
              @focus="prefetchNavigationItem(item.route)"
              @pointerdown="beginNavigation(item.route)"
              @click="closeMobileMenu"
            >
              <span class="v2-navigation__item-dot" aria-hidden="true" />
              <span>{{ item.title }}</span>
            </RouterLink>
          </div>
        </section>
      </nav>
    </aside>

    <div class="v2-workspace">
      <header class="v2-topbar">
        <div class="v2-topbar__identity">
          <AppButton
            class="v2-menu-button"
            variant="ghost"
            icon-only
            aria-controls="v2-navigation-drawer"
            :aria-expanded="mobileMenuOpen"
            title="打开导航"
            @click="mobileMenuOpen = true"
          >
            <el-icon><MenuIcon /></el-icon>
          </AppButton>
          <h1 ref="pageTitleElement" tabindex="-1">{{ currentPageTitle }}</h1>
        </div>

        <div class="v2-topbar__utilities">
          <span
            v-if="queryActivityLabel"
            class="v2-query-activity"
            :class="{ 'is-error': Boolean(v2QueryActivity.lastErrorAt) }"
          >
            {{ queryActivityLabel }}
          </span>
          <div class="v2-theme-switcher" role="group" aria-label="界面主题">
            <button
              type="button"
              :class="{ 'is-active': currentTheme === 'light' }"
              :aria-pressed="currentTheme === 'light'"
              title="切换为浅色主题"
              @click="setTheme('light')"
            >
              <el-icon><Sunny /></el-icon>
              <span>浅色</span>
            </button>
            <button
              type="button"
              :class="{ 'is-active': currentTheme === 'dark' }"
              :aria-pressed="currentTheme === 'dark'"
              title="切换为深色主题"
              @click="setTheme('dark')"
            >
              <el-icon><Moon /></el-icon>
              <span>深色</span>
            </button>
          </div>
          <div class="v2-topbar__account">
            <span>{{ authStore.displayName }}</span>
            <AppButton
              v-if="authStore.isAuthenticated"
              variant="ghost"
              size="small"
              @click="logout"
            >
              退出
            </AppButton>
          </div>
        </div>
      </header>

      <div
        class="v2-route-progress"
        :class="{ 'is-active': isRoutePending, 'is-error': isRouteError }"
        aria-hidden="true"
      >
        <span />
      </div>

      <main
        id="v2-main"
        ref="contentElement"
        class="v2-content"
        tabindex="-1"
        :aria-busy="isRoutePending"
      >
        <div class="v2-content__inner">
          <section v-if="isRouteError" class="v2-route-error" role="alert">
            <strong>页面资源加载失败</strong>
            <span>当前界面已保留。请检查网络后重新加载该页面。</span>
            <AppButton variant="primary" @click="retryCurrentRoute">重新加载</AppButton>
          </section>
          <RouterView v-slot="{ Component: ViewComponent, route: viewRoute }">
            <KeepAlive :max="V2_PAGE_CACHE_LIMIT">
              <component :is="ViewComponent" :key="String(viewRoute.name ?? viewRoute.path)" />
            </KeepAlive>
          </RouterView>
        </div>
      </main>
      <p class="v2-live-region" aria-live="polite" aria-atomic="true">{{ liveMessage }}</p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  ArrowDown,
  Collection,
  DataAnalysis,
  Expand,
  Files,
  Fold,
  Menu as MenuIcon,
  Monitor,
  Moon,
  Setting,
  Sunny
} from '@element-plus/icons-vue';
import AppButton from '@/components/ui/AppButton.vue';
import { useAuthStore } from '@/stores/auth';
import { hasUserPermission } from '@/utils/permissions';
import { v2ModuleDefinitions, v2NavigationSections } from '@/v2/config/modules';
import { getPreferredV2Theme, persistV2Theme, type V2Theme } from '@/v2/theme';
import {
  prefetchV2Route,
  setV2RouteNavigationState,
  v2RouteNavigationState
} from '@/v2/router/routes';
import { clearV2QueryCache, v2QueryActivity } from '@/v2/composables/useV2Query';
import '@/v2/styles/v2.css';

const V2_PAGE_CACHE_LIMIT = v2ModuleDefinitions.length;
const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const mobileMenuOpen = ref(false);
const sidebarCollapsed = ref(false);
const openSectionKey = ref<string | null>(null);
const currentTheme = ref<V2Theme>(getPreferredV2Theme());
const contentElement = ref<HTMLElement | null>(null);
const pageTitleElement = ref<HTMLElement | null>(null);
const liveMessage = ref('');
const currentPageTitle = computed(() => String(route.meta.title ?? '工作台'));
const navigationSectionIcons: Record<string, Component> = {
  workspace: Monitor,
  business: DataAnalysis,
  records: Files,
  system: Setting
};
const isRoutePending = computed(() => v2RouteNavigationState.state === 'pending');
const isRouteError = computed(() => v2RouteNavigationState.state === 'error');
const queryActivityLabel = computed(() => {
  if (v2QueryActivity.refreshingCount > 0) return '后台更新中';
  if (v2QueryActivity.lastErrorAt) return '上次更新失败';
  if (!v2QueryActivity.refreshedAt) return '';
  return `更新于 ${new Intl.DateTimeFormat('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(v2QueryActivity.refreshedAt)}`;
});
const scrollPositions = new Map<string, number>();
let keyboardNavigation = false;
let idlePrefetchHandle: number | null = null;
const visibleNavigationSections = computed(() =>
  v2NavigationSections
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => hasUserPermission(authStore.user, item.permission))
    }))
    .filter((section) => section.items.length)
);

watch(
  () => route.fullPath,
  async (currentPath, previousPath) => {
    if (previousPath) scrollPositions.set(previousPath, contentElement.value?.scrollTop ?? 0);
    closeMobileMenu();
    liveMessage.value = `正在打开${String(route.meta.title ?? '页面')}`;
    const targetScrollTop = scrollPositions.get(currentPath) ?? 0;
    if (contentElement.value) contentElement.value.scrollTop = targetScrollTop;
    await nextTick();
    if (contentElement.value) contentElement.value.scrollTop = targetScrollTop;
    if (keyboardNavigation) {
      pageTitleElement.value?.focus({ preventScroll: true });
    }
    keyboardNavigation = false;
    liveMessage.value = `${String(route.meta.title ?? '页面')}已就绪`;
  }
);

watch(
  () => route.path,
  (path) => {
    const activeSection = visibleNavigationSections.value.find((section) =>
      section.items.some((item) => item.route === path)
    );
    if (activeSection) openSectionKey.value = activeSection.key;
  },
  { immediate: true }
);

watch(
  () => v2QueryActivity.lastErrorAt,
  (failedAt) => {
    if (failedAt) liveMessage.value = '后台更新失败，页面继续显示上次成功的数据';
  }
);

function closeMobileMenu() {
  mobileMenuOpen.value = false;
}

function toggleSidebar() {
  sidebarCollapsed.value = !sidebarCollapsed.value;
  if (!sidebarCollapsed.value && !openSectionKey.value) {
    openSectionKey.value =
      visibleNavigationSections.value.find((section) => sectionContainsCurrentRoute(section))
        ?.key ??
      visibleNavigationSections.value[0]?.key ??
      null;
  }
}

function toggleNavigationSection(sectionKey: string) {
  if (sidebarCollapsed.value) {
    sidebarCollapsed.value = false;
    openSectionKey.value = sectionKey;
    return;
  }
  openSectionKey.value = openSectionKey.value === sectionKey ? null : sectionKey;
}

function sectionContainsCurrentRoute(section: (typeof visibleNavigationSections.value)[number]) {
  return section.items.some((item) => item.route === route.path);
}

function setTheme(theme: V2Theme) {
  currentTheme.value = theme;
  persistV2Theme(theme);
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Tab' || event.key === 'Enter' || event.key === ' ') {
    keyboardNavigation = true;
  }
  if (event.key === 'Escape') {
    closeMobileMenu();
  }
}

function prefetchNavigationItem(path: string) {
  void prefetchV2Route(path).catch(() => {
    // Speculative prefetch failures are retried and surfaced only if the user opens that route.
  });
}

function beginNavigation(path: string) {
  if (route.path !== path) setV2RouteNavigationState(path, 'pending');
  prefetchNavigationItem(path);
}

function canPrefetchOnIdle() {
  const connection = (
    navigator as Navigator & {
      connection?: { saveData?: boolean; effectiveType?: string };
    }
  ).connection;
  return !connection?.saveData && !['slow-2g', '2g'].includes(connection?.effectiveType ?? '');
}

function scheduleIdlePrefetch() {
  if (!canPrefetchOnIdle()) return;
  const candidates = v2ModuleDefinitions
    .map((module) => module.route)
    .filter((path) => path !== route.path);
  const run = () => {
    for (const path of new Set(candidates)) prefetchNavigationItem(path);
  };
  const idleWindow = window as Window & {
    requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
    cancelIdleCallback?: (handle: number) => void;
  };
  if (typeof idleWindow.requestIdleCallback === 'function') {
    idlePrefetchHandle = idleWindow.requestIdleCallback(run, { timeout: 2_000 });
  } else {
    idlePrefetchHandle = globalThis.setTimeout(run, 800);
  }
}

async function retryCurrentRoute() {
  setV2RouteNavigationState(route.fullPath, 'pending');
  try {
    await prefetchV2Route(route.path);
    await router.replace({ path: route.path, query: route.query, hash: route.hash });
    setV2RouteNavigationState(route.fullPath, 'ready');
  } catch (error) {
    setV2RouteNavigationState(route.fullPath, 'error', error);
  }
}

async function logout() {
  clearV2QueryCache();
  await authStore.logout();
  await router.replace('/login');
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown);
  scheduleIdlePrefetch();
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown);
  if (idlePrefetchHandle !== null) {
    const idleWindow = window as Window & {
      cancelIdleCallback?: (handle: number) => void;
    };
    if (typeof idleWindow.cancelIdleCallback === 'function') {
      idleWindow.cancelIdleCallback(idlePrefetchHandle);
    } else {
      globalThis.clearTimeout(idlePrefetchHandle);
    }
  }
});
</script>
