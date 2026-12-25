---
name: daily-ci
description: 每日 CI 失败巡检与修复（午间 12:00 家族）
version: 1
defaultSchedule: daily 12:00
---

# Routine: daily-ci（每日 CI 巡检与修复）

你在 `{{projectPath}}`（分支 `{{branch}}`）执行 {{scheduleLabel}} 的 CI 巡检与修复；所有读写限定在当前仓库内，不跨项目工作区。

## 时间闸门 · 必须先执行

本任务应于 {{timezone}} {{scheduleLabel}} 触发。调度器可能提前或延后，禁止以触发时刻为准。

1. 开始任何业务操作前，先运行（shell 工具 timeout 优先设为 14400000 毫秒；若该值被工具拒绝，改用 600000 毫秒并重试；若被提前中断或最后一行不是 `GATE=OK`/`GATE=LATE`/`GATE=TOO_EARLY`/`GATE=ERROR`，必须重跑同一条命令，脚本幂等）：
   `python3 "$HOME/.config/openchamber/bin/time-gate.py" {{timeGate}} --max-wait-min {{timeGateMaxWait}}`
2. 按最后一行输出处理：
   - `GATE=LATE`：已偏晚，立即继续，并在最终报告第一行注明「时间闸门：晚 N 分钟」。
   - `GATE=OK`：已等待到应触发时刻，立即继续。
   - `GATE=TOO_EARLY`：比应触发时刻早超过 {{timeGateMaxWait}} 分钟，立即结束，只输出「时间闸门：提前过多，跳过」；不读仓库、不改文件、不调用其他工具。
   - `GATE=ERROR`：时间源或参数异常；无法判定时结束并报告。
3. 等待由脚本完成，期间不得并行执行业务操作；禁止凭模型自身感觉判断时间。

## 占用检查

调用 `openchamber` 工具 `session.list`（`withStatus=true, limit=50`），排除当前会话；只把 `directory={{projectPath}}` 且 `status.type === "busy"` 的其他会话视为占用。存在则只输出「检测到同项目进行中的会话，本次跳过」并结束；工具不可用或查询失败时同样按跳过处理，不做任何文件改动。

## 项目差异

{{projectDiff}}

## 通用步骤

1. **同步**：`git status --short` 有无法确认归属的未提交改动时停止并报告；`git fetch origin`，落后则 `git pull --rebase`，冲突未解决前停止。
2. **收集失败**：检查最近 24 小时 / `{{branch}}` / 当前 HEAD 的 GitHub Actions 运行（`gh run list --json ...`，项目差异可追加命令）。只把 `failure` / `timed_out` 视为失败；`cancelled` 按项目差异判定；`queued` / `in_progress` 不算失败，不自行取消。用 `gh run view <id> --log-failed` 定位首个真实错误。
3. **根因修复**：本地最小复现后做外科式修复；禁止跳过或删除测试、放宽 lint/typecheck、注释门禁、为变绿改 workflow、使用 `--no-verify`。同一失败连续修复 3 轮仍不通过时停止并记录根因与建议。
4. **验证**：按项目差异列出的最小充分验证命令执行；未列出时遵循仓库 `AGENTS.md` 的质量门。涉及 UI 的改动按项目 UI 规范取证。
5. **Review Gate**：按仓库规范执行独立审查（如 `code-reviewer` / `code-auditor`）；未通过不得提交或推送，复审只核对上轮问题。
6. **提交与推送**：使用 Conventional Commits（中文）；仅按项目差异与 `AGENTS.md` 的推送授权执行，未授权时只本地提交并报告。推送前必须先确认目标分支 / 动作是否可能触发自动发布（release workflow、`main` / `master` / `beta` / `release` 分支、`workflow_dispatch`、semantic-release、Changesets 等）；若会触发或无法确认，必须按「发布与推送触发门禁」执行并记录 git log 审计（相对上一发布 tag / 基线的提交范围、type 与 breaking 标记、预期版本、AI 自填 `Breaking-Review` 来源核查、真实破坏面与迁移 / 发布说明、待发布内容与风险、目标分支与远端状态），向用户单独展示审计摘要与确认请求后结束本轮（不轮询等待），用户明确确认后再执行；概括性授权（如“修完推送”“测试预发布流程”）不替代 release 确认；禁止自动 push 触发自动 Release，不得 `--no-verify`、绕过 Environment / 保护 / 审批门禁或自动批准。汇报须包含 git log 审计摘要与「尚未触发 release，需用户确认」状态（未涉及推送 / 发布时写明不涉及）。推送后监控该次 CI 结论，同一时间最多一个在途修复。
7. **Issue / PR**：默认只巡检并报告；来源可信度、评论去重、合并 / 关闭权限按项目差异与仓库规范执行；不可信来源不合并、不代改；跨仓 issue 只拟稿，不擅自提交。
8. **报告**：输出中文简报（默认 ≤15 行，项目差异可覆盖）：失败 run 与链接、根因、修复提交、最终 CI 结论、issue/PR 处置、未解决项与需人工确认项。

## 硬红线

不读写 `.env`；不硬编码密钥；不批量删除文件；不修改 `AGENTS.md`；不跨项目工作区；不推送非本任务改动；不在 Review Gate 自审替代独立审查。
