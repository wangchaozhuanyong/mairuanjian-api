import type { V2QueryTier } from '@/v2/composables/useV2Query';

export type V2ModuleKey =
  | 'renewal-workbench'
  | 'order-entry'
  | 'topup-workbench'
  | 'accounts'
  | 'orders'
  | 'customers'
  | 'topup-records'
  | 'activation-records'
  | 'exchange-rates'
  | 'options';

export type V2ModuleKind = 'list' | 'form';
export type V2FilterKind = 'search' | 'select' | 'date-range' | 'number-range';

export interface V2FilterDefinition {
  key: string;
  label: string;
  kind: V2FilterKind;
  placeholder?: string;
  options?: readonly string[];
}

export interface V2TableColumnDefinition {
  key: string;
  label: string;
  minWidth: number;
  fixed?: 'left' | 'right';
}

export interface V2ModuleDefinition {
  key: V2ModuleKey;
  title: string;
  group: string;
  route: string;
  sourceSheet: string;
  permission?: string;
  kind: V2ModuleKind;
  loadingTier: V2QueryTier;
  filters: readonly V2FilterDefinition[];
  columns: readonly V2TableColumnDefinition[];
}

export interface V2NavigationSection {
  key: string;
  title: string;
  items: readonly V2ModuleDefinition[];
}

export const v2ModuleDefinitions = [
  {
    key: 'renewal-workbench',
    title: '续费操作',
    group: '工作台',
    route: '/v2/workbench/renewals',
    sourceSheet: '工作台-续费操作',
    permission: 'apple.renewal_task.view',
    kind: 'list',
    loadingTier: 'critical',
    filters: [
      {
        key: 'keyword',
        label: '搜索',
        kind: 'search',
        placeholder: '订单、客户、ID账号、网站账号'
      },
      {
        key: 'status',
        label: '到期状态',
        kind: 'select',
        options: ['1小时内到期', '23小时内到期', '7天内到期', '已到期']
      },
      { key: 'dueAt', label: '到期时间', kind: 'date-range' }
    ],
    columns: [
      { key: 'sort', label: '排序', minWidth: 72, fixed: 'left' },
      { key: 'customer', label: '客户', minWidth: 140 },
      { key: 'account', label: 'ID账号', minWidth: 190 },
      { key: 'websiteAccount', label: '客户网站账号', minWidth: 170 },
      { key: 'balance', label: 'ID余额', minWidth: 110 },
      { key: 'service', label: '开通业务', minWidth: 140 },
      { key: 'startedAt', label: '开通时间', minWidth: 160 },
      { key: 'dueAt', label: '到期时间', minWidth: 160 },
      { key: 'status', label: '状态', minWidth: 130 },
      { key: 'actions', label: '操作', minWidth: 180, fixed: 'right' }
    ]
  },
  {
    key: 'order-entry',
    title: '订单录入',
    group: '工作台',
    route: '/v2/workbench/order-entry',
    sourceSheet: '工作台-订单录入',
    permission: 'apple.order.create',
    kind: 'form',
    loadingTier: 'reference',
    filters: [],
    columns: []
  },
  {
    key: 'topup-workbench',
    title: '加卡',
    group: '工作台',
    route: '/v2/workbench/topups',
    sourceSheet: '工作台-加卡',
    permission: 'apple.balance.view',
    kind: 'list',
    loadingTier: 'critical',
    filters: [
      {
        key: 'country',
        label: '国家',
        kind: 'select',
        options: ['美国', '马来西亚']
      },
      {
        key: 'balancePreset',
        label: '余额范围',
        kind: 'select',
        options: ['等于0', '大于0且小于20', '自定义']
      },
      { key: 'balance', label: '自定义余额', kind: 'number-range' }
    ],
    columns: [
      { key: 'sort', label: '排序', minWidth: 72, fixed: 'left' },
      { key: 'account', label: 'ID账号', minWidth: 190 },
      { key: 'country', label: 'ID国家', minWidth: 110 },
      { key: 'balance', label: 'ID余额', minWidth: 110 },
      { key: 'costRmb', label: '人民币成本', minWidth: 130 },
      { key: 'averageCost', label: '平均成本', minWidth: 120 },
      { key: 'topupRecords', label: '加卡记录', minWidth: 120 },
      { key: 'balanceChanges', label: '余额变动', minWidth: 120 },
      { key: 'lastTopupAt', label: '最近加卡', minWidth: 130 },
      { key: 'updatedAt', label: '更新时间', minWidth: 160 },
      { key: 'historicalServices', label: '历史开通业务', minWidth: 160 },
      { key: 'currentServices', label: '当前开通业务', minWidth: 160 },
      { key: 'status', label: 'ID状态', minWidth: 110 },
      { key: 'actions', label: '操作', minWidth: 100, fixed: 'right' }
    ]
  },
  {
    key: 'accounts',
    title: 'ID录入',
    group: '业务数据',
    route: '/v2/accounts',
    sourceSheet: 'ID录入',
    permission: 'apple.account.view',
    kind: 'list',
    loadingTier: 'critical',
    filters: [
      { key: 'keyword', label: '搜索', kind: 'search', placeholder: 'ID账号、手机号、供应商' },
      {
        key: 'country',
        label: '国家',
        kind: 'select',
        options: ['美国', '马来西亚']
      },
      {
        key: 'status',
        label: '状态',
        kind: 'select',
        options: ['正常', '冻结', '余额封控']
      }
    ],
    columns: [
      { key: 'sort', label: '排序', minWidth: 72, fixed: 'left' },
      { key: 'account', label: 'ID账号', minWidth: 200 },
      { key: 'password', label: 'ID密码', minWidth: 120 },
      { key: 'phone', label: '手机号码', minWidth: 150 },
      { key: 'security', label: '密保', minWidth: 130 },
      { key: 'country', label: '国家', minWidth: 110 },
      { key: 'balance', label: '余额', minWidth: 100 },
      { key: 'costRmb', label: '人民币成本', minWidth: 130 },
      { key: 'purchaseCost', label: 'ID购买成本', minWidth: 130 },
      { key: 'supplier', label: '供应商', minWidth: 120 },
      { key: 'status', label: 'ID状态', minWidth: 110 },
      { key: 'updatedAt', label: '更新时间', minWidth: 160 },
      { key: 'actions', label: '操作', minWidth: 180, fixed: 'right' }
    ]
  },
  {
    key: 'orders',
    title: '订单管理',
    group: '业务数据',
    route: '/v2/orders',
    sourceSheet: '订单管理',
    permission: 'apple.order.view',
    kind: 'list',
    loadingTier: 'critical',
    filters: [
      {
        key: 'keyword',
        label: '搜索',
        kind: 'search',
        placeholder: '订单号、客户、平台订单号'
      },
      {
        key: 'status',
        label: '状态',
        kind: 'select',
        options: ['草稿', '待处理', '处理中', '已完成', '已退款', '已取消', '失败']
      },
      { key: 'openedAt', label: '开通时间', kind: 'date-range' }
    ],
    columns: [
      { key: 'sort', label: '排序', minWidth: 72, fixed: 'left' },
      { key: 'orderNo', label: '订单号', minWidth: 150 },
      { key: 'customer', label: '客户名称', minWidth: 140 },
      { key: 'service', label: '业务名称', minWidth: 140 },
      { key: 'account', label: '使用ID', minWidth: 190 },
      { key: 'websiteAccount', label: '客户网站账号', minWidth: 170 },
      { key: 'settlementPlatform', label: '结算平台', minWidth: 120 },
      { key: 'platformOrderNo', label: '平台订单号', minWidth: 160 },
      { key: 'receivedAmount', label: '实收金额', minWidth: 120 },
      { key: 'platformFee', label: '平台手续费', minWidth: 130 },
      { key: 'accountCost', label: 'ID成本', minWidth: 110 },
      { key: 'balanceCost', label: '余额成本', minWidth: 120 },
      { key: 'refundCost', label: '退款成本', minWidth: 120 },
      { key: 'profit', label: '利润', minWidth: 110 },
      { key: 'balanceUsed', label: '消耗余额', minWidth: 120 },
      { key: 'openedAt', label: '开通时间', minWidth: 160 },
      { key: 'dueAt', label: '到期时间', minWidth: 160 },
      { key: 'remark', label: '备注', minWidth: 160 },
      { key: 'status', label: '状态', minWidth: 100 },
      { key: 'actions', label: '操作', minWidth: 210, fixed: 'right' }
    ]
  },
  {
    key: 'customers',
    title: '客户记录',
    group: '业务数据',
    route: '/v2/customers',
    sourceSheet: '客户记录',
    permission: 'customer.view',
    kind: 'list',
    loadingTier: 'operational',
    filters: [
      { key: 'keyword', label: '搜索', kind: 'search', placeholder: '客户名称、手机、微信' },
      {
        key: 'source',
        label: '来源',
        kind: 'select',
        options: ['微信', '淘宝', '闲鱼', '抖音']
      },
      {
        key: 'tag',
        label: '标签',
        kind: 'select',
        options: ['公司客户', '个人客户', '大客户', '小客户']
      }
    ],
    columns: [
      { key: 'sort', label: '排序', minWidth: 72, fixed: 'left' },
      { key: 'name', label: '客户名称', minWidth: 150 },
      { key: 'phone', label: '手机号', minWidth: 150 },
      { key: 'wechat', label: '微信', minWidth: 140 },
      { key: 'source', label: '来源', minWidth: 110 },
      { key: 'tag', label: '标签', minWidth: 110 },
      { key: 'frequentService', label: '常开业务', minWidth: 150 },
      { key: 'remark', label: '备注', minWidth: 180 },
      { key: 'actions', label: '操作', minWidth: 160, fixed: 'right' }
    ]
  },
  {
    key: 'topup-records',
    title: '加卡记录',
    group: '记录',
    route: '/v2/records/topups',
    sourceSheet: '加卡记录',
    permission: 'apple.balance.view',
    kind: 'list',
    loadingTier: 'critical',
    filters: [
      {
        key: 'keyword',
        label: '搜索',
        kind: 'search',
        placeholder: '礼品卡尾号、ID、供应商'
      },
      {
        key: 'status',
        label: '状态',
        kind: 'select',
        options: ['加卡成功', '被赎回', '已撤回']
      },
      { key: 'changedAt', label: '变动时间', kind: 'date-range' }
    ],
    columns: [
      { key: 'sort', label: '排序', minWidth: 72, fixed: 'left' },
      { key: 'giftCardCode', label: '礼品卡号', minWidth: 190 },
      { key: 'faceValue', label: '面值', minWidth: 100 },
      { key: 'exchangeRate', label: '卡片汇率', minWidth: 120 },
      { key: 'account', label: '加入ID', minWidth: 190 },
      { key: 'supplier', label: '供应商', minWidth: 120 },
      { key: 'balanceBefore', label: '加入前余额', minWidth: 130 },
      { key: 'balanceAfter', label: '加入后余额', minWidth: 130 },
      { key: 'changedAt', label: '变动时间', minWidth: 160 },
      { key: 'status', label: '状态', minWidth: 110 },
      { key: 'actions', label: '操作', minWidth: 170, fixed: 'right' }
    ]
  },
  {
    key: 'activation-records',
    title: '开通记录',
    group: '记录',
    route: '/v2/records/activations',
    sourceSheet: '开通记录',
    permission: 'apple.activation.view',
    kind: 'list',
    loadingTier: 'critical',
    filters: [
      { key: 'keyword', label: '搜索', kind: 'search', placeholder: '订单、客户、ID账号' },
      {
        key: 'status',
        label: '到期状态',
        kind: 'select',
        options: ['1小时内到期', '23小时内到期', '7天内到期', '已到期']
      },
      { key: 'dueAt', label: '到期时间', kind: 'date-range' }
    ],
    columns: [
      { key: 'sort', label: '排序', minWidth: 72, fixed: 'left' },
      { key: 'order', label: '订单', minWidth: 150 },
      { key: 'customer', label: '客户', minWidth: 140 },
      { key: 'service', label: '业务', minWidth: 140 },
      { key: 'account', label: '苹果ID', minWidth: 190 },
      { key: 'websiteAccount', label: '客户网站账号', minWidth: 170 },
      { key: 'openedAt', label: '开通日期', minWidth: 150 },
      { key: 'dueAt', label: '到期日期', minWidth: 150 },
      { key: 'status', label: '状态', minWidth: 130 },
      { key: 'actions', label: '操作', minWidth: 120, fixed: 'right' }
    ]
  },
  {
    key: 'exchange-rates',
    title: '汇率记录',
    group: '系统',
    route: '/v2/exchange-rates',
    sourceSheet: '汇率采集',
    permission: 'apple.exchange_rate.view',
    kind: 'list',
    loadingTier: 'live',
    filters: [
      {
        key: 'keyword',
        label: '搜索',
        kind: 'search',
        placeholder: '备注、操作人'
      },
      { key: 'recordedAt', label: '记录时间', kind: 'date-range' }
    ],
    columns: [
      { key: 'recordedAt', label: '记录时间', minWidth: 170, fixed: 'left' },
      { key: 'binanceBuy', label: 'Binance 买入', minWidth: 130 },
      { key: 'binanceSell', label: 'Binance 卖出', minWidth: 130 },
      { key: 'okxBuy', label: 'OKX 买入', minWidth: 120 },
      { key: 'okxSell', label: 'OKX 卖出', minWidth: 120 },
      { key: 'averageBuyRate', label: '综合买入', minWidth: 125 },
      { key: 'averageSellRate', label: '综合卖出', minWidth: 125 },
      { key: 'midRate', label: '中间价', minWidth: 120 },
      { key: 'operator', label: '操作人', minWidth: 120 },
      { key: 'remark', label: '备注', minWidth: 180 },
      { key: 'actions', label: '操作', minWidth: 90, fixed: 'right' }
    ]
  },
  {
    key: 'options',
    title: '选项设置',
    group: '系统',
    route: '/v2/options',
    sourceSheet: '选项设置',
    permission: 'data.dictionary.manage',
    kind: 'list',
    loadingTier: 'reference',
    filters: [
      { key: 'keyword', label: '搜索', kind: 'search', placeholder: '选项名称' },
      {
        key: 'type',
        label: '选项类型',
        kind: 'select',
        options: [
          'ID状态',
          '国家',
          '客户来源',
          '客户标签',
          '业务名称',
          'ID供应商',
          '加卡供应商',
          '结算平台'
        ]
      }
    ],
    columns: [
      { key: 'type', label: '选项类型', minWidth: 150, fixed: 'left' },
      { key: 'name', label: '选项名称', minWidth: 180 },
      { key: 'parent', label: '上级选项', minWidth: 160 },
      { key: 'fixedFee', label: '固定手续费', minWidth: 130 },
      { key: 'percentageFee', label: '手续费百分比', minWidth: 140 },
      { key: 'systemFixed', label: '系统固定', minWidth: 110 },
      { key: 'status', label: '状态', minWidth: 100 },
      { key: 'updatedAt', label: '更新时间', minWidth: 160 },
      { key: 'actions', label: '操作', minWidth: 150, fixed: 'right' }
    ]
  }
] as const satisfies readonly V2ModuleDefinition[];

const moduleByKey = new Map<V2ModuleKey, V2ModuleDefinition>(
  v2ModuleDefinitions.map((item) => [item.key, item])
);

export const v2WorkbenchModules = v2ModuleDefinitions.filter((item) => item.group === '工作台');

export const v2NavigationSections: readonly V2NavigationSection[] = [
  {
    key: 'workspace',
    title: '工作台',
    items: v2ModuleDefinitions.filter((item) => item.group === '工作台')
  },
  {
    key: 'business',
    title: '业务数据',
    items: v2ModuleDefinitions.filter((item) => item.group === '业务数据')
  },
  {
    key: 'records',
    title: '记录',
    items: v2ModuleDefinitions.filter((item) => item.group === '记录')
  },
  {
    key: 'system',
    title: '系统',
    items: v2ModuleDefinitions.filter((item) => item.group === '系统')
  }
];

export function getV2ModuleDefinition(key: unknown) {
  return typeof key === 'string' ? moduleByKey.get(key as V2ModuleKey) : undefined;
}
