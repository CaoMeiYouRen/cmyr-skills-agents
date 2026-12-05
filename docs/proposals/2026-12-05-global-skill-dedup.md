# 提案：全局技能去重（security-guardian / ui-validator）

> 能力：—（治理变更，未登记 capability）
> 发起：2026-12-05 ｜ 状态：已通知（逐项目结论见文末生成块，数据源 [status.json](./status.json)）
> 审查：2026-12-05 通过（作者自检 + 用户审阅；blocker 0 / warning 0 / suggest 0）
> 通知：2026-12-05 已提交 dependfix [#305](https://github.com/dependfix/dependfix/issues/305)、momei [#1144](https://github.com/CaoMeiYouRen/momei/issues/1144)、caomei-ui [#114](https://github.com/CaoMeiYouRen/caomei-ui/issues/114)、caomei-auth [#780](https://github.com/CaoMeiYouRen/caomei-auth/issues/780)
> 影响项目：dependfix / momei / caomei-ui / caomei-auth

## 1 变更摘要

四个项目在 `.github/skills/` 下保留了 `security-guardian` / `ui-validator` 的本地副本，部分是旧版复制，部分夹带项目特化内容。这会造成：

- 同一技能多份维护，上游修复无法自动到达；
- 本地副本与全局版本行为不一致；
- 项目 agent 引用本地路径，无法直接切到全局；
- 删除/迁移时容易丢失项目特化规则。

本提案把这两个技能统一为**全局 canonical 技能**：项目只保留 `.ai/overrides/skills/<name>.md` 的差异配置，删除本地同名技能目录。

## 2 背景与证据

| 项目 | 本地 security-guardian | 本地 ui-validator | 项目覆盖 |
| :--- | :--- | :--- | :--- |
| momei | 1 个文件 / 2,812 B | 1 个 SKILL + 6 个 references / 7,265 B | `.ai/overrides/skills/ui-validator.md` |
| caomei-auth | 1 个文件 / 1,673 B | 1 个 SKILL + 6 个 references / 7,138 B | `.ai/overrides/skills/ui-validator.md` |
| dependfix | 1 个文件 / 2,237 B | 无本地版本（已用全局） | 无 |
| caomei-ui | 1 个文件 / 1,673 B | 1 个 SKILL + 5 个 references / 12,498 B | 无 |

关键证据：

- **dependfix** 的 `.github/agents/code-auditor.agent.md` 明确写“必须使用本项目 `.github/skills/` 下的版本，禁止引用全局同名 skill”。这条规则与新政策直接冲突，必须改。
- **caomei-ui** 的本地 `ui-validator` 不是纯复制，含 `references/design-audit.md`、`findings-report.md`、`evidence-record.md` 等项目特化内容；删除前必须迁移，否则会丢失组件库设计审计方法。
- **momei / caomei-auth** 已有 `ui-validator` override，但 security-guardian 没有 override；本地 security-guardian 是旧版短文件。
- 当前开发机 `~/.config/opencode/skills` 已有两者，但与最新上游存在 drift；`~/.copilot/skills`、`~/.claude/skills` 不存在。**“全局”必须按 agent 定义清楚**，不能直接删本地副本后假设所有 agent 都能找到。

## 3 建议改动

### 3.1 上游

- 已在 `AGENTS.md` / `README.md` 明确：canonical 技能只在上游维护；项目不 vendor 同名技能，只保留 overrides。
- 已提供 `scripts/sync-skills.mjs` 与 `scripts/check-global-skills.mjs`：检查缺失/漂移，授权后安装/覆盖。
- 项目侧只需接入检查与覆盖层，不复制技能正文。

### 3.2 按项目分档

| 项目 | 分档 | 建议动作 |
| :--- | :--- | :--- |
| dependfix | **必须** | 改 `code-auditor.agent.md` 的“禁止全局”规则；diff 本地 security-guardian → 迁移必要内容到 `.ai/overrides/skills/security-guardian.md`；删除本地 security-guardian；补 ui-validator override（平台页面、视觉夹具、390 基线） |
| momei | **必须** | diff 本地两个技能 → 迁移项目特化内容；删除本地 security-guardian / ui-validator；保留并补齐两个 override；更新 AGENTS/agent 链接 |
| caomei-auth | **必须** | 同上；认证项目重点保留权限/登录/表单审计差异；删除本地两个技能；更新 AGENTS/agent 链接 |
| caomei-ui | **必须（先迁移）** | 先把本地 `ui-validator` 的 `design-audit.md` / `findings-report.md` / `evidence-record.md` 迁到 `.ai/overrides/skills/ui-validator.md` 或项目 docs；再删除本地 ui-validator；删除本地 security-guardian；补 override |

### 3.3 执行顺序

1. 先 diff 本地技能与全局技能，列出项目特化内容。
2. 把项目特化内容写入 `.ai/overrides/skills/<name>.md`（只写差异，不抄核心）。
3. 更新 `AGENTS.md` / `.github/agents/*.agent.md` 中的相对路径引用为全局技能名。
4. 运行 `check-global-skills`，确认全局副本存在且与上游一致。
5. 删除本地 `.github/skills/security-guardian` / `ui-validator`。
6. 重新运行项目检查，确认无断链、无 agent 引用失效。
7. 在 CI/setup 中接入全局技能检查；缺失时提示安装，授权后执行 `--install`。

### 3.4 项目引用更新

- `AGENTS.md` 的 agent 表、技能索引、PDTFC 说明改为“全局 `security-guardian` / `ui-validator`”。
- `.github/agents/*.agent.md` 的相对链接改为全局技能名或项目 override 路径。
- 删除“必须使用本地版本 / 禁止全局同名 skill”的规则（dependfix 优先）。
- 项目内 `full-stack-master` / `code-reviewer` 等本地技能若引用本地路径，同步改为全局或 override。

## 4 需要项目研判的问题

1. 项目实际使用哪些 agent（Copilot / Claude Code / OpenCode）？对应全局目录是否已存在？
2. CI 中如何保证全局技能存在？是 setup 步骤安装，还是 CI 只跑不依赖 agent 的检查？
3. 是否接受“全局技能不锁版本”？若不接受，需要记录期望的上游 commit / 版本，并在 CI 比对。
4. caomei-ui 的项目特化 references 迁到 override 后，是否还需要在项目 docs 保留副本？
5. 删除本地技能前，是否需要保留一个发布周期的回退分支/标签？

## 5 验收标准

- [ ] 项目本地 `.github/skills/security-guardian`、`.github/skills/ui-validator` 已删除（或登记明确例外与原因）。
- [ ] 项目 `.ai/overrides/skills/security-guardian.md` / `ui-validator.md` 存在，且只写项目差异。
- [ ] `AGENTS.md` 与 `.github/agents/*.agent.md` 不再引用本地技能相对路径。
- [ ] `check-global-skills` 在目标 agent 的全局目录通过；缺失时有安装提示。
- [ ] 项目内不再存在“禁止全局同名 skill”的规则。
- [ ] caomei-ui 的 `design-audit` / `findings-report` / `evidence-record` 内容已迁移，未丢失。
- [ ] 失败判据：本地技能已删但全局检查失败；或 override 缺失导致项目特化规则丢失；或 agent 引用断链。

## 6 回滚

- 从 git 恢复被删除的本地技能目录。
- 恢复 agent 中的本地相对路径引用。
- 移除 CI 的全局检查（或改为 warning）。
- 保留已迁移的 overrides；回滚不删除项目特化内容。

## 7 本项目不做什么

- 不自动安装全局技能；`--install` 必须由用户明确授权后执行。
- 不替项目决定使用哪个 agent、全局目录或 CI 安装方式。
- 不把项目特化内容搬进上游技能正文。
- 不强制所有项目同一时间迁移；可按 dependfix → momei → caomei-auth → caomei-ui 分批。

<!-- proposal-status:start -->
## 项目研判结论（自动生成）

> 数据源 `docs/proposals/status.json`；由 `node scripts/check-proposals.mjs --write` 生成，请勿手工编辑。

| 项目 | 结论 | 日期 | 依据 |
| :--- | :--- | :--- | :--- |
| dependfix | 待研判 | — | — |
| momei | 待研判 | — | — |
| caomei-ui | 待研判 | — | — |
| caomei-auth | 待研判 | — | — |
<!-- proposal-status:end -->
