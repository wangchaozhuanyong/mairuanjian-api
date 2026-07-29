# Design QA：订单录入快捷新增客户

## Comparison Target

- source visual truth:
  `/Users/wangchao/.codex/generated_images/019fa9cf-8e11-7f41-89e3-f66145a00096/call_qZM9lzBNeByU9Qp57BkUeWPj.png`
- implementation screenshot:
  `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/qa-artifacts/v2-order-entry-quick-customer-drawer.png`
- order-entry screenshot:
  `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/qa-artifacts/v2-order-entry-quick-customer-wide.png`
- full-view comparison:
  `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/qa-artifacts/v2-order-entry-quick-customer-comparison.png`
- focused comparison:
  `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/qa-artifacts/v2-order-entry-quick-customer-focused-comparison.png`
- state: 管理员已登录、浅色主题、订单录入空白草稿、右侧“新增客户”抽屉打开
- viewport: 1440 × 900 CSS px
- source pixels: 1487 × 1058
- implementation pixels: 1440 × 900
- density normalization: 浏览器截图像素与 CSS viewport 一致，按 1x 比较；全景对照将源图等比缩放到
  900px 高，输出 2704 × 900；局部对照分别裁剪抽屉并统一到 900px 高，输出 1002 × 900。

## Findings

- [P3] 抽屉上下文说明比设计稿更强调
  - Location: `V2QuickCustomerDrawer` 顶部。
  - Evidence: 设计稿使用标题下短说明；实现使用浅蓝提示条。
  - Impact: 不影响任务完成，且更清楚说明“保存后自动回填”，但视觉权重略高。
  - Fix: 后续若追求像素级一致，可为 `V2FormDrawer` 增加 description 插槽并移除提示条。

- [P3] 状态控件和备注上限沿用现有业务约束
  - Location: 客户新增抽屉的“资料状态”“备注”。
  - Evidence: 设计稿为状态选择器和 2000 字备注；实现复用现有客户模块的启停开关和 500 字备注。
  - Impact: 属于现有产品约束，不影响左标签布局或快捷新增流程，也与用户提供的现有客户抽屉参考一致。
  - Fix: 不建议仅为视觉一致修改接口约束。

## Required Fidelity Surfaces

- Fonts and typography: 实现沿用 V2 全局中文系统字体、13px 表单字号和半粗标签；标题、标签、提示、
  占位符层级清楚。没有异常截断；订单页“预计平台手续费”标签已从 96px 调整为 112px。
- Spacing and layout rhythm: 抽屉为 580px，104px 左标签，控件占满余宽；字段节奏、分隔线、底部固定
  操作区与源图一致。订单页客户字段横跨整行，新增按钮与选择器同排，无重叠。
- Colors and visual tokens: 使用现有 V2 蓝色、边框、遮罩和表面色 token；对比度与源图方向一致，没有
  另造色板。
- Image quality and asset fidelity: 此流程没有照片、插画或品牌位图；新增图标复用 Element Plus 图标，
  未使用手绘 SVG、emoji 或 CSS 假图。
- Copy and content: “新增客户”“保存并选中”“保存后将自动回填到当前订单”明确表达无跳转闭环；
  现有订单、客户字段名称保持不变。

## Interaction Evidence

- “新增客户”按钮可从订单客户字段直接打开右侧抽屉。
- 客户名称填写后，“保存并选中”按钮从禁用变为可用。
- 点击取消可正常关闭抽屉。
- 在订单页先填写“客户网站账号”，打开并取消客户抽屉后，订单草稿值仍然保留。
- 为避免污染真实客户数据，浏览器 QA 未提交测试客户；创建 payload、返回值映射和自动回填逻辑由
  `quick-customer.spec.ts` 覆盖。

## Comparison History

1. 第一轮全景和抽屉局部对照未发现 P0/P1/P2 视觉差异；左标签、右侧抽屉、字段对齐、遮罩和底部操作区
   均符合选定方案。
2. 发现订单页较长标签在 96px 宽度下换行，作为 P3 调整为 112px；构建、类型检查、测试和 UI 门禁通过。
3. 调整后浏览器安全策略阻止本地页面刷新及继续读取，无法取得最终样式的复查截图，也无法完成窄屏
   viewport 和控制台复查。未尝试切换浏览器或绕过策略。

## Implementation Checklist

- [x] 订单客户字段增加快捷新增入口。
- [x] 右侧抽屉复用正式客户创建 API。
- [x] 创建成功自动加入客户选项并选中。
- [x] 取消抽屉保留订单草稿。
- [x] V2 静态顶部标签清零并加入自动门禁。
- [x] 桌面目标视图完成全景与局部对照。
- [ ] 浏览器策略解除后复查 112px 标签最终截图、窄屏断点和控制台错误。

## Final Result

final result: blocked

Blocker: 浏览器安全策略在最后一次样式调整后阻止本地页面刷新与继续检查，当前没有调整后的最终截图、
窄屏截图和控制台复查证据。
