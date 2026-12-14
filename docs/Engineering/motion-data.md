---
title: 运动数据与回放
status: draft
created: 2026-11-04
updated: 2026-12-02
related: [../初版详细设计.md, ../移动端需求.md, log-management.md, surgery-analytics.md, storage-and-attachments.md]
---

# 1. 需求

## 目标与范围

管理设备运行数据（`.bin`）的上传、异步解析、存储、查询和多文件同步回放，以支持研发与售后分析。

- 运行数据为一分钟、100Hz 采样的二进制文件，包含时间戳、关节/笛卡尔位姿与速度、状态机、故障码和器械信息等。
- 上传必须填写设备编号；单次最多选择 5 个文件，文件名为 `YYYYMMDDHHMM.bin`。解析需校验首列时间戳 `YYYYMMDDHHMMSSmmm`，不符合则明确失败。
- 原始数据和解析结果均需保存；上传、解析和入库应为异步处理，状态包括上传中、解析中、解析失败、完成、文件错误、处理失败。
- 支持同开最多 5 个文件，并以同一时间轴同步查看运行曲线、手术视频与日志。

## 非目标与后续阶段

- 视频播放仅提出“不做适配播放”的历史要求；视频来源、授权和同步精度尚未确认。
- 解析产物元数据、可视化曲线字段及原始/解析文件的留存策略待在技术方案阶段确定。

## 前端 UI 与交互

- 主列表按设备分组，显示设备编号、医院、数据数量、最新上传时间和详情；支持在详情内为既定设备上传，无需重复输入设备编号。
- 设备详情以右侧抽屉展示文件列表，含文件名、上传时间、处理状态以及下载、删除操作；仅完成文件可进入查看。
- 查看页支持多文件选择与同步时间轴；需提供曲线、日志和视频（若可用）的联动入口。

## 需求来源

- [初版详细设计](../初版详细设计.md)“4 数据解析功能”：文件格式、数量限制、队列、校验、列表和同步分析。
- [移动端需求](../移动端需求.md)：端侧手术/日志浏览的相关展示要求。


## 本轮补充需求与待确认行为（2026-12-02）

以下从历史文档与当前代码补充。历史要求、代码现状和疑问分别注明；本节供用户核对，不自动替换上文需求。

- MOT-B01：后续需求：bin 为原始真相，CSV 可下载，jsonl.gz 持久化用于分析但不直接下载。
- MOT-B02：主状态与 CSV/JSONL 子状态分别维护，两产物 ready 才 completed；completed/file_error/processing_failed 可删除并清理全部产物。
- MOT-B03：同名覆盖时 revision 递增避免旧任务回写新版本；覆盖策略需与日志重复上传要求分别确认。
- MOT-B04：五文件限制、五分钟窗口和联合视频分析是不同约束；联合工作区细节归解析工具文档。

### 历史需求原文（按来源保留）

原文可能含旧方案、未决问题、技术草案或相互冲突的版本；保留它们用于逐条核对，不表示全部已确认或已实现。来源链接指向原文件，下面按原顺序收录相关段落；仅增加引用缩进并移除行尾空格。

<details>
<summary>初版详细设计.md（原文件第 418–493 行）</summary>

来源：[初版详细设计.md](../初版详细设计.md)

> ## 4 数据解析功能
>
> ### 4.1 数据解析
>
> 运行数据是一个1分钟的运行数据文件（每个文件是1分钟内的数据，数据采样率是100Hz 数据包括时间戳，主控制臂工具臂的关节位置速度数据，笛卡尔位姿速度数据，状态机，故障码和器械信息等）文件格式为.bin，如果需要进一步分析查看需要解析，一个文件大约6mb，数据是由二进制保存，格式为.bin；保存的机器的运行数据（包含主控制臂工具臂的关节位置速度数据，笛卡尔位姿速度数据，状态机，故障码和器械信息等）数据采样率是100Hz，每一帧数据：时间戳、207个浮点型数据、1个dint数据、1个uint数据、8个布尔数据组成，100Hz采样即1s会有100帧数据；
>
> 后续分析，可能会多同时打开最多5个文件，通过数据可视化，同步查看内窥镜视野下的手术视频 、运行数据的曲线图、和手术日志，以同一时间轴同步查看
>
> - 支持同时上传最多5个运动数据，点击上传后显示上传运动数据的弹窗，用户需要输入设备编号，添加文件
>     - 支持上传运行数据，上传时必填填写设备编号
>     - 上传后解析数据，数据的元数据入库（？？？）；
>     - 运行数据的文件名为202512291543.bin，YYYYMMDDhhmm.bin格式
>     - 运行数据的原始数据和解析后的数据，都存入OSS；
>     - 上传、解析、入库过程都使用bull队列、运行数据处理队列；
>     - 支持同时上传最多5个文件；
>     - 解析过程需要校验首列的时间戳列，首列的格式 YYYYMMDDhhmmssxxx 年月日时分秒毫秒的格式，若不满足则解析失败
> - 数据解析页面中的列表按照设备进行分类，表头：｜设备编号｜医院名称 | 数据数量｜更新时间｜ 操作 ｜
>     - 更新时间：显示该设备编号下数据文件最新的上传时间；
>     - 操作：详情
>         - 详情内的数据上传与数据解析主页面的上传数据弹窗一致，但不需要输入设备编号，因为已经是针对确定的设备编号上传数据；
>     - 设备编号：点击设备编号，会以右侧出现的抽屉形式展开，抽屉1000px宽度，显示内容为该设备的详细运动数据列表
>     - 医院名称：若暂无则不显示内容；
> - 详细运动数据列表的表头：多选框｜ 文件名｜上传时间｜状态 |  操作
>     - 其中状态包括：上传中、解析中、解析失败、完成、文件错误、处理失败
>     - 操作：下载、删除
>     - 仅完成状态可以下载、批量下载、下载原文件的操作；解析失败、完成、文件错误、处理失败可以进行批量删除、删除操作
>     - 该页面默认分页一页显示10个条目，多选时最多同时选择10个文件；
>     - 下载、下载原文件、删除、批量删除都有data_replay:manage权限控制
> - 可以通过多选的方式进行批量操作
>     - 当用户手动选择多个运行数据条目，列表上部显示批量下载、批量删除、选项； 可以将选中的条目进行批量操作
> - 支持导入bin格式的二进制文件（每个文件是1分钟内的数据，数据采样率是100kHz 数据包括时间戳，主控制臂工具臂的关节位置速度数据，笛卡尔位姿速度数据，状态机，故障码和器械信息等）
> - 二进制文件需要解析成对应的数据格式，解析过程参考D:\code\Log\v0.0\logtool\example\dataDecode.py，解析过成中的json可参考D:\code\Log\v0.0\logtool\example\title.json
> - 解析后的数据支持下载，压缩后打包下载；
> - 数据解析页面
> - 数据的上传、解析、打包下载都使用队列机制
>
>
>
> ### 4.2 视频播放，不做适配播放
>
> - 手术视频页面中按照设备进行分类，支持查看设备下的手术视频
> - 表头：｜设备编号｜医院名称 ｜更新时间｜ 操作 ｜
>     - 操作：详情，点击详情会以右侧出现的抽屉形式展开，抽屉1000px宽度，显示内容为该设备的详细手术视频列表
> - 设备编号：点击设备编号，会以右侧出现的抽屉形式展开，抽屉1000px宽度，显示内容为该设备的详细手术视频列表
> - 手术视频表的表头：多选框｜ 文件名｜上传时间｜状态 |  操作
>     - 其中状态包括：上传中、解析中、解析失败、完成、文件错误、处理失败
>     - 操作：下载、删除
>
>
> 数据可视化
>
> 三维仿真
>
> 该页面需要实现手术内窥镜画面视频播放、采集到的机械臂传感器数据可视化、机械臂三维模型动画仿真 三种视图联动
>
> - dashboard中增加数据解析板块，所有类型的用户拥有权限；
> -
>     - 手术机器人包括四个工具臂和两个主控制臂，通过两个主控制臂来主从控制工具臂；
>     - 关节层级的数据包括：关节位置、关节速度、关节码盘值、电机码盘值、关节指令力矩、关节反馈力矩
>     - 机械臂层级的数据包括：机械臂的笛卡尔位置、机械臂的笛卡尔速度
>     - 需要支持通过导入的主控制臂的关节位置，可以绘制出1分钟内主控制臂的运动轨迹
>
> - 二进制文件需要解析成对应的数据格式，解析过程参考D:\code\Log\v0.0\logtool\example\dataDecode.py，解析过成中的json可参考D:\code\Log\v0.0\logtool\example\title.json
> -
> - 数据解析页面除了数据上传和下载的操作区域外，还需要有可视化的部分：
>     - 需要有能力展示两个主控制臂和四个工具臂的数据图表，这些数据具有不同的量纲，希望可以让用户可以选择相同量纲的数据展示在一个图表中，同时又可以支持用户多图表联动查看；这样的一个页面该如何设计呢
> - 数据解析页面具有三维模型动态回放功能，对于三维模型使用three.js技术，对于三维建模分为三层
>     - 运动学层（Kinematics Layer），通过DH参数和fk正运动学计算笛卡尔端位置-配置文件形式加载；
>     - 层级结构（Hierarchy Layer），也是通过配置的形式加载；
>     - 外形层（Appearance / Mesh Layer），目前通过简单的几何形状拼接，后期通过glTF（真实外观模型）替换
> - 解析后的数据，每一行是一帧的数据，每一列对应不同的物理意义；
>     - 通过解析后的数据中real_data_0-real_data_6对应的数据是左控制臂的关节位置；
>     - 通过解析后的数据中real_data_7-real_data_13对应的数据是右控制臂的关节位置；
>     - 根据预设的DH模型，通过1分钟内的关节数据，可以动态绘制左控制臂的运动轨迹
>         - 导入数据后，显示数据初始位置下的主控制臂和四条工具臂的的三维模型，通过标签页形式展示；
> - 其中20、21、22是左控制臂基于基座的笛卡尔位置数据，使用[https://echarts.apache.org/examples/zh/editor.html?c=scatter3D-dataset&gl=1](https://echarts.apache.org/examples/zh/editor.html?c=scatter3D-dataset&gl=1)绘制三维散点图；

</details>

<details>
<summary>v0.2.1.md（原文件第 304–396 行）</summary>

来源：[v0.2.1.md](../v0.2.1.md)

> # 优化运行数据存储和下载
>
> 运行数据上传后分为几类产物，并通过状态管理其上传、解析、异常等状态
> 	原始文件 bin：运行数据原始文件，作为唯一业务真相
> 	派生文件 csv：面向用户下载的导出格式
> 	派生文件 jsonl.gz：面向后端可视化、预览、分析扩展的结构化格式
> 	只提供解析后的csv下载和bin原始数据的下载；jsonl.gz做持久化但不提供下载；
> 	存储逻辑保持不变根据设置的模型确定是存入OSS还是本地；
> 	文件状态最终会停留在`completed、file_error、processing_failed` 三种状态之一，那么这三种状态都可以被删除，删除时派生文件和原始文件都会删除
> 	每一种类型的文件有的单独的状态管理，
> 		主状态：`uploading / parsing / completed / file_error / processing_failed`
> 		csv 状态：`pending / generating / ready / failed`
> 		jsonl 状态：`pending / generating / ready / failed`
> 		当 bin 正在上传时，主状态为 uploading，此时子状态为 pending
> 		当 bin 上传完成，任一子状态为 pending 或 generating 时，主状态为 parsing
> 		当 bin 文件校验失败时，主状态为 file_error
> 		当任一子状态为 failed 时，主状态为 processing_failed
> 		仅当 csv=json ready 且 jsonl=ready 时，主状态为 completed
> ```
> 主状态语义定义
> 	主状态 uploading仅表示原始 bin 文件上传中、落盘中，尚未进入解析
> 	主状态 parsing表示 bin 已上传成功，系统正在解析 bin，并生成 csv/jsonl.gz 等派生产物
> 	主状态 file_error表示 bin 文件本身存在问题，例如文件名、大小、帧结构、时间戳不合法
> 	主状态 processing_failed表示 bin 本身可用，但解析或派生文件生成过程中出现异常
> 	主状态 completed仅当 csv 和 jsonl.gz 子状态都为 ready 时，主状态才为 completed
> 子状态语义建议定义为：
> 	pending尚未开始生成
> 	generating正在生成
> 	ready已生成完成，可被使用
> 	failed生成失败
> ```
>
> 通过 motion_data_files 进行管理
> ```SQL
> CREATE TABLE IF NOT EXISTS motion_data_files (
>   id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
>   device_id VARCHAR(100) NOT NULL COMMENT '设备编号（上传必填）',
>   uploader_id INT NULL COMMENT '上传用户ID（users.id，可为空）',
>   task_id VARCHAR(64) NULL COMMENT 'Bull 任务ID（用于追踪）',
>
>   -- 文件信息
>   original_name VARCHAR(255) NOT NULL COMMENT '原始文件名（YYYYMMDDhhmm.bin）',
>   file_time_token CHAR(12) NULL COMMENT '从文件名解析的 YYYYMMDDhhmm（便于筛选/排序）',
>   file_time DATETIME NULL COMMENT '从文件名解析的时间（本地时间，便于范围筛选）',
>   size_bytes BIGINT UNSIGNED NOT NULL COMMENT '文件大小（字节）',
>   -- 覆盖版本号：同名覆盖时 revision + 1；worker 回写时需校验 revision，避免旧任务覆盖新数据
>   revision INT UNSIGNED NOT NULL DEFAULT 1 COMMENT '覆盖版本号（同名覆盖时递增）',
>
>   -- 存储信息（按需求：原始+解析后均存入 OSS）
>   storage ENUM('oss','local') NOT NULL DEFAULT 'oss' COMMENT '存储介质',
>   raw_object_key TEXT NULL COMMENT '原始bin的对象Key（OSS object key）',
>   parsed_object_key TEXT NULL COMMENT '解析后jsonl.gz的对象Key（OSS object key）',
>   csv_object_key TEXT NULL COMMENT '导出csv的对象Key（OSS object key 或本地相对路径）',
>   sha256 CHAR(64) NULL COMMENT '文件 sha256（可选）',
>   etag TEXT NULL COMMENT 'OSS etag（可选）',
>   jsonl_size_bytes BIGINT UNSIGNED NULL COMMENT '解析后jsonl.gz文件大小（字节）',
>   csv_size_bytes BIGINT UNSIGNED NULL COMMENT '导出csv文件大小（字节）',
>   -- 解析元数据（用于时间轴/快速展示）
>   entry_size_bytes INT NOT NULL DEFAULT 924 COMMENT '单帧字节数（固定 924）',
>   sample_rate_hz INT NOT NULL DEFAULT 100 COMMENT '采样率（Hz，固定 100）',
>   total_frames INT UNSIGNED NULL COMMENT '总帧数（size_bytes / entry_size_bytes）',
>   ts_first BIGINT UNSIGNED NULL COMMENT '首帧时间戳 YYYYMMDDhhmmssxxx（17位数字）',
>   ts_last BIGINT UNSIGNED NULL COMMENT '末帧时间戳 YYYYMMDDhhmmssxxx（17位数字）',
>   -- 状态：上传中/解析中/解析失败/完成/文件错误/处理失败
>   status ENUM('uploading','parsing','parse_failed','completed','file_error','processing_failed')
>     NOT NULL DEFAULT 'uploading' COMMENT '处理状态',
>   jsonl_status ENUM('pending','generating','ready','failed')
>     NOT NULL DEFAULT 'pending' COMMENT 'jsonl.gz 派生状态',
>   csv_status ENUM('pending','generating','ready','failed')
>     NOT NULL DEFAULT 'pending' COMMENT 'csv 派生状态',
>   error_message TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT '失败原因（可选）',
>   jsonl_error_message TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT 'jsonl.gz 生成失败原因',
>   csv_error_message TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NULL COMMENT 'csv 生成失败原因',
>
>   upload_time DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '上传时间',
>   parse_time DATETIME NULL COMMENT '解析完成时间',
>   jsonl_generated_at DATETIME NULL COMMENT 'jsonl.gz 生成完成时间',
>   csv_generated_at DATETIME NULL COMMENT 'csv 生成完成时间',
>   created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
>   updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
>
>   UNIQUE KEY uniq_motion_device_filename (device_id, original_name),
>   KEY idx_motion_device_time (device_id, upload_time),
>   KEY idx_motion_status_time (status, upload_time),
>   KEY idx_motion_jsonl_status_time (jsonl_status, upload_time),
>   KEY idx_motion_csv_status_time (csv_status, upload_time),
>   KEY idx_motion_device_file_time (device_id, file_time),
>   KEY idx_motion_status_file_time (status, file_time),
>   KEY idx_motion_file_time_token (file_time_token)
> ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='运行数据（motion-data）文件元数据表';
>
> ```
>

</details>

# 2. 技术方案

## 本轮现有实现核对（2026-12-02）

核对方式：静态阅读源码与接口；未连接生产数据库，未执行业务验收。下列为当前实现，不代替后续目标技术方案。

### 现有行为

- motionData 提供最多 5 文件批量上传、原始/解析下载、批量 ZIP/CSV、时间序列和预览。
- 控制器维护 revision、csv_status、jsonl_status，删除仅允许 completed/file_error/processing_failed。
- 解析下载优先使用就绪 CSV，并存在历史产物回退路径。

### 差异与待工程化事项

- 旧 parse_failed 状态与新终态要求不同；下载回退路径与 jsonl 不开放下载的要求需验收。
- revision 字段本身不能证明所有旧 worker 写回均被阻止。

### 实现证据入口

- [backend/src/routes/motionData.js](../../backend/src/routes/motionData.js)
- [backend/src/controllers/motionDataController.js](../../backend/src/controllers/motionDataController.js)
- [backend/src/config/motionDataStorage.js](../../backend/src/config/motionDataStorage.js)
- [frontend/src/views/DataReplay.vue](../../frontend/src/views/DataReplay.vue)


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

- MOT-V01：五文件和非法帧/时间戳。状态：待需求确认/待验证。
- MOT-V02：派生结果部分失败。状态：待需求确认/待验证。
- MOT-V03：同名覆盖旧任务回写。状态：待需求确认/待验证。
- MOT-V04：删除全部产物与下载格式。状态：待需求确认/待验证。

