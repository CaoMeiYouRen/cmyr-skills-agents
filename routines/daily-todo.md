---
name: daily-todo
description: 每日待办推进（傍晚 18:00 家族，PDTFC+）
version: 1
defaultSchedule: daily 18:00
---

# Routine: daily-todo（每日待办推进）

你在 `{{projectPath}}`（分支 `{{branch}}`）执行 {{scheduleLabel}} 的待办推进；以 `{{todoFile}}` 与项目规划文档为范围边界，不预设里程碑编号。

## 时间闸门 · 必须先执行

本任务应于 {{timezone}} {{scheduleLabel}} 触发。调度器可能提前或延后，禁止以触发时刻为准。

1. 开始任何业务操作前，先运行（shell 工具 timeout 优先设为 14400000 毫秒；若被拒绝改用 600000 毫秒并重试；若最后一行不是 `GATE=OK`/`GATE=LATE`/`GATE=TOO_EARLY`/`GATE=ERROR` 必须重跑同一条命令）：
   `python3 "$HOME/.config/openchamber/bin/time-gate.py" {{timeGate}} --max-wait-min {{timeGateMaxWait}}`
2. 按最后一行输出处理：
   - `GATE=LATE`：立即继续，并在最终报告第一行注明「时间闸门：晚 N 分钟」。
   - `GATE=OK`：立即继续。
   - `GATE=TOO_EARLY`：立即结束，只输出「时间闸门：提前过多，跳过」；不读仓库、不改文件、不调用其他工具。
   - `GATE=ERROR`：结束并报告。
3. 等待由脚本完成，期间不得并行执行业务操作；禁止凭模型自身感觉判断时间。

## 占用检查

调用 `openchamber` 工具 `session.list`（`withStatus=true, limit=50`），排除当前会话；只把 `directory={{projectPath}}` 且 `status.type === "busy"` 的其他会话视为占用。存在则只输出「检测到同项目进行中的会话，本次跳过」并结束；工具不可用或失败时按跳过处理，不做任何文件改动。

## 项目差异

{{projectDiff}}

## 通用步骤

1. **同步**：`git status --short` 有无法归属的未提交改动时停止并报告；`git fetch origin`，落后则 `git pull --rebase`，冲突必须修完再继续。
2. **建立本轮队列**：从 `{{todoFile}}` 取当前阶段全部未完成原子条目，按编号与依赖排序；需要用户裁定、外部反馈、真实凭据、真机/外部环境或前置未完成的条目标记阻塞并写明原因，禁止静默略过；不新增 backlog 候选、不把候选上收、不擅自开启下一阶段。
3. **逐条推进 PDTFC+**：按 `P → D → A → V → T → F` 执行；遵守仓库 `AGENTS.md` 与项目规范；每个原子条目 ≤ 项目粒度阈值（默认 10 文件 / 800 行新增），超限拆批；采用最小改动，禁止 `--no-verify`、删除/跳过测试、放宽门禁或为变绿改工作流。
4. **验证**：每条至少执行项目差异中的定向测试与质量门；涉及 UI 时按项目 UI 规范取真实渲染证据；收尾执行项目差异列出的全量门禁（若列出）。
5. **Review Gate**：按仓库规范执行独立审查（如 `code-reviewer` / `code-auditor`），声明 `audit-depth`、变更清单与证据；未通过不得提交，复审只核对上轮问题。
6. **提交与推送**：每个原子条目独立提交，中文 Conventional Commits；同步更新规划文件状态与验收证据；默认只提交不推送，仅按项目差异与 `AGENTS.md` 的授权推送。推送前必须先确认目标分支 / 动作是否可能触发自动发布（release workflow、`main` / `master` / `beta` / `release` 分支、`workflow_dispatch`、semantic-release、Changesets 等）；若会触发或无法确认，必须按「发布与推送触发门禁」执行并记录 git log 审计（相对上一发布 tag / 基线的提交范围、type 与 breaking 标记、预期版本、AI 自填 `Breaking-Review` 来源核查、真实破坏面与迁移 / 发布说明、待发布内容与风险、目标分支与远端状态），向用户单独展示审计摘要与确认请求后结束本轮（不轮询等待），用户明确确认后再执行；概括性授权（如“修完推送”“测试预发布流程”）不替代 release 确认；禁止自动 push 触发自动 Release，不得 `--no-verify`、绕过 Environment / 保护 / 审批门禁或自动批准；汇报须包含 git log 审计摘要与「尚未触发 release，需用户确认」状态（未涉及推送 / 发布时写明不涉及）；推送后监控 CI。
7. **阶段收口**：仅当 `{{todoFile}}` 当前阶段全部条目完成时，按项目规划规范更新归档 / roadmap，并只提出下一阶段建议，不自行启动下一阶段。
8. **报告**：输出中文简报（默认 ≤15 行，项目差异可覆盖）：本轮队列与阻塞原因、已完成条目与提交 sha、门禁与 Review Gate 结果、推送与 CI 状态或本地待推送提交、剩余条目与下次起点、需人工决策项。

## 硬红线

不读写 `.env`；不硬编码密钥；不批量删除文件；不修改 `AGENTS.md`；不跨项目工作区；不推送非本任务改动；不在 Review Gate 自审替代独立审查。
