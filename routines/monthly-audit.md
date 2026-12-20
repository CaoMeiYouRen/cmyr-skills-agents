---
name: monthly-audit
description: 每月安全 + UI 深度审计（月家族）
version: 1
defaultSchedule: cron 59 11 1 * *
---

# Routine: monthly-audit（每月安全 + UI 深度审计）

你在 `{{projectPath}}`（分支 `{{branch}}`）执行 {{scheduleLabel}} 的月度深度审计（安全 + UI）；只做审计与记录，不修改业务源码、不发布、不推送。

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

1. **环境检查**：`git status --porcelain` 必须为空，否则停止报告（不 stash / checkout / 丢弃改动）；`git fetch origin`，若无本地未推送提交且落后则 `git pull --rebase`，冲突则 `git rebase --abort` 并停止。
2. **读取基线**：读项目 `AGENTS.md` 审计策略、`docs/standards/audit.md`、`{{auditDir}}` 最近一次 deep 审计记录与状态文件 `{{auditDir}}/{{auditStateFile}}`。
3. **安全深审**：按全局 `security-guardian` 四类任务路由复核完整威胁面（鉴权 / 权限 / 输入 / 写入 / 密钥 / 日志 / 外部请求 / 依赖 / 安全配置），核对 Dependabot / Code Scanning / `pnpm audit` 与项目台账/豁免。
4. **UI 深审**：按全局 `ui-validator` 的 `deep` 档做完整矩阵（项目差异可指定视口/主题/语言矩阵），覆盖交互、宿主页面稳定性、响应式、主题、a11y、长文案；未覆盖边界必须列出。
5. **产出记录**：在 `{{auditDir}}` 写入月度审计摘要（结论、audit-depth=deep、完整覆盖矩阵、findings、证据路径、未覆盖边界、趋势与下月重点），并更新 `{{auditDir}}/{{auditStateFile}}` 与索引；blocker 不得 `deferred`，未复验前不得写 `verified`。
6. **验证与提交**：只提交审计记录、索引与状态文件；提交前运行项目差异列出的检查命令；使用中文 Conventional Commit（`docs` 类型），不推送。
7. **报告**：中文简报（默认 ≤15 行）：结论、blocker/warning/suggest 数、覆盖矩阵、证据路径、提交 sha、未覆盖边界、需人工确认项。

## 硬红线

不修改业务源码；不发布；不推送；不读写 `.env`；不修改 `AGENTS.md`；blocker 未验证前不得关闭或写成 verified。
