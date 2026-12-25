---
name: quality-guardian
description: 运行并解读 lint、类型检查、测试等质量门时使用。它不只是执行命令，还要根据变更范围选择最小充分检查、分析失败原因，并给出是否允许继续提交或发布的判断。用户提到 lint、typecheck、tests、quality gate、验证改动时都应触发。

metadata:
  internal: false
---

# Quality Guardian

铁律：不要把“命令跑过了”当成质量结论。必须解释跑了什么、为什么跑、失败在哪里、是否允许继续。

> 项目覆盖：若存在 `.ai/overrides/skills/quality-guardian.md`，先加载并按其规则执行；冲突时以覆盖文件为准（优先级：会话 > 项目覆盖 > 核心默认）。

## 工作流

- [ ] Step 1: 评估所需检查 ⚠️ REQUIRED
	- [ ] 1.1 根据改动类型判断要跑 lint、test、typecheck 还是组合检查。
	- [ ] 1.2 区分快速验证和全量验证。
- [ ] Step 2: 执行质量门 ⚠️ REQUIRED
	- [ ] 2.1 优先使用 package.json 中真实存在的脚本。
	- [ ] 2.2 如果没有精细脚本，再说明为什么只能跑更重的检查。
	- [ ] 2.3 ⚠️ **绕过 `pnpm run` 执行质量门**：`pnpm run lint` 会触发依赖状态检查 → 自动 `pnpm install` → 可能因 `ERR_PNPM_IGNORED_BUILDS` 退出码 1 而失败，掩盖真实的 lint 结果。正确做法是直接调用二进制：
	  ```powershell
	  & "node_modules\.bin\eslint.cmd" .
	  & "node_modules\.bin\vitest.cmd" run
	  ```
	  或者用 `npx <binary>`（如果二进制支持 npx 模式）。避免在执行质量门时引入不必要的依赖检查副作用。
	- [ ] 2.4 **lint 不带 `--fix`**：`--fix` 会压制或自动改写 warning 级问题，可能把问题"改没了"后误判为通过；自检必须取"未自动修复状态下 0 error"的证据。
	- [ ] 2.5 **typecheck 用与 CI 一致的实际命令**：某些测试运行器走 esbuild 转换，不触发严格 TS 检查，不能替代 typecheck；typecheck 命令以项目 `AGENTS.md` 声明为准。
- [ ] Step 3: 分析结果
	- [ ] 3.1 提炼失败文件、错误类别和根因，而不是整段贴日志。
	- [ ] 3.2 明确这是阻塞问题、建议问题，还是外部已知问题。
- [ ] Step 4: 给出放行结论
	- [ ] 4.1 明确是否允许进入提交、发布或下一阶段。
	- [ ] 4.2 如果未跑某些检查，说明原因和残余风险。
	- [ ] 4.3 本地通过不等于完成：最终裁决以 CI 为准；无 CI 时以项目 `AGENTS.md` 显式声明的验收命令为准。
	- [ ] 4.4 质量门通过不等于可发布，本技能不批准或触发 release：任何 release / 发布 / 发包 / 打 tag、可能触发自动发布的 push / `workflow_dispatch` / 发布脚本等，必须按 [standards/gates.md](../../standards/gates.md) §5 停下完成 git log 审计并取得用户明确人工确认；概括性授权不替代；若涉及推送 / 发布，汇报明确「尚未触发 release，需用户确认」状态（未涉及写明不涉及）。

## 常见检查

- pnpm lint（取不带 `--fix` 的结果）
- pnpm lint:md
- pnpm test（按改动范围定向或全量）
- typecheck（与 CI 一致的实际命令，见项目 `AGENTS.md`）

## 项目特化提示

- 如果仓库提供 typecheck 或等价的类型检查脚本，应纳入质量门；如果没有，必须明确说明当前缺少该层验证。
- 如果全量测试成本过高，优先运行与改动范围直接相关的测试文件或测试集。
- 输出结论时要把“脚本不存在”和“脚本通过”严格区分。

## 反模式

- 不看 package.json，臆造并不存在的脚本。
- 把失败日志原样倾倒给用户，不提炼根因。
- 没跑全量检查却假装“全部通过”。

- 使用 `pnpm run` 执行 lint/test，触发不必要的依赖状态检查，导致 `ERR_PNPM_IGNORED_BUILDS` 伪装成质量门失败。
- 用 `--fix` 后的结果作为 lint 通过证据。
- 用测试运行器替代 typecheck（esbuild 转换不触发严格 TS 检查）。
- 把质量门通过当作 release 授权，或在未取得用户明确确认时允许自动 push / 触发发布。

## 交付前检查

- [ ] 已基于变更范围选择质量门。
- [ ] lint 证据未使用 `--fix`；typecheck 命令与 CI 一致。
- [ ] 使用的命令都真实存在。
- [ ] 已明确失败根因或残余风险。
- [ ] 输出包含能否继续下一阶段的判断。
- [ ] 涉及推送 / 发布时未把质量门通过当 release 授权，已提示按 git log 审计 + 用户明确确认门禁执行并写明「尚未触发 release，需用户确认」。
