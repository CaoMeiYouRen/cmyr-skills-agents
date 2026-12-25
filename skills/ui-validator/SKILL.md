---
name: ui-validator
description: 任何 UI 设计质量审查、可见 UI 改动、交互变更、样式修复、排版/间距/对齐/截断检查、响应式与移动端适配、暗色模式、国际化文本长度、动效与组件语义验证都应使用。它先用代码级静态审查找候选问题，再用真实浏览器截图与计算样式给出证据；没有真实渲染证据不能宣布 UI 合格。用户提到 UI validate、UI review、设计审查、排版、行高、间距、对齐、文字截断、responsive、dark mode、i18n UI、视觉回归、组件交互时都应触发。

metadata:
  internal: false
---

# UI Validator

铁律：没有真实渲染证据，就不能宣布 UI 改动完成；静态审查可以确认代码级规则违规，但不能替代真实渲染证据，也不能单独给出 `Pass`。

> 项目覆盖：若存在 `.ai/overrides/skills/ui-validator.md`，先加载并按其规则执行；冲突时以覆盖文件为准（优先级：会话 > 项目覆盖 > 核心默认）。

## 能力定位

把 UI 质量拆成三层，三层共用一套判据：

| 层 | 回答的问题 | 证据 |
| :--- | :--- | :--- |
| 规范 | 什么算合格？ | `references/design-standards.md` 的默认阈值 + 项目覆盖 |
| 静态审查 | 代码里有没有高风险写法？ | `references/static-audit.md` 的候选 findings（`file:line`） |
| 视觉审查 | 真实浏览器里是否成立？ | `references/visual-matrix.md` 的截图、计算样式、a11y 快照、控制台 |

## 审计节奏与触发

- 审计等级、默认周期、发版门禁与项目声明以 [audit-cadence](../../standards/audit-cadence.md) 为**唯一权威**；本技能不重复周期数值。
- 每次审计前先读项目 `AGENTS.md` 的「审计策略」；前端项目默认 `normal`，重要项目按 `weekly`。
- 发版前至少一次 UI 审计；每个页面 / 组件的新建或修改完成后至少一次专项 UI 审计。
- 专项深度按改动面选择：单组件 / 局部样式 `quick`；页面 / 表单 / 表格 / 响应式 `standard`；排版 / 布局 / i18n / 主题 / 跨路由 `deep`。
- 纯视觉回归（`toHaveScreenshot`）只证明“没漂移”，不算 UI 审计。
- 项目覆盖写入 `.ai/overrides/skills/ui-validator.md`：等级、发版门禁、矩阵、命令、证据路径、组件库。
- UI 审计通过不等于 release 授权；任何发版 / release / 发布触发须按 [standards/gates.md](../../standards/gates.md) §5 完成 git log 审计并取得用户明确人工确认（概括性授权不替代）。

## 工作流

- [ ] Step 1: 建立审查上下文 ⚠️ REQUIRED
    - [ ] 1.1 读取 diff / 变更文件 / 受影响页面，确认 UI 面边界。
    - [ ] 1.2 盘点设计 token、组件库、主题、语言、断点与既有视觉基线；项目有 `docs/standards/ui.md` 或 `docs/design/ui.md` 时先读。
    - [ ] 1.3 确认可访问的页面、组件演示路径或交互入口，避免重复拉起开发服务器。
- [ ] Step 2: 选择 audit-depth ⚠️ REQUIRED
    - [ ] 2.1 按改动影响面选择 `quick` / `standard` / `deep`，默认 `standard`；纯 token / 颜色改动可 `quick`，范围含排版、间距、布局、i18n、主题系统或跨路由时必须 `deep`。
    - [ ] 2.2 记录本轮覆盖矩阵与未覆盖边界；不得用“全量跑不起”作为跳过 blocker 的理由。
    - [ ] 2.3 档位守卫：用 `standard` 覆盖 `deep` 范围时，必须在报告中列出未覆盖矩阵并按“未覆盖边界”处理，不得给全量 `Pass`；blocker 证据不得因降档缺失。
- [ ] Step 3: 静态审查（代码） ⚠️ REQUIRED
    - [ ] 3.1 加载 `references/static-audit.md`，按域扫描模板、样式、i18n 与组件用法。
    - [ ] 3.2 每条候选问题给出 `file:line`、规则、风险与建议修复方向；区分“候选”与“已确认”。
    - [ ] 3.3 不因静态审查通过就跳过视觉审查。
- [ ] Step 4: 视觉审查（浏览器） ⚠️ REQUIRED
    - [ ] 4.1 加载 `references/visual-matrix.md`，按 audit-depth 构建主题 × 视口 × 语言 × 状态矩阵。
    - [ ] 4.2 对每个矩阵格采集截图、关键计算样式、a11y 快照与控制台错误；交互入口另做点击、键盘、滚动与缩放验证。
    - [ ] 4.3 逐项对照 `references/design-standards.md` 与 `references/component-contracts.md`，把候选问题升级为确认问题或排除。
- [ ] Step 5: 汇总 findings
    - [ ] 5.1 按 `references/report-template.md` 输出；每条 finding 带严重级别、位置、期望、实际、证据、修复方向与状态（`open` / `fixed` / `verified` / `deferred`）。
    - [ ] 5.2 区分 blocker / warning / suggest；同一根因合并为一条，不按页面重复计数。
    - [ ] 5.3 `fixed` 只表示代码已改；`verified` 必须附受影响矩阵的 before/after 证据；blocker 不得 `deferred`。
- [ ] Step 6: 给出 Gate 结论 ⚠️ REQUIRED
    - [ ] 6.1 只有无 blocker、覆盖矩阵满足、证据可定位时才给 `Pass`；否则 `Reject` 并列出待补证据。
    - [ ] 6.2 明确未覆盖边界与残余风险；warning / suggest 转 follow-up，不静默忽略。
    - [ ] 6.3 存在 blocker 未 `verified`，或 warning 未 `verified` / `deferred` 未登记时，不得给 `Pass`。
- [ ] Step 7: 闭环与交接
    - [ ] 7.1 把 findings 交给实现技能修复；修复后只复查对应 finding 与受影响矩阵格。
    - [ ] 7.2 更新审计摘要与项目计划/todo 的 finding 状态；未同步视为未闭环。
    - [ ] 7.3 UI 质量证据交给 code-reviewer 作为 V3 证据；不替代 Review Gate。

## 重点检查（10 域）

完整判据见 `references/design-standards.md`；此处只列审查入口：

1. **排版**：字号档位、行高、行长、标题/正文间距、对齐、截断与换行。
2. **间距与布局**：4/8 刻度、组内/组间、卡片与表格密度、边框层级、滚动条。
3. **响应式**：320–1440 视口、横向溢出、表格/代码块滚动、弹窗/抽屉、触控目标、200% 缩放。
4. **主题**：语义 token、light/dark 双态、对比度、暗色抬升面、tint 底、FOUC。
5. **国际化**：硬编码、文本膨胀 30–50%、长文案语言、Intl、RTL、字体栈。
6. **动效**：时长、缓动、transform/opacity、reduced motion、反馈时序、可中断。
7. **组件**：手机号、选择器、弹窗、表格、表单、Toast、滚动容器等契约。
8. **可访问性**：语义 HTML、键盘、焦点、aria、错误关联、颜色非唯一。
9. **状态**：空/加载/错误/成功、骨架屏、重试、空表分页。
10. **证据**：截图、计算样式、a11y 快照、控制台、复现条件。

## 闭环协议（Closure）

- 状态只有四种：`open` / `fixed` / `verified` / `deferred`。
- `fixed` 只代表代码已改；`verified` 必须附受影响矩阵的 before/after 证据（截图、计算样式、a11y / console）。
- 修复后只复查该 finding 的修复点与受影响矩阵格；不得用“全量重跑”替代定向复查，也不得只改代码不复查。
- 审计关闭前更新审计摘要与项目计划/todo；未同步视为未闭环。
- `deferred` 必须写原因、后续载体与复查条件；blocker 不得 `deferred`。

## 证据留存

- 原始截图 / 大 JSON 可放 gitignored 的 `artifacts/`；必须提交一份精简审计摘要（项目约定位置，如 `docs/design/governance/<date>-ui-audit.md`）。
- 摘要至少含：结论、audit-depth、覆盖矩阵、finding 状态、关键计算值 / 对比度、证据路径、未覆盖边界、组件库候选。
- 不得只把证据留在临时目录或会话里；跨 session / 他人要能按摘要复现。

## 组件库候选

同一组件缺口在 ≥2 个项目复现，或项目侧只能靠覆盖层绕过时，登记为上游候选：

- 最小复现：props / slots / 视口 / 主题 / 语言。
- 期望：token / prop / 插槽 / 行为。
- 命中项目与页面、当前临时写法、迁移影响、建议优先级。
- 页面级排版 / 间距 / 文案问题不得直接提给组件库；只有组件契约级缺口才进入候选。

## 本目录资源

- `references/design-standards.md`：规范层默认阈值与判据（10 域）。
- `references/static-audit.md`：代码级静态审查清单、grep 配方与候选问题口径。
- `references/visual-matrix.md`：浏览器验证矩阵、证据采集协议与 audit-depth。
- `references/component-contracts.md`：手机号、选择器、弹窗、表格、表单等组件契约。
- `references/report-template.md`：findings、覆盖矩阵与 Gate 结论模板。
- `references/rationale.md`：维护者专用的存在理由、假设与删除判据（执行时不加载）。

## 反模式

- 只读代码就宣布 UI 正常，或只截一张图就宣布通过。
- 只看默认主题 / 桌面视口，不检查移动端、暗色、长文案。
- 把“像素没变”当成“设计合格”；视觉回归只查漂移，不查质量。
- 用“看起来差不多”代替计算样式、对比度或截图证据。
- 把主内容截断、横向溢出、焦点丢失、表单不可用降级为 suggest。
- 把 `fixed` 当 `verified`；只改代码不复查，或只复查 happy path。
- 只把证据留在临时目录 / 会话里，导致跨 session 无法复现。
- 把页面级排版 / 间距 / 文案问题当成组件库缺口提给上游。
- 发版前只看视觉回归，不做 UI 审计；或把“每个页面/组件”都跑成 `deep`，导致审计被跳过。
- 项目自认为“普通”就跳过周期 UI 审计。
- 在技能里硬编码某个项目的 token、断点或组件库；项目差异应走覆盖层。
- 审查范围无限扩张到全站；只审本轮 diff 影响面，其余登记 follow-up。

## 交付前检查

- [ ] 已确认项目审计等级、发版门禁与触发条件（见 `standards/audit-cadence.md`）。
- [ ] 页面 / 组件变更已做专项审计；发版前至少一次 UI 审计。
- [ ] 已声明 audit-depth 与覆盖矩阵；用 `standard` 覆盖 `deep` 范围时已列出未覆盖矩阵，未给全量 `Pass`。
- [ ] 静态审查候选问题已逐条排除或升级，未直接当结论。
- [ ] 视觉审查覆盖至少 light/dark 与目标视口；涉及 i18n 时覆盖长文案语言。
- [ ] 每条 finding 有 `file:line` / 截图 / 计算样式 / a11y 证据，并带状态。
- [ ] `verified` 有 before/after 证据；blocker 没有 `deferred`。
- [ ] 审计摘要已提交，项目计划/todo 已同步关闭状态。
- [ ] 组件库候选只收组件契约级缺口，已写最小复现与命中项目。
- [ ] Gate 结论为 `Pass` / `Reject`，并列出未覆盖边界与残余风险。
- [ ] 未把项目特化阈值写进核心技能，已放项目覆盖层。
- [ ] 未直接修改实现代码；修复交回实现技能。

## 维护者参考

重构、合并、降级或删除本技能前，先读 `references/rationale.md`：存在理由、关键假设、失效判据与项目覆盖锚点。执行审查时不需要加载它。
