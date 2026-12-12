# 提案：组件库文档前门与组件页合同（caomei-ui 试点）

> 能力：—（文档前门模型，试点后再评估登记 capability）
> 发起：2026-12-12 ｜ 状态：已结案（caomei-ui 已采纳；逐项目结论见文末生成块）
> 审查：2026-12-12 独立复核第二轮通过（blocker 0 / warning 1 / suggest 3）
> 通知：2026-12-12 caomei-ui [#123](https://github.com/CaoMeiYouRen/caomei-ui/issues/123)
> 结论：2026-12-12 caomei-ui 关闭 #123；P0 / P1 完成，P2 门禁落地；P2 可跳过项未做。
> 影响项目：caomei-ui

## 1 变更摘要

caomei-ui 的组件文档本身质量较高：105 个组件页、315 个 `<demo>` 引用、320 个示例 `.vue` 文件（中文侧），基础用法 105/105、API 104/105。问题不在组件页，而在“前门”和“内部文档占比”：

- README 198 行，安装段先出现 452 字的版本历史；
- 文档首页 4 张功能卡 + 6 个链接，只有 1 个是用户入口，3 个是内部文档；
- 顶部导航 6 项，“设计 / 规范 / 规划”是内部文档；
- `docs/design` 574 篇 55,755 行，是 `docs/components`（110 篇 10,052 行）的 5 倍多；
- 指南侧栏 11 项，用户任务与贡献者 / 发布任务混在一起。

本提案建议：

1. 把文档分成“人类文档平面”和“Agent / 治理平面”；
2. 先修前门：README、文档首页、getting-started、顶部导航；
3. 组件页沿用现有模板，只补一致性缺口（`cell-group` API；Top 20 的无障碍 / 迁移 / 移动端），不重写 105 页；
4. 文档站保留 VitePress / demo 插件 / component-meta，不引入 Storybook，不做多版本文档；
5. 只加 2 个门禁，不堆检查。

本提案先在 caomei-ui 试点，不新增上游 `standards/` 正文；提案只描述目标与验收，不携带补丁或“照做”命令序列，具体拆分由 caomei-ui 决定。

## 2 背景与证据

### 2.1 文档体量

| 指标 | 读数（2026-12-12） |
| :--- | :--- |
| `docs` 总量 | 898 篇 84,664 行 |
| `docs/components` | 110 篇 10,052 行（含 5 篇非组件页） |
| `docs/design` | 574 篇 55,755 行 |
| `docs/guide` | 11 篇 1,351 行 |
| `docs/standards` | 13 篇 1,495 行 |
| `docs/plan` | 53 篇 3,868 行 |

`docs/design` 是 `docs/components` 的 5 倍多。内部设计文档不是不该有，而是不该占据首页和主导航。

本篇读数均为 2026-12-12 快照 `eea11d8f`（16:31）。当前 caomei-ui HEAD 已新增示例，示例数会继续漂移；判断以快照为准。

### 2.2 前门

以下读数均为 2026-12-12（快照 `eea11d8f`）。

- `README.md` 198 行；安装段 14 行（第 43–56 行），但第 51 行是 452 字的单行，含版本历史 + peer 依赖 + 版本策略；首个组件示例在第 73 行（安装命令在第 46 行）。行数门禁抓不住“单行长段落”的密度问题。
- `docs/index.md` 4 张功能卡 + 6 个快速链接。6 个链接里只有“快速上手”是用户入口，“开发指南 / 发布指南”是贡献者入口，“架构设计 / 项目规范 / 项目路线图”是内部文档。首页没有安装命令、没有组件预览、没有读者分流。
- 顶部导航 6 项：指南 / 组件 / 设计 / 规范 / 规划 / 版本；其中 3 项是内部文档。
- `docs/guide` 侧栏 11 项，混着快速上手、版本、升级、本地联调、移动端、开发、发布、AI 协同、迁移、样式覆盖；用户任务与贡献者任务没有分开。

### 2.3 组件页

- `docs/components` 共 110 篇，其中 5 篇非组件页（`index` / `showcase` / `composables` / `icons` / `locale`；后三篇在 `documentation-site.md §11` 中归为“能力说明”），组件页实际 105 篇。
- 104/105 有 `<ComponentApi>`；唯一缺口是 `cell-group.md`。
- 105/105 有 `## 基础用法`（全目录命令为 106，多出的是能力说明页 `icons.md`）。
- 58/105 有“从 PrimeVue 迁移”；73/105 有“无障碍”；77/105 有“移动端适配”。
- 315 个 `<demo>` 引用、320 个示例 `.vue` 文件（中文侧；含 en-US 为 620；同一快照 `eea11d8f`）。组件页模板（`docs/design/documentation-site.md §4`）基本已落地。问题是一致性缺口，不是重写。

### 2.4 现有规则

- `docs/standards/documentation.md` 定义了分类、事实源、格式、维护职责与反模式；没有“前门页面合同”“组件页完整性”“用户文档禁用词”。
- `docs:check` 主链已有 15 项：links / structure / config-links / i18n-parity / version / interpolation / example-refs / showcase / demo-registry / field-labels / mobile-matrix / demo-external-images / line-count / i18n 等。
- `docs:check:line-count` 当前对 README 的阈值是 warning 200 / error 300；198 行仍判“健康”，抓不住 452 字单行版本段。本提案建议在 P2 收紧为 warning 140 / error 180。
- i18n：110 篇 en 组件页，125 篇 en 页面；parity 检查已存在。

### 2.5 可复现检查

```bash
# 在 caomei-ui 仓库根目录执行

wc -l README.md
sed -n '43,56p' README.md
awk 'NR==51 {print length($0)}' README.md

find docs -name '*.md' | wc -l
find docs -name '*.md' -print0 | xargs -0 cat | wc -l
find docs/components -maxdepth 1 -name '*.md' | wc -l
find docs/components -name '*.md' -print0 | xargs -0 cat | wc -l
find docs/design -name '*.md' | wc -l
find docs/design -name '*.md' -print0 | xargs -0 cat | wc -l
find docs/guide -name '*.md' | wc -l
find docs/guide -name '*.md' -print0 | xargs -0 cat | wc -l
find docs/standards -name '*.md' | wc -l
find docs/standards -name '*.md' -print0 | xargs -0 cat | wc -l
find docs/plan -name '*.md' | wc -l
find docs/plan -name '*.md' -print0 | xargs -0 cat | wc -l

find docs/i18n/en-US/components -name '*.md' | wc -l
find docs/i18n/en-US -name '*.md' | wc -l
rg -o '<demo' docs/components | wc -l
find docs/examples -name '*.vue' | wc -l
find docs/i18n/en-US/examples -name '*.vue' | wc -l

rg -l '<ComponentApi' docs/components | wc -l
rg -l '^## 基础用法' docs/components | wc -l
rg -l '^## 从 PrimeVue 迁移' docs/components | wc -l
rg -l '^## 无障碍' docs/components | wc -l
rg -l '^## 移动端适配' docs/components | wc -l

rg -c '^  - title:' docs/index.md
rg -c '^- \[' docs/index.md
sed -n '527,535p' docs/.vitepress/config.ts
sed -n '538,556p' docs/.vitepress/config.ts
rg -n 'warningLimit|errorLimit' scripts/docs/check-line-count.mjs | head -12
```

## 3 建议改动

### 3.1 两个平面

| 平面 | 读者 | 内容 | 入口 |
| :--- | :--- | :--- | :--- |
| 人类文档 | 使用者、主题定制者、迁移者、贡献者 | 快速上手、安装与依赖、主题、覆盖样式、组件页、迁移、版本、开发 | README + 文档站主导航 |
| Agent / 治理 | AI、维护者、审计 | 设计、规范、规划、治理 | `AGENTS.md` + `项目` 入口或仓库内链 |

原则：**人类文档做减法，Agent 文档做加法；两边用链接桥接，不互相复制。**

### 3.2 前门合同

**README**

- 目标 ≤140 行。
- 结构：一句话定位 → 3 个核心卖点 → 安装 → 第一个组件（含 `theme.css`）→ 按需 / 全量 / Nuxt → 组件画廊 → 从 PrimeVue 迁移 → 开发入口 → 文档 / 贡献 / 许可。
- 删除“当前最新版本为 1.7.0（0.5.0 新增…… 0.6.0 修复…… 0.7.0 新增……）”长段，改为一行：当前版本 + Releases / CHANGELOG / 版本策略链接。
- 可选 peer 依赖（Chart / RichTextEditor / QRCode）移到“安装与依赖”页，README 只留一句 + 链接。
- “目录结构 / 技术栈”压到 3 行 + 开发指南链接，不再在 README 展开。

**文档首页**

- 目标 ≤80 行。
- Hero + 两个 CTA：快速上手 / 浏览组件。
- “30 秒安装”代码块：`pnpm add caomei-ui` + `import 'caomei-ui/theme.css'` + 一个 Button。
- “组件预览”：用现有 showcase registry 选 6 个代表组件渲染真实预览，链接到组件画廊。
- 三条路径：我是使用者 / 我是主题定制者 / 我是从 PrimeVue 迁移。
- 不再放“项目规范 / 路线图 / 架构设计”卡片。

**getting-started**

- 目标 ≤100 行。
- 顺序：安装 → 引入 `theme.css` → 第一个 Button → 按需引入 / Nuxt → 主题定制 → 下一步。
- 第一个代码块出现在前 25 行内。
- 版本说明压成一行 callout，放在“下一步”之前。
- 可选 peer 依赖、裸 Node ESM 限制、本地联调移到“安装与依赖”页。

**导航**

- 顶部 5 项 + 版本：指南 / 组件 / 开发 / 项目 / GitHub。
- “设计 / 规范 / 规划”移入“项目”，不再是一级导航。
- 指南侧栏拆为：开始（快速上手 / 安装与依赖 / 版本 / 升级）、使用（主题 / 覆盖样式 / 移动端 / 迁移）、开发（本地开发 / 组件开发 / 测试 / 发布 / 文档站 / AI）。
- 贡献者文档（`development` / `release` / `ai-development` / `mobile-readiness`）移入“开发”区。

### 3.3 组件页合同

不另立模板。沿用 `docs/design/documentation-site.md §4`：

1. 一句话概述。
2. 基础用法（必须有 demo）。
3. 变体 / 尺寸 / 状态等典型场景。
4. 无障碍说明。
5. 样式定制。
6. FAQ（按需）。
7. 从 PrimeVue 迁移（按需，页尾）。
8. `<ComponentApi>`（始终最后）。

执行策略：

- 组件页必须有 `<ComponentApi>` + `## 基础用法` + 至少一个 `<demo>`；`cell-group` 先补 API。
- 无障碍 / 迁移 / 移动端先做 Top 20，不要求 105 个一次补齐。
- Top 20 建议：Button、Input、Select、Dialog、DataTable、Toast、Tabs、Card、DatePicker、Checkbox、RadioGroup、Switch、Textarea、Tooltip、Popover、Drawer、Menu、Tag、Alert、Skeleton。
- 组件总览页增加“常用组件”8–10 个 + “我要做表单 / 反馈 / 导航 / 数据展示”选型表；不新增侧栏分组，避免触发 `docs:check:structure` 的 §11 分组不变式。
- 组件页只回答“是什么 / 怎么用 / 怎么验证 / 怎么覆盖”；token 推导、内部实现、设计取舍移到 `design/` 或折叠区。

### 3.4 文档站

- 保留 VitePress / `vitepress-demo-plugin` / `vue-component-meta`；不引入 Storybook / Histoire。
- 保留现有中文分词 local search（`Intl.Segmenter`）；不重做搜索。
- 保留版本单一来源（`package.json` → `themeConfig.version`），不手写版本号。
- 新增 `editLink`；`llms.txt` 作为 P2 可选项。
- 不做多版本文档站：1.x 只维护 latest，版本策略页已经足够；等 2.0 或有真实多版本需求再评估。
- 首页组件预览复用现有 showcase registry，不新建演示体系。

### 3.5 按项目分档

| 分档 | 内容 | 理由 |
| :--- | :--- | :--- |
| **必须（P0）** | README、文档首页、getting-started、顶部导航；P0 页面去版本长段 / 内部链接 | 这是“第一眼能不能用”的问题；组件页暂时不动 |
| **建议（P1）** | 安装与依赖 / 主题定制页；指南侧栏拆分；组件总览“常用组件 + 选型表”；`cell-group` API；Top 20 无障碍 / 迁移 / 移动端 | 让使用者能按任务找到入口，并补齐最常用组件页的缺口 |
| **可跳过（P2）** | 全量 105 页完整性矩阵；`check:front-door` / `check:component-pages`；`docs:check:line-count` 阈值收紧；`editLink` / `llms.txt`；搜索零结果巡检 | 不阻塞 P0 / P1，等 Phase 63 归档后再做 |

Phase 63 协调：Phase 63 于 2026-12-12 登记（见 `docs/plan/roadmap.md`），含 Form / Paginator / Image / ActionSheet / 分组虚拟列表。P0 / P1 不触碰这些组件页；这些页的补齐放到 Phase 63 归档后。

### 3.6 门禁

现有 `docs:check` 主链已有 15 项，不再堆门禁。最多加 2 项：

**`check:front-door`**

- 范围：`README.md`、`docs/index.md`、`docs/guide/getting-started.md`。
- README ≤140 行；getting-started ≤100 行；docs/index.md ≤80 行。
- README 中 `pnpm add caomei-ui` 和 `caomei-ui/theme.css` 必须在任何版本历史段落之前。
- README 禁止 `0.5.0 新增` / `0.6.0 修复` 这类版本历史长段。
- 首页禁止链接 `/standards`、`/plan`、`/design/architecture`；必须出现 `/components/showcase` 和 `/guide/primevue-migration`。
- getting-started 第一个代码块出现在前 25 行内。

**`check:component-pages`**

- 范围：`docs/components/*.md`，排除 `index` / `showcase` / `composables` / `icons` / `locale`。
- 必须有 `<ComponentApi>`、`## 基础用法`、至少一个 `<demo>`。
- 无障碍 / 迁移 / 移动端作为 advisory，不阻断，输出矩阵供 backlog 使用。

P2 同时调整 `docs:check:line-count`：README warning 140 / error 180；getting-started warning 100 / error 140；docs/index.md warning 80 / error 120。140 / 100 / 80 是 P0 目标 / warning 线，180 / 140 / 120 是 error 硬上限；`docs:check` 绿不等于 P0 通过。

## 4 需要项目 agent 研判的问题

1. 是否接受“人类文档 / Agent 治理文档”两个平面？如果不接受，替代方案是什么？
2. 内部文档继续公开但降级到“项目”，还是移到仓库内私有目录？前者保留透明与现有 URL，后者更彻底但迁移成本高。
3. P0 只改 README、文档首页、getting-started、顶部导航，是否足够？还是要一次拆完指南侧栏？
4. README ≤140 行、getting-started ≤100 行、首页 ≤80 行，是否适合 caomei-ui？如果太紧，项目希望的上限是多少？
5. 主题 / 响应式这类“使用向设计文档”是新建指南 hub 链接到 `design/theming` / `design/responsive`，还是直接移动页面？移动需要同步 8+ 处链接与侧栏。
6. 组件页先做 Top 20 的无障碍 / 迁移 / 移动端，不要求 105 个一次补齐，是否可以？Top 20 名单是否要调整？
7. `check:front-door` / `check:component-pages` 是直接接入 `docs:check`，还是先作为 review 检查项跑一个阶段？
8. Phase 63 期间不触碰 Form / Paginator / Image / ActionSheet / 虚拟列表组件页，是否可以？这些页的补齐是否放到 Phase 63 归档后？
9. 新增用户页先中文、英文按现有 parity 规则同步或标 `source-only`，是否可以？
10. 方案登记在 `docs/design/governance/` 并在 `todo.md` / `backlog.md` 只留一行指针，是否符合项目规划规范？

## 5 验收标准

### P0（必须）

- [ ] README ≤140 行；`pnpm add caomei-ui` 和 Button 示例出现在版本历史之前；没有 452 字版本长段。
- [ ] 文档首页 ≤80 行，有安装命令、组件预览、三条路径；不再出现“项目规范 / 路线图 / 架构设计”卡片。
- [ ] getting-started ≤100 行；第一个代码块在前 25 行内；只看这一页能渲染出 Button；版本说明只剩一行 callout；可选 peer 依赖、裸 Node ESM、本地联调不再出现在本页。
- [ ] 顶部导航 5 项 + 版本；“设计 / 规范 / 规划”不再是一级导航。
- [ ] `pnpm docs:check` 与 `pnpm docs:build` 通过。

**P0 失败判据**：README 超过 140 行（141–180 行记 warning，仍不通过）；getting-started 超过 100 行（101–140 行记 warning，仍不通过）；文档首页超过 80 行（81–120 行记 warning，仍不通过）；README 仍有版本长段；首页仍出现内部文档链接；getting-started 第一个代码块在 25 行之后，或版本说明仍多行、可选 peer / 裸 Node ESM / 本地联调仍留在本页；顶部导航仍有一级内部文档；`docs:check` / `docs:build` 因本次改动变红且未修复。

### P1（建议）

- [ ] 新增“安装与依赖”“主题定制”入口；指南侧栏拆为开始 / 使用 / 开发。
- [ ] 组件总览有“常用组件”和“我要做表单 / 反馈 / 导航 / 数据展示”选型表。
- [ ] `cell-group.md` 补上 `<ComponentApi>`；105/105 组件页有 API 与基础用法。
- [ ] Top 20 组件有无障碍 / 迁移 / 移动端说明，或明确登记为后续项。
- [ ] `pnpm docs:check` 与 `pnpm docs:build` 通过。

**P1 失败判据**：指南仍把用户任务与发布 / AI / 文档站维护混在一起；组件总览没有选型入口；仍有组件页缺 API 或基础用法；Top 20 组件页缺口未登记。

### P2（可跳过）

- [ ] 105 个组件页完整性矩阵可查询（建议输出 `component-docs-matrix.md` 或 JSON，含 API / 基础用法 / 无障碍 / 迁移 / 移动端状态）。
- [ ] `check:front-door` / `check:component-pages` 接入或作为 review 检查项；`docs:check:line-count` 阈值收紧到 README 140/180、getting-started 100/140、docs/index 80/120。
- [ ] `editLink` / `llms.txt` / 搜索零结果巡检可选完成。
- [ ] 以上各项不作为 P0 / P1 的阻塞条件。

## 6 回滚

- P0 / P1 回滚：revert 对应文档提交；恢复 `README.md`、`docs/index.md`、`docs/guide/getting-started.md`、`docs/.vitepress/config.ts` 的原内容；内部文档与治理文档不动。
- 新页面：未发布直接删除；已发布保留一个指向旧页的 stub，或从导航移除并删除；不把 `status` frontmatter 当作重定向。
- P2 门禁回滚：移除 `check:front-door` / `check:component-pages` 的脚本、测试、`package.json` 脚本与 `docs:check` 链条目；把 `docs:check:line-count` 的 `LINE_COUNT_TARGETS` 整体恢复到 P2 前状态，包括移除新增的 getting-started / docs/index target；已修复的文档内容保留。
- 回滚验证：P0 / P1 的 diff 只含 docs、`docs/.vitepress/config.ts` 与根 `README.md`；P2 门禁回滚的 diff 另含 `scripts/docs/` 与根 `package.json`；不得含组件源码 / examples。`pnpm docs:check` 通过；`pnpm docs:build` 通过；README / getting-started 行数回到原值；顶部导航无内部文档直链；链接与锚点检查通过。
- 不改组件代码、examples 或视觉基线；回滚不涉及运行时。

## 7 本项目不做什么

- 不重写 105 个组件页；只补 `cell-group` API 与 Top 20 的无障碍 / 迁移 / 移动端。
- 不改组件代码、examples、视觉基线或 Phase 63 的组件实现。
- 不引入 Storybook / Histoire；现有 demo 插件与 component-meta 足够。
- 不做多版本文档站；1.x 只维护 latest。
- 不要求全量翻译；新增用户页先中文，英文按现有 parity 规则同步或标 `source-only`。
- 不把 `design` / `standards` / `plan` 的正文搬进指南；指南只做任务入口并链接到深度文档。
- 不新增超过 2 个文档门禁。
- 不要求 caomei-ui 在 Phase 63（2026-12-12 登记，见 `docs/plan/roadmap.md`）期间处理 Form / Paginator / Image / ActionSheet / 虚拟列表组件页。

## 8 提交前优化审查记录

- 审查日期：2026-12-12
- 作者自检：初稿完成
- 独立复核第一轮：不通过（blocker 2 / warning 3 / suggest 5）
- 第一轮修订：B1 示例数改为 315 个 `<demo>` 引用 / 320 个示例文件；B2 写明与 dependfix 试点提案共用模型但项目不同、不合并；W1 补 getting-started 的内容验收；W2 把 line-count 阈值收紧归入 P2 并分开回滚 diff；W3 把 README 目标 140 与 line-count 140/180 对齐；S1–S5 逐项处理
- 独立复核第二轮：通过（blocker 0 / warning 1 / suggest 3）
- 第二轮修订：W1 写明读数快照 `eea11d8f` 并补 en-US examples 命令；S1 回滚恢复整个 `LINE_COUNT_TARGETS`；S2 统一 icons 能力说明页口径；S3 明确 140 是目标 / warning 线、180 是 error 硬上限
- 复审：第二轮通过
- 通知：2026-12-12 caomei-ui [#123](https://github.com/CaoMeiYouRen/caomei-ui/issues/123) 已创建；issue 正文含提案链接与 commit `8a6a363`
- 项目结论：2026-12-12 caomei-ui 关闭 #123，结论为已采纳。Phase 64 完成 P0 / P1 并接入 P2 门禁：README 198→123 行、首页 34→69 行、getting-started 99→89 行、顶部导航 6→5 项 + 版本；新增安装与依赖 / 主题定制；组件页 API / 基础用法 / demo 105/105；`check:front-door` / `check:component-pages` 接入 `docs:check`；line-count 收紧。P2 可跳过项未做：105 页矩阵文件、`editLink` / `llms.txt`、搜索零结果巡检。落地差异见 §9。
- 单一目的：通过。只解决“前门与组件页一致性”，不混入组件实现、发布或规划模型改动。
- 无重复：通过。同目录已有 `2026-12-12-human-readable-docs.md`（dependfix 试点），与本提案共用“两个平面 / 页面合同”模型；本提案只覆盖 caomei-ui 组件库文档与组件页合同，与 dependfix #331 并行、不合并。已对比 `capabilities/registry.json` 与 caomei-ui 现有 `docs/standards/documentation.md`，无同题能力。
- 证据可复现：已修订。§2.5 补 docs / components / guide / standards / plan 行数、i18n 页数、示例数、README 第 51 行长度与 line-count 阈值命令；示例数统一为快照 `eea11d8f` 下的 315 个 `<demo>` 引用 / 320 个中文示例 / 620 个中英示例。
- 按项目分档：通过。仅 caomei-ui 受影响，已列 P0 / P1 / P2 与理由。
- 边界清楚：通过。§7 明确不重写组件页、不改代码、不引入 Storybook、不做多版本。
- 验收可判定：通过。P0 / P1 分别给出可勾选行为与失败判据。
- 回滚可执行：通过。§6 按文档提交 revert，不改运行时；新页与门禁有明确处置。
- 正文自包含：通过。issue 正文可只带 §1–§7 与提案链接；提交后由 issue 正文引用文件 URL + commit。
- 易变信息标日期：通过。体量与检查读数标 2026-12-12，并注明快照 `eea11d8f`；当前 HEAD 新增示例时按快照口径复算。

## 9 复盘（caomei-ui 试点）

- **P2 矩阵可被门禁替代**：caomei-ui 没有另出 105 页矩阵文件，而由 `check:component-pages` 输出合同面状态；后续组件库提案可直接把“矩阵”写成门禁输出，减少一份易腐文档。
- **首页第三条路径由项目选择**：实际落地为“主题定制”而非“从 PrimeVue 迁移”；`guide/theming` 已建，但首页与 getting-started 仍链 `/design/theming`。这是后续小项，不影响提案结案；未来提案可把“首页必含链接”写成 gate 的显式配置，而不是固定某一个页面。
- **提案与门禁要对齐**：本提案 §3.6 曾要求首页出现 `/components/showcase` 与 `/guide/primevue-migration`，实际 `check:front-door` 只强制安装 / 组件预览 / 无内部入口。后续提案若把某条验收写进门禁，应在提案里直接引用门禁脚本名，避免“提案写了、门禁没查”的漂移。

<!-- proposal-status:start -->
## 项目研判结论（自动生成）

> 数据源 `docs/proposals/status.json`；由 `node scripts/check-proposals.mjs --write` 生成，请勿手工编辑。

| 项目 | 结论 | 日期 | 依据 |
| :--- | :--- | :--- | :--- |
| caomei-ui | 已采纳 | 2026-12-12 | issue 回复 |

- **caomei-ui**：Phase 64 完成 P0 / P1 并接入 P2 门禁：README 198→123 行、首页 34→69 行、getting-started 99→89 行、顶部导航 6→5 项 + 版本；新增安装与依赖 / 主题定制；指南侧栏拆为开始 / 使用 / 开发；组件总览增加常用组件与选型表；cell-group 补 ComponentApi；组件页 API / 基础用法 / demo 105/105；check:front-door / check:component-pages 接入 docs:check；line-count 收紧为 README 140/180、getting-started 100/140、首页 80/120。P2 可跳过项未做：105 页矩阵文件、editLink / llms.txt、搜索零结果巡检。落地差异：首页第三条路径为主题定制而非迁移，主题入口仍指 /design/theming；mobile-readiness 仍在指南使用组。Phase 64 归档见 docs/design/governance/2026-12-13-phase64-archive.md。
<!-- proposal-status:end -->
