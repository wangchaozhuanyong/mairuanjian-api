# V2 全站设计 QA

## 对比目标

- source visual truth path:
  `/Users/wangchao/.codex/generated_images/019fa7ef-a32f-7ac0-a969-df81baba0de1/call_cp4sNboveFXu7UdUlAo9OGus.png`
- login source visual truth path:
  `/Users/wangchao/.codex/generated_images/019fa7ef-a32f-7ac0-a969-df81baba0de1/call_EX1oyPcwuyy813JBCgULQ9pM.png`
- implementation URL:
  `http://127.0.0.1:5374/v2/workbench/order-entry`
- implementation screenshot path:
  `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/order-entry-1280x720-v2.png`
- final comparison path:
  `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/compare-order-entry-v2.png`
- typography implementation screenshot path:
  `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/order-entry-1280x720-typography-light.png`
- typography full comparison path:
  `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/compare-order-entry-typography.png`
- typography focused comparison path:
  `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/compare-order-entry-typography-focus.png`
- account drawer typography screenshot path:
  `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/accounts-drawer-1280x720-typography-light.png`
- account drawer before/after comparison path:
  `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/compare-accounts-typography-before-after.png`
- login implementation screenshot path:
  `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/login-1750x995-v2.png`
- login final comparison path:
  `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/compare-login-v2.png`
- state: 已登录、浅色主题、订单录入空表单、实时核算等待匹配

## 视口与归一化

- source pixels: `1487 × 1058`
- implementation pixels: `1280 × 720`
- implementation CSS viewport: `1280 × 720`
- device scale factor: 浏览器默认密度
- normalization:
  source 等比缩放到宽度 1280 后，从顶部裁取 `1280 × 720` 的同一首屏区域；
  implementation 保持原始 `1280 × 720`。最终左右并排图为 `2560 × 720`。
- 限制:
  参考图与运行浏览器原始纵横比不同，因此本次像素对比聚焦首屏的信息架构、密度、导航、
  表单分区和核算侧栏，不对参考图首屏以下的内容做伪精确判断。
- login normalization:
  登录参考图 `1487 × 1058` 等比缩放并居中填充到实现视口 `1750 × 995`；
  实现截图保持原始 `1750 × 995`，最终左右并排图为 `3500 × 995`。

## 全视图对比证据

- 图1的深海军蓝侧栏、深色顶栏、白色工作区、钴蓝选中态、紧凑表单和右侧核算栏已经对应到实现。
- 页面只保留顶栏左侧一个页面标题；业务区不再重复放置第二个大标题。
- 侧栏主导航保持单开手风琴，子导航选中态和图标体系一致。
- 订单录入的三段任务结构、右侧余额/成本/手续费/利润摘要与参考图保持同一层级。
- 登录页、续费、加卡、ID、订单、客户、加卡记录、开通记录、汇率和选项设置均在浏览器中逐页检查。
- 登录页的左右分栏、品牌、主文案、三项能力、主题开关、状态、表单标题、字段标签、输入图标、
  登录按钮和安全提示已经按登录参考图重新对齐。

## 聚焦区域证据

首屏并排图已经同时保留完整侧栏、顶栏、三段订单表单与右侧核算栏，关键文字和控件在原始图中可读，
登录并排图完整保留了左右两栏和全部登录文字，关键控件同样可读，因此没有额外裁切局部图。
另对新增 ID 抽屉、登录/工作台深色主题、侧栏收缩和全局搜索进行了独立浏览器检查。

## 必查设计面

- Fonts and typography:
  全站统一使用以 PingFang SC 为首选的中文无衬线字体栈，并通过公共令牌固定常规、正文、标签、
  小字和标题的字号、字重与行高。Element Plus 抽屉、弹窗、表格、表单、按钮和浮层均继承同一字体；
  表单标签从浏览器继承的 16px 修正为 13px/600，输入内容、表格正文为 13px/400，表头为
  12px/600，页面标题为 18px/600。非标准的 650/720/750 字重已清除，未发现截断、挤压或异常换行。
- Spacing and layout rhythm:
  64px 顶栏、230px 展开侧栏、68px 收缩侧栏、紧凑工具栏和表格行高一致；卡片改为轻边框和小圆角，
  没有大阴影或大面积无意义留白。
- Colors and visual tokens:
  浅色主题使用 `#f5f7fa` 页面底色、白色表面、`#2563eb` 主色和深海军蓝导航；
  深色主题覆盖页面、表格、表单、状态和抽屉并可持久化。
- Image quality and asset fidelity:
  目标为内部工作台，没有照片、插画或非标准品牌图像；所有功能图标来自现有 Element Plus 图标库，
  未使用 emoji、CSS 图形或手工 SVG 替代。
- Copy and content:
  删除顶部和空状态中残留的“真实数据、真实扣款、真实入账”等装饰性真实性措辞；
  登录标题、字段标签、占位文字、安全说明和左侧能力文案与参考图一致；
  保留业务状态、脱敏、审计、权限和错误信息。
- Accessibility and interactions:
  导航、主题、搜索、通知、表单和抽屉均使用语义化控件及可访问名称；
  单开导航、侧栏收缩、主题持久化、搜索跳转和抽屉开关均已验证。
- Responsiveness:
  项目内桌面与 `390 × 844` 移动端导航性能验收通过；移动工具栏折叠、记录卡片和状态连续性通过现有验收脚本。

## Findings

当前没有遗留的 P0、P1 或 P2 设计问题。

### Comparison history

1. 首次对比发现 `[P2]` 订单录入分组层级比图1弱，三个业务阶段只有普通文字标题。
   - fix:
     在 `V2OrderEntryView.vue` 中加入 1/2/3 步骤标记，并在
     `order-entry.css` 中补充圆形步骤编号和分组对齐。
   - post-fix evidence:
     `artifacts/design-qa/compare-order-entry-v2.png` 显示三段任务流与参考图的扫描层级一致。
2. 逐页检查发现 `[P2]` 开通和加卡记录空状态仍出现“真实扣款/真实入账”措辞，与已确认的全局删除规则冲突。
   - fix:
     改为“完成扣款并确认开通”和“没有入账记录”。
   - post-fix evidence:
     全局文本扫描无目标措辞，开通记录和加卡记录路由重新渲染正常。
3. 用户复核发现 `[P1]` 登录表单文字和控件没有还原参考图。
   - evidence:
     旧实现使用 `FieldHelpLabel`，但 V2 未加载旧后台帮助按钮样式，导致标签旁出现原生问号按钮；
     标题为“欢迎回到工作台”，输入框缺少参考图中的前置图标与标准间距。
   - fix:
     删除登录页帮助按钮，改为参考图的“管理员登录”标题、完整 MFA 标签和安全提示；
     使用 Element Plus 用户/锁/密钥图标，统一 56px 输入框与按钮，并补齐左侧三项能力图标和页脚。
   - post-fix evidence:
     `artifacts/design-qa/compare-login-v2.png` 显示登录页文字层级、表单间距和图标位置已与参考图一致。
4. 用户复核发现 `[P1]` 全站各区块字体层级不统一。
   - evidence:
     `codex-clipboard-2994c0cd-f57a-46ba-aca9-d7edf6c75f01.png` 中主导航、表格和新增 ID
     抽屉分别呈现不同字号与字重；浏览器计算样式确认抽屉标签为 16px/400，而表头为 11px/700，
     且项目中存在 650、720、750 等非标准字重。
   - fix:
     在 `base.css` 建立全站字体、字号、字重和行高令牌，通过 Element Plus 字体变量和浮层选择器覆盖
     表单、抽屉、弹窗、表格、按钮、标签和分页；在 `v2.css` 按导航、标题、正文、辅助信息、表头、
     数值摘要等语义角色统一排版，并清理所有非标准字重。
   - post-fix evidence:
     `artifacts/design-qa/compare-order-entry-typography-focus.png` 显示导航、页面标题、步骤标题、字段标签
     和正文层级与图1保持一致；`artifacts/design-qa/compare-accounts-typography-before-after.png` 显示新增
     ID 抽屉的标题、字段标签、输入内容、资料状态和操作按钮已经归入同一字体体系。浏览器计算样式确认
     主导航、页面标题、表格、抽屉和表单均使用同一 PingFang SC 字体栈及标准 400/500/600/700 字重。

## Primary interactions tested

- 单开手风琴主导航
- 侧栏展开与收缩
- 浅色/深色主题切换与刷新持久化
- 全局模块搜索并跳转到汇率记录
- 选项类型切换
- 加卡记录双视图
- 新增 ID 抽屉打开和关闭
- 10 个 V2 业务路由加载、数据、空状态及分页外壳
- 登录页浅色/深色主题开关
- 浏览器控制台无运行错误；仅有 Vite 开发连接和热更新日志

## Follow-up polish

- `[P3]` 参考图使用填充后的订单示例，而当前实现截图是空表单状态；这是数据状态差异，不是布局缺失。
- `[P3]` 参考图原始纵横比与浏览器视口不同，最终生产验收可再补一张目标桌面尺寸截图作为存档。

---

# 本轮 V2 布局与标题说明规范修复

## Source and implementation

- reference screenshots:
  - `/var/folders/y2/73zzsdhn3d78m_qqhkb2lrq80000gn/T/codex-clipboard-8015f0c5-2d89-4cd5-9e5e-fc28aba80fbb.png`
  - `/var/folders/y2/73zzsdhn3d78m_qqhkb2lrq80000gn/T/codex-clipboard-c90c9746-ed55-448c-90b7-2fc5c5afc555.png`
  - `/var/folders/y2/73zzsdhn3d78m_qqhkb2lrq80000gn/T/codex-clipboard-45a58966-47ff-495c-bee9-4e888005acf3.png`
  - `/var/folders/y2/73zzsdhn3d78m_qqhkb2lrq80000gn/T/codex-clipboard-07848c97-8c3c-4ed5-8c9a-ad2d8b55d1de.png`
- implementation URLs:
  - `http://127.0.0.1:5374/v2/workbench/renewals`
  - `http://127.0.0.1:5374/v2/workbench/order-entry`
- combined comparison input:
  `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/layout-standard/layout-fix-reference-comparison.png`
- implementation screenshots:
  - `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/layout-standard/renewals-1920x900-layout-fix.png`
  - `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/layout-standard/renewals-1440x900-layout-fix.png`
  - `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/layout-standard/renewals-390x844-layout-fix.png`
  - `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/layout-standard/order-entry-title-help-open-1440x900.png`
  - `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/layout-standard/order-entry-title-help-390x844-clean.png`
  - `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/layout-standard/options-title-help-light-1440x900.png`
  - `/Users/wangchao/Desktop/源码文件夹/ai软件代充管理软件/artifacts/design-qa/layout-standard/options-title-help-dark-1440x900.png`

## Viewport and state

- desktop: `1920 × 900`、`1440 × 900`
- mobile: `390 × 844`
- themes: 浅色与深色
- data state: 续费列表空状态、订单录入空表单、选项设置正常数据状态
- normalization:
  用户截图与实现截图均保留组件原始宽高比；最终对比输入按问题类型把“修复前/修复后”放在同一画布中，
  对状态条、表头、筛选栏和标题区逐项检查。

## Full-view and focused evidence

- 状态统计条在桌面端平均分为四列，`1920 × 900` 和 `1440 × 900` 均无横向或纵向滚动槽；
  `390 × 844` 为两列自动换行，五项状态时最后一项占满末行。
- 续费表格在空状态下仍铺满容器；表头宽度与外壳一致，不再停在左半边。
- 加卡记录等最小列宽确实超过容器的表格只在表格内部滚动，页面本身不产生横向溢出。
- 续费筛选栏按四个真实区块排布，搜索框吸收剩余空间，筛选项保持稳定宽度，按钮组固定靠右；
  平板双列、手机单列均完整铺满。
- 订单录入的“订单资料”“实时核算”和三个步骤说明均改为标题右侧问号；区块高度减少且没有重复副标题。
- “重置表单”“重新匹配”两个无业务价值的图标按钮已删除，候选 ID 自动匹配、失败重试和成功清理流程保持不变。

## Findings and comparison history

1. `[P1]` 状态条通过 `overflow: auto` 暴露无效滚动槽。
   - fix: 改为显式等宽 Grid，桌面按状态数量平分，窄屏两列换行。
   - post-fix evidence:
     `renewals-1920x900-layout-fix.png`、`renewals-390x844-layout-fix.png` 和同屏对比图均未发现滚动槽。
2. `[P1]` V2 表格全局 `fit: false` 导致空状态表头无法填满容器。
   - fix: 全局恢复 `fit: true`，稳定窄列保留固定宽度，内容列通过 `min-width` 吸收剩余空间。
   - post-fix evidence:
     `1920 × 900` 下表格与外壳同宽；超宽表格只在 `.el-scrollbar__wrap` 内部滚动。
3. `[P2]` 续费工具栏存在七列定义但只有四个实际区块，右侧留下幽灵轨道。
   - fix: 桌面四列、平板两列、手机一列，搜索和操作区按断点占满。
   - post-fix evidence:
     浏览器计算网格轨道为 `1053px 210px 190px 148px`（1920）和
     `573px 210px 190px 148px`（1440）。
4. `[P1]` 标题下方副文案占用垂直空间，订单录入同时存在两个无效刷新类按钮。
   - fix: 新增共享标题组件并复用问号帮助能力；删除两个无效按钮和对应图标引用。
   - post-fix evidence:
     订单录入存在五个 32px 问号入口、零个旧副标题元素、零个旧按钮；选项设置与加卡记录同类说明已同步。

当前没有遗留的 P0、P1 或 P2 设计问题。

## Primary interactions tested

- 问号提示鼠标入口、键盘聚焦、点击固定和 `Esc` 关闭
- 问号触发区在桌面和手机均为 `32 × 32`
- 深色/浅色主题下的提示层、文本、边框和焦点环
- 续费页搜索、筛选、刷新和查询操作区
- 订单录入自动匹配、错误重试入口和提交后的表单清理逻辑未被改动
- 10 个 V2 路由在 `1440 × 900` 下逐页检查，均只有一个页面级 `h1` 且无页面横向溢出

## Follow-up polish

- `[P3]` 浏览器自动化的指针移动未稳定触发 CSS `:hover` 状态；组件保留 `mouseenter` 行为，
  点击、键盘聚焦和 `Esc` 已完成运行时验证。

final result: passed
