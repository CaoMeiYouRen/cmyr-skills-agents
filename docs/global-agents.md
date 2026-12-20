# 全局 Agents：共享 Hub、链接与身份约定

本文记录 `cmyr-skills-agents` 的全局 agents Phase 0 落地约定：谁能被分发、安装到哪里、agent id 如何确定、下游项目如何迁移，以及 OpenChamber 的已知差异。本文件只描述本仓库与全局目录策略，不修改其他项目仓库。

## 1. 共享 Hub 与链接

- **共享 hub**：`~/.copilot/agents`（Windows 为 `C:\Users\CaoMeiYouRen\.copilot\agents`，WSL 为 `/mnt/c/Users/CaoMeiYouRen/.copilot/agents`），只放 `manifest.json` 中的 active canonical agent 文件。
- **Windows OpenCode**：`C:\Users\CaoMeiYouRen\.config\opencode\agents` 使用目录 junction 指向共享 hub。
- **WSL OpenCode**：`/root/.config/opencode/agents` 使用 symlink 指向 `/mnt/c/Users/CaoMeiYouRen/.copilot/agents`。
- **`.claude/agents` 暂不链接**；需要时由 `sync-agents.mjs --target <path>` 显式指定。
- **排除项**：`manifest.json` 的 `deprecated.agents`、`agents/.rationale/`、说明文档与其他非 agent 文件不进入 hub。`.rationale` 是维护者 Why 层，放在 agent 目录内会被 OpenCode 当作可加载的 Markdown；分发和校验都必须排除它。

`sync-agents.mjs` 自动候选只检查 OpenCode 全局目录与共享 hub，并按 `realpath` 去重：

1. `~/.config/opencode/agents`（OpenCode）
2. `~/.copilot/agents`（共享 hub）

当 OpenCode 目录是 hub 的链接时，两者 realpath 相同，只同步一次。目标不存在时脚本报错并提示先建立 hub 与链接；不会静默创建目录或自动落盘到其他工具目录。

```bash
# 预览（默认只取第一个可发现候选；建好链接后即为 OpenCode 目录）
node scripts/sync-agents.mjs --dry-run

# 同步到所有已存在的候选（链接去重后仍只会写 hub 一次）
node scripts/sync-agents.mjs --all-targets

# 显式目标
node scripts/sync-agents.mjs --target ~/.config/opencode/agents
```

## 2. Agent 身份与加载行为

基于 OpenCode v2.4.5 隔离环境实测（Windows 2.4.3 仅版本差，行为约定一致）：

- **agent id 取 frontmatter `name`**；缺少 `name` 时取文件名去掉末尾 `.md`。因此 `foo.agent.md` 无 `name` 时 id 为 `foo.agent`，而不是 `foo`。
- canonical 文件继续使用 `<slug>.agent.md` 命名，slug 用于仓库内链接、`--agent` 参数与覆盖层路径；**OpenCode agent id / 显示名以 frontmatter `name` 为准**。
- 全局目录 `~/.config/opencode/{agents,agent,modes,mode}` 均可加载；项目 `.opencode/{agents,agent,modes,mode}` 会向上发现。
- 同一 scope 出现重复 agent id 时后者静默胜出，没有警告。因此 `sync-agents.mjs`、`verify-manifest.mjs` 与 `check-project-ai-assets.mjs` 都会检测重复 id / 重复 `name`。
- 同 id 时项目级 agent 覆盖全局 canonical，且没有报错或警告。字段层叠实测顺序为 `global JSON < global md < project JSON < project md`；项目 md 省略的 frontmatter 字段可能继承下层，但正文 `system` 会整体替换（空正文会清空）。
- `.ai/overrides/agents/*.md` 仍只是文本约定，不做运行时自动合并；保留完整本地同名 agent 的项目必须登记 `allow-local-copy: true`，并接受覆盖全局 canonical 的事实。

## 3. OpenChamber 的 `<agentName>.md` 查找差异

- OpenChamber 运行时 agent 列表走 OpenCode `client.agent.list`，因此能看到全局 canonical agent 与其 frontmatter `name`。
- OpenChamber 配置编辑 API（`agents.js`）只按 `<agentName>.md` 读取单个 md/JSON，不识别 `.agent.md` 后缀，也不合并全局与项目配置。
- 不要把 canonical 文件改名为 `<agentName>.md` 来迎合编辑器：agent 显示名含空格与括号，不适合作为跨平台文件名，且会破坏仓库与下游的 `.agent.md` 约定。
- 结论：canonical agent 的唯一事实源是本仓库 `agents/*.agent.md`；改内容后在仓库提交并同步到 hub。OpenChamber 的 agent 编辑器不是 canonical agent 的编辑入口；排查「编辑器看不到/改不到全局 agent」时先按本差异判断。

## 4. `ui-validator` 命名统一

canonical `agents/ui-validator.agent.md` 的 slug、OpenCode agent id 与显示名统一为：

- slug / 文件：`ui-validator` / `ui-validator.agent.md`
- frontmatter `name`：`UI Validator (UI 设计质量审查专家)`（OpenCode agent id / 显示名）
- H1：`# UI Validator (UI 设计质量审查专家) 设定`（`<统一名称> 设定` 约定，不把末尾的 `设定` 写进 frontmatter `name`）

下游项目当前使用本地完整副本（不是全局继承），后续触碰这些仓库时需统一名称，或迁移为「全局 canonical + `.ai/overrides/agents/ui-validator.md`」：

| 项目 | 当前 frontmatter `name` | 后续动作 |
| :--- | :--- | :--- |
| `caomei-todo` | `UI Validator (UI 设计质量审查专家)` | 已一致；后续作为迁移试点删除本地副本 |
| `caomei-auth` | `UI Validator (UI 验证员)` | 同步 frontmatter `name` 为统一名称、H1 对齐为 `# UI Validator (UI 设计质量审查专家) 设定`；迁移前如需保留本地副本，登记 `allow-local-copy: true` |
| `caomei-ui` | `UI Validator (UI 验证员)` | 同上 |
| `dependfix` | `UI Validator (UI 验证专家)` | 同上 |
| `momei` | `UI Validator (UI 验证专家)` | 同上 |
| `rss-impact-next` | `UI Validator (UI 验证专家)` | 同上 |

统一时必须同时更新项目内各平台目录（`.github/agents`、`.opencode/agents`、`.claude/agents`、`.agents/agents`，通常是同一工作区副本或链接）中的该文件，避免不同工具看到不同显示名。

## 5. 下游项目校验增强

`scripts/check-project-ai-assets.mjs` 在原有 canonical vendor、override、manifest 检查基础上新增：

- 按 frontmatter `name` 计算 agent id（缺省按 OpenCode 规则取文件名去 `.md`），检测 canonical agent id 与统一值不一致（`canonical-agent-id-mismatch`）。
- 检测全局 canonical 与项目本地 agent 同 id 冲突（`global-agent-id-conflict`）；项目本地 agent 在 `.ai/overrides/agents/<name>.md` 登记 `allow-local-copy: true` 后降级为告警。
- 检测同 scope 重复 agent id（`duplicate-local-agent-id`）、canonical 清单内重复 id（`duplicate-canonical-agent-id`）。
- 扫描 `.github/agents`、`agents`、`.opencode/agents`、`.claude/agents`、`.agents/agents`；非顶层 `*.agent.md`（包括 `.rationale/*.md` 与其他 `.md`）会被 OpenCode 当作 agent 加载，直接报错。
- 检测 agent 目录 / 文件 / 子目录符号链接损坏或指向项目目录之外（`agent-root-outside-project`、`agent-file-outside-project`、`agent-path-outside-project` 等）。
- 校验 `allow-local-copy` 仅可用于 agents 覆盖文件且值必须为 `true` / `false`；未登记的完整本地覆盖仍按 canonical vendor 报错。
- 全局安装检查候选随 `sync-agents.mjs` 更新为 OpenCode 全局目录与共享 hub。
- `verify-manifest.mjs` 同步要求每个 canonical agent 具备 frontmatter `name` 且全局唯一。
