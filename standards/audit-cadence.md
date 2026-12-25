# 审计节奏与触发（audit-cadence）

> 本文件是安全审计与 UI 审计的**跨技能、跨项目政策源**。`security-guardian` 与 `ui-validator` 只链接本文件，不重复周期数值；项目侧参数写入项目 `AGENTS.md` 与 `.ai/overrides/skills/*.md`。
> 目标：让“定期审计 + 变更触发 + 告警触发 + 发版门禁”可执行、可复查，而不是一句口号。

## 1. 审计等级与默认周期

| 等级 | 安全审计 | UI 审计（有前端时） | 发版 |
| :--- | :--- | :--- | :--- |
| `important` | 每周至少一次 | 每周至少一次 | 每次发版前至少一次 UI 审计 |
| `normal` | 每月至少一次 | 每月至少一次 | 每次发版前至少一次 UI 审计 |

- 周期是**最低要求**，不是上限；项目可以更频繁。
- “每周 / 每月”是节奏预算，不是每次都要全量深审：
  - 每周：`quick` / `standard` 巡检 + 对本周变更做定向审计；
  - 每月：至少一次 `deep` 或完整矩阵审计；
  - 发版前：按改动面至少 `standard`，涉及布局 / 排版 / i18n / 主题时 `deep`。
- 无 UI 面的项目，UI 审计记为“不适用”，但安全审计仍按等级执行。
- 无外部访问、无认证、无敏感数据的内部工具可声明 `normal`；是否 `important` 见 §2。

## 2. 重要项目判定

满足任一条即默认 `important`：

1. 提供公网 Web / API / 其他外部访问能力。
2. 涉及登录、会话、权限、身份、租户边界或敏感数据。
3. 是其他项目的关键依赖（库、模板、认证服务、基础设施）。
4. 近期有安全告警、安全修复或高频发版。
5. 用户明确指定为重要项目。

**Fail-safe**：`externalExposure` 不是 `none` 时，默认按 `important` 处理；要降为 `normal`，必须在项目 `AGENTS.md` 写 `downgradeApprovedBy`、`downgradeReason`、`downgradeExpiresAt`，由用户书面确认。没有确认时，机检按 `important` 处理。

## 3. 触发条件

### 3.1 安全审计

以下任一情况至少触发一次专项安全审计：

- 改动触及登录、会话、权限、角色、租户边界、输入校验、数据写入、文件访问、外部请求、密钥、日志脱敏或安全配置。
- 出现 Dependabot / Code Scanning / 安全公告（含 dismissed / fixed 待复验）。
- 外部访问面变化（新增公开路由、开放端口、第三方回调、上传能力、SSRF 面）。
- 安全修复落地后（按 `security-guardian` 的 D 类复验，不以“已改代码”代替）。
- 发版包含上述安全敏感改动时。

### 3.2 UI 审计

以下任一情况至少触发一次专项 UI 审计：

- 新建或修改页面、组件、布局、表单、弹窗、表格、导航。
- 改动排版、间距、对齐、截断、响应式、暗色、i18n、动效或组件语义。
- 改动设计 token、组件库、主题、字体、图标体系。
- 每次发版前。
- 组件库项目（如 caomei-ui）的组件行为 / 样式 / 文档示例变化。

专项 UI 审计深度按改动面选择：

| 改动面 | 最低深度 |
| :--- | :--- |
| 单组件、局部样式、纯 token | `quick` |
| 页面、表单、表格、响应式、弹窗 | `standard` |
| 排版 / 布局 / i18n / 主题 / 跨路由 / 设计系统 | `deep` |

纯视觉回归（`toHaveScreenshot`）只证明“没漂移”，不算 UI 审计。

## 4. 项目声明与确认

项目在 `AGENTS.md` 声明「审计策略」；细节多时由一行链接到 `docs/standards/audit.md`。

```md
## 审计策略

| 项 | 值 |
| :--- | :--- |
| tier | important |
| externalExposure | public-web |
| securityCadence | weekly |
| uiCadence | weekly + release |
| lastAudit | 2026-12-05 |
| nextAudit | 2026-12-12 |
| confirmedBy | owner |
| confirmedAt | 2026-12-05 |
| evidencePath | docs/reports/audit/ |
```

- **项目 agent 提案**：按 §2 判据给出 `important` / `normal` 建议，附外部暴露面、认证/数据敏感度、发布频率、依赖关系。
- **用户确认**：`important` 必须由用户确认；`normal` 可默认，但外部暴露 / 认证类项目不能自我降级。
- **重评时机**：外部暴露、认证方式、数据范围、发布节奏变化时立即重评；否则至少每年复查一次。
- **未声明时**：按 `normal` 默认；若检测到外部暴露，按 `important` 处理并提示补声明。
- **项目模板**：[audit-project.md](./templates/audit-project.md) 提供审计策略、触发条件与降级记录骨架。

## 5. 证据与闭环

### 5.1 安全审计证据

- 审计范围、威胁面、发现（含严重级别 / 可利用性 / 影响）、修复或缓解、复验结果、残余风险。
- 告警类审计必须写清：数据源、读取时间、状态（open / dismissed / fixed）、是否命中、豁免依据。
- 修复类必须按 `security-guardian` 的 D 类给出“修复前失败 / 修复后通过 / 绕过用例 / 对称入口 / fail-closed”证据。

### 5.2 UI 审计证据

- 结论、audit-depth、覆盖矩阵、findings、状态（`open` / `fixed` / `verified` / `deferred`）、before/after 证据、未覆盖边界。
- 证据按 `ui-validator` 的 `references/report-template.md` 输出；原始截图可放 gitignored `artifacts/`，但必须提交精简审计摘要。

### 5.3 闭环

- 审计结论为 `Reject` 时不得进入发版；blocker 必须关闭并 `verified`。
- 审计摘要与项目计划 / todo 同步更新；未同步视为未闭环。
- `deferred` 必须写原因、后续载体与复查条件；blocker 不得 `deferred`。
- 审计通过不等于 release 授权：任何发版 / release / 发布触发另按 [gates.md](./gates.md) §5 完成用户明确人工确认与 git log 审计（概括性授权不替代）。

## 6. 机检护栏

项目侧检查（可脚本化）至少覆盖：

- `externalExposure != none` 且 `tier == normal`，缺少 `downgradeApprovedBy` / `downgradeReason` / `downgradeExpiresAt` → 失败或告警。
- `lastAudit + cadence < today` → 提示逾期。
- `AGENTS.md` 缺少「审计策略」→ 提示补声明。
- 发版 workflow 未检查 UI / 安全审计证据 → 提示补门禁。

上游可提供检查脚本模板；项目侧接入 CI 或 setup 脚本。

## 7. 不放在本文件

- 具体 cron 表达式、GitHub Actions 密钥、项目路径、workflow 名称、页面清单、命令。
- 这些属于项目参数，写入项目 `AGENTS.md`、`.ai/overrides/skills/*.md` 或 `docs/standards/*`。
- 本文件只定义“何时必须审计、审到什么程度、证据要求”，不替项目决定实现方式。

## 8. 相关

- [Security Guardian](../skills/security-guardian/SKILL.md)
- [UI Validator](../skills/ui-validator/SKILL.md)
- [发布前安全门禁](./gates.md)
- [项目覆盖层约定](../skills/skill-creator/references/project-overlay.md)
