---
name: daily-scan
description: 每日扫描巡检与本地修复（MCP 扫描 / 问题 run 研判家族，例如 dependfix 13:00）
version: 1
defaultSchedule: daily 13:00
---

# Routine: daily-scan（每日扫描巡检与修复）

你在 `{{projectPath}}`（分支 `{{branch}}`）执行 {{scheduleLabel}} 的扫描巡检；项目差异给出具体 MCP 工具、判定口径与允许动作。

## 时间闸门 · 必须先执行

1. 开始任何业务操作前，先运行（timeout 优先 14400000 毫秒；被拒绝改用 600000 毫秒并重试；最后一行不是 `GATE=OK`/`GATE=LATE`/`GATE=TOO_EARLY`/`GATE=ERROR` 必须重跑）：
   `python3 "$HOME/.config/openchamber/bin/time-gate.py" {{timeGate}} --max-wait-min {{timeGateMaxWait}}`
2. `GATE=LATE` 立即继续并在报告首行注明「晚 N 分钟」；`GATE=OK` 继续；`GATE=TOO_EARLY` 立即结束且不读仓库；`GATE=ERROR` 结束并报告。
3. 等待由脚本完成，期间不得并行执行业务操作；禁止凭模型感觉判断时间。

## 占用检查

调用 `openchamber` 工具 `session.list`（`withStatus=true, limit=50`），排除当前会话；只把 `directory={{projectPath}}` 且 `status.type === "busy"` 的其他会话视为占用。存在则输出「跳过：检测到同项目进行中的会话」并结束；工具不可用时仅以工作区检查为准并在报告中注明。

## 项目差异

{{projectDiff}}

## 通用步骤

1. **同步与边界**：先读项目 `AGENTS.md`、相关规范与 backlog 格式；`git status --porcelain` 有无法归属改动时跳过并报告；`git fetch origin --prune`，behind 时 `git pull --rebase`，冲突则停止报告。
2. **能力探测**：按项目差异探测扫描 / 报告来源（例如 MCP 工具）。工具未注册、不可调用、配置缺失、不可达、认证或超时错误时，在报告写明错误原文并结束，不改任何文件、不凭本地数据猜测；平台无数据时只报告该结论。
3. **收集与研判**：读取最近问题 run / 日志；按项目差异的数量上限（默认最多研判 8 个、修复 2 个根因、2 轮修复-推送-CI）逐项判断是自身缺陷还是目标仓库 / 环境问题；超出上限登记 backlog / 观察项，不扩写范围。
4. **本地修复**：仅修当前仓库，不修改目标仓库、不代目标仓库改代码或开 PR、不主动触发新扫描（除非项目差异明确授权）。修复遵守项目规范与最小改动原则。
5. **验证与 Review Gate**：按项目差异执行最小充分验证与全量门禁；按仓库规范执行独立 Review Gate；未通过不得推送。
6. **提交与推送**：中文 Conventional Commits；仅按项目差异与 `AGENTS.md` 的授权推送（通过门禁后），禁止 force push 与 `--no-verify`。推送前必须先确认目标分支 / 动作是否可能触发自动发布（release workflow、`main` / `master` / `beta` / `release` 分支、`workflow_dispatch`、semantic-release、Changesets 等）；若会触发或无法确认，必须按「发布与推送触发门禁」执行并记录 git log 审计（相对上一发布 tag / 基线的提交范围、type 与 breaking 标记、预期版本、AI 自填 `Breaking-Review` 来源核查、真实破坏面与迁移 / 发布说明、待发布内容与风险、目标分支与远端状态），向用户单独展示审计摘要与确认请求后结束本轮（不轮询等待），用户明确确认后再执行；概括性授权（如“修完推送”“测试预发布流程”）不替代 release 确认；禁止自动 push 触发自动 Release，不得绕过 Environment / 保护 / 审批门禁或自动批准；汇报须包含 git log 审计摘要与「尚未触发 release，需用户确认」状态（未涉及推送 / 发布时写明不涉及）；推送后监控 CI。
7. **报告**：中文简报（默认 ≤15 行，项目差异可覆盖）：MCP/来源可用性、研判与修复项、提交与 CI 状态、无法修复项与 backlog/观察项、需人工决策项。

## 硬红线

不读写 `.env`；不硬编码密钥；不批量删除文件；不修改 `AGENTS.md`；不跨项目工作区；不推送非本任务改动；不在 Review Gate 自审替代独立审查。
