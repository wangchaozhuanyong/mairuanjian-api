<template>
  <ElConfigProvider :locale="zhCn" :message="messageConfig">
    <RouterView />
  </ElConfigProvider>
</template>

<script setup lang="ts">
import { onBeforeUnmount } from 'vue';
import { useRouter } from 'vue-router';
import { ElConfigProvider } from 'element-plus/es/components/config-provider/index.mjs';
import { ElMessage } from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn.mjs';
import { AUTH_SESSION_EXPIRED_EVENT } from '@/auth/session';
import { useAuthStore } from '@/stores/auth';

const router = useRouter();
const authStore = useAuthStore();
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

  authStore.clearLocalSession();
  ElMessage.warning(event.detail?.message || '登录状态已过期，请重新登录。');

  if (currentRoute.path !== '/login') {
    void router.replace({
      path: '/login',
      query: { redirect: currentRoute.fullPath }
    });
  }
}

window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, handleAuthSessionExpired);

onBeforeUnmount(() => {
  window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, handleAuthSessionExpired);
});
</script>
