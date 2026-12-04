# Trade Helper 上架前检查

2026-12-04（悉尼）。核对基准为应用源码 `d23c19e` 与已分发的 iOS 1.0.0（Build 6）。用户完成这一轮内测后反馈暂未发现问题。商店版本处于 **Prepare for Submission**，仍有提交前阻塞项。

## 已核对的版本与环境

| 检查 | 结果 |
|---|---|
| GitHub 和 Codemagic | 审计开始时，本地应用源码与 GitHub `main` 同为 `d23c19e`。Codemagic 以该提交签名并上传 Build 6，TestFlight 内测组显示 `Testing`。审核记录和图册更新独立于这份应用二进制版本。 |
| 签名 IPA | 包内版本 1.0.0（6），iOS 27.2 SDK，最低 iOS 16.4，设备类型为 iPhone。欢迎插画与项目文件字节一致。相册用途文案对应交易截图，包内没有相机或麦克风权限用途键。解析到主应用及 SDK 的隐私清单，清单中的跟踪标记为 false。正式构建仍须复核隐私清单与 App Privacy 填报。 |
| Supabase | 本地与远端共 10 个迁移版本一致。部署的 `apple-account` 和 `refresh-fx` 源文件逐一与仓库比对一致。Apple Provider 已启用，匿名同步被拒，截图桶为私有。 |
| 汇率 | 每日任务已启用。最近一次于悉尼时间 12 月 4 日约 09:00 执行成功，最新参考报价日期为 12 月 3 日，最近 7 天有 189 种币种记录。代码和验收仍按最新可用参考报价处理换算。 |
| 自动化 | TypeScript 及 22 项自动化检查通过。Build 6 上线前还通过两套浏览器回归、云端临时账户回归及两次 iOS 模拟器冷启动。模拟器截图采于加载阶段。审核候选包须用真机验证欢迎页、Apple 登录及账户删除。 |
| 首发设置 | App Store Connect 已保存全部 175 个国家或地区，已核对澳大利亚、美国、加拿大均显示 `Available on App Release`。澳大利亚是定价基准，价格为 A$0.00，全球年龄评级为 18+。美国等地区同样免费。部分地区有单独的合规核验。审核通过后手动发布。 |
| 客服与隐私 | 公开客服为 `2018jordyp@gmail.com`。[支持页面](https://jordypan96.github.io/Trade-Helper-iOS/)和[隐私政策](https://jordypan96.github.io/Trade-Helper-iOS/privacy.html)通过 HTTPS 访问，两个 URL 及隐私选择链接均已保存至 App Store Connect。已获确认发布 App Privacy 标签。登录页、Settings 和 Codemagic 构建变量已接入正式联系方式。 |

## 提交前阻塞项

已保存 1.0.0 的英文产品说明和关键词。欧盟《数字服务法》的开发者身份申报，以及中国大陆的安全评估声明和相关适用性仍待核实。已根据应用功能保存中国大陆的 AIGC 服务声明。地区选择与各地实际获准发行是分别处理的。[欧盟合规](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-eu-digital-services-act-compliance-information) · [中国大陆合规](https://developer.apple.com/help/app-store-connect/manage-compliance-information/view-china-mainland-compliance-information)

| 优先级 | 发现与验收条件 |
|---|---|
| 阻塞 · 正式构建 | App Store Connect 的 Add Build 对话框里，Build 1–6 均不可选。现有工作流导出为 `testFlightInternalTestingOnly: true`。用常规 App Store Connect 分发方式生成全新的签名构建，运行严格发布预检，并验证正式草稿可选择它。草稿显示 1.0，已签名包版本为 1.0.0。分发前统一版本号。[Apple 的分发方式](https://developer.apple.com/documentation/xcode/distributing-your-app-for-beta-testing-and-releases) · [上传与版本关联](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/) |
| 阻塞 · Apple 授权撤销 | App 已提供确认删除、数据清理和中断重试。Edge Function 已实现交换及撤销令牌。在线配置缺少该函数所需的四项 Sign in with Apple 凭据，当前也没有已保存的 Apple refresh token。因此，已测的账户数据清理仅覆盖无需撤销 Apple 授权的路径。完成服务器侧配置后，用专用测试 Apple 账号验证登录保存授权、删除时撤销 Apple 授权及清理云端数据的完整路径。已有内测账号在新配置生效后也需验证授权补存。凭据保存在服务器端。[Apple 账户删除要求](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/) · [TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple) |
| 阻塞 · 审核员访问 | 正式草稿已勾选 Sign-in required，演示凭据、审核联系人与 Notes 为空。当前生产入口使用个人的 Sign in with Apple。准备专用、可重复使用的审核访问方式，并从干净安装走通主流程。若因安全原因使用原生完整演示模式，按 2.1(a) 先与 Apple 确认适用方式。审核说明须列出入口、功能、样例数据与真机验证结果。[2.1(a)](https://developer.apple.com/app-store/review/guidelines/#app-completeness) · [审核资料要求](https://developer.apple.com/help/app-review/before-submitting-for-review/complete-review/) |
| 阻塞 · 正式截图与商店资料 | iPhone 必需尺寸显示 0 张截图。产品说明、关键词、版权及内容权利尚待填写。草稿的发布方式基础设置为审核通过后自动发布。提交前确认发布主体、适用平台和发布方式。订阅留到后续版本。[正式截图](https://developer.apple.com/help/app-review/guideline-reference/2-3-3-screenshots/) |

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

## 正式截图清单

商店使用审查候选包的实际 iPhone 界面和专用样例账户，截图只使用虚构记录。当前要求支持中尺寸 Dynamic Island，竖版可用 `1206 × 2622` 或 `1179 × 2556`，图片无透明通道。以 App Store Connect 的目标尺寸槽位为准。[Apple 截图规格](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications)

1. Overview 有样例交易数据的曲线、胜率、回撤和筛选状态。
2. Trades 的阶段列表，显示四个阶段计数。
3. New Trade Idea 显示 Risk Amount、Calculated Lot Size 和 Risk / Reward。
4. Trade Record 显示 Entry、Exit、Lot Size、Risk Amount 和 Conditions at Entry。
5. Strategies 或 Markets 展示策略条件或品种关联。

[项目图册](design/current-ui/README.md)已加入 Build 6 的欢迎页设计，并标注新版交互。正式截图按以上五个场景采集上传。图册中的概念图、带浏览器预览入口的验证图及历史实机反馈图用于产品验收。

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
