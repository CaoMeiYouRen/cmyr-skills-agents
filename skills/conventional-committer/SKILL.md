---
name: conventional-committer
description: 需要生成 Conventional Commit 提交消息并执行单次提交时使用；多步交付需要拆分提交、安排顺序、预判冲突、整理 changelog 或准备 release 时也使用。适用于 feat、fix、docs、refactor、test、build、ci、chore 等常规提交场景。用户提到 staging、split commits、changelog、release prep、冲突预警时也应触发。

metadata:
  internal: false
---

# Conventional Committer

铁律：不要在不了解本次实际变更范围和质量状态的前提下直接 git add . 然后提交。

> 项目覆盖：若存在 `.ai/overrides/skills/conventional-committer.md`，先加载并按其规则执行；冲突时以覆盖文件为准（优先级：会话 > 项目覆盖 > 核心默认）。

## 工作流

- [ ] Step 1: 确认是否允许提交 ⚠️ REQUIRED
	- [ ] 1.1 检查用户是否明确要求提交。
	- [ ] 1.2 确认质量检查已经完成，或明确告知仍有风险。
- [ ] Step 2: 审视变更范围 ⚠️ REQUIRED
	- [ ] 2.1 查看 git status 和 diff，识别应该提交的文件。
	- [ ] 2.2 排除临时文件、生成物和无关改动。
- [ ] Step 3: 生成提交消息 ⚠️ REQUIRED
	- [ ] 3.1 先判断 type，再决定是否需要 scope（详见「消息格式规范」）。
	- [ ] 3.2 主题与正文聚焦“为什么”和“本次改了什么”，保持简洁可读。
	- [ ] 3.3 主题、正文必须使用简体中文（或用户显式指定的其他语言），type / scope 必须为英文。
	- [ ] 3.4 多类型变更时按 feat > refactor/perf > fix > 其他 选取主类型，其余改动沉到正文。
	- [ ] 3.5 最终消息必须通过「交付前检查」与「消息格式规范」中的硬性约束。
	- [ ] 3.6 **自动扫描破坏性标记并判定**：对最终提交消息自动检查 header `!`、footer `BREAKING CHANGE:` 与连字符 `BREAKING-CHANGE:`（使用 `scripts/check-breaking-change.mjs`）；命中任一即按破坏性提交处理，必须由用户本人对最终树与最终提交消息确认；**AI 不得自行填写、补写、代写、猜测或伪造 `Breaking-Review:`**，未确认时停止并请用户确认，或改为非破坏性提交，未确认不得进入 Step 4；若已产生未经用户确认的破坏性提交，必须停止并上报用户，不得继续修改、推送或发布，仅在用户明确决定后按用户指示改回非破坏性提交后重做。
	- [ ] 3.7 用户确认并明确给出 / 认可记录内容后，按「破坏性提交」原样写入 `Breaking-Review:` 行，置于 `BREAKING CHANGE:` 之前；提交前再次运行自动检查，确认记录格式、位置与 `!` 配套 footer 均通过。脚本报缺少记录时不得由 AI 自行补写绕过。
- [ ] Step 4: 执行提交 (conditional)
	- [ ] 4.1 只有在用户明确允许时才执行 git add / git commit。
	- [ ] 4.2 提交后复查消息是否符合 commitlint 习惯。
	- [ ] 4.3 若 husky hook 因旧版 Node 或工具链不兼容失败，先修 hook 本身；不得使用 `--no-verify` 跳过，确无法修复时停止并上报用户。
	- [ ] 4.4 依赖类批量修复统一使用中文格式：`chore(deps): xxx`，让提交消息能跨项目复用。
	- [ ] 4.5 **发布与推送触发门禁**：提交后不自动 push；若用户要求推送或触发 release，先确认是否会触发自动发布，会触发或不确定时必须停下完成 git log 审计并取得用户明确人工确认；概括性授权不替代；禁止自动 push 触发自动 Release（见「发布与推送触发门禁」）。

## 多提交交付

一次交付包含多个逻辑变更时，先拆分、再逐条生成消息：

- 拆分粒度、依赖顺序、锁文件冲突与变更记录见 [references/commit-splitting.md](./references/commit-splitting.md)。
- 单次提交不需要加载它；拆出的每个提交仍按本文件的消息格式规范生成。

## 常见 type

- feat
- fix
- docs
- refactor
- test
- build
- ci
- chore
- perf
- revert

## 消息格式规范

> 以下规范为本项目 commit message 的默认基线（参考 `without_gitmoji.md`）。当用户显式声明其他规则时，以用户声明为准；未声明时强制执行本规范。

### 结构

单一类型修改：

```
<类型>(<作用域>): <主题>
<空行>
<正文>
```

多类型修改：选择最大类型作为主类型（顺序 `feat > refactor/perf > fix > 其他`），其余改动写入正文。

```
<主类型>(<作用域>): <主题>
<空行>
- 类型1的正文
- 类型2的正文
```

特例：

- `README` / `API` / `*.md` / `markdown` 及其改动一律视为 `docs`。
- `unit` / `e2e` / `test` 及其改动一律视为 `test`。
- 无法归类时一律视为 `chore`。

### 主题行（subject）

- 主类型与作用域必须为英文。
- 采用祈使语气，首字母不大写，末尾不加句点。
- 最长 100 个字符。
- 必须使用简体中文（除非用户显式指定其他语言）。
- 无必要时不要在主题中使用括号备注；备注类信息沉到正文。

### 正文（body）

- 以 `-` 加一个空格作为列表符号。
- 每行最长 120 个字符，内容应精简。
- 简单说明「做了什么」以及「为什么这么做」。
- 必须使用简体中文（除非用户显式指定其他语言）。
- 改动简单时可不写正文；不要堆砌过多条目。

### 硬性要求

1. 只能输出提交信息本身，禁止附加解释、问题、注释、格式说明或元数据。
2. 默认使用简体中文；用户明确指定其他语言时跟随用户。
3. type / scope 永远使用英文。
4. 破坏性提交必须同时含 `Breaking-Review:` 与 `BREAKING CHANGE:` footer，且前者在前；缺少用户本人确认记录不得提交。
5. 破坏性提交提交前必须通过自动检查（`!` / `BREAKING CHANGE:` / `BREAKING-CHANGE:` 命中与 `Breaking-Review:` 格式、位置均校验通过）；检查失败或缺少人工确认时不得提交。
6. `Breaking-Review:` 是人工确认记录，只能由用户本人确认并提供（或明确认可其内容）；AI 不得自行填写、补写、代写、猜测或伪造记录（含确认人标识、日期、结论与迁移路径），也不得把「补 Breaking-Review 记录」当作自查修复项。
7. 不自动 push；任何 release / 发布 / 发包 / 打 tag、可能触发自动发布的 push / `workflow_dispatch` / 发布脚本 / semantic-release / Changesets 等，执行前必须完成 git log 审计并取得用户明确人工确认；概括性授权不替代；未确认不得触发，不得 `--no-verify` 或绕过保护 / 审批。

### 示例

```
refactor(server): 优化服务器端口配置

- 将端口变量重命名为大写形式（PORT）
```

## 破坏性提交

破坏性提交指消息含 `!` 头部（`<type>(<scope>)!:`）或 footer 含 `BREAKING CHANGE:` 的提交；连字符 `BREAKING-CHANGE:` 是禁用写法，出现即非法。

- **自动检查（提交前必跑）**：生成或核对最终提交消息后（`git add` 之后、`git commit` 之前），必须运行本技能脚本，不得只凭肉眼判断：

  ```bash
  node <skill-dir>/scripts/check-breaking-change.mjs --file .git/COMMIT_EDITMSG
  # 已有完整消息文本时：
  node <skill-dir>/scripts/check-breaking-change.mjs --message "<完整提交消息>"
  ```

  `scripts/check-breaking-change.mjs` 相对于本技能目录；`--file` 路径相对于当前项目根目录。脚本自动扫描以下情况并以非 0 退出码阻断：有破坏性标记但缺少 `Breaking-Review:`；`Breaking-Review:` 格式不合法或位于第一个 `BREAKING CHANGE:` 之后；header 含 `!` 但缺少 `BREAKING CHANGE:` footer；出现 `BREAKING-CHANGE:`；`BREAKING CHANGE:` 描述为空。退出码非 0 时不得进入 `git commit`：若提示缺少确认记录，**AI 不得自行补写 `Breaking-Review:` 绕过**，必须停止并向用户说明破坏面与迁移内容，由用户本人确认并提供记录内容，或改为非破坏性实现 / 提交；若记录内容由用户本人确认提供且保持原样，仅位置错误时可调整位置后重跑，若格式或内容不合法，AI 不得猜填、改写或补全确认人标识 / 日期 / 结论 / 迁移路径，必须停止并请用户本人重新确认或提供合法记录内容。项目可将 `node <skill-dir>/scripts/check-breaking-change.mjs --file "$1"` 接入 `commit-msg` hook，与 commitlint 一起阻断不合格提交。
- **提交前人工确认**：确认对象是最终 diff 与最终提交消息，必须由用户本人（项目所有者或明确授权的人）完成，并明确给出或认可记录内容；AI 自查、Review Gate 与机检脚本都不替代。AI **永远不得**自行填写、补写、代写、猜测或伪造 `Breaking-Review:`（含确认人标识、日期、结论、迁移路径与 `@树哈希`），也不得因 Review 或脚本提示而自行补写；未经用户本人确认不得创建破坏性提交，应停止并请用户确认，或改为非破坏性实现 / 提交。
- **已产生未确认的破坏性提交**：AI 必须停止并上报用户，不得继续修改、改写历史、推送或发布；仅在用户明确决定后，才可按用户指示改回非破坏性提交后重做，AI 不得自行决定改写历史。
- **记录格式**：`Breaking-Review: <确认人标识> <YYYY-MM-DD> <approved|approved-with-migration>`。标识为单个无空格 token，必须由用户本人确认，**不得默认写 `owner`** 或自行编造；`approved-with-migration` 须在正文或项目文档给出迁移路径（同样不得由 AI 自行编造）；可在结论后追加可选 `@<7-40 位十六进制短哈希>` 指向被确认的树（机检只校验后缀格式，不校验哈希是否对应被确认的树）。
- **位置**：`Breaking-Review:` 必须位于 `BREAKING CHANGE:` 之前；写在之后会被并入发布说明的 note 文本。
- **只写 `!` 不合规**：部分发布链不识别 `!`，会出现版本已 bump 但发布说明缺破坏面描述；`BREAKING CHANGE:` footer 才是稳定标记。
- **机检边界**：脚本只能验证记录存在且格式合法，不能验证「人真的看过」、日期是否真实、短哈希是否对应被确认的树或迁移路径是否真实；机检通过不等于人工确认已完成，这些由人工确认与审查核对，脚本报错也不得诱导 AI 自行补写记录。若自查、交付前检查或 Review 发现要求补 `Breaking-Review:` 记录，必须停下请用户本人确认，不得自行补写。
- **重确认**：确认后提交树或消息文本有变化（含 amend）需重新确认；`Breaking-Review:` 行本身不计入比较。
- **合并与回退**：squash / rebase merge 时由合并者把记录带进落库消息；revert 保留原记录，不回补。

示例：

```text
feat(api): 移除 v1 响应包装

- 响应体改为直接返回业务数据

Breaking-Review: owner 2026-11-21 approved
BREAKING CHANGE: 移除 { code, message, data } 包装，客户端需按新结构解析。
```

> 示例中的 `owner` 仅为格式示意，确认人标识以用户本人确认的值为准，不得默认套用；记录内容须由用户本人确认并提供。

## 发布与推送触发门禁

任何 release / 发布 / 发包 / 打 tag、推送可能触发自动发布的分支（`main`、`master`、`beta`、`release` 等）、`workflow_dispatch`、发布脚本、semantic-release、Changesets 等，执行前必须停下并取得用户明确人工确认；概括性授权（如“测试预发布流程”“修完推送”，若会触发发布）不足以替代 release 确认，必须单独展示影响并请求确认。

- **推送 / 触发 release 前必须执行并记录 git log 审计**（完整清单见 [standards/gates.md](../../standards/gates.md) §5）：相对上一发布 tag / 基线的提交范围；每条 Conventional Commit 类型与 breaking 标记（`!` / `BREAKING CHANGE:`）；预期版本（major / minor / patch 或预发布）；AI 自填 `Breaking-Review:` 核查（只认用户本人确认并提供）；真实破坏面与迁移 / 发布说明；待发布内容 / 风险；目标分支与远端状态。
- 审计证据与「尚未触发 release，需用户确认」状态必须随 Review / 完成汇报给出；用户明确确认前不得 push、打 tag、dispatch 或运行发布脚本；禁止自动 push 触发自动 Release。
- 不得 `--no-verify`、绕过 Environment / 分支保护 / 必需检查 / 审批门禁或自动批准。

## 反模式

- 不看 diff，直接用模糊消息如 update files。
- 把多类变更混成一个没有 scope 的提交。
- 在质量检查未完成时默认提交。
- 在 husky hook 兼容的环境下滥用 `--no-verify`，跳过了本应生效的检查。
- 破坏性提交未经用户本人确认就落库，或只写 `!` 而不写 `BREAKING CHANGE:` footer，或使用工具链不识别的 `BREAKING-CHANGE:`。
- 跳过 `scripts/check-breaking-change.mjs` 自动检查，或未核对 `Breaking-Review:` 格式与位置就提交。
- AI 自行填写、补写、代写、猜测或伪造 `Breaking-Review:`（含默认写 `owner`），或因 Review / 脚本报缺记录就自行补写绕过。
- 未完成 git log 审计或未取得用户明确 release 确认就 push / 触发发布，或把“修完推送”“测试预发布流程”等概括授权当作 release 授权。
- 自动 push / 自动批准 / 绕过保护或 Environment 触发自动 Release。
- 主题或正文出现英文长句，违反默认简体中文约定。
- 在主题里塞括号备注（如 `feat(api): 新增支付接口（兼容老逻辑）`），备注应沉到正文。
- 多类型变更没有收敛主类型，导致 type 难以反映本次主体意图。

## 交付前检查

- [ ] 已确认本次允许提交。
- [ ] 暂存范围只包含相关变更。
- [ ] 提交消息符合 Conventional Commits 语义。
- [ ] type / scope 使用英文，主题与正文使用简体中文（或用户指定语言）。
- [ ] 多类型变更已收敛主类型，其余改动写入正文。
- [ ] 主题 ≤ 100 字符，正文每行 ≤ 120 字符，未在主题中夹带括号备注。
- [ ] 已自动扫描最终提交消息的 `!` / `BREAKING CHANGE:` / `BREAKING-CHANGE:` 命中。
- [ ] 破坏性提交已由用户本人对最终树与最终提交消息确认，`Breaking-Review:` 内容由用户确认 / 提供（AI 未自行填写、补写或代写），格式与位置通过自动检查，`approved-with-migration` 已给迁移路径；检查失败时未提交。
- [ ] 脚本报缺 `Breaking-Review:` 记录时未自行补写，已停止请用户确认或改为非破坏性实现 / 提交。
- [ ] 未自动 push；若涉及推送 / release，已确认不会触发发布，或已执行并记录 git log 审计且停下等待用户明确确认（概括授权不算）。
- [ ] 汇报包含 git log 审计摘要与「尚未触发 release，需用户确认」状态（未涉及发布时写明不涉及）。
- [ ] 已说明任何未完成的质量风险。

## 维护者参考

重构、合并、降级或删除本技能前，先读 [references/rationale.md](./references/rationale.md)：存在理由、关键假设、失效判据与项目覆盖锚点。执行提交时不需要加载它。









