import { createRouter, createWebHistory } from 'vue-router';
import { isAuthSessionExpired } from '@/auth/session';
import { useAuthStore } from '@/stores/auth';
import { hasUserRoutePermission } from '@/utils/permissions';
import { v2ModuleDefinitions } from '@/v2/config/modules';
import { v2Routes } from '@/v2/router/routes';

const V2LoginView = () => import('@/v2/views/V2LoginView.vue');

export const v2Router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      redirect: '/v2'
    },
    {
      path: '/login',
      name: 'login',
      component: V2LoginView,
      meta: {
        public: true,
        title: '登录'
      }
    },
    ...v2Routes,
    {
      path: '/:pathMatch(.*)*',
      redirect: '/v2'
    }
  ]
});

v2Router.beforeEach(async (to) => {
  const authStore = useAuthStore();

  if (to.meta.public) {
    if (isAuthSessionExpired()) {
      authStore.clearLocalSession();
    }
    return authStore.isAuthenticated ? '/v2' : true;
  }

  if (isAuthSessionExpired()) {
    authStore.clearLocalSession();
  }

  if (!authStore.isAuthenticated) {
    return redirectToLogin(to.fullPath);
  }

  try {
    if (!authStore.user || authStore.shouldRefreshCurrentUser) {
      await authStore.loadCurrentUser({ force: !authStore.user });
    }
  } catch {
    authStore.clearLocalSession();
    return redirectToLogin(to.fullPath);
  }

  if (!hasUserRoutePermission(authStore.user, to.meta.permission)) {
    return firstAllowedV2Route(authStore.user?.permissions ?? [], authStore.user?.roles ?? []);
  }

  return true;
});

v2Router.afterEach((to) => {
  const title = typeof to.meta.title === 'string' ? to.meta.title : 'ID 业务管理';
  document.title = `${title} - ID 业务管理`;
});

function redirectToLogin(targetFullPath: string) {
  return {
    path: '/login',
    query: { redirect: targetFullPath }
  };
}

function firstAllowedV2Route(permissions: string[], roles: string[]) {
  if (roles.includes('admin')) return '/v2/workbench/renewals';
  const permissionSet = new Set(permissions);
  return (
    v2ModuleDefinitions.find((module) => !module.permission || permissionSet.has(module.permission))
      ?.route ?? '/login'
  );
}
