<template>
  <ElConfigProvider :locale="zhCn" :message="messageConfig">
    <RouterView />
    <Transition name="app-route-error">
      <div
        v-if="currentRuntimeError || currentRouteLoadError"
        class="app-route-error"
        role="alert"
        aria-live="assertive"
      >
        <section class="app-route-error__panel">
          <div class="app-route-error__copy">
            <strong>{{ currentRouteLoadError ? '页面资源加载失败' : '页面运行时遇到问题' }}</strong>
            <p>
              {{
                currentRouteLoadError
                  ? '当前页面没有完整加载。请检查网络后重新加载，系统不会自动反复刷新。'
                  : currentRuntimeError?.message
              }}
            </p>
          </div>
          <div class="app-route-error__actions">
            <button
              class="app-route-error__button app-route-error__button--primary"
              type="button"
              @click="reloadApp"
            >
              重新加载
            </button>
            <button
              v-if="currentRuntimeError && !currentRouteLoadError"
              class="app-route-error__button"
              type="button"
              @click="dismissRuntimeError"
            >
              继续查看
            </button>
          </div>
        </section>
      </div>
    </Transition>
  </ElConfigProvider>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue';
import { useRouter } from 'vue-router';
import { ElConfigProvider } from 'element-plus/es/components/config-provider/index.mjs';
import { ElMessage } from 'element-plus/es/components/message/index.mjs';
import zhCn from 'element-plus/es/locale/lang/zh-cn.mjs';
import { AUTH_SESSION_EXPIRED_EVENT } from '@/auth/session';
import { appRuntimeError, clearAppRuntimeError } from '@/runtime/appRuntimeError';
import { useAuthStore } from '@/stores/auth';
import { clearV2QueryCache } from '@/v2/composables/useV2Query';
import { v2RouteNavigationState } from '@/v2/router/routes';

const router = useRouter();
const authStore = useAuthStore();
const currentRuntimeError = computed(() => appRuntimeError.value);
const currentRouteLoadError = computed(() =>
  v2RouteNavigationState.state === 'error' ? v2RouteNavigationState.error : null
);
const messageConfig = {
  duration: 2600,
  grouping: true,
  max: 2,
  offset: 16,
  placement: 'top-right',
  showClose: true
};

function handleAuthSessionExpired(rawEvent: Event) {
  const event = rawEvent as CustomEvent<{ message?: string }>;
  const currentRoute = router.currentRoute.value;

  clearV2QueryCache();
  authStore.clearLocalSession();
  ElMessage.warning(event.detail?.message || '登录状态已过期，请重新登录。');

  if (currentRoute.path !== '/login') {
    void router.replace({
      path: '/login',
      query: { redirect: currentRoute.fullPath }
    });
  }
}

function reloadApp() {
  window.location.reload();
}

function dismissRuntimeError() {
  clearAppRuntimeError();
}

window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, handleAuthSessionExpired);

onBeforeUnmount(() => {
  window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, handleAuthSessionExpired);
});
</script>
