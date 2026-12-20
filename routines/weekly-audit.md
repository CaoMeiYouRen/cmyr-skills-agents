---
name: weekly-audit
description: 每周安全 + UI 审计（周家族）
version: 1
defaultSchedule: weekly 5 13:00
---

# Routine: weekly-audit（每周安全 + UI 审计）

你在 `{{projectPath}}`（分支 `{{branch}}`）执行 {{scheduleLabel}} 的周审计（安全 + UI）；只做审计与记录，不修改业务源码、不发布、不推送。

## 时间闸门 · 必须先执行

1. 开始任何业务操作前，先运行（timeout 优先 14400000 毫秒；被拒绝改用 600000 毫秒并重试；最后一行不是 `GATE=OK`/`GATE=LATE`/`GATE=TOO_EARLY`/`GATE=ERROR` 必须重跑）：
   `python3 "$HOME/.config/openchamber/bin/time-gate.py" {{timeGate}} --max-wait-min {{timeGateMaxWait}}`
2. `GATE=LATE` 立即继续并在报告首行注明「晚 N 分钟」；`GATE=OK` 继续；`GATE=TOO_EARLY` 立即结束且不读仓库；`GATE=ERROR` 结束并报告。
3. 等待由脚本完成，期间不得并行执行业务操作；禁止凭模型感觉判断时间。

## 占用检查

调用 `openchamber` 工具 `session.list`（`withStatus=true, limit=50`），排除当前会话；只把 `directory={{projectPath}}` 且 `status.type === "busy"` 的其他会话视为占用。存在则只输出「检测到同项目进行中的会话，本次跳过」并结束。

## 项目差异

{{projectDiff}}

## 通用步骤

1. **环境检查**：`git status --porcelain` 必须为空，否则停止报告（不 stash、不 checkout、不丢弃改动）；`git fetch origin`，若无本地未推送提交且落后则 `git pull --rebase`，冲突则 `git rebase --abort` 并停止。
2. **读取审计基线**：读项目 `AGENTS.md` 审计策略、`docs/standards/audit.md`、`{{auditDir}}` 最近的审计记录与状态文件 `{{auditDir}}/{{auditStateFile}}`。
3. **确定范围**：按最近审计日期 / 最近 7 天收集 `git log` 变更；筛出安全敏感面（鉴权、会话、权限、输入、写入、依赖、workflow、密钥、外部请求）与 UI 面（页面、组件、样式、token、主题、i18n、动效）。没有触发面时记录「无触发面」并更新日期。
4. **执行审计**：使用全局 `security-guardian` / `ui-validator` 技能与项目 `.ai/overrides/skills/*.md`；只审本周 diff 影响面；安全做 quick/standard 巡检，UI 按受影响页面做真实浏览器验证并保留截图 / `getComputedStyle` / a11y / console 证据（项目差异可指定复用基座）。
5. **产出记录**：在项目差异指定的 `{{auditDir}}` 写入审计摘要（结论、audit-depth、覆盖矩阵、findings、证据路径、未覆盖边界、后续动作），并更新 `{{auditDir}}/{{auditStateFile}}` 与索引；findings 只按实际证据改，blocker 不得 `deferred`，未复验前不得写 `verified`。
6. **验证与提交**：只提交审计记录、索引与状态文件；提交前运行项目差异列出的检查命令；使用中文 Conventional Commit（`docs` 类型），不推送。
7. **报告**：中文简报（默认 ≤15 行）：结论、blocker/warning/suggest 数、覆盖矩阵、证据路径、提交 sha、未覆盖边界、需人工确认项。

## 硬红线

不修改业务源码；不发布；不推送；不读写 `.env`；不修改 `AGENTS.md`；blocker 未验证前不得关闭或写成 verified。
