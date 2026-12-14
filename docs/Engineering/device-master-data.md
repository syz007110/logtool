---
title: 设备与组织主数据
status: draft
created: 2026-11-04
updated: 2026-12-01
related: [log-management.md, surgery-analytics.md, ../初版详细设计.md, ../v0.0.0.md, ../v0.1.1.md, ../v0.2.1.md, ../自动上传日志组件需求.md, ../Agent/工具设计.md, audit.md]
---

# 1. 需求

## 目标与范围

维护设备、设备系列、设备型号、设备编号规则、设备密钥、国家、区域和医院等主数据，为日志、运行数据、故障码、案例、Agent 和协作范围提供统一上下文。

- 设备支持查询、新增、编辑和删除；设备可选绑定医院，医院名称通过主数据查询展示。
- 设备型号、设备编号规则和密钥历史是日志上传、解密和解析的共同依据。
- 所有设备、型号、医院和密钥的变更必须遵循权限控制并记录审计。

## 非目标与后续阶段

- 当前不提供设备系列的用户维护入口；系列扩展的方式与权限待后续确认。
- 医院/园区多租户、医院管理员只能管理本院设备、设备别称和位置等能力暂不纳入本期规则。
- 当前不设置设备停用功能；设备是否引入归档能力待后续确认。
- `SR4339-2509009` 等完整序列号的识别与转换不纳入设备编号规则；如 Agent 需要支持，应在 Agent 功能中单独定义。

## 主数据功能需求

### 设备、系列与型号

- 设备归属于一个设备型号和一个设备系列；设备型号归属于一个设备系列。
  - 设备系列
    - 当前设备系列固定为两种，不提供用户维护入口。按当前数据库中的目录初始化：`SR`（中文名称「SR系列」，英文名称「SR Series」）和 `SA`（中文名称「SA系列」，英文名称「SA Series」）。
    - 系列通过数据库 Migration 初始化为目录数据，但不要求与其他初始化数据库脚本放在同一个文件；以 `series_id` 管理，按中英文名称显示。
  - 设备型号
    - 设备型号和系列是多对一的关系；型号是可维护的字典数据，同一系列下型号名称唯一。
    - 新增型号由具备设备管理权限的人员在系统中维护。新增型号可被使用
	    型号名称只允许大写字母和数字，长度为 `2–20`，例如 `4371`、`5G`、`BLOCK4`；不允许空格和连字符。
	    创建型号时确定该型号设备编号的补零位数，默认三位。位数与型号名称、所属系列一样，创建后不可修改。
	- 已建的设备型号不可修改名称、所属系列和补零位数。可以停用，停用后可以重新启用。
	- 删除仅适用于未被任何设备引用的错误或废弃型号，会移除该字典记录；停用保留记录与历史关联，只禁止后续选择。
		已被设备引用的型号不得删除，只能停用。
		停用型号不得用于新建设备，也不得改绑到其他设备。已关联该型号的设备继续保留并展示该型号；编辑这些设备的医院或密钥时，保持原型号不变。
  - 设备
    - 设备和型号是多对一的关系。设备编号在同一系列内唯一，不同系列可以出现相同编号。同一系列内，一个编号只对应一台设备和一个型号。
    - 每台设备使用不可变的数据库内部主键作为跨模块关联标识。日志、手术数据、运行数据、设备密钥及未来其他业务数据统一关联该内部主键，不以设备编号字符串作为关联键。按设备编号定位设备时必须同时提供系列；系列与设备编号共同确定唯一设备。
    - 新建设备时，设备系列和设备型号必填，医院选填；用户可以选择系列、型号，数据事实应以“设备型号所属系列”为准；不要允许设备的 `series_id` 与型号所属系列不一致。选定系列后型号选项仅提供该系列下的型号，直接选择型号时，自动填充系列。系统显示固定前缀 `型号-`，用户只填写纯数字编号。
	    附加后缀由后端固定配置，前端读取配置并通过下拉选择。当前选项为「无」和「单医生台车」；选择「单医生台车」时写入 `MMS`。
	    无后缀时，完整设备编号为“型号 + `-` + 补零后的编号”，例如 `4371-001`、`BLOCK4-001`。有后缀时再追加 `-` + 后缀代码，例如 `4372-007-MMS`。`MMS` 不与数字编号混写。
	    用户输入按该型号的补零位数补齐。输入 `7` 且位数为三位时保存为 `007`；有效数字超过该位数时拒绝创建，不截断。
	    完整编号在同一系列内唯一。同一系列下 `4372-007` 与 `4372-007-MMS` 是两台设备。已存在的历史编号保持原样，不按本规则改写。
    - 已关联日志、手术数据、运行数据或未来其他业务数据的设备不得删除；未被任何业务数据引用的设备允许删除。
    - 设备已新建后不能再修改型号、系列及其编号。设备同一时间最多绑定一家医院，可以更换为另一家，也可以清空为未绑定；不保留医院归属历史。未提交医院字段时保留原绑定，只有明确清空才解除绑定。
	    一个设备可以维护多把密钥。每条密钥必须有生效起始时间，结束时间可为空（表示永久）；时间精确到小时，起始时间必须早于结束时间，同设备的两个生效区间不得重叠。
	    同一有效时间内，同一把归一化后的密钥只能属于一台设备；不同设备使用相同密钥时，其生效区间不得重叠。
	    密钥输入支持大小写、半角冒号或连字符；存储、反查、CSV 导出和日志解密统一使用 `AA:BB:CC:DD:EE:FF`。重新解密曾依赖小写或混合大小写密钥的历史日志时，错误码和参数可能变化。
    - 按密钥查找与普通关键词搜索分开。系统按完整、规范化后的密钥精确匹配，并按查询时间返回唯一有效设备的编号、系列、型号和医院；不得返回密钥。通过设备编号进行精确查询或跨模块补全时必须同时提供系列。


### 医院与地理主数据

- 国家字典表、区域字典表、医院主表。
  - 国家与区域
    - 国家字典表维护 ISO 国家编码和名称。区域字典表维护国家下的区域编码和名称，当前先覆盖中国，其他国家后续补充。
    - 已有区域字典的国家，新建医院时必须从该字典选择区域。尚未建立区域字典的国家，不要求用户选择区域；系统使用该国家的一条「未分区」区域记录，医院编号的区域段为 `00`，例如 `US-00-0001`。该记录可保存、可筛选。已有区域字典的国家不能改用 `00`。
  - 医院
    - 医院支持查询、新增、改名、删除、启用和停用，权限由设备管理控制。
    - 医院编号是唯一业务编码，格式为“国家-区域-四位序号”，例如 `CN-SC-0001`。国家和区域构成前缀，后四位由系统按该前缀自动递增，用户不输入序号。保存时分配编号并以只读形式展示。序号只增不回收，已删除医院的编号不再使用。不同国家或区域各自计数。后端保证同一编号不会分配两次。
    - 同一国家与区域前缀下的四位序号达到 `9999` 后，拒绝新增医院并提示需要扩展医院编号规则；不得循环或复用已有序号。
    - 新建医院必须确定国家和区域。已有区域字典时区域必填；尚未建立区域字典时系统固定使用「未分区」，编号区域段为 `00`。编号不由用户输入，保存时按国家与区域前缀自动递增。
    - 同国家同区域内，规范化后的医院名称相同即使用已有医院及其编号，不新建、不分配新编号。名称不同则新建并分配下一个编号；不同国家或区域可以有同名医院。
    - 医院内部主键为 `hospital_id`，设备仅保存该稳定外键；医院名称不是设备表中的真实归属字段，展示时由 `hospital_id` 查询得到。
    - 医院创建后，医院编号、国家和区域不可修改。可以修改的是医院显示名称；名称修改后，关联设备通过 `hospital_id` 展示新名称。停用和重新启用只改变启用状态。
    - 被设备引用的医院不可删除，但可以停用；停用医院不再用于新建或改绑设备。停用本身不解除已有绑定，已绑定设备保持原 `hospital_id`，列表与详情在医院名称后显示“（已停用）”。
  - 设备与医院的关联
    - 设备暂时不强制绑定医院。已绑定后可以更换为另一家启用中的医院，也可以清空成未绑定。
    - 日志、手术数据和运行数据通过设备内部主键关联设备，不直接关联医院，也不保存设备医院归属的历史快照；需要展示医院时，读取设备当前的 `hospital_id`。未绑定时不显示医院。

## 前端 UI 与交互

设备管理、型号配置、医院管理这几部分都归类到系统设置中
	一级标题为基础配置，二级标题分别为 设备管理、型号配置、医院管理
	系统设置放置在顶部的设置按钮中，而不是导航标签
设备主数据页面由“设备列表”“设备型号”“医院”三个管理标签页组成。列表统一使用服务端分页；加载中、无数据、请求失败和操作成功/失败均提供明确状态反馈。按钮是否可见由权限控制，但后端权限校验仍是最终安全边界。

### 设备管理

- 列表默认展示设备编号、系列和型号，可拓展展示医院、国家和区域；按添加时间倒序，新的在前。
- 筛选器包括型号、系列、国家、区域和医院。国家变化时清空区域和医院，区域变化时清空医院，清空国家时区域和医院回到禁用状态。
- 普通关键词匹配设备编号、型号名称和医院名称，不包含系列或密钥；至少输入 2 个字符后查询，并采用防抖请求。
- 页面提供新增、编辑、删除和“按密钥查找”。操作列使用「编辑」「删除」文字按钮；编辑仅允许修改所属医院，删除仅适用于未被任何业务数据引用的设备。
- 按密钥查找使用独立弹窗，用户输入完整密钥后只展示匹配设备的编号、系列、型号和医院，不显示密钥。
- 新建设备以弹窗卡片呈现，表单按“系列、型号、数字编号、附加后缀、医院”排列。选择系列后只显示该系列的启用型号；直接选择型号时自动填充系列。
- 系统只读显示“型号-”前缀，用户只输入数字编号并从语义下拉选择「无」或「单医生台车」。提交前展示最终完整编号。
- 医院选填。用户可以通过国家和区域缩小医院候选范围，也可以直接输入医院名称；选中已有医院后自动展示国家和区域。名称匹配已有医院时使用该医院，名称不同时先调用医院新建流程分配编号，再绑定到设备。
- 编辑设备以弹窗卡片呈现；编号、系列和型号只读，只允许更换或清空医院。医院支持按名称或编号搜索，候选项只包含启用医院。
- 设备编辑分为“基础信息”和“密钥管理”标签。设备尚未保存时密钥标签不可用；基础信息不展示密钥。
- 密钥管理支持新增、编辑和删除，展示生效起始时间、结束时间和描述；密钥值按安全规则脱敏。

### 设备型号管理

- 列表展示设备型号、设备系列、状态、创建时间和操作；启用和停用的型号都保留在列表中。
- 页面提供“添加新型号”；新增时只填写所属系列和型号名称，补零位数由系统设置为三位，不要求用户配置。
- 不提供编辑入口。操作列使用文字按钮：启用型号显示「停用」，停用型号显示「启用」；未被设备引用时显示「删除」，已被引用时不可删除。
- 查询使用系列筛选器；关键词只匹配设备型号。

### 医院管理

- 列表展示医院编号、医院名称、国家、区域、状态、创建时间和操作；支持国家、区域和关键词筛选，关键词匹配医院编号和医院名称。
- 新增表单依次选择国家、区域和医院名称。该国家没有区域字典时不要求用户选择，系统展示「未分区」。
- 输入医院名称时，在已选国家和区域范围内联想现有医院。选中联想结果或名称精确匹配已有医院时，使用已有医院，不进入新建流程。
- 新建医院的完整编号由系统在保存时生成，保存后只读展示。
- 操作列使用文字按钮：启用医院显示「停用」，停用医院显示「启用」；未被设备引用时显示「删除」，已被引用时不可删除。
- 编辑时医院编号、国家和区域只读，只允许修改医院名称或启停。停用医院不出现在设备新建和改绑候选项中。

### 跨功能查询与自动补全

- 日志上传与 Agent 日志工具复用此能力补全设备编号、型号和密钥。按设备编号查询时必须同时提供系列；仅当结果唯一且输入合法时静默填充。无法找到时保留为空并要求用户补充，不覆盖不同的手工输入。
- 面向 Agent 的设备查询返回设备编号、系列、型号、国家、区域和医院等非密钥上下文；密钥值是否允许返回及脱敏规则须按调用权限与审计规则明确，不作为通用展示数据。

## 现有能力基线与待收敛差异

以下由当前页面、路由和服务核对得到，用于确认本章需求，不作为技术方案：

- 已有设备、型号、系列、医院、国家/区域和设备密钥的独立管理入口；设备新增/编辑已要求型号，并由型号反查系列；型号按“系列 + 型号”去重。
- 已有按设备编号查当前密钥、按密钥反查设备编号的接口，且设备密钥可按有效期维护。
- 当前设备编号校验仅接受“字母或数字 + 单个连字符 + 字母或数字”的通用格式，尚未按设备型号执行可配置规则；本章新增的编号规则需求是对此的业务收敛。
- 当前设备删除实现不会阻止已关联日志的设备删除，与本章规则冲突；应改造为引用保护。
- 当前医院创建接口校验国家、区域和医院编码唯一性，但医院编码格式主要由前端组合；应由后端按本章医院编号规则强制校验。
- 设备、型号、医院和密钥的新增、修改、删除属于可审计操作；实现须统一使用 [audit.md](audit.md) 所定义的 `AuditService` 与事件定义，而非由业务模块直接写审计记录。

## 需求来源

- [初版详细设计](../初版详细设计.md)“5.3 设备管理”与设备密钥规则。
- [v0.0.0](../v0.0.0.md) / [v0.1.1](../v0.1.1.md) 的国家、区域、医院、设备筛选和医院停用需求。
- [v0.2.1](../v0.2.1.md) 的设备系列、型号与设备绑定要求；[自动上传日志组件需求](../自动上传日志组件需求.md)及 [Agent 工具设计](../Agent/工具设计.md)中的设备/密钥识别、补全和查询要求。
- 当前设备管理页面和设备、型号、系列、医院、地理字典接口用于核对已实现交互与差异。

# 2. 技术方案

> 本章的“现有实现基线”来自当前仓库代码核对，用于说明已实现行为与工程化差异；它不是对第 1 章需求的修改。目标方案以第 1 章已确认需求为依据。

## 2.1 历史需求来源覆盖

- [初版详细设计](../初版详细设计.md)第 5.3 节：设备增删改查、基础信息/密钥管理分栏、按日志时间选择与写回设备密钥。
- [v0.0.0](../v0.0.0.md) 与 [v0.1.1](../v0.1.1.md)：国家、区域、医院主数据，医院编号、筛选、设备绑定及医院停用。
- [v0.2.1](../v0.2.1.md)：设备系列字典、系列—型号关系、设备新增/编辑时的系列与型号联动。
- [自动上传日志组件需求](../自动上传日志组件需求.md) 与 [Agent 工具设计](../Agent/工具设计.md)：设备编号、型号、系列、密钥的识别、补全、查询及日志上传复用。

## 2.2 现有实现基线

### 生产数据库结构基线（2026-12-06）

本节以生产环境导出的 schema-only 文件为准：MySQL 8.0.44、PostgreSQL 17.7。导出文件只证明表、字段、索引和约束现状，不包含任何业务记录，因此不能据此判断孤儿数据、重复数据、空值或区间重叠。

- MySQL `devices.id` 已存在且为 `INT` 自增主键，但没有业务表使用它作为设备外键；`devices.device_id` 仍是全局唯一的文本编号。
- `devices.series_id`、`device_model_id` 当前允许为空；表中仍有 `device_model`、`device_key`、`hospital`、`hospital_code`、`alias`、`location` 等兼容字段。
- MySQL `device_keys`、`logs`、`motion_data_files`、`feedbacks` 均以文本 `device_id` 保存设备编号，没有到 `devices.id` 的外键。
- MySQL 还存在旧 `surgeries.device_ids` 文本字段；必须通过数据盘点确认该表是否仍在使用，再决定迁移为规范关联表或退役，不能直接忽略。
- PostgreSQL `surgeries.device_id` 和 `surgery_analysis_task_meta.device_id` 均为文本；没有 MySQL 设备内部主键字段。两表已有按文本编号建立的索引。
- PostgreSQL 中部分手术索引语义重复，例如 `idx_surgeries_device_id` 与 `surgeries_device_id`；设备迁移时只保留目标命名的一组索引。
- `geo_region.region_code` 当前全局唯一，`hospital_master` 通过文本 `country_code`、`region_code` 关联地理字典；该结构不能支持每个国家各自拥有代码 `00` 的“未分区”区域。
- 医院还被 `hospital_permission_policies`、`hospital_permission_template_bindings`、`hospital_role_template_bindings` 引用；删除医院时必须明确保留现有级联语义并纳入审计。
- 本次 MySQL 结构导出中未发现 `SequelizeMeta` 和 `audit_logs`，且用户、角色、权限表结构早于当前仓库设计。部署设备 Migration 前，必须先完成生产库 Migration 基线接管，并验证登录、RBAC、审计 Migration 已按顺序执行。

### 数据模型与关联

- 当前已有 `devices`、`device_model_dict`、`device_series_dict`、`device_keys`、`hospital_master`、`geo_country`、`geo_region` 等模型。
- `devices` 当前保存 `device_id`、`series_id`、`device_model_id`、可空的 `hospital_id`，并保留兼容字段 `hospital_code`、`hospital` 与 `device_key`。其中医院名称和基础表密钥字段已不再作为真实业务归属字段维护。
- 设备以 `device_model_id` 关联型号，型号以 `series_id` 关联系列；设备服务在创建和编辑时会根据型号回填系列，并拒绝传入的系列与型号所属系列不一致。
- 医院通过 `hospital_id` 关联设备；设备、日志、手术和运行数据的页面查询会按设备当前医院关联展示医院信息。日志迁移期间同时保留文本 `device_id` 快照和可空 `device_ref_id`，当前日志查询已优先使用后者。
- `device_keys` 按设备编号与生效时间段保存多把密钥；服务按小时选择覆盖日志时间的密钥，并校验同一设备的时间区间不重叠。
- 当前 `backend/src/database/migrations/` 未包含上述设备、型号、系列、医院、地理和密钥表及其初始目录数据的 Migration；这些主数据模型尚未满足“全部由 Migration 演进”的工程要求。

### 已有接口与页面能力

- 设备：提供列表、创建、编辑、删除、按密钥反查设备、按设备编号查询当前密钥，以及设备密钥的增删改查接口。设备列表支持系列、国家、区域、医院和关键词过滤，并提供分页。
- 型号：提供按系列和状态查询、创建、编辑、启用/停用、删除。删除前会检查是否存在关联设备。
- 系列：当前仅提供读取接口，无新增、编辑、删除接口。
- 医院：提供列表、创建、编辑、删除和状态字段维护；删除前会检查是否仍被设备引用。国家和区域均通过现有地理字典校验。
- 前端 [Devices.vue](../../frontend/src/views/Devices.vue) 已有设备、型号、医院三个管理标签页；设备列表及型号、医院列表支持服务端分页，医院远程搜索最少输入 2 个字符，国家变更会清空区域和医院筛选。
- 前端医院表单会根据国家和区域组合医院编号，对中国地区要求选择区域，对非中国地区使用 `XX`；前端会在提交前以查询方式检查医院编号是否重复。

### 当前密钥行为

- 密钥新增与编辑目前接受以冒号或连字符分隔的 MAC 格式，但服务层未统一将值归一化为同一种格式；因此相同 MAC 的不同写法可能被视为不同值。
- 上传相关服务可按日志时间选择设备密钥；用户密钥成功解密后，可按小时切分时间段并写回 `device_keys`。默认兼容密钥不会写回。
- “按密钥反查设备”当前只按 `key_value` 查询并返回起始时间最新的一条记录，不处理同一密钥可能命中多个设备或时间范围的歧义。

## 2.3 现有实现与第 1 章需求的差异

### 设备系列、型号与编号

- 系列是否恰为两种、其初始化数据及中英文显示依赖现有数据库内容，当前代码未通过专用 Migration 保证。
- 型号接口只校验非空和“系列内唯一”，未校验大写字母数字、`2–20` 长度或禁止空格、连字符。
- 已建型号仍可通过编辑接口修改型号名称和所属系列；这与第 1 章“型号创建后名称、所属系列和补零位数均不可修改”的规则不一致。
- 设备编号仅采用通用正则 `^[0-9A-Za-z]+-[0-9A-Za-z]+$` 校验；尚未实现按型号配置后缀字符、长度、数字补零、完整编号推断型号或唯一匹配保护。
- 当前 `devices` 同时存储 `series_id` 和 `device_model_id`；服务层已做一致性校验，但数据库层没有可表达跨表一致性的约束。

### 设备与医院生命周期

- 当前删除设备不检查日志、手术、运行数据或其他业务引用，删除后仍保留引用该 `device_id` 的历史数据；与第 1 章的引用保护规则不一致。
- 医院删除已检查设备引用，符合“被设备引用不可删除”的方向；但停用医院仍可由设备编辑接口选择，尚未阻止其用于新建设备或编辑绑定。
- 医院编号格式、后四位数字、前缀自动生成等规则目前主要由前端实现；后端仅校验必填、国家/区域存在与全局唯一，不能作为最终约束。
- 设备模型仍保留 `hospital_code` 冗余字段；当前创建和编辑时会同步写入。第 1 章若坚持“设备只保存 `hospital_id`”，需迁移和清理该冗余字段的职责。

### 搜索、权限、审计与工程边界

- 设备关键词查询目前会匹配设备编号、历史 `device_key`、型号名称和医院名称；未设置最少 2 个字符的后端限制，也未匹配医院编号。前端设备主搜索已做防抖，但后端仍需承担输入约束与查询保护。
- 路由已使用 `device:read`、`device:create`、`device:update`、`device:delete` 权限；型号和医院维护复用设备权限。
- 当前设备、型号、医院控制器直接操作 Sequelize Model；设备及密钥控制器直接调用 `logOperation`。这与本项目要求的“Route/Controller 不直接操作 Model、业务审计统一经 `AuditService`”不一致。
- 当前未发现设备主数据专属的单元测试或集成测试；现有行为主要依赖页面和接口的手工验证。

## 2.4 目标方案

### 整体架构

设备内部主键是跨模块关联的唯一身份；设备编号是面向用户的业务编号，只在系列内唯一。所有新增业务写入必须先解析为内部主键，禁止业务模块继续以设备编号字符串直接关联设备。

```mermaid
flowchart LR
  Api["Route / Controller"] --> MasterService["主数据 Service"]
  MasterService --> ResolutionService["DeviceResolutionService"]
  MasterService --> AuditService["AuditService"]
  ResolutionService --> DeviceDb["MySQL 设备主数据"]
  MasterService --> MySqlData["MySQL 日志、运行数据、密钥"]
  MasterService --> PgData["PostgreSQL 手术数据"]
  Web["设备管理页面"] --> Api
  Agent["Agent / 上传客户端"] --> Api
```

- Controller 只负责鉴权、HTTP 输入校验、构造 `AuditContext` 和响应映射，不直接操作 Sequelize Model。
- `DeviceResolutionService` 是跨模块解析设备的唯一入口，支持按内部主键或“系列 + 设备编号”解析。
- MySQL 内的业务表使用真实外键关联 `devices.id`；PostgreSQL 因不能跨数据库建立外键，保存相同内部主键并由 Service 校验完整性。
- 设备编号、手术编号、历史文件路径和对象存储路径可以保留创建时的业务编号快照，但不得再作为实体关联依据。
- 日志上传、运行数据上传和 Agent 工具不得静默创建设备；设备不存在时返回受控错误，要求先在设备管理中创建。

### 数据模型与 Migration

#### 实体关系

```mermaid
erDiagram
  DEVICE_SERIES ||--o{ DEVICE_MODELS : "包含"
  DEVICE_SERIES ||--o{ DEVICES : "限定编号空间"
  DEVICE_MODELS ||--o{ DEVICES : "设备型号"
  HOSPITALS o|--o{ DEVICES : "当前归属"
  COUNTRIES ||--o{ REGIONS : "包含"
  REGIONS ||--o{ HOSPITALS : "所在区域"
  HOSPITAL_CODE_COUNTERS ||--o{ HOSPITALS : "分配编号"
  DEVICES ||--o{ DEVICE_KEYS : "维护密钥"
  DEVICES ||--o{ BUSINESS_DATA : "内部主键关联"

  DEVICES {
    bigint id PK
    bigint series_id FK
    bigint device_model_id FK
    bigint hospital_id FK
    string device_number
    datetime created_at
    datetime updated_at
  }
  DEVICE_MODELS {
    bigint id PK
    bigint series_id FK
    string device_model
    int number_digits
    boolean is_active
  }
  DEVICE_KEYS {
    bigint id PK
    bigint device_ref_id FK
    string key_value
    string key_lock_hash
    datetime valid_from
    datetime valid_to
  }
  HOSPITALS {
    bigint id PK
    string hospital_code UK
    bigint region_id FK
    string hospital_name
    string normalized_name
    boolean is_active
  }
```

| 实体                       | 关键字段与约束                                                       | 说明                                                            |
| ------------------------ | ------------------------------------------------------------- | ------------------------------------------------------------- |
| `device_series_dict`     | `series_code` 唯一                                              | Migration 初始化 `SR`、`SA` 及正确的 UTF-8 中英文名称；无写接口。                |
| `device_model_dict`      | `UNIQUE(series_id, device_model)`；`number_digits` 为 `1–9`     | 名称、系列和补零位数创建后不可修改；仅允许状态变化。                                    |
| `devices`                | `UNIQUE(series_id, device_number)`；型号、系列、医院外键                 | `id` 是内部身份；`device_number` 是完整业务编号。设备创建后编号、系列和型号不可修改。         |
| `device_keys`            | `device_ref_id` 非空外键；索引 `key_lock_hash`、`valid_from`、`valid_to` | 以设备内部主键保存归属；`key_value` 保存规范化值；同一密钥跨设备的有效区间不得重叠。       |
| `device_key_locks`       | `key_lock_hash` 主键                                            | 每个规范化密钥一条锁记录，解决首条密钥尚不存在时无法可靠行锁的问题；不通过 API 暴露。                 |
| `geo_region`             | `UNIQUE(country_code, region_code)`                           | 改为国家内唯一，使每个无区域字典的国家都可拥有代码 `00` 的“未分区”记录。                      |
| `hospital_master`        | `hospital_code` 唯一；`UNIQUE(region_id, normalized_name)`       | 国家由区域确定；编号、国家和区域创建后不可修改。                                      |
| `hospital_code_counters` | `PRIMARY KEY(country_code, region_code)`；`next_sequence`      | 事务锁定计数行后分配 `0001–9999`，只增不回收。                                 |
| MySQL 业务表                | 新增 `device_ref_id` 并关联 `devices.id`                           | 覆盖 `logs`、`motion_data_files`、`device_keys`、`feedbacks`；旧 `surgeries.device_ids` 盘点后迁移或退役。 |
| PostgreSQL 业务表           | 新增 `device_ref_id` 和索引                                        | 覆盖 `surgeries`、`surgery_analysis_task_meta`；由 Service 保证引用有效。 |

`normalized_name` 由服务端对医院名称执行 Unicode NFKC、去除首尾空白、合并连续空白和不区分英文大小写的规范化后生成。原始名称保留用于展示。

#### Migration 顺序

所有表、约束、索引和目录数据必须通过 `backend/src/database/migrations/` 演进，不依赖 `sequelize.sync`、启动时补列或手工 SQL。

1. **生产基线接管**：用 Adoption Migration 校验并登记现有表结构，不重建、不删除已有表；先完成登录、RBAC 和审计 Migration，建立可信的 Migration 历史。
2. **数据盘点**：输出无法匹配设备的日志、运行数据、密钥、反馈和手术记录；确认 MySQL 旧手术表是否仍在使用。存在孤儿数据或同一系列编号冲突时停止迁移并生成修复清单。
3. **主数据基线**：创建或校验系列、型号、设备、国家、区域、医院和密钥表；修正 `SR`、`SA` 中文名称编码；为型号增加 `number_digits`。
4. **兼容列**：给 MySQL、PostgreSQL 业务表增加可空 `device_ref_id` 和索引，保留原文本 `device_id` 作为只读编号快照。
5. **回填**：利用迁移前仍全局唯一的历史设备编号回填内部主键；不能唯一解析的记录进入修复清单，不得猜测或静默跳过。
6. **双写切换**：应用写入内部主键和编号快照；读取优先按内部主键，旧记录才允许受控回退到编号。
7. **约束收紧**：MySQL 引用列改为非空并增加外键；PostgreSQL 引用列改为非空并保留应用层校验；设备唯一约束从全局编号改为 `(series_id, device_number)`。
8. **兼容清理**：全部入口完成迁移后，删除按文本编号关联的 ORM Association、旧自动填充接口和冗余 `devices.hospital_code`、`devices.hospital`、`devices.device_key` 写入。

在第 7 步完成前，不允许生产环境创建跨系列同号设备。Migration 的 `down` 不自动破坏性回退；需通过前向修复 Migration 处理。

#### 已落地的 Migration 基线

- MySQL 基线 Migration：`backend/src/database/migrations/20261206120000-device-master-data-reference-baseline.js`。
- 该 Migration 已在生产数据库导出的隔离快照上验证可重复执行；不会重写既有设备编号、医院编号或业务数据。
- 当前阶段增加可空 `device_ref_id`、型号 `number_digits`、医院规范化名称/区域主键、医院编号计数器，并将旧编号无法解析的记录写入 `device_reference_migration_issues`。
- 已新增独立的孤儿引用清理 Migration：`backend/src/database/migrations/20261207100000-delete-orphan-device-references.js`。它只按基线 Migration 写入的异常记录白名单删除无法解析设备的历史 `device_keys` 和 `logs`，不扫描或删除后续新产生的记录；清理次数写入 `device_reference_cleanup_runs`，异常记录保留用于追溯。
- 在生产数据库隔离副本上验证：清理前为 7 条设备密钥和 23 条日志，清理后两类孤儿引用均为 0，Migration 重复执行为幂等无操作；未连接或修改生产数据库。
- 设备唯一性已从全局 `device_id` 调整为 `(series_id, device_id)`；新业务入口仍需在后续 Service Migration 完成系列+编号校验后开放跨系列同号。
- PostgreSQL 结构基线：`infrastructure/database/postgresql/migrations/20261206120000_device_master_data_reference_baseline.sql`，为手术及分析任务表增加可空内部设备引用和问题记录表。
- 已新增跨库回填 Migration：`backend/src/database/migrations/20261206130000-backfill-postgres-device-references.js`。它在 PostgreSQL 基线完成后读取 MySQL 设备主键，回填手术和分析任务的 `device_ref_id`；在生产快照演练中回填 821 条手术、9 条分析任务，另有 2 条手术和 3 条分析任务无法匹配设备，已进入 PostgreSQL 问题表并由后续清理 Migration 按白名单删除。
- 已新增 PostgreSQL 孤儿数据清理 Migration：`backend/src/database/migrations/20261206140000-delete-orphan-postgres-device-references.js`。它只删除回填问题表中确认的 2 条手术和 3 条分析任务，清理结果写入 `device_reference_cleanup_runs`；已在完整生产快照隔离环境验证。
- 本阶段不把引用列收紧为非空/外键；必须先处理问题表中的历史孤儿引用，再通过后续前向 Migration 收紧约束。
- 已完成一次全量生产快照 Migration 演练：MySQL 全部 Migration 按文件顺序成功，PostgreSQL 设备引用基线成功；演练新增了认证数据前置处理，严格删除快照中确认的 2 条半绑定钉钉用户记录，并验证设备清理结果为 7 条密钥、23 条日志。该演练运行在隔离副本，未连接或修改生产数据库。
- 全量演练顺序及认证数据前置 Migration 见 [login.md](login.md)；生产正式执行前仍需重新备份，并确认目标数据库中的用户主键集合未发生变化。
- 已新增 `DeviceResolutionService` 及 `GET /api/devices/resolve`，统一按内部设备 ID 或“系列 + 设备编号”解析；不接受仅凭设备编号猜测设备。
- 已新增 `DeviceMasterService`，新设备创建、医院绑定/解绑和删除入口使用事务、停用状态校验及业务引用保护；旧设备编辑接口已禁止修改设备编号、系列和型号。
- 型号新增已增加大写字母/数字格式校验并固定补零位数为三位；型号名称和所属系列的已有关联记录不可通过编辑接口修改。
- 日志上传、运行数据上传以及手术/分析任务元数据写入已开始双写 `device_ref_id`；旧文本 `device_id` 仍作为兼容快照保留。日志列表、按设备分组、日志时间筛选、按设备自动回填密钥，运行数据列表/分组/时间筛选，手术列表/分组/时间筛选和分析任务元数据查询，日志解析/重解析 Worker 的系列上下文读取，以及 Agent 设备上下文查询已切换为优先使用内部设备主键。仅对 `device_ref_id IS NULL` 的历史记录保留受控的 `device_id` 兜底；手术统计中的 pending 数据也已按 `device_ref_id` 优先关联，仅在两侧均无内部主键时按旧编号兜底。
- 密钥表在完成归属回填及非空外键校验后，由 `20261210100000-remove-device-number-from-device-keys.js` 移除文本 `device_id` 和相关索引。密钥的写入、查询及设备删除时的密钥引用检查均使用 `device_ref_id`。
- 已新增 `DeviceReferenceGuard`：设备删除检查 MySQL 业务表与 PostgreSQL 手术/分析任务表的内部主键及旧编号引用；任一跨库检查失败或发现引用时拒绝删除。旧文本编号解析仅在结果唯一时允许兼容回填，跨系列歧义直接拒绝。
- Service、权限和审计收口：型号创建/启停/删除、医院创建/改名/启停/删除均已收敛到对应 Service；医院创建路由使用 `device:create`，修改使用 `device:update`，删除使用 `device:delete`。相关成功审计统一经 `AuditService`，型号和医院状态事件记录 `activeBefore`/`activeAfter`，医院名称、设备和型号的不可修改字段由后端拒绝。

### 后端 Service 契约

| Service | 核心职责 | 事务与并发要求 |
| --- | --- | --- |
| `DeviceMasterService` | 设备列表、创建、医院绑定/解绑、删除保护。 | 创建与成功审计同事务；删除使用设备级互斥锁并检查全部引用。 |
| `DeviceResolutionService` | 按内部主键或“系列 + 编号”解析设备；返回展示上下文。 | 只读；禁止按编号单字段取第一条。 |
| `DeviceModelService` | 型号创建、列表、启用/停用、删除。 | 状态变更与审计同事务；删除前锁定并检查设备引用。 |
| `HospitalMasterService` | 医院联想、存在则返回、否则创建、改名、状态和删除。 | 同区域同名并发创建依靠唯一约束收敛；冲突后读取既有医院。 |
| `HospitalCodeAllocator` | 按国家与区域分配四位编号。 | `SELECT ... FOR UPDATE` 锁定计数行；超过 `9999` 拒绝。 |
| `DeviceKeyService` | 密钥规范化、有效期维护、按时点查找设备。 | 先创建或读取 `device_key_locks` 行并 `FOR UPDATE`，再检查同设备及跨设备区间；成功变更与审计同事务。 |
| `DeviceReferenceGuard` | 统一检查 MySQL、PostgreSQL 及任务中的设备引用。 | 删除和跨库业务写入在独占数据库连接上取得同一个 `device-ref:{id}` MySQL advisory lock；持锁完成检查或写入后释放，防止跨库检查竞争。 |

#### Service 方法与业务规则

| Service 方法                                                                 | 输入                                                           | 返回                      | 主要业务错误                                                                    |
| -------------------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------- | ------------------------------------------------------------------------- |
| `DeviceMasterService.create(command, auditContext)`                        | `seriesId`、`deviceModelId`、数字编号、`suffixCode`、可选 `hospitalId` | `Device`                | `DEVICE_MODEL_INACTIVE`、`DEVICE_NUMBER_INVALID`、`DEVICE_NUMBER_DUPLICATE` |
| `DeviceMasterService.updateHospital(internalId, hospitalId, auditContext)` | 内部设备 ID、医院 ID 或 `null`                                       | `Device`                | `DEVICE_NOT_FOUND`、`HOSPITAL_INACTIVE`                                    |
| `DeviceMasterService.delete(internalId, auditContext)`                     | 内部设备 ID                                                      | 无                       | `DEVICE_IN_USE`                                                           |
| `DeviceResolutionService.resolveBySeriesAndNumber(seriesId, deviceNumber)` | 系列 ID、完整设备编号                                                 | `DeviceContext`         | `DEVICE_NOT_FOUND`                                                        |
| `DeviceModelService.create(command, auditContext)`                         | 系列、型号名称；补零位数由服务端设置为三位                                        | `DeviceModel`           | `DEVICE_MODEL_DUPLICATE`、`DEVICE_MODEL_INVALID`                           |
| `DeviceModelService.setActive(id, active, auditContext)`                   | 型号 ID、状态                                                     | `DeviceModel`           | `DEVICE_MODEL_NOT_FOUND`                                                  |
| `DeviceModelService.delete(id, auditContext)`                              | 型号 ID                                                        | 无                       | `DEVICE_MODEL_IN_USE`                                                     |
| `HospitalMasterService.suggest(query)`                                     | 国家、区域、名称关键词                                                  | `Hospital[]`            | `HOSPITAL_QUERY_INVALID`                                                  |
| `HospitalMasterService.resolveOrCreate(command, auditContext)`             | 国家、区域、医院名称                                                   | `{ hospital, created }` | `REGION_REQUIRED`、`HOSPITAL_CODE_EXHAUSTED`                               |
| `HospitalMasterService.rename(id, name, auditContext)`                     | 医院 ID、新名称                                                    | `Hospital`              | `HOSPITAL_NAME_DUPLICATE`                                                 |
| `DeviceKeyService.lookup(key, at, auditContext)`                           | 完整密钥、可选查询时点；缺省为服务端当前小时                                       | `DeviceContext`         | `DEVICE_KEY_NOT_FOUND`、`DEVICE_KEY_AMBIGUOUS`                             |
| `DeviceKeyService.create/update/delete(...)`                               | 内部设备 ID、密钥、有效期                                               | `DeviceKey` / 无         | `DEVICE_KEY_INTERVAL_OVERLAP`、`DEVICE_KEY_INVALID`                        |

关键业务不变量：

- 设备编号由型号名称、补零后的数字和可选后缀构造；Service 不接受客户端提交任意完整编号覆盖结果。
- 编号生成、旧版完整编号校验和编号提取共用后端的后缀配置。新版生成时将 `mms` 规范化为 `MMS`；未配置的后缀返回 `400 DEVICE_NUMBER_INVALID`。
- 设备、型号和医院的不可修改字段即使由旧客户端提交，也返回业务错误，不静默忽略。
- 停用型号保留已有设备；停用医院保留已有绑定。两者都不得用于新的选择或改绑。
- 医院名称联想只是交互辅助；最终“已有或新建”由 `resolveOrCreate` 在事务中决定。
- 密钥区间采用半开区间 `[validFrom, validTo)`；`validTo=null` 表示无穷。任意两个相同规范化密钥的跨设备区间不得相交。
- 设备删除必须确认所有 MySQL、PostgreSQL 业务引用均为空；任一检查不可用时失败关闭，不得删除。

### 授权决策

复用现有权限目录，不新增细粒度权限。

| 权限              | 允许操作                        |
| --------------- | --------------------------- |
| `device:read`   | 查询设备、系列、型号、医院和地理字典；按密钥查找设备。 |
| `device:create` | 读取可选的设备编号后缀；创建设备、型号和医院。     |
| `device:update` | 设备医院绑定、型号/医院启停、医院改名、设备密钥维护。 |
| `device:delete` | 删除未被引用的设备、型号和医院。            |

所有 API 先校验 Bearer 身份和账户状态，再校验权限。前端按钮可见性不是安全边界。

### HTTP API 契约

OpenAPI 是唯一 API 契约来源。`openapi.yaml` 引用设备、型号、医院以及 `paths/device-dictionaries.yaml` 中的系列和地理字典接口。对外字段使用 camelCase。

| 接口                                      | 权限              | 请求                                                             | 成功响应                                       |          |
| --------------------------------------- | --------------- | -------------------------------------------------------------- | ------------------------------------------ | -------- |
| `GET /api/device-series`                | 已登录           | 无                                                              | `{ items: DeviceSeries[] }`，仅含启用系列    |          |
| `GET /api/device-models`                | `device:read`   | `seriesId`、`search`、`includeInactive`、分页                       | `DeviceModelPage`                          |          |
| `POST /api/device-models`               | `device:create` | `{ seriesId, name }`；服务端设置 `numberDigits=3`                    | `201 DeviceModel`                          |          |
| `PATCH /api/device-models/{id}/status`  | `device:update` | `{ active }`                                                   | `DeviceModel`                              |          |
| `DELETE /api/device-models/{id}`        | `device:delete` | 无                                                              | `204`                                      |          |
| `GET /api/devices`                      | `device:read`   | 系列、型号、国家、区域、医院、关键词、分页                                          | `DevicePage`，默认 `createdAt DESC, id DESC`  |          |
| `GET /api/devices/number-suffixes`      | `device:create` | 无                                                              | `{ suffixCodes: ["", "MMS"] }`             |          |
| `POST /api/devices`                     | `device:create` | `{ seriesId, deviceModelId, number, suffixCode?, hospitalId? }` | `201 Device`                              |          |
| `PATCH /api/devices/{id}/hospital`      | `device:update` | 必填 `hospitalId`，正整数或 `null`                                 | `Device`                                   |          |
| `DELETE /api/devices/{id}`              | `device:delete` | 无                                                              | `204`                                      |          |
| `GET /api/devices/resolve`              | `device:read`   | `seriesId`、`deviceNumber`                                      | `DeviceContext`                            |          |
| `POST /api/device-key-lookups`          | `device:read`   | `{ key, at? }`                                                 | 不含密钥的 `DeviceContext`                      |          |
| `GET /api/devices/{id}/keys`            | `device:read`   | 分页                                                             | `DeviceKeyPage`，密钥按授权脱敏                    |          |
| `POST /api/devices/{id}/keys`           | `device:update` | 密钥、有效期、描述                                                      | `201 DeviceKey`                            |          |
| `PATCH /api/devices/{id}/keys/{keyId}`  | `device:update` | 可修改字段                                                          | `DeviceKey`                                |          |
| `DELETE /api/devices/{id}/keys/{keyId}` | `device:update` | 无                                                              | `204`                                      |          |
| `GET /api/hospitals`                    | `device:read`   | 国家、区域、关键词、状态、分页                                                | `HospitalPage`                             |          |
| `GET /api/hospitals/suggestions`        | `device:read`   | `query`；可选 `countryCode`、`regionId`、`activeOnly`                 | `{ items: HospitalSuggestion[] }`，最多 20 条 |          |
| `POST /api/hospitals/resolve-or-create` | `device:create` | `{ countryCode, regionId?, name }`                             | `200/201 { hospital, created }`            |          |
| `PATCH /api/hospitals/{id}/name`        | `device:update` | `{ name }`                                                     | `Hospital`                                 |          |
| `PATCH /api/hospitals/{id}/status`      | `device:update` | `{ active }`                                                   | `Hospital`                                 |          |
| `DELETE /api/hospitals/{id}`            | `device:delete` | 无                                                              | `204`                                      |          |
| `GET /api/geo/countries`                | `device:read`   | 无                                                              | `{ items: Country[] }`                     |          |
| `GET /api/geo/regions`                  | `device:read`   | `countryCode`                                                  | `{ items: Region[], usesUndividedRegion }` |          |

- `Device` 的 `id` 是内部设备 ID；`deviceNumber` 是展示编号。调用方不得把两者都命名为 `deviceId`。
- 启用系列供全局切换使用，允许所有已登录用户查询。地理字典和医院联想仍要求 `device:read`。
- 关键词少于 2 个字符时不执行模糊查询；空关键词表示不限制。
- 医院联想查询至少需要 2 个字符，匹配规范化医院名称或医院编号。设备绑定下拉只显示启用医院，医院新增表单按国家和区域带上停用医院供复用。保存时由 `resolve-or-create` 在事务中按区域和规范化名称查找已有医院或分配新编号。
- 密钥必须放在 POST 请求体中，不得放入 URL、Query、错误响应、访问日志或审计详情。
- 旧 `/api/devices/:device_id/keys` 与仅传 `device_id` 的自动填充接口在迁移期标记废弃；跨系列同号开放前必须完成调用方迁移。

统一业务错误至少包含：

`DEVICE_NOT_FOUND`、`DEVICE_IMMUTABLE_FIELD`、`DEVICE_NUMBER_INVALID`、`DEVICE_NUMBER_DUPLICATE`、`DEVICE_IN_USE`、`DEVICE_MODEL_INVALID`、`DEVICE_MODEL_INACTIVE`、`DEVICE_MODEL_DUPLICATE`、`DEVICE_MODEL_IN_USE`、`HOSPITAL_NOT_FOUND`、`HOSPITAL_INACTIVE`、`HOSPITAL_NAME_DUPLICATE`、`HOSPITAL_CODE_EXHAUSTED`、`REGION_REQUIRED`、`DEVICE_KEY_INVALID`、`DEVICE_KEY_NOT_FOUND`、`DEVICE_KEY_INTERVAL_OVERLAP`。

### 前端交互

- 第 1 章“前端 UI 与交互”是产品交互的唯一来源，本节不重复页面字段和按钮规则。
- 将现有 `Devices.vue` 拆为设备列表、设备表单、密钥面板、密钥查找弹窗、型号列表、型号创建、医院列表和医院表单组件；页面仅负责标签页组合。
- 设备筛选、医院级联、型号联动、编号构建、MAC 规范化和医院联想分别封装为 composable 或无状态工具，避免在多个页面复制规则。
- API 返回和后端业务错误是数据事实来源；前端负责即时校验和状态反馈，不自行放宽服务端规则。
- 所有用户可见文案使用 i18n；仅维护 `zh-CN.json` 与 `en-US.json`，两者键结构一致。

## 2.5 权限与安全

- 密钥只接受完整值精确查询；不得进入普通关键词索引、列表字段、前端持久化、URL、运行日志或审计详情。
- 密钥响应默认脱敏；只有密钥维护表单在明确权限和最小必要场景下处理原值，页面关闭后清空内存状态。
- 按密钥查找按用户和 IP 限流；连续无效查询只记录聚合运行指标，避免用审计表放大攻击流量。
- 医院名称、设备编号和搜索参数设置长度上限；模糊查询转义 `%`、`_`，分页上限为 `100`。
- 所有编号、名称、MAC 格式和有效期规则以后端校验为准；前端校验仅用于及时反馈。
- 跨库业务写入和设备删除统一经过 `DeviceReferenceGuard`；不得由脚本或 Worker 绕过。

## 2.6 审计与运行日志

事件必须先加入 `backend/src/audit/eventDefinitions.js`，并扩展允许的目标类型 `DEVICE`、`DEVICE_MODEL`、`HOSPITAL`、`DEVICE_KEY`。所有写入经 `AuditService.record`；成功变更与业务写入同事务提交。

| 业务动作 | 事件码 | 审计目标 | details 白名单 |
| --- | --- | --- | --- |
| 创建设备 | `DEVICE.CREATED` | `DEVICE` | `seriesId`、`deviceModelId`、`hospitalId`、`hasSuffix` |
| 更换/清空医院 | `DEVICE.HOSPITAL_CHANGED` | `DEVICE` | `oldHospitalId`、`newHospitalId` |
| 删除设备 | `DEVICE.DELETED` | `DEVICE` | `seriesId`、`deviceModelId` |
| 创建型号 | `DEVICE_MODEL.CREATED` | `DEVICE_MODEL` | `seriesId`、`numberDigits` |
| 启停型号 | `DEVICE_MODEL.STATUS_CHANGED` | `DEVICE_MODEL` | `activeBefore`、`activeAfter` |
| 删除型号 | `DEVICE_MODEL.DELETED` | `DEVICE_MODEL` | `seriesId` |
| 创建医院 | `HOSPITAL.CREATED` | `HOSPITAL` | `countryCode`、`regionCode`；复用已有医院不写变更审计 |
| 医院改名 | `HOSPITAL.RENAMED` | `HOSPITAL` | 不记录名称全文，只记录 `nameChanged: true` |
| 启停医院 | `HOSPITAL.STATUS_CHANGED` | `HOSPITAL` | `activeBefore`、`activeAfter` |
| 删除医院 | `HOSPITAL.DELETED` | `HOSPITAL` | `countryCode`、`regionCode` |
| 维护密钥 | `DEVICE_KEY.CREATED/UPDATED/DELETED` | `DEVICE_KEY` | `internalDeviceId`、有效期、`descriptionChanged`；不含密钥 |
| 按密钥查找 | `DEVICE_KEY.LOOKUP` | 命中时为 `DEVICE` | `matched`、`atProvided`；不含密钥或其哈希 |

预期业务拒绝在回滚后以独立事务记录 `DENIED`，原因码采用对应 API 错误码；格式错误和限流可只记录脱敏运行指标。审计写入失败时，高风险业务变更必须回滚并返回通用失败。

# 3. 验收标准与测试

## Migration

- 在空测试库和代表性历史库执行 MySQL、PostgreSQL Migration，验证目录数据、UTF-8 中文、唯一约束、索引和外键。
- 验证孤儿设备编号、无法唯一回填、系列内冲突和密钥重叠会明确失败并输出修复清单，不静默覆盖。
- 验证双写阶段可回滚应用版本；放开系列内同号后的结构变更不做破坏性自动回退。

## Service 单元测试

- 设备编号覆盖补零、上限、无后缀、`MMS` 的大小写归一化、未配置的后缀、系列内重复、跨系列同号和不可修改字段。
- 型号覆盖格式、系列内唯一、启停、已引用删除保护和补零位数不可修改。
- 医院覆盖联想复用、并发同名创建、编号并发分配、序号不回收、`9999` 耗尽和 `00` 未分区。
- 密钥覆盖格式归一化、半开区间边界、同设备重叠、跨设备重叠、无期限区间和按时点查找。
- 设备删除覆盖 MySQL、PostgreSQL 任一引用存在、依赖库不可用及并发新增引用，均不得误删。

## HTTP 与授权集成测试

- 覆盖 `401`、账户停用后的 `403`、四类 `device:*` 权限和前端按钮权限映射。
- 每个 OpenAPI 接口验证正常、边界、失败响应及 camelCase 字段；旧接口迁移期行为与废弃标记一致。
- 验证关键词最少 2 字符、分页上限、默认新增时间倒序、系列和地理级联筛选。
- 验证设备编号精确查询必须带系列；跨系列同号不会串联日志、运行数据、手术、密钥或 WebSocket 订阅。
- 验证密钥查找不在 URL、响应、访问日志、错误信息和审计中泄露密钥。

## 审计与前端测试

- 事件定义测试覆盖事件码、目标类型、结果、原因码和 `details` 白名单；密钥及其变体必须被拒绝或脱敏。
- 集成测试验证成功业务变更与审计原子提交，拒绝审计独立提交，审计失败时业务回滚。
- 前端单元测试覆盖设备编号构建、MAC 规范化、关键词最少长度、筛选级联清空和医院联想复用。
- 组件测试覆盖创建/编辑只读状态、型号无编辑入口、密钥弹窗不展示原值和医院编号保存后只读。
