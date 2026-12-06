# Trade Helper 上架前检查

2026-12-06（悉尼）。用户确认 1.0.0（Build 9）在 iPhone 的 TestFlight 中运行正常。已将同一构建替换到原审核单并重新提交，Apple 返回 **Waiting for Review**。此前 Apple 自动审核报告 Build 8 首次启动后闪退，用户用同一 Build 8 在 iPhone 上可以冷启动。Build 8 的诊断签名列表为空，可查询的 TestFlight 崩溃反馈来自早期构建，首次审核闪退根因仍待定位。审核通过后手动发布。[App Review](https://appstoreconnect.apple.com/apps/6842349525/distribution/reviewsubmissions)

## 重新送审前的启动验证

- 已修正恢复已登录会话时，交易日志请求无响应就会无限载入的问题。各次读取和分页**分别**超时，已载入的数据可以保留，首次载入失败可在登录页点 **Retry Loading Journal**。浏览器回归复现了无响应，验证提示出现、重试成功，并继续验证 752 笔历史的分页与同步。此问题已复现，Apple 报告的闪退仍缺少对应堆栈。
- 正式候选 1.0.0（Build 9，`3b80b2b`）通过两次 iPhone 模拟器 Release 冷启动和签名 IPA 检查。包内含 JavaScript bundle、iOS 27 要求的 Scene Delegate、Apple 登录权限和隐私清单，Codemagic 已保留主应用和框架的 dSYM。TypeScript、22 项自动化测试和 iOS Hermes bundle 导出已通过。审核邮箱账号也已重新验证，可从生产服务读取演示交易及相关资料。[Build 9 构建日志与符号](https://codemagic.io/app/6b111e0b859b881527e9e0eb/build/6b152be92a25a1c71c7e891d)
- Apple 确认 Build 9 上传完成并校验为 `VALID`，已加入 `Trade Helper Internal`，状态为 `IN_BETA_TESTING`。用户真机验证通过后，已在审核备注补充测试与超时重试行为，并在同一审核单中替换 Build 8。提交后已复核关联构建为 9、审核状态为 `WAITING_FOR_REVIEW`，发布方式为 `MANUAL`。[Apple 发布构建测试指南](https://developer.apple.com/documentation/xcode/testing-a-release-build)

## 已核对的版本与环境

| 检查 | 结果 |
|---|---|
| GitHub 和 Codemagic | Build 6 对应 `d23c19e`，留在 TestFlight 内测。正式候选 Build 8 对应 `3e3955e`，使用常规 App Store Connect 导出并取代草稿中的 Build 7。 [Build 8 构建日志](https://codemagic.io/app/6b111e0b859b881527e9e0eb/build/6b1283092a25a1c71c7d9b69) |
| 签名 IPA | 正式版包为 1.0.0（8），iOS 27.2 SDK，最低 iOS 16.4，设备类型为 iPhone。CI 校验 Bundle ID、构建号、签名的 Apple 登录权限和与 App Privacy 对应的主应用隐私清单。Apple 回报上传成功，构建 API 校验为 `VALID`。 |
| Supabase | 正式数据库已应用 12 个迁移。`refresh-fx` 已切换至 ECB，`apple-account` 的授权撤销配置已保存。Apple Provider 已启用，匿名同步被拒，截图桶为私有。 |
| 汇率 | 每日任务沿用 22:00 UTC。通过实际任务命令首次刷新 ECB 缓存，返回 HTTP 200，写入 150 个币种与日期组合，最新报价为 2026-12-03，共 30 种货币。已复验 AUD、JPY、USD 的交叉换算，从最近共同报价日读取。 |
| 自动化 | TypeScript、22 项自动化验证、托管 Supabase CRUD 和隔离回归、正式候选包两次 iOS 模拟器冷启动均通过。真实审核样例账户通过浏览器上的错误密码、正确登录、Overview、History、草稿及登出。真实 Apple 账户的授权撤销还需 iPhone 验证。 |
| 首发设置 | App Store Connect 已保存 148 个国家或地区。澳大利亚、美国、加拿大、英国、瑞士和挪威均显示 `Available on App Release`。按用户的首发决定，从原先选中的 175 个店面中移出了欧盟 27 个店面。澳大利亚是定价基准，价格为 A$0.00，全球年龄评级为 18+。审核通过后手动发布。 |
| 客服与隐私 | 公开客服为 `2018jordyp@gmail.com`。[支持页面](https://jordypan96.github.io/Trade-Helper-iOS/)和[隐私政策](https://jordypan96.github.io/Trade-Helper-iOS/privacy.html)通过 HTTPS 访问，两个 URL 及隐私选择链接均已保存至 App Store Connect。已获确认发布 App Privacy 标签。登录页、Settings 和 Codemagic 构建变量已接入正式联系方式。 |

## 提交前阻塞项

已保存 1.0.0 的英文产品说明、关键词、版权、Finance 类别、审核联系资料和 ECB 内容权利说明。Apple 的 DSA 表单按此次发行计划保存暂不在欧盟发行，商务页显示 `Active`。未来加入欧盟时，需按届时的 trader 身份完成公开联系方式验证。中国大陆的 AIGC 服务和安全评估声明根据私人日记实际功能填报，Apple 显示两项 `Active`。 [欧盟合规](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-eu-digital-services-act-compliance-information) · [中国大陆合规](https://developer.apple.com/help/app-store-connect/manage-compliance-information/view-china-mainland-compliance-information)

| 优先级 | 发现与验收条件 |
|---|---|
| 待验证 · Apple 授权撤销 | 专用于 Trade Helper 的 Sign in with Apple 密钥已获授权注册，四项签名设置已保存到 Supabase。Apple 接受了签名客户端凭据，并按预期拒绝了测试用无效授权码。使用专用测试 Apple 账号验证授权码交换、删除撤销和用户数据清理。托管的非 Apple 账号删除流程和截图清理已实测通过。 [Apple 账户删除要求](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/) · [TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple) |
| 已配置 · 审核员访问 | Apple 登录保留为主入口。新增邮箱登录供已配置账户使用，App Store Connect 的私有审核资料中已填专用演示凭据和操作说明。演示账户含两种市场、两套策略、六笔虚构历史记录和草稿。当前凭据仅供审核和验证。 [2.1(a)](https://developer.apple.com/app-store/review/guidelines/#app-completeness) · [审核资料要求](https://developer.apple.com/help/app-review/before-submitting-for-review/complete-review/) |
| 已上传 · 正式截图 | 已在 iPhone 17 模拟器验证两次冷启动、审核账号原生登录以及 Overview、Trades、Trade Record。自动采集在操作折叠的入场条件时中断，从当前已打开的 Trade Record 取得一张无弹窗的真实截图。样例数据为虚构记录，尺寸 1206 × 2622，已放入 App Store Connect 对应槽位并通过提交校验。 [已上传截图](design/app-store/01-trade-record.png) · [截图构建](https://codemagic.io/app/6b111e0b859b881527e9e0eb/build/6b1283092a25a1c71c7d9b6a) |

## 汇率使用权

首版使用 Frankfurter 的 ECB 专用接口，逐条与 ECB 官方发布的 EUR 基准报价核对后缓存。应用和公开支持页标明来源，并说明交叉汇率是从 EUR 报价计算的。ECB 的条款允许符合条件的免费使用，要求准确引用、标明来源并说明加工方式。未来加订阅时复核收费前及访问时的告知要求。[ECB 使用条款](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html) · [ECB 原始汇率](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html) · [Frankfurter 数据条款](https://frankfurter.dev/license/)

已有交易保留当时保存的估算快照。新估算只读取独立的 ECB 缓存。没有 ECB 报价的跨币种手数显示 `NA`，品种搜索和交易记录继续可用。

## 其他审核项

- **安全与私密内容。** 用户填写的日记、笔记和选取的截图仅用于个人账户，私有 Storage 按账户隔离。当前代码无公开动态、社区发帖或聊天界面。欢迎页的插画是固定随包资源，向用户提供的是交易记录功能。[1.2、1.6](https://developer.apple.com/app-store/review/guidelines/#safety)
- **产品范围。** 目前是手动交易日志、风险和手数估算、历史复盘与 CSV 导出。Order Placed 和 Close Trade 是用户记录的阶段。仓库中的首版没有经纪商接入、资金账户、执行订单或付费入口。审核须如实说明手动记录和日更参考汇率，避免使用交易执行、自动投资或实时行情宣传语。账户设置会保存用户填写的余额和盈亏，需结合拟发行主体及地区核对 3.2.1(viii) 与 5.1.1(ix) 的适用范围。[Apple 审核指南](https://developer.apple.com/app-store/review/guidelines/)
- **原生与发布验证。** 当前包包含原生 Apple 登录、相册选择、分享和安全存储。生产构建继续验证 IPv6-only、正式支持和隐私 URL、干净安装的 Apple 登录与换机恢复，以及汇率换算失败后的体验。发行设置还显示可在 Apple Silicon Mac 上架的选项已勾选，按实际验证范围确认平台范围。[2.4、2.5](https://developer.apple.com/app-store/review/guidelines/#performance)
- **隐私清单。** 已在 Expo iOS 配置加入与商店标签一致的第一方数据声明。正式签名包须复核生成的 `PrivacyInfo.xcprivacy` 和 Xcode 隐私报告，并在真机上打开政策和客服入口。[TN3184 隐私清单数据类型](https://developer.apple.com/documentation/technotes/tn3184-adding-data-collection-details-to-your-privacy-manifest)

## 已发布的 App Privacy 声明

下列数据类型已在 App Store Connect 保存并发布，声明为与用户关联、用于 App 功能且不用于追踪。数据库主区域为新加坡。发布后需随实际数据处理方式持续更新。[Apple 数据类型定义](https://developer.apple.com/app-store/app-privacy-details/)

| Apple 数据类型 | 首版涉及的数据 |
|---|---|
| Name、Email Address、Phone Number | Apple 提供的显示姓名和邮箱，可编辑显示名称及用户自愿填写的电话。 |
| User ID | 认证账户及其云端日记的关联标识。 |
| Other Financial Info | 用户填写的账户余额、风险设置、成交价格及盈亏记录。 |
| Photos or Videos、Other User Content | 用户主动上传的交易截图、交易笔记以及策略和条件内容。 |
| Customer Support | 由用户主动发送的客服邮件及其附件。 |
| Coarse Location、Other Diagnostic Data | 托管认证与请求日志的 IP 地址、由连接推断的国家和服务排障记录。 |

## 正式截图与备选画面

首版送审已上传 [Trade Record](design/app-store/01-trade-record.png)。截图使用原生 iPhone 界面、专用样例账户和虚构数据。以下是用于后续扩充商品页的画面清单。中尺寸 Dynamic Island 支持 `1206 × 2622` 或 `1179 × 2556` 的无透明通道竖图。[Apple 截图规格](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications)

1. Overview 有样例交易数据的曲线、胜率、回撤和筛选状态。
2. Trades 的阶段列表，显示四个阶段计数。
3. New Trade Idea 显示 Risk Amount、Calculated Lot Size 和 Risk / Reward。
4. Trade Record 显示 Entry、Exit、Lot Size、Risk Amount 和 Conditions at Entry。
5. Strategies 或 Markets 展示策略条件或品种关联。

[项目图册](design/current-ui/README.md)已加入 Build 6 的欢迎页设计，并标注新版交互。图册中的概念图、带浏览器预览入口的验证图及历史实机反馈图用于产品验收。

## 英文商店与审核文案草稿

**Subtitle**

FX & Gold Trading Journal

**Keywords**

forex,gold,journal,trade log,risk,lot size,position sizing,performance,trade notes

**Description**

Trade Helper is a private trading journal for manually recording forex and gold trades. Organise your markets and strategies, define the conditions you check before a trade, and save ideas as drafts or move them through your workflow.

Estimate position size using your recorded balance, risk settings, entry and stop loss. Review closed trades with performance filters, trade notes and chart screenshots. Export selected dates from your trade history as a CSV file.

**Notes for Review**

Trade Helper records trades and trade ideas entered by the user. The workflow stages record the user's own actions. Position size estimates use the account currency, user-entered prices and the latest available daily reference exchange rate. After signing in, open Strategies to add a strategy with a condition, link it to a market, and then use Trades to create and progress a sample trade. History contains closed trade details. Settings contains CSV export, support, the privacy policy and account deletion. Add the approved review access instructions and the verified device and OS list before submission.
