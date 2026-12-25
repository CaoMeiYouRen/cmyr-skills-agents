# 门禁与证据（gates）

> 验证矩阵与阈值以 `skills/code-reviewer` 为唯一权威，命令选择见 `skills/quality-guardian`，项目命令与路径见项目 `AGENTS.md`。本文件只补它们不管的部分：最小充分原则、发布前安全门禁、发布触发与推送前审计、产物证据、绕过判定。

## 1 最小充分原则

- 基线是 lint + typecheck；按改动类型增减测试、构建、冒烟，不要求每次跑全套。
- 需要生成物的项目（Nuxt / VitePress）先 prepare 再 typecheck，否则会报与改动无关的解析错误。
- 具体矩阵、diff 规模阈值与证据分级不在本文件重述：见 `skills/code-reviewer`。

## 2 发布前安全告警门禁

> 各项目的实现不同（token、台账路径、脚本名），本节是**共同政策基线**；项目侧段落用 `standards/templates/release-security-gate.md` 的结构，参数写进项目 `AGENTS.md`。

### 2.1 扫描范围

- Dependabot alerts 与 Code Scanning alerts，`open` 与 `dismissed` **都要看**。
- `auto_dismissed`（已自动关闭、不再适用）不参与阻断。

### 2.2 严重级取值

- 所有来源的 `medium` 一律归一为 `moderate`；Dependabot 取 `security_advisory.severity`。
- Code Scanning 取 `rule.security_severity_level`；为空时用 `rule.severity` 映射：`error → high`、`warning → moderate`、`note / none → low`。
- 两者都取不到 → **fail-closed**，不得默认放行。

### 2.3 分级

| 级别 | 规则 |
| :--- | :--- |
| `critical` | 一律不得存在；**被 dismiss 也算存在**（dismiss 不能替代修复）。无修复版本时必须移除 / 替换依赖或下线受影响能力，不允许任何豁免 |
| `high` | 原则上阻断。`open` 仅 `no-fix`（上游无可用修复版本）/ `hard-fix`（本发布窗口无法完成）可豁免；`dismissed` 仅可按 `false-positive` 登记。Code Scanning 必须按实例 `location` 登记，同一 rule 的其他实例不连带放行 |
| `moderate` / `low` | 不阻断，记录后随版本升级消解 |

### 2.4 豁免台账

- 必须机器可读，字段：`source`、`id`、`severity`（仅 high）、`category`（`no-fix` / `hard-fix` / `false-positive`）、`target`、`path`（依赖路径）、`reason`、`review`（复核条件）、`tracking`；Code Scanning 另需 `location`（实例文件路径），**`path` 与 `location` 不可互替**，缺失即台账非法。
- `false-positive` 的 `reason` 必须写明原 dismiss 原因。
- 必须有**复核条件**（`expiresAt` 或等价字段）：日期形式到期即失效并重新阻塞，无需人工删除；条件形式（上游发版 / 截止版本）由**发布前人工复核**；门禁报告至少给出豁免计数，条目明细以台账为准（是否逐条列出或另出 warning 由项目决定）。缺复核条件即台账非法。
- 人工批准：**AI 不得自行豁免**。批准人（`approvedBy` 或等价）为建议字段；项目已有更严格的批准规则时保留，不因对齐模板而删除。
- 同一根因的多条告警：每条 alert id 独立登记，可共用一份 `tracking` 复核文档；**不得用一条豁免代表一批**，否则新增告警会静默通过。
- 到期与移除：`expiresAt` 到期或条件满足后必须删除条目并复跑门禁；不得静默续期，也不得跨主版本自动延续。`no-fix` 在上游修复版本发布后失效，必须重新评估。
- 多台账：允许项目按来源分文件（如 alerts 豁免 / audit allowlist），但必须写清分工与字段映射；**`pnpm audit` 绿灯不等于可发布，`audit.ignore` 不构成发布豁免**。
- `critical` 与 `moderate` / `low` 不得登记进豁免台账。

### 2.5 fail-closed

- token 缺失、401 / 403 / 404、请求超时、429 / 5xx 重试耗尽、响应非数组、严重级别无法判定 → 一律判失败，**不得视为「无告警」**；404 通常表示该仓库未启用对应告警源。
- Dependabot 读取需要具备 alerts 读权限的 PAT（`GITHUB_TOKEN` 恒 403）；Code Scanning 在 Actions 中可用 `GITHUB_TOKEN` + `security-events: read`，本地回退 PAT。
- token 按来源分离，不共用一个变量。
- 台账存在但没有匹配任何告警（过期未清理）→ 输出 warning 并继续，不阻断；warning 必须出现在门禁报告里。

### 2.6 执行位置

- 在发布动作之前（release、镜像推送、手动 dispatch）执行。
- 在版本提升之前做一次只读预检，避免定时发布先提版本再被拦下。
- 周回归复用全量质量门 + 同一门禁，覆盖「主分支长期带病」。

<!-- 项目填充：台账路径、命令、secret 名、执行 job 名、周回归频率。 -->

## 3 产物证据

- 只报 exit code 不足以定位：失败时附脱敏后的 stdout/stderr 摘要（长日志取失败命令前后各 ~50 行）与可复现命令。
- 「构建绿」不等于「可运行」：涉及发布产物时，必须对实际产物跑一次最小真实调用。
- 证据要能回答三件事：跑了什么、结果是什么、哪一行输出能证明它。
- 修复型变更（安全、数据、鉴权、依赖与运行时）还要附「修复前失败、修复后通过」的复现用例与至少一组适用的绕过/负向用例；无法复现时给出等价验证。只有实现、没有回归或等价验证证据的修复只能算缓解，详见 `skills/security-guardian/references/security-fix-playbook.md`。

## 4 什么不算绕过

- 不允许用关闭校验的方式让门禁**通过**：跳过 hook、注释测试、长期关掉 frozen-lockfile。
- 例外是**重建动作**：锁文件冲突后重新生成（`pnpm install --no-frozen-lockfile`，见 `skills/conventional-committer/references/commit-splitting.md`），以及环境不兼容时先修 hook 再提交——两者的目的都是让校验重新可信，而不是跳过它。
- 同一问题的修复失败处理（何时转搜索优先、何时声明方案失败）以 `skills/full-stack-master` 的「失败自检」为准，本文件不复述阈值与动作。

## 5 发布触发与推送前审计门禁

> 本节是发布 / 推送触发的共同政策基线；`global/AGENTS.md` 声明核心原则，技能与 agent 在执行审查、提交、发布准备和完成汇报时按本节审计并停下请用户确认。

### 5.1 发布触发必须人工确认

- 触发动作：任何 release / 发布 / 发包 / 打 tag；推送可能触发自动发布的分支（`main`、`master`、`beta`、`release` 等）；`workflow_dispatch`；发布脚本（`semantic-release`、Changesets 等）或任何外部发布 / 部署触发。
- 上述任一动作执行前必须取得用户**明确人工确认**；概括性授权（如“测试预发布流程”“修完推送”，若会触发发布）不足以替代 release 确认，必须单独展示影响、审计证据与风险并请求确认。
- 未取得用户确认前不得 push、打 tag、dispatch、运行发布脚本或通过合并 / 自动合并触发 release；不得以自动批准替代人工确认。
- 禁止 `--no-verify`、绕过 Environment / 分支保护 / 必需检查 / 审批门禁或自动批准。

### 5.2 git log 审计清单（正式推送 / 触发 release 前必须执行并记录）

正式推送或触发 release 前必须执行并记录 git log 审计，至少覆盖：

1. **提交范围**：相对上一发布 tag / 基线（无 tag 时明确所用基线）的 `git log <base>..HEAD`（含短哈希、作者、日期、标题）。
2. **类型与 breaking 标记**：每条 Conventional Commit 的 type / scope / 主题，以及 header `!`、footer `BREAKING CHANGE:`（禁用 `BREAKING-CHANGE:`）。
3. **预期版本**：按提交类型、breaking 标记与项目发布链推断 major / minor / patch 或预发布版本，并注明推断依据。
4. **Breaking-Review 来源核查**：只认用户本人确认并提供的人工确认记录；AI 自填、Review 要求补写、来源不明或无法对应最终树 / 最终消息的记录不得作为发布依据。
5. **真实破坏面与迁移 / 发布说明**：diff 是否实际破坏公共契约（导出、API / 协议、配置项、数据格式），受影响范围、迁移路径与发布说明是否齐备。
6. **待发布内容 / 风险**：质量门、安全门禁、产物冒烟结果、已知风险与未覆盖边界；目标分支与远端状态（ahead / behind、保护 / Environment、触发条件）。
7. **审计记录**：保存审计摘要、结论与用户确认；获得用户确认前不得触发发布；确认仅对当次审计的提交范围、目标分支与版本有效，范围 / 分支 / 版本变化后重新审计并确认。

### 5.3 Review / 完成汇报要求

- Review、发布准备与完成汇报必须包含 **git log 审计摘要** 与 **「尚未触发 release，需用户确认」** 状态（不涉及推送 / 发布时写明不涉及）；不得只写「可发布 / 已准备发布」而省略确认状态。
