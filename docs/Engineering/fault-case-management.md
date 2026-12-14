---
title: 故障案例管理
status: draft
created: 2026-11-04
updated: 2026-12-02
related: [../初版详细设计.md, ../智能搜索功能.md, error-codes.md, jira-integration.md, log-management.md]
---

# 1. 需求

## 目标与范围

沉淀设备故障的发现、分析、处理和复盘过程，形成可检索、可关联日志/故障码/外部工单的案例资产。

- 案例需记录设备、故障时间、现象、相关故障码、日志、分析过程、处理措施、结论、状态、责任人与附件。
- 支持从日志或故障码发起案例，保留关联上下文；协作分析结果可主动关联 Jira，具体触发时机和字段待确认。
- 支持案例列表、详情、搜索、创建、编辑、状态流转和附件查看；所有变更应具备操作审计。

## 非目标与后续阶段

- Jira 的连接、映射和同步契约归入“Jira 集成”。
- 历史材料未定义统一状态机、字段必填性和删除/归档策略，均待需求确认。

## 前端 UI 与交互

- 列表需支持按设备、状态、故障码、时间和关键词查找，并显示核心现象、状态和更新时间。
- 详情按“问题—证据—分析—处理—结论”组织，提供日志、故障码、附件和 Jira 的跳转或关联入口。
- 创建和编辑时应能选择已有设备/故障码/日志，避免手工复制上下文；分析结论应可被智能搜索引用。

## 需求来源

- [初版详细设计](../初版详细设计.md)“8 独立的故障案例功能”。
- [智能搜索功能](../智能搜索功能.md)：历史案例作为排障检索来源。


## 本轮补充需求与待确认行为（2026-12-02）

以下从历史文档与当前代码补充。历史要求、代码现状和疑问分别注明；本节供用户核对，不自动替换上文需求。

- CASE-B01：Jira 与手工案例统一列表，来源/模块/状态/更新时间筛选、后端合并排序分页、来源颜色和跳转/概览切换。
- CASE-B02：模块/状态通过标准字典的一对多映射检索，映射间 OR；未配置项显示原值加标识，概览保留 Jira 原值。
- CASE-B03：Jira 导入或手工添加在新标签编辑，分定义、分类、分析结果、附件；历史明确无需审核流程。
- CASE-B04：保留标题/现象/原因/方案/备注、关联故障码、多选型号/关键词、最多 10 附件和多语言字段表。
- CASE-B05：普通/客诉 Jira 的原因字段在原文概览表与导入表有不一致；状态字段也混有 Boolean 草案，需确认。

### 历史需求原文（按来源保留）

原文可能含旧方案、未决问题、技术草案或相互冲突的版本；保留用于核对，不表示已确认或已实现。仅增加引用缩进并移除行尾空格。

<details>
<summary>初版详细设计.md（原文件第 655–815 行）</summary>

来源：[初版详细设计.md](../初版详细设计.md)

> ## 8 独立的故障案例功能：
>
> - 故障案列页面用于管理和查询故障案例数据，有两个数据来源：JIRA现有数据、手动添加的故障案例
>     - 故障案列页面中，支持查询 JIRA数据和Mongodb中的故障案例，整体布局三部分搜索功能、筛选器、列表部分
>         - 第一行是关键词框、搜索、重置、切换按钮（跳转JIRA/显示概览)、新增案例
>             - 切换按钮，切换到JIRA跳转时，点击列表中的JIRA关键词会直接跳转到JIRA，切换到显示概览时，点击ID会弹窗显示JIRA中获取到的概览
>         - 第二行是筛选器：来源、模块、状态、更新日期 可以进行筛选；
>     - 用户通过“关键字”搜索，可以查询到现有JIRA系统的对应关键字的相关的主题事件和手动添加的故障案例，以列表方式显示，后端分页；
>         - 状态筛选器，筛选项对应 故障案例状态表fault_case_statuses，下拉菜单是status_key字段，但查询时需要使用对应的映射字段去查询，可能有多个映射，多个映射间使用OR
>         - 模块 筛选器，筛选项对应 故障案例模块表fault_case_modules，下拉菜单是module_key字段，但查询时需要使用对应的映射字段去查询，可能有多个映射，多个映射间使用OR
>     - 搜索时：显示正在搜索XXX，5s超时如果没有连接vpn提示
>     - 搜索过程：用“两段式聚合”后端聚会返回
>         - 后端做两次查询：1）查 MongoDB（你自己的数据，稳定、可分页），2）查 JIRA Search API（外部系统，慢、限流、分页逻辑不同），然后**在后端合并、排序、分页**。**MongoDB：精准分页（skip/limit 或游标分页）JIRA：拿一个“可控上限”的窗口（top 50）后端合并后再对前端分页**（前端看到的是“统一分页”，但后端内部是两路策略）
>     - Mongodb的故障案例和JIRA展示在一个表格内，通过表头的来源可以区分，并且使用不同颜色区分，JIRA橙黄色、Mongdb蓝色
>     - 用户通过切换按钮可以决定是点击后会跳转到对应的JIRA页面还是只显示摘要内容；
>         - 其中摘要内容定义如下：
>
>         | 普通JIRA |  |  |
>         | --- | --- | --- |
>         | 字段 | 来源 | 说明 |
>         | key | 表格行 / API | JIRA Key |
>         | summary | 表格行 / API | 摘要 |
>         | project |  | 项目名称 |
>         | status | 表格行 / API | 状态名称 |
>         | components |  | 模块 |
>         | updated | 表格行 / API | 更新时间 |
>         | url | 表格行 / API | JIRA Issue URL |
>         | attachment |  | 附件 |
>         | resolution |  | 解决方案 |
>         | description | API | 详细描述（仅 API 提供） |
>         | customfield_10705  |  | 调查与原因分析 |
>         | customfield_10600 |  | 解决方案 |
>
>         | 客诉JIRA |  |  |
>         | --- | --- | --- |
>         | 字段 | 来源 | 说明 |
>         | key | 表格行 / API | JIRA Key |
>         | summary | 表格行 / API | 摘要 |
>         | project |  | 项目名称 |
>         | status | 表格行 / API | 状态名称 |
>         | components |  | 模块 |
>         | updated | 表格行 / API | 更新时间 |
>         | url | 表格行 / API | JIRA Issue URL |
>         | attachment |  | 附件 |
>         | resolution |  | 解决方案 |
>         | customfield_12213 | API | 详细描述（仅 API 提供） |
>         | customfield_12284 |  | 初步调查潜在原因 |
>         | customfield_12233 |  | 围堵措施 |
>         | customfield_12239 |  | 长期措施 |
>
>         | 故障案例 |  |  |
>         | --- | --- | --- |
>         | 字段 | 来源 | 说明 |
>         | key | 表格行 / API |  |
>         | title | 表格行 / API | 标题 |
>         | symptom |  | 现象 |
>         | status | 表格行 / API | 状态名称 |
>         | module |  | 模块 |
>         | updated | 表格行 / API | 更新时间 |
>         | url | 表格行 / API | oss 附件路径 |
>         | attachment |  | 附件 |
>         | resolution |  | 解决方案 |
>         | possible_causes | API | 可能的原因 |
>         | remark |  | 备注 |
>         | related_error_code_ids |  | 关联故障码 |
>         | equipment_model |  | 设备型号 |
>
>     对于故障案例的状态
>
>     - 列表表头：关键字|主题|模块|来源||状态|更新日期|操作|，按更新日期降序排序
>     - 模块、状态 可以进行筛选；
>     - 模块和状态列显示要求：
>
>     | 场景 | 主显示 | 辅显示（JIRA raw） | 备注 |
>     | --- | --- | --- | --- |
>     | 查询页面 | 标准模块/标准阶段 | hover/JIRA 原值、 | 未配置项显示原值+星号标识 |
>     | 查询筛选器 | 标准字典项 |  | JIRA 生效情况用提示条反馈 |
>     | 概览页面 | 显示JIRA原值 | hover/JIRA 原值 |  |
>     | 添加/编辑页面 | 标准字典项下拉（必填） | JIRA使用原值映射自动填充，未找到映射则填写原值 |  |
>     - 更新时间精确到日，更新日期支持时间筛选；
>     - 操作列：
>         - 对于来源是JIRA的仅有”“添加”操作按钮，点击”添加“后会提取对应字段并在新页面中显示导入故障案例的编辑页面
>         - 对于“案例数据库”的拥有”编辑、删除“两种操作，其中删除，省略号点击后展开，参考故障码管理页面中的删除操作
>         - 对于编辑、添加、新建案列，都是在新标签页内编辑，将整个页面分为四个板块，案例定义、分类、分析与结果、附件
>             - 页面整体分为两部分，顶部标题栏 和 案例内容填写部分；顶部标题栏显示：新建案例，左对齐；”保存“按钮右对齐；
>             - 内容部分：案例定义、分类、分析与结果、附件，案例定义用于显示：jira_key、title、module、syptom字段，分类显示：status、related_error_code_ids、equipment_model、keywords，分析与结果显示：possible_causes，solution、remark，附件：用于预览上传的附件
>     - 对于故障案列功能，不需要审核流程，但需要完善添加功能，分为两种手动添加，1.将现有的jira添加进故障案例数据库；2.完全手动添加，仅拥有权限的用户可以操作
>         - 将现有的jira添加进故障案例数据库，使用操作列：”添加“，可以将jira的事件纳入故障案例MongoDB数据库，首先提取JIRA中的字段内容自动填充到故障案例输入弹窗中；
>         - 数据库使用Mongodb管理
>         - 数据格式定义
>
>         **fault_cases**
>
>         | 字段名 | 类型 | 默认值 | 说明 | 必填 | 从JIRA添加时对应字段 |
>         | --- | --- | --- | --- | --- | --- |
>         | **基础信息字段** |  |  |  |  |  |
>         | source | String (enum: ['jira', 'manual']) | 'manual' | 数据源：jira 或 手动输入 | 否 |  |
>         | jira_key | String | - | JIRA 工单关键字，当 source=jira 时使用jira_jey；当source=faultcase时按照FC-XXXX建立序号 | 否 | key |
>         | module | String | '' | 模块/部件分类 | 否 | components |
>         | **内容字段** |  |  |  |  |  |
>         | title | String | - | 主要题目 | 是 | summary |
>         | symptom | String | '' | 故障现象描述 | 否 | 客诉：customfield_12213，普通JIRA：description |
>         | possible_causes | String | '' | 可能故障原因 | 否 | 客诉：customfield_10705 ，普通JIRA：customfield_12284 |
>         | solution | String | '' | 解决方案 | 否 | 客诉：customfield_12233+customfield_12239，普通JIRA：customfield_10600， |
>         | remark | String | '' | 备注：工程师经验积累 | 否 |  |
>         | **附件字段** |  |  |  |  |  |
>         | attachments | Array[AttachmentSchema] | [] | 附件列表，最多10个 | 否 | attachment |
>         | **关联字段** |  |  |  |  |  |
>         | related_error_code_ids | Array[Number] | [] | 关联的 MySQL error_codes ID | 否 |  |
>         | equipment_model | Array[String] | [] | 设备型号，支持多选 | 否 |  |
>         | **搜索辅助字段** |  |  |  |  |  |
>         | keywords | Array[String] | [] | 关键词标签 | 否 |  |
>         | **未来扩展字段** |  |  |  |  |  |
>         | embedding | Array[Number] | undefined | 向量数据 | 否 |  |
>         | **工作流字段** |  |  |  |  |  |
>         | ~~is_published~~status | Boolean | false |  | 否 |  |
>         | **审计字段** |  |  |  |  |  |
>         | created_by | Number | - | 创建者用户 ID（MySQL users 表） | 是 |  |
>         | updated_by | Number | - | 更新者用户 ID（MySQL users 表） | 是 |  |
>         | **系统字段** |  |  |  |  |  |
>         | createdAt | Date | auto | 创建时间 | - |  |
>         | updatedAt | Date | auto | 更新时间 | - |  |
>
>         **fault_case_i18n**
>
>         | 字段名 | 类型 | 默认值 | 说明 | 必填 |
>         | --- | --- | --- | --- | --- |
>         | **基础字段** |  |  |  |  |
>         | fault_case_id | ObjectId | - | 关联的主表 ID | 是 |
>         | lang | String | - | 语言代码，如 'en' | 是 |
>         | **内容字段** |  |  |  |  |
>         | title | String | '' | 国际化标题 | 否 |
>         | symptom | String | '' | 国际化故障现象 | 否 |
>         | possible_causes | String | '' | 国际化故障原因 | 否 |
>         | solution | String | '' | 国际化解决方案 | 否 |
>         | remark | String | '' | 国际化备注 | 否 |
>         | **搜索辅助字段** |  |  |  |  |
>         | keywords | Array[String] | [] | 国际化关键词 | 否 |
>         | **系统字段** |  |  |  |  |
>         | createdAt | Date | auto | 创建时间 | - |
>         | updatedAt | Date | auto | 更新时间 | - |
>
>         **AttachmentSchema**
>
>         | 字段名 | 类型 | 默认值 | 说明 | 必填 |
>         | --- | --- | --- | --- | --- |
>         | **存储信息** |  |  |  |  |
>         | url | String | - | 文件访问 URL | 是 |
>         | storage | String (enum: ['local', 'oss']) | - | 存储类型 | 是 |
>         | **文件信息** |  |  |  |  |
>         | filename | String | - | 系统文件名 | 否 |
>         | original_name | String | - | 原始文件名 | 否 |
>         | object_key | String | - | OSS 对象键 | 否 |
>         | mime_type | String | - | MIME 类型 | 否 |
>         | size_bytes | Number | - | 文件大小（字节） | 否 |
>         - 同时也支持完全手动添加，
>         - 需要支持多语言版本，支持自动翻译功能，可以借鉴故障码管理页面的自动翻译功能一致；
>         - 故障案列支持通过关键词、
>     - 故障案列涉及以下几个权限：修改、查看、删除、添加
>     - 权限：故障案例查询、故障案例添加
>

</details>

# 2. 技术方案

## 本轮现有实现核对（2026-12-02）

静态阅读源码与接口；未连接生产数据库，未执行业务验收。以下为当前实现，目标方案待需求确认后补充。

### 现有行为

- faultCases 路由有最新列表、搜索、CRUD、附件暂存/清理以及 i18n 保存/自动翻译。
- Jira 路由有混合查询、Issue 详情、附件预览和导入；前端有查询、表单和详情页面。

### 差异与待工程化事项

- 上文设备、责任人、日志关联的目标不能由已有型号/故障码字段推导为已实现。
- 附件导入、案例保存与清理存在多个步骤，需要失败恢复和权限的一致性验证。

### 实现证据入口

- [backend/src/routes/faultCases.js](../../backend/src/routes/faultCases.js)
- [backend/src/routes/jira.js](../../backend/src/routes/jira.js)
- [frontend/src/views/JiraFaultCases.vue](../../frontend/src/views/JiraFaultCases.vue)
- [frontend/src/views/FaultCaseForm.vue](../../frontend/src/views/FaultCaseForm.vue)
- [frontend/src/views/FaultCaseDetail.vue](../../frontend/src/views/FaultCaseDetail.vue)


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

- CASE-V01：混合分页、映射 OR、未映射提示。状态：待需求确认/待验证。
- CASE-V02：Jira 字段及附件导入。状态：待需求确认/待验证。
- CASE-V03：人工翻译保留与必填字段。状态：待需求确认/待验证。
- CASE-V04：案例权限及删除/失败清理。状态：待需求确认/待验证。

