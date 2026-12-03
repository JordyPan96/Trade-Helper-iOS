# Trade Helper iOS 首版开发计划

当前状态：首版代码已实现并通过本地回归。已部署 Supabase 数据库、Edge Functions 和每日汇率任务，并通过真实接口的交易及文件增删、账户隔离和日更汇率验收。Codemagic 接入、Apple 登录、TestFlight 和真实 iPhone 验收待完成。界面使用英文。设计来源见 [最新版效果图](design/current-ui/README.md)。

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
| Trades | Active、Drafts、History。四个阶段箭头显示当前笔数。新建和编辑草稿共用条件表单、风险摘要和紧凑上限提示。History 支持品种和策略多选、平仓日期范围及排序，默认最新在最上。Trade Record 内可分别展开条件和笔记，可添加、查看、替换或移除一张截图。 |
| Strategies | 新增、点击编辑、选内置图标、左滑删除。每个策略最多 15 个条件，支持文字、单选、多选、数字和是／否，可排序、编辑选项及设置必填。新增和编辑均支持 Override Risk。删除策略后，已有交易仍显示保存时的策略名称和条件。 |
| Markets | 搜索内置品种，可添加自定义品种、左滑移除或关联多个策略。没有策略时提供 Create Strategy 入口。新建和编辑草稿从 My Markets 选品种，再选该品种关联的策略。账户币种和品种搜索使用本地目录。 |
| Settings | Profile、Position Sizing、免费 CSV、Contact Support、Privacy Policy、确认登出与确认删除账户。客服用系统邮件编辑器带入主题、内容和可选截图。正式隐私政策使用公开网页，App 内保留收集内容、使用目的和联系入口。 |

### 交易推进、上限与余额

- 每笔交易使用一个 ID。Draft 可转为 Idea，新建表单也可直接进入 Idea。Active 依次推进 **Idea → Conditions Met → Order Placed → In Trade**，平仓后进入 History。卡片从上一阶段消失，前后两阶段的数字一起更新。
- 品种、策略、方向、Entry、Stop Loss 和必填条件的输入值齐备后可保存。Take Profit 可为空。在 Idea 详情逐项标记 Met／Not Met，全部必填条件达到后才可继续。加入 Workflow 时记录策略、条件和风险计划快照。
- Active 合计、Drafts、Strategies、Markets 各有 50 条上限。History 无条数上限。云端读取按交易 ID 分页，列表只渲染视口附近的卡片。Active 满额时停用加入 Workflow，Draft 满额时停用新增草稿，已有草稿仍可编辑。只有达到上限才显示紧凑提示，两个原因同时生效时共用提示区并各占一行。各 Active 阶段可左滑删除，删除前确认。
- 月度亏损上限默认 5 笔，可编辑。按账户时区统计当月已平仓且净盈亏为负的交易。达标后暂停加入 Workflow 及尚未开仓的阶段推进。草稿仍按容量规则保存，已有 In Trade 记录仍可平仓。下月 1 日重置。
- Order Placed 展示只读的计划价格、手数和风险金额。In Trade 可修改 Filled Entry 并撤回未保存的输入，止损和止盈只读。详情页会同步其他设备保存的成交价。平仓时填写出场价、平仓时间、扣费后的净盈亏和可选笔记。已实现 R 值为方向调整后的出入场价差除以入场价与原止损价的绝对差。分母为零时显示 NA。平仓、进入 History 与余额加减必须原子提交，重复请求只结算一次。
- 账户有 Active 记录时暂停更换账户币种。处理完 Active 后可更换，同时确认新币种的余额。历史按原币种保存和导出。Overview 默认看当前币种，可切换查看旧币种表现。已有草稿重开时按新币种重新估算。手动改余额记录余额调整。

### 风险、手数与汇率

- 先取策略覆盖，否则用 Overview 默认风险。两种方式均支持百分比或固定金额。固定金额可选择币种，跨币种时先转换到账户币种。再根据整个账户本月最后一笔平仓的盈亏应用用户保存的倍率。没有本月记录或最后一笔打平时用 100%。默认风险为 1.5%，初始盈亏倍率各为 100%，最终风险上限为当前余额的 5%。
- 品种自动带入已核对的 pip 大小、每手单位数和可用手数步长。每手止损金额为入场及止损绝对价差乘以每手单位数，再从报价币种换为账户币种。用最终风险金额除以每手止损金额，按步长向下取整。已知每手单位数但缺品种步长时，使用 Settings 默认的 0.01 lots。低于已知平台最小手数时显示提示。规格未知的自定义品种可手动记录，估算手数显示 NA。
- Supabase 每天于 22:00 UTC 从 Frankfurter 一次批量拉取最近七天的 USD 基准汇率，悉尼次日 08:00 或 09:00。用户共享缓存。交叉汇率用两种币的最近共同报价日期。上游查询失败、漏掉某个币种或返回更旧数据时，继续使用共享缓存里已有的可用汇率。App 回到前台或浏览器恢复网络时会重新读取。同一会话读取失败时保留最近一次成功报价和原日期，并提供重试。首次无汇率时跨币种手数显示 NA，仍可保存草稿。同币种直接计算。已加入 Workflow 的记录保留采用的汇率、日期和估算手数。用固定输入与汇率对照 Myfxbook 的 EUR/USD、GBP/JPY 和 XAU/USD 案例。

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
| A01 | 真机安装 TestFlight 构建，首次 Apple 登录、账户配置、再次登录和换机／重装恢复均通过。 | 待签名和真机 | Expo iOS bundle 导出通过，Apple 登录 entitlement 已核对。Codemagic 已配置无需 Apple 签名的 `ios-native-check` 原生编译，以及开发版和 TestFlight 工作流。编译镜像固定为 Xcode 27.2。从 GitHub 提交 `e4204ed` 干净检出，在没有 `.env` 和预装依赖的情况下成功完成 `npm ci`、18 项测试、Expo 依赖一致性检查及 iOS bundle 导出。Codemagic 服务端实跑待项目接入。已验证 TestFlight 工作流在构建和签名前检查发布配置、Supabase Apple 开关及同步接口。已在当前 Supabase 项目应用全部迁移。实时检查确认 Apple Provider 尚未启用。已验证 Expo 在预生成阶段写入 TestFlight 构建号，发布步骤在上传前检查 IPA 的 Bundle ID、构建号和主程序签名里的 Apple 登录 entitlement。本地模拟 IPA 已验证缺失 Apple 权限和签名应用标识不匹配时会拒绝上传。真实签名、安装与换机恢复待发布环境。 |
| A02 | 五个模块逐项对照效果图与计划，在常见 iPhone 屏幕上检查加载、空状态、返回、键盘遮挡、滚动和错误恢复。 | 本地通过，待真机 | 五个模块已在 393px 浏览器视口走查，另核对 320px 无横向溢出。浏览器脚本输出交易表单、Overview、History 和工作流截图。已与设计稿核对四段箭头、阶段计数、详情中的实心蓝点、完成勾和锁定状态。752 条历史的手机视口回归验证首屏只渲染部分卡片、列表可滚动、筛选和排序仍可使用。记录未变时回到前台只请求一次同步状态。模拟失败后可从当前表单直接重试，已填价格保留。 |
| A03 | 创建、编辑、删除策略与品种，条件类型、必填、数量上限及多策略关联验证通过。 | 本地及云端通过，待真机 | 浏览器验证策略与品种的创建、编辑、删除和多策略关联。真实 Supabase 接口也已验证创建、编辑、删除、解除关联及保留历史快照。PostgreSQL 验证 50 条容量限制和删除后的快照。左滑手势待真机复测。 |
| A04 | 从新建或编辑草稿走通四阶段和平仓，上一阶段消失且计数一致。覆盖必填未达标、同时满额、月度限制、重复点击及提交失败重试。 | 本地通过，待端到端 | 浏览器走通草稿恢复、必填条件、四阶段及平仓。恢复后重新选择同一品种或策略，已保存的交易条件和价格保留。逐步核对加入 Workflow 后四阶段的 `1`／`0` 计数变化，验证取消必填条件会重新锁定下一步。PostgreSQL 测试覆盖顺序、月度限制、Active 与 Draft 的 50 条上限和重复提交。浏览器验证三种满额原因同时出现时提示位于按钮上方、现有草稿仍可保存、已有持仓仍可平仓。悉尼账户的打开表单跨月时自动解锁并重新计算风险。真实 Supabase 接口通过了阶段限制、月度限制、草稿恢复和单笔交易删除。浏览器从 History 切回 Active 后平仓，验证收到回执即返回 History 并显示记录。随后断网仍可看见更新后的余额。 |
| A05 | 用同一组可复算数据验证 Myfxbook 对照、JPY 和黄金规格、风险优先级及 5% 封顶、步长取整、日更失败回退与月初重置。 | 云端首次刷新通过，待真机 | 已将 Frankfurter 的真实响应导入本地及云端 PostgreSQL。云端刷新返回 HTTP 200，共 1,349 条报价，覆盖 189 种货币。核对 JPY → AUD 为 0.009383015813721828，报价日为 2026-12-03。客户端和 PostgreSQL 已核对相同金额的 FX 与黄金用例，规格依据 Myfxbook 公开数据。已用 Myfxbook 公布的 EUR/USD 算例核对 25 点止损、50 USD 风险、0.20 lots。模拟登录环境已验证汇率失败回退、重试重算和回前台刷新。Myfxbook 交互计算器对本地浏览器返回 HTTP 403，直接对照仍待完成。每日任务已启用，运行时间为 22:00 UTC。使用相同的任务命令完成一次云端调度测试，Cron 运行成功，Edge Function 返回 HTTP 200。真机回前台待复测。 |
| A06 | 平仓只结算一次。用同一组记录核对余额、Overview 曲线与指标、History 和 CSV。验证日期边界、原币种、带引号和换行的笔记，以及切换币种的限制。 | 本地通过，待云端 | 浏览器、单元和 PostgreSQL 测试验证结算、CSV、日期边界、历史币种和 Active 换币限制。复用带日期、币种、策略和品种的盈亏样本，核对曲线及四项指标随筛选同步更新，余额和默认风险仍为当前账户值。History 和 CSV 对账一致。平仓回执同一事务返回历史记录和余额，重复提交保持原结果，浏览器验证关闭后的余额无需再次联网读取。模拟其他设备在分页间完成平仓和删除，核对 App 重新读取后的余额、History 与 752 笔 CSV 一致。编辑资料时若有远端策略更新，也会同步远端变更。模拟另一设备把成交价从 2,310 改为 2,311，当前详情可继续平仓，以 2,305 止损、2,318 出场计算并记录 +1.17R。浏览器和本地 PostgreSQL 结果一致。真实 Supabase 接口验证止损出场为 −1R、净亏 A$238.00、余额从 A$10,000.00 到 A$9,762.00，重复提交余额一致。真实多设备并发待真机验证。 |
| A07 | 截图添加、查看、替换与移除通过。两个账户无法互读数据或文件。登出、删除账户及部分失败重试通过。 | 部分验证 | 浏览器验证截图操作、预览登出与删除，并用模拟服务确认删除停在待处理时可重开并重试。PostgreSQL 验证跨用户隔离、撤销进度及分批截图清单权限。服务端测试验证 Apple 或 Storage 失败后的重试。云端已核对截图存储桶为私有、交易表启用行级权限、匿名调用被拒，删除的管理接口只向服务角色授予执行权限。两个一次性测试账户已通过云端截图上传、查看、替换、移除和互相隔离。经线上 `apple-account` 接口删除测试账户后，核对了 Auth、交易及截图已清理。真实 Apple 授权撤销和真机相册待验证。 |
| A08 | 完成至少一次从登录到导出的真实 iPhone 回归。所有关键用例有可复现证据，主流程流畅，所有会导致卡死、崩溃、数据丢失、算错或影响日常使用的已知缺陷均已修复并复测。 | 待真机回归 | 本地浏览器主流程已通过，未采集到未处理的页面异常。最终验收需要真实 TestFlight 构建号和真机结果。 |

### 本地可复现证据

- `npm run check` 通过 TypeScript 检查和 18 项自动化测试。测试包括本地 PostgreSQL 迁移、权限、交易事务、风险规则、同一币对并发请求与不同币对缓存隔离，以及 TestFlight 发布配置和后端预检。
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

### 可复制的 Codex 目标

```text
/goal 按项目根目录 DEVELOPMENT_PLAN.md 完成 Trade Helper 英文 iOS 首版，并随开发维护计划里的验收清单和验证证据。交付可通过 TestFlight 安装、我能在真实 iPhone 上直接使用的构建，完整落实计划中的五个模块和交易规则。用真机走通 Apple 登录、配置策略和品种、新建或恢复草稿、估算手数、逐步推进、平仓、查看复盘及免费导出 CSV，再验证换机恢复、数据隔离、汇率失败回退、月度与容量限制、币种切换和账户删除。只有逐项验收都有可复现证据，且主流程流畅、没有卡死、崩溃、数据丢失、计算错误或影响日常使用的已知缺陷，才算完成。首版范围以已确认的开发计划为准，月订阅留到后续。
```
