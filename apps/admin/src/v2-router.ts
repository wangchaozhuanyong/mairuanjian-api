import { createRouter, createWebHistory } from 'vue-router';
import { isAuthSessionExpired } from '@/auth/session';
import { useAuthStore } from '@/stores/auth';
import { hasUserRoutePermission } from '@/utils/permissions';
import { v2ModuleDefinitions } from '@/v2/config/modules';
import {
  isV2RouteReady,
  prefetchV2Route,
  setV2RouteNavigationState,
  v2Routes
} from '@/v2/router/routes';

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

  if (to.path.startsWith('/v2')) {
    setV2RouteNavigationState(to.fullPath, isV2RouteReady(to.path) ? 'ready' : 'pending');
    void prefetchV2Route(to.path).catch((error) => {
      setV2RouteNavigationState(to.fullPath, 'error', error);
    });
  }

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
    if (!authStore.user) {
      await authStore.loadCurrentUser({ force: true });
    } else if (authStore.shouldRefreshCurrentUser) {
      void refreshCurrentUserInBackground(authStore, to.fullPath);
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
  if (to.path.startsWith('/v2')) {
    setV2RouteNavigationState(to.fullPath, 'ready');
  }
});

v2Router.onError((error, to) => {
  setV2RouteNavigationState(to?.fullPath ?? v2Router.currentRoute.value.fullPath, 'error', error);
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

async function refreshCurrentUserInBackground(
  authStore: ReturnType<typeof useAuthStore>,
  activePath: string
) {
  try {
    await authStore.loadCurrentUser();
    const route = v2Router.currentRoute.value;
    if (route.fullPath !== activePath) return;
    if (!hasUserRoutePermission(authStore.user, route.meta.permission)) {
      await v2Router.replace(
        firstAllowedV2Route(authStore.user?.permissions ?? [], authStore.user?.roles ?? [])
      );
    }
  } catch {
    authStore.clearLocalSession();
    await v2Router.replace(redirectToLogin(activePath));
  }
}
