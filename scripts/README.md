# Scripts

## 可用脚本

### `sync-skills.mjs`

将项目 `skills/` 目录下的技能增量同步到全局技能目录。只同步有更新（文件较新）或新增的技能，不删除目标目录中已有的其他文件。

```bash
# 预览同步计划（不实际复制）
node scripts/sync-skills.mjs --dry-run

# 执行同步（自动发现目标目录）
node scripts/sync-skills.mjs

# 指定目标目录
node scripts/sync-skills.mjs --target C:\Users\CaoMeiYouRen\.claude\skills

# 强制覆盖（忽略文件时间比较）
node scripts/sync-skills.mjs --force
```

**参数**：

| 参数 | 说明 |
|------|------|
| `--target, -t <path>` | 手动指定目标目录（默认自动发现） |
| `--dry-run, -n` | 预览模式，不实际复制文件 |
| `--force, -f` | 强制覆盖，忽略文件时间比较 |
| `--help, -h` | 显示帮助信息 |

**目标目录自动发现顺序**：

1. `~/.copilot/skills`
2. `~/.claude/skills`
3. `~/.config/opencode/skills`
4. 若均不存在 → 提示通过 `--target` 手动指定

### `sync-agents.mjs`

将项目 `agents/*.agent.md` 增量同步到全局 agent 目录。只同步内容有差异或缺失的 agent 文件，不删除目标目录中已有的其他 agent。默认排除 `manifest.json` 中 `deprecated.agents` 列出的已弃用 agent；显式 `--agent` 指定已弃用 agent 时会报错。

```bash
# 预览同步计划（不实际复制）
node scripts/sync-agents.mjs --dry-run

# 执行同步（自动发现目标目录）
node scripts/sync-agents.mjs

# 只同步指定 agent 到所有已存在的全局目录
node scripts/sync-agents.mjs --agent full-stack-master,product-manager,ui-validator --all-targets

# 指定目标目录
node scripts/sync-agents.mjs --target ~/.config/opencode/agents
```

**参数**：

| 参数 | 说明 |
|------|------|
| `--target, -t <path>` | 手动指定目标目录（默认自动发现，可重复或逗号分隔） |
| `--all-targets` | 同步到所有已存在的全局 agent 目录 |
| `--agent, -a <name>` | 只同步指定 agent（可重复或逗号分隔；已弃用 agent 会报错） |
| `--dry-run, -n` | 预览模式，不实际复制文件 |
| `--force, -f` | 强制覆盖，忽略内容比较 |
| `--help, -h` | 显示帮助信息 |

**目标目录自动发现顺序**：

1. `~/.copilot/agents`
2. `~/.claude/agents`
3. `~/.config/opencode/agents`

### `check-project-ai-assets.mjs`

只读校验下游项目的 AI 资产是否符合「上游 canonical + 全局安装 + 项目覆盖层」模型。不会修改项目文件，也不会自动安装全局资产。校验范围：

1. 项目本地 `.github/skills|agents`（及根目录 `skills|agents`）不得 vendor canonical 技能 / agent，也不得保留已弃用的 canonical 本地副本；项目自有能力允许保留。
2. `.ai/overrides/{skills,agents}/<name>.md` 必须指向 canonical 或项目本地资产；frontmatter 若存在须合法（缺失时告警）；附属目录 `<name>/*.md` 必须被覆盖文件索引；疑似抄写核心条款时告警。
3. `.ai/manifest.json` 若存在，逐文件校验 sha256，并提示来源 commit 落后与 l0Selection 差异。
4. 默认检查全局技能 / agent 是否已安装并给出安装命令提示（告警）；CI 可传 `--skip-global`。

```bash
# 校验单个项目（本地开发：包含全局安装提示）
node scripts/check-project-ai-assets.mjs --project /path/to/project

# 校验多个项目并输出 JSON；CI 中跳过全局目录检查
node scripts/check-project-ai-assets.mjs --project /path/a,/path/b --skip-global --json

# 把 warning 也视为失败
node scripts/check-project-ai-assets.mjs --project /path/to/project --strict
```

**参数**：

| 参数 | 说明 |
|------|------|
| `--project, -p <path>` | 项目根目录（可重复或逗号分隔） |
| `--home <path>` | 检查全局目录使用的 home，默认当前用户 home |
| `--skip-global` | 跳过全局技能 / agent 安装检查（CI 推荐） |
| `--strict` | 把 warning 也视为失败 |
| `--json` | 输出 JSON |
| `--help, -h` | 显示帮助信息 |

**退出码**：`0` 通过；`1` 存在 error（或 `--strict` 下存在 warning）；`2` 参数或文件错误。

### `sync-agents-md.mjs`

将 `global/AGENTS.md` 同步到各 AI 工具的全局配置目录。只在源文件比目标文件更新时才覆盖。

```bash
# 预览同步计划（不实际复制）
node scripts/sync-agents-md.mjs --dry-run

# 执行同步（自动发现所有已安装工具的配置目录）
node scripts/sync-agents-md.mjs

# 指定单个目标文件
node scripts/sync-agents-md.mjs --target ~/.config/opencode/AGENTS.md

# 强制覆盖（忽略文件时间比较）
node scripts/sync-agents-md.mjs --force
```

**参数**：

| 参数 | 说明 |
|------|------|
| `--target, -t <path>` | 手动指定目标文件路径（默认同步到所有已发现的目录） |
| `--dry-run, -n` | 预览模式，不实际复制文件 |
| `--force, -f` | 强制覆盖，忽略文件时间比较 |
| `--help, -h` | 显示帮助信息 |

**自动发现的目标**：

1. `~/.claude/CLAUDE.md`
2. `~/.config/opencode/AGENTS.md`
3. `~/.copilot/AGENTS.md`
4. `~/.cursorrules`

### `setup-ai.mjs`

创建符号链接，将项目中的 agents / skills 目录与 AGENTS.md 映射到常见 AI 助手的配置目录。跨平台（Windows 使用 junction / 文件符号链接，POSIX 使用相对路径符号链接），自动遍历所有 git worktree。

```bash
node scripts/setup-ai.mjs
```

创建的链接映射（权威源为顶层 `agents/`、`skills/`、`AGENTS.md`）：

| 目标 | 源 |
|------|-----|
| `.github/agents` | `agents/` |
| `.github/skills` | `skills/` |
| `.claude/agents` | `agents/` |
| `.claude/skills` | `skills/` |
| `.agents/agents` | `agents/` |
| `.agents/skills` | `skills/` |
| `.opencode/agents` | `agents/` |
| `.opencode/skills` | `skills/` |
| `CLAUDE.md` | `AGENTS.md` |

> Windows 下文件符号链接（`CLAUDE.md`）需要开发者模式或管理员权限；目录链接使用 junction 无需特权。

### `check-proposals.mjs`

校验 `docs/proposals/status.json`，并在 README 索引与各提案文末渲染「项目研判结论」，保证提案状态只有一个事实源。

```bash
# 校验状态合法且生成内容与文件一致（CI 执行）
node scripts/check-proposals.mjs

# 更新 status.json 后重新生成 README 索引与提案结论块
node scripts/check-proposals.mjs --write

# 输出机器可读结果
node scripts/check-proposals.mjs --json
```

**参数**：

| 参数 | 说明 |
|------|------|
| `--root <path>` | 仓库根目录，默认当前目录 |
| `--status <path>` | 状态文件，默认 `docs/proposals/status.json` |
| `--readme <path>` | 索引文件，默认 `docs/proposals/README.md` |
| `--write` | 写回生成内容 |
| `--json` | 输出 JSON 摘要 |

**退出码**：`0` 通过；`1` 状态校验失败或生成内容不一致；`2` 参数、文件或标记错误。

### `scan-proposal-issues.mjs`

读取 `docs/proposals/status.json` 登记的 proposal issue，通过 `gh` 查询状态与评论，标出逾期未回执与需要回读的已关闭 issue。只输出报告，不修改 issue。

```bash
# 例行扫描：open 且静默超过 7 天算逾期
node scripts/scan-proposal-issues.mjs

# 存在逾期时退出码为 1，便于定时任务告警
node scripts/scan-proposal-issues.mjs --strict

# 指定基准日期，便于复现
node scripts/scan-proposal-issues.mjs --now 2026-11-09 --overdue-days 7
```

**参数**：

| 参数 | 说明 |
|------|------|
| `--status <path>` | 状态文件，默认 `docs/proposals/status.json` |
| `--now <YYYY-MM-DD>` | 计算天数用的基准日期 |
| `--overdue-days <n>` | 静默超过多少天算逾期，默认 7 |
| `--strict` | 有逾期时退出码 1（待回读只报告） |
| `--json` | 输出 JSON |

**退出码**：`0` 报告完成；`1` `--strict` 下存在逾期；`2` 参数、文件或 `gh` 调用错误。
