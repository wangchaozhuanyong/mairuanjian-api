import { reactive, readonly } from 'vue';
import type { Component } from 'vue';
import type { RouteRecordRaw } from 'vue-router';
import { preloadElementPlusComponents, V2_WORKSPACE_COMPONENTS } from '@/plugins/element-plus';
import { v2ModuleDefinitions } from '@/v2/config/modules';

export type V2RouteLoadState = 'idle' | 'pending' | 'ready' | 'error';

type V2RouteModule = { default: Component };
type V2RouteLoader = () => Promise<V2RouteModule>;

interface V2RouteLoaderRecord {
  loader: V2RouteLoader;
  state: V2RouteLoadState;
  promise?: Promise<V2RouteModule>;
}

const routeLoaderRecords = new Map<string, V2RouteLoaderRecord>();
const layoutLoader = createTrackedLoader('layout', () => import('@/v2/layouts/V2AdminLayout.vue'));

const mutableV2RouteNavigationState = reactive({
  path: '',
  state: 'idle' as V2RouteLoadState,
  error: null as unknown
});
export const v2RouteNavigationState = readonly(mutableV2RouteNavigationState);

function createTrackedLoader(key: string, importer: V2RouteLoader): V2RouteLoader {
  const record: V2RouteLoaderRecord = {
    loader: async () => {
      if (record.promise) return record.promise;
      record.state = 'pending';
      record.promise = importer()
        .then((module) => {
          record.state = 'ready';
          return module;
        })
        .catch((error) => {
          record.state = 'error';
          record.promise = undefined;
          throw error;
        });
      return record.promise;
    },
    state: 'idle'
  };
  routeLoaderRecords.set(key, record);
  return record.loader;
}

function createWorkspaceLoader(key: string, importer: V2RouteLoader) {
  return createTrackedLoader(key, async () => {
    const [, module] = await Promise.all([
      preloadElementPlusComponents(V2_WORKSPACE_COMPONENTS),
      importer()
    ]);
    return module;
  });
}

const moduleLoaders = {
  'topup-workbench': createWorkspaceLoader(
    'topup-workbench',
    () => import('@/v2/views/V2TopupWorkbenchView.vue')
  ),
  'topup-records': createWorkspaceLoader(
    'topup-records',
    () => import('@/v2/views/V2TopupRecordsView.vue')
  ),
  accounts: createWorkspaceLoader('accounts', () => import('@/v2/views/V2AccountsView.vue')),
  'activation-records': createWorkspaceLoader(
    'activation-records',
    () => import('@/v2/views/V2ActivationsView.vue')
  ),
  customers: createWorkspaceLoader('customers', () => import('@/v2/views/V2CustomersView.vue')),
  'exchange-rates': createWorkspaceLoader(
    'exchange-rates',
    () => import('@/v2/views/V2ExchangeRatesView.vue')
  ),
  'order-entry': createWorkspaceLoader(
    'order-entry',
    () => import('@/v2/views/V2OrderEntryView.vue')
  ),
  orders: createWorkspaceLoader('orders', () => import('@/v2/views/V2OrdersView.vue')),
  options: createWorkspaceLoader('options', () => import('@/v2/views/V2OptionsView.vue')),
  'renewal-workbench': createWorkspaceLoader(
    'renewal-workbench',
    () => import('@/v2/views/V2RenewalsView.vue')
  )
} satisfies Record<string, V2RouteLoader>;

function getModuleView(key: string): V2RouteLoader {
  const loader = moduleLoaders[key as keyof typeof moduleLoaders];
  if (loader) return loader;
  throw new Error(`未配置的 V2 业务页面：${key}`);
}

function getModuleKeyByPath(path: string) {
  const normalizedPath = path.split(/[?#]/, 1)[0].replace(/\/+$/, '') || '/';
  return v2ModuleDefinitions.find((module) => module.route === normalizedPath)?.key;
}

export async function prefetchV2Route(path: string) {
  const moduleKey = getModuleKeyByPath(path);
  if (!moduleKey) return;
  await Promise.all([layoutLoader(), getModuleView(moduleKey)()]);
}

export function isV2RouteReady(path: string) {
  const moduleKey = getModuleKeyByPath(path);
  if (!moduleKey) return false;
  return (
    routeLoaderRecords.get('layout')?.state === 'ready' &&
    routeLoaderRecords.get(moduleKey)?.state === 'ready'
  );
}

export function setV2RouteNavigationState(
  path: string,
  state: V2RouteLoadState,
  error: unknown = null
) {
  mutableV2RouteNavigationState.path = path;
  mutableV2RouteNavigationState.state = state;
  mutableV2RouteNavigationState.error = error;
}

export const v2Routes: RouteRecordRaw[] = [
  {
    path: '/v2',
    component: layoutLoader,
    meta: {
      title: 'ID 业务管理系统',
      group: 'V2',
      status: 'ready'
    },
    children: [
      {
        path: '',
        redirect: '/v2/workbench/renewals'
      },
      ...v2ModuleDefinitions.map(
        (module): RouteRecordRaw => ({
          path: module.route.replace(/^\/v2\//, ''),
          name: `v2-${module.key}`,
          component: getModuleView(module.key),
          meta: {
            title: module.title,
            group: module.group,
            status: 'ready',
            permission: 'permission' in module ? module.permission : undefined,
            v2ModuleKey: module.key
          }
        })
      )
    ]
  }
];
