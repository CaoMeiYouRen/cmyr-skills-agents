# Routines（共享定时任务模板与项目差异）

> 共享 routine 模板只在 `cmyr-skills-agents` 维护；项目仓库只写 `.ai/routines/<routine>.md` 差异与参数。默认工具全部只读，只有显式 `--apply` 才会写 OpenChamber 调度配置。

## 1. OpenChamber 2.11.0 能力核实结论

已只读核对本机安装的 `@openchamber/web@2.11.0`（`openchamber schedule --help`、内置服务代码与 `~/.config/openchamber/projects/path_*.json`）：

| 能力 | 实际行为 | 对本任务的结论 |
| :--- | :--- | :--- |
| schedule | 存于项目配置 JSON 的 `scheduledTasks[]`；支持 daily / weekly / cron / once；`openchamber schedule create/update/delete/enable/disable/run` CLI 可用（非“无 API/CLI”）。prompt 固定存于任务，无运行时文件包含或变量替换。 | 可以用 CLI/control 做同步，但共享内容必须在同步时渲染进 prompt 或另寻读取方式。 |
| snippets | OpenCode snippet 文件（全局 `~/.config/opencode/snippet(s)/<name>.md`，项目 `.opencode/snippet(s)/<name>.md`），可通过 `#name` 在 prompt 中展开；scheduled task 的 dispatch 也会调用 `expandSnippets(prompt, projectPath)`。仅静态文本，不支持变量；有别名与展开次数上限。 | 可做“薄触发提示 + 全局静态模板”，但无法注入项目路径/时间/模型等参数，且全局 snippet 缺失会原样发送 `#name`，可靠性不足。 |
| loops | 项目 `.agents/loops/*.md` 与用户 `~/.agents/loops/*.md`；frontmatter 含 `name`、cron `schedule`、`model`，可选 `timezone`、`agent`、`check`、`enabled`（默认 false）；正文即 prompt。 | 文件化但同样没有模板继承/变量；把现有任务迁到 loop 需要改项目仓库文件，且当前 OpenChamber 的 schedule 状态/会话行为会切换。现阶段不采用。 |
| workflows | Workflow 脚本支持 cron/event/webhook triggers 与 `meta.args`、并发控制；面向多 agent 编排。 | 比当前单 session 定时任务重；可作后续独立评估，不作为本轮最小机制。 |
| 调度默认 | 全局并发 4、每项目并发 2、0–2s jitter、单次运行 30 分钟超时、墙钟检查 60s；daily/weekly/cron 无自动重试，仅 one-time 发送失败有重试。 | 5 个 12:00 与 5 个 18:00 任务超过全局并发 4，会排队；超时/慢启动与 aborted 风险须在迁移时登记。 |

**选定机制**：采用「共享模板 + 项目 `.ai/routines` 差异 → 渲染为完整 prompt → dry-run/diff → `--apply` 经 OpenChamber CLI 同步」。不选薄触发/全局 snippet 的原因：

- snippet 静态且无变量，项目路径、时间闸门、分支、规范目录等只能写死或依赖模型自行读文件；
- 依赖模型在每次触发时正确读取仓库 `.ai/...` 并合并，无法 fail-closed，误读/漏读会静默发生；
- 本项目已有单一来源与项目覆盖机制，渲染后写入 scheduledTasks 可审计、可 diff、可回滚，且不修改 OpenChamber 运行时。

## 2. 目录与 schema

```text
cmyr-skills-agents/
├── routines/
│   ├── README.md
│   ├── daily-ci.md          # 12:00 CI 巡检修复家族
│   ├── daily-todo.md        # 18:00 待办推进家族
│   ├── daily-scan.md        # 13:00 扫描/问题 run 研判家族（dependfix）
│   ├── weekly-audit.md      # 周审计家族
│   └── monthly-audit.md     # 月度深审家族
└── scripts/{check-routines,sync-routines,audit-openchamber-tasks,routines-lib}.mjs

<project>/
└── .ai/routines/
    ├── daily-ci.md          # 只写本项目差异与参数
    ├── daily-todo.md
    └── ...
```

### 2.1 共享模板 frontmatter

共享模板为平铺 `key: value` frontmatter + Markdown 正文：

```yaml
---
name: daily-ci
description: 每日 CI 失败巡检与修复（午间 12:00 家族）
version: 1
defaultSchedule: daily 12:00
---
```

要求：`name` 与文件名一致；`description`、`version` 非空；正文非空且必须包含 `{{projectDiff}}` 注入锚点；不得硬编码本机绝对路径（使用 `{{projectPath}}` 等系统参数）。

### 2.2 项目差异配置 `.ai/routines/<routine>.md`

示例（最小差异）：

```markdown
---
routine: daily-ci
task-name: caomei-todo 午间 CI 巡检修复
schedule: daily 12:00
timezone: Asia/Shanghai
model: opencode-go/deepseek-v4.1-flash
variant: max
agent: Full Stack Master (全栈大师)
branch: master
---

- 仓库：Nuxt 4 个人任务管理器；开始前读 `AGENTS.md`、`docs/standards/{git,ai-collaboration,planning,testing,audit}.md`、`docs/plan/todo.md`。
- 验证：`pnpm check`（必要时先定向 `pnpm test` / `pnpm typecheck` / `pnpm build`）。
- 推送：仅 CI 修复可推 master 触发验证；其他改动不推送。若该分支 / 推送可能触发自动发布，先按「发布与推送触发门禁」完成 git log 审计并停下等待用户明确人工确认。
```

**保留字段**：

| 字段 | 必填 | 说明 |
| :--- | :--- | :--- |
| `routine` | 是 | 模板名，必须与文件名一致 |
| `task-name` | 是 | OpenChamber 任务名，≤80 字符，项目内唯一，也是同步匹配键 |
| `schedule` | 是 | `daily HH:mm` / `weekly 0,1 HH:mm` / `cron <5 段>` / `once YYYY-MM-DD HH:mm` |
| `model` | 是 | `<providerID>/<modelID>` |
| `timezone` | 否 | 默认 `Asia/Shanghai`，必须是合法 IANA 时区 |
| `enabled` | 否 | 默认 `true`；`false` 对应禁用任务 |
| `variant` / `agent` | 否 | 模型变体 / agent 名称 |
| `time-gate` | 否 | 默认从 schedule 推导；显式设置与 schedule 推导不一致时告警 |
| `time-gate-max-wait-min` | 否 | 默认 180，正整数且 ≤1440 |
| `allow-snippet-syntax` | 否 | 默认 `false`；为 `true` 时允许 prompt 含 `#identifier`（OpenChamber 运行时会展开同名 snippet），否则报错 |

其他 frontmatter 字段是模板参数（如 `daily-ci` 的 `branch`，`daily-todo` 的 `branch`、`todoFile`，`weekly-audit`/`monthly-audit` 的 `branch`、`auditDir`、`auditStateFile`）。未知参数、缺失参数、重复 `task-name` / frontmatter key、重复渲染 prompt、非法路径/编码/时区/模型、超长 prompt（>20000 字符）、硬编码本机绝对路径（`/root`、`/home`、`/mnt`、`/Users`、`/opt`、`/var`、`/tmp`、`/srv` 及盘符路径）与未豁免的 `#identifier` snippet 语法均为校验错误；空项目差异正文、CRLF 行尾、时间闸门显式覆盖不一致为告警。

**系统参数**：`{{projectPath}}`、`{{projectName}}`、`{{scheduleLabel}}`、`{{timezone}}`、`{{timeGate}}`、`{{timeGateMaxWait}}`、`{{projectDiff}}`。`{{projectDiff}}` 注入 `.ai/routines/<routine>.md` 的 frontmatter 之后正文（原样，不二次插值）。

### 2.3 推送与发布门禁

项目的 routine 推送授权不替代 release 确认。会推送的模板（`daily-ci` / `daily-todo` / `daily-scan`）在推送前先判断目标分支 / 动作是否可能触发自动发布（release workflow、`main` / `master` / `beta` / `release` 分支、`workflow_dispatch`、semantic-release、Changesets 等）；若会触发或无法确认，必须执行并记录 git log 审计（相对上一发布 tag / 基线的提交范围、type 与 breaking 标记、预期版本、AI 自填 `Breaking-Review` 来源核查、真实破坏面与迁移 / 发布说明、待发布内容与风险、目标分支与远端状态），停下等待用户明确人工确认；概括性授权（如“修完推送”“测试预发布流程”）不替代 release 确认。详细政策见 [standards/gates.md](../standards/gates.md) §5；任何 routine 均不得自动 push 触发自动 Release、`--no-verify`、绕过 Environment / 保护 / 审批门禁或自动批准。只读审计模板（`weekly-audit` / `monthly-audit`）保持不发布、不推送。

## 3. 工具用法

```bash
# 校验共享模板（无项目参数时只校验 routines/）
node scripts/check-routines.mjs

# 校验共享模板 + 某项目 .ai/routines
node scripts/check-routines.mjs --project /path/to/project

# 只读 dry-run：渲染并比较 OpenChamber scheduledTasks（默认不写）
node scripts/sync-routines.mjs --project /path/to/project --dry-run

# 预览渲染 prompt / 完整 prompt diff
node scripts/sync-routines.mjs --project /path/to/project --dry-run --show-prompts --full-diff

# 确认后同步（仅显式 --apply 才调用 OpenChamber CLI）
node scripts/sync-routines.mjs --project /path/to/project --apply --openchamber-bin openchamber --port 8030

# 只读盘点现有 OpenChamber scheduledTasks 并映射 routine 家族/风险
node scripts/audit-openchamber-tasks.mjs
node scripts/audit-openchamber-tasks.mjs --json
```

同步按 `task-name` 精确匹配现有任务：缺失→`create`，字段不同→`update`（prompt 不同时输出 diff；仅 enabled 变化时只发 `enable`/`disable`），一致→`noop`。dry-run 读取磁盘 OpenChamber 项目配置（默认路径支持 `OPENCHAMBER_DATA_DIR`）；`--apply` 写入前会先通过 OpenChamber CLI `schedule list --dir <project> --json` 拉取目标实例的实时任务作为计划来源，避免磁盘配置与运行实例不一致时重复创建。`--apply` 失败即停止并返回非零；同名任务重复或来自 loop 文件时报错，不做错误覆盖。所有命令默认只读，不在未授权时修改 OpenChamber 配置或项目仓库。

## 4. 现有 5 项目 15 任务只读映射（2026-12-21）

| 项目 | 任务 | 家族 | 调度 | 迁移注意 |
| :--- | :--- | :--- | :--- | :--- |
| caomei-auth | 阶段待办推进 | daily-todo | daily 18:00 | 时间闸门 18:00 一致；差异迁 `.ai/routines/daily-todo.md`（认证项目安全面/验证命令/推送授权） |
| caomei-auth | CI 失败巡检修复 | daily-ci | daily 12:00 | 时间闸门 12:00 一致；漏洞研判/安全公告本地化规则迁项目差异 |
| caomei-todo | 午间 CI 巡检修复 | daily-ci | daily 12:00 | **首选试点**：结构最简单，2 个任务与家族一一对应，时间闸门一致 |
| caomei-todo | 傍晚待办推进 | daily-todo | daily 18:00 | 与试点同批迁移；保留 Nuxt 4、todo/roadmap、`pnpm check`、推送授权差异 |
| caomei-ui | CI 与 Issue/PR 日巡检 | daily-ci | daily 12:00 | 来源判定/去重/合并规则迁项目差异 |
| caomei-ui | Phase 待办推进 | daily-todo | daily 18:00 | 9 步收口协议与分支/PR 规则迁项目差异 |
| caomei-ui | 月度深度审计 | monthly-audit | cron `59 11 1 * *`（禁用） | **缺少时间闸门**，迁移时由模板自动补 11:59 |
| caomei-ui | 周审计（轻量 + 定向） | weekly-audit | weekly 5 13:00 | **缺少时间闸门**，迁移时由模板自动补 13:00；`auditDir=docs/design/governance`、`auditStateFile=audit-state.json` |
| dependfix | 午间 CI 与 PR 巡检修复 | daily-ci | daily 12:00 | 平台 e2e / lockfile / Mergify 规则迁项目差异 |
| dependfix | 傍晚待办推进 | daily-todo | daily 18:00 | 项目规范/门禁命令迁项目差异 |
| dependfix | 午后 dependfix 扫描巡检修复 | daily-scan | daily 13:00 | `execution.permissionAutoAccept=true`、最近一次 `This operation was aborted`；CLI 同步不管理 permissionAutoAccept，需人工确认；MCP 规则迁项目差异 |
| momei | 每日 CI 与 issue/PR 修复 | daily-ci | daily 12:00 | 漏洞研判 + issue/PR 来源规则迁项目差异 |
| momei | 每日待办推进 | daily-todo | daily 18:00 | Nuxt 4/墨梅规范、PDTFC+ 与阶段收口规则迁项目差异 |
| momei | momei 周审计（安全 + UI） | weekly-audit | cron `0 13 * * 5` | **时间闸门 21:00 与调度 13:00 不一致**，迁移时纠正；`auditDir=docs/reports/audit`、`auditStateFile=audit-status.json` |
| momei | momei 月度深审（安全 + UI） | monthly-audit | cron `59 11 1 * *`（禁用） | **时间闸门 10:00 与调度 11:59 不一致**，迁移时纠正 |

> 上表任务名为便于阅读省略了部分项目前缀；实际 `task-name` 必须与 OpenChamber 现有任务名完全一致（例如 `caomei-todo 午间 CI 巡检修复`、`caomei-ui 周审计（轻量 + 定向）`、`momei 每日 CI 与 issue/PR 修复`），否则同步会按新任务 `create`。用 `node scripts/audit-openchamber-tasks.mjs --json` 可查看精确名称。

盘点结论：13 启用 / 2 禁用；家族分布 `daily-ci=5`、`daily-todo=5`、`weekly-audit=2`、`monthly-audit=2`、`daily-scan=1`；`daily 12:00` 与 `daily 18:00` 各有 5 个启用任务，超过 OpenChamber 默认全局并发 4；4 个任务时间闸门有缺口（caomei-ui 周/月缺失，momei 周/月时刻不一致）；1 个任务最近运行 aborted。所有 15 个 prompt 都硬编码了 `/root/projects/...` 路径，迁移时由 `{{projectPath}}` 渲染。

## 5. 推荐试点迁移（caomei-todo）

1. 在 caomei-todo 仓库新增 `.ai/routines/daily-ci.md`、`.ai/routines/daily-todo.md`（仅差异与参数，结构参考 §2.2）。
2. 在 cmyr-skills-agents 运行 `node scripts/check-routines.mjs --project /path/to/caomei-todo`。
3. 运行 `node scripts/sync-routines.mjs --project /path/to/caomei-todo --dry-run --json` 核对 create/update/noop 与 prompt diff；确认项目特化内容无丢失。
4. 用户确认后授予 `--apply`；同步后再次 dry-run 应全部 `noop`（幂等），再在 OpenChamber 执行一次手动 `schedule run` 验证完整流程。
5. 试点稳定后再按 caomei-auth → dependfix → caomei-ui → momei 顺序分批迁移；每批独立提交与回退。

## 6. 风险与后续

- **时间闸门慢/aborted**：当前 time-gate 依赖外部 SNTP + 最长 180 分钟等待，历史有约 5.3 小时延迟与 1 次 aborted；OpenChamber 默认单次运行 30 分钟超时，长等待有被中断风险。本轮模板保留显式时间闸门与 GATE 处理；后续可另立 watchdog 任务（检查 `state.lastStatus/lastError`、重武装/重试策略、替代系统调度）。
- **并发**：12:00/18:00 各 5 个 > 全局并发 4，任务排队且 jitter 仅 0–2s；迁移时可错峰（只改项目差异 `schedule`）或后续评估提高并发。
- **重试**：daily/weekly/cron 失败不自动重试；是否补 watchdog/手动重跑需用户决定。
- **路径可移植性**：模板用 `{{projectPath}}` 等系统参数，项目差异禁止硬编码 `/root`、`/home`、`/mnt`、盘符路径；`$HOME/.config/openchamber/bin/time-gate.py` 为运行时依赖，需在各机器准备。
- **未执行**：本轮未写入真实 OpenChamber schedules、未修改其他项目仓库、未安装全局 snippet/skill、未推送。

## 7. 待用户确认

1. 是否批准 caomei-todo 试点：在项目仓库写入 `.ai/routines` 并 `--apply` 更新两条实际调度。
2. 全局共享模板是否需要同步到其他机器或安装为 snippet/skill（本方案渲染进 prompt，不依赖全局安装）。
3. 时间闸门慢/aborted 的处理：先保留 time-gate + 细化 watchdog，还是迁移到 systemd/其他调度。
4. 12:00/18:00 是否错峰；是否把 watchdog 另立任务。
5. `dependfix` 的 `permissionAutoAccept`、Mergify/外部 PR 规则是否保持现行语义。
