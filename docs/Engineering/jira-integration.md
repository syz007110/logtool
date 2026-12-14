---
title: Jira 集成
status: draft
created: 2026-11-04
updated: 2026-12-02
related: [../智能搜索功能.md, fault-case-management.md, smart-search.md, audit.md]
---

# 1. 需求

## 目标与范围

将系统内的故障案例和分析上下文与 Jira 协作闭环连接，并将 Jira 作为相似历史案例的可追溯检索来源。

- 支持以故障现象、触发动作、故障类型和时间范围检索 Jira 案例，结果展示摘要、更新时间和外部跳转入口。
- 系统内故障案例及进一步分析结果可主动关联 Jira；关联应保留双方标识和必要上下文，具体创建/更新/单向或双向同步规则待确认。
- 访问 Jira 失败或网络不可达时，系统应明确告知并保留已取得的摘要，不将外部错误伪装为无结果。

## 非目标与后续阶段

- Jira 项目、字段映射、认证方式、Webhook 和双向同步冲突策略尚无已确认需求，需后续单独确认。

## 前端 UI 与交互

- 案例详情显示 Jira 关联状态、标识、摘要与跳转入口；支持在有权限时建立或解除关联。
- 智能搜索的案例来源按结果列出，并根据网络可用性提供跳转或只读摘要。

## 需求来源

- [智能搜索功能](../智能搜索功能.md)：Jira 历史案例检索、结果展示与外部跳转。
- 已确认的协作需求：分析结果应可主动关联 Jira，以避免协作上下文丢失。


## 本轮补充需求与待确认行为（2026-12-02）

以下从历史文档与当前代码补充。历史要求、代码现状和疑问分别注明；本节供用户核对，不自动替换上文需求。

- JIRA-B01：历史检索采用现象 AND 触发条件、故障类型作为必须条件、更新时间范围、倒序及分页，暂不采用同义词库。
- JIRA-B02：案例模块保存普通/客诉字段表和导入原文；本功能负责外部查询、附件预览/导入及失败反馈。
- JIRA-B03：分析结论主动关联、创建/回写 Jira 仍需方案，不能与现有只读查询及导入混同。

### 历史需求原文（按来源保留）

原文可能含旧方案、未决问题、技术草案或相互冲突的版本；保留用于核对，不表示已确认或已实现。仅增加引用缩进并移除行尾空格。

<details>
<summary>智能搜索功能.md（原文件第 206–218 行）</summary>

来源：[智能搜索功能.md](../智能搜索功能.md)

> ### 2：Jira 检索
>
> - **Jira**：默认用 `symptom AND trigger`（提高精度），加上 `updated >= -days`、排序 updated desc、分页。
> - 暂不使用同义词库；
> - 如果识别到 fault_codes：只提取故障类型 “010A”作为检索条件，而不是完整故障码，类似 “010A”或0x010A，包含了故障类型这种形式的，**把故障类型作为 must 条件之一**（AND）
> - AND 所有标识符
> - `AND(所有标识符)`
>
> Step 4 :  展现方式（文字回答 + 引用 + 可展开证据 + **查看检索详情**）
>
> 回答展现的不需要显示在对话气泡中，直接显示在背景上，参考chatgpt；
>
> 分为三个区域

</details>

# 2. 技术方案

## 本轮现有实现核对（2026-12-02）

静态阅读源码与接口；未连接生产数据库，未执行业务验收。以下为当前实现，目标方案待需求确认后补充。

### 现有行为

- jira 路由包含 search/search-mixed、Issue 详情、附件代理/预览/导入；读取 fault_case:read，导入 fault_case:create。
- jiraService 与 jiraMixedSearchService 为外部访问与合并查询入口。

### 差异与待工程化事项

- 已核对的 Jira 路由无创建 Issue、更新、解绑或双向同步接口。
- 外部失败与真正零命中需区分；字段映射冲突见案例需求。

### 实现证据入口

- [backend/src/routes/jira.js](../../backend/src/routes/jira.js)
- [backend/src/controllers/jiraController.js](../../backend/src/controllers/jiraController.js)
- [backend/src/services/jiraService.js](../../backend/src/services/jiraService.js)
- [backend/src/services/jiraMixedSearchService.js](../../backend/src/services/jiraMixedSearchService.js)


## 数据与接口设计

### 数据模型与 Migration

### 后端 Service 契约

### 授权决策

### HTTP API 契约

## 权限与安全

## 审计与运行日志

# 3. 验收标准与测试

## 本轮验证清单（未执行）

本轮未定位到足以证明本功能整体通过的专属测试证据；不据此断言仓库完全没有相关测试。

待验证场景：

- JIRA-V01：超时/不可达与空结果。状态：待需求确认/待验证。
- JIRA-V02：混合排序分页与字段映射。状态：待需求确认/待验证。
- JIRA-V03：附件权限和失败恢复。状态：待需求确认/待验证。
- JIRA-V04：未来关联幂等、同步冲突（待方案）。状态：待需求确认/待验证。

