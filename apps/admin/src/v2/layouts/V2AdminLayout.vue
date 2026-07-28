<template>
  <div class="v2-shell">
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
      </div>

      <nav class="v2-navigation" aria-label="新版业务导航">
        <section v-for="section in visibleNavigationSections" :key="section.key">
          <h2>{{ section.title }}</h2>
          <RouterLink
            v-for="item in section.items"
            :key="item.key"
            class="v2-navigation__item"
            :to="item.route"
            @click="closeMobileMenu"
          >
            {{ item.title }}
          </RouterLink>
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
          <strong>ID 业务管理</strong>
          <span>手工业务台账</span>
        </div>

        <div class="v2-topbar__account">
          <span>{{ authStore.displayName }}</span>
          <AppButton v-if="authStore.isAuthenticated" variant="ghost" size="small" @click="logout">
            退出
          </AppButton>
        </div>
      </header>

      <main id="v2-main" class="v2-content" tabindex="-1">
        <div class="v2-content__inner">
          <RouterView v-slot="{ Component: ViewComponent, route: viewRoute }">
            <KeepAlive :max="V2_PAGE_CACHE_LIMIT">
              <component :is="ViewComponent" :key="String(viewRoute.name ?? viewRoute.path)" />
            </KeepAlive>
          </RouterView>
        </div>
      </main>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { Menu as MenuIcon } from '@element-plus/icons-vue';
import AppButton from '@/components/ui/AppButton.vue';
import { useAuthStore } from '@/stores/auth';
import { hasUserPermission } from '@/utils/permissions';
import { v2ModuleDefinitions, v2NavigationSections } from '@/v2/config/modules';
import '@/v2/styles/v2.css';

const V2_PAGE_CACHE_LIMIT = v2ModuleDefinitions.length;
const route = useRoute();
const router = useRouter();
const authStore = useAuthStore();
const mobileMenuOpen = ref(false);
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
  () => closeMobileMenu()
);

function closeMobileMenu() {
  mobileMenuOpen.value = false;
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    closeMobileMenu();
  }
}

async function logout() {
  await authStore.logout();
  await router.replace('/login');
}

onMounted(() => window.addEventListener('keydown', handleKeydown));
onBeforeUnmount(() => window.removeEventListener('keydown', handleKeydown));
</script>
