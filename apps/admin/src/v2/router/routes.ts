import type { RouteRecordRaw } from 'vue-router';
import { v2ModuleDefinitions } from '@/v2/config/modules';

const V2AdminLayout = () => import('@/v2/layouts/V2AdminLayout.vue');
const V2AccountsView = () => import('@/v2/views/V2AccountsView.vue');
const V2ActivationsView = () => import('@/v2/views/V2ActivationsView.vue');
const V2CustomersView = () => import('@/v2/views/V2CustomersView.vue');
const V2ExchangeRatesView = () => import('@/v2/views/V2ExchangeRatesView.vue');
const V2OrderEntryView = () => import('@/v2/views/V2OrderEntryView.vue');
const V2OrdersView = () => import('@/v2/views/V2OrdersView.vue');
const V2OptionsView = () => import('@/v2/views/V2OptionsView.vue');
const V2RenewalsView = () => import('@/v2/views/V2RenewalsView.vue');
const V2TopupRecordsView = () => import('@/v2/views/V2TopupRecordsView.vue');
const V2TopupWorkbenchView = () => import('@/v2/views/V2TopupWorkbenchView.vue');

function getModuleView(key: string) {
  if (key === 'topup-workbench') return V2TopupWorkbenchView;
  if (key === 'topup-records') return V2TopupRecordsView;
  if (key === 'accounts') return V2AccountsView;
  if (key === 'activation-records') return V2ActivationsView;
  if (key === 'customers') return V2CustomersView;
  if (key === 'exchange-rates') return V2ExchangeRatesView;
  if (key === 'order-entry') return V2OrderEntryView;
  if (key === 'orders') return V2OrdersView;
  if (key === 'options') return V2OptionsView;
  if (key === 'renewal-workbench') return V2RenewalsView;
  throw new Error(`未配置的 V2 业务页面：${key}`);
}

export const v2Routes: RouteRecordRaw[] = [
  {
    path: '/v2',
    component: V2AdminLayout,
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
