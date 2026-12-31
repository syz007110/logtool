# 前端代码设计系统与实时验收台

## Linear / T3 Code 视觉与交互风格

产品界面学习 Linear 与 T3 Code：克制、简洁、低噪、高可读性、清晰层级，以及流畅的操作体验。产品侧基调见 [产品基调](../Requirements/产品基调.md#界面与交互基调)。

| 原则 | 落地方式 |
| --- | --- |
| 克制 | 用最少装饰完成当前任务。主操作使用 `--color-action-primary`，页面背景使用 `--color-background-page` 与 `--color-background-subtle`，卡片使用 `--color-surface-card`。阴影保持弱、浅，圆角使用 `--radius-*` 既有阶梯。 |
| 简洁 | 页面只组合 `base/` 组件与 `patterns/` 模式。重复结构不在业务页重写；次要操作收敛为文本按钮或菜单。 |
| 低噪 | 状态色只表达事实。同一事件只有一个主要反馈位置，规则见 [ui-feedback-guidelines.md](ui-feedback-guidelines.md)。边框使用 `--color-border-default`，焦点使用 `--color-border-focus`。 |
| 高可读性 | 正文与辅助文字分别使用 `--color-text-primary`、`--color-text-secondary`、`--color-text-tertiary`；占位与链接使用 `--color-text-placeholder`、`--color-text-link`。字号走 `--font-size-*`，间距走 `--space-*`。 |
| 清晰层级 | 标题、操作区、主内容和元数据分区明确。列表、搜索等重复页面结构沉淀到 `patterns/`，并在验收台提供可运行模板。 |
| 流畅操作 | 默认、hover/focus、disabled、loading、error、empty 等适用状态完整可见。键盘焦点清晰，提交失败保留输入，加载与空状态可继续操作其他可用区域。 |

上述原则通过既有分层生效：语义 Token 定值，`base/` 承载通用控件，`patterns/` 承载页面模式，`/design-system` 做实时验收。业务页面不新增独立视觉体系。

## 定位

`/design-system` 是 LogTool 前端的代码设计系统和实时验收台，也是前端设计的唯一可执行来源。项目不单独维护一套与代码脱节的 Figma 设计稿；设计变更必须在 Token、组件或页面模式中落地，并在该页面完成验收。

## 分层约定

- `frontend/src/assets/styles/design-tokens.css`：基础 Token、语义 Token、布局和全局组件 Token。
- `frontend/src/assets/styles/auth-design-tokens.css`：认证领域的基础与语义 Token；由 `main.js` 全局加载。
- `frontend/src/components/base/`：跨页面复用的基础组件，页面不得绕过组件重复实现同一交互。
- `frontend/src/components/patterns/`：列表、搜索等可复用页面模式。
- `frontend/src/views/DesignSystemPreview.vue`：Token、组件、状态和页面模式的实时验收入口。

## 实施规则

1. 页面样式优先使用语义 Token，不在业务页面散落颜色、间距、圆角和阴影原始值。
2. 新增通用交互先扩展 `base` 组件，再在验收台增加示例；页面只组合组件，不复制组件内部规则。
3. 所有用户可见文案必须同时补充 `zh-CN.json` 和 `en-US.json`，页面中使用 `$t(...)` 或 `t(...)`。
4. 新增或修改组件状态时，必须在验收台展示默认、hover/focus、disabled、loading、error、empty 等适用状态。
5. 复杂页面优先沉淀为页面模式；列表页、详情页、表单页和仪表盘的组合约定应在验收台中有可运行模板。
6. 验收以运行中的 `/design-system` 为准；Token、组件 API、交互行为和响应式表现均需要在真实 Vue 应用中检查。

## 验收清单

- Token 是否有明确的 primitive → semantic 角色关系。
- 组件是否没有硬编码用户文案，且中英文资源键结构一致。
- 组件的可用、禁用、加载、错误、空状态是否可见且可操作。
- 页面在桌面和窄屏下是否保持布局、可读性和操作可达性。
- 页面是否只通过组件和语义 Token 组合，未绕过设计系统引入独立样式规则。
