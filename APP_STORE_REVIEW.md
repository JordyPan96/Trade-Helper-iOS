# Trade Helper 上架前检查

2026-12-04（悉尼）。用户完成 iOS 1.0.0（Build 6）TestFlight 真机内测后反馈暂未发现问题。正式版 1.0.0（Build 7）已上传并关联 App Store Connect 草稿。商店版本处于 **Prepare for Submission**。

## 已核对的版本与环境

| 检查 | 结果 |
|---|---|
| GitHub 和 Codemagic | Build 6 对应 `d23c19e`，留在 TestFlight 内测。正式版 Build 7 对应 `f826827`，使用常规 App Store Connect 导出，已关联正式草稿并分发到现有 TestFlight 内测组。后续提交只增加截图采集、验证及发行记录。 [Build 7 构建日志](https://codemagic.io/app/6b111e0b859b881527e9e0eb/build/6b1267b62a25a1c71c7d90d2) |
| 签名 IPA | 正式版包为 1.0.0（7），iOS 27.2 SDK，最低 iOS 16.4，设备类型为 iPhone。CI 校验 Bundle ID、构建号、签名的 Apple 登录权限和与 App Privacy 对应的主应用隐私清单。Apple 回报上传成功。 |
| Supabase | 本地与远端共 10 个迁移版本一致。部署的 `apple-account` 和 `refresh-fx` 源文件逐一与仓库比对一致。Apple Provider 已启用，匿名同步被拒，截图桶为私有。 |
| 汇率 | 每日任务已启用。最近一次于悉尼时间 12 月 4 日约 09:00 执行成功，最新参考报价日期为 12 月 3 日，最近 7 天有 189 种币种记录。代码和验收仍按最新可用参考报价处理换算。 |
| 自动化 | TypeScript、22 项自动化验证、托管 Supabase CRUD 和隔离回归、正式候选包两次 iOS 模拟器冷启动均通过。真实审核样例账户通过浏览器上的错误密码、正确登录、Overview、History、草稿及登出。真实 Apple 账户的授权撤销还需 iPhone 验证。 |
| 首发设置 | App Store Connect 已保存 148 个国家或地区。澳大利亚、美国、加拿大、英国、瑞士和挪威均显示 `Available on App Release`。按用户的首发决定，从原先选中的 175 个店面中移出了欧盟 27 个店面。澳大利亚是定价基准，价格为 A$0.00，全球年龄评级为 18+。审核通过后手动发布。 |
| 客服与隐私 | 公开客服为 `2018jordyp@gmail.com`。[支持页面](https://jordypan96.github.io/Trade-Helper-iOS/)和[隐私政策](https://jordypan96.github.io/Trade-Helper-iOS/privacy.html)通过 HTTPS 访问，两个 URL 及隐私选择链接均已保存至 App Store Connect。已获确认发布 App Privacy 标签。登录页、Settings 和 Codemagic 构建变量已接入正式联系方式。 |

## 提交前阻塞项

已保存 1.0.0 的英文产品说明、关键词、版权、Finance 类别和审核联系资料。Apple 的 DSA 表单已按此次发行计划保存暂不在欧盟发行，商务页显示 `Active`。未来加入欧盟时，需按届时的 trader 身份完成公开联系方式验证。已根据应用功能保存中国大陆的 AIGC 服务声明，安全评估声明及适用性待核实。 [欧盟合规](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-eu-digital-services-act-compliance-information) · [中国大陆合规](https://developer.apple.com/help/app-store-connect/manage-compliance-information/view-china-mainland-compliance-information)

| 优先级 | 发现与验收条件 |
|---|---|
| 待验证 · Apple 授权撤销 | 专用于 Trade Helper 的 Sign in with Apple 密钥已获授权注册，四项签名设置已保存到 Supabase。Apple 接受了签名客户端凭据，并按预期拒绝了测试用无效授权码。使用专用测试 Apple 账号验证授权码交换、删除撤销和用户数据清理。托管的非 Apple 账号删除流程和截图清理已实测通过。 [Apple 账户删除要求](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion/) · [TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple) |
| 已配置 · 审核员访问 | Apple 登录保留为主入口。新增邮箱登录供已配置账户使用，App Store Connect 的私有审核资料中已填专用演示凭据和操作说明。演示账户含两种市场、两套策略、六笔虚构历史记录和草稿。当前凭据仅供审核和验证。 [2.1(a)](https://developer.apple.com/app-store/review/guidelines/#app-completeness) · [审核资料要求](https://developer.apple.com/help/app-review/before-submitting-for-review/complete-review/) |
| 待完成 · 正式截图与内容权利 | Apple 的 Add for Review 检查要求中尺寸 Dynamic Island iPhone 截图和 Content Rights Information。原生截图任务已启动。Frankfurter 汇集多个机构的参考报价，数据使用权需按来源条款核对，应用内使用方式为计算参考仓位。订阅留到后续版本。 [正式截图](https://developer.apple.com/help/app-review/guideline-reference/2-3-3-screenshots/) · [Frankfurter 数据条款](https://frankfurter.dev/license/) |

## 汇率使用权

首版保留现有 Frankfurter 覆盖，待取得能够支持该用途的权利证明后填写 Apple 的 Content Rights Information。2026-11-27 至 2026-12-03 的公开 USD 基准响应通过 `expand=providers` 显示 103 个报价贡献方。Frankfurter 的 MIT 软件许可覆盖代码、文档和容器镜像，数据仍受各来源条款约束。[Frankfurter 条款](https://frankfurter.dev/license/) · [混合参考汇率方法](https://frankfurter.dev/methodology/)

- CFETS 的市场数据条款要求就使用、存储及衍生用途取得书面许可。查询期内，其报价参与了 25 种货币的混合报价。[CFETS 市场数据服务](https://www.chinamoney.com.cn/english/svcmds/)
- IMF 统计数据的条款含准确性和来源署名要求。潜在商业再利用需向 IMF 询问许可。[IMF 数据使用条款](https://www.imf.org/en/About/copyright-and-terms)
- FBIL 公布了境外使用与参考汇率许可安排。首版的仓位估算与未来付费版本的适用条件需向其确认。[FBIL 数据许可问答](https://www.fbil.org.in/uploads/Data_Fee_Schedule_FAQ_repl_3576a15203.pdf)

书面询价应说明每日刷新、服务器缓存及失败时的缓存回退、AUD 等账户币种与仓位估算、授权用户访问、全球免费发行和未来可能增加付费订阅。询价须覆盖服务商是否能转授权、原始及混合报价、数据留存、署名、地域和后续付费范围。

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
