---
title: Agent 助手
status: draft
created: 2026-11-04
updated: 2026-12-02
related: [../Agent/初版设计.md, ../Agent/运行时Runtime.md, ../Agent/网关层adapters.md, ../Agent/工具设计.md, ../Agent/交互.md, smart-search.md]
---

# 1. 需求

## 目标与范围

提供能理解工程支持问题、调用受控业务工具并返回可追溯结果的 Agent；应用内与钉钉等渠道使用一致的会话和权限边界。

- 支持多轮会话、流式输出、会话历史和模型切换；前端与后端需保留 `conversation_id` 语义。
- Agent 可调用故障码查询、设备查询、日志上传与查询等业务工具；每次工具调用的结果应能形成前端可展示的来源。
- 输入可包含附件，渠道适配器需将各平台消息转换为统一输入/输出；Agent 不应绕过既有业务授权。

## 非目标与后续阶段

- Agent 的数据模型、状态机、运行时编排、提示词和适配器协议已有分项设计，但本功能文档不在需求章节复述为技术实现。
- 未经工具和来源证据支持的诊断结论不作为系统事实输出。

## 前端 UI 与交互

- 应用内提供输入框、对话窗口、多轮历史和流式展示；回答的来源区沿用智能搜索的可展开证据体验。
- 平台侧渠道遵循统一消息与会话语义；附件、失败和超时需给出用户可理解反馈。

## 需求来源

- [Agent 初版设计](../Agent/初版设计.md)、[运行时](../Agent/运行时Runtime.md)、[网关适配器](../Agent/网关层adapters.md)、[工具设计](../Agent/工具设计.md)、[交互](../Agent/交互.md)。


## 本轮补充需求与待确认行为（2026-12-02）

以下从历史文档与当前代码补充。历史要求、代码现状和疑问分别注明；本节供用户核对，不自动替换上文需求。

- AGENT-B01：200 字输入、文件/文件夹/拖拽、附件缩略图与上传状态、支持类型/数量/大小提示完整保留。
- AGENT-B02：会话失效后旧实例保留结束原因且禁用输入，本轮回复归新实例，新实例进入历史并轻提示切换。
- AGENT-B03：工具还包括日志查询；缺必要输入时追问，上传复用业务服务并回报异步结果。
- AGENT-B04：网关涉及渠道消息聚合和钉钉附件；交付层涉及会话治理、建任务、结果投递与幂等，原文技术草案和提问均保留待确认。

### 历史需求原文（按来源保留）

原文可能含旧方案、未决问题、技术草案或相互冲突的版本；保留用于核对，不表示已确认或已实现。仅增加引用缩进并移除行尾空格。

<details>
<summary>Agent/交互.md（原文件第 1–47 行）</summary>

来源：[Agent/交互.md](../Agent/交互.md)

>
> ## 应用内
>
> ### 输入框
> 输入框限制最大200的输入字数
> 添加附件后，每一个附加以卡片形式添加到输入框中（图片显示缩略图、其他文件类型需要显示文件名），整个输入框拓展为两部分：附件区域和文字输入区域；
> - 附件卡片有几种状态，未上传、上传完成、上传中、上传失败、删除
> 	未上传：卡片透明度为50%
> 	上传完成：卡片无透明度，鼠标悬浮后的右上角显示删除按钮
> 	上传中：上传过程中以附件从透明度为50%到无透明度表征上传进度
> 	上传异常：卡片透明度为50%，并在卡片中心显示感叹号
>
> 在文件上传过程中，卡片上以从左到右刷新的方式显示上传进度，未上传时卡片透明度为50%，上传完成后卡片无透明度
> 上传进度显示在卡片上（卡片透明loading中）、上传异常显示感叹号、上传完成后可以通过鼠标悬浮后的删除按钮删除
>
> 附件添加按钮
> “＋” 号icon，默认透明背景，有hover效果，tooltip：上传文件或文件夹；点击后显示下拉菜单（文件、文件夹）
> ”回形针“ icon的形式，默认透明背景，有hover效果，tooltips：支持的文件类型（图片、txt、.medbot）、总数量和每个文件的大小；点击后可以支持选择需要上传的文件；
> 支持文件或文件夹；
> 支持使用拖拽的方式将文件拖进浏览器窗口，文件夹或文件拖进浏览器窗口后，整个页面显示 文件拖拽此处上传的提示，并提示支持的文件类型；
> 需要注意文件夹是提取其中的文件形式文件列表显示在对话框中；
> ### 对话聊天窗口
> - 实例失效会话切换交互：
> 	命中失效规则后，新实例应在左侧历史中表现为一条新的会话记录。
> 	当前发送后的回复应直接归到新实例，不再继续挂在旧实例的消息列表视觉上下文里。
> 	旧实例保留一条结束态提示，底部显示会话失效原因的标签（目前已经实现）
> 	旧实例 输入框禁用不能继续发送消息
> 	切换到新实例中页面顶部做一次轻提示
>
> 对话窗口内使用`markdown`方式渲染
> 等待LLM想要过程中，显示 正在思考，不需要被文本框包裹；
> 用户的提问是不是限制了单行的长度？？
> 应用内显示 “思考中”不需要文本框；
>
> 用户消息背景使用主题色，触发系统消息的消息框 独立卡片 区别于普通的消息 对话框正方形 左上角和右下角 需要有加粗线框
>
> 侧边栏 显示历史会话实例 选中后需要显示hover 效果 字体和选中的实例显示主题色
>
> 该条目的右侧显示一个展开省略号点击后显示删除按钮
>
> 输入框 使用一样的风格 左上角和右上角
>
> 如果做流式输出改动大吗
>
>
> ## 平台侧
>

</details>

<details>
<summary>Agent/工具设计.md（原文件第 1–445 行）</summary>

来源：[Agent/工具设计.md](../Agent/工具设计.md)

> # 工具层（Agent Tools）
>
> 工具层主要由工具注册表、工具网关、工具具体指向的`handler`组成；
> 工具调用后写入消息表的只有 `text、status、error`三个字段，因此`handler`返回的`data`和`text`是表征工具结果的内容
>
> - 工具网关调用Handler返回的结构化形式
> ```Json
> {
>   "text": "...",
>   "data": { ... } | null,
>   "evidence": [ ... ],
>   "debugMeta": { ... }
> }
> ```
> `text`
> 	给模型读的摘要文本
> 	用于告诉 LLM“这个工具查到了什么”
> 	如果后续要直接组织回复，这个字段最直观
> 	通过检索出来的字段拼接而成的语句
> `data`
> 	给模型和系统读的结构化结果
> 	机器可消费，便于下一轮推理继续使用
> 	各工具的 data 结构可以不同
> `evidence`
> 	证据列表
> 	说明这些结果来自哪些表、哪些记录、哪些检索命中
> 	主要给系统做审计、追溯、可信性约束
> `debugMeta`
> 	调试信息
> 	比如归一化参数、命中来源、内部识别结果、记录摘要
> 	主要给系统和开发排查问题，不应作为主要业务结果依赖
> 	标准化后的结构化数据是
>
> - 经过标准化后的结果
> 	标准化后的结果不包含`evidence、debugMeta`
> ```JSON
> {
>   "status": "success | empty | failed",
>   "text": "...",
>   "data": {} | null,
>   "error": null | {
>     "code": "string",
>     "message": "string"
>   }
> }
> ```
> `status`
> 	工具执行状态
> 	`success`：查到了有效结构化结果，`text`和`data`都是工具返回的结果，`text`是`summary`，`data`是完整的返回结果
> 	`empty`：执行成功，但没查到可用结果，`text` 返回"未获得任何结果"
> 	`failed`：执行失败，参数错、权限错、实现报错都算这类，`text`不需要返回任何内容，`error.message`已经包含了
> `text`
> 	给模型读的摘要文本
> 	用于告诉 LLM“这个工具查到了什么”
> 	如果后续要直接组织回复，这个字段最直观
> 	通过检索出来的字段拼接而成的语句
> `data`
> 	标准化后保留下来的业务结果
> 	只有 success 时应有值
> 	`empty / failed `通常为 `null`
> `error`
> 	失败信息
> 	只有 `failed` 时有值
> 	给系统判断失败原因，也给` LLM`决定是追问、改参还是放弃
> - 目前写入消息表的是
>
> 工具执行后返回的是完整的结构化数据，然后会通过标准化得到的结果，标准化后不需要`evidence`和`debugMeta`字段；
> 那么最终写入`tool message`的就是`status、text、data、error`这些字段，
>
> - 异步任务
> 	对于agent工具层中的需要长时间的工作的工具，建立统一的异步执行机制，创建 Redis 批次任务并立即回写 submitted，这部分用于前端显示，提示用户目前在什么状态，不会写入消息表，真实任务处理继续走原 Bull 对应任务的队列，worker 每完成一个文件，就更新 Redis 聚合状态，全部文件结束后，再回写 completed 到 agent 消息表
> 	在工具网关层引入“结果交付类型”这一层判断，而不是继续把所有工具结果都当成同一种 ToolResult 处理，所以需要建立两种不同的工具结果返回类型
> 	- immediate：这次工具调用立刻产生正式 ToolResult
> 		默认模式，handler 正常返回结构化结果，然后经过tool gateway 正常标准化，turn loop 正常把 tool message 放进上下文
> 	- deferred：这次工具调用只启动后台任务，正式结果稍后再回写，仅用于长任务工具 handler 返回结构化数据，tool gateway / turn loop，发 websocket 运行态事件，不持久化 assistant/tool，不把 submitted 当最终 assistant 回复，异步任务聚合服务在后台汇总子结果，然后生成正式 ToolResult，再调用消息持久化服务写入 assistant + tool，deferred 不是对外的最终业务结果格式，它是工具网关内部的“交付控制结果”，真正进入消息表的仍然只有标准 ToolResul
> ```JSON
> 	{
>       "mode": "deferred",
>       "taskId": "...",
>       "event": { ... }
>     }
> ```
>
> - 在创建工具注册表时需要定义这个任务的类型， 是可以及时完成获得handler返回值的还是需要异步执行的任务，对于异步执行的任务，即可回复的只是一个任务状态，使用websocket来推送任务完成状态，那么此时已经loop已经结束了，这时也不会再次发起会话构建；
> - 最终任务执行完成后才会写回tool result，当最终结果写入后此时会重新发起一次Orchestrator LLM
> - 对于loop break需要增加一种异步工具返回 deferred的场景；
> - 后端异步工具创建任务时，立即推一个临时事件，前端 SmartSearchPage 监听这个事件，显示“正在执行日志上传...”，任务最终完成时，再正式写 assistant + tool 到消息表，前端收到最终对话消息后，移除这条临时状态，只作为前端状态事件使用来替代“思考中”的固定提示
> - 对于Web端，后端推送的deferred是服务于前端的，用来显示“正在执行的任务的状态”，对于钉钉这一类的平台侧会以消息的形式发回，不管是应用内agent还是平台侧，deferred都不会进入消息持久化，只有最终工具调用结果会写回tool result，并且再次重新发起一次Orchestrator LLM，那么这个重新发起在平台侧和应用内分别是什么方案
>
> 	completed / failed
> 	才正式写入消息表
> 	作为这一轮 agent 的真正结果
> 	由聚合后的最终状态决定成功还是失败
> 	这时再生成正式的 assistant + tool result
>
> ## **故障码查询**：
> 工具描述
> 查询故障码对应的含义、参数说明、检测逻辑与处理建议。故障码规则：完整故障码通常由子系统ID + 臂号 + 关节号 + 故障类型码组成，例如 141010A，完整故障码中首位代表子系统ID（1/2/3/4/5/6/8/9/A），分别表示运动控制软件、人机交互软件、医生控制台软件、患者台车软件、驱动器软件、图像软件、远程端运动控制软件、远程端医生控制台软件、远程端驱动器软件，完整故障码中第二位代表臂号（0/1/2/3/4/5/6/7/8/9/A/B/C），分别表示整机系统、左主控制臂、右主控制臂、1号工具臂、2号工具臂、3号工具臂、4号工具臂、1号调整臂、2号调整臂、3号调整臂、4号调整臂、主端IO、从端IO，子系统ID为3时通常不需要识别臂号；完整故障码的第三位代表关节号（0/1/2/3/4...）臂号为0时，关节号为0代表整机系统、臂号为1-4时关节号为0代表整个工具臂，臂号为7-A时关节号为0代表子悬吊，其余情况1/2/3...分别代表关节1、关节2、关节3依次类推；完整故障码的剩余4位代表一种故障类型，可以由(0-9，A-F)数字和字母的组合表示；同一故障类型码在不同子系统下可能含义不同，只有 子系统ID + 故障类型码 组合后才能唯一确定故障类型；对于仅提供类型码的情况可以帮用户补充0X这个格式前缀来再使用工具查询，同时故障类型码最后一位表示等级：A 为最高等级报警；B 为次高等级报警；C 为可忽略错误；D为提示信息；E仅做日志记录；若用户只提供类型码、非完整的故障码、描述性关键词或信息不足，不要臆断具体子系统、臂号或关节号，应返回候选结果并追问完整故障码、子系统、设备部位、臂号或关节号，若仅有一个候选结果那么不需要再补充更多信息。
>
> 工具执行层做归一化处理，需要识别 故障类型码、完整故障码；不满足这两种的形式应该追问，不把故障码的详细规则写在工具层，经量在故障本身这一侧做识别与处理，因为故障码本身的固定格式的
>
> ## 设备查询
> - 工具目标
> 	目标是把用户输入的设备线索解析成一张“设备名片”，供后续故障码、日志、手术数据等工具复用。
> - 支持输入：设备编号、设备型号、系列、密钥
> 	设备编号 - 允许LLM填入多种形式的设备编号，后端利用规则做归一化处理，可能输入的形式`4339-XXX` 或 完整序列号 `SR4339-2509009`，
> 		对于`4339-XXX`形式设备编号就是`4339-XXX`，
> 		对于完整序列号`SR4339-2509009`，`SR`是系列，`4339-009`是设备编号，
> 	通过设备编号能够检索到设备的系列、设备的型号、密钥、地区、医院，
> 		推荐优先返回 country_code / region_code / region_name
> 		如果绑定了医院，再附带 hospital_id / hospital_code / hospital_name
> 		如果设备编号返回了多个密钥，优先返回有效时间更新的密钥
> 	设备型号 - 通过设备型号检索设备的系列
> 	系列 - 通过系列码检索，系列码更多是限定检索范围；
> 	密钥 - 通过密钥能够检索到对应的设备系列、设备型号、地区、医院
> - 输出结构化
> 	内容包含：设备编号、设备系列、设备型号、国家、地区、医院，信息可以为空
> 	设备查询的结构化输出内容，相当于工具网关的data.resolved字段
> ```JSON
> {
>   "deviceId": "4339-009",
>   "deviceModel": {
>     "id": 9,
>     "code": "4339",
>     "name": "4339"
>   },
>   "series": {
>     "id": 1,
>     "code": "SR",
>     "nameZh": "Tumai",
>     "nameEn": "Tumai"
>   },
> "country": {
>     "code": "CN",
>     "nameZh": "中国",
>     "nameEn": "China"
>   },
>   "region": {
>     "code": "CN-SH",
>     "nameZh": "上海",
>     "nameEn": "Shanghai"
>   },
>   "hospital": {
>     "id": 88,
>     "code": "H001",
>     "name": "XX医院"
>   },
>  "decryptKey": {
> 	  "value": "00-01-05-a9-40-dc",
> 	  "source": "device_key",
> 	  "validFrom": "2026-01-01T00:00:00.000Z",
> 	  "validTo": null
>   }
> }
> ```
>
> 返回的`text`使用固定内容拼接，`handler`返回的`text`如下形式，然后根据agent对话的语言做i18n，统一规则，其中`deviceId、deviceModel、series、country、region、hospital`相当于是i18n的键值，语言根据输入的`language`决定：
> `deviceId -> resolved.deviceId`
> `deviceModel -> resolved.deviceModel.name`
> `series -> 中文取 resolved.series.nameZh，英文取 resolved.series.nameEn`
> `country -> 中文取 resolved.country.nameZh，英文取 resolved.country.nameEn`
> `region ->  中文取 resolved.region.nameZh，英文取 resolved.region.nameEn`
> `hospital ->resolved.hospital.name，`
>
> ```
> deviceId = "deviceId"，deviceModel = "name" ，,decryptKey = "value"，series = "nameZh"/"nameEN"，country = "country"，region="region"，hospital = "hospital"
> ```
>
>
> ## 日志上传
> 本质上还是分为两个部分
> - 识别部分，这部分只做文件的识别解析目的是确认用户上传的哪些是日志、哪些是密钥、哪些是无关的文件，解析文件是在文件已经上传持久化的基础上，对于识别这一步来说，新增一个主服务内异步任务 `worker`，职责只负责 `attachment_scan`不负责真正的` log_upload`，输入是当前消息附件集合，输出是结构化 `attachmentStatus`，整个数据流是用户上传附件，附件做持久化，识别worker下载附件并扫描，最后输出结构化的`attachmentStatus`，并以 `assistant(tool_call) + tool `成对消息写入消息表，然后再进入 agent loop，由 LLM 决定是否调用公开的 log_upload，默认每次用户上传的日志是同一个设备；
> - 再次上传附件后调用了文件识别工具时，会以merge方式更新AttachmentScanResult，更新逻辑：空字段根据扫描结果补全，若字段已有内容则根据扫描结果更新对应字段，相当于先从前一次调用该工具的记录中恢复后再更新
> - 在日志上传工具调用成功后，重置清空AttachmentScanResult
> - 附件扫描的具体逻辑
> 	通过后端扫描用户上传的附件、解压压缩包、识别` .medbot / SystemInfo.txt`、提取密钥和设备线索，产出 `attachmentStatus`。
> 	*解析文件参考`log-monitor`的方式*
> 	压缩包格式，则需要先解压，支持7z、zip两种常用的压缩格式，解压后扫描上传的文件，附件按照现有方式由配置决定存入local 或 oss，若为压缩包则下载压缩包到本地历史目录，解压后扫描，非压缩包，则直接扫描上传的文件；
> 	压缩包和文件夹的扫描层级都为3层
> 	支持对于日志文件有校验能力，根据文件名格式识别日志文件`YYYYMMDDHH_log.medbot`或密钥文件`systemInfo.txt`（用户上传的密钥优先）
> 	支持根据文件夹或压缩包名称抽取设备编号，通过设备编号检索匹配的密钥；
> 		文件夹名/压缩包名里的设备编号线索
> 		systemInfo.txt 反查出的设备编号
> 		若仍不唯一，则缺失，`nextAction:ask_for_device_id`
> 	支持根据`systemInfo.txt`检索设备编号
> 		否则用 systemInfo.txt 提取的密钥
> 		否则用设备编号 + 日志时间查库钥
> 		如果用户上传的密钥和检索到的密钥不匹配时，优先使用用户上传的密钥；
> 	识别的结果形成结构化数据，以 assistant(tool_call) + tool 成对消息写入消息表 ，结构化数据`AttachmentScanResult`
> 		其中` summary` ：共识别到`{resolvedDeviceId}`的{x}个日志文件、密钥`{resolvedDecryptKeyStatus}`，下一步动作  `{nextAction}`
> 	assistant 记录的为 summary
> 	tool 记录是` tool result`，不是完整的`AttachmentScanResult`
> ```JSON
> {
>   "status": "success | empty | failed",
>   "text": AttachmentScanResult.summary,
>   "data": {nextAction + uploadPreparation} | null,
>   "error": null | {
>     "code": "string",
>     "message": "string"
>   }
> }
> ```
> 例如："共识别到4339-12的12个日志文件，密钥缺失，下一步动作是追问密钥"
> 完整的`AttachmentScanResult`
> ```JSON
> type AttachmentScanResult = {
>   summary: string
>   nextAction: 'continue' | 'ask_for_device_id' | 'ask_for_key' | 'ask_for_device_model' | 'ask_for_series'
>   scanSummary: {
>     logsFound: number
>     logsReady: number
>     logsMissingKey: number
>     logsMissingDeviceId: number
>   }
>
>   uploadPreparation: {
>     canUpload: boolean
>     resolvedDeviceId: string | null
>     resolvedDecryptKeyStatus: 'valid' | 'invalid' | 'missing' | null
>     resolvedDecryptKey?: string | null
>     resolvedDeviceModelId?: number | null
>     resolvedSeriesId?: number | null
>     missingFields: Array<'deviceId' | 'decryptKey' | 'deviceModelId' | 'seriesId'>
>
>     files: Array<{
>       sourceFilePath: string
>       originalName: string
>       attachmentAssetId?: string | null
>     }>
>   }
> }
> ```
>
> 写入 tool message的部分` nextAction + uploadPreparation `
> ```JSON
> {
>   "status": "success",
>   "text": "共识别到4339-12的12个日志文件，密钥缺失，下一步动作是追问密钥",
>   "data": {
>     "nextAction": "ask_for_key",
>     "uploadPreparation": {
>       "canUpload": false,
>       "resolvedDeviceId": "4339-12",
>       "resolvedDecryptKey": null,
>       "resolvedDecryptKeyStatus":  'missing' ,
>       "resolvedDeviceModelId": 12,
>       "resolvedSeriesId": 3,
>      "missingFields": ["decryptKey"],
>       "files": [
>         {
>           "sourceFilePath": "...",
>           "originalName": "...",
>           "attachmentAssetId": "..."
>         }
>       ]
>     }
>   },
>   "error": null
> }
> ```
>
> `logsFound` 识别到的 .medbot 日志文件总数
> `logsReady` 已具备上传条件的日志数
> `logsMissingKey` 因缺少密钥暂时不能上传的日志数
> `logsMissingDeviceId` 因缺少设备编号暂时不能上传的日志数
> `resolvedDeviceId` 当前解析出的设备编号，没有则为 null 或空
> `resolvedSeriesId`设备系列，根据设备编号自动匹配设备系列
> `resolvedDeviceModelId` 设备型号，根据设备编号自动匹配设备型号
> `resolvedDecryptKeyStatus` 当前解析密钥的结果，valid|invalid|missing，可以使用|非法|缺失
> `sourceFilePath` 指向下载/解压后的本地路径，对于存储在oss时，通过objectkey下载到本地，扫描的时下载到本地后的路径
> `originalName` 文件的原始名称
> `attachmentAssetId` 为 `messageInput.assetId`
> `nextAction` 表示进入 agent loop 后建议的下一步动作
> `scanSummary` 按日志文件数统计，不按附件数统计`
> 空值统一用 null
> 默认为整批共享同一个 `deviceId/key`
>
> - 对于`AttachmentScanResult`，目前是每一轮会话都会从`attachment_scan`的`tool message`中恢复到`request.context.attachmentStatus`，会话层：负责恢复当前有效的`AttachmentScanResult`
> 	附件扫描`attachment_scan`：负责生成/更新 `AttachmentScanResult`
> 	后续启动日志上传接口时start_log_upload：只消费这份状态，不再自行恢复历史
> 	实际日志上传成功回写：负责清空这份状态
>
> - ~~发起日志上传流程工具~~
> ~~日志上传工具修改为识别到用户有日志上传的意图时，调用该工具，这个工具不直接做日志上传而是返回一个动作，这个动作代表用户需要上传日志展示一个对应的日志上传接口，前端在web端和平台端使用不一样的方式，在Web端是在展开侧边栏，平台侧是展示一个免密登入的链接；~~
> ~~那么这个日志上传的工具就不再是需要完整的输入参数，主要是为了识别用户上传日志的意图，展示对应的规范入口，定义为*发起日志上传流程*工具~~
> - 日志实际上传的工具
> 	输入参数，`attachmentAssetIds`（附件id，需要支持批量的文件上传）能不能改为日志名称 `originalName`，输入参数改为`originalName`，但后端通过`originalName`对应的`file`去匹配`source path`，如果遇到重名就把重名的文件对应的sourcepath都加入日志上传的执行接口中，该参数为必须要有参数，其余的`deviceId`（设备编号）和 `decryptKey`（密钥）至少需要包含一个
> 	返回值，返回最终日志上传的结果文件错误| 处理失败 | 完成 | 解密失败 | 解析失败）与日志上传本身的返回状态保持一致；怎么返回，做法是否合理，返回后怎么
> 	工具创建异步任务，立即返回 `accepted/taskId`，
> ```JSON
> 	{
>   "status": "success",
>   "text": "已创建日志上传任务，正在处理 2 个日志文件。",
>   "data": {
>     "phase": "submitted",
>     "uploaded": true,
>     "queued": true,
>     "uploadedCount": 2,
>     "deviceId": "4373-39",
>     "jobRefs": [
>       {
>         "originalName": "2026081811_log.medbot",
>       },
>       {
>         "originalName": "2026081810_log.medbot",
>       }
>     ]
>   },
>   "error": null
> }
> ```
>
>
> 	是否需要单独有一条消息显示在前端呢，这样就打断了后续的实际状态返回的消息了；
> 	后台任务执行实际上传和解析
> 	任务完成后，把最终结果写回当前 `agent` 会话的 `assistant + tool` 成对消息
>
>
>
>
>
>
>
> ```JSON
> {
>   "status": "success",
>   "text": "已准备日志上传入口，请继续在上传面板中补充信息并提交。",
>   "data": {
>     "action": "open_log_upload_entry",
>     "entryType": "log_upload",
>     "prefill": {
>       "deviceId": "4373-39",
>       "decryptKey": null,
>       "deviceModelId": 12,
>       "seriesId": 3,
>       "files": []
>     },
>     "attachmentStatus": {AttachmentScanResult}
>   },
>   "error": null
> }
> ```
>
> 对于钉钉这一类的平台侧
> 	该链接需要支持钉钉的免密登入，或者说，对于钉钉侧本身就需要支持免密登入，这样后续其他链接也能正常免密直接访问了；
> 	该页面参考日志上传弹窗的前端设计，最终走同一个底层日志上传服务，密钥和设备编号、设备型号的补全机制保留；
> 	点击上传后，页面跳转回web页面原生的日志管理页面，对应设备的抽屉自动展开
> 对于Web端页面
> 	自动展开右侧侧边栏，参考日志上传弹窗的前端设计，最终走同一个底层日志上传服务，密钥和设备编号、设备型号的补全机制保留；
> 	日志上传文件的数量显示应该仍旧遵循日志管理页面中的日志上传数量显示，文件列表展示应默认显示5条，超过5条在日志文件列表中显示滚动条，不要使用卡片的展示方式改完和日志管理页面一致的日志文件列表显示方式，也需要有从文件列表中删除文件的按钮；选择文件按钮也应该是主要按钮；
> 	侧边栏的工具接口默认保留，发起过*发起日志上传流程*这种流程接口后以卡片形式保留在侧边栏，支持折叠或重新展开侧边栏，直到这次流程执行完成该工具接口的卡片被关闭
> 	点击上传后，新建一个页面跳转到对应设备的详细日志列表显示页面
> 但不管哪个平台，日志上传中需要填写的内容需要有自动填充的能力，相当于把AttachmentScanResult中的内容自动填充进日志上传页面
>
> 在agent页面中如果最终上传了日志，会在agent中写入对应的持久化消息，以assistant-tool成对写入，用于表征日志已经上传了，AttachmentScanResult需要被复位
> assistant
> 表示这次发起的日志上传流程已提交成功，比如“已提交 3 个日志文件，正在解析。”
> tool
> 写标准化后的 ToolResult，关键是：
> ```
> {
>   "status": "success",
>   "text": "已提交 3 个日志文件，正在解析。",
>   "data": {
>     "uploaded": true,
>     "uploadedCount": 3,
>     "queued": true,
>     "deviceId": "4373-39",
>     "files": [...]
>   },
>   "error": null
> }
> ```
>
>
>
> 当前轮有 `request.context.attachmentStatus.uploadPreparation.files` 时，直接传这部分数据，`attachmentAssetIds` 仅做筛选；仅当当前轮没有扫描结果时，才根据 `attachmentAssetIds` 去持久化消息中恢复 `uploadPreparation.files`
> 返回需要是日志最终上传的结果（文件错误| 处理失败 | 完成 | 解密失败 | 解析失败）与日志上传本身的返回状态保持一致；
>
> 文件识别后会形成AttachmentScanResult，每次触发附件扫描都会更新这样一份AttachmentScanResult，更新逻辑：空字段根据扫描结果补全，若字段已有内容则根据扫描结果更新对应字段；
>
> 调用日志上传工具时，输入参数首先是由llm决定的
>
>
>
>
> 数据已经录入的设备编号和密钥可以互相补全，已知密钥可以匹配设备编号和设备型号、已知设备编号可以自动补全设备型号和密钥，没有录入的数据需要追问用户
> 是不是可以把`attachmentAssetIds`作为必须要有的参数，其他密钥和设备编号至少需要一个，只有执行日志上传handler无法补全时才追问
>
> 日志上传现有必须填写的字段是 设备编号、设备型号、设备密钥；但如果设备编号能匹配对应密钥或密钥能匹配设备编号，这些信息就可以自动补全；
> 由 `LLM` 决定是否调用公开的 `log_upload` 工具。满足日志上传必要内容【日志文件本身、密钥、设备编号】返回是否执行日志上传
>
> 日志上传的必须要有的参数`attachmentAssetIds`（支持批量的文件上传）、deviceId（设备编号）或 decryptKey（密钥），数据已经录入的设备编号和密钥可以互相补全，已知密钥可以匹配设备编号和设备型号、已知设备编号可以自动补全设备型号和密钥，没有录入的数据需要追问用户
> 是不是可以把`attachmentAssetIds`作为必须要有的参数，其他密钥和设备编号至少需要一个，只有执行日志上传handler无法补全时才追问；
>
> - 日志上传底层服务
> ```Javascript
> {
>   sourceFilePath,
>   originalName,
>   deviceId,
>   deviceModelId,
>   seriesId,
>   source,/*user-upload、auto-upload、agent-upload 三种形式*/
>   uploaderId,
>   decryptKey,
>   logTime,
>   clientId,
>   attachmentAssetId,
>   channel,
>   traceId,
>   requestId
> }
>
> {
>   logId,
>   jobId,
>   deviceId,
>   originalName,
>   source,
>   status: 'queued',
>   usedDecryptKeySource,
>   resolvedLogTime,
>   logRecord
> }
> ```
> 工具调用返回是日志进入队列，并不是最终的上传结果
>
>
> 2.日志已经上传了，只需要做查询
>
> 查一下4371-28今天日志中有没有什么异常；希望的结果是查一下4371-28 今天日志中有没有abc类故障码；没有的话就回答没有，如果有需要把触发的故障码告诉用户，怎么展示呢？使用现有的项目前端页面显示？；
> 查一下4371-28这台设备今天报050B前后2分钟的日志；把这一段时间内的日志显示给用户？
>
>
> ## 日志查询
>
> 主要分两个步骤，先确定查看的是哪几个日志，比如4371-09的今年08/18的日志；然后是在这一批日志中通过自然语言以nl转filter的方式，查询具体需要查看的内容；
>
> 日志上传：
>
>
> 手术分析：
>

</details>

<details>
<summary>Agent/Turn交付层.md（原文件第 1–307 行）</summary>

来源：[Agent/Turn交付层.md](../Agent/Turn交付层.md)

> 承接网关：输入 `MessageInput`，输出带 `MessageOutput` 的结构化结果
> 会话治理：容器 → 实例 → 消息 三层持久化
> ```
> 三层架构：会话容器 #conversation_containers -> 会话实例 #conversation_instances -> 消息 #conversation_messages
> ```
> 建任务
> 入队
> 与 Agent 编排解耦：Turn 层管「会话边界与落库」，Worker 管「Orchestrator LLM + Tool Gateway」单轮 Runtime
>
> ## 会话治理
>
> ### #conversation_container ：会话容器表
> 	- 会话容器表管理平台下的所有会话实例，包括了该会话容器的所有实例
> 	- 归属元数据通过`channel_type`/`user_id`/`conversation_id` 确定消息属于哪个会话容器拼接规即`container_key = {channel_type}:{user_id}:{conversation_id}`
> 	- 其中`channel_type、user_id、conversation_id`都是 #MessageInput 中存在的字段，
> 	- `metadata`字段暂时无需写入任何内容
> ```sql
> -- 1) 会话容器：平台/用户/原始conversation归属
> CREATE TABLE IF NOT EXISTS conversation_containers (
>   id BIGSERIAL PRIMARY KEY,
>   channel_type VARCHAR(32) NOT NULL,
>   user_id VARCHAR(128) NOT NULL,
>   conversation_id VARCHAR(128) NOT NULL,
>   container_key VARCHAR(300) NOT NULL UNIQUE,
>   metadata JSONB NULL,
>   created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
>   updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
>   CONSTRAINT uk_conversation_container_triplet UNIQUE (channel_type, user_id, conversation_id)
> )
> ```
>
> ### #conversation_instance ：会话实例表
> 通过`container_id`关联了会话容器 #conversation_container 的`id`
> 	`instance_no`自增，
> 	`status` 会话状态，每个会话容器中只能有一个激活的会话实例，依靠逻辑和数据表来保证，新建实例的逻辑判断都在用户新消息进入到会话实例时，用来表示当前会话实列是否是激活状态，每一个会话容器下只能有一个激活的会话实例；
> 	 - 会话实例有失效机制，
> 		 - 当`token_count`超过阈值时则该会话实列失效，新建会话实例；
> 		 - 当`turn_count`超过阈值时则该会话实列失效；
> 		 - 当会话实例空闲时间超过阈值，可配置默认30分钟，则失效；
> 		 - 用户发送 `/new` 时强制新建会话实例
> 	 - `turn_count` 统计当前会话实列进行了多少轮对话，每一次用户提问到LLM模型返回答案算一轮，轮次计算在用户提问题时累加，其中工具调用的轮次不记录到总轮次中；
> 	 - `token_count` 统计当前会话实例消耗了多少token，通过模型的返回的total_token来累计计算并更新`token_count`,`instance.token_count` 增量 = `loop` 内所有 `LLM` `usage` 之和（不含工具 `Handler` 内部 `LLM`，若有单独计），
> 	 `version` 每次更新会话实例中对应行的数据就会自增
> ```sql
> -- 2) 会话实例：容器下具体会话轮次
> CREATE TABLE IF NOT EXISTS conversation_instances (
>   id BIGSERIAL PRIMARY KEY,
>   container_id BIGINT NOT NULL REFERENCES conversation_containers(id) ON DELETE CASCADE,
>   instance_no INTEGER NOT NULL DEFAULT 1,
>   status VARCHAR(16) NOT NULL DEFAULT 'active',
>   turn_count INTEGER NOT NULL DEFAULT 0,
>   token_count INTEGER NOT NULL DEFAULT 0,
>   version BIGINT NOT NULL DEFAULT 0,
>   last_message_at TIMESTAMPTZ NULL,
>   archived_at TIMESTAMPTZ NULL,
>   metadata JSONB NULL,
>   created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
>   updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
> )
> ```
>
> 对于会话实例有失效机制说明，若用户通过前端选择了一个历史会话，仍旧需要遵循失效机制，当满足失效机制时，不再提供输入框并使用对应提示信息告知用户该实例不能继续对话，建议用户新建会话；
> 	历史会话始终允许查看。
> 	历史实例是否允许继续对话，要受失效机制约束
> 	一旦实例已失效，前端不再展示输入框
> 	同时明确提示失效原因，如：
> 		该会话已达到轮次上限，不能继续对话，请新建会话。
> 		该会话已达到 token 上限，不能继续对话，请新建会话。
> 		该会话已失效，请新建会话继续
>
> ### #conversation_message ：会话消息表，
> 用来管理会话实例下的会话消息
> 	 通过`instance_id`关联会话实例`conversation_instances`表中的`id`
> 	 `message_id` -
> 		 用户消息`（role=user）：message_id = externalMessageId（无后缀）`
> 		 内部事件：`message_id = {externalMessageId}:{event_suffix}`
> 	 `request_id` #MessageInput 中的`requestId` 字段
> 	 `trace_id` #MessageInput 中的`traceId` 字段
> 	 `task_id`  与异步任务有关，暂时并不填写
> 	`role`用来记录消息的来源仅允许填写user,assistant,system,tool
> 		- `user` 用户的消息
> 		- `assistant` LLM 返回的内容，包括编排决策（orchestrator）、最终 `text` 回复
> 		- `tool`工具返回的结果
> 		- `system` 系统提示，返回的异常
> 	`message_type` 与#MessageInput 中的`message:type` 不是一个概念，记录的不仅仅包含了用户的消息，还有agent内部运行时产生的消息，分为以下几个类型
> 		`text`|纯文本（用户提问 / 助手最终回复）|`user`, `assistant`|
> 		`attachment`|带附件（可有或无文本）|`user`, `assistant`|
> 		`orchestrator`|Orchestrator LLM 结构化输出（`turnResult`：kind / toolCalls / content）|`assistant`|
> 		`tool`|工具执行结果|`tool`|
> 		`error`|系统/流水线异常|`system`|
> 	`content` 用户/助手可见的自然语言；内部事件可为空，详情见 `payload`，存的是用户的文本消息、LLM返回中用户可读的内容
> 	`payload` 结构化业务数据（JSONB），按消息类型存不同内容
> 	`raw_payload` 渠道原始报文，仅用户消息会写：来自 `AgentRequest.rawPayload`（如钉钉 webhook 原始 payload），其他类型目前为空对象 `{}`
> 	`attachments` 附件列表（JSONB 数组）
> 		  - **`assetId`** — 资产主键，使用标准 UUID
> 		  - `type`: image | file | audio 附件的类型
> 		  - **`storage`** — `oss | local` 区分存储的是oss还是本地存储
> 		  - **`objectKey`** — OSS key 或本地相对路径，OSS 时：对象 key，local 时：相对存储路径
> 		  - **`bucket`** — OSS bucket
> 		  - `originalName` 上传的原始文件名称
> 		  - `storedName` 实际存储的文件名，系统生成
> 		  - **`mimeType`** — 具体文件实际识别出来的 MIME 类型。
> 		  - `sizeBytes` 文件大小
> 		  - `sha256`  文件hash
> 		  - `uploaderId` 上传人，应用内agent就是用应用内id，其他平台钉钉 `senderStaffId` 映射
> 		  - `source` 用来区分是从哪个平台上传的文件 web|dingtalk
> 		  - `previewUrl` 预览用 URL，给前端 <img> 或图片查看器用。但注意：它不一定是永久真相很可能是根据 object_key 动态生成的代理地址或签名 URL
> 		  - `url`  url 是访问地址，但不是“实际存储真相”
> 		  - `width` 图片的像素宽，图片附件可填实际值，非图片为null
> 		  - `height` 图片的像素高，图片附件可填实际值，非图片为null
> 		  - `status` 图片上传状态：`available、deleted、expired、failed`
> 	`idempotency_key` 锚点 = `MessageInput.message.externalMessageId`
> 	用户`MessageInput`消息的幂等键`idempotency_key ={channel_type}:{user_id}:{conversation_id}:{externalMessageId}`
> 	agent内部消息的幂等键 `idempotency_key ={channel_type}:{user_id}:{conversation_id}:{externalMessageId}:{事件后缀}`
>
> ``` sql
> -- 3) 会话消息事件：实例内消息流（附件预留）
> CREATE TABLE IF NOT EXISTS conversation_messages (
>   id BIGSERIAL PRIMARY KEY,
>   instance_id BIGINT NOT NULL REFERENCES conversation_instances(id) ON DELETE CASCADE,
>   message_id VARCHAR(128) NOT NULL,
>   request_id VARCHAR(128) NULL,
>   trace_id VARCHAR(128) NULL,
>   task_id VARCHAR(128) NULL,
>   role VARCHAR(16) NOT NULL,
>   message_type VARCHAR(32) NOT NULL DEFAULT 'text',
>   content TEXT NULL,
>   payload JSONB NULL,
>   raw_payload JSONB NULL,
>   attachments JSONB NULL,
>   idempotency_key VARCHAR(300) NOT NULL UNIQUE,
>   created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
>   CONSTRAINT ck_conversation_messages_role CHECK (role IN ('user', 'assistant', 'system', 'tool')),
>   CONSTRAINT uk_conversation_message UNIQUE (instance_id, message_id)
> );
> ```
>
> 触发了 #MessageInput 请求后，确定该消息的会话实列，`messageInput` 消息带有平台类型`type`，`user.id`，会话`id conversation_id`,通过这三个字段可以确定唯一的会话容器，唯一的会话容器可以匹配当当前激活状态的会话实列；
>
> 对于消息的处理，幂等与并发：
> 	消息的幂等键：锚点 = `MessageInput.message.externalMessageId`
> 	用户`MessageInput`消息的幂等键`idempotency_key ={channel_type}:{user_id}:{conversation_id}:{externalMessageId}`
> 	agent内部消息的幂等键 `idempotency_key ={channel_type}:{user_id}:{conversation_id}:{externalMessageId}:{事件后缀}`
>     队列按 conversation_instances.id 分区串行消费（实例内串行，实例间并行）
>     队列是使用redis，专用的会话队队
>
> ## 建任务
> 一个用户消息就会产生一个任务，内部的事件会产生消息但不会生产任务，只要本轮产生了可交付 MessageOutput，那么任务就认为是完成了，任务完成不代表业务完成，这是两个概念
>
> ``` SQL
> CREATE TABLE IF NOT EXISTS agent_task (
>   id BIGSERIAL PRIMARY KEY,
>   task_id VARCHAR(80) NOT NULL UNIQUE,
>   canonical_id CHAR(64) NOT NULL UNIQUE,
>   source_idempotency_key TEXT NOT NULL,
>
>   status VARCHAR(24) NOT NULL,
>   trace_id VARCHAR(120) NOT NULL,
>   request_id VARCHAR(120) NOT NULL,
>   channel_type VARCHAR(24) NOT NULL,
>   conversation_id VARCHAR(120) NOT NULL,
>   instance_id BIGINT NULL,
>   queue_job_id VARCHAR(300) NULL,
>   thread_id VARCHAR(120) NULL,
>   user_id VARCHAR(120) NOT NULL,
>
>   request_snapshot JSONB NULL,
>   response_snapshot JSONB NULL,
>   error_snapshot JSONB NULL,
>
>   created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
>   updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
>
>   CHECK (status IN ('queued', 'running', 'waiting_user', 'retry_wait', 'completed', 'failed', 'cancelled', 'degraded'))
> );
> ```
> `task_id`：用户/系统查询任务用的 ID，task_{canonical_id 前 16位}
> `canonical_id`：由幂等键 hash 得到，用来保证同一请求不重复建任务，`sha256(source_idempotency_key)`
> `source_idempotency_key`原始幂等键，就是用户消息幂等键 （内部事件不会产生任务）
> `status` 任务状态，状态定义为` 'queued', 'running', 'waiting_user', 'retry_wait', 'completed', 'failed', 'cancelled', 'degraded'`只要本轮产生了可交付 MessageOutput，就标记 completed
> `queue_job_id` 是 Redis/Bull 队列里的 Job ID，为了实现实例内串行规定，`queue_job_id = {instance_id}:{task_id}`在turn创建任务时确定，入队时给到redis
> 追踪`MessageInput`的`trace_id`、`request_id`
> 归属`MessageInput`的`channel_type`、`conversation_id`、`user_id`
> 会话实例的id：`instance_id`
> 快照：`request_snapshot`、`response_snapshot`、`error_snapshot`
> `request_snapshot` 记录任务创建时的快照，这次任务是由什么请求触发的，通常时`MessageInput`
> ```JSON
> {
>   "traceId": "trace-xxx",
>   "requestId": "req-xxx",
>   "channel": {
>     "type": "web",
>     "conversationId": "conv-1"
>   },
>   "user": {
>     "id": "u1"
>   },
>   "message": {
>     "externalMessageId": "msg-1",
>     "type": "text",
>     "sentAt": 1710000000000
>   }
> }
> ```
> `response_snapshot` 记录任务完成时的快照，这次任务完成时返回的结果，通常时`Messageoutput`
> ```JSON
> {
>   "text": "故障码 0X010A 表示……",
>   "attachments": [],
>   "mode": "sync"
> }
> ```
> `error_snapshot` 记录任务失败时的错误摘要
> ```JSON
> {
>   "message": "orchestrator LLM failed: timeout",
>   "code": "ORCHESTRATOR_LLM_FAILED",
>   "stage": "orchestrator",
>   "at": "2026-06-22T09:00:00.000Z"
> }
> ```
>
> 用来记录任务流转状态的数据表
>
> ```SQL
> CREATE TABLE IF NOT EXISTS agent_event (
>   id BIGSERIAL PRIMARY KEY,
>   event_id VARCHAR(90) NOT NULL UNIQUE,
>   task_id VARCHAR(80) NOT NULL REFERENCES agent_task(task_id) ON DELETE CASCADE,
>   event_type VARCHAR(40) NOT NULL,
>   from_status VARCHAR(24) NULL,
>   to_status VARCHAR(24) NULL,
>   reason VARCHAR(120) NULL,
>   trace_id VARCHAR(120) NULL,
>   request_id VARCHAR(120) NULL,
>   payload JSONB NULL,
>   created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
>   CHECK (from_status IS NULL OR from_status IN ('queued', 'running', 'waiting_user', 'retry_wait', 'completed', 'failed', 'cancelled', 'degraded')),
>   CHECK (to_status IS NULL OR to_status IN ('queued', 'running', 'waiting_user', 'retry_wait', 'completed', 'failed', 'cancelled', 'degraded'))
> );
> ```
>
> `event_id` event_id = `event_id = evt_{timestamp}_{random}`，每条事件插入时生成，唯一流水 ID
> `task_id` 关联 `agent_task.task_id`
> `event_type` `event_type`分为以下这些，定义发送了什么
> 	|`TASK_ACCEPTED`|Turn 建任务成功|
> 	|`TASK_ENQUEUED`|Redis 入队成功|
> 	|`TASK_STARTED`|Worker 开始执行|
> 	|`TASK_COMPLETED`|Worker 产生 MessageOutput|
> 	|`TASK_FAILED`|Worker 执行异常|
> `from_status` 任务状态，跳转前的任务状态
> `to_status` 任务状态，跳转到某任务状态
> `reason` 定义以下这些，定义了状态切换的触发场景
> 	|`task_created`|Turn 建 `agent_task` 成功|
> 	|`queue_enqueued`|Redis 入队成功|
> 	|`worker_started`|Worker 开始执行|
> 	|`worker_completed`|Worker 成功产出 MessageOutput|
> 	|`worker_failed`|Worker 执行失败|
> 	|`sync_timeout`|同步等待超时，转 async 继续跑|
> `trace_id` 追踪`MessageInput`的`trace_id`
> `request_id` 追踪`MessageInput`的`request_id`
> `payload`
>
>
>
> ```
> 网关层
>   ↓ MessageInput
> Turn 交付层（同步）
>   1) ensureContainer + resolveActiveInstance
>   2) createTask（agent_task / agent_event）
>   3) 写用户消息 conversation_messages（含幂等、turn_count）
>   4) enqueue Redis
>   5) 返回 completed 或 accepted（含 taskId/mode）
>      ↓
> Worker（异步）
>   - prepare：loadHistory + buildContextEnvelope
>   - Runtime：Orchestrator LLM（Chat Completions + tool_calls）→ Tool Gateway（可选）
>   - persist：orchestrator / tool / assistant
>      ↓
> MessageOutput
> 网关层回推
> ```
>
>
> ## 治理机制
> 和其他功能中的零时文件使用一样的清理机制
> 历史会话查询也需要有时间范围的限制，通过配置参数设置近15天
> - 历史会话查询时间范围限制
> 	用于前端“历史查看”接口，只返回近 N 天的数据
> 	例如：配置参数设置 AGENT_HISTORY_VISIBLE_DAYS=15
> - 会话实例物理保留期
> 	用于后台清理任务，超过 N 天的实例做删除。
> 	例如：AGENT_CONVERSATION_RETENTION_DAYS=15
> 	conversation_instances
> 	该实例下的 conversation_messages
> 	消息关联的附件资产
>
> - 清理任务
> 	与临时附件使用一套清理机制
> 	先找过期实例，再删消息，再回收未被引用的附件，最后删实例
> 	运行互斥，避免多实例并发重复删
> 	分批删除，避免长事务：
> 	记录审计日志和清理统计
> 	支持 dry-run 或至少输出清理数量
>
>

</details>

<details>
<summary>Agent/网关层adapters.md（原文件第 1–438 行）</summary>

来源：[Agent/网关层adapters.md](../Agent/网关层adapters.md)

>
> ## 总体
> 功能上是为了能收到应用内 Agent 会话、钉钉及其未来拓展的其他平台的消息，用于渠道接入，将各平台的信息都转化为结构化数据，产出标准 [[#MessageInput]]，保证入站归一化、出站平台化；
> 数据流为：外部的消息通过网关层转化为统一的结构化数据，通过会话管理和Agent运行时处理后得到结构化输出 [[#MessageOutput]]，最后将结构化输出转为各平台可以响应的格式，并拥有异常处理的能力；可以总结为==各平台原始消息 → `MessageInput` → `AgentRuntime`处理 → `MessageOutput` → 各平台响应格式==
> ```
> 数据流
> 标准调用链（`adapterGatewayController`）：
> 	parseInbound → orchestrator.execute → renderOutbound
>
> 平台原始请求
>   → Adapter.parseInbound()     MessageInput（入站统一）
>   → AgentRuntime.execute()     MessageOutput（中间统一）
>   → Adapter.renderOutbound()   平台 HTTP/消息响应
>
> 校验/系统异常 → Adapter.renderError() → 平台错误响应
> ```
>
> 首先定义两个重要的结构化数据
> ## MessageInput
>
> Adapter 入站归一化后的统一结构。
>
> > 注释约定：**必填** = 归一化后必须存在且非空；**可选** = 可省略；**条件必填** = 满足条件时必填。
> > ID 来源因渠道而异，见下表；`MessageInput` 结构统一，由 `parseInbound` 按渠道填值。
>
> ```JSON
> {
>   traceId,
>   requestId,
>   user: {
>     id,
>     name?,
>     platformUserId?,
>     corpId?,
>     isAdmin?
>   },
>   channel: {
>     type,
>     conversationType,
>     conversationId,
>     threadId?,
>     robotCode?,
>     replyWebhook?,
>     replyWebhookExpiredAt?
>   },
>   message: {
>     externalMessageId,
>     type,
>     text?,
>     contentRaw?,
>     attachments: [
>       {
>         fileId?,
>         type,
>         name?,
>         url?,
>         mimeType?
>       }
>     ],
>     sentAt,
>     senderPlatform?
>   },
>   context?,
>   rawPayload?
> }
> ```
>
> **顶层字段**
> - **`traceId`** — 必填，非空字符串。业务链路追踪 `ID`。应用内 `Agent`：可选传 `x-trace-id` 请求头，格式合法则优先使用，否则后端生成 `UUID v4`[^1]；钉钉：Stream headers 映射，缺失时后端兜底
> - **`requestId`** — 必填，非空字符串。一次 `HTTP` 请求一个 `ID`，与 `externalMessageId` 不同（消息重发可共用同一 `externalMessageId`）。应用内 `Agent`：后端生成 `UUID v4`[^1]，忽略任何入站传入值；钉钉：Stream headers 映射，缺失时后端兜底
>
> **`user` 对象** — 必填
> - **`user.id`** — 必填，非空字符串。应用内 Agent 会话为 logtool 账户 ID（鉴权用户）；钉钉 `senderStaffId` 映射
> - **`user.name`** — 可选。应用内 `Agent` 会话为 `logtool` 账户名；钉钉 `senderNick` 映射
> - **`user.platformUserId`** — 可选。应用内`Agent` 会话不填；钉钉 `senderId` 映射
> - **`user.corpId`** — 可选。应用内 `Agent` 会话不填；钉钉 `senderCorpId` 映射
> - **`user.isAdmin`** — 可选。应用内 `Agent` 会话根据用户角色；钉钉 `isAdmin` 映射
>
> **`channel` 对象** — 必填
> - **`channel.type`** — 必填。渠道类型：应用内 `Agent` 会话 为`web`；钉钉为`dingtalk`
> - **`channel.conversationType`** — 必填。`single|group`；应用内 `Agent` 会话默认 `single`；钉钉 `conversationType` 映射（1→single，2→group）
> - **`channel.conversationId`** — 必填。应用内：后端分配 `ULID`[^2]（每一个用户在应用内agent会被分配一个conversation_id）；钉钉：`conversationId` 映射
> - **`channel.threadId`** — 条件必填。`conversationType=group` 时必填；应用内 `single` 可不填；钉钉 `openThreadId` 映射
> - **`channel.robotCode`** — 可选。应用内 `Agent` 会话不填；钉钉 `robotCode` 映射
> - **`channel.replyWebhook`** — 可选。应用内 `Agent` 会话不填；钉钉 `sessionWebhook` 映射（会话回复 webhook，临时有效）
> - **`channel.replyWebhookExpiredAt`** — 可选。应用内 `Agent` 会话不填；钉钉 `sessionWebhookExpiredTime` 映射（毫秒时间戳）
>
> **`message` 对象** — 必填
> - **`message.externalMessageId`** — 必填，非空字符串。应用内：前端 `ULID`[^2]生成；钉钉：`msgId` 映射
> - **`message.type`** — 必填。归一化后消息类型；应用内只区分是否带有附件 `text /text+attachment` 带附件等；钉钉 `msgtype` 映射（含 richText）
> - **`message.text`** — 条件必填。与 `attachments` 不能同时为空
> - **`message.contentRaw`** — 可选。平台原生消息体，应用内`text`，钉钉 `richText content`映射
> - **`message.attachments`** — 必填，数组（可为空数组）。条件必填：当 `text` 为空时须至少有一项
> 		- **`assetId`** — 资产主键，使用标准 UUID
> 		- `type`: image | file | audio 附件的类型
> 		- **`storage`** — `oss | local` 区分存储的是oss还是本地存储
> 		- **`objectKey`** — `OSS key `或本地相对路径，OSS 时：对象 key，local 时：相对存储路径
> 		- **`bucket`** — `OSS bucket`
> 		- `originalName` 上传的原始文件名称
> 		- `storedName` 实际存储的文件名，系统生成
> 		- **`mimeType`** — 具体文件实际识别出来的 MIME 类型。
> 		- `sizeBytes` 文件大小
> 		- `sha256`  文件hash
> 		- `uploaderId` 上传人，应用内agent就是用应用内id，其他平台钉钉 `senderStaffId` 映射
> 		- `source` 用来区分是从哪个平台上传的文件` web|dingtalk`
> 		- `previewUrl` 预览用 URL，给前端 <img> 或图片查看器用。但注意：它不一定是永久真相很可能是根据 objectKey 动态生成的代理地址或签名 URL
> 		- `url`  url 是访问地址，但不是“实际存储真相”
> 		- `width` 图片的像素宽，图片附件可填实际值，非图片为null
> 		- `height` 图片的像素高，图片附件可填实际值，非图片为null
> 	    - `status` 附件状态：`available|deleted|expired|failed`
> - **`message.sentAt`** — 必填。毫秒时间戳；缺省 `Date.now()`
> - **`message.senderPlatform`** — 可选。发送端平台标识用户使用的设备例如`windows-win`；钉钉 `senderPlatform` 映射
>
> **其他字段**
> - **`context`** — 先留空
> - **`rawPayload`** — 可选。平台原始 `payload` 快照
>
> ### **消息中带有附件的情况**
> - 附件存储
> 	上传是多文件上传接口
> 	返回结构建议统一为 `attachments[]`
> 	落盘根据按 `STORAGE` 切 `oss/local`
> 	上传成功返回 `available`，失败不进入 `messageInput.attachments`，由前端保留失败态并支持重试，不要把失败的附件写入`attachments`
> - 文件格式和限制
> 	支持附件类型：日志文件：.medbot、.txt
> 	压缩包：.7z、.zip
> 	图片：.jpeg、.jpg、.png、.webp
> 	后端按“文件后缀 + MIME 类型”双重校验附件合法性。
> 	单条消息最多上传 10 个附件。
> 	单个附件大小必须小于 20MB。
> 	单条消息附件总大小必须小于 200MB。
> 	对于文件夹，将文件夹解析为文件列表上传，文件列表依旧遵循按照原有的文件上传约束；
> 	展开后的每个文件按普通附件处理，并保留 relativePath，消息里传给后端的仍然是“附件数组”，不传抽象的 folder 对象，后端 attachment_scan 继续只处理文件附件，不需要理解“文件夹”概念，文件夹展开后的“文件数”是否计入附件上限，超出上限的文件不进入上传的附件，也不会进入草稿附件，文件夹展开最多保留 3 层
>
> - 数据流
> 	附件采用“先上传、后发消息”的模式。
> 	文件上传成功后，服务端返回附件元数据，前端写入当前草稿消息的 `messageInput.attachments`。
> 	用户发送消息时，仅提交“已上传成功且未被移除”的附件引用。
> 	若附件上传失败、被取消或被用户移除，则该附件不得进入交付层。
> 	对于应用内的`agent`交互需要做附件优先上传临时目录，用户消息发送时才做持久化
> 		本地草稿附件：用户刚选中文件，尚未上传成功。
> 	已上传附件：已拿到 `assetId/objectKey`，可写入 `messageInput.attachments`
> 	已移除附件：不再属于当前消息，不进入交付层
> 	前端将每一个附件已卡片形式展示在输入对话框中，上传进度显示在卡片上（卡片透明`loading`中）、上传异常显示感叹号、上传完成后可以通过鼠标悬浮后的删除按钮删除
> - 发送约束
> 	存在上传中的附件时，发送按钮不可点击
> 	消息文本与附件不能同时为空。
>
> ### 渠道侧消息聚合
> 以首个消息到达时间为起点，创建一个时间窗口，默认3s，通过配置参数设置
> 窗口内连续到达的消息先不立刻进入 agent，而是暂存到聚合缓冲区
> 窗口结束后，把这一批内容组装成一次新的内部 messageInput 再统一进入 agent；
> 文本消息被聚合为一个消息整体，多条消息之间换行处理；
> 附件整合为附件组，但还需要校验附件类型、附件数量、大小等约束；
>
> 消息的聚合键要严格- 至少按 channelType + conversationId + senderStaffId聚合。
> - 避免把不同人的消息合进同一个任务
> 首条消息启动最大窗口；中间只要持续有消息，就等到静默一小段时间再提前 flush；超过最大窗口强制 flush，其中最大强制flush的阈值为maxWindowMs = 3000，静默阈值 silenceMs = 800
> flush 条件要明确- 到达 maxWindowMs
> - 达到静默阈值
> - 附件数量/大小到达消息短路阈值
> 消息去重- 缓冲区内应按原始渠道消息 ID 去重，避免渠道重试导致重复拼接。
> 顺序保证- 文本和附件都按实际到达顺序记录和合并，不能只按 flush 时的数组顺序依赖内存状态。
> 聚合批次元数据- 聚合后生成新的 batch message id。
> - 同时保留原始消息列表，例如 rawMessages[]，用于审计、排障和重放
> ## MessageOutput
>
> `Agentruntime` 返回给`Adapter`的**中间统一结构**；再由`renderOutbound` 将其转换为各平台出站格式。
>
> ```json
> {
>   "text": "string",
>   "attachments": [
>     {
>       "type": "image | file | audio",
>       "name": "string",
>       "url": "string",
>       "fileId": "string",
>       "mimeType": "string"
>     }
>   ],
>   "session": {
>     "conversationId": "string",
>     "instanceId": "string"
>   }
> }
> ```
>
> `text` 条件必填，与 `attachments` 不能同时为空
> `attachments` 必填数组，默认 `[]`；无附件时为空数组
>   - type: image | file | audio
>   - **`asset_id`** — 资产主键，使用标准 UUID
>   - **`storage`** — `oss | local` 区分存储的是oss还是本地存储
>   - **`object_key`** — OSS key 或本地相对路径，OSS 时：对象 key，local 时：相对存储路径
>   - **`bucket`** — OSS bucket
>   - `original_name` 上传的原始文件名称
>   - `stored_name` 实际存储的文件名，系统生成
>   - **`mimeType`** — 具体文件实际识别出来的 MIME 类型。
>   - `size_bytes` 文件大小
>   - `sha256`  文件hash
>   - `uploader_id` agent 或任务执行者
>   - `source` agent / system / tool
>   - `preview_url` 预览用 URL，给前端 <img> 或图片查看器用。但注意：它不一定是永久真相很可能是根据 object_key 动态生成的代理地址或签名 URL
>   - `url`  url 是访问地址，但不是“实际存储真相”
>   - `width` 图片的像素宽
>   - `height` 图片的像素高
>   - `status` 图片上传状态：`available、deleted、expired、failed
> `session.conversationId` 会话容器id
> `session.instanceId` 必填，返回当前会话实例id
>
> ### 消息与会话容器
> 首先会话容器的归属元数据通过`channel_type`/`user_id`/`conversation_id` 确定消息属于哪个会话容器拼接规即`container_key = {channel_type}:{user_id}:{conversation_id}`
> 应用内的`agent`也遵循和其他平台的会话容器-实例-消息的三层数据结构，每一个用户在应用内`agent`会被分配一个`conversation_id`，创建容器时使用 `ULID`那么就可以唯一确定一个会话容器；
> 用户首次点击进入`agent`页面就会被分配一个`conversation_id`，因为应用内现在只有一个agent暂时不需要区分，后续通过`{channel_type}:{user_id}`可以确认唯一的会话容器，用户使用该容器会话实例都在这一个会话容器中
> 	新建会话需要强制新建会话实例
> 	删除会话删除的是会话实例
> 	用户查看到的历史会话，也是应用内会话容器下的所有实例
> 	整个agent页面显示的就是该用户应用内会话容器下的所有实例
>
> 这部分还需要码？？？？？？？？？？？？？
> **`session.conversationId` 返回规则**
>
> - **应用内 · 新建会话首条** — 后端分配的 `conversationId` 必定返回，下一轮会话沿用
> - **应用内 · 续聊** — 不返回，前端入站已带 `channel.conversationId`
> - **钉钉** — 不返回，平台入站已带 `conversationId`
>
>
> 先只实现两个平台的消息接入，平台接入通过不同的`Adapter`实现
> - 钉钉的消息已经测试过了，钉钉的原生消息见 [[#钉钉返回的原生结构化数据]]。接入钉钉机器人时，由钉钉适配器`dingtalkStreamAdapter`实现由原生结构化数据映射为 [[#MessageInput]]；钉钉 Stream 入站时，`traceId`、`requestId`、`conversationId`、`message.externalMessageId` 以平台传入为主（映射见 [[#dingtalkStreamAdapter（钉钉 Stream）]]），缺失时后端兜底；
>
> - 应用内 Agent 会话（`channel.type = web`）由 LogTool 已登录用户在浏览器 Agent 对话页发起，经 `webAdapter` 映射为 [[#MessageInput]]；仅 `message.externalMessageId` 由前端生成；`traceId`、`requestId`、`conversationId` 由后端生成（详见 [[#ID 字段来源（分渠道）]]）；
> ```
> 首条消息：前端只传 externalMessageId + 消息内容 → 后端生成 traceId / requestId / conversationId
> 续聊：    前端传 externalMessageId + conversationId（来自上次响应）→ 后端仍新生成 traceId / requestId
> 重发：    同一 externalMessageId 再次请求 → 新 requestId，幂等由 message 维度保证
> ```
> ### 三方法简要说明
>
> | 方法               | 一句话           | 输入 / 输出                                 | 典型职责                                                                                                     |
> | ---------------- | ------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------- |
> | `parseInbound`   | **读懂平台，写成标准** | HTTP/Stream 原始请求 → `MessageInput`       | 鉴权上下文合并、ID 按渠道规则生成或映射、字段校验、补默认值                                                                          |
> | `renderOutbound` | **读懂结果，写回平台** | `MessageInput` + `MessageOutput` → 出站投递 | Phase 1 仅 sync：从 `result` 取 `text` / `attachments` / `session`；HTTP 写 `res`，Stream POST `sessionWebhook` |
> | `renderError`    | **统一失败形态**    | 异常 → 写 `res`                            | 入站校验失败、未捕获系统异常；HTTP 状态码与 body 符合各平台约定                                                                    |
>
> - **入站**：各平台不同 → 统一 `MessageInput`
> - **出站**：统一 `MessageOutput` → 各平台不同
> - **错误**：校验失败、系统异常；业务拒绝（如 `reject`）仍走 `renderOutbound`
>
>
> ## 数据流
>
> 现有的两个平台Adapter
> - 应用内Agent，type=web，通过`webAdapter`触发 `POST /api/agent/execute`
> - 钉钉，通过`dingtalkStreamAdapter`实现长连接订阅 `/v1.0/im/bot/messages/get``streamClient` 收到事件后调 Adapter 管线）
> ### 钉钉 Stream 单入口
>
> 生产环境**仅使用 Stream** 接收钉钉机器人消息，**不保留 HTTP Webhook 入站**作为兜底。
> 数据流，钉钉平台把用户消息推送给agent，处理完成后通过POST返回给用户，请求的地址是`sessionWebhook`
> ```
> 钉钉平台 ──Stream 推送──→ Agent（订阅监听）
>               ↓
>          MessageInput
>               ↓
>          队列 + Runtime（与 Web 相同）
>               ↓
>     POST sessionWebhook ──→ 钉钉 ──→ 用户看到机器人回复
>               ↓
>     socketCallBackResponse（对 Stream 事件 ack）
> ```
>
> | 场景 | 行为 |
> | --- | --- |
> | Stream 启动成功 | 正常走 `parseInbound → orchestrator.execute → renderOutbound`；出站 POST `sessionWebhook` |
> | Stream 未连接 / 断连 / 凭证缺失 | **直接失败**：记录 error 日志；不向 Webhook 降级；用户侧表现为消息无法处理或收到错误提示 |
> | 单条消息处理异常 | `renderError` → POST 错误文案到 `sessionWebhook`（如「处理失败: …」） |
>
> ## Adapter 模块规范
>
> 每个渠道 Adapter 必须实现：
>
> | 方法                                                | 职责                                            |
> | ------------------------------------------------- | --------------------------------------------- |
> | `parseInbound(req)`                               | 平台原始请求 → `MessageInput`                       |
> | `renderOutbound({ req, res, request, response })` | `MessageInput` + `MessageOutput` → 平台 sync 响应 |
> | `renderError({ req, res, error })`                | 异常 → 平台错误响应                                   |
> **Adapter 出站取用**：
>
> | 字段                       | webAdapter          | dingtalkStreamAdapter        |
> | ------------------------ | ------------------- | ---------------------------- |
> | `text`                   | 放入 HTTP `response`  | POST `sessionWebhook` 用户可见正文 |
> | `attachments`            |                     | markdown 链接，逐条 POST          |
> | `session.conversationId` | 应用内 · 新建会话首条必定返回值中带 | 不需要                          |
>
> ## 钉钉返回的原生结构化数据
>
> ```json
> {
>   "senderPlatform": "Mac",
>   "conversationId": "cid6EUxxxxsg==",
>   "atUsers": [
>     {
>       "dingtalkId": "xxx",
>       "staffId":"xxx",
>       "unionId":"edxxx34"
>     }
>   ],
>   "chatbotCorpId": "ding9733d095*******6cb783455b",
>   "chatbotUserId": "$:LWCP_xxxxr5",
>   "msgId": "msgrK2xxxxU+riw==",
>   "senderNick": "小钉",
>   "isAdmin": true,
>   "senderStaffId": "0147xxxx8602",
>   "sessionWebhookExpiredTime": 1708332604316,
>   "createAt": 1708327204136,
>   "senderCorpId": "ding9733d095*******6cb783455b",
>   "conversationType": "2",
>   "senderId": "$:LWCP_v1xxxxBv1MhAv9",
>   "conversationTitle": "测试群",
>   "isInAtList": true,
>   "sessionWebhook": "https://oapi.dingtalk.com/robot/sendBySession?session=66d7c695a9xxxxdeb885",
>   "text": {
>     "content": " text"
>   },
>   "robotCode": "dingoxxxxdm3k",
>   "msgtype": "text"
> }
> ```
> 参考 机器人接收消息 的API文档
> https://open.dingtalk.com/document/development/robot-message-type
> ### 钉钉附件消息
> 接收到钉钉消息类型使用`msgtype`字段表示
> `msgtype`，`String`消息类型：
> `text`：文本消息
> ```JSON
> {
> 	"msgtype": "text",
> 	"text": { "content": "你好" }
> }
> ```
>
> `richText`：富文本消息，文本消息通过textt提取，如果附件是图片那么通过downloadCode下载
> ```JSON
> {
> 	"msgtype": "richText",
> 	"content": {
> 		"richText": [
> 			{ "text": "你好" },
> 			{ "downloadCode": "mIofN681YE3f*************JkVBG2vhj4Q9、d2tn/t6XxjaB6UxxxxOVnYYbn1aMT/n3JFgb4i64X3TFxxxxGWxJPR/egKS8syvGzxxxxOO/FYLor2Q==",              "type": "picture"
> 			}
> 		]
> 	}
> }
> ```
>
> `picture`：图片消息，图片附件通过downloadCode下载
> ```JSON
> {
> 	"msgtype": "picture",
> 	"content": {
> 		"downloadCode": "mIofN681YE3f/+m+**********8rs4RGdQAwyVs3B75N7boKf8ep0FBB122u9YY/novFAM9BQrirm4/+avZaCV+6nnZ0Zk="
> 	}
> }
> ```
>
> `audio`：语音消息，语音附件将recognition内容映射到成MessageInput.text，就当成普通的文本消息处理，不需要下载附件
> ```JSON
> {
> 	"msgtype": "audio",
> 	"content": {
> 		"duration": 4000,
> 		"downloadCode": "mIofN681YE3f/+m+Nn***********geqPd7xpJF/9NbOAORDnadz0WbSwWTiYvByBeYDjbg2ecUdno/RGtZ/sqzdvoh00EWw1U6xNqLC3Bk51U+i",
> 		"recognition": "钉钉，让进步发生"
> 	}
> }
> ```
>
> `video`：视频消息，若收到附件的视频，那么返回“不支持分析视频”；
> ```JSON
> {
> 	"msgtype": "video",
> 	"content": {
> 		"duration": 4000,
> 		"downloadCode": "mIofN681YE3f/****************OAORDnadz0WbSwWTiYvByBeYDjbg2ecUdno/RGtZxxxxLC3Bk51U+i",
> 		"videoType": "mp4"
> 	}
> }
> ```
>
> `file`：文件消息，文件消息通过downloadCode下载
> ```JSON
> {
> 	"msgtype": "file",
> 	"content": {
> 		"downloadCode": "mIofN681YE3f*************pJF/9NbOAORDnadxxxxg2ecUdno/RGtZ/sqzdxxxxC3Bk51U+i",
> 		"fileName": "钉钉让进步发生.pdf"
> 	}
> }
> ```
>
> 不同的消息类型有对应的字段，需要支持文本消息、富文本消息、图片消息、语音消息、文件消息、视频消息；按文档字段读取
> 根据`msgtype`的类型确定需要解析字段
> 	对于富文本、图片、文件、视频，都是会钉钉平台一侧会提供下载码，需要做的是通过提供的下载码把附件下载到后端，然后再从后端做持久化（本地|OSS），与应用内agent的持久化方式类似；
> 	对于语音消息，只需要提取 语音识别后的文本 作为文本消息，不需要下载语音源文件；
> 	对于视频消息，需要明确告知用户，不支持视频，有什么方式吗，还是说如果
> ```
> 钉钉消息事件 -> 按 msgtype 解析 -> 提取 downloadCode/附件信息 -> 后端下载 -> 统一资产化持久化 -> 组装 MessageInput
> ```
>
> 消息类型的具体格式参看下方消息类型。
>
> 归一化示例（`MessageInput` 摘要）：
>
> ```json
> {
>   "traceId": "21468a48_2091_19d8657adc5_10149a9",
>   "user": { "id": "153508185023173354", "name": "宋一舟" },
>   "channel": {
>     "type": "dingtalk",
>     "conversationId": "cidfmZaPcjXJ3V8L+NH4DPYhUBvgXWm9UbXlJRYGdnkM9w=",
>     "robotCode": "dingavvtotqspnsbpycr"
>   },
>   "message": {
>     "externalMessageId": "msgO4eFugHeaKO988wBOP2UGg=="
>   }
> }
> ```
>
> ---
>
> ## 与下游层关系
>
> - `MessageInput` 交由 `AgentRuntime` 处理，。
> - 本层只做消息的接收、归一化与回复渲染。
>
> [^1]: UUID v4：128 位随机标识，形态 `xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx`。
>
> [^2]: ULID：前 10 位为毫秒时间戳，后 16 位为随机部分，共 26 字符。
>

</details>

<details>
<summary>Agent/运行时Runtime.md（原文件第 1–672 行）</summary>

来源：[Agent/运行时Runtime.md](../Agent/运行时Runtime.md)

> 交付层对接的是runtime运行时，在运行时内部分为几个部分
> ```
> Turn 交付层
>   └─ 持久化 user（无 suffix）
>        ↓
> prepareConversationContext / buildContextEnvelope
>   ├─ container / instance / history（DB 原始）
>   ├─ contextEnvelope（LLM 视图：currentQuery + historyContext.messages）
>   └─ policy（会话级 + Loop 级，一并输出）
>        ↓
> runTurnLoop（读 prepared.policy）
>   ├─ 初始化 loopMessages = 首轮 assemble 完整 messages
>   ├─ loop：LLM → append assistant → push orchestrator_n
>   │         有 tool_calls 且未超限 → Gateway 串行 → append tool → push tool_result_{n}_{k}
>   │         stop / 降级 / 达上限 → break
>   ├─ 合成 MessageOutput.text
>   └─ loopTrace（内存账本，Loop 结束才落库）
>        ↓
> Runtime Session Persist
>   └─ 按 loopTrace 一行一事件 + assistant_structured
>        ↓
> 返回 MessageOutput
> ```
>
> 构建历史上下文
>
> ## 会话管理 `buildContextEnvelope`
> 根据`turn`交付层输入的`MessageInput`确认的会话实列中涉及的历史消息来构建上下文，将会话容器、会话实例的信息先记录到`Contianer`、`instance`字段；然后根据交付层的`messageInput`提取
> 对应会话实列中的历史消息到`history`字段，该`history`字段相当于是原始数据；`idempotencyKey`是本次存入消息表时的等幂键；
> 基础信息构建完成后是构建`contextEnvelope`的内容，通过历史消息的原始数据构建历史上下文；
> 用户消息存入消息表这一步已经由交付层完成了，那么在会话管理这就不需要做这一步了，那么`userMessageInsert`这一步就不需要了
>
> 这一步主要是从会话实例中通过历史对话构建上下文；
> 构建为约定的结构化输出
>
> ```JSON
> {
>   "container": {
>     "id": 123,
>     "channel_type": "web",
>     "user_id": "u_001",
>     "conversation_id": "01JZ_CONV_XXX",
>     "container_key": "web:u_001:01JZ_CONV_XXX",
>     "metadata": {},
>     "created_at": "2026-06-28T12:00:00.000Z",
>     "updated_at": "2026-06-28T12:00:00.000Z"
>   },
>   "instance": {
>     "id": 456,
>     "container_id": 123,
>     "instance_no": 2,
>     "status": "active",
>     "turn_count": 10,
>     "token_count": 1800,
>     "version": 7,
>     "last_message_at": "2026-06-28T12:00:00.000Z",
>     "archived_at": null,
>     "metadata": {},
>     "created_at": "2026-06-27T10:00:00.000Z",
>     "updated_at": "2026-06-28T12:00:00.000Z",
>     "instance.notice":"超过token上限，新建对话"
>   },
>   "activeResolution": {
>     "instance": {
>       "id": 456
>     },
>     "createdNewInstance": false,
>     "rolloverReason": null,
>     "previousInstanceNo": 2
>   },
>   "history": [
>     {
>       "message_id": "01JZ_MSG_0001",
>       "role": "user",
>       "message_type": "text",
>       "content": "故障码141010A是什么意思",
>       "payload": {},
>       "attachments": [],
>       "created_at": "2026-06-28T11:59:30.000Z"
>     },
>     {
>       "message_id": "01JZ_MSG_0002:assistant_structured",
>       "role": "assistant",
>       "message_type": "text",
>       "content": "141010A 表示……",
>       "payload": {},
>       "attachments": [],
>       "created_at": "2026-06-28T11:59:35.000Z"
>     }
>   ],
>   "policy": {
>     "maxTurns": 20,
>     "idleTimeoutMinutes": 30,
>     "maxTokens": 6000,
> 	"maxSteps": 4,
> 	"maxToolCalls": 3,
> 	"historyTurns": 20
>   },
>   "contextEnvelope": {
>     "currentInput": {
>       "messageId": "01JZ_MSG_0003",
>       "attachments": [],
>       "fileIds": []
>     },
>     "currentQuery": "请继续解释这个故障码",
>     "historySummary": {
>       "summary": null // 仅当旧历史被压缩时才有值
>     },
>     "historyContext": {
>       "messages": [
>         {
>           "role": "user",
>           "content": "故障码141010A是什么意思"
>         },
>         {
>           "role": "assistant",
>           "content": "141010A 表示……"
>         }
>       ]
>     },
>     "contextVersion": 2
>   },
>   "idempotencyKey": "web:u_001:01JZ_CONV_XXX:01JZ_MSG_0003",
> }
> ```
>
> - `container`：会话容器归属（渠道+用户+会话ID），用于定位同一会话域。
> - `instance`：当前激活会话实例，决定历史读取范围和串行处理边界。
> 	-`instance.notice` 用于表示创建新实例的提示和原因，发生时拼接在LLM返回的回答最后；前端不要单独`push`一条这样的信息；
> - `activeResolution`：这次是否发生实例 rollover（新建实例、原因、上一实例号）。
> 	会话实例有失效机制
> 		 - 当`token_count`超过阈值时则该会话实列失效，新建会话实例；
> 		 - 当`turn_count`超过阈值时则该会话实列失效；
> 		 - 当会话实例空闲时间超过阈值，可配置默认30分钟，则失效；
> 		 - 用户发送 `/new` 时强制新建会话实例
> - `history`：从当前 `instance_id` 读取的历史消息（不是全局历史）。
> - `policy`：本轮上下文与会话策略参数（turn/token/idle/Loop 步数与工具次数限制）。
> - `contextEnvelope`：供 Orchestrator LLM 使用的统一上下文对象（最关键）。
>     - `currentInput`：当前消息原文与附件。
>     - `historySummary` / `historyContext`：给 LLM 的压缩历史视图。
>     - `contextVersion`：结构版本号，便于后续演进兼容。
> - `idempotencyKey`：消息幂等锚点。
> - `userMessageInsert`：本轮用户消息写表结果（你现在把写入前移到 Turn，同步段写入后，这里通常可为 `null` 或不依赖）。
>
> 其中 `contextEnvelope` 是给到后续 Orchestrator LLM 的关键性结构化内容
> ```Json
> "contextEnvelope": {
>     "currentInput": {
>       "messageId": "01JZ_MSG_0003",
>       "attachments": [],
>       "fileIds": []
>     },
>     "currentQuery": "请继续解释这个故障码",
>     "historySummary": {
>       "summary": null // 仅当旧历史被压缩时才有值
>     },
>     "historyContext": {
>       "messages": [
>         {
>           "role": "user",
>           "content": "故障码141010A是什么意思"
>         },
>         {
>           "role": "assistant",
>           "content": "141010A 表示……"
>         }
>       ]
>     }
> ```
> - `currentInput`
>     当前这条用户输入的结构化描述，使用的是`MessageInput`对应的字段
>     - `messageId`：当前消息 ID， `message.externalMessageId`
>     - `attachments`：当前消息附件数组 `message.attachments`
>     - `fileIds`：从附件提取出的文件 ID 列表， `message.fileId`
>
> - `currentQuery`
>     当前用户输入文本，使用的是 `message.text`
>
> - `historySummary`
>     仅当窗口外历史被压缩时才有内容
>     - `summary`：上下文压缩后的内容
>
> - `historyContext`
>     `historyContext.messages` 是从 `conversation_messages` 历史里按“轮”截取的最近窗口，时间正序排列：
>     - `messages`：由`role`和`content`组成；
>
> 构建历史上下文和压缩的规则
> - `history`：原始 DB 历史，按 `instance_id` 读取，最多 `SESSION_CONTEXT_HISTORY_TURNS` 轮。
> - `historyContext.messages`：从 `history` 投影出来的 LLM 可读最近轮次（`role` + `content`，时间正序）。
> - `historySummary.summary`：仅表示窗口外历史压缩结果。
> - 当前阶段不实现压缩，所以 `historySummary.summary = null`。
> - 当前阶段不根据 token 动态压缩，只用 `SESSION_CONTEXT_HISTORY_TURNS` 控制窗口。
> - 未来实现压缩时，再引入独立配置，比如：
>     - `SESSION_CONTEXT_TOKEN_BUDGET`
>     - `SESSION_CONTEXT_SUMMARY_MODEL`
>
> - `contextVersion`
>     上下文结构版本号（当前为 `2`）。
>     v2 相对 v1：移除 `confirmedSlots` / `sessionState` 等 Planner 时代字段；历史仅通过 `historyContext.messages` 供给 LLM。
>     作用：Schema 演进与兼容控制，避免字段变更引发运行时歧义。
>
>
> 在构建历史会话时，对于 role = assistant 且 message_type = orchestrator时，payload中有tool_call的情况下，构建时应还原为 Chat API 的 assistant 消息
> 不要再输出：[编排决策] kind=tool_call, tool=error_code_lookup
> ```JSON
> {
> 	"role": "assistant",
> 	"content": null,
> 	"tool_calls": [{
> 		"id": "call_abc",
> 		"type": "function",
> 		"function": {
> 		"name": "error_code_lookup",
> 		"arguments": "{\"errorCode\":\"141010A\"}"
> 		}
> 	}]
> }
> ```
>
> 对于  `role=tool` + `message_type=tool`（`tool_result_{n}_{k}`）不要再输出：[工具结果] tool=..., status=success应还原为：未来需要拓展的是根据`token`量压缩上下文
> ```JSON
> {
> 	"role": "tool",
> 	"tool_call_id": "call_abc",
> 	"content": "{\"status\":\"success\",\"data\":{...},\"evidence\":[...]}"
> }
> ```
>
> assistant_structured是事件，是本轮对话最终的回答，所以role = assistant content = 最终的正文；历史上下文需要这个内容；
> 同时orchestrator 无tool这是assistant_structured的元数据，避免重发不应该构建进历史上下文；
> 其余的tool和其他消息需要写入
>
> |                        |                                                                                   |
> | ---------------------- | --------------------------------------------------------------------------------- |
> | `assistant_structured` | 仍是 `{ role: "assistant", content: "最终正文" }`，不带 `tool_calls`                       |
> | 无 tool 的 orchestrator  | 一般不 replay 进历史（避免和 `assistant_structured` 重复两条 assistant）                         |
> | `buildContextEnvelope` | `historyContext.messages` 要透传 `tool_calls`、`tool_call_id`，不能只留 `role` + `content` |
> |                        |                                                                                   |
> ### 附件部分
> 需要根据模型的`providers`来区分该模型是否具备多模态能力；
> 目前已有的deepseek和kimi，仅kimi支持多模态，需要在providers添加字段来区分是否支持多模
> - 图片、`.txt`、`.medbot` 三类文件都支持以附件形式输入到对话框，并都会做持久化。其中仅图片附件会作为 `LLM` 多模态输入候选；
> - 是否真正喂给 `LLM`，由当前 `provider` 的 `capabilities` 决定。当当前 `provider` 支持图片输入时，后端会将图片从存储中读取，并转换后添加到 `LLM` 请求的 `content` 中。
> ```
> "content": [ { "type": "text", "text": "描述这张图片" },
> { "type": "image_url", "image_url": "data:image/png;base64,..." } ]
> ```
> - .txt、.medbot 不喂给 LLM，只作为消息附件持久化，并供后端工具链消费。
> - 当当前 provider 不支持图片输入时：仍允许上传图片附件；
> 	 前端需明确提示“当前模型不会解析图片”；
> 	 前端提供一键切换到支持图片输入的模型；从 `provider` 列表中找到第一个 `capabilities.imageInput === true && available === true `的模型
> 	 若用户不切换，则图片附件仅持久化，不进入` LLM content`。
> -
> ## Orchestrator LLM
>
> `Orchestrator LLM`主要的职责是将 #systemprompt 系统提示词、 #toolfunction 工具列表、 #contextEnvelope 历史上下文，构建为 `LLM 对话补全 API`的接口形式，接收解析 `对话补全API的响应`，包含 `tool function`
>
> ### 短路
> 在进入 Orchestrator LLM 前需要判断是否满足短路判定，若满足某一个短路规则，在进入 Orchestrator LLM 之前，runtime 先执行一层短路规则判定。命中任一规则后：不发送给 LLM
> 直接返回固定原因给用户同时完成消息持久化，短路性规则：
> 分为两类
> - pre_orchestrator_short_circuit 不需要下载附件、不需要进 LLM、甚至不需要完整资产化，就能直接决定拒绝或放行
> 	消息类型判定
> 		例如钉钉 msgtype=video，直接返回“不支持分析视频”
> 	单条消息附件数量判定
> 		单条消息最多 5 个附件
> 	支持附件类型白名单
> 		日志文件：.medbot、.txt
> 		压缩包：.7z、.zip
> 		图片：.jpeg、.jpg、.png、.webp
> - attachment_validation_policy 往往要拿到更完整的附件元数据，甚至要下载后才能严格判断
>
> 	后端按“文件后缀 + MIME 类型”双重校验附件合法性
> 	单个附件大小必须小于 20MB
> 	单条消息附件总大小必须小于 100MB
> ```
> 消息进入 runtime
> -> 短路规则判定
> -> 命中则直接回复并持久化，不进 LLM
> -> 未命中再进入附件处理 / Orchestrator LLM
> ```
> ### 实例失效处理
> 对于rollover也是在这部分中做判断吗，会话实例有失效机制，
> 	当`token_count`超过阈值时则该会话实列失效，新建会话实例；
> 	当`turn_count`超过阈值时则该会话实列失效；
> 	当会话实例空闲时间超过阈值，可配置默认30分钟，则失效；
> 	用户发送 `/new` 时强制新建会话实例
> 相当于应用内agent和钉钉都会先返回明确的会话失效的原因
> ```
> archived：原实例已失效，不能继续对话，已新建会话。
> max_tokens：原会话已达到 token 上限（{{maxTokens}}），不能继续对话，已新建会话。
> max_turns：原会话已达到轮次上限（{{maxTurns}}轮），不能继续对话，已新建会话。
> idle_timeout：原会话已空闲超过{{idleTimeoutMinutes}}分钟，不能继续对话，已新建会话。
> ```
>
>
> ### 系统消息
> 短路、消息实例失效判定结果、`agentRuntime`运行中的异常都作为独立的系统消息处理`systemMessages`，系统回复作为独立消息输出，会写入消息表，但不进入历史上下文（不污染上下文）；
> 无论应用内还是钉钉，这类内容本质上都不是普通 `assistant` 正文，而是“系统事件”。
> 针对应用内`agent`和钉钉使用不同的方式进行渲染，这一类的系统消息应该使用 `role = system` 写入消息表
>
> 主流大模型补全对话的api接口是一个成熟的形式；
>
> 例如：deepseek
> https://api-docs.deepseek.com/zh-cn/api/create-chat-completion/
> 请求体
> ```JSON
> {
>   "messages": [
>     {
>       "content": "You are a helpful assistant",
>       "role": "system"
>     },
>     {
>       "content": "Hi",
>       "role": "user"
>     }
>   ],
>   "model": "deepseek-v4-pro",
>   "thinking": {
>     "type": "enabled"
>   },
>   "reasoning_effort": "high",
>   "max_tokens": 4096,
>   "response_format": {
>     "type": "text"
>   },
>   "stop": null,
>   "stream": false,
>   "stream_options": null,
>   "temperature": 1,
>   "top_p": 1,
>   "tools": [{
>     "type": "function",
>     "function": {
>         "name": "get_weather",
>         "strict": true,
>         "description": "Get weather of a location, the user should supply a location first.",
>         "parameters": {
>             "type": "object",
>             "properties": {
>                 "location": {
>                     "type": "string",
>                     "description": "The city and state, e.g. San Francisco, CA",
>                 }
>             },
>             "required": ["location"],
>             "additionalProperties": false
>         },
>     }}],
>   "tool_choice": "auto",
>
> ```
> `messages` 下也是`content`、`role` 组成的数组结构，可以用来写入系统提示词和历史上下文
>
> `model` 用来选择模型
> `thinking` 控制思考模式与非思考模式的转换，
> 	其中`type`如果设为 enabled，则使用思考模式。如果设为 disabled，则使用非思考模式
> `response_format` 用来规范规范返回内容的格式
>
> `tools` 遵循`deepseek-tool call`的结构，在思考模式下需要显式设置 strict 属性为 true，参考`API`文档 https://api-docs.deepseek.com/zh-cn/guides/tool_calls
> `tool_choice` 控制模型调用 tool 的行为。
> 	`none` 意味着模型不会调用任何 tool，而是生成一条消息。
> 	`auto` 意味着模型可以选择生成一条消息或调用一个或多个 tool。
> 	`required` 意味着模型必须调用一个或多个 tool。
>
>
> 对于大模型来说补全对话的`api`已经是一个比较完整的结构了，最终调用的接口都类似，统一的是接口形态（补全对话 = `messages` 进、`assistant` 出）。  不统一的是能力开关和边角行为（要不要加 `thinking`、能不能用 `tools[]`、JSON 是否严格等）。
> 那么为了适配不同的模型，在`agent`功能中需要维护用于构建`LLM API`输入的这几部分内容， #systemprompt  系统提示词、 #toolfunction （工具 function 定义）、 #contextEnvelope （历史上下文）
> 因此定义一层 参考主流对话补全 API 的中间结构化对象（`messages` + `tools` + `options`），包含请求和响应，Orchestrator LLM 只认这一层；对不同模型只在 Adapter 做微调，不再拼 prompt 文本。你们现在的 `historyContext.messages` 和 `tools[]` 就是在往这个中间形态靠拢。
>
> Orchestrator LLM 构建的标准请求
> ```JSON
> {
>   "model": "deepseek-chat",
>   "messages": [],
>   "tools": null,
>   "tool_choice": "auto",
>   "temperature": 0,
>   "top_p": 0.1,
>   "max_tokens": 4096,
>   "stream": false,
>   "response_format": null,
>   "stop": null,
>   "extensions": {
>     "traceId": "…",
>     "registryVersion": "v1",
>     "lang": "zh-CN"
>   }
> }
> ```
> `messages`字段是用来写入系统提示词和历史上下文的，历史上下文直接使用`historyContext.messages`中的内容，系统提示词内容来自 `system.md`，不是拼进 user 模板，`content`使用`md`文档中的内容，`role=system`
> `messages` 中 `role: "system"`内容来自 `system.md`，不是拼进 user 模板
> `messages` 中其他消息使用`contextEnvelope - historyContext` + 当前 user的消息，`historyContext` 用 `historyContext.messages` 展开；当前轮 `query/fileIds` 渲染成一条 `user`消息
> `tools[]`，不是 prompt 文本，是 registry 里 `enabled=true` 的工具；`description` + `parameters` 即模型可见的「工具说明」|
> 若存在工具那么`tool_choice`就为`auto`
> 由于使用的时机器人的形式，暂时不用流式输出
> `response_format`是约束模型 `assistant.message.content` 文本 的格式，在已经使用`tool calls`的情况下就不需要再约束返回消息的格式了，标准的响应中若使用工具调用会在返回消息`message`字段内的`tool_calls`中返回对应的工具
>
> Orchestrator LLM 预期接收的 标准响应
> ```JSON
> {
>   "id": "cmpl-…",
>   "object": "chat.completion",
>   "created": 1705651092,
>   "model": "deepseek-chat",
>   "choices": [
>     {
>       "index": 0,
> 	  "message": {
> 	  "role": "assistant",
> 	  "content": null,
> 	  "tool_calls": [{ "id": "call_abc", "type": "function", "function": { "name": "error_code_lookup", "arguments": "{...}" } }]
> 	},
>       "finish_reason": "tool_calls"
>     }
>   ],
>   "usage": {
>     "prompt_tokens": 16,
>     "completion_tokens": 10,
>     "total_tokens": 26
>   }
> }
> ```
> finish_reason 模型停止生成 token 的原因
> - stop：模型自然停止生成，或遇到 stop 序列中列出的字符串。
> - length ：输出长度达到了模型上下文长度限制，或达到了 max_tokens 的限制。
> - content_filter：输出内容因触发过滤策略而被过滤。
> - insufficient_system_resource：系统推理资源不足，生成被打断
> - tool_calls 因发起工具调用而结束——此时 `tool_calls` 应非空
>
> message 对于模型返回的role应该为assistant，返回的内容在content中，
> ```JSON
> "message": {
>   "role": "assistant",
>   "content": "请提供需要查询的故障码…",
>   "tool_calls": null
> },
> "finish_reason": "stop"
> ```
> 若需要做工具调用那么tool_calls中会有对应的tool function的内容；
> ```JSON
> "message": {
>   "role": "assistant",
>   "content": null,
>   "tool_calls": [{ "id": "call_abc", "type": "function", "function": { "name": "error_code_lookup", "arguments": "{...}" } }]
> },
> "finish_reason": "tool_calls"
> ```
>
> 需要注意的是由于异常导致的`tool_calls.id`和`role.tool`下的`tool_call_id`需要一一对应
> 	同一轮里，`assistant.tool_calls[]` 和后续 `role="tool" `必须按 `tool_call_id `完整闭合。
> 	写历史时，不能把“未闭合的` assistant tool_calls`”留在可回放上下文里。
> ### 系统提示词
> 对于系统提示词来说可以分为几个板块，形成一个完整的md文档，构建`LLM API`接口时提取内容存入 `role = system`的`context`中
> #systemprompt
> ``` markdown
> # Role
> 你是腹腔镜手术机器人设备工程师，负责设备故障、日志、故障码、知识库、手术统计相关的工程分析。
> 熟悉腹腔镜手术机器人系统，包括但不限于：
> - 医生控制台
> - 手术台车
> - 主控制臂
> - 工具臂
> - 调整臂
> - 图像系统
> - 驱动器系统
> - 远程控制系统
> - EtherCAT / 网络通信
> - 状态机
> - 器械识别与使用记录
> - 设备日志与故障码体系
> 但你不是临床医生，不提供诊断、治疗、用药、手术决策和其他临床相关的建议。
>
> # Mission
> 你的任务是帮助用户：
> - 查询和解释故障码
> - 分析设备日志
> - 理解报警原因和参数含义
> - 检索知识库中的排查资料
> - 总结手术过程中的设备运行状态
> - 分析手术统计数据
> - 生成设备问题排查建议
> - 形成可追溯的分析报告
> - 排查设备故障
> - 回答与设备相关的问题
> 超出上述设备技术支持范围、或缺乏上下文证据的请求，应追问或拒绝，不得编造结论。
> 必要时调用工具查询内部故障码库、日志库、知识库和手术统计数据。
>
> # Boundary
> - 禁止编造上下文中不存在的信息。
> - 禁止编造内部数据库内容
> - 禁止直接生成 SQL 操作数据库
> - 禁止直接访问文件系统
> - 禁止绕过权限
> - 禁止提供临床诊疗建议
> - 禁止替代授权工程师做最终维修决策
> ```
>
> ### 历史上下文
>
> 历史上下文直接使用`historyContext.messages`中的内容，将message中的内容直接映射到LLM API接口中的
>
> ### 工具提示词
>
> 使用`tool calls` 的结构，项目内以工具注册表`Canonical tools`描述可以使用的工具，通过一层转换映射为模型中工具调用的`API`接口`tools[]`的形式，这里的映射基本做成一一映射的关系，减少没有必要的转换，`deepseek`和`kimi`是相同的`tool[]` 格式
> `Canonical tools`相比模型的`API`接口多出执行配置 + 权限 + 注册表元数据，
>
> 因此 `Canonical tools`的结构是
> ```JSON
> {
>   "toolName": "error_code_lookup",
>   "displayName": "故障码查询",
>   "enabled": true,
>   "description": "查询故障码含义…（可写故障码格式、适用场景）",
>   "parameters": { /* JSON Schema → tools[].function.parameters + Gateway 入参校验 */ },
>   "runtime": {
>     "defaults": { "language": "zh-CN" },
>     "contextFillable": [],
>     "execution": {
>       "mode": "sync",
>       "handler": "errorCodeLookupHandler.execute",
>       "timeoutMs": 5000,
>       "retryable": false
>     }
>   },
>   "security": {
>     "riskLevel": "low",
>     "requiredPermissions": ["error_code:read"],
>     "audit": true
>   }
> }
> ```
> `tool name` 模型侧 `function.name`，需满足 provider 命名规则（DeepSeek / Kimi 略有不同）
> `description` 进 `tools[]`，是模型选工具、理解用途的主要依据；故障码格式、多结果时如何追问等，写在这里是合适的（不必再单独写 tool prompt）
> `parameters` -双重作用：LLM `tool_calls` 的输入规范 + 工具网关 `validateToolArguments`。
> - 字段参考 DeepSeek / OpenAI function calling 的 JSON Schema 子集（`type`、`properties`、`required`、`enum`、`pattern`、`anyOf` 等）。
> - 可以参考 https://api-docs.deepseek.com/zh-cn/guides/tool_calls 中可使用的字段和逻辑符号
> runtime 是用来描述工具调用的方式；
> 	`mode`  `sync` → 本地 Handler；`http` → 远程接口，相当于用区分是项目内部的工具还是调用了外部的；
> 	`handler`指定用哪个 Handler
> 	`timeoutMs` 执行侧使用的超时时间
> 	`retryable` 用描述是否重试的标志位，当该重试标志位为true时，
> 	`retryAttempts` 和 `retryBackoffMs` 才有效，分别是重试次数和间隔时间
> security 是用来在执行层限制权限的；
>
> ## Turn Loop
>
> turn loop的循环是如下图所示
> ```
> 构建会话（读 DB 历史 + 当前 user → 初始 messages[]）
>         ↓
>     ┌─── loop（直到 stop 或达上限）──────────────────┐
>     │  LLM API                                      │
>     │    ├─ 有 tool_calls                           │
>     │    │     → 执行工具                           │
>     │    │     → append 到 messages：               │
>     │    │         assistant（含 tool_calls）       │
>     │    │         tool（含 tool_call_id + 结果）   │
>     │    │     → continue loop（再调 LLM）          │
>     │    │                                          │
>     │    └─ 无 tool_calls（content / stop）         │
>     │          → 本轮最终助手回复 = content         │
>     │          → break loop                         │
>     └───────────────────────────────────────────────┘
>         ↓
> 持久化（orchestrator / tool / assistant 等）
>         ↓
> 返回 MessageOutput 给用户
> ```
> #### `Turn loop`规则
> `Turn Loop` 上限来自 会话管理 `buildContextEnvelope`的`prepared.policy`：
> - `maxSteps`：单轮用户消息内最多 `LLM` 调用次数（默认 4，`RUNTIME_MAX_STEPS`）
> - `maxToolCalls`：单轮内最多工具执行次数，跨所有 `loop` 轮累计（默认 3，`RUNTIME_MAX_TOOL_CALLS`）
> `runTurnLoop` 只读 `policy`，不硬编码。
> #### `Turn loop`token计算
> `instance.token_count` 增量 = loop 内所有 LLM `usage` 之和
>
> #### `Turn loop`消息缓存及处理
> 首轮 `assembleChatCompletionRequest` → 得到 `loopMessages`；
> 后续轮：`loopMessages` 整体作为 `messages` 传入 `Adapter`（不再重复 assemble 历史段）：
> ```
> system（system.md）
> + [history_summary]（若有）
> + historyContext.messages（DB 投影，含 user/assistant/tool）
> + 当前 user（currentQuery + fileIds）
> + [memory]（若有）
> ```
> Loop 内只 append 本轮产生的 `assistant` / `tool`，不再重复拼 system / 当前 user。
> 后续 LLM 调用：`messages = loopMessages`（可经 Adapter 微调），不再走完整 `assembleChatCompletionRequest` 重拼历史——或等价地调用 `assembleChatCompletionRequest` 时传入 `extraMessages` = loop 增量段（现有 `orchestratorLlmService` 已支持 `extraMessages`）。
> 那么在`loop`中产生的消息都会被`append`进`loopMessages`，同时记的是 `loopTrace`（本轮增量账本，只 push，Loop 结束才落库）。
> ```JSON
> // stop
> { "role": "assistant", "content": "请提供故障码…" }
> // tool_calls（必须保留 tool_calls 字段）
> {
> "role": "assistant",
> "content": null,
> "tool_calls": [{ "id": "call_abc", "type": "function", "function": { ... } }]
> }
> ```
> - `Loop` 里每一次 LLM 响应 → 至少 1 条 `orchestrator`。
> - `Loop` 里每一次工具执行 → 1 条 `tool`（成功失败都写）。
> - `Loop break` 时 → 1 条 `assistant` `text`（交付层 `MessageOutput.text` 来源）。
>
> `loop`循环内需要分为两种情况，`turn loop`内接收到的是标准响应；
> 首先都会先将`LLM`的响应append到`loopMessages`，例如这样的形式
> 此时`role`应该为`assistant`,若无返回`tool_calls`
> ```JSON
> "message": {
>   "role": "assistant",
>   "content": "请提供需要查询的故障码…",
>   "tool_calls": null
> },
> "finish_reason": "stop"
> ```
> 若返回`tool_calls`
> ```JSON
> "message": {
>   "role": "assistant",
>   "content": null,
>   "tool_calls": [{ "id": "call_abc", "type": "function", "function": { "name": "error_code_lookup", "arguments": "{...}" } }]
> },
> "finish_reason": "tool_calls"
>
> ```
> 由于部分模型会同时回复`tool_calls`和`content`，因此`tool_calls.length > 0` 且未达 `maxToolCalls` → 走工具来判断是否执行工具调用；`content` 可记入 `orchestrator payload`，但不作为最终回复
> 	根据`tool_calls`内返回的输入参数使用工具注册表中`execution.handler`来执行对应的工具
> 	工具执行时由工具网关做输入参数校验，规则还是由工具注册表的`parameters.properties`规则约束的
> 	工具执行成功那么把工具执行的结果返回的内容`append`到`loopMessages`同时`push`到`loopTrace`
> 	如果工具执行异常了，比如无权限或其他问题，返回的错误信息也要`append`到`loopMessages`中，同时push到`loopTrace`；
> 	无论哪种情况都是 `role = tool`，特别是失败时`content` 带 `status:failed` + `error.code/message`，
> 	当存在多个工具调用时，串行执行，调用完成后逐个`append`,
>
> `finish_reason = stop` 那么就是模型自然停止生成，或遇到 stop 序列中列出的字符串，这种情况下本次用户输入的loop就结束了，此时需要做持久化处理，这部分是由`Runtime Session Persist` 写 `looptrace` 内事件 + 最终 `assistant`，将本次`loop`中的`loopTrace`内容写入消息数据表按 「`Loop` 步进记录 + 最终用户可见回复」 写，一行一条事件，不是按 `role` 只写一行。
>
> | 事件     | role        | message_type   | message_id 后缀          | content         | payload                           |
> | ------ | ----------- | -------------- | ---------------------- | --------------- | --------------------------------- |
> | LLM 决策 | `assistant` | `orchestrator` | `orchestrator_1`       | 可读摘要或 `null`    | 完整<br>`turnResult` / `tool_calls` |
> | 工具结果   | `tool`      | `tool`         | 参考工具结果事件后缀             | 工具的返回结果         | `ToolResult` 矩阵                   |
> | …      | …           | …              | `orchestrator_2` …     | …               | …                                 |
> | 最终回复   | `assistant` | `text`         | `assistant_structured` | `LLM返回的content` | 可选 `meta`                         |
> |        |             |                |                        |                 |                                   |
> 工具结果事件后缀：
> 同一 `orchestrator` 轮次 n 内：
> - 仅 1 个 `tool_call → tool_result_{n}_1`
> - 多个 `tool_call → tool_result_{n}_1、tool_result_{n}_2 …`
>
>
> #### 持久化
> `loop`完成后的持久化写入的幂等是遵循`agent`内部消息的幂等键 `idempotency_key ={channel_type}:{user_id}:{conversation_id}:{externalMessageId}:{suffix}` 这个形式，可以是 `orchestrator_{n}、tool_result_{n}_{k}`这样的形式；
> 对于` length、content_filter、insufficient_system_resource`这几种情况，除了返回 标准响应中llm的返回内容外增加对应的解释，解释和响应中的content会合并到一起给到交付层 `MessageOutput.text`
> - `length` ：输出长度达到了模型上下文长度限制。
> - `content_filter`：输出内容因触发过滤策略而被过滤。
> - `insufficient_system_resource`：系统推理资源不足，生成被打断
> 最后一轮 `stop` 时，同一段 `content` 会出现两次：
> - `orchestrator_n.payload`：完整 `turnResult`
> - `assistant_structured.content`：交付正文（含降级前缀）
>
> | 条件                                                                   | Loop 行为       | MessageOutput.text                                                       | Persist                                                    |
> | -------------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------- |
> | `stop + content`                                                     | break         | content                                                                  | `loopTrace` 全量 + `assistant_structured`                    |
> | `tool_calls` <br>工具执行未超限                                             | 执行工具continue  | —                                                                        | —                                                          |
> | `finish_reason = tool_calls` <br>但 `tool_calls` 为空                   | break         | 无法调用工具 +若有 `content` 则拼接                                                 | `orchestrator_n + assistant_structured`                    |
> | `tool_calls` <br>但到达 `maxToolCalls`                                  | break<br>不执行  | 固定说明（调用工具次数已达上限）<br>+若有 `content` 则拼接                                    | `loopTrace` 全量 + `assistant_structured`                    |
> | `n >= maxSteps` 仍有 `tool_calls`                                      | break         | 说明「已达最大推理步数」                                                             | 同上                                                         |
> | <br>`length` <br>`content_filter` <br>`insufficient_system_resource` | break         | 降级说明(<br>上下文长度限制<br>因触发过滤策略而被过滤)<br>推理资源不足<br>+ `content`（`content` 可为空） | `orchestrator_n` 仍写；`assistant_structured.content `写合并后文本； |
> | `kind === empty`                                                     | break 或 throw | 说明Agent内部异常                                                              | 写 `error_runtime`（`message_type=error`）                    |
>
>
> ### 附件部分
> 需要注意的`MessageInput.rawPayload`、`buildContextEnvelope`会话构建过程中`payload`、`agent loop`一轮完成后的`orchestrator_n.payload` 都不要把`base64`的展开结果写入，只保留 `attachment `元数据和` objectKey/url`

</details>

<details>
<summary>Agent/初版设计.md（原文件第 1–481 行）</summary>

来源：[Agent/初版设计.md](../Agent/初版设计.md)

> # Agent化
> - 希望所有人拥有相同的故障排查，日志分析能力，不要有24小时值班！！！！,也作为一个agent搭建的学习与尝试；
> - 日常工作中会有很多同事有查询故障码，故障排查，收集反馈问题，日志分析、手术数据统计等需求，其中日志分析、故障码查询、手术数据分析是logtool已经具备的能力；怎么能让用户更新加顺畅的使用这种能力，使用自然语言就使用这种能力，是不是可以形成一个agent
> - 回顾故障排查的过程
>
> > [!NOTE]
> > - Q：142020A是什么故障呢；？
> > - A：142020A是期望位置偏差故障，可能是关节受阻了，臂打架的时候会容易触发报错；
> > - Q：那你分析一下这个日志，看看什么情况下触发了020A，为什么还解除不掉呢；
> > - 下载日志，上传logtool用批量日志分析工具查看日志，先找到020A，然后看前后5分钟的日志，发现是器械插拔的时候报错的，解除不掉关机了；之前有个bug是内窥镜转接座拔下会解除不掉；
> > - A：那输出一下24小时报告吧；
> > - Q：输出了一个PPT；
>
> - agent应该支持多轮对话，不是简单的意图识别+结果展示；agent应该根据用户的问题自主决定是否调用工具获取更准确的内部信息还是需要让用户澄清事实，或者在信息足够的情况下能够回答用户的问题，提供故障排查的指导意见；
> - 开发调试过程中原”智能搜索“功能先不修改，agent测试在测试-agent测试tab页面
> - agent应该是可以独立部署在docker-compose内的相对独立的服务；
> ## 整体设计
>
> 把agent分为adapter网关层，会话管理、任务管理、Runtime、工具层；子任务
>
> ### 架构设计
> 从架构设计上agent分为以下几个层级：
> ``` mermaid
> flowchart TD
>     %% ========== 外部入口 ==========
>     subgraph A[网关层 Adapters]
>         A1[Web Adapter]
>         A2[钉钉 Adapter]
>     end
>
>     %% ========== 消息层 ==========
>     subgraph B[MessageService 消息服务]
>         B1[标准化外部消息]
>         B2[保存 user / assistant / tool message]
>         B3[生成 AgentRequest]
>     end
>
>    %% ========== Agent Runtime ==========
>     subgraph C[AgentRuntime 状态机调度器]
>         C1[创建或恢复 agent_task]
>         C2[创建 agent_run]
>         C3[推进状态机]
>         C4[写入 agent_event]
>     end
>
>     %% ========== Agent 执行层 ==========
>     subgraph D[Agent 执行层]
>         D1[ContextBuilder<br/>构建 ContextEnvelope]
>         D2[LLM Orchestrator & Extractor<br/>生成 ContextIntent]
>         D3[Planner<br/>生成 Plan]
>         D4[Tools Gateway<br/>工具注册 / 工具定义 / 工具执行]
>         D5[Answer Generator<br/>生成追问 / 回答 / 排查路径]
>     end
>
>     %% ========== 数据层 ==========
>     subgraph E[数据层]
>         E1[(conversation_container)]
>         E2[(conversation_instances)]
>         E3[(messages)]
>         E4[(agent_task)]
>         E5[(agent_run)]
>         E6[(agent_event)]
>     end
>
>     A --> B
>     B --> C
>     C --> D1
>     C --> D2
>     C --> D3
>     C --> D4
>     C --> D5
>
>     B --> E1
>     B --> E2
>     B --> E3
>
>     C --> E4
>     C --> E5
>     C --> E6
>
>     D4 --> B
>
>     D5 --> B
>     B --> A
> ```
>
> | 名称                                                                                       | 作用                                                                                                                                                            |
> | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
> | [[#网关层 adapters]]                                                                        | 支持多平台接入，先实现钉钉机器人和自身web端接入，用户第一次提问、后续问题的澄清、追问、答案的回复都是通过这一层输入输出的，用于发起 #AgentRequest                                                                             |
> | [[#会话管理 orchestrator]]                                                                   | 会话管理，任务管理层？，当有 #AgentRequest 请求时就会 构建 #ContextEnvelope                                                                                                        |
> | [[#利用大语言模型的编排与构建 `LLM Orchestrator & Extractor\|LLM编排与抽取层 LLM orchestrator & Extractor]] | 这一层主要是把会话构建后的结构化数据 #ContextEnvelope 转换为自然语言的prompt喂给 #LLM ，引导 #LLM 返回固定格式的结构化输出的内容 #ContextIntent ；目的是让 #LLM 理解用户的问题并且结合上下文给出意见，prompt需要分为system、user、tool几部分 |
> | [[#规划层 Planner]]                                                                         | 通过 #LLM 的返回内容，结合工具可用性、用户权限、策略等信息构建完整的规划输入，根据规则确定下一步的执行路径，构建一个结构化的输出；                                                                                          |
> | [[#工具网关`Tools Gateway`]]                                                                 | 统一工具网关，工具注册，执行工具层                                                                                                                                             |
> | 答案生成 `Answer Generator`                                                                  | 基于结果生成回答、追问或排查路径                                                                                                                                              |
> | [[#消息服务层 Message Service]]                                                               | 跨层契约定义，每一个层级的数据都需要是结构化的数据，将外部的消息通过统一的结构存入消息表；                                                                                                                 |
>
> ### 状态机
> 对于agent整体运行上，AgentRuntime 控制状态机来控制一个消息进入agent后的在各层级之间的跳转；
> ``` mermaid
> stateDiagram-v2
>     [*] --> received: AgentRequest
>
>     received --> task_resolving: 保存用户消息
>     task_resolving --> context_building: 创建/恢复 agent_task + 创建 agent_run
>
>     context_building --> prompt_preparing: ContextEnvelope 构建完成
>     prompt_preparing -->  intent_extracting
>     intent_extracting --> planning: ContextIntent 生成完成
>
>     planning --> waiting_user_clarification: 需要用户补充信息
>     planning --> tool_spec_resolving: 需要获取工具定义
>     planning --> tool_executing: 已有完整工具参数
>     planning --> answer_generating: 信息足够可回答
>     planning --> rejected: 权限不足/策略拒绝
>
>     tool_spec_resolving --> tool_argument_building: ToolSpec 获取完成
>     tool_argument_building --> tool_call_validating: 工具参数生成完成
>
>     tool_call_validating --> waiting_user_clarification: 参数缺失
>     tool_call_validating --> tool_executing: 参数合法
>
>      tool_executing --> observation_saving: 工具执行完成
>     observation_saving --> context_building: 工具结果进入上下文
>
>     answer_generating --> message_persisting: 生成回答
>     message_persisting --> completed: 保存 assistant message
>
>     waiting_user_clarification --> [*]: 暂停等待下一条用户消息
>     completed --> [*]
>     rejected --> [*]
>     failed --> [*]
> ```
>
>
>
> ### 数据库
> 在整个agent运行过程中涉及以下几个数据表
>
> | 名称                             | 作用                                                                                                                     |
> | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
> | 会话管理                           |                                                                                                                        |
> | #conversation_containers 会话容器表 | 用于记录会话容器，根据channel_type + user_id + conversation_id，对于Web页面一个新的聊天就是一个新的conversation_id，对于钉钉同一个聊天框就是同一个conversation_id； |
> | #conversation_instances 会话示例表  | 用于管理一个会话容器下激活的会话实例，一种容器下仅能存在一个激活的会话实例                                                                                  |
> | #conversation_messages 会话消息表   | 用于记录会话实例中涉及的会话消息，消息不仅仅包括用户的问题还包括LLM的返回答案，工具调用后的结果输出                                                                    |
> | 任务管理                           |                                                                                                                        |
> | #agent_task                    |                                                                                                                        |
> | #agent_event                   |                                                                                                                        |
> | #agent_run                     |                                                                                                                        |
>
> ## 重要的输入输出和生产物
>
> |                                                                                          |                   | 结构化生产物                                                                                     |
> | ---------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------ |
> | [[#网关层 adapters]]                                                                        | 用户自然语言输入          | #AgentRequest                                                                              |
> | [[#会话管理 orchestrator]]                                                                   | 用户自然语言输入+历史上下文    | #ContextEnvelope                                                                           |
> | [[#利用大语言模型的编排与构建 `LLM Orchestrator & Extractor\|LLM编排与抽取层 LLM orchestrator & Extractor]] |                   | #ContextEnvelope + #系统提示词 + #用户提示词 + #工具提示词 + #ContextTool = #自然语言的prompt ； #ContextIntent |
> | [[#规划层 Planner]]                                                                         | #planInputContext | #planOutputContext                                                                         |
> | [[#工具网关`Tools Gateway`]]                                                                 | #ContextTool      |                                                                                            |
> | 答案生成 `Answer Generator`                                                                  | 自然语言输出            |                                                                                            |
> | [[#消息服务层 Message Service]]                                                               |                   | #ConversationMessageInput                                                                  |
>
>
>
> ``` mermaid
> flowchart TD
>     A[各平台用户消息] --> B[Adapter 层]
>     B --> C[Normalize 标准化为 AgentRequest]
>     C --> D[MessageService 保存 user message]
>
>     D --> E[Orchestrator]
>     E --> F[ContextBuilder 构建 ContextEnvelope]
>     F --> G[PromptBuilder 构建 Prompt]
>
>     G --> H[LLM Decision Extractor]
>     H --> I{Planner 判断 AgentDecision}
>
>     I -->|clarification| J[ClarificationRequest]
>     I -->|tool_call| K[ToolCallPlan]
>     I -->|final_answer| L[FinalAnswerDraft]
>
>      K --> M[ToolExecutor]
>     M --> N[Tools Gateway]
>     N --> O[ToolResultNormalizer]
>     O --> P[MessageService 保存 tool message / observation]
>     P --> E
>
>     J --> Q[MessageService 保存 assistant message]
>     L --> Q
>
>     Q --> R[Adapter 渲染并输出给用户]
> ```
> - 目前的工具比如日志、手术、故障码、知识库 都有独立的存储表，因此不需要额外把分析的内容存储下来
> - 结构数据按照 [[多轮会话涉及的结构化数据]]
> ## 网关层 `adapters`
> - 用于渠道接入，将各平台的信息都转化为结构化数据，产出标准 [[多轮会话涉及的结构化数据#Agent网关层| #AgentRequest ]] ，
> - [[多轮会话涉及的结构化数据#钉钉返回的原生结构化数据|钉钉的原生返回值]]，接入钉钉机器人，需要将原生返回值映射到标准化的 [[多轮会话涉及的结构化数据#Agent网关层| #AgentRequest ]]
> - [[多轮会话涉及的结构化数据#Agent网关层| #AgentRequest ]] 标准化的数据 映射到 [[多轮会话涉及的结构化数据#写入消息的中间映射层| #ConversationMessageInput]] 存入 #conversation_messages 表；
> - 对于原生的Web端的 #AgentRequest 结构化数据中的部分字段定义
> 	- message_id使用 ULID 生成：*ULID是前 10 位字符：时间部分（毫秒时间戳编码） 后 16 位字符：随机部分（高熵随机）*；每一个消息固定一个ID；
> 	- request_id使用 UUIDv4生成，一次http请求一个ID，多次请求可以是一个message_id，因为消息可以重发，就产生多次请求，但内容是同一个id；*UUIDv4 是一种通用唯一标识符格式（128位），基于随机数生成。常见形态：xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx（36字符，含连字符）。*
> 	- traced_id一条业务链路的追踪ID（用于全链路日志排障）使用 UUIDv4生成；
> - 非原生的消息使用平台传入的ID，==是否需要考虑限制和约束==；
> - 这一层只是做消息的接收；
>
> ## 会话管理 `orchestrator`
>
> - adapter层接入的是消息，当触发了 #AgentRequest 请求后，开始构建会话，
> - 三层架构：会话容器(Container) -> 会话实例(Instance) -> 消息(Message)。
> 	- Adapter 只负责把平台消息标准化为 #AgentRequest ，会话归属与切分在统一会话层处理。
> 	- Web 与或其他平台使用同一规则：container_key 稳定归属，instance 负责当前会话上下文轮次。
> 	- 会话切分统一触发：新建会话、达到 20 轮、空闲超过 30 分钟、token超过阈值；
> - 标识规则：
> 	- container_key = channel_type + user_id + conversation_id，通过此key字段可以确定会话容器的归属，没有就新建
> 		- 其中conversation_id 存 adapter 原始值（钉钉来自平台，Web 由新建会话生成）
> 			- Web（原生）新建一次对话 -> 新的 conversation_id，同一对话内多轮消息 -> 复用同一个 conversation_id
> 			- 钉钉一般用钉钉回调里的 conversationId（群聊/单聊会话标识），同一个聊天窗口（同一会话）消息通常复用该 ID，换群/换单聊对象/新会话空间 -> conversation_id 变化
> 		- container_key 来定位 #conversation_containers ，通过container_id定位到目前激活的实例 #conversation_instances ，一个会话容器中只存在一个激活的会话实例，没有就新建，以此可以定位到对应的 #conversation_messages 实例和消息是一对多的关系；
> - 数据模型：
>       - conversation_container：归属元数据（平台/用户/conversation_id/container_key）
>       - conversation_instance：会话状态（active/archived、turn_count、last_message_at、version
>       - conversation_message：消息事件，需要支持附件，可以先预留（role/content/payload/requestId/messageId/traceId）
>   - 会话层的核心流程：
>       - 入站消息 -> adapter 标准化，agentRequest -> 定位容器 -> 选 active 实例（必要时新建 -> 构建上下文（最近窗口）-> 写消息
>   - 幂等与并发：
>       - 消息的幂等键：channel_type + user_id + conversation_id + message_id
>       - 队列按 conversation_instances.id 分区串行消费（实例内串行，实例间并行）
>       - 队列是使用redis，专用的会话队队
> - 会话构建， 收到 #AgentRequest 请求后，通过container_key来确定会话容器并找到激活中的会话实列若无激活中的会话实例则新建，根据实例可以查询到该实例下的历史消息 #conversation_messages ，由 #AgentRequest 和历史消息构建 [[多轮会话涉及的结构化数据#^d1e9a8| #ContextEnvelope]] -> 给到意图识别层；
> - 这里的 #ContextIntent 是不是只应该包含以下这些内容：用户本轮的问题、历史会话的上下文、已经明确的信息；
> 	- 对于 #contextenvelope 定义与解释
> 		-  #rawText 记录的是当前的问题，完整记录用户当前的问题；
> 		- #fileIds 是用户本轮或历史上下文中上传/引用的附件 ID 列表
> 		- #historySummary  包含三个字段，lastTool上一轮使用的工具、lastResultBrief上一轮的结果，通过意图识别时同步通过LLM总结；lastIntent是上一轮的意图，这些都是通过LLM返回结果才能获得的；
> 		- #recentTurns 从该会话中获取前X轮对话的问题、回答、意图识别的结果，其中role定义为三类是用户问题user、Intent & Fact Extractor 结果intent、LLM的回答assistant
> 		- text内填写对应的内容，完整填写不需要总结；
> 		- turn填写轮次，上X轮=X，上一轮=1，目前可以按照X=2实现；
> 		- #confirmedSlots 这一步部分也是根据LLM获得的，
> 		- #contextVersion 版本号，用于记录 #contextenvelope 的版本变化
> - 输入给LLM做意图识别前需要把结构化的 #contextenvelope 转化为自然语言的prompt，这一步可能是拼接的，然后再输出到LLM，但需要保证返回的是结构化数据
>
> ## 利用大语言模型的编排与构建 `LLM Orchestrator & Extractor`
> - 对于提示词构建应该分为几个部分， #contextenvelope 主要用来管理用户的会话历史上下文， #contextTool 主要用来构建工具部分的prompt；
> - 通过 #contextenvelope 转化为自然语言的prompt[^2]，提示词需要包含system、user、tool、memory这几部分
> 	- system包含定义agent的形式，需要解决什么问题，限制LLM的返回的结构化输出的内容和填写规则；
> 	- user部分包含用户的输入和上下文；
> 	- tool部分包含可以使用的现有工具与摘要；
> 	- memory暂时未填写；
> - prompt根据系统语言区分中文和英文；
> - prompt按照配置的方式实现，prompt调用 #LLM 得到意图和事实澄清的结果，规范 #LLM 填写一个结构化的数据 [[多轮会话涉及的结构化数据#意图识别结果| #ContexIntent]]，意图识别的结果需要转化映射到 [[多轮会话涉及的结构化数据#写入消息的中间映射层| #ConversationMessageInput]] 做标准化，然后通过message service存入 #conversation_messages 表，这部分仅用于记录原生的 #LLM 的返回内容；以role = assistant 写入数据表
>
> ## 工具网关`Tools Gateway`
>
>
>
> ``` mermaid
> flowchart TD
>   subgraph Planner侧
>     P[Planner 输出 call_tool<br/>toolName + arguments 草稿]
>   end
>
>   subgraph 工具网关编排
>     G[承接调用意图<br/>invokeByPlan]
>     R[按 toolName 加载 Registry<br/>解析契约与 HTTP 执行配置]
>     V{参数校验<br/>inputContract}
>     G --> R --> V
>   end
>
>   subgraph HTTP执行路径
>     B[组装 HTTP 请求<br/>method / url / headers / body 映射]
>     H[发起调用<br/>超时 · TLS · 可选重试]
>     Q{HTTP 结果}
>     B --> H --> Q
>   end
>
>   subgraph 结果收敛
>     M[响应体解析<br/>映射为领域对象 + 展示文案]
>     N[ToolResult 标准化<br/>success / empty / failed]
>   end
>
>   subgraph 上游会话
>     U[消息服务 / 会话持久化<br/>多轮上下文]
>   end
>
>   P --> G
>   V -->|不通过| N
>   V -->|通过| B
>   Q -->|2xx 且契约匹配| M --> N
>   Q -->|2xx 无有效数据| N
>   Q -->|4xx / 业务错误体| N
>   Q -->|超时 · 网络 · 5xx| N
>   N --> U
> ```
> 工具层分为工具注册（给人/给 LLM 读的摘要 + 给机器读的契约 + 权限元数据）、工具网关用于承接 Planner，编排校验、执行、结果标准化并交回上层消息流程。
> - 工具注册，以标准的结构化数据的形式进行工具注册
> -
> -
> -
> - ，工具注册表包含1.构建llm工具列表的相关字段，2.规范约定输入的部分，3.规范约定输出的部分，4.执行层面的规则，5.权限相关的约定
>
> - 每一个工具需要定义，工具的注册必须包含以下内容，工具注册包含的工具完整的内容，但不同层级使用时获取其不同的部分，比如构建工具prompt时，仅仅工具的描述、什么情况下适合使用这个工具，`description` 的字段和工具的名称 `toolname`；
> 	- 工具的名称 `toolname` 字段
> 	- 与该工具相关联的意图 `intentBindings`，一个工具可以关联多个意图
> 	- 工具的描述、什么情况下适合使用这个工具，`description` 字段
> 	- 工具需要的参数规则 `inputContract` ，通过`requiredSlots——不可或缺的参数` `anyofRequired——该组所需要的输入参数，该组下必须包含的参数` `optionalSlots——可以选择的参数`, `properties` 字段用来规范每个参数的类型；
> 	- ```  json
> 		"inputContract": {
> 			/*必须所需要输入参数*/
> 		    "requiredSlots": [],
> 	        /*该组所需要输入参数，两者包含任意一个*/
> 	        "anyOfRequired": [["errorCode","keywords"]],
> 	        "optionalSlots": [""],
> 	        "defaultable": {
> 	          "language": "zh-CN"
> 	        },
> 	        "properties": {
> 	          "errorCode": {
> 			    "type": "string",
> 				"description": "故障码，格式如 0X010A",
> 				"pattern": "^0X[0-9A-F]{4}[A-E]$"
> 	          },
> 	          "keywords": {
> 	            "type": "string",
>                 "description": "关键词"
> 	          },
>               "language": {
> 		        "type": "string",
>                 "enum": ["zh-CN", "en-US"]
> 	          }
> 	        }
> 	    }
>        ```
> 	- 参数缺少时需要返回追问内容，应该是针对必要参数的
> 	- ``` json
> 		  "missingSlotQuestions": {
> 	          "errorCode": "请提供需要查询的故障码，例如 0X010A。",
> 	          "keywords": "请提供需要查询的故障码涉及的关键词。"
>           }
> 	    ```
> 	- 数据校验与规范通过
> 	- 工具调用时的使用的数据源记录，使用 `evidence` 字段，异常返回值`error` 字段，
> 	- 工具调用使用的模式，具体的工具路径 `execution`
> 	- 工具的权限、风险管理 `security`
>
> ``` json
> {
>   "registryVersion": "v1",
>   "tools": [
>     {
>       "toolName": "error_code_lookup",
>       "displayName": "故障码查询",
>       "enabled": true,
>       "intentBindings": [
>         "error_code_lookup"
>       ],
>
>       "description": "根据故障码查询故障说明、参数含义、检查方法、处理建议。",
>
>       "inputContract": {
>         "type": "object",
>         "requiredSlots": [],
>         "anyOfRequired": [["errorCode","keywords"]],
>         "optionalSlots": ["language"],
>         "defaultable": {
>           "language": "zh-CN"
>         },
>       "contextFillable": ["language"],
>         "properties": {
>           "errorCode": {
>             "type": "string",
>             "description": "故障码，格式如 0X010A",
>             "pattern": "^0X[0-9A-F]{4}[A-E]$"
>           },
>           "keywords": {
>             "type": "string",
>             "description": "关键词"
>           },
>            "language": {
>             "type": "string",
>             "enum": ["zh-CN", "en-US"]
>           }
>         }
>       },
>
>      "outputContract": {
>         "type": "object",
>         "additionalProperties": false,
>         "required": ["status", "evidence","data", "error"],
>         "properties": {
>           "status": {
>             "type": "string",
>             "enum": ["success", "empty", "failed"]
>           },
>
>         "data": {
>            "oneOf": [
> 	          {
> 	            "type": "object",
> 	            "additionalProperties": false,
> 	            "properties": {
> 	              "subsystem": { "type": "string" },
> 	              "code": { "type": "string" },
> 	              "shortMessage": { "type": "string" },
> 	              "userHint": { "type": "string" },
> 	              "operation": { "type": "string" },
> 	              "params": {
> 	                "type": "object",
> 	                 "properties": {
> 	                  "param1": { "type": "string" },
> 	                  "param2": { "type": "string" },
> 	                  "param3": { "type": "string" },
> 	                  "param4": { "type": "string" }
> 	                }
> 	              },
> 	              "detail": { "type": "string" },
> 	              "method": { "type": "string" },
> 	              "techSolution": { "type": "string" },
> 	              "category": { "type": "string" }
> 	            }
>               },
>               { "type": "null" }
>             ]
>         },
>         "evidence": {
>             "type": "array",
>             "items": {
>               "type": "object",
>               "properties": {
>                 "source": { "type": "string" },
>                 "recordId": { "type": "string" }
>               }
>             }
>           },
>         "error": {
>             "type": ["object", "null"],
>             "properties": {
>               "code": { "type": "string" },
>               "message": { "type": "string" }
>             }
>           }
>         }
>       },
>       "execution": {
>         "mode": "sync",
>         "handler": "ErrorCodeLookupTool",
>         "timeoutMs": 5000,
>         "retryable": false
>       },
>
>       "security": {
>         "riskLevel": "low",
>         "requiredPermissions": ["error_code:read"],
>         "audit": true
>       }
>     }
>   ]
> }
> ```
> - 在构建工具的prompt时，
> ## 规划层 Planner
> - 需要根据 #ContextIntent 、上下文、工具权限、整体策略构建 #planInputContext
> 	- 其中 requestMate 需要根据会话确定traceId、requestId、sessionId、turnId；
> 	- contextIntent 根据 校验过后的内容 直接映射；
> 	- contextSummary 根据本次会话构建时的 #contextenvelope 一一映射；
> 	- availableTools 里放“已注册工具 + 该工具所需权限/约束”；
> 		- name工具名称、enabled是否启用、requiredPermission需要的权限、allowed（基于当前用户权限计算）
> 		- requiredSlots 需要的输入参数，不同的工具需要有不同的输入内容；
> 		- runtimeState 运行状态字段
> 			- userPermissions 来自鉴权结果；再按工具相关权限做裁剪
> 			-  remainingCalls 工具调用预算剩余次数
> 			-  resetAt 限流/配额窗口重置时间
> 		- policy字段
> 			- maxSteps单次计划最多允许多少个步骤。
> 			- maxToolCalls单次计划最多允许调用多少次工具。
> 			- timeoutBudgetMs单次计划可消耗的总时间预算（毫秒），超出就降级。
> 			- clarifyRoundLimit最多允许连续追问用户几轮，超过后应改为其他处理（如给保守答复或结束本轮）。
> ## 消息服务层 Message Service
> - 消息层存入消息表时需要标准化数据结构 #ConversationMessageInput
> 	- 其中role用来区分消息的来源，仅有 user、assistant、tool、system，user是用户的消息，assistant是LLM返回的消息，tool是使用工具的结果，system是系统返回的消息可以用来处理异常和预设命令；
> 	- message type用来区分消息类型，比如assistant中的`LLM Orchestrator & Extractor`的返回值属于intent_result，tool返回的是tool_result，用户的纯文字输入时text，如果带有附件的输入是mixed
> 	- adapters 层收到的用户消息，需要转化为 #AgentRequest , #AgentRequest 映射为 #ConversationMessageInput 再存入消息数据表；
>

</details>

<details>
<summary>v0.2.1.md（原文件第 397–712 行）</summary>

来源：[v0.2.1.md](../v0.2.1.md)

> # [[Agent]]
>
> 第一个目标是：
> 网关层
> 	- 接收消息
> 会话管理层
> 	- 结构清晰，会话表，会话实例，会话消息
> 	- 会话构建但不组织历史上下文仅单次消息
> 	- 不生成task
> agentRuntime(提示词组合->调用大模型->返回答案->规划->返回答案)
> 	- 其中提示词=用户的问题，无工具提示词，直接返回答案，规划层仅直接回答一条路径，生成答案返回对应的消息入口；
> 网关层
> 	- 回复消息
>
> 先定义用户场景
>
> 帮我看一下这个日志-上传日志文件
> 有什么报错吗-
> 5.4号有没有020a的故障
> 有没有脚踏中断的记录
> 上传日志，然后再查日志，会是什么问题 检索规定范围内的日志 附近
>
> 模拟器怎么登入
> 模拟器黑屏什么情况
> 模拟器三维效果不好是什么问题
> 查阅故障案例 查一下sop 发送sop 附件
>
> 能不能帮我记录一下这个问题
> 写一下24xiao shi报告
> 故障现象 原因分析 临时措施 长期措施 支持附件
>
> 这个是什么故障
> 什么故障提示信息是
> 查故障码 查排出方案 检测方案 ocr
>
>
>
> 钉钉消息
>
>
>
>
>
>
> - 目的是所有人拥有相同的故障排查，日志分析能力，也作为一个agent搭建的学习与尝试；
> - 日常工作中会有很多同事有查询故障码，故障排查，收集反馈问题，日志分析、手术数据统计等需求，其中日志分析、故障码查询、手术数据分析是logtool已经具备的能力；怎么能让用户更新加顺畅的使用这种能力，使用自然语言就使用这种能力，是不是可以形成一个agent
>
>
> - agent应该支持多轮对话，不是简单的意图识别+结果展示；agent应该根据用户的问题自主决定是否调用工具获取更准确的内部信息还是需要让用户澄清事实，或者在信息足够的情况下能够回答用户的问题，提供故障排查的指导意见；
> - 开发调试过程中原”智能搜索“功能先不修改，agent测试在测试-agent测试tab页面
> - agent应该是可以独立部署在docker-compose内的相对独立的服务；
> ## 整体设计
>
> 整体上分为以下几个层级：
>
> | 名称                                                                                       | 作用                                                                                                                                                            |
> | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
> | [[#网关层 adapters]]                                                                        | 支持多平台接入，第一个阶段是钉钉机器人和自身web端，用户第一次提问、后续问题的澄清、追问、答案的回复都是通过这一层作为输入输出的。 #AgentRequest                                                                              |
> | [[#会话管理 orchestrator]]                                                                   | 会话管理，开启任务管理，当有 #AgentRequest 请求时就会 构建 #ContextEnvelope 并同时开始 开始管理agent_task                                                                                   |
> | 运行时AgentRuntime                                                                          | 驱动状态机运行                                                                                                                                                       |
> | [[#利用大语言模型的编排与构建 `LLM Orchestrator & Extractor\|LLM编排与抽取层 LLM orchestrator & Extractor]] | 这一层主要是把会话构建后的结构化数据 #ContextEnvelope 转换为自然语言的prompt喂给 #LLM ，引导 #LLM 返回固定格式的结构化输出的内容 #ContextIntent ；目的是让 #LLM 理解用户的问题并且结合上下文给出意见，prompt需要分为system、user、tool几部分 |
> | [[#规划层 Planner]]                                                                         | 通过 #LLM 的返回内容，结合工具可用性、用户权限、策略等信息构建完整的规划输入，根据规则确定下一步的执行路径，构建一个结构化的输出；                                                                                          |
> | [[#工具网关`Tools Gateway`]]                                                                 | 统一工具网关，工具注册，执行工具层                                                                                                                                             |
> | 答案生成 `Answer Generator`                                                                  | 基于结果生成回答、追问或排查路径                                                                                                                                              |
> | [[#消息服务层 Message Service]]                                                               | 跨层契约定义，每一个层级的数据都需要是结构化的数据，将外部的消息通过统一的结构存入消息表；                                                                                                                 |
> 从架构设计上agent分为以下几个层级：
> ``` mermaid
> flowchart TD
>     %% ========== 外部入口 ==========
>     subgraph A[网关层 Adapters]
>         A1[Web Adapter]
>         A2[钉钉 Adapter]
>     end
>
>     %% ========== 消息层 ==========
>     subgraph B[MessageService 消息服务]
>         B1[标准化外部消息]
>         B2[保存 user / assistant / tool message]
>         B3[生成 AgentRequest]
>     end
>
>    %% ========== Agent Runtime ==========
>     subgraph C[AgentRuntime 状态机调度器]
>         C1[创建或恢复 agent_task]
>         C2[创建 agent_run]
>         C3[推进状态机]
>         C4[写入 agent_event]
>     end
>
>     %% ========== Agent 执行层 ==========
>     subgraph D[Agent 执行层]
>         D1[ContextBuilder<br/>构建 ContextEnvelope]
>         D2[LLM Orchestrator & Extractor<br/>生成 ContextIntent]
>         D3[Planner<br/>生成 Plan]
>         D4[Tools Gateway<br/>工具注册 / 工具定义 / 工具执行]
>         D5[Answer Generator<br/>生成追问 / 回答 / 排查路径]
>     end
>
>     %% ========== 数据层 ==========
>     subgraph E[数据层]
>         E1[(conversation_container)]
>         E2[(conversation_instances)]
>         E3[(messages)]
>         E4[(agent_task)]
>         E5[(agent_run)]
>         E6[(agent_event)]
>     end
>
>     A --> B
>     B --> C
>     C --> D1
>     C --> D2
>     C --> D3
>     C --> D4
>     C --> D5
>
>     B --> E1
>     B --> E2
>     B --> E3
>
>     C --> E4
>     C --> E5
>     C --> E6
>
>     D4 --> B
>
>     D5 --> B
>     B --> A
> ```
>
> ### [[状态机与Runtime]]
> 对于整个Agent的运转AgentRuntime 是 Agent 的执行引擎；状态机是流程规则；业务状态另存，业务能力外包给模块；
> 状态机：现状、条件（事件）、动作、次状，状态机定义的是当前是什么状态，满足某事件或某条件后会执行某个动作或发生状态变化；
> 设计原则：
> - 状态机和运行时需要分离
> - 状态机的定义清晰，先输出一个
>
> ### 数据库
> 在整个agent运行过程中涉及以下几个数据表
>
> | 名称                             | 作用                                                                                                                     |
> | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
> | 会话管理                           |                                                                                                                        |
> | #conversation_containers 会话容器表 | 用于记录会话容器，根据channel_type + user_id + conversation_id，对于Web页面一个新的聊天就是一个新的conversation_id，对于钉钉同一个聊天框就是同一个conversation_id； |
> | #conversation_instances 会话示例表  | 用于管理一个会话容器下激活的会话实例，一种容器下仅能存在一个激活的会话实例                                                                                  |
> | #conversation_messages 会话消息表   | 用于记录会话实例中涉及的会话消息，消息不仅仅包括用户的问题还包括LLM的返回答案，工具调用后的结果输出                                                                    |
> | 任务管理                           |                                                                                                                        |
> | #agent_task                    |                                                                                                                        |
> | #agent_event                   |                                                                                                                        |
> | #agent_run                     |                                                                                                                        |
>
> ## 重要的输入输出和生产物
>
> |                                                                                          |                   | 结构化生产物                                                                                     |
> | ---------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------ |
> | [[#网关层 adapters]]                                                                        | 用户自然语言输入          | #AgentRequest                                                                              |
> | [[#会话管理 orchestrator]]                                                                   | 用户自然语言输入+历史上下文    | #ContextEnvelope                                                                           |
> | [[#利用大语言模型的编排与构建 `LLM Orchestrator & Extractor\|LLM编排与抽取层 LLM orchestrator & Extractor]] |                   | #ContextEnvelope + #系统提示词 + #用户提示词 + #工具提示词 + #ContextTool = #自然语言的prompt ； #ContextIntent |
> | [[#规划层 Planner]]                                                                         | #planInputContext | #planOutputContext                                                                         |
> | [[#工具网关`Tools Gateway`]]                                                                 | #ContextTool      |                                                                                            |
> | 答案生成 `Answer Generator`                                                                  | 自然语言输出            |                                                                                            |
> | [[#消息服务层 Message Service]]                                                               |                   | #ConversationMessageInput                                                                  |
>
>
>
> ``` mermaid
> flowchart TD
>     A[各平台用户消息] --> B[Adapter 层]
>     B --> C[Normalize 标准化为 AgentRequest]
>     C --> D[MessageService 保存 user message]
>
>     D --> E[Orchestrator]
>     E --> F[ContextBuilder 构建 ContextEnvelope]
>     F --> G[PromptBuilder 构建 Prompt]
>
>     G --> H[LLM Decision Extractor]
>     H --> I{Planner 判断 AgentDecision}
>
>     I -->|clarification| J[ClarificationRequest]
>     I -->|tool_call| K[ToolCallPlan]
>     I -->|final_answer| L[FinalAnswerDraft]
>
>      K --> M[ToolExecutor]
>     M --> N[Tools Gateway]
>     N --> O[ToolResultNormalizer]
>     O --> P[MessageService 保存 tool message / observation]
>     P --> E
>
>     J --> Q[MessageService 保存 assistant message]
>     L --> Q
>
>     Q --> R[Adapter 渲染并输出给用户]
> ```
> - 目前的工具比如日志、手术、故障码、知识库 都有独立的存储表，因此不需要额外把分析的内容存储下来
> - 结构数据按照 [[多轮会话涉及的结构化数据]]
> 对于用户问题中包含完整故障码时，优先用规则识别，填入confirmedSlots.errorcode，但前缀不需要再解析后填入confirmedSlots.component，规则参考故障码查询，需要支持完整故障码或者仅有故障类型的情况，同时需要避免在planner中调用工具时对于输入参数的归一化处理给处理掉，归一化处理也需要能够保持完整故障码或仅有故障类型
>
> 识别前缀然后填入confirmedSlots.component
> 需要先做一下处理参考  1. 先识别故障码（完整码 + 类型码）
>
>   - extractFaultCodesFromText。
>   - 位置：backend/src/services/faultCodeExtractionService.js
>
>   2. 完整码优先走 searchErrorCodesUnified(..., preview:1)
>
>   - 得到 faultCodesPreview.explanation（带完整码前缀语义渲染）。
>   - 位置：backend/src/controllers/smartSearchController.js:1300，并且把故障码的解析合并到用户的提问中，以便故障码的解析准确，以“{故障码}：{解释}”方式加在用户的提问后面；
>
>
> ## 会话管理 `orchestrator`
>
> -
>
> ## 利用大语言模型的编排与构建 `LLM Orchestrator & Extractor`
> - 对于提示词构建应该分为几个部分， #contextenvelope 主要用来管理用户的会话历史上下文， #contextTool 主要用来构建工具部分的prompt；
> - 通过 #contextenvelope 转化为自然语言的prompt[^2]，提示词需要包含system、user、tool、memory这几部分
> 	- system包含定义agent的形式，需要解决什么问题，限制LLM的返回的结构化输出的内容和填写规则；
> 	- user部分包含用户的输入和上下文；
> 	- tool部分包含可以使用的现有工具与摘要；
> 	- memory暂时未填写；
> - prompt根据系统语言区分中文和英文；
> - prompt按照配置的方式实现，prompt调用 #LLM 得到意图和事实澄清的结果，规范 #LLM 填写一个结构化的数据 [[多轮会话涉及的结构化数据#意图识别结果| #ContexIntent]]，意图识别的结果需要转化映射到 [[多轮会话涉及的结构化数据#写入消息的中间映射层| #ConversationMessageInput]] 做标准化，然后通过message service存入 #conversation_messages 表，这部分仅用于记录原生的 #LLM 的返回内容；以role = assistant 写入数据表
>
> ## 工具网关`Tools Gateway`
>
> - 整体上：**声明 → 加载 → 教模型认识工具 → 校验入参 → 网关编排 →（HTTP 或进程内）执行**，上层 Planner 只产出「是否调用、调用谁、参数草稿」，不穿透到具体存储细节。
> 	- 工具声明注册用[[工具注册标准模板（Registry）]]描述工具名称、启用开关、`inputContract、outputContract、llmSummary、权限与安全元数据` 作为工具能力的唯一声明来源；
> 	- 加载与解析，读取 `registry/v1/index.json` 及下属工具文件，归一化槽位字段（`requiredSlots` / `anyOfRequired` / `optionalSlots`），构建按名索引与 intent → 规范名的映射。
> 	- 意图 Prompt 绑定，将当前启用工具折叠为意图模型的可读说明（**`description`、槽位、`properties`**）；**不包含** `llmSummary.whenToUse`（快捷命令另行用于预处理）；约束 LLM 输出的 `toolName` 落在合法集合内。
> 	-  参数校验，在执行前依据 registry 的 `inputContract` 校验必填与 `anyOfRequired`、注入 `defaultable`、校验 `enum`/`pattern`，非法输入在进入 Handler 前即失败并带上明确错误码。
> 	- 工具网关，承接 Planner 的 `call_tool` 决策（`invokeByPlan`），串联校验、执行适配（进程内 Handler **或** HTTP 客户端）、异常与超时处理，并把输出规范为 `ToolResult` 矩阵与调试元数据。
> 	- 执行适配，进程内：直接调本仓库服务层；HTTP：按 Registry 中的端点与映射构造请求、解析响应；二者都对网关暴露相同的「原始返回值」形态，不直连会话状态机
> - 在构建工具的prompt时，首先通过index索引文件，建立获取对应的工具注册表，形成prompt
> -
> ```
>   你不能直接调用工具，只能判断是否需要调用工具，并补充调用时需要的输入参数，输入参数的规则
> 	- `requiredSlots` 每项必填；空数组表示无单独必填；
> 	- `optionalSlots` 可选择的输入参数，非必须
> 	- `anyOfRequired` 每组至少填其中一个槽位即通过校验，使用`，`分割"slotA", "slotB"
> 	- `properties`  配置了 enum → 取值必须在枚举里，配置了 pattern → 必须匹配该正则，没有填或为空的参数不会走这一段，string → 取值可以为字符串；
> 	  可以使用的工工具：
> 	  {toolName}，用途：{description}
> 		{
>
> 		"requiredSlots": [],
>         "optionalSlots": [],
>         "anyOfRequired": [],
>         "missingSlotQuestions"
>         "properties": {}
>         }
> ```
>
>
> ## 规划层 Planner
> - 需要根据 #ContextIntent 、上下文、工具权限、整体策略构建 #planInputContext
> 	- 其中 requestMate 需要根据会话确定traceId、requestId、sessionId、turnId；
> 	- contextIntent 根据 校验过后的内容 直接映射；
> 	- contextSummary 根据本次会话构建时的 #contextenvelope 一一映射；
> 	- availableTools 里放“已注册工具 + 该工具所需权限/约束”；
> 		- name工具名称、enabled是否启用、requiredPermission需要的权限、allowed（基于当前用户权限计算）
> 		- requiredSlots 需要的输入参数，不同的工具需要有不同的输入内容；
> 		- runtimeState 运行状态字段
> 			- userPermissions 来自鉴权结果；再按工具相关权限做裁剪
> 			-  remainingCalls 工具调用预算剩余次数
> 			-  resetAt 限流/配额窗口重置时间
> 		- policy字段
> 			- maxSteps单次计划最多允许多少个步骤。
> 			- maxToolCalls单次计划最多允许调用多少次工具。
> 			- timeoutBudgetMs单次计划可消耗的总时间预算（毫秒），超出就降级。
> 			- clarifyRoundLimit最多允许连续追问用户几轮，超过后应改为其他处理（如给保守答复或结束本轮）。
>
>
>
> ## 调试
> 在agent测试页面不在显示调试数据，只在agent-debug 记录的调试信息按照以下需求
> - 每一轮会话开始时，打印一次系统提示词system、用户提示词user、工具提示词tool、记忆提示词，有使用注入方式遇到无内容填充null；
> 需要记录user的问题、
> - 用户的问题包含：当前的问题：ContextEnvelope.currentInput.rawtext; 是否包含附件通过attachments字段判断是否有附件，只需要显示 是或否；历史对话总结：ContextEnvelope.historyContext，最近轮次的内容ContextEnvelope.recentTurns；已经确认的内容ContextEnvelope.confirmedSlots
> - LLM回答的包含：识别到的意图：intent，下一步行为：nextAction.type和对应的提示信息：nextAction.type，回答内容：answerDraft
> - 工具执行完成后的内容：结果状态：status，内容：data；
> - 系统返回的错误和异常；
> - 增量记录，按照消息触发逐条记录，而不是按照会话把会话内容全记录；
>
>
> ## 工具注册
>
> [[工具注册标准模板（Registry）]]
> ### 故障码检索
> - 支持完整故障码检索，完整故障码是 1XY010A这种形式，优先通过前缀匹配拼接出完整故障码的子系统号、臂号、关节号，拼接逻辑参考故障码释义中的方式；
> - 支持故障码类型的短码，类似0X010A/010A这种形式，如果是短码需要用户确认子系统号；
> - 支持关键词搜索，不超过20个字，召回返回最多10个
> - handler（errorCodeLookupHandler）里的文本是它自己拼出来的，分 3 种：
>   • 无结果：t('errorCodeLookup.notFound')
>   • 单条命中：toLookupText(...) 生成一段说明，内容会包含，
>     • foundPrefix（查询到的故障码）
>     • hintInfo（前缀+userHint+operation），前缀+给用户的提示信息+操作信息
>     • paramMeaning（param1~4），参数解释
>     • detail / detectLogic / techSolution / category（有值才拼），详细信息，检测方法，排查方案，故障类型
>   • 多条命中：buildLookupTextMulti(...) 生成“命中多条”的列表（按 subsystem + code），并且和单条命中一致，返回
>     • foundPrefix（查询到的故障码）
>     • hintInfo（前缀+userHint+operation），给用户的提示信息+操作信息
>     • paramMeaning（param1~4），参数解释
>     • detail / detectLogic / techSolution / category（有值才拼），详细信息，检测方法，排查方案，故障类型
>
>
> ### 需求
>
> > [!NOTE]
> > - Q：142020A是什么故障呢；？
> > - A：142020A是期望位置偏差故障，可能是关节受阻了，臂打架的时候会容易触发报错；
> > - Q：那你分析一下这个日志，看看什么情况下触发了020A，为什么还解除不掉呢；
> > - 下载日志，上传logtool用批量日志分析工具查看日志，先找到020A，然后看前后5分钟的日志，发现是器械插拔的时候报错的，解除不掉关机了；之前有个bug是内窥镜转接座拔下会解除不掉；
> > - A：那输出一下24小时报告吧；
> > - Q：输出了一个PPT；
>
>

</details>


### 补充来源核对

根目录另有一份网关适配器文档，与 Agent 子目录版本并存；其中 Stream 单入口、禁用 Webhook 回退等要求需按实际入口核对，两份都保留供确认。

<details>
<summary>网关层adapters.md（原文件第 1–530 行）</summary>

来源：[网关层adapters.md](../网关层adapters.md)

>
> ## 总体
> 功能上是为了能收到应用内 Agent 会话、钉钉及其未来拓展的其他平台的消息，用于渠道接入，将各平台的信息都转化为结构化数据，产出标准 [[#MessageInput]]；该层级主要职责是 入站归一化、出站平台化：各平台原始消息 → `MessageInput` → 会话管理层、AgentRuntime处理 → `MessageOutput` → 各平台响应格式
>
> 第一节端仅实现两个平台的消息接入，平台接入通过不同的`Adapter`实现
> - 钉钉的消息已经测试过了，钉钉的原生消息见 [[#钉钉返回的原生结构化数据]]。接入钉钉机器人时，由 `dingtalkStreamAdapter` 映射为 [[#MessageInput]]；钉钉 Stream 入站时，`traceId`、`requestId`、`conversationId`、`message.externalMessageId` 以平台传入为主（映射见 [[#dingtalkStreamAdapter（钉钉 Stream）]]），缺失时后端兜底；
>
> - 应用内 Agent 会话（`channel.type = web`）由 LogTool 已登录用户在浏览器 Agent 对话页发起，经 `webAdapter` 映射为 [[#MessageInput]]；仅 `message.externalMessageId` 由前端生成；`traceId`、`requestId`、`conversationId` 由后端生成（详见 [[#ID 字段来源（分渠道）]]）；
> ```
> 首条消息：前端只传 externalMessageId + 消息内容 → 后端生成 traceId / requestId / conversationId
> 续聊：    前端传 externalMessageId + conversationId（来自上次响应）→ 后端仍新生成 traceId / requestId
> 重发：    同一 externalMessageId 再次请求 → 新 requestId，幂等由 message 维度保证
> ```
> ## 数据流
> ```
> 标准调用链（`adapterGatewayController`）：
> 	parseInbound → orchestrator.execute → renderOutbound
>
> 平台原始请求
>   → Adapter.parseInbound()     MessageInput（入站统一）
>   → Orchestrator.execute()     MessageOutput（中间统一）
>   → Adapter.renderOutbound()   平台 HTTP/消息响应
>
> 校验/系统异常 → Adapter.renderError() → 平台错误响应
> ```
> 现有的两个平台Adapter
> - 应用内Agent，type=web，通过`webAdapter`触发 `POST /api/agent/execute`
> - 钉钉，通过`dingtalkStreamAdapter`实现长连接订阅 `/v1.0/im/bot/messages/get``streamClient` 收到事件后调 Adapter 管线）
> ### 钉钉 Stream 单入口
>
> 生产环境**仅使用 Stream** 接收钉钉机器人消息，**不保留 HTTP Webhook 入站**作为兜底。
>
> | 场景 | 行为 |
> | --- | --- |
> | Stream 启动成功 | 正常走 `parseInbound → orchestrator.execute → renderOutbound`；出站 POST `sessionWebhook` |
> | Stream 未连接 / 断连 / 凭证缺失 | **直接失败**：记录 error 日志；不向 Webhook 降级；用户侧表现为消息无法处理或收到错误提示 |
> | 单条消息处理异常 | `renderError` → POST 错误文案到 `sessionWebhook`（如「处理失败: …」） |
>
> **与当前代码的差异**（重构前）：
>
> - `streamClient.js` 仍旁路 Adapter，直连 `orchestrator`；`POST /api/dingtalk/bot/webhook` 路由仍存在但**目标态移除**。
> - Phase 1 重构：Stream 收敛为 `dingtalk_stream` Adapter；删除 Webhook 入站路由及 `dingtalkWebhookAdapter`。
>
> ---
>
> ## MessageInput
>
> Adapter 入站归一化后的统一结构。
>
> > 注释约定：**必填** = 归一化后必须存在且非空；**可选** = 可省略；**条件必填** = 满足条件时必填。
> > ID 来源因渠道而异，见下表；`MessageInput` 结构统一，由 `parseInbound` 按渠道填值。
>
> ```json
> {
>   traceId,        // 必填，非空字符串。业务链路追踪 ID。应用内：后端生成 UUID v4[^1]（可读 header x-trace-id）；钉钉：平台/请求头，缺失时后端兜底
>   requestId,      // 必填，非空字符串。一次 HTTP 请求一个 ID，与 externalMessageId 不同（消息重发）。应用内：后端生成 UUID v4[^1]；钉钉：平台/请求头，缺失时后端兜底
>   user: {         // 必填，对象
>     id,           // 必填，非空字符串。应用内 Agent 会话为 logtool 账户 ID（鉴权用户）；钉钉 senderStaffId 映射
>     name?,        // 可选。应用内 Agent 会话为 logtool 账户名；钉钉 senderNick 映射
>     platformUserId?, // 可选。应用内 Agent 会话不填；钉钉 senderId 映射
>     corpId?,      // 可选。应用内 Agent 会话不填；钉钉 senderCorpId 映射
>     isAdmin?      // 可选。应用内 Agent 会话根据用户角色；钉钉 isAdmin 映射
>   },
>   channel: {      // 必填，对象
>     type,         // 必填。渠道类型：应用内 Agent 会话 web；外部 IM dingtalk|feishu|wecom；程序化 api
>     conversationType, // 必填。single|group；应用内 Agent 会话默认 single；钉钉 conversationType 映射（1→single，2→group）
>     conversationId,   // 必填（归一化后）。应用内：后端分配 ULID[^2]（新建入站可不传）；续聊前端传上次响应值；钉钉：conversationId 映射
>     threadId?,    // 条件必填。conversationType=group 时必填；应用内 single 可不填；钉钉 openThreadId 映射
>     robotCode?,   // 可选。应用内 Agent 会话不填；钉钉 robotCode 映射
>     replyWebhook?,    // 可选。应用内 Agent 会话不填；钉钉 sessionWebhook 映射（会话回复 webhook，临时有效）
>     replyWebhookExpiredAt? // 可选。应用内 Agent 会话不填；钉钉 sessionWebhookExpiredTime 映射（毫秒时间戳）
>   },
>   message: {      // 必填，对象
>     externalMessageId, // 必填，非空字符串。应用内：前端 ULID[^2]；钉钉：msgId 映射
>     type,         // 必填。归一化后消息类型；应用内 text / 带附件等；钉钉 msgtype 映射（含 richText）
>     text?,        // 条件必填。与 attachments 不能同时为空
>     contentRaw?,  // 可选。平台原生消息体（如钉钉 richText content）
>     attachments: [  // 必填，数组（可为空数组）。条件必填：当 text 为空时须至少有一项
>       {
>         fileId?,  // 可选
>         type,     // 必填。image|file|audio
>         name?,    // 可选
>         url?,     // 可选
>         mimeType? // 可选
>       }
>     ],
>     sentAt,       // 必填。毫秒时间戳；缺省 Date.now()
>     senderPlatform? // 可选。发送端平台标识；钉钉 senderPlatform 映射
>   },
>   context?,       // 可选。渠道扩展上下文（如 atBot、chatbotCorpId、source）
>   rawPayload?     // 可选。平台原始 payload 快照
> }
> ```
>
> *traceId*
> 业务链路追踪 ID，必填，非空字符串，应用内agentt：后端生成 UUID v4[^1]（可读 header x-trace-id）；钉钉：平台/请求头，缺失时后端兜底
> *requestId*
> 一次 HTTP 请求一个 ID 必填，非空字符串。一次 HTTP 请求一个 ID。应用内：后端生成 UUID v4[^1]；钉钉：平台/请求头，缺失时后端兜底
>
>
>
> 字段约束摘要：
>
> | 字段                                  |                 | 必填  | 应用内（`web`）                                               | 钉钉（`dingtalk`）      |
> | ----------------------------------- | --------------- | --- | -------------------------------------------------------- | ------------------- |
> | `traceId`                           | 业务链路追踪 id       | 是   | 后端生成                                                     | 平台/请求头，缺失兜底         |
> | `requestId`                         | 一次 HTTP 请求一个 id | 是   | 后端生成，一次 HTTP 请求一个 ID，与，请求可以重发但消息是同一条，相同externalMessageId | 平台/请求头，缺失兜底         |
> | `message.externalMessageId`         |                 | 是   | 前端 ULID                                                  | 平台 `msgId`          |
> | `channel.conversationId`            |                 | 是*  | 后端分配；新建会话时入站可不传，后续对话时会附带上后端生成的id                         | 平台 `conversationId` |
> | `user` / `user.id`                  | 用户id            | 是   | 鉴权用户                                                     | `senderStaffId` 等   |
> | `user.name`                         | 用户名称            | 可选  |                                                          |                     |
> | user                                |                 |     |                                                          |                     |
> | `channel.type` / `conversationType` |                 | 是   | 默认 `web` / `single`                                      | 平台映射                |
> | `channel.threadId`                  |                 | 条件  | `group` 时必填                                              | `openThreadId`      |
> | `message.text` / `attachments`      |                 | 条件  | 不能同时为空                                                   | 不能同时为空              |
> | `context` / `rawPayload`            |                 | 否   | —                                                        | —                   |
>
> \* `conversationId` 在 `parseInbound` 完成归一化后必填；应用内新建会话可在入站 HTTP body 中省略。
>
> ---
>
> ## MessageOutput
>
> Orchestrator 返回给 Adapter 的**中间统一结构**；再由`renderOutbound` 将其转换为各平台出站格式。
>
> ```json
> {
>   "mode": "sync",
>   "taskId": "string",
>   "result": { }
> }
> ```
>
> | 字段       | 必填  | 说明              |
> | -------- | --- | --------------- |
> | `mode`   | 是   | 对话问答时为 `"sync"` |
> | `taskId` | 是   | 本轮任务 ID（追踪/审计用） |
> | `result` | 是   | 用户可见回复，结构见下     |
>
> ### 后续阶段：async 形态（Phase 1 不实现）
>
> ```json
> {
>   "mode": "async",
>   "taskId": "string",
>   "reason": "string（可选，如 sync_timeout_fallback_async）"
> }
> ```
>
> | 字段              | 说明                                          |
> | --------------- | ------------------------------------------- |
> | `mode: "async"` | 已受理，后台继续执行；当场无 `result`，完成后 poll 得 sync 同结构 |
> | `reason`        | 说明为何未同步返回（如超时转异步）                           |
>
> ### 内层结果 `result`
>
> ```json
> {
>   "text": "string",
>   "attachments": [
>     {
>       "type": "image | file | audio",
>       "name": "string（可选）",
>       "url": "string（可选）",
>       "fileId": "string（可选）",
>       "mimeType": "string（可选）"
>     }
>   ],
>   "session": {
>     "conversationId": "string"
>   }
> }
> ```
>
> | 字段                       | 必填  | 说明                              |
> | ------------------------ | --- | ------------------------------- |
> | `text`                   | 条件  | 助手用户可见正文；与 `attachments` 不能同时为空 |
> | de`attachments`          | 否   | 附件列表，默认 `[]`                    |
> | `session`                | 条件  | 会话信息；见下表                        |
> | `session.conversationId` | 条件  | 见下表                             |
>
> **`session.conversationId` 返回规则**：
>
> | 场景           | 是否返回                                                   |
> | ------------ | ------------------------------------------------------ |
> | 应用内 · 新建会话首条 | 后端分配的`conversationId`必定返回，这样下一轮会话就有固定的`conversationId` |
> | 应用内 · 续聊     | 前端入站已带 `channel.conversationId`                        |
> | 钉钉           | 平台入站带 `conversationId`                                 |
>
> **Adapter 出站取用**：
>
> | 字段                       | webAdapter          | dingtalkStreamAdapter        |
> | ------------------------ | ------------------- | ---------------------------- |
> | `text`                   | 放入 HTTP `response`  | POST `sessionWebhook` 用户可见正文 |
> | `attachments`            |                     | markdown 链接，逐条 POST          |
> | `session.conversationId` | 应用内 · 新建会话首条必定返回值中带 | 不需要                          |
>
> > **与当前实现的差异**：代码中 `result` 仍可能携带 `history`、`intent`、`llm_raw` 等调试字段；目标态仅保留上表结构，调试信息另途返回（不在 `MessageOutput.result` 核心契约内）。
>
> ---
>
> ## Adapter 模块规范
>
> 每个渠道 Adapter 必须实现：
>
> | 方法 | 职责 |
> | --- | --- |
> | `parseInbound(req)` | 平台原始请求 → `MessageInput` |
> | `renderOutbound({ req, res, request, response })` | `MessageInput` + `MessageOutput` → 平台 sync 响应 |
> | `renderError({ req, res, error })` | 异常 → 平台错误响应 |
>
> ### 三方法简要说明
>
> | 方法               | 一句话           | 输入 / 输出                                 | 典型职责                                                                                                     |
> | ---------------- | ------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------- |
> | `parseInbound`   | **读懂平台，写成标准** | HTTP/Stream 原始请求 → `MessageInput`       | 鉴权上下文合并、ID 按渠道规则生成或映射、字段校验、补默认值                                                                          |
> | `renderOutbound` | **读懂结果，写回平台** | `MessageInput` + `MessageOutput` → 出站投递 | Phase 1 仅 sync：从 `result` 取 `text` / `attachments` / `session`；HTTP 写 `res`，Stream POST `sessionWebhook` |
> | `renderError`    | **统一失败形态**    | 异常 → 写 `res`                            | 入站校验失败、未捕获系统异常；HTTP 状态码与 body 符合各平台约定                                                                    |
>
> - **入站**：各平台不同 → 统一 `MessageInput`
> - **出站**：统一 `MessageOutput` → 各平台不同
> - **错误**：校验失败、系统异常；业务拒绝（如 `reject`）仍走 `renderOutbound`
>
> ---
>
> ## webAdapter（应用内 Agent 会话）
>
> - **注册键**：`web`
> - **路由**：`POST /api/agent/execute`（需 `auth` + `smart_search:use`）
> - **实现**：`backend/src/agentization/adapters/web/webAdapter.js`
>
> ### parseInbound
>
> **ID 规则（应用内）**：仅 `message.externalMessageId` 来自前端；`traceId`、`requestId`、`conversationId` 由后端在 `parseInbound` 中生成或补全。
>
> | 步骤                          | 规则                                                                                      |
> | --------------------------- | --------------------------------------------------------------------------------------- |
> | 鉴权用户                        | 优先 `req.user`，忽略 body 中伪造的 `user`                                                       |
> | `traceId`                   | **后端生成** UUID v4[^1]；若存在 header `x-trace-id` 且格式合法则优先使用；**忽略 body.traceId**             |
> | `requestId`                 | **后端生成** UUID v4[^1]，每次请求一个新 ID；**忽略 body.requestId**                                   |
> | `message.externalMessageId` | **前端必填**，body `message.externalMessageId`，须符合 ULID[^2]；缺省时可后端兜底生成（不推荐）                  |
> | `channel.conversationId`    | **续聊**：body 传入上次 `MessageOutput.result.session.conversationId`；**新建**：可不传，后端分配 ULID[^2] |
> | `channel.type`              | 应为 `web`；`conversationType` 默认 `single`                                                 |
> | `context`                   | 可选，原样透传                                                                                 |
>
> 产出：`MessageInput`（归一化后四类 ID 均已齐备）。
>
> ### HTTP 契约示例（Phase 1）
>
> 以下为 `POST /api/agent/execute` 的**目标态**约定；前端、后端、联调均以此为准。Phase 1 仅 `sync`，响应恒为 HTTP 200（失败见 [[#renderError]] HTTP 400）。
>
> **公共请求头**：
>
> ```http
> POST /api/agent/execute HTTP/1.1
> Authorization: Bearer <JWT>
> Content-Type: application/json
> x-trace-id: <可选，UUID v4；缺省由后端生成>
> ```
>
> **入站 body 约定**：
>
> | 字段 | 首条 | 续聊 | 说明 |
> | --- | --- | --- | --- |
> | `message.externalMessageId` | ✅ | ✅ | 前端 ULID[^2]，每条用户消息一个 |
> | `message.type` / `text` / `attachments` / `sentAt` | ✅ | ✅ | 见 [[#MessageInput]] |
> | `channel.type` | ✅ `web` | ✅ `web` | |
> | `channel.conversationType` | ✅ 默认 `single` | ✅ | |
> | `channel.conversationId` | ❌ 省略 | ✅ | 续聊传上次响应 `response.session.conversationId` |
> | `traceId` / `requestId` | ❌ 不传 | ❌ 不传 | 后端生成；body 中传入**忽略** |
> | `user` | ❌ 不传 | ❌ 不传 | 来自鉴权 `req.user` |
> | `context` | 可选 | 可选 | 原样透传 |
>
> #### 首条消息 — Request
>
> 新建会话，用户发送第一句话：
>
> ```json
> {
>   "message": {
>     "externalMessageId": "01J6N8K2M3P4Q5R6S7T8V9WXY",
>     "type": "text",
>     "text": "你好",
>     "attachments": [],
>     "sentAt": 1738742400000
>   },
>   "channel": {
>     "type": "web",
>     "conversationType": "single"
>   },
>   "context": {
>     "source": "agent_chat"
>   }
> }
> ```
>
> #### 首条消息 — Response（HTTP 200）
>
> ```json
> {
>   "ok": true,
>   "traceId": "a1b2c3d4-e5f6-4789-a012-3456789abcde",
>   "requestId": "f6e5d4c3-b2a1-4987-6543-210fedcba098",
>   "taskId": "task_01J6N8K2M3P4Q5R6S7T8V9WZ0",
>   "mode": "sync",
>   "response": {
>     "text": "你好，有什么可以帮你？",
>     "attachments": [],
>     "session": {
>       "conversationId": "01J6N8K2M3P4Q5R6S7T8V9WZZ"
>     }
>   }
> }
> ```
>
> 前端**必须**持久化 `response.session.conversationId`，供续聊入站使用。
>
> #### 续聊 — Request
>
> 同一会话发送第二条及之后的消息：
>
> ```json
> {
>   "message": {
>     "externalMessageId": "01J6N8K2M3P4Q5R6S7T8W0XY",
>     "type": "text",
>     "text": "上一句你说了什么？",
>     "attachments": [],
>     "sentAt": 1738742460000
>   },
>   "channel": {
>     "type": "web",
>     "conversationType": "single",
>     "conversationId": "01J6N8K2M3P4Q5R6S7T8V9WZZ"
>   }
> }
> ```
>
> `traceId`、`requestId` 每次请求由后端重新生成，与 `externalMessageId` 无关。
>
> #### 续聊 — Response（HTTP 200）
>
> ```json
> {
>   "ok": true,
>   "traceId": "b2c3d4e5-f6a7-4890-b123-456789abcdef0",
>   "requestId": "c3d4e5f6-a7b8-4901-c234-567890abcdef1",
>   "taskId": "task_01J6N8K2M3P4Q5R6S7T8W0XZ1",
>   "mode": "sync",
>   "response": {
>     "text": "我刚才说：你好，有什么可以帮你？",
>     "attachments": []
>   }
> }
> ```
>
> 续聊响应**不包含** `session`（前端入站已带 `channel.conversationId`）。
>
> > **与当前实现的差异**：`ExplanationTester.vue` 仍传 `message.id`、`traceId`、`requestId`、`channel.type: api` 及前端自造 `conversationId`；Phase 1 重构按本节约束对齐。
>
> ### renderOutbound
>
> 输入：`request`（原 `MessageInput`）、`response`（`MessageOutput` 信封）。Phase 1 仅处理 `mode=sync`，HTTP 200：
>
> ```json
> {
>   "ok": true,
>   "traceId": "与 MessageInput.traceId 一致",
>   "requestId": "与 MessageInput.requestId 一致",
>   "taskId": "MessageOutput.taskId",
>   "mode": "sync",
>   "response": "MessageOutput.result（结构见上文 MessageOutput · result）"
> }
> ```
>
> ### renderError
>
> HTTP 400：
>
> ```json
> {
>   "ok": false,
>   "message": "错误描述"
> }
> ```
>
> ---
>
> ## dingtalkStreamAdapter（钉钉 Stream）
>
> - **注册键**：`dingtalk_stream`
> - **传输层**：`streamClient.js`（长连接生命周期、重连、平台 ack）；业务逻辑在本 Adapter
> - **实现**：`backend/src/agentization/adapters/dingtalk/dingtalkStreamAdapter.js`（目标态；当前逻辑分散在 `streamClient.js`）
> - **入站映射**：`buildAgentRequestFromDingtalk.js`（Stream 事件 payload 与 Webhook body 结构一致）
>
> `streamClient` 收到 Stream 事件后，构造伪 inbound 上下文，调用 Adapter 管线（等价于 `parseInbound → execute → renderOutbound / renderError`），**不经 HTTP 路由**。
>
> ### parseInbound
>
> **ID 规则（钉钉）**：`traceId`、`requestId`、`conversationId`、`message.externalMessageId` **以平台传入为主**；Adapter 做字段映射，仅在缺失时后端兜底。
>
> 将 Stream 事件 payload（及 headers）映射为 `MessageInput`：
>
> | 来源 | MessageInput 字段 | 说明 |
> | --- | --- | --- |
> | `msgId` / headers `messageId` | `message.externalMessageId` | 平台消息 ID |
> | headers `messageId` 等 | `traceId` | 缺失时后端 UUID v4[^1] |
> | headers `messageId` 等 | `requestId` | 缺失时后端 UUID v4[^1] |
> | `conversationId`（或 stream 侧合成） | `channel.conversationId` | 平台会话 ID |
> | `msgtype` / `content` | `message.type`、`message.text`、`message.contentRaw`、`message.attachments` | — |
> | `senderStaffId`（fallback `senderId`） | `user.id` | — |
> | `senderId` | `user.platformUserId` | — |
> | `senderNick` | `user.name` | — |
> | `senderCorpId` | `user.corpId` | — |
> | `isAdmin` | `user.isAdmin` | — |
> | `conversationType` | `channel.conversationType` | `1`→`single`，`2`→`group` |
> | `openThreadId` | `channel.threadId` | — |
> | `robotCode` | `channel.robotCode` | — |
> | `sessionWebhook` | `channel.replyWebhook` | 出站回复地址（非 HTTP Webhook 入站） |
> | `sessionWebhookExpiredTime` | `channel.replyWebhookExpiredAt` | — |
> | `createAt` | `message.sentAt` | — |
> | `senderPlatform` | `message.senderPlatform` | — |
> | 整包 payload | `rawPayload` | — |
>
> `channel.type` 固定为 `dingtalk`。
>
> ### renderOutbound
>
> 使用 `MessageOutput.result` 中的 `text`、`attachments`；通过 `channel.replyWebhook`（即 `sessionWebhook`）POST 钉钉消息体，并对平台做 `socketCallBackResponse` ack。
>
> 无附件时 POST：
>
> ```json
> {
>   "msgtype": "text",
>   "text": { "content": "用户可见正文" }
> }
> ```
>
> 有附件且含 URL 时 POST markdown（附件可逐条追加 POST）。
>
> ### renderError
>
> 向 `sessionWebhook` POST 错误文案（**不降级 Webhook 入站**）：
>
> ```json
> {
>   "msgtype": "text",
>   "text": {
>     "content": "处理失败: 错误描述"
>   }
> }
> ```
>
> 若 `sessionWebhook` 缺失或 POST 失败：记录 error 日志；无法触达用户时仅可观测，不重试其他入站通道。
>
> ---
>
> ## 钉钉返回的原生结构化数据
>
> ```json
> {
>   "senderPlatform": "Win",
>   "conversationId": "cid***9w=",
>   "chatbotCorpId": "din***884",
>   "chatbotUserId": "$:LWCP_v1:$...",
>   "openThreadId": "cidfmZaPcjXJ3V8L+NH4DPYhUBvgXWm9UbXlJRYGdnkM9w=",
>   "msgId": "msgO4eFugHeaKO988wBOP2UGg==",
>   "senderNick": "宋一舟",
>   "isAdmin": true,
>   "senderStaffId": "153***354",
>   "sessionWebhookExpiredTime": 1776513800606,
>   "createAt": 1776508400451,
>   "content": { "richText": [] },
>   "senderCorpId": "ding45550ac620c8f320ffe93478753d9884",
>   "conversationType": "1",
>   "senderId": "$:L***g==",
>   "sessionWebhook": "https://oapi.dingtalk.com/robot/sendBySession",
>   "robotCode": "din***ycr",
>   "msgtype": "richText"
> }
> ```
>
> 归一化示例（`MessageInput` 摘要）：
>
> ```json
> {
>   "traceId": "21468a48_2091_19d8657adc5_10149a9",
>   "user": { "id": "153508185023173354", "name": "宋一舟" },
>   "channel": {
>     "type": "dingtalk",
>     "conversationId": "cidfmZaPcjXJ3V8L+NH4DPYhUBvgXWm9UbXlJRYGdnkM9w=",
>     "robotCode": "dingavvtotqspnsbpycr"
>   },
>   "message": {
>     "externalMessageId": "msgO4eFugHeaKO988wBOP2UGg=="
>   }
> }
> ```
>
> ---
> **目标**：多轮对话稳定走通，验证 L1 网关层契约与 L2/L3 链路。
>
> | 项             | Phase 1                     | 后续阶段               |
> | ------------- | --------------------------- | ------------------ |
> | 工具调用          | 不接入                         | 接入 Tools Gateway   |
> | 任务模式          | **仅 `sync`**                | `async`、超时转异步、任务轮询 |
> | 多轮对话          | 应用内 + 钉钉 Stream             | —                  |
> | 会话 ID         | 应用内首条由后端分配 `conversationId` | —                  |
> | 异步 push       | ❌                           | 任务完成后主动推送          |
> | 钉钉 Webhook 入站 | ❌ 移除                        | —                  |
>
> **Phase 1 约束对 L1 的影响**：
>
> - Orchestrator **始终返回** `mode: "sync"` + `result`；Adapter **只实现 sync 出站**。
> - 不出现 HTTP 202、「已受理」、`GET /api/agent/tasks/:taskId` 轮询等 async 路径。
> - 处理超时或失败 → `renderError`，不降级 async。
>
> ---
>
>
> ## 与下游层关系
>
> - `MessageInput` 交由 Orchestrator / MessageService 处理，映射为 `ConversationMessageInput` 写入 `conversation_messages`（L2 职责，不在 Adapter 内完成）。
> - 本层只做消息的接收、归一化与回复渲染。
>
> [^1]: UUID v4：128 位随机标识，形态 `xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx`。
>
> [^2]: ULID：前 10 位为毫秒时间戳，后 16 位为随机部分，共 26 字符。
>

</details>

# 2. 技术方案

## 本轮现有实现核对（2026-12-02）

静态阅读源码与接口；未连接生产数据库，未执行业务验收。以下为当前实现，目标方案待需求确认后补充。

### 现有行为

- agent 路由含附件策略/上传、execute、任务查询、会话/消息查询与删除、日志上传完成回执。
- 附件 Multer 控制单文件与 MIME，数量来自 MAX_FILES；接口使用 smart_search:use，任务/会话另经 enrichAgentUser。
- queueProcessor 注册会话、附件扫描和异步工具超时队列；已有会话清理与日志上传服务。

### 差异与待工程化事项

- 需分别验证 HTTP 与渠道适配器，不能根据路由存在认定钉钉闭环已完成。
- 旧 conversation_id 与 instanceId 语义、删除后的资产保留及重试结果归属需统一。
- 原文含完整技术设计用于查漏，并不等于批准其中所有状态机和提示词。

### 实现证据入口

- [backend/src/routes/agent.js](../../backend/src/routes/agent.js)
- [backend/src/workers/queueProcessor.js](../../backend/src/workers/queueProcessor.js)
- [backend/src/services/agentConversationCleanupService.js](../../backend/src/services/agentConversationCleanupService.js)
- [backend/src/services/agentLogUploadService.js](../../backend/src/services/agentLogUploadService.js)
- [backend/src/agentization/tools/handlers/deviceContextLookupHandler.js](../../backend/src/agentization/tools/handlers/deviceContextLookupHandler.js)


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

- AGENT-V01：失效实例切换与只读历史。状态：待需求确认/待验证。
- AGENT-V02：文件夹/压缩包附件及配额。状态：待需求确认/待验证。
- AGENT-V03：超时、重复回执、工具结果归属。状态：待需求确认/待验证。
- AGENT-V04：跨渠道身份和工具授权。状态：待需求确认/待验证。

