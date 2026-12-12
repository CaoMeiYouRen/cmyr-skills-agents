# 提案：人类可读文档分层与页面合同（dependfix 试点）

> 能力：—（文档模型，试点后再评估登记 capability）
> 发起：2026-12-12 ｜ 状态：已结案（dependfix 延后；逐项目结论见文末生成块）
> 审查：2026-12-12 独立复核第四轮通过（blocker 0 / warning 3 / suggest 2）
> 通知：2026-12-12 dependfix [#331](https://github.com/dependfix/dependfix/issues/331)
> 结论：2026-12-12 dependfix 研判为延后，登记 backlog P2；等 M79 归档后决定是否上收。
> 影响项目：dependfix

## 1 变更摘要

dependfix 的文档已经具备“可审计”的完整度，但人类可读性下降：quick start 469 行，文档首页被路线图、当前任务和规范占据，用户文档混入 `M` / `AC` / `T` 编号与“收口 / 门禁 / 事实源”等内部语言。问题不是“文档写得少”，而是同一套文档同时服务新用户、贡献者、维护者和 AI Agent，四种读者的信息需求互相冲突。

本提案建议把文档分成两个平面：

- **人类文档平面**：根 `README.md` + 文档站的使用 / 参考 / 开发入口，按任务组织，页面有固定合同和长度预算。
- **Agent / 治理平面**：`AGENTS.md`、`docs/standards`、`docs/plan`、`docs/design/governance` 继续保留，供 AI、维护者和审计使用；不再占据首页和主导航。

本提案先在 dependfix 试点，不新增上游 `standards/` 正文；试点通过后再评估是否沉淀为通用能力。提案只描述目标与验收，不携带补丁或“照做”命令序列，具体拆分方式由 dependfix 项目决定。

## 2 背景与证据

### 2.1 文档体量

| 指标 | 读数（2026-12-12） |
| :--- | :--- |
| `docs` 总量 | 248 篇 39,724 行 |
| `docs/guide/quick-start.md` | 469 行 |
| `docs/guide/configuration.md` | 423 行 |
| `docs/guide/deployment.md` | 434 行 |
| `docs/guide` 总量 | 12 篇 3,378 行 |
| `docs/design` 总量 | 96 篇 18,385 行 |
| `docs/plan` 总量 | 105 篇 11,880 行 |

给人看的指南只占文档总量的一小部分，内部设计、规划和治理文档占据主导。内部文档多本身不是问题；问题是它们同时占据了文档站首页和主导航。

### 2.2 入口与导航

以下读数均为 2026-12-12。

- 中文顶部导航 4 项（英文 3 项）：首页 / 快速开始 / 架构设计 / 路线图。其中“架构设计”“路线图”是内部文档。
- 文档首页 11 张功能卡。CLI、GitHub Action、独立管理平台三张卡存在，但都链到 quick-start / architecture，没有任务型入口；同时混入路线图、当前任务、项目规范。
- `docs/guide` 侧栏 11 项，混着快速开始、技术栈、发布记录、1.0 发布清单、契约冻结、真实环境矩阵和 AI 协同开发；用户任务与贡献者 / 发布流程没有分开。第 12 篇 `api-v1` 不在侧栏，是 IA 缺口的一部分。

### 2.3 语言与内容

- `docs/guide` 中可检索到 37 个 `M` 编号、3 个 `AC`、5 个 `T`；46 次“门禁”、17 次“验收”（2026-12-12）。
- `quick-start` 包含 sandbox、rootless Docker、K8s/Helm、GitHub App、跨大版本升级等参考 / 运维内容；它实际上承担了 quick start、CLI 参考、Action 参考和运维手册四种职责。
- `configuration` 同时承担“常用配置”“Token 权限”“平台环境变量”“完整配置表”四种职责。
- `deployment` 同时承担“首次启动”“资源规格”“数据卷权限”“镜像变体”“健康探针”“故障排查”六种职责。

### 2.4 现有规则

- `docs/standards/documentation.md` 对 `docs/guide/*.md` 的阈值是：`<=500` 健康、`501-800` warning、`>800` 强制分片。469 行的 quick start 仍被判为“健康”，现有行数门禁抓不住“过长但未超线”的问题。
- VitePress 配置使用 `ignoreDeadLinks: true`；`check:docs` 的 `site-links` 已覆盖 nav / sidebar / 首页 frontmatter 的源文件存在性，但 rewrite / 跨 locale 后的路由解析仍可能被静默放过。
- `docs:check:guides` 只保证 quick-start / configuration 的中英键位、H2 与 H3 数量对齐；它不判断页面是否可读。

### 2.5 可复现检查

```bash
cd dependfix

find docs -name '*.md' | wc -l
find docs -name '*.md' -print0 | xargs -0 cat | wc -l

wc -l docs/guide/quick-start.md docs/guide/configuration.md docs/guide/deployment.md
find docs/guide -name '*.md' | wc -l
find docs/guide -name '*.md' -print0 | xargs -0 cat | wc -l
find docs/design -name '*.md' | wc -l
find docs/design -name '*.md' -print0 | xargs -0 cat | wc -l
find docs/plan -name '*.md' | wc -l
find docs/plan -name '*.md' -print0 | xargs -0 cat | wc -l

rg -o '\bM[0-9]{1,3}(\.[0-9]+)?\b' docs/guide | wc -l
rg -o --no-filename '\bAC[0-9]+\b' docs/guide | wc -l
rg -o --no-filename '\bT[0-9]{3,}\b' docs/guide | wc -l
rg -o --no-filename '门禁|验收' docs/guide | sort | uniq -c

rg -c '^\s+- title:' docs/index.md
sed -n '17,22p' docs/.vitepress/config.ts
sed -n '23,27p' docs/.vitepress/config.ts
sed -n '30,45p' docs/.vitepress/config.ts
find docs/i18n/en-US/guide -name '*.md' | wc -l

rg -n 'docs/guide/\*\.md|ignoreDeadLinks' docs/standards/documentation.md docs/.vitepress/config.ts
rg -l 'guide/api-v1' docs scripts | wc -l
rg -n 'guide/api-v1' docs scripts | wc -l
```

## 3 建议改动

### 3.1 两个平面

| 平面 | 读者 | 内容 | 入口 |
| :--- | :--- | :--- | :--- |
| 人类文档 | 新用户、运维、贡献者 | 快速开始、任务指南、参考、排障、开发 | README + 文档站主导航 |
| Agent / 治理 | AI、维护者、审计 | 规范、规划、设计、治理、审计、调研 | `AGENTS.md` + `docs/project` 或仓库内链 |

原则：**人类文档做减法，Agent 文档做加法；两边用链接桥接，不互相复制。**

### 3.2 五种页面类型与页面合同

建议人类文档只保留五种类型：

- tutorial：第一次成功，目标导向。
- how-to：完成一个具体任务。
- reference：查参数、配置、API。
- explanation：理解概念、架构与取舍；设计决策用 ADR 结构。
- troubleshooting：症状、原因、修复、验证。

每个用户页按同一顺序写：

1. 一句话：本页解决什么问题、适合谁、前置条件、预计时间。
2. 最短成功路径。
3. 步骤：动词开头，一步一个动作，命令可复制，每步有预期结果。
4. 验证：怎么知道成功了。
5. 失败：症状 → 原因 → 修复 → 验证。
6. 为什么：设计取舍、备选方案、代价（概念页 / ADR 必须有）。
7. 下一步：相关链接。

### 3.3 信息架构（建议，项目可调整）

**顶部导航**：目标态为使用 / 参考 / 开发 / 项目 / GitHub，最多 5 项。P0 先上使用 / 参考 / GitHub 3 项；开发 / 项目在 P2 入口页就绪后加入。

- 使用（P0）：快速开始 / CLI / GitHub Action / 管理平台 / 配置；排障在 P1 页面就绪后加入。
- 参考（P0）：CLI 参数 / Action 输入；环境变量 / 报告格式随 P1 页面补齐；API v1 先保留 `/guide/api-v1` 路径，P1 在参考区加入口。
- 开发（P2）：本地开发 / 架构 / 模块 / 测试 / 发布。
- 项目（P2）：路线图 / 规范 / 治理 / 调研（二级分组，不在一级导航直链）。
- GitHub：外链。

**首页**：3 条读者路径 + 工作原理 + 版本条，不再放路线图、当前任务、规范卡片。

```text
Hero：自动修复 GitHub Dependabot / Code Scanning 告警
      先报告，再修复，最后提 PR。每一步都可审计。
      [5 分钟试用 CLI]  [接入 GitHub Action]

三张入口卡：
  CLI 用户 / GitHub Action 用户 / 平台运维

工作原理：拉取告警 → 升级依赖 → 验证 → 创建 PR

当前版本：链到 GitHub Releases（不手写死版本号）
文档入口（目标态）：使用 / 参考 / 开发；P0 先渲染使用 / 参考
```

**URL 分区**：

| 前缀 | 内容 | 主导航 |
| :--- | :--- | :--- |
| `/guide/*` | 快速开始、CLI、Action、平台、配置、Token、自动合并、多仓库、pnpm audit、sandbox、GitHub App、跨大版本 | 是 |
| `/reference/*` | CLI 参数、Action 输入、环境变量、API v1、报告格式 | 是 |
| `/troubleshooting/*` | 403、OOM、lockfile 失败、数据库未初始化 | 是（P1 后） |
| `/development/*` | 本地开发、架构概览、模块、测试、发布、AI 协同、技术栈 | 是 |
| `/project/*` | 路线图、规范、治理、调研 | 是（二级） |
| `/design`、`/standards`、`/plan`、`/research` | 现有内部文档 | 否，从 `/project/` 进入 |

API v1 目前 `docs/guide/api-v1.md` 被 `scripts/check-api-v1-contract.mjs` 硬编码，另有 9 个文件 / 15 处引用（2026-12-12）；P1 先保留原路径，只在参考区加入口，迁移另批处理。

### 3.4 按项目分档

| 项目 | 必须（P0） | 建议（P1） | 可跳过（P2） | 理由 |
| :--- | :--- | :--- | :--- | :--- |
| dependfix | 首页、README、quick-start、顶部导航；P0 新增 / 修改页去 `M` / `AC` / `T` 与黑话 | 配置 / 部署 / 排障拆分；5 个 top task how-to；3 篇排障；全量用户文档去 `M` / `AC` / `T`；`ignoreDeadLinks: false` | `development` / `project` 入口、模板、`check:human-docs`、`llms.txt`、中文分词、全量 frontmatter | 当前最痛的是“第一眼找不到入口”和“quick start 过长”；先解决入口，再解决细节 |

P0 共 6 页：3 改（首页、README、quick-start）+ 3 新（CLI、GitHub Action、平台）。P1 处理 `configuration` / `deployment` / 排障。P2 再做 `development` / `project` 与可选门禁。

quick start 80 行是建议值；项目在研判中可改，改了写入结论，验收按项目确认值。

### 3.5 写作规则

**用户文档禁用**：

- `M\d+`、`AC\d+`、`T\d{3,}` 等内部编号。
- “收口、闭环、门禁、事实源、原子、挂接、消费方、对齐、落地、验收、回归”。
- 版本历史：`0.5.0 新增… 0.6.0 修复…` 进 CHANGELOG / release notes，不进 getting started。
- “见 §X”式内部引用；用户文档只链页面标题。

禁用词按上下文判定；“回归测试”、引用 GitHub 分支保护等产品语义时，可由项目维护的 allowlist 放行，但必须写明理由。

**长度预算（建议）**：

| 类型 | 上限 |
| :--- | :--- |
| tutorial / quick start | 80 行 |
| how-to | 200 行 |
| explanation / ADR | 250 行 |
| troubleshooting | 200 行 |
| reference | 不设硬上限，表格优先 |
| 内部文档 | 沿用项目现有阈值 |

行数阈值仍由 `docs/standards/documentation.md §3` 的唯一表维护；若项目新增类型预算，先改该表，不另起第二套。P0 的 80 行按 `wc -l` 人工验收，不新增门禁。

### 3.6 文档站

- 保留 VitePress，不迁移生成器。
- 顶部导航目标态为使用 / 参考 / 开发 / 项目 / GitHub（P0 先 3 项，P2 补齐）；内部文档移出一级导航直链。
- 首页改为 3 条读者路径；删掉路线图、当前任务、规范卡片。
- 把 `ignoreDeadLinks` 从 `true` 改为 `false` 放在 P1，先清存量死链，再关闭。
- `editLink` 由项目决定是否加，不固定实现。
- 英文现有 4 篇 guide（quick-start / configuration / deployment / tech-stack）；只同步 quick-start / configuration 的改动，deployment / tech-stack 保持现状，不扩写；新增页先中文。
- `llms.txt`、中文搜索分词、全量 frontmatter 作为 P2 可选项，不阻塞 P0。

### 3.7 门禁

现有 `gates:docs` 22 项（2026-12-12）。P2 可选新增 1 个门禁 `check:human-docs`，不改造现有门禁链：

- 范围：`docs/guide/**`、`docs/reference/**`、`docs/troubleshooting/**`、`docs/i18n/en-US/guide/**`。
- 规则：frontmatter 必填字段、用户文档禁用词；不新增第二套行数阈值，行数仍由 `check-doc-size` 负责。
- 允许 `legacy` 白名单，但只豁免禁用词 / 编号，不豁免行数；每条写移除日期。
- 是否接入 `gates:docs` 由 dependfix 决定；也可以先作为 review 检查项跑一个阶段。

## 4 需要项目 agent 研判的问题

1. 是否接受“人类文档 / Agent 治理文档”两个平面？如果不接受，替代方案是什么？
2. 内部文档继续公开但降级到 `/project`，还是移到仓库内私有目录？前者保留透明与现有 URL，后者更彻底但迁移成本高。
3. P0 共 6 页（3 改 + 3 新），是否足够？还是要一次拆完 `configuration` / `deployment`？
4. quick start 80 行、how-to 200 行、explanation 250 行的预算是否适合 dependfix？如果太紧，项目希望的上限是多少？
5. 英文只同步 quick-start / configuration，deployment / tech-stack 保持现状，新增页先中文，是否可以接受？
6. `check:human-docs` 是直接接入 `gates:docs`，还是先作为 review 检查项跑一个阶段？只查 frontmatter 与禁用词，不查行数，是否够用？
7. 方案登记在 `docs/design/governance/` 并在 `todo.md` / `backlog.md` 只留一行指针，是否符合项目规划规范？
8. 是否确认本次是 docs-only 改动，不改 CLI / Action / 平台运行时，也不与 M79 代码批次混提？
9. API v1 先保留 `/guide/api-v1` 路径、只在参考区加入口，还是接受迁移并同步 `check-api-v1-contract.mjs` 与 9 个文件 / 15 处引用？
10. `ignoreDeadLinks: false` 放在 P1、清完存量死链后关闭，是否可以接受？

## 5 验收标准

### P0（必须）

- [ ] 文档首页只保留 3 条读者路径、工作原理和版本条；路线图、当前任务、规范不再出现在首页。
- [ ] 顶部导航不超过 5 项；P0 阶段先上 3 项（使用 / 参考 / GitHub），开发 / 项目在 P2 入口页就绪后加入；内部文档不在一级导航直链；P0 导航项都有真实目标页，不挂空链接。
- [ ] `docs/guide/quick-start.md` 不超过项目确认的预算（建议 80 行），第一条可执行命令出现在前 20 行。
- [ ] P0 涉及的 6 页（首页、README、quick-start、CLI、GitHub Action、平台）没有 `M` / `AC` / `T` 编号和用户文档黑话。
- [ ] `pnpm gates:docs` 通过；`pnpm docs:build` 通过。

**P0 失败判据**：quick start 超过项目确认预算（建议 80 行）即 P0 不通过；预算 +1 至预算 +20 行在报告中记为 warning 以区分“略超”和“严重超”，但结论仍是不通过。首页仍出现路线图 / 当前任务 / 规范卡片；顶部导航出现内部文档直链或空链接；P0 页面仍出现 `M` / `AC` / `T` 或黑话；`gates:docs` / `docs:build` 因本次改动变红且未修复。

### P1（建议）

- [ ] 至少 5 个 top task 有独立 how-to：report-only、fix-and-pr、GitHub Action、平台部署、Token 配置。
- [ ] 至少 3 篇排障页，按“症状 → 原因 → 修复 → 验证”组织。
- [ ] `docs/guide`、`docs/reference`、`docs/troubleshooting` 中 `M` / `AC` / `T` 编号为 0，用户文档黑话为 0。
- [ ] `configuration` / `deployment` 完成拆分；`pnpm docs:build` 在 `ignoreDeadLinks: false` 下通过。
- [ ] 本地 `pnpm docs:dev` 搜索 `403`、`OOM`、`lockfile`、`token`，每个查询的前 3 条结果包含对应页面：`troubleshooting/403` 或 `guide/tokens`、`troubleshooting/oom`、`troubleshooting/lockfile`、`guide/tokens`。
- [ ] 可用性测试：至少 1 名未使用过 dependfix 的受试者（n=1 作为 smoke test；n≥3 才作为统计结论），在干净环境（Node 版本按 README、公开测试仓库、只读 token）从文档首页开始，按 quick start 完成 `report-only`；≤5 分钟通过，6–10 分钟或 2 次求助记 warning，>10 分钟或 >2 次求助失败；记录耗时与卡点。fixture 仓库：待项目填写（通知前补齐 URL）。

**P1 失败判据**：少于 5 个 how-to 或少于 3 篇排障；用户文档仍出现 `M` / `AC` / `T` 或黑话；`configuration` / `deployment` 未完成拆分；`docs:build` 在 `ignoreDeadLinks: false` 下失败；搜索前 3 条没有对应页面；可用性测试 >10 分钟或求助 >2 次。

### P2（可跳过）

- [ ] `development` / `project` 入口页存在，且可从导航到达。
- [ ] 至少 5 个页面模板存在，并至少有 1 个页面实际使用。
- [ ] `check:human-docs` 接入 `gates:docs`，或作为 review 检查项有 1 次运行记录。
- [ ] `llms.txt` 为可选项；若生成，至少列出 20 个关键页。
- [ ] 以上各项不作为 P0 / P1 的阻塞条件。

## 6 回滚

- P0 / P1 回滚：revert 对应文档提交；恢复 `docs/index.md`、根 `README.md`、`docs/guide/quick-start.md`、`docs/.vitepress/config.ts` 的原内容；内部文档与治理文档不动。
- 新页面：未发布直接删除；已发布则保留一个指向旧页的 stub，或直接从导航移除并删除。文档站部署在 GitHub Pages，仓库内没有 `vercel.json`，不使用 301；不把 `status: deprecated` 当作重定向。
- `ignoreDeadLinks`：若关闭后构建失败，先改回 `true` 并记录原因；已修复的有效链接保留，不回滚成死链。
- P2 门禁：移除 `check:human-docs` 脚本、测试、`package.json` 脚本、`DOC_GATES` 条目、`test.yml` 步骤与 `run-doc-gates.test.mjs` 的对应断言；文档内容保留。
- 回滚验证：P0 / P1 的 diff 只含 docs / scripts 与根 `README.md`；P2 门禁回滚的 diff 另含根 `package.json` 与 `.github/workflows/test.yml`；不得含运行时源码。`pnpm gates:docs` 通过；`pnpm docs:build` 通过；`wc -l docs/guide/quick-start.md` 回到原值；顶部导航无内部文档直链；`check:docs` 通过，并对改动页做 VitePress 路由探测（含跨 locale / rewrite），确认无本地链接、锚点与路由死链。

## 7 本项目不做什么

- 不新增上游 `standards/human-docs.md` 正文；试点通过后再评估是否沉淀为通用规范。
- 不提供 dependfix 的补丁、命令序列或逐文件改写清单；拆分方式由项目决定。
- 不替项目决定 `todo.md` / `backlog.md` 的登记位置、提交拆分或发布窗口。
- 不要求 dependfix 改 CLI、GitHub Action、平台运行时或 M79 代码。
- 不要求全量翻译、全量 frontmatter 或一次性重写 39,724 行文档。
- 不把 `design` / `standards` / `plan` / `research` 的正文搬进提案。
- 不把 `status: deprecated` 当作 URL 重定向；回滚用 stub 或删除。

## 8 提交前优化审查记录

- 审查日期：2026-12-12
- 作者自检：初稿完成
- 独立复核第一轮：不通过（blocker 4 / warning 12 / suggest 7）
- 第一轮修订：B1 修正 500 行阈值口径；B2 把分档与 P0 / P1 / P2 验收绑定；B3 补可用性测试与搜索测试协议及失败判据；B4 补齐门禁 / 死链 / 新页 / 验证的回滚；W1–W12 逐项处理
- 独立复核第二轮：不通过（blocker 2 / warning 8 / suggest 6）
- 第二轮修订：B-1 统一 quick-start 验收与失败阈值；B-2 回滚改为 GitHub Pages 可执行的 stub / 删除；W-1 API v1 计数改为 9 文件 / 15 处；W-2 收窄 nav / sidebar 死链表述；W-3 补黑话与拆分失败判据；W-4 P0 导航收敛为 3 项；W-5 补 fixture 与 6–10 分钟 warning 语义；W-6 补日期与 docs 总量命令；W-7 修正自检表述；W-8 P2 拆成独立 checkbox
- 独立复核第三轮：不通过（blocker 1 / warning 6 / suggest 5）
- 第三轮修订：B-3 回滚验证按 P0 / P1 与 P2 分别写 diff 范围；W-1 fixture 占位；W-2 导航标“目标态”；W-3 首页 mock 标“目标态”；W-4 死链验证改为 `check:docs` + 路由探测；W-5 同步回滚自检；W-6 通知前回填 commit
- 独立复核第四轮：通过（blocker 0 / warning 3 / suggest 2）
- 复审结论：通过，可进入用户授权通知；通知前同步审查记录（本轮已完成）与 issue 正文 commit（提交后回填），fixture URL 在 P1 执行前由项目补齐
- 通知：2026-12-12 dependfix [#331](https://github.com/dependfix/dependfix/issues/331) 已创建；issue 正文含提案链接与 commit `6f2ff6d`
- 项目结论：2026-12-12 dependfix 延后（deferred）。接受两平面，但不做物理双树：内部文档保持公开，P0 移出一级导航，P2 加 `/project` 入口；P0 调整为 3 改 + 4 新（CLI / GitHub Action / 平台 / 沙箱），quick-start 预算 100 行，en quick-start 同批重写；门禁收窄为用户面 `M` / `AC` / `T` + 6 个无歧义黑话；API v1 实测 10 文件 / 16 处；`ignoreDeadLinks:false` 实测 116 条断链（95 源码指针 + 21 en-US 跨 locale），不直接关闭。已登记 backlog P2，commit `92f84049`（本地未推送），等 M79 归档后决定是否上收。详见 [comment 7648978163](https://github.com/dependfix/dependfix/issues/331#issuecomment-7648978163)。
- 单一目的：通过。只解决“人类文档入口与页面合同”，不混入代码、发布或规划模型改动。
- 无重复：通过。已对比 `docs/proposals/`、`capabilities/registry.json` 与 dependfix 现有 `docs/standards/documentation.md`，无同题提案或能力。
- 证据可复现：已修订。§2.5 补 docs / design / plan 行数、guide 篇数、AC / T 基线、首页卡片数、侧栏项、英文页数；500 行口径按文档原表更正；API v1 计数统一为 9 文件 / 15 处。
- 按项目分档：已修订。仅 dependfix 受影响，必须（P0）/ 建议（P1）/ 可跳过（P2）与验收逐条绑定。
- 边界清楚：通过。§7 明确不新增上游规范、不携带补丁、不改运行时。
- 验收可判定：已修订。P0 / P1 分别给出可勾选行为与失败判据；主观项改为有受试者、环境、起点、计时方式的可用性测试。
- 回滚可执行：已修订。覆盖页面、死链、门禁、新页与验证步骤；P0 / P1 diff 含 docs / scripts 与根 README，P2 门禁 diff 含根 package.json 与 test.yml；不把 `status: deprecated` 当重定向。
- 正文自包含：通过。issue 正文带 §1–§7 与提案链接；提案文件不自引用 commit，提交后由 issue 正文引用文件 URL + commit。
- 易变信息标日期：已修订。体量与检查读数标 2026-12-12；`gates:docs` 写 22 项；文档总量写 39,724 行。

<!-- proposal-status:start -->
## 项目研判结论（自动生成）

> 数据源 `docs/proposals/status.json`；由 `node scripts/check-proposals.mjs --write` 生成，请勿手工编辑。

| 项目 | 结论 | 日期 | 依据 |
| :--- | :--- | :--- | :--- |
| dependfix | 延后 | 2026-12-12 | issue 回复 |

- **dependfix**：接受两平面，但不做物理双树：内部文档保持公开，P0 移出一级导航，P2 加 /project 入口；P0 调整为 3 改 + 4 新（CLI / GitHub Action / 平台 / 沙箱），quick-start 预算 100 行，en quick-start 同批重写；门禁收窄为用户面 M / AC / T + 6 个无歧义黑话；API v1 实测 10 文件 / 16 处；ignoreDeadLinks:false 实测 116 条断链（95 源码指针 + 21 en-US 跨 locale），不直接关闭。已登记 backlog P2，commit 92f84049（本地未推送），等 M79 归档后决定是否上收。issue comment 7648978163。
<!-- proposal-status:end -->
