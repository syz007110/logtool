---
title: 故障码与多语言内容
status: draft
created: 2026-11-04
updated: 2026-12-02
related: [../初版详细设计.md, ../v0.0.0.md, ../v0.1.1.md, ../v0.2.1.md, internationalization.md, storage-and-attachments.md, log-management.md]
---

# 1. 需求

## 目标与范围

维护设备故障码及其多语言解释，使人机交互、日志解析、故障码查询和技术排查使用同一套可版本化内容。

- 故障码以子系统与 `0X` 开头的六码故障类型码唯一标识；末位仅允许 A–E，并据此表达报警/提示/日志记录类别。
- 故障码包含定义、用户提示、操作信息、参数说明、详细说明、检测方法、处理措施、故障等级、分类、日志关联、分析分类和技术排查方案。
- 故障码释义用于日志解析，支持参数占位替换、多释义选择和单位换算。
- 所有查询展示根据当前语言读取相应的多语言内容；定义类字段不随语言改变。


## 非目标与后续阶段

- 不在本期重新定义设备固件产生故障码的规则。
- 不同设备类型拥有独立故障码表是后续需求，当前仍以设备系列上下文裁剪和匹配。
- 历史上已标记删除的故障码字段不重新引入；具体字段收敛待技术方案阶段按当前数据库核对。
## 前端 UI 与交互

### 故障码管理

- 按权限提供故障码查询、搜索、新增、编辑、删除和 CSV/TSV/XML 导出；列表至少展示子系统、故障码、提示/操作、参数和检测方法。
- 新增、编辑表单按“定义、故障提示、故障参数、故障说明、故障解析”分组或标签组织；子系统仅允许既定编号，故障码格式为 `0X[0-9A-F]{3}[ABCDE]`。
- 代码类别可自动推导默认故障等级和处理措施，但用户确认后的数据应明确展示。
- 一个故障码可关联多个日志分析分类；分类由配置管理维护，供日志批量查看筛选。
- 本地/远程对应子系统（01/08、03/09、05/0A）支持同步新增或更新；目标不存在时可创建，具体冲突规则待确认。

### 多语言与自动翻译

- 编辑弹窗提供语言切换；多语言字段切换后显示该语言已保存内容，空值不回退覆盖人工内容。
- 自动翻译从中文翻译到目标语言，只填充空字段，必须由用户显式触发并确认；第三方翻译失败显示明确错误。
- 多语言管理支持按子系统、故障码检索，单条维护和 CSV 批量导入；导入字段至少包含 subsystem、code、short_message、user_hint、operation，并校验必填组合。
- 支持选择一种或多种语言导出对应 XML；支持按语言导出 CSV/TSV，导出内容与当前语言匹配。

### 查询与技术排查方案

- 提供完整故障码查询入口，展示提示、操作、参数含义、详细信息、检测方法、技术排查方案和分类。
- 技术排查方案拥有独立查看/编辑入口，支持文本和图片附件；每个方案最多 5 张图片，图片可预览。其他附件需求待确认。
- 故障码创建、修改、删除、导入和导出均须被记录为系统操作审计。

### 配置管理关联

- 日志分析等级、故障案例状态、业务模块和知识库文件类型属于可维护配置；配置项支持标识、名称、映射、排序、启用状态以及相应的新增、编辑、删除。

## 需求来源

- 初版详细设计“1. 故障码管理模块、1.2 配置页面”。
- `v0.0.0` / `v0.1.1` 的主表与多语言分离、分组表单和导出需求。
- 当前故障码、多语言和分析分类页面用于核对现有功能。


## 本轮补充需求与待确认行为（2026-12-02）

以下从历史文档与当前代码补充。历史要求、代码现状和疑问分别注明；本节供用户核对，不自动替换上文需求。

- ERR-B01：唯一性从早期子系统+故障码扩展为系列+子系统+故障码；原文中的字段表、等级映射、释义与同步选项完整保留。
- ERR-B02：本地/远程同步包含目标缺失时创建，多语言及图片是否同步需确认。
- ERR-B03：已有 ES 同步与状态查询、临时图片清理入口；其产品操作权限待确认。

### 历史需求原文（按来源保留）

原文可能含旧方案、未决问题、技术草案或相互冲突的版本；保留它们用于逐条核对，不表示全部已确认或已实现。来源链接指向原文件，下面按原顺序收录相关段落；仅增加引用缩进并移除行尾空格。

<details>
<summary>初版详细设计.md（原文件第 37–144 行）</summary>

来源：[初版详细设计.md](../初版详细设计.md)

> ## 1. 故障码管理模块
>
> ### 1.1 功能需求
>
> 完整的故障码为16进制的无符号长整形，由子系统ID、故障臂号、故障关节号、故障码、故障等级组成；
>
> - 展示部分故障码数据库中的内容，表头：子系统号 | 故障码 | 给用户的提示信息+操作信息|参数1|参数2|参数3|参数4|检测方法|
> - 显示的内容根据系统语言显示对应多语言表（i18n_error_codes）内的内容
> - 按照权限区分支持不同用户类型对于故障码数据库的增删改查操作；
> - 故障码的增加修改对于各字段的需求如下
>
>
>     | 列名 | 填写方式 | 有效值 | 字段 | 必填 |
>     | --- | --- | --- | --- | --- |
>     | 子系统 | 01：运动控制软件；02：人机交互软件；03：医生控制台软件；04：手术台车软件；05：驱动器软件；06：图像软件；07：工具工厂软件。08：远程运动控制软件09：远程医生控制台软件0A: 远程驱动器软件；
>     仅可以填写上述子系统编号之一 | 1、2、3、4、5、6、7、8、9、A | subsystem  | Y |
>     | 故障码 | 区分故障类型不能重复，以“0X010A”形式填写，最后一位必须为字母且仅为“A、B、C、D、E”中一个A:A类故障报警，报警等级最高，影响状态机跳转；B:B类故障报警，报警等级次高，影响状态机跳转；C:C类故障报警，不影响状态机跳转，可忽略；D:提示信息；E:日志记录； | 以“0X010A”形式填写;
>     其中0X为16进制标志符，
>     最后一位必须为字母且仅为“A、B、C、D、E”中一个；
>     由子系统号与故障码组成的故障码不会重复对应唯一的故障类型 | code  | Y |
>     | 是否轴错误（TRUE/FALSE） | 标识此故障是否会有关节号，不影响交互软件显示；true = 有关节号，false = 无关节号 | TRUE/FALSE | is_arm_error | Y |
>     | 精简提示信息 | 普通账户下人机交互软件显示的中文提示信息，中文文字填写；1.任意一个非日志记录的故障码必须有精简的提示信息或操作信息其中之一；2.提示类故障，精简提示信息与给用户的提示信息一致； | 中文文字填写 | short_message | Y |
>     | 精简提示信息英文 | 普通账户下人机交互软件显示的英文提示信息，英文文字填写； | 英文文字填写 | short_message_en  | Y |
>     | 给用户的提示信息 | 维护账户或管理员账户下人机交互软件显示的中文提示信息，中文文字填写； | 中文文字填写 | user_hint  | Y |
>     | 给用户的提示信息英文 | 维护账户或管理员账户下人机交互软件显示的英文提示信息，英文文字填写； | 英文文字填写 | user_hint_en  | Y |
>     | 操作信息 | 人机交互软件显示的中文操作信息，中文文字填写； | 中文文字填写 | operation  | Y |
>     | 操作信息英文 | 人机交互软件显示的英文操作信息，英文文字填写； | 英文文字填写 | operation_en  | Y |
>     | 是否臂错误
>     （TRUE/FALSE） | 决定人机交互软件是否显示“XX臂”；TRUE = 显示“XX臂”，FALSE = 不显示“XX臂”， | TRUE/FALSE | is_axis_error  | Y |
>     | 详细信息 | 故障详细信息与描述 | 中文文字填写 | detail  | Y |
>     | 检测方法 | 故障检测方法的简述 | 中文文字填写 | method  | Y |
>     | 参数1 | 故障日志记录的参数1 | 中文文字填写 | param1  | Y |
>     | 参数2 | 故障日志记录的参数2 | 中文文字填写 | param2 | Y |
>     | 参数3 | 故障日志记录的参数3 | 中文文字填写 | param3 | Y |
>     | 参数4 | 故障日志记录的参数4 | 中文文字填写 | param4 | Y |
>     | 处理措施 | 故障的处理，根据故障码确定
>     方式A类故障：recoverable可恢复故障；recoverable可恢复故障；C类故障ignorable可忽略故障；D类tip提示信息,；E类log日志记录；仅在error_codes表，切换不同语言通过 | recoverable
>     unrecoverable
>     tips
>     log
>     ignorable | solution  | N |
>     | 专家模式
>     （TRUE/FALSE） | 用于区分是否在专家模式下显示记录该操作提示 | TRUE/FALSE | for_expert  | N |
>     | 初学者模式
>     （TRUE/FALSE） | 用于区分是否在初学者模式下显示记录该操作提示 | TRUE/FALSE | for_novice  | N |
>     | 日志
>     （TRUE/FALSE） | 用于区是否需要在UI日志中被记录 | TRUE/FALSE | related_log | N |
>     | 停止上报方法 |  | text | stop_report | N |
>     | 日志分析等级 | 个每个故障码设定分类一对多的形式 |  | VARCHAR |  |
>     | 故障等级 | 故障等级说明、根据故障码确定
>     高级：A类故障；
>     中级：B类故障；
>     低级：C类故障；
>     无：提示信息或日志记录； | 高级
>     中级
>     低级
>     无 | level  | N |
>     | 技术排查方案 | 故障报警的排查方案，用于故障小程序中 | 中文文字填写 | tech_solution  | N |
>     | 解释 | 故障报警的解释，用于日志分析工具解析；
>     需要结合故障详细信息，解释故障具体含义与各参数的含义 | 中文文字填写 | explanation  | N |
>     | 故障分类 | 故障报警的分类，用于故障小程序中 | 软件
>     硬件
>     日志记录
>     操作提示
>     安全保护 | category  | Y |
> - 新增或修改故障码时，在弹窗标题的左侧加语言切换（tab/下拉菜单选择语言），并添加「自动翻译」按钮
>     - 新增或修改故障码，根据用户选择的系统语言默认显示对应的语言；
>     - 下拉选择语言后 ，弹窗中拥有多语言字段故障码表的数据会切换为对应的多语言表里的内容，若空不需要返回故障码表中的内容
>     - 精简提示信息、给用户的提示信息、操作信息也需要参与自动翻译
>     - 自动翻译是从中文自动翻译到对应语言，调用第三方翻译 API（讯飞），api调取失败后“提示自动翻译失败”
>     - 保存时写入 i18n_error_codes(lang=目标语言) 中对应字段
>     - 不需要单独分割的技术说明字段多语言编辑板块，根据用户选择的系统语言默认显示对应的语言的字段，显示的内容就是故障码表的字段（故障码表中有多语言的字段需要匹配对应多语言表中的字段）
>     - **自动翻译逻辑**：只翻译多语言中空白的部分（修改或者新增弹窗中空白部分才会被自动翻译，减少api调用，避免用户手动填写的被覆盖），保护人工修改，要求用户显式确认；
>     - Category、level、Solution的数据源都是根据error_codes获得的，不需要参与翻译，不同系统语言下使用i8n翻译
> - 添加和修改故障码时，支持同步添加或修改本地和远程端对应的故障码，子系统定义中：其中 01和08，03和09，05和0A 对应的子系统一致，仅区分了本地和远程端，因此在修改或添加时选择了子系统为01和08，03和09，05和0A的故障码的弹窗内增加:同步选项：同步更新到本地/远程端；特别的，若修改时故障码不存在时，自动创建；
> - 故障码管理页面支持模糊搜索功能；
> - 故障码管理页面增加故障码查询功能：
>     - 在“添加故障码”按钮左侧，增加“故障码查询”按钮，点击后出现故障码查询的弹窗，用户输入完整的故障码（例如141010A），点击查询，显示该故障码的  |给用户的提示信息 +操作信息|参数1-4的具体含义|详细信息|检查方法|技术排查方案|故障分类|；可以借鉴释义测试功能 ^7f5bf9
>     - 显示的内容根据系统语言显示对应多语言表（i18n_error_codes）内的内容
> - 技术排查方案：目前只支持文字，独立的修改页面，独立的查看页面
>     - 开发时是存在本地，部署后存在oss，此项可配置；
>     - 下载过程从oss获取后从云服务中下载，oss和云服务器相当于内网
>     - 故障码管理页面的操作列增加，排查方案修改按钮，与设备详细日志列表中操作列一样，默认显示在省略号中，将删除按钮也放入省略号中；
>     - 点击“排查方案修改”后展示一个全高抽屉，显示排查方案修改页面，支持填写文本，增加支持附件上传，附件仅支持图片，每个技术排查方案最多5张图片
>     - 图片支持在线查看
> - 查询时需要可以显示技术排查方案的附件，图片支持预览，其他类型的附件 提供下载按钮，
> - 多语言管理页面
>     - 支持导出当前故障码数据库中的内容至 XML 格式；
>     - 其中故障码数据表（通过子系统号+故障码 对应到多语言数据表）的精简提示信息（short_message） 、给用户的提示信息（user_hint） 、操作信息（operation） 三列支持多语言模式，并且具备可扩展性；
>     - 具备导出xml、导入对应语言的精简提示信息（short_message） 、给用户的提示信息（user_hint） 、操作信息（operation） 和搜索三个功能
>         - 导入功能：支持多语言的精简提示信息（short_message） 、给用户的提示信息（user_hint） 、操作信息（operation）三个字段的导入（多语言数据表），导入方式支持单行导入数据格式为subsystem,code,short_message,user_hint,operation或批量导入（带表头subsystem,code,short_message,user_hint,operation的csv文件），必须满足： 精简提示信息与操作信息不都为空，给用户的提示信息与操作信息都不为空；
>         - 搜索功能：输入 子系统号，故障码 可以显示对应语言的精简提示信息（short_message） 、给用户的提示信息（user_hint） 、操作信息（operation）三个字段的内容；显示列表表头：子系统号 | 故障码 | 精简的提示信息 | 提示信息 | 操作信息
>         - 导出xml：支持导出针对不同语言的xml，选择不同的语言可以导出精简提示信息（short_message） 、给用户的提示信息（user_hint） 、操作信息（operation）这三个字段使用不同语言的xml，支持以多选的方式，同时导出多国语言的xml，文件名：FaultAnalysis_XXXXXX.xml，导出的xml格式后续补充；
> - 用户对于故障码的增删改查、xml导入和导出记录在系统日志中
> - 支持故障码导出成csv格式 包含故障码数据表的所有字段，前端可选择对应的语言后导出对应语言的csv或tsv，其中tsc包含释义部分
>
> ### 1.2 配置页面：日志分析等级、故障案例状态、模块
>
> - 日志分析等级，目前设置了这些分类，后续会拓展（Devices,I/O Signals,Image,Safety Checks,Energy,UI Interactive Buttons,CPU,Power Supply,Maintenance Information,Assist Mode,State Machine,Network,Account Management,Self-Test,Driver,Initialization,Ethercat ,Communication Errors,Patient Cart,Hardware,pos record,Boundary,Codecs,Tips,null）任意一个故障码可以拥有多个分类，此分类会用于后续日志批量查看页面的筛选，配置页面可以增删改查
> - 故障案例状态：Resolved（已解决）、Unresolved（未解决）、Under observation（观察中）、requirement（需求），配置页面可以增删改查、设置每个状态的映射字段，1对多
> - 模块：Patient Platform(患者平台)、Surgeon Console(医生控制台)、Vision Platform(图像平台)、instrument arm（工具臂）、adjustment arm（调整臂）、master arm（主控制臂）、instrument（器械）、motion control software（运动控制软件）、visual software（视觉软件）、Telecommunication Platform（远程通信平台），配置页面可以增删改查、设置每个状态的映射字段，1对多
> - 知识库文件类型：问题排查、定义说明、
> - 这些配置的表单，知识库文件类型、日志分析列表表头：ID|XX标识|名称|排序顺序|是否启用|操作，模式和故障案例状态列表表头：ID|XX标识|名称|映射|排序顺序|是否启用|操作
>     - 操作列：编辑、删除；
>     - 故障案例状态、模块：编辑中需要包含修改功能和添加映射的功能
>
> 日志分析等级页面改为 配置管理页面，可以对 日志分析等级、故障案例状态、模块 进行配置
>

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

<details>
<summary>v0.0.0.md（原文件第 446–490 行）</summary>

来源：[v0.0.0.md](../v0.0.0.md)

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

<details>
<summary>v0.2.1.md（原文件第 270–303 行）</summary>

来源：[v0.2.1.md](../v0.2.1.md)

> # 增加故障码表
>
> 目前已经有 device_model_dict 设备字典表、devices设备管理表、error_codes故障码表
> 设备字典表中已经有4371、4336等一些设备类型，但这些设备都是一个系列，例如称作SR系列
> 当前的的故障码表也只是适配于SR系列；
> 接下来会需要增加一份故障列表适配SA系列，SA系列下可能有 bk2、bk1这些设备类型；
> 如何设计，故障码表的增加，还需要考虑未来可能有更多系列和对应的故障码表
>
> 数据库改动
> 	新增**设备系列**表 `device_series_dict`
> 	扩展 `device_model_dict`，在现有 `device_model` 基础上新增`series_id`，外键到`device_series_dict.id`约束改为：`UNIQUE(series_id, device_model)`
> 	扩展 `devices`，在现有 `device_model` 基础上新增`series_id`
> 	故障码表新增`series_id，UNIQUE(series_id, subsystem, error_code)`
>
> 影响 故障码管理、故障码多语言管理、日志管理（日志上传、日志解密、解析）、设备管理、数据解析、手术数据
>
> - 设备管理页面修改适配
> 	在设备型号 `tab` 的新增/编辑弹窗里，把设备系列 series_id 做成必填下拉，数据源来自 `device_series_dict`，显示按当前语言取中文或英文名。
> 	设备型号`tab` 中新增一列 **设备系列**，加在设备型号和状态之间；
> 	设备型号`tab`新增一个筛选框，通过下拉菜单选择不同系列进行检索；
> 	设备型号删除时需要 按 (`series_id, device_model`)  判断是否有在使用中的设备；
>
> 	在设备列表 `tab` 的新增/编辑 弹窗里，增加设备系列下拉筛选型号，设备型号下拉只展示该系列下的型号，设备系列和设备型号都改为必填项；
> 	设备列表 `tab` 中不再显示**设备密钥**列，改为显示**设备系列**列，并新增一个筛选框，通过下拉菜单选择不同系列进行检索，放在国家下拉菜单前
> 	设备管理需要改成按 (`series_id, device_model`) 查重，新建或编辑时重复报错文案改为“该系列下设备型号已存在”
>
> 	数据库最终会走` UNIQUE(series_id, device_model)`
>
> - 故障码相关适配，故障码新增`series_id，UNIQUE(series_id, subsystem, error_code)`
> - 前端页面轻量化的皮肤适配
>
> 通过顶部标题栏中增加系列切换的按钮来切换不同的系列，由此将系列传到后端，作为故障码唯一键的`series`；
> 顶部标题栏的面包屑会根据不同的系列对应显示，例如**数据管理/系列/故障码管理**，受影响的业务版本，故障码、故障码多语言、日志管理、数据解析、手术数据；对于日志管理、数据解析、手术数据 由于都是依靠设备分组，所以相当于切换不同系列会仅显示该系列下的设备，日志、运行数据上传需要填写系列，下拉菜单选择必填项
>

</details>


### 补充来源核对

补充检索层原文：每故障码每语言一份索引、字段权重、精确查询与全文查询分流、ES 失败回退。此为历史行为/技术草案，需与系列维度一起核对。

<details>
<summary>v0.1.1.md（原文件第 125–184 行）</summary>

来源：[v0.1.1.md](../v0.1.1.md)

> # 3.增加检索层
>
> Elasticsearch作为检索层，主要发挥以下作用：
>
> 1. **全文搜索**：支持中文分词、模糊匹配、相关性排序
> 2. **多字段联合搜索**：同时搜索多个字段，按权重计算相关性
> 3. **智能排序**：基于TF-IDF和BM25算法自动计算相关性分数
> 4. **高性能检索**：倒排索引，毫秒级响应
>
> 具体实现：
>
> 1. 故障码表按文档方式存入ES
>     - 每个故障码的每种语言是一个独立文档
>     - 文档ID格式：{errorCodeId}:{lang}（例如：123:zh, 123:en）、每一种语音也是一个独立文档现有zh和en
> 2. 每个字段有不同的类型
>     - keyword类型：精确匹配（code、subsystem等）
>     - text类型：全文搜索（short_message、user_hint等）
>     - boolean类型：布尔过滤（is_axis_error等）
> 3. 按文档搜索方式进行检索
>     - 多字段联合搜索（类似Google搜索）
>     - 自动相关性排序（BM25算法）
>     - 支持中文分词（IK插件）
>     - 字段权重机制
>
> | 字段 |  |
> | --- | --- |
> | 标识字段（4个，keyword类型 |  |
> | errorCodeId: 123 | *// 故障码ID* |
> | lang: "zh” |  |
> | subsystem: "1” |  |
> | code: "0X010A" |  |
> | 分类字段（4个，keyword/boolean类型） |  |
> | level: "error" | *// 错误级别* |
> | category: "hardware" | *// 分类* |
> | is_axis_error: true | *// 是否轴错误* |
> | is_arm_error: false | *// 是否臂错误* |
> | 文本字段（7个，text类型，支持分词） |  |
> | short_message: "电机故障" |  |
> | user_hint: "请检查电机连接" |  |
> | operation: "重启系统" |  |
> | detail: "电机异常故障..." |  |
> | method: "检查方法：..." |  |
> | tech_solution: "技术解决方案：...” |  |
> | explanation: "说明信息：..." |  |
> | 参数字段（4个，keyword类型） |  |
> | param1: "参数1值” |  |
> | param2: "参数2值” |  |
> | param3: "参数3值” |  |
> | param4: "参数4值” |  |
>
> 故障码涉及的检索部分
>
> | 功能 | 检索方式 | 算法 | 排序 |  |
> | --- | --- | --- | --- | --- |
> | 列表搜索（搜索栏） | ES 优先，失败时 MySQL | ES: multi_match 加权搜索MySQL: LIKE 模糊匹配 | ES: 按相关性 _scoreMySQL: subsystem ASC, code ASC |  |
> | 故障码查询对话框 | MySQL 精确查询 | WHERE code = ? AND subsystem = ? |  | 不使用es |
> | 完整故障码 | 识别到完整码（如 165100A） | MySQL 精确查询 | WHERE subsystem = ? AND code = ? | 不使用es |
> | 故障类型码 | 只有类型码（如 010A） | ES prefix（优先）MySQL IN（fallback） | ES: prefix 查询MySQL: WHERE code IN (codes) |  |
> | 关键词 | LLM 提取到关键词 | ES multi_match（优先）MySQL LIKE（fallback |  |  |
>

</details>

<details>
<summary>v0.0.0.md（原文件第 136–195 行）</summary>

来源：[v0.0.0.md](../v0.0.0.md)

> # 3.增加检索层
>
> Elasticsearch作为检索层，主要发挥以下作用：
>
> 1. **全文搜索**：支持中文分词、模糊匹配、相关性排序
> 2. **多字段联合搜索**：同时搜索多个字段，按权重计算相关性
> 3. **智能排序**：基于TF-IDF和BM25算法自动计算相关性分数
> 4. **高性能检索**：倒排索引，毫秒级响应
>
> 具体实现：
>
> 1. 故障码表按文档方式存入ES
>     - 每个故障码的每种语言是一个独立文档
>     - 文档ID格式：{errorCodeId}:{lang}（例如：123:zh, 123:en）、每一种语音也是一个独立文档现有zh和en
> 2. 每个字段有不同的类型
>     - keyword类型：精确匹配（code、subsystem等）
>     - text类型：全文搜索（short_message、user_hint等）
>     - boolean类型：布尔过滤（is_axis_error等）
> 3. 按文档搜索方式进行检索
>     - 多字段联合搜索（类似Google搜索）
>     - 自动相关性排序（BM25算法）
>     - 支持中文分词（IK插件）
>     - 字段权重机制
>
> | 字段 |  |
> | --- | --- |
> | 标识字段（4个，keyword类型 |  |
> | errorCodeId: 123 | *// 故障码ID* |
> | lang: "zh” |  |
> | subsystem: "1” |  |
> | code: "0X010A" |  |
> | 分类字段（4个，keyword/boolean类型） |  |
> | level: "error" | *// 错误级别* |
> | category: "hardware" | *// 分类* |
> | is_axis_error: true | *// 是否轴错误* |
> | is_arm_error: false | *// 是否臂错误* |
> | 文本字段（7个，text类型，支持分词） |  |
> | short_message: "电机故障" |  |
> | user_hint: "请检查电机连接" |  |
> | operation: "重启系统" |  |
> | detail: "电机异常故障..." |  |
> | method: "检查方法：..." |  |
> | tech_solution: "技术解决方案：...” |  |
> | explanation: "说明信息：..." |  |
> | 参数字段（4个，keyword类型） |  |
> | param1: "参数1值” |  |
> | param2: "参数2值” |  |
> | param3: "参数3值” |  |
> | param4: "参数4值” |  |
>
> 故障码涉及的检索部分
>
> | 功能 | 检索方式 | 算法 | 排序 |  |
> | --- | --- | --- | --- | --- |
> | 列表搜索（搜索栏） | ES 优先，失败时 MySQL | ES: multi_match 加权搜索MySQL: LIKE 模糊匹配 | ES: 按相关性 _scoreMySQL: subsystem ASC, code ASC |  |
> | 故障码查询对话框 | MySQL 精确查询 | WHERE code = ? AND subsystem = ? |  | 不使用es |
> | 完整故障码 | 识别到完整码（如 165100A） | MySQL 精确查询 | WHERE subsystem = ? AND code = ? | 不使用es |
> | 故障类型码 | 只有类型码（如 010A） | ES prefix（优先）MySQL IN（fallback） | ES: prefix 查询MySQL: WHERE code IN (codes) |  |
> | 关键词 | LLM 提取到关键词 | ES multi_match（优先）MySQL LIKE（fallback |  |  |
>

</details>

# 2. 技术方案

## 本轮现有实现核对（2026-12-02）

核对方式：静态阅读源码与接口；未连接生产数据库，未执行业务验收。下列为当前实现，不代替后续目标技术方案。

### 现有行为

- errorCodes 路由包含按码查询、XML/多语言 XML/CSV 导出、ES 同步、技术方案图片、CRUD 及翻译。
- i18nErrorCodes 提供语言/子系统目录、upsert、批量导入、CSV 上传和删除。
- 按码和技术方案读取路由只要求登录，维护接口按 error_code 权限区分。

### 差异与待工程化事项

- 读取与维护授权范围需要明确；接口有 overwrite 翻译参数，不能自动视为已批准覆盖人工译文。

### 实现证据入口

- [backend/src/routes/errorCodes.js](../../backend/src/routes/errorCodes.js)
- [backend/src/routes/i18nErrorCodes.js](../../backend/src/routes/i18nErrorCodes.js)
- [frontend/src/views/ErrorCodes.vue](../../frontend/src/views/ErrorCodes.vue)
- [frontend/src/views/I18nErrorCodes.vue](../../frontend/src/views/I18nErrorCodes.vue)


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

- ERR-V01：跨系列同码隔离。状态：待需求确认/待验证。
- ERR-V02：本地/远程同步冲突。状态：待需求确认/待验证。
- ERR-V03：导入逐行失败、保护人工翻译。状态：待需求确认/待验证。
- ERR-V04：图片数量与暂存清理。状态：待需求确认/待验证。

