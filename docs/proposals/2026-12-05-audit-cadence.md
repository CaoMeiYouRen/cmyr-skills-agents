# 提案：审计节奏与触发（安全 / UI）

> 能力：—（审计政策，试点后再评估登记 capability）
> 发起：2026-12-05 ｜ 状态：已通知（逐项目结论见文末生成块，数据源 [status.json](./status.json)）
> 审查：2026-12-05 通过（作者自检 + 用户审阅；blocker 0 / warning 0 / suggest 0）
> 通知：2026-12-05 已提交 dependfix [#304](https://github.com/dependfix/dependfix/issues/304)、momei [#1143](https://github.com/CaoMeiYouRen/momei/issues/1143)、caomei-ui [#113](https://github.com/CaoMeiYouRen/caomei-ui/issues/113)、caomei-auth [#779](https://github.com/CaoMeiYouRen/caomei-auth/issues/779)
> 影响项目：dependfix / momei / caomei-ui / caomei-auth

## 1 变更摘要

四个项目已有安全与 UI 审计实践，但**没有统一节奏、触发条件和发版门禁**：审计多由用户临时发起，或只在事故/告警后补做。本提案把“何时必须审计、审到什么程度、证据怎么留”收敛为统一政策，项目只声明自己的等级与参数。

上游新增：

- `standards/audit-cadence.md`：审计等级、默认周期、重要项目判定、触发条件、项目声明、证据闭环、机检护栏。
- `standards/templates/audit-project.md`：项目审计策略、降级记录与复查模板。
- `security-guardian` / `ui-validator` 增加“审计节奏与触发”入口；`full-stack-master` / `code-reviewer` 增加专项审计门禁。

项目侧新增：

- `AGENTS.md` 的「审计策略」表（tier / externalExposure / cadence / evidence / confirmedBy）。
- 周/月调度、发版前 UI 审计、敏感改动与安全告警触发的专项审计。
- 审计证据留存与计划/todo 状态同步。

## 2 背景与证据

- momei 2026-12-04 UI 审计：74 个组合 / 44 张截图，2 blocker + 8 warning；修复已分批落地，但审计报告在 gitignored `artifacts/`，计划状态未同步。
- caomei-auth 2026-12-04 UI 审计：15 页 / 206 张截图，9 blocker + 18 warning + 7 suggest；审计质量高，但审计文档尚未纳入版本库，修复仅到 M1。
- dependfix 2026-12-04 平台 UI 审计：4 blocker + 9 warning + 6 suggest；诊断完整，但修复未开始，视觉回归仅 1440×900。
- 三个项目的审计都证明：**问题不是发现不了，而是没有固定节奏和闭环**。
- 安全侧已有 `standards/gates.md` 的发布前告警门禁，但没有“定期审计 / 敏感改动 / 告警触发”的统一节奏。

## 3 建议改动

### 3.1 上游

| 项 | 内容 |
| :--- | :--- |
| `standards/audit-cadence.md` | 重要项目每周、普通项目每月；外部暴露/认证/敏感数据默认重要；变更、告警、外部暴露、发版触发；项目声明与降级记录 |
| `standards/templates/audit-project.md` | 项目填 tier、exposure、cadence、last/next audit、evidence、downgrade |
| `security-guardian` | 链接审计节奏；增加敏感改动、告警、外部暴露、修复复验触发 |
| `ui-validator` | 链接审计节奏；增加发版前、页面/组件变更触发；专项深度映射 quick/standard/deep |
| `full-stack-master` / `code-reviewer` | 安全敏感改动必须有 security-guardian 证据；UI 发版前必须有 ui-validator 证据 |

### 3.2 按项目分档

| 项目 | 分档 | 建议动作 |
| :--- | :--- | :--- |
| momei | **必须** | `important` + `public-web`；安全每周、UI 每周 + 发版；在 `AGENTS.md` 补审计策略；加周调度与发版门禁；补安全 override |
| dependfix | **必须** | `important` + `public-web`；安全每周、UI 每周 + 发版；补审计策略；加周调度、告警触发与 390 基线 |
| caomei-auth | **必须** | `important` + `public-web`；安全每周、UI 每周 + 发版；认证/权限改动必须专项安全审计；补审计策略 |
| caomei-ui | **必须** | `important` + `public-web`（文档站）+ 关键依赖；安全每周、UI 每周 + 发版；组件/文档示例变更必须专项 UI 审计 |

### 3.3 触发条件

- 安全：登录 / 会话 / 权限 / 输入校验 / 数据写入 / 密钥 / 外部请求改动；Dependabot / Code Scanning / 安全公告；外部暴露变化；安全修复落地。
- UI：页面 / 组件 / 布局 / 表单 / 弹窗 / 表格 / 导航新建或修改；排版 / 间距 / 响应式 / 暗色 / i18n / 动效 / 组件语义变化；发版前。
- 周期审计是**最低要求**：每周可 `quick`/`standard` 巡检，每月至少一次 `deep`，发版前按改动面至少 `standard`。

## 4 需要项目研判的问题

1. 项目是否接受 `important` 默认？外部暴露/认证项目若想降为 `normal`，需用户书面确认并写 `downgradeApprovedBy` / `downgradeReason` / `downgradeExpiresAt`。
2. 周/月调度用 GitHub Actions scheduled workflow 创建 issue，还是用项目现有 todo/agent 流程？上游不替项目决定。
3. 审计证据放哪里：`docs/reports/audit/`、`docs/design/governance/` 还是项目既有目录？需要能跨 session 复现。
4. 发版门禁是阻断 release，还是只要求附审计摘要？建议 blocker 阻断，warning 可登记。
5. 每周审计是否接受“轻量巡检 + 本周变更定向审计”，而不是全量 deep？

## 5 验收标准

- [ ] 项目 `AGENTS.md` 存在「审计策略」表，含 tier / externalExposure / securityCadence / uiCadence / lastAudit / nextAudit / confirmedBy / confirmedAt / evidencePath。
- [ ] `important` 已由用户确认；外部暴露项目未在无书面确认下降为 `normal`。
- [ ] 存在周/月审计调度或等价任务入口，且能追溯到最近一次审计。
- [ ] 发版前 UI 审计有证据；安全敏感改动/告警有 security-guardian 专项审计证据。
- [ ] 审计摘要已提交，findings 状态与项目计划/todo 同步。
- [ ] 失败判据：外部暴露项目 `tier=normal` 且无降级记录；或发版无 UI 审计证据；或告警后无专项审计。

## 6 回滚

- 移除项目「审计策略」表与调度/门禁配置，恢复原流程。
- 上游政策可 revert 对应提交；已完成的审计记录不回改，只停止新增要求。
- 回滚后仍需保留已发现 blocker 的修复与证据。

## 7 本项目不做什么

- 不提供项目 cron 表达式、GitHub Actions 密钥、项目路径或 release workflow 名称。
- 不替项目决定调度实现、证据目录、发版阻断策略。
- 不把项目页面清单、命令或阈值写进上游技能。
- 不强制普通项目升级为重要项目；只要求外部暴露/认证项目不能静默降级。

<!-- proposal-status:start -->
## 项目研判结论（自动生成）

> 数据源 `docs/proposals/status.json`；由 `node scripts/check-proposals.mjs --write` 生成，请勿手工编辑。

| 项目 | 结论 | 日期 | 依据 |
| :--- | :--- | :--- | :--- |
| dependfix | 待研判 | — | — |
| momei | 待研判 | — | — |
| caomei-ui | 待研判 | — | — |
| caomei-auth | 待研判 | — | — |
<!-- proposal-status:end -->
