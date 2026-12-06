# Trade Helper iOS 首版开发计划

Apple 自动审核报告 1.0.0（Build 8）首次启动后闪退，状态为 **Unresolved Issues**。同一构建已在用户的 iPhone 上通过 TestFlight 冷启动。已补上启动时网络无响应的超时恢复和发布包诊断。正式候选 Build 9 已通过 Release 模拟器冷启动和签名检查，并加入原 TestFlight 内测组，待确认同一构建的 iPhone 冷启动与记录载入后重新送审。首发选中 148 个国家或地区，暂缓欧盟 27 个店面。澳大利亚用作定价基准。首版免费，评级 18+，审核通过后手动发布。公开支持页、隐私政策、App Privacy 标签、审核演示账户、ECB 内容权利和一张原生商店截图已配置。正式汇率已切换并通过云端回归。Apple 授权撤销还需真机验证。界面使用英文。见[最新版效果图](design/current-ui/README.md)与[上架前检查](APP_STORE_REVIEW.md)。

## 1. 首版目标

交付面向外汇和黄金交易员的 iPhone 交易日志。完整流程为 Apple 登录、配置策略和品种、新建交易并估算手数、依次推进四个阶段、平仓、查看复盘和免费导出 CSV。用户从空白 History 开始，记录只来自在 App 内创建的交易。同一 Apple 账户重装或换手机后可以找回记录。

首版范围为手动记录、每日参考汇率和免费功能。月订阅、历史交易导入、券商连接和实时行情留到后续版本。

## 2. 技术架构

- **客户端与构建。** Expo、React Native、TypeScript、Expo Router。Windows 上运行 Metro。Codemagic 在远程 macOS 上运行 Expo Prebuild、Xcode 构建和签名，提供注册设备可安装的开发版与 TestFlight 发布版。首版构建使用 Codemagic。
- **账户与安全。** 原生 Sign in with Apple 接 Supabase Auth。首次登录建立用户资料和账户设置，保存设备时区作为账户时区。显示名和可选电话可编辑，邮箱只读。登出需确认，并清除设备会话及用户缓存。删除账户需确认，由服务端撤销可用的 Apple 授权、分批清理私有截图、删除账户数据并结束会话。部分失败时可在重新打开 App 后继续。缺少 Apple 授权凭证时仍完成账户删除，并在结果中显示手动解除 Apple 关联的步骤。
- **数据库。** Supabase Postgres 保存账户、设置、策略及条件、品种和策略关联、交易、余额变动及汇率。截图存私有 Storage，数据库和文件都按用户身份隔离。金额、价格、汇率和手数使用十进制定点运算。
- **写入接口。** `saveDraft`、`activateTrade`、`advanceTrade`、`closeTrade` 和 `updateAccountSettings` 经受身份保护的服务端接口执行。服务端校验权限、状态、容量和账户规则。推进、平仓、余额修改等写入需要处理并发和重复提交。每个成功写入在同一事务记录账户数据版本。分页前后核对版本，期间有变更就重新读取。App 回到前台时先查询当前版本和账户删除状态。版本一致时沿用已加载的记录，查询失败时保留上次同步的内容，可直接重试。写入回执发现其他设备已有更新时，重新同步后再显示结果。签名材料与服务端密钥分别保存在 Codemagic 和 Supabase。

## 3. 功能与业务规则

| 模块 | 首版交付 |
|---|---|
| Overview | 累计净盈亏曲线、胜率、平均盈利／平均亏损、已平仓笔数、最大回撤使用同一批筛选后的平仓数据。筛选支持品种、策略、报表币种和 1M／3M／1Y／All。曲线从所选范围的零点开始，横轴按账户时区的日期分布，平仓日更新累计盈亏。最大回撤取曲线最大峰谷跌幅。余额和默认风险显示当前账户设置。 |
| Trades | Active、Drafts、History。四个阶段箭头显示当前笔数。New Trade Idea 和 Edit Trade Draft 共用 Market 选择、条件表单、风险摘要和紧凑上限提示。可从选择器添加 Market、添加并关联新策略，或关联已有策略，完成后回原表单继续。History 支持品种和策略多选、平仓日期范围及排序，默认最新在最上。History 卡片左滑显示 Delete，确认后才删除。Trade Record 显示 Entry、Exit、Lot Size 及原币种的已保存 Risk Amount，可分别展开条件和笔记，可添加、查看、替换或移除一张截图。 |
| Strategies | 新增、点击编辑、选内置图标、左滑删除。保存时至少有 1 个且最多 15 个条件，支持文字、单选、多选、数字和是／否，可排序、编辑选项及设置必填。既有空策略仍可使用。编辑时需补上条件再保存。新增和编辑均支持 Override Risk。删除策略后，已有交易仍显示保存时的策略名称和条件。 |
| Markets | 搜索内置品种，可添加自定义品种、左滑移除或关联多个策略。没有策略时提供 Create Strategy 入口。新建和编辑草稿从 My Markets 选品种，再选该品种关联的策略。账户币种和品种搜索使用本地目录。 |
| Settings | Profile、Position Sizing、免费 CSV、Contact Support、Privacy Policy、确认登出与确认删除账户。客服用系统邮件编辑器带入主题、内容和可选截图。正式隐私政策使用公开网页，App 内保留收集内容、使用目的和联系入口。 |

### 交易推进、上限与余额

- 每笔交易使用一个 ID。Draft 可转为 Idea，新建表单也可直接进入 Idea。Active 依次推进 **Idea → Conditions Met → Order Placed → In Trade**，平仓后进入 History。卡片从上一阶段消失，前后两阶段的数字一起更新。
- 品种、策略、方向、Entry、Stop Loss 和必填条件的输入值齐备后可保存。Take Profit 可为空。在 Idea 详情逐项标记 Met／Not Met，全部必填条件达到后才可继续。加入 Workflow 时记录策略、条件和风险计划快照。
- Active 合计、Drafts、Strategies、Markets 各有 50 条上限。History 无条数上限。云端读取按交易 ID 分页，列表只渲染视口附近的卡片。Active 满额时停用加入 Workflow，Draft 满额时停用新增草稿，已有草稿仍可编辑。只有达到上限才显示紧凑提示，两个原因同时生效时共用提示区并各占一行。各 Active 阶段可左滑删除，删除前确认。
- 月度亏损上限默认 5 笔，可编辑。按账户时区统计当月已平仓且净盈亏为负的交易。达标后暂停加入 Workflow 及尚未开仓的阶段推进。草稿仍按容量规则保存，已有 In Trade 记录仍可平仓。下月 1 日重置。
- Order Placed 展示只读的计划价格、手数和风险金额。In Trade 可修改 Filled Entry 并撤回未保存的输入。只读的 Stop Loss、Take Profit、Risk Amount 和 Lot Size 分成两列，风险金额和手数取自建单快照。详情页会同步其他设备保存的成交价。Close Trade 顶部完整显示 Filled Entry 和 Stop Loss，大字号时改成上下布局。平仓时填写出场价、平仓时间、扣费后的净盈亏和可选笔记。R 值为方向调整后的出入场价差除以入场价与原止损价的绝对差。分母为零时显示 NA。平仓、进入 History 与余额加减必须原子提交，重复请求只结算一次。
- 账户有 Active 记录时暂停更换账户币种。处理完 Active 后可更换，同时确认新币种的余额。历史按原币种保存和导出。Overview 默认看当前币种，可切换查看旧币种表现。已有草稿重开时按新币种重新估算。手动改余额记录余额调整。
- 删除录错的已平仓交易会移除该笔的历史记录、复盘指标、CSV 数据及月度亏损计数。该笔原盈亏仍计入当前余额时，在删除事务中冲回一次。后来手动重设过余额或更换账户币种时，保留新的余额。到账的删除回执用于清理附带的私有截图。Risk Amount 使用加入 Workflow 时保存的风险金额，缺少快照的旧记录显示 NA。

### 风险、手数与汇率

- 先取策略覆盖，否则用 Overview 默认风险。两种方式均支持百分比或固定金额。固定金额可选择币种，跨币种时先转换到账户币种。再根据整个账户本月最后一笔平仓的盈亏应用用户保存的倍率。没有本月记录或最后一笔打平时用 100%。默认风险为 1.5%，初始盈亏倍率各为 100%，最终风险上限为当前余额的 5%。
- 品种自动带入已核对的 pip 大小、每手单位数和可用手数步长。每手止损金额为入场及止损绝对价差乘以每手单位数，再从报价币种换为账户币种。用最终风险金额除以每手止损金额，按步长向下取整。已知每手单位数但缺品种步长时，使用 Settings 默认的 0.01 lots。低于已知平台最小手数时显示提示。规格未知的自定义品种可手动记录，估算手数显示 NA。
- Supabase 每天于 22:00 UTC 从 Frankfurter 的 ECB 专用接口批量拉取最近七天的 EUR 基准汇率，在悉尼次日 08:00 或 09:00 执行。只缓存和 ECB 官方报价一致的记录，用最近共同日期计算交叉汇率。上游查询失败或缺少更新时接续使用最近一次有效的 ECB 缓存。App 回到前台或浏览器恢复网络时会重新读取，读取失败时保留本次会话最新可用报价和原日期，并提供重试。支持的汇率注明 ECB 来源。缺少跨币种报价时，手数显示 NA，用户仍可记录交易。同币种直接计算。已有交易保存原汇率、日期和估算手数。使用固定输入与汇率核对 Myfxbook 的 EUR/USD、GBP/JPY 和 XAU/USD 案例。

### 免费 CSV

按账户时区选 From／To，包含起止两天，按平仓时间从新到旧，每笔一行。列顺序固定为：

```csv
Closed At,Instrument,Strategy,Side,Entry,Stop Loss,Take Profit,Exit,Lot Size,Net P&L,P&L Currency,R Multiple,Trade Notes
```

金额和 R 值为可计算数字，币种独立存列，缺失值留空。文件用 UTF-8，正确转义逗号、引号和换行，通过 iOS 分享菜单保存或分享。分享菜单结束后清理 App 内生成的临时副本。详细条件和截图在 Trade Record 查看。

## 4. 实施顺序

1. **工程与真机。** 建立五个标签、隔离的测试和生产 Supabase 环境、Codemagic 签名与 TestFlight 流程。验证 Windows 联调和 iPhone 安装。
2. **账户与基础配置。** 完成 Apple 登录、账户初始化、Strategies、Markets 和数据权限。
3. **交易与计算。** 完成共享汇率缓存、风险计算、草稿、阶段推进、平仓和余额结算。
4. **复盘与发布。** 完成 Overview、History、截图、免费 CSV、客服、隐私及账户删除。配置正式支持邮箱、隐私网址、Apple 签名及 App Store Connect 权限。内测通过后按已授权的发布范围推进。发布后查看构建错误和每日汇率任务结果。

## 5. 验收及持续维护

开发期间更新下表状态，并在「证据」中记录对应的测试结果、可复现步骤、真机构建号或缺陷链接。实施中的产品变更先写回相关规则和验收条目，再同步受影响的实现。缺失的真机或外部服务验证保留待验状态。

| 编号 | 必须通过的验收 | 状态 | 证据 |
|---|---|---|---|
| A01 | 真机安装 TestFlight 构建，首次 Apple 登录、账户配置、再次登录和换机／重装恢复均通过。 | 签名和真机内测通过，恢复待验 | Expo iOS bundle 导出通过，Apple 登录 entitlement 已核对。Codemagic 已配置无需 Apple 签名的 `ios-native-check` 原生编译，以及开发版和 TestFlight 工作流。编译镜像固定为 Xcode 27.2。从 GitHub 提交 `e4204ed` 干净检出，在没有 `.env` 和预装依赖的情况下成功完成 `npm ci`、18 项测试、Expo 依赖一致性检查及 iOS bundle 导出。已用 SDK 58 随附模板验证 `TradeHelper.xcodeproj`、共享 Scheme 与 CocoaPods 目标一致，并与 GitHub `main` 的无签名工作流核对。2026-12-03，Codemagic 通过 HTTPS 接入公开仓库，使用 GitHub `main` 提交 `27f2fd0` 在 macOS M2、Xcode 27.2 上完成 首轮无签名编译。安装与验证、Expo Prebuild、CocoaPods 和 Xcode Release 编译全部通过。构建日志显示 `BUILD SUCCEEDED`，构建页保留日志归档。内部上传工作流使用 `TestFlight Internal Testing Only` 导出，关闭两个审核提交。已注册应用的 Bundle ID 并启用 Sign in with Apple，创建 App Store Connect 应用和 `Trade Helper Internal` 测试组。该组采用手动分发，已验证账户持有人是组内唯一测试员。App Store Connect API 权限已获批准，Codemagic 已关联 `trade_helper_apple` 并保存应用级内测变量。提交 `a8fc7c8` 通过 19 项自动化测试和真实内测后端预检。内部构建可在公开客服邮箱与隐私政策网址待配置时签名，相关功能保留待验。已创建 Apple Distribution 证书，并为 `com.tradehelper.journal` 创建并导入 App Store 分发描述文件。Codemagic 已启动 首轮 TestFlight 内部签名构建，第一轮在访问 Supabase 匿名同步检查时超时，未产生上传。真实后端复查通过。提交 `bc3bd5f` 增加有限重试和接口级错误提示，20 项自动化测试通过，已发起 第二轮内部构建。第二轮预检发现数据库授权偏离原迁移，未产生上传。迁移 `202612030007_restore_journal_grants.sql` 已部署，恢复了表和 RPC 的限定授权。核对云端 10 个 RPC 的实际授权，匿名角色全部不可执行，已登录角色仅可执行 5 个 App 接口。正式环境的 Apple 登录开关、匿名权限检查、双会话并发平仓、数据与截图隔离及删除测试均复验通过。已发起 第三轮内部构建，对应提交 `091cd48`。第三轮已通过云端权限预检和构建号查询。原签名命令误扫描到第三方依赖 Xcode 工程，未上传。提交 `12bc8ef` 将签名范围限定为 Trade Helper 主工程，已启动 更新后的签名构建。第四轮原生签名构建完成，IPA 核对 `com.tradehelper.journal`、构建号 1 和 Apple 登录签名权限。Codemagic 返回上传成功。Apple 完成处理后显示 `Ready to Test` 和 `Internal`，已将 1.0.0（1）分配给 Trade Helper Internal。组内有 1 位测试员及 1 个构建，Apple 状态为 `Testing`。首个构建分发时，真实 iPhone 安装和 Apple 登录仍待验证。已验证 TestFlight 工作流在构建和签名前检查发布配置、Supabase Apple 开关及同步接口。已在当前 Supabase 项目应用全部迁移。Supabase 现已为 `com.tradehelper.journal` 启用原生 Apple 登录。真实 Auth 接口返回 Apple 已启用，匿名同步仍返回 HTTP 401 和 PostgreSQL 权限错误 `42501`。真机登录待验证。已验证 Expo 在预生成阶段写入 TestFlight 构建号，发布步骤在上传前检查 IPA 的 Bundle ID、构建号和主程序签名里的 Apple 登录 entitlement。本地模拟 IPA 已验证缺失 Apple 权限和签名应用标识不匹配时会拒绝上传。Build 6 已完成真机内测，换机与重装恢复待专项复验。 |
| A02 | 五个模块逐项对照效果图与计划，在常见 iPhone 屏幕上检查加载、空状态、返回、键盘遮挡、滚动和错误恢复。 | 本地通过，待真机 | 五个模块已在 393px 浏览器视口走查，另核对 320px 无横向溢出。浏览器脚本输出交易表单、Overview、History 和工作流截图。已与设计稿核对四段箭头、阶段计数、详情中的实心蓝点、完成勾和锁定状态。752 条历史的手机视口回归验证首屏只渲染部分卡片、列表可滚动、筛选和排序仍可使用。记录未变时回到前台只请求一次同步状态。模拟失败后可从当前表单直接重试，已填价格保留。 |
| A03 | 创建、编辑、删除策略与品种，条件类型、必填、数量上限及多策略关联验证通过。 | 本地及云端通过，待真机 | 浏览器验证策略与品种的创建、编辑、删除和多策略关联。真实 Supabase 接口也已验证创建、编辑、删除、解除关联及保留历史快照。PostgreSQL 验证 50 条容量限制和删除后的快照。左滑手势待真机复测。 |
| A04 | 从新建或编辑草稿走通四阶段和平仓，上一阶段消失且计数一致。覆盖必填未达标、同时满额、月度限制、重复点击及提交失败重试。 | 本地通过，待端到端 | 浏览器走通草稿恢复、必填条件、四阶段及平仓。恢复后重新选择同一品种或策略，已保存的交易条件和价格保留。逐步核对加入 Workflow 后四阶段的 `1`／`0` 计数变化，验证取消必填条件会重新锁定下一步。PostgreSQL 测试覆盖顺序、月度限制、Active 与 Draft 的 50 条上限和重复提交。浏览器验证三种满额原因同时出现时提示位于按钮上方、现有草稿仍可保存、已有持仓仍可平仓。悉尼账户的打开表单跨月时自动解锁并重新计算风险。真实 Supabase 接口通过了阶段限制、月度限制、草稿恢复和单笔交易删除。浏览器在已有 5 笔亏损时将上限从 5 提高至 6，现有草稿可以加入 Workflow，再改回 5 后重新拦截。用两个云端会话交叉验证，提高上限可恢复加入，降低上限会阻止下一阶段。浏览器从 History 切回 Active 后平仓，验证收到回执即返回 History 并显示记录。随后断网仍可看见更新后的余额。 |
| A05 | 用同一组可复算数据验证 Myfxbook 对照、JPY 和黄金规格、风险优先级及 5% 封顶、步长取整、日更失败回退与月初重置。 | 云端首次刷新通过，待真机 | 已将 Frankfurter 的真实响应导入本地及云端 PostgreSQL。云端刷新返回 HTTP 200，共 1,349 条报价，覆盖 189 种货币。核对 JPY → AUD 为 0.009383015813721828，报价日为 2026-12-03。客户端和 PostgreSQL 已核对相同金额的 FX 与黄金用例，规格依据 Myfxbook 公开数据。已用 Myfxbook 公布的 EUR/USD 算例核对 25 点止损、50 USD 风险、0.20 lots。模拟登录环境已验证汇率失败回退、重试重算和回前台刷新。保存 2.5% 后以 A$10,000 算出 A$250，改用固定 A$190 时采用 A$190，两个云端会话验证计算结果一致。浏览器的草稿表单应用亏损后 80% 倍率，依次得 A$200 和 A$152，两个模式均拦截超过 5% 的输入。Myfxbook 交互计算器对本地浏览器返回 HTTP 403，直接对照仍待完成。每日任务已启用，运行时间为 22:00 UTC。使用相同的任务命令完成一次云端调度测试，Cron 运行成功，Edge Function 返回 HTTP 200。真机回前台待复测。 |
| A06 | 平仓只结算一次。用同一组记录核对余额、Overview 曲线与指标、History 和 CSV。验证日期边界、原币种、带引号和换行的笔记，以及切换币种的限制。 | 本地及云端通过，待真机 | 浏览器、单元和 PostgreSQL 测试验证结算、CSV、日期边界、历史币种和 Active 换币限制。复用带日期、币种、策略和品种的盈亏样本，核对曲线及四项指标随筛选同步更新，余额和默认风险仍为当前账户值。History 和 CSV 对账一致。平仓回执同一事务返回历史记录和余额，重复提交保持原结果，浏览器验证关闭后的余额无需再次联网读取。模拟其他设备在分页间完成平仓和删除，核对 App 重新读取后的余额、History 与 752 笔 CSV 一致。编辑资料时若有远端策略更新，也会同步远端变更。模拟另一设备把成交价从 2,310 改为 2,311，当前详情可继续平仓，以 2,305 止损、2,318 出场计算并记录 +1.17R。浏览器和本地 PostgreSQL 结果一致。真实 Supabase 上用两个独立登录会话同时提交同一笔平仓。两个回执均为 −1R、净亏 A$238.00，第二个会话读取到一笔已平仓记录及 A$9,762.00 余额。两次回执的账户版本与同步状态连续一致。再次提交不同盈亏也未重复结算。两台真实设备的会话恢复和界面同步待验证。 |
| A07 | 截图添加、查看、替换与移除通过。两个账户无法互读数据或文件。登出、删除账户及部分失败重试通过。 | 部分验证 | 浏览器验证截图操作、预览登出与删除，并用模拟服务确认删除停在待处理时可重开并重试。PostgreSQL 验证跨用户隔离、撤销进度及分批截图清单权限。服务端测试验证 Apple 或 Storage 失败后的重试。云端已核对截图存储桶为私有、交易表启用行级权限、匿名调用被拒，删除的管理接口只向服务角色授予执行权限。两个一次性测试账户已通过云端截图上传、查看、替换、移除和互相隔离。经线上 `apple-account` 接口删除测试账户后，核对了 Auth、交易及截图已清理。真实 Apple 授权撤销和真机相册待验证。 |
| A08 | 完成至少一次从登录到导出的真实 iPhone 回归。所有关键用例有可复现证据，主流程流畅，所有会导致卡死、崩溃、数据丢失、算错或影响日常使用的已知缺陷均已修复并复测。 | 待真机回归 | 本地浏览器主流程已通过，未采集到未处理的页面异常。Build 6 的用户反馈为暂未发现问题。完整真机回归须记录各项结果。 |
| A09 | History 左滑显示 Delete 并确认，取消保留记录。删除后核对余额、复盘、月度限制、CSV 和附带截图。Trade Record 显示原币种的已保存 Risk Amount，包括缺少快照的旧记录。 | 本地及云端通过，待新版真机 | 浏览器触屏滑动、取消与确认通过，核对重新计算的余额、Overview 和 CSV。PostgreSQL 验证失效的阶段、跨账户请求、月度亏损解除和手动余额覆盖。线上两个测试会话同时删除同一笔，只冲回一次，旧币种记录的删除保留后来设置的余额，附带文件通过 Storage API 清理。 |
| A10 | 从无 Market、无策略、策略未分配和搜索无结果四种状态继续。新建和编辑草稿都能添加和回填。取消编辑保留原输入。在真实 iPhone 上打开键盘，搜索字段和结果仍可见及可操作。 | 本地及云端通过，待新版真机 | 浏览器验证从空库添加品种及策略、搜索失败后的入口、取消返回、编辑草稿补关联、添加自定义品种与原草稿 ID 保留。Supabase 验证创建与关联原子保存、重复请求不会重复关联、拒绝跨账户关联。iPhone 需复验系统键盘及弹层返回。 |
| A11 | Close Trade 在窄屏可完整查看 Filled Entry 和 Stop Loss。In Trade 右栏显示已保存的 Risk Amount 和 Lot Size。验证老记录、成交价编辑、平仓 R 值结算及大字号显示。 | 待新版真机 | 320 px 浏览器布局、旧记录显示 NA、成交价编辑及平仓回归均通过。iPhone 大字号待验。 |
| A12 | 登录页内置交易复盘插画，原生 Apple 登录按钮在底部安全区域上方，核对普通屏、窄屏、大字号及登录流程。新增或编辑策略时零条件无法保存，加入一个有效条件即可保存。 | Build 6 真机反馈无问题 | 浏览器、PostgreSQL 与线上 Supabase 均已复验。用户反馈这一轮暂未发现问题。新包的欢迎页、大字号及 Apple 登录仍需记录逐项测试证据。 |
| A13 | 正式构建可在商店草稿中选择。政策与客服链接、隐私披露、审核员访问、实机截图及账户授权撤销均可验证。 | 提交前阻塞 | 公开客服与隐私链接已接入，App Privacy 标签已发布，首发地区、价格与评级已复核。签名候选包及其他待办见[上架前检查](APP_STORE_REVIEW.md)。 |

### 本地可复现证据

- `npm run check` 通过 TypeScript 检查和 22 项自动化测试。测试包括本地 PostgreSQL 迁移、权限、交易事务、风险规则、同一币对并发请求与不同币对缓存隔离、TestFlight 发布配置和后端预检，以及 Hermes 兼容性回归。
- `node tests/browser-smoke.mjs` 在导出浏览器预览后通过，覆盖策略与品种的创建、编辑、删除、多策略关联、历史快照、草稿、推进、平仓、筛选、截图、CSV、重载、退出和删除预览数据。可复现命令见 [README](README.md)。
- Overview 复盘样本在 1M 内按 XAU/USD、Pin Bar Reversal 和 AUD 筛选，净盈利 A$60.00、胜率 33.3%、平均盈利与平均亏损之比 3.33×、已平仓 3 笔、最大回撤 A$90.00。扩到 3M 后 AUD 净盈利 A$260.00，切到 USD 后为 -$50.00。浏览器对照同日范围的 History 和 CSV，并输出 `dist/overview-filtered-proof.png`。
- `node --env-file=.env tests/hosted-smoke.mjs` 使用明确确认的项目及进程内管理凭据，创建两个独立测试账户，通过真实 Auth、Data API、Storage 和 Edge Function 验证交易及文件增删、数据隔离、亏损结算和账户删除。测试账户及文件已清理。2026-12-03 云端缓存的 USD → AUD 为 1.5071、USD → JPY 为 160.62，实时来源同日 JPY 后续修订为 160.64。客户端以同一次缓存快照换算并保留原日期，下一次刷新再更新。
- `node tests/browser-smoke.mjs --receipt` 通过 752 笔历史分页、跨设备写入一致性、模拟服务器断网及删除账户中断用例。本地 PostgreSQL 验证写入与版本一起提交、拒绝的写入不改变版本、重复平仓仍只结算一次。模拟新报价读取失败后仍显示原日期和 0.19 lots，重试成功后更新为 0.24 lots，模拟回前台后更新为 0.20 lots，两项价格输入均保留。已收到平仓回执后，History 和 Overview 直接显示新记录和余额。删除请求中断后重新打开 App，仍可重试、退出会话并看到删除结果。可复现命令见 [README](README.md)。
- `npx expo export --platform ios --output-dir dist/ios` 已生成 Hermes bundle。Expo 配置检查显示 Sign in with Apple entitlement，Codemagic YAML 检查识别 `ios-development` 和 `ios-testflight`。两个 Edge Functions 的 Deno 类型检查通过。
- `tests/rules.test.ts` 对照公开算例，USD 账户 10,000、风险 0.5%，EUR/USD 入场价 1.0900、止损价 1.0875，算得风险 50.00 USD、手数 0.20 lots。[Myfxbook 公开算例](https://www.myfxbook.com/zh/articles/how-to-use-forex-signals/88)
- 2026-12-03 使用实际 Frankfurter 响应运行本项目的汇率解析和本地入库，共写入 1,325 条报价。核对 AUD、JPY、EUR、SGD、MYR、HKD 均有报价，JPY → AUD 采用同日 1.507 ÷ 160.55。测试也覆盖首次刷新遇到日期不齐时选最近共同日期，以及上游失败时保留缓存。[Frankfurter API](https://frankfurter.dev/)
- 手数复算使用余额 10,000、1.5% 风险和 0.01 手步长。EUR/USD 从 1.0900 到 1.0850、USD 账户为 0.30 手。GBP/JPY 从 190.00 到 189.50、AUD 账户按固定 JPY → AUD 0.0102 为 0.29 手。XAU/USD 从 2,310 到 2,305，在 USD 账户为 0.30 手，在固定 USD → AUD 1.53 的 AUD 账户为 0.19 手。两端自动化测试均核对这些结果。Myfxbook 交互页返回 HTTP 403，已核对公开规格及计算公式。[EUR/USD 规格](https://www.myfxbook.com/forex-calculators/pip-calculator/EURUSD) · [GBP/JPY 规格](https://www.myfxbook.com/forex-calculators/pip-calculator/GBPJPY) · [XAU/USD 规格](https://www.myfxbook.com/forex-calculators/pip-calculator/XAUUSD) · [计算公式](https://www.myfxbook.com/forex-calculators/pip-calculator)
- Codemagic 版本脚本通过首次构建、递增、异常响应及权限失败的模拟测试。Expo 配置检查确认示例构建号 28 写入 `CFBundleVersion` 并包含 Apple 登录 entitlement。模拟 IPA 校验能识别错误 Bundle ID、旧构建号及缺失产物。首版要求的 Xcode 最低版本为 26.4。[Expo SDK 58](https://docs.expo.dev/versions/v58.0.0/) · [Codemagic 版本管理](https://docs.codemagic.io/knowledge-codemagic/build-versioning/)
- 2026-12-03 对照 App 配置和 Supabase 管理会话确认目标。执行六个数据库迁移，复查远端无待应用迁移。`refresh-fx` 和 `apple-account` 均为 Active。通过 Vault 和 `pg_net` 触发首次真实汇率刷新并检查 HTTP 200 和缓存。Cron 验证任务在 06:13 UTC 自动执行，运行记录为 succeeded，`pg_net` 请求 2 返回 HTTP 200，处理 1,349 条报价。该一次性验证任务已自行移除，每日任务仍启用。Apple Provider 尚未启用，注册的 Bundle ID、Apple 签名与撤销授权、App Store Connect、Codemagic、正式客服邮箱和隐私政策链接仍待配置。已将验收通过的源码推送至用户提供的 GitHub 仓库。提交前核对索引，确认本地环境配置、签名文件和构建产物均留在本机。

### TestFlight 冷启动修复

- 1.0.0（1）在 iPhone 15 Pro Max、iOS 27.2.1 上启动约 0.15 秒后触发 `SIGABRT`。Apple 崩溃报告堆栈经过 React Native TurboModule，报告未包含原始 JavaScript 异常消息。在本地移除 `Intl.DisplayNames` 后，原货币目录在启动导入时复现 `TypeError`。项目实际使用的 Hermes 版本未注册 `Intl.DisplayNames`。[对应 Hermes 版本源码](https://github.com/meta/hermes/blob/hermes-v260318099.0.5/lib/VM/JSLib/Intl.cpp#L1613-L1642)
- 提交 `ecd4e53` 内置原有 155 个英文币名，并让账户日期边界使用 Hermes 支持的日期格式调用。已逐项核对币名一致，验证跨月边界及全部 22 项测试，成功导出 iOS Hermes bundle。浏览器复验通过交易工作流、百分比和固定金额风险、跨月重置、汇率回退及恢复同步。2026-12-04 的 Codemagic 修复版通过 Supabase 预检，以及 iPhone 17、iOS 27.2 模拟器上的两次 Release 冷启动。流水线记录了两次启动成功并保存启动截图。修复版构建
- 修复版 1.0.0（2）的签名、IPA 检查及上传完成。App Store Connect 显示为 `Internal`，已分配到已有的 `Trade Helper Internal` 组，状态为 `Testing`。2026-12-04 用户提供的真机截图显示修复版可进入 Trades、History 和 Trade Record。完整的首次登录、换机恢复和后续回归仍需逐项验收。TestFlight 构建 2

### History 真机反馈

- 提交 `0babc06` 增加左滑确认删除与四项交易详情，并通过 22 项自动化测试、浏览器触屏和 752 条记录回归、iOS Hermes bundle 导出。验证旧记录缺少风险快照时显示 NA。
- 迁移 `202612040001_delete_closed_trade.sql` 已应用到内测使用的 Supabase。两个临时测试账户验证隔离，同一个账户两个会话并发删除时余额只冲回一次，手动重设的余额和换币后的余额得到保留。测试记录和文件已清理。History 更新的内部构建通过两次 iOS 27.2 模拟器冷启动、签名和 IPA 检查。2026-12-04 已将 1.0.0（3） 分配到 `Trade Helper Internal`，App Store Connect 状态为 `Testing`。待在 iPhone 上复验左滑、取消和确认删除，以及 Risk Amount 显示。

### 新建交易与编辑草稿的真机反馈

- 提交 `67af637` 把共用表单的 Instrument 和 Select instrument 改为 Market 和 Select market。选择器会提供 Add Market、Add Strategy 或 Assign Strategies，使用已有市场库与策略库。新增策略随选定 Market 一起保存，返回后自动选中。弹层会避让 iOS 键盘并把搜索条置于滚动结果上方。
- 迁移 `202612040002_assign_strategy_on_save.sql` 已应用。22 项自动化测试、两套浏览器回归、真实 Supabase 和 iOS Hermes bundle 导出通过。Codemagic 内部构建通过两次 iOS 27.2 模拟器冷启动及签名检查。2026-12-04 已将 1.0.0（4） 分配到 `Trade Helper Internal`，状态为 `Testing`。待在 iPhone 上复验键盘与添加 Market 或 Strategy 后返回原表单。

### 持仓与平仓的真机反馈

- 提交 `e3ff34e` 为 Close Trade 的 Filled Entry 和 Stop Loss 使用受卡片宽度约束的双栏布局。In Trade 在 Stop Loss、Take Profit 右侧显示建单时保存的 Risk Amount、Lot Size。大字号下字段组改为上下排列，历史详情沿用同一布局。无须数据库迁移。
- 22 项自动化测试、两套浏览器回归、320 px 布局及 iOS Hermes bundle 导出通过。验证了旧记录显示 NA、成交价编辑不改变保存的金额与手数、R 值预览、平仓只入账一次及 History 与 CSV 结果。Codemagic 内测构建通过两次 iOS 27.2 模拟器冷启动、签名和 IPA 检查。
- 2026-12-04 已将 1.0.0（5） 分配到 `Trade Helper Internal`，状态为 `Testing`。用户在这一轮实机使用后报告未发现明显问题。大字号显示待专项复验。

### 登录页与策略条件校验

- 提交 `d23c19e` 将用户确认的交易复盘插画用于欢迎页，底部使用原生 Sign in with Apple 按钮。插画作为应用本地资源打包。
- Add Strategy 和 Edit Strategy 在零条件时显示提示并停用 Save Strategy，包含从 New Trade Idea 和 Edit Trade Draft 进入的创建流程。迁移 `202612040003_require_strategy_condition.sql` 为 Supabase 增加同样的写入校验。老策略可读可用，编辑后保存前须补一个条件。无须重写老数据。
- 22 项自动化测试、320 × 568 浏览器布局、两套浏览器回归、云端临时账户回归及 iOS Hermes 导出均通过。Codemagic 内测构建通过两次 iOS 27.2 模拟器冷启动、签名与 IPA 检查。模拟器启动截图停留在载入画面，未作为欢迎页布局的验证证据。
- 2026-12-04 已将 1.0.0（6）分发到 `Trade Helper Internal`，状态为 `Testing`。用户反馈这一轮实机测试暂未发现问题。

### 可复制的 Codex 目标

```text
/goal 按项目根目录 DEVELOPMENT_PLAN.md 完成 Trade Helper 英文 iOS 首版，并随开发维护计划里的验收清单和验证证据。交付可通过 TestFlight 安装、我能在真实 iPhone 上直接使用的构建，完整落实计划中的五个模块和交易规则。用真机走通 Apple 登录、配置策略和品种、新建或恢复草稿、估算手数、逐步推进、平仓、查看复盘及免费导出 CSV，再验证换机恢复、数据隔离、汇率失败回退、月度与容量限制、币种切换和账户删除。只有逐项验收都有可复现证据，且主流程流畅、没有卡死、崩溃、数据丢失、计算错误或影响日常使用的已知缺陷，才算完成。首版范围以已确认的开发计划为准，月订阅留到后续。
```
