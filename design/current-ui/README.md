# Trade Helper 最新效果图

这套图册记录已确认的设计和迭代方案。当前内测基准为 1.0.0（Build 6）。实现差异、验收状态及正式商店截图清单见[上架前检查](../../APP_STORE_REVIEW.md)。

## Welcome

- [登录页与交易复盘插画](00-welcome-sign-in-concept.png) · Build 6 已落地

## Build 6 界面回归

以下为同一版本源码在手机尺寸浏览器上运行时拍摄，使用自动化测试数据。欢迎页显示浏览器预览入口。正式商店图使用签名 iPhone 版本的实机画面。

- [欢迎页](implementation-build-6/welcome.png)
- [In Trade](implementation-build-6/in-trade.png)
- [Close Trade](implementation-build-6/close-trade.png)
- [Trade Record](implementation-build-6/trade-record.png)

## Overview

- [账户余额、币种和默认风险](01-overview-and-settings-v3.png)
- [表现筛选](01-overview-performance-filters.png)

## Strategies

- [列表、新增、编辑和图标](02-strategies-and-icons-v3.png)
- [交易条件设置](02-strategy-condition-settings.png) · Build 6 要求至少一个有效条件才能保存
- [风险覆盖关闭](02-strategy-risk-override-off.png)
- [风险覆盖开启](02-strategy-risk-override.png)
- [点击编辑、左滑删除](02-strategy-tap-edit-swipe-delete.png)

## Trades · New Trade Idea 与 Drafts

- [新建入口、品种和策略选择](03-new-trade-idea-start.png)
- [单选和多选条件](03-trade-condition-pickers.png)
- [保存草稿和加入 Workflow](03-new-trade-idea-save-flow-v3.png)
- [填入 Take Profit，显示 Risk / Reward](03-new-trade-idea-take-profit-example-v2.png)
- [默认风险的百分比与固定金额](03-new-trade-idea-default-risk.png)
- [Active 与 Draft 容量上限](03-new-trade-idea-capacity-limits.png)
- [月度亏损、风险调整和两个上限同时触发](03-monthly-loss-limit-and-risk-adjustment.png)
- [草稿列表、编辑和风险摘要](04-drafts-risk-summary.png)

## Trades · Active 与 History

- [四阶段列表与计数](05-active-stage-lists.png)
- [四阶段左滑删除](05-active-stage-lists-swipe-delete.png)
- [Idea 必填条件与推进](05-active-idea-detail-v2.png)
- [后续阶段详情](05-active-later-stage-details-v8.png) · 当前 In Trade 同时显示 Risk Amount 和 Lot Size
- [月度亏损上限下的后续阶段](05-active-monthly-loss-limit.png)
- [平仓和盈亏结果](05-close-trade-history-outcomes.png)
- [交易详情、截图与排序](05-history-trade-record-and-screenshot-v2.png) · 当前 History 支持左滑确认删除，详情显示 Risk Amount
- [历史日期范围和多选筛选](05-trade-history-filters-v4.png)

## Markets

- [品种库和关联策略](06-markets-and-assigned-strategies.png)
- [品种搜索、新增和移除](06-markets-management.png)
- [关联策略和新建交易](06-markets-strategy-and-trade-flow.png)

## Settings

- [账户、手数与风险规则](07-settings-and-position-sizing-concept.png) · 图中的订阅页为后续版本方案
- [删除确认、导出、客服与隐私入口](07-settings-account-export-and-support.png)
- [登出确认和隐私详情](07-settings-logout-and-privacy-details.png)

## 容量

- [Active、Drafts、Strategies、Markets 满额列表](08-capacity-limits.png)
