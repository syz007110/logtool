# LogTool Agent 总要求

产品定位、当前阶段重心与方向规划以 [docs/Requirements/产品基调.md](docs/Requirements/产品基调.md) 为准。

- API：路由/控制器负责鉴权、输入校验、响应映射、错误码；新增或修改时同步更新 OpenAPI 和接口测试。
- Service：负责业务规则、事务、权限的业务层校验、审计调用与持久化编排；不依赖 HTTP req/res。
- 外部系统交互：统一经 Adapter/Client；Webhook、队列、RPC 虽非 REST，也要维护明确的契约、鉴权、幂等与审计。
- 禁止：Route 直接操作 Model；多个 API 分别复制同一业务规则；业务模块绕过 AuditService 写审计表。
- 数据模型的要求：所有表、约束、索引、初始角色和权限目录数据均通过数据库 Migration 创建或演进，不依赖手工数据库变更。建议模型如下（数据库字段使用 snake_case，对外 API 使用 camelCase）。
- 新增或修改业务规则：补充相应单元测试。
- 跨模块、事务、鉴权或数据持久化的关键场景：补充集成测试，集成测试使用测试数据库和测试环境。

# 数据库 Migration 与生产快照验证要求
- 所有数据库结构、约束、索引、目录数据和数据修复必须通过版本化 Migration 完成；禁止依赖手工生产 SQL、`sequelize.sync` 或启动时自动补表。
- 生产快照基线位于 `infrastructure/database/productionData/`，仅用于本地隔离验证。任何开发、测试或 Agent 操作不得连接生产数据库，也不得把生产凭据写入仓库、脚本或测试环境。
- 每个涉及数据库的变更，在声明完成前必须按以下顺序验证：
  1. 使用 `scripts/restore-production-snapshot.sh` 将 MySQL 和 PostgreSQL 快照恢复到专用 `logtool-snapshot` 容器；
  2. 按版本顺序执行全部 MySQL Migration，并执行 PostgreSQL 结构/数据 Migration；任何一步失败都不得继续测试或标记完成；
  3. 运行对应单元测试、HTTP 集成测试和跨库关键场景测试；
  4. 使用 `scripts/reset-to-production-snapshot.sh` 恢复到干净快照后再重复验证，确认 Migration 可重复执行且测试数据不会污染下一轮。
- 推荐使用 `bash scripts/test-from-production-snapshot.sh` 作为完整验证入口；使用 `bash scripts/report-snapshot-migration-issues.sh` 查看阻断迁移的问题清单。
- Migration 必须 fail-closed：遇到无法唯一回填、孤儿引用、重复数据、时间区间冲突或约束不满足时应终止并输出修复清单，不得猜测、静默覆盖或自动删除未列入白名单的数据。
- 破坏性数据清理必须单独建立前向 Migration，记录预期主键白名单、删除数量和执行记录；不得通过普通结构 Migration 顺带删除业务数据。
- `AGENTS.md` 是执行规范，不是运行时强制机制；CI 或发布前检查必须实际调用快照恢复、Migration 和测试脚本，不能仅以文档审阅代替验证。

# 审计功能要求
- 所有审计通过 `AuditService` 写入，不得由业务模块直接操作 `audit_logs`；审计字段和脱敏规则遵循 `audit.md`。
- `backend/src/audit/eventDefinitions.js` 是事件定义的唯一实现来源，负责维护事件的分类、摘要、目标类型与策略、允许的结果和原因码，以及 `details` 的 JSON Schema 白名单。

# 前端 i18n 要求
- 所有用户可见文案使用 `$t(...)` 或 `t(...)`，不得硬编码中文或英文。
- 语言资源仅维护在 `frontend/src/i18n/locales/zh-CN.json` 和 `en-US.json`，两者键结构必须一致。
- 新增键前先搜索既有同义键；通用文案复用 `shared.*`，领域文案放在对应命名空间（如 `auth.*`、`audit.*`、`roles.*`）。语义不同的文案不强行共用键。

# 模块化与工程化开发要求

当前阶段以梳理现有项目、工程化重构和删除废代码为主，使各模块低耦合、高内聚。方向与波次见 [产品基调](docs/Requirements/产品基调.md)。

- **清理废代码，拒绝冗余兼容**：梳理模块时直接删除无用代码、旧路由别名、旧页面和冗余向后兼容分支，不保留两套并存实现。数据库变更仍严格遵守上文 fail-closed Migration 与白名单清理要求，保护生产数据。
- **低耦合高内聚与数据所有权**：每张数据表归单一模块私有，仅允许所属模块 Service 读写。跨模块数据访问一律通过对方 Service，禁止跨模块直接操作 Model。
- **共享文件模块化**：按模块拆分或最小化改动共享热点文件，降低多分支并行开发的冲突率。热点包括路由挂载（`backend/src/createApp.js`）、OpenAPI 路径文件（`backend/openapi/`）、审计事件定义（`backend/src/audit/eventDefinitions.js`）和前端 i18n 语言包。
- **前端工程化要求**：严格遵循 Design Token → 基础组件 / 页面模式 → 业务页面的自底向上开发方式。视觉对齐 Linear / T3 Code 风格，细则见 [docs/Engineering/frontend-design-system.md](docs/Engineering/frontend-design-system.md)。所有通用交互沉淀至 `frontend/src/components/base/`、`frontend/src/components/patterns/`，并在 `/design-system` 验收。用户可见文案遵守上文 i18n 要求。
- **轻量化工程文档标准**：需求文档由产品侧在 `docs/Requirements/` 维护。工程文档 `docs/Engineering/<module>.md` 保持精简，只保留 5 项高价值内容：
  1. 数据库关系图（Mermaid ER 图 + 表所有权说明）
  2. 主要 API 清单（方法、路径、一句话用途，字段细节指回 `backend/openapi/`）
  3. 内部 Service 职责与对外能力边界
  4. 权限管理（权限点、角色边界、本人/全部数据范围）
  5. 关键错误码与审计事件的源码指针（以代码枚举和 OpenAPI 为唯一事实来源，不在文档中手抄全量错误码表）
