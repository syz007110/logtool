---
title: 国际化平台能力
status: draft
created: 2026-11-04
updated: 2026-12-02
related: [../初版详细设计.md, ../v0.0.0.md, ../v0.1.1.md, error-codes.md, client-applications.md]
---

# 1. 需求

## 目标与范围

提供应用界面与故障码业务内容的中英文能力，确保用户切换语言后看到一致、可维护的内容。

- 应用界面支持中文、英文切换；所有用户可见文案使用统一语言资源，并保持两种语言键结构一致。
- 故障码的提示、操作、参数、说明、检测方法等多语言字段可独立维护、查询、批量导入及按语言导出；定义类字段保持不随语言变化。
- 自动翻译从中文填充目标语言的空字段，必须由用户显式触发和确认，且不得覆盖人工已维护内容。

## 非目标与后续阶段

- 第三方翻译引擎、语种扩展、审核流程和译文质量规则未在历史需求中定案，待确认。
- 本功能不负责替代各业务页面的领域文案设计，只提供通用约束与故障码内容维护能力。

## 前端 UI 与交互

- 提供明确的语言切换入口；切换后保持当前业务上下文。
- 多语言故障码编辑按语言切换内容；翻译、导入失败和缺失内容需给出明确可恢复反馈。

## 需求来源

- [初版详细设计](../初版详细设计.md)故障码管理的中英文与自动翻译需求。
- `v0.0.0` / `v0.1.1` 的多语言故障码维护与导出需求。
- 前端国际化约束以项目 `AGENTS.md` 为当前工程规则。


## 本轮补充需求与待确认行为（2026-12-02）

以下从历史文档与当前代码补充。历史要求、代码现状和疑问分别注明；本节供用户核对，不自动替换上文需求。

- I18N-B01：案例也有标题/现象/原因/方案/备注/关键词多语言与自动翻译，字段清单归案例功能。
- I18N-B02：通用 i18n 文本已有新增/更新、查询和删除，需明确是否保留及其与前端 JSON 资源的边界。
- I18N-B03：界面中英文与业务内容多语言分别维护，业务语种不自动限制为两个界面语种。

### 历史需求原文（按来源保留）

原文可能含旧方案、未决问题、技术草案或相互冲突的版本；保留用于核对，不表示已确认或已实现。仅增加引用缩进并移除行尾空格。

<details>
<summary>初版详细设计.md（原文件第 102–110 行）</summary>

来源：[初版详细设计.md](../初版详细设计.md)

> - 新增或修改故障码时，在弹窗标题的左侧加语言切换（tab/下拉菜单选择语言），并添加「自动翻译」按钮
>     - 新增或修改故障码，根据用户选择的系统语言默认显示对应的语言；
>     - 下拉选择语言后 ，弹窗中拥有多语言字段故障码表的数据会切换为对应的多语言表里的内容，若空不需要返回故障码表中的内容
>     - 精简提示信息、给用户的提示信息、操作信息也需要参与自动翻译
>     - 自动翻译是从中文自动翻译到对应语言，调用第三方翻译 API（讯飞），api调取失败后“提示自动翻译失败”
>     - 保存时写入 i18n_error_codes(lang=目标语言) 中对应字段
>     - 不需要单独分割的技术说明字段多语言编辑板块，根据用户选择的系统语言默认显示对应的语言的字段，显示的内容就是故障码表的字段（故障码表中有多语言的字段需要匹配对应多语言表中的字段）
>     - **自动翻译逻辑**：只翻译多语言中空白的部分（修改或者新增弹窗中空白部分才会被自动翻译，减少api调用，避免用户手动填写的被覆盖），保护人工修改，要求用户显式确认；
>     - Category、level、Solution的数据源都是根据error_codes获得的，不需要参与翻译，不同系统语言下使用i8n翻译

</details>

<details>
<summary>v0.1.1.md（原文件第 435–479 行）</summary>

来源：[v0.1.1.md](../v0.1.1.md)

> # 9.故障码表 主表部分与多语言部分分离
>
> - MySQL表分离
>
>     ```sql
>     CREATE TABLE IF NOT EXISTS error_codes (
>       id INT AUTO_INCREMENT PRIMARY KEY,
>       subsystem VARCHAR(100),
>       code VARCHAR(50) NOT NULL,
>       is_axis_error BOOLEAN DEFAULT FALSE,--
>       is_arm_error BOOLEAN DEFAULT FALSE,
>       ~~short_message TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT '精简提示信息（中文/默认）',
>       user_hint TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT '用户提示信息（中文/默认）',
>       operation TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci COMMENT '操作信息（中文/默认）',
>       detail TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
>       method TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,~~
>       ~~param1 VARCHAR(100),'故障日志记录的参数1'
>       param2 VARCHAR(100),'故障日志记录的参数2'
>       param3 VARCHAR(100),'故障日志记录的参数3'
>       param4 VARCHAR(100),'故障日志记录的参数4'~~
>       solution TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
>       for_expert BOOLEAN DEFAULT FALSE,
>       for_novice BOOLEAN DEFAULT FALSE,
>       related_log BOOLEAN DEFAULT FALSE,
>       stop_report TEXT,
>       level VARCHAR(50),
>       ~~tech_solution TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,
>       explanation TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci,~~
>       category VARCHAR(100),
>       UNIQUE KEY unique_subsystem_code (subsystem, code)
>     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
>
>     ```
>
> - 前端输入的分离，新建或编辑故障码表时，输入的内容分为几类，通过tab切换来填写输入；
>     - 分为：定义：子系统、故障码、故障分分类、故障等级、日志分析分类、处理措施（subsystem 、code、is_axis_error、is_arm_error 、for_expert、for_novice 、related_log、solution）；故障提示：精简提示信息、给用户的提示信息、操作信息（short_message 、user_hint 、operation）；故障参数：参数1、参数2、参数3、参数4（param1 、param2、param3 、param4）；故障说明：详细信息、检测方案、技术排查方案（detail 、operation 、tech_solution ）；故障解析：解释（explanation ）；
>     - 其中 故障提示、故障参数、故障说明、故障解析需要有自动翻译功能，新增或更编辑故障码根据系统语言打开对应主表+多语言表弹窗，自动翻译的下拉菜单此时应该是系统语言；
>     - 自动翻译功能应该格根据当前选择的语言进行翻译，源语言默认中文，目标语言使用当前下拉菜单选择的语言
>     - 定义：包含了故障码表主表的所有字段
>     - 提示信息：普通账户提示信息、管理员账户提示信息、操作信息（short_message 、user_hint 、operation）三个字段，允许不输入任何内容；填写（选中输入框且未填充任何内容时）管理员账户提示信息时，会自动把普通账户提示信息填充，底部显示预览小字号（拼接提示信息+操作信息），分两行，第一行：普通账户提示信息，操作信息；第二行：管理员账户提示信息，操作信息
>     - 参数：普通的输入框，可以直接填入faultmapping中meta的值，联想提示输入；
> - 导出故障码功能有点慢。说明tsv和csv差异；
> - 故障码表中字段彻底删除；
> - 不同设备类型的故障码表
>

</details>


### 补充来源核对

概念/术语/同义词表在 v0.1.1 标题已删除线标记，在旧版本仍有提议；保留为历史撤回/待确认项，不恢复为本期需求。

<details>
<summary>v0.1.1.md（原文件第 390–430 行）</summary>

来源：[v0.1.1.md](../v0.1.1.md)

> # ~~7.增加概念、术语、同义词表~~
>
> 项目中很多地方可能会用到，比如智能搜索功能（需要把用户的口语表达在返回搜索时使用同义词进行or检索）、日志的自然语言搜索功能（需要将用户的表达转化为标准术语进行日志查询）、翻译功能（需要做术语的完美替换），
>
> 所以会考虑维护以下几个表
>
> Concept（概念表）【核心】
>
> 主要字段：
>
> ```sql
> concept_id VARCHAR(64) PRIMARY KEY,
> category VARCHAR(32),
> status ENUM('active','deprecated'),
> description TEXT
> ```
>
> 术语表
>
> 主要字段：
>
> ```sql
> term_id BIGINT PRIMARY KEY AUTO_INCREMENT,
> concept_id VARCHAR(64),
> lang VARCHAR(8),
> term VARCHAR(255),
> is_preferred BOOLEAN
> ```
>
> 同义词
>
> 主要字段：
>
> ```sql
> synonym_id BIGINT PRIMARY KEY AUTO_INCREMENT,
> concept_id VARCHAR(64),
> lang VARCHAR(8),
> expression VARCHAR(255),
> weight INT
> ```
>

</details>

<details>
<summary>v0.0.0.md（原文件第 401–441 行）</summary>

来源：[v0.0.0.md](../v0.0.0.md)

> # 7.增加概念、术语、同义词表
>
> 项目中很多地方可能会用到，比如智能搜索功能（需要把用户的口语表达在返回搜索时使用同义词进行or检索）、日志的自然语言搜索功能（需要将用户的表达转化为标准术语进行日志查询）、翻译功能（需要做术语的完美替换），
>
> 所以会考虑维护以下几个表
>
> Concept（概念表）【核心】
>
> 主要字段：
>
> ```sql
> concept_id VARCHAR(64) PRIMARY KEY,
> category VARCHAR(32),
> status ENUM('active','deprecated'),
> description TEXT
> ```
>
> 术语表
>
> 主要字段：
>
> ```sql
> term_id BIGINT PRIMARY KEY AUTO_INCREMENT,
> concept_id VARCHAR(64),
> lang VARCHAR(8),
> term VARCHAR(255),
> is_preferred BOOLEAN
> ```
>
> 同义词
>
> 主要字段：
>
> ```sql
> synonym_id BIGINT PRIMARY KEY AUTO_INCREMENT,
> concept_id VARCHAR(64),
> lang VARCHAR(8),
> expression VARCHAR(255),
> weight INT
> ```
>

</details>

# 2. 技术方案

## 本轮现有实现核对（2026-12-02）

静态阅读源码与接口；未连接生产数据库，未执行业务验收。以下为当前实现，目标方案待需求确认后补充。

### 现有行为

- i18n POST 为 upsert，但只检查 i18n:create；GET/DELETE 分别检查 read/delete。
- 故障码/案例有各自多语言接口；前端有 zh-CN/en-US 及登录语言键测试。

### 差异与待工程化事项

- 注释说 create 或 update，实际 POST 仅 create，授权语义待统一。
- 登录语言测试不证明所有页面无硬编码，也不证明第三方翻译保护人工内容。

### 实现证据入口

- [backend/src/routes/i18n.js](../../backend/src/routes/i18n.js)
- [backend/src/routes/i18nErrorCodes.js](../../backend/src/routes/i18nErrorCodes.js)
- [backend/src/routes/faultCases.js](../../backend/src/routes/faultCases.js)
- [frontend/src/i18n/locales/zh-CN.json](../../frontend/src/i18n/locales/zh-CN.json)
- [frontend/src/i18n/locales/en-US.json](../../frontend/src/i18n/locales/en-US.json)


## 数据与接口设计

### 数据模型与 Migration

### 后端 Service 契约

### 授权决策

### HTTP API 契约

## 权限与安全

## 审计与运行日志

# 3. 验收标准与测试

## 本轮验证清单（未执行）

已定位相关测试（本轮未运行，不代表完整覆盖）：

- [frontend/src/i18n/loginMessages.test.mjs](../../frontend/src/i18n/loginMessages.test.mjs)

待验证场景：

- I18N-V01：语言键结构及切换上下文。状态：待需求确认/待验证。
- I18N-V02：空译文与人工内容保护。状态：待需求确认/待验证。
- I18N-V03：翻译失败、导入编码。状态：待需求确认/待验证。
- I18N-V04：通用 upsert 权限。状态：待需求确认/待验证。

