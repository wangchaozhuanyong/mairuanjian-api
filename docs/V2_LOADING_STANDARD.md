# V2 页面统一加载规范

本规范适用于所有当前及未来的 V2 路由业务页面。旧后台保持冻结，不允许把旧后台的
`v-loading`、`el-skeleton` 或整页遮罩写法带入 V2。

## 1. 加载状态矩阵

| 场景                       | 标准行为                                                                   |
| -------------------------- | -------------------------------------------------------------------------- |
| 路由资源加载               | 保留 V2 外壳和当前页面，只显示顶部路由进度；禁止白屏、整页卸载和交叉动画。 |
| 首次数据加载               | 没有任何成功快照时，使用 `V2AsyncRegion` 的统一骨架。                      |
| 缓存命中                   | 立即显示缓存数据，不显示骨架、遮罩或按钮闪烁。                             |
| 刷新、筛选、分页、页签切换 | 保留最后成功内容；请求超过 120ms 后由 `V2AsyncRegion` 显示区域加载层。     |
| 首次加载失败               | 显示统一错误状态、错误原因和重新加载按钮。                                 |
| 已有数据刷新失败           | 保留原内容，在区域顶部显示错误和重试；禁止清空列表。                       |
| 空数据                     | 只有请求成功后才能显示空状态，不能把加载中或失败误报为空。                 |
| 权限不足                   | 使用统一 forbidden 状态，不渲染无权限业务操作。                            |
| 写操作                     | 只在当前按钮、行、抽屉或弹窗显示 loading，并阻止重复提交。                 |

## 2. 强制实现方式

- 每个 V2 路由页面必须使用 `V2AsyncRegion`；主列表使用 `page`，抽屉、页签子列表和独立数据块使用
  `section`。
- 每个 V2 模块必须在 `V2ModuleDefinition.loadingTier` 声明缓存等级，并通过
  `useV2ModuleRefresh({ moduleKey, scope, load })` 注册页面激活刷新。
- `resolved` 表示该区域至少成功返回过一次，不能用 `items.length` 判断；成功空列表也属于
  resolved。
- 远程请求开始前不得清空已提交的列表、表格列或详情；快速连续请求必须用请求序号或中止信号保证
  最后一次请求生效。
- 查询缓存等级固定为：`critical` 15 秒、`operational` 60 秒、`reference` 5 分钟、`live`
  30 秒。写操作成功后失效相关 scope，退出登录清空全部 V2 查询缓存。
- 加载区域必须具有 `aria-busy`；状态文案通过 live region 或 `role="status"` 提供；动态动画必须
  支持 `prefers-reduced-motion`。

## 3. 禁止写法

- V2 路由页面直接使用 `v-loading`、`el-skeleton`、`ElLoading`。
- 直接拼装 `<V2PageState state="loading">` 或复制页面专用 skeleton、mask、overlay。
- 在 `onActivated` 中无条件调用页面加载函数。
- 请求开始时执行 `items = []`、销毁表格 `key` 或用空白占位替换已有内容。
- 缓存命中仍显示 loading，或把刷新失败、权限失败显示成“暂无数据”。
- 为绕过检查添加无说明例外。确需例外时必须先建立清理任务并写明期限。

## 4. 新页面示例

```vue
<V2AsyncRegion
  :loading="loading || isInitialLoading"
  :resolved="hasLoadedOnce"
  :error="loadError"
  loading-title="正在加载订单"
  refreshing-title="正在更新订单"
  error-title="订单加载失败"
  @retry="loadOrders"
>
  <OrderList />
</V2AsyncRegion>
```

```ts
const { hasLoadedOnce, isInitialLoading } = useV2ModuleRefresh({
  moduleKey: 'orders',
  scope: 'orders',
  load: loadInitialData
});
```

新增或修改 V2 页面后必须运行：

```bash
npm run check:v2-loading-standard
npm run acceptance:v2-navigation-performance
```
