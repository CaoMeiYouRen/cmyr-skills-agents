# 提案：应用文档前门与开发者文档分层（momei 试点）

> 能力：—（应用文档前门模型，试点后再评估登记 capability）
> 发起：2026-12-13 ｜ 状态：已通知（momei [#1178](https://github.com/CaoMeiYouRen/momei/issues/1178)；逐项目结论见文末生成块）
> 审查：2026-12-13 独立复核第二轮通过（blocker 0 / warning 2 / suggest 3；warning 理由：镜像计数笔误、§3.6 门禁范围概括与条文不一致）
> 通知：2026-12-13 momei [#1178](https://github.com/CaoMeiYouRen/momei/issues/1178)
> 影响项目：momei

## 1 变更摘要

momei 的文档已经具备“可审计”的完整度，但人类可读性被内部文档稀释：文档首页 16 张功能卡里 10 张是内部文档，“开始阅读”直接指向路线图；`guide` 10 篇 1,504 行，而 `design` 177 篇 26,716 行、`plan` 67 篇 10,907 行、`reports` 51 篇 8,641 行；顶部导航和侧栏把翻译治理、API 设计、回归记录、审计记录与用户指南混在一起。

问题不是“文档写得少”，而是同一套文档同时服务博主、自部署者、贡献者、维护者和 AI Agent。本提案建议：

1. 把文档分成“人类文档平面”和“Agent / 治理平面”；
2. 先修前门：README、文档首页、quick-start、顶部导航；
3. 把 `guide` 拆成“使用 / 开发 / 参考”，内部文档收进“项目”；
4. 只加 2 个文档门禁，不重写 177 篇设计文档；
5. 先在 momei 试点，不新增上游 `standards/` 正文。

momei 当前无进行中阶段（第九十五阶段已于 2026-12-10 归档，95.3 延后），适合在下一阶段准入前处理本提案。

## 2 背景与证据

### 2.1 文档体量

| 指标 | 读数（2026-12-13） |
| :--- | :--- |
| `docs` 总量 | 390 篇 57,710 行 |
| `docs/guide` | 10 篇 1,504 行 |
| `docs/design` | 177 篇 26,716 行 |
| `docs/plan` | 67 篇 10,907 行 |
| `docs/reports` | 51 篇 8,641 行 |
| `docs/standards` | 13 篇 3,032 行 |
| `docs/i18n` | 71 篇（en-US / zh-TW / ko-KR / ja-JP） |

`docs/design` + `docs/plan` + `docs/reports` 合计约 46,000 行，是 `docs/guide` 的 30 倍。内部文档不是不该有，而是不该占据首页和主导航。

以下 §2.2–§2.4 读数均为 2026-12-13。

### 2.2 前门

- `README.md` 278 行；包含功能、在线体验、技术栈、项目结构、AI 协同开发、文档、部署、Hexo 迁移、快速开始等多类内容，用户与贡献者信息混在一起。
- `docs/index.md` 66 行，16 张功能卡。10 张是内部文档（项目规划、待办、规划规范、AI 协作规范、API 规范、设计文档、功能模块、专项治理、测试规范、安全规范）；4 张是用户/评估入口（功能特性、快速开始、方案对比、部署指南）；2 张是贡献者入口（开发指南、AI 协同开发）。
- 首页主按钮“开始阅读”指向 `/plan/roadmap`，不是快速开始或部署。
- 顶部导航 6 项：首页 / 快速开始 / 翻译治理 / 部署指南 / API 设计 / 关于；其中“翻译治理”“API 设计”是内部/治理文档，“关于”混着贡献、安全、行为准则、更新日志。
- 侧栏 8 组：指南 / 项目规划 / 回归记录 / 审计记录 / 开发规范 / 功能模块 / 专项设计与治理 / 设计文档；8 组中只有“指南”以用户内容为主。

### 2.3 指南混合

`docs/guide` 10 篇里，真正面向使用者的有 7 篇：快速开始、部署、环境变量、功能特性、方案对比、增强包、法律协议模板；其余 3 篇是：

- `translation-governance.md` 209 行：翻译治理与贡献流程，属于治理/贡献者文档；
- `development.md` 112 行：本地开发；
- `ai-development.md` 115 行：AI 协同开发。

`legal-templates.md` 92 行是用户功能入口（`features.md` 直接链接），归入“使用”或“参考”，不要漏配导航。

`variables.md` 288 行同时承担“常用配置”“完整环境变量表”“系统设置映射”三种职责；`deploy.md` 252 行同时承担 Vercel、Docker、自托管与排障。

### 2.4 现有规则

- `docs/standards/documentation.md` 264 行，定义了目录、标题、链接、翻译、事实源、AI 协同；没有“前门页面合同”“用户文档禁用词”“页面类型”。
- `docs/standards/documentation.md §3.2` 写“避免冗长描述，优先使用列表和表格”；这对 reference 合适，但对 tutorial/how-to 会把步骤写成清单，失去因果。
- `scripts/docs/check-line-count.mjs` 当前 README 阈值 300/400，quick-start 165/230；README 278 行仍判“健康”，quick-start 145 行也健康，抓不住“单行长段落”和“前门信息架构”问题。
- `docs:build` 与 `docs:check:*` 已覆盖链接、锚点、行数、翻译 freshness 等；没有前门结构检查。
- i18n 有 4 个 locale；`docs:check:source-of-truth` 已按 `must-sync` / `summary-sync` / `source-only` 分层。

### 2.5 可复现检查

```bash
# 在 momei 仓库根目录执行

wc -l README.md docs/index.md docs/guide/quick-start.md docs/guide/deploy.md docs/guide/variables.md
wc -l docs/guide/translation-governance.md docs/guide/development.md docs/guide/ai-development.md docs/guide/legal-templates.md
find docs -name '*.md' | wc -l
find docs -name '*.md' -print0 | xargs -0 cat | wc -l
find docs/guide -name '*.md' | wc -l
find docs/guide -name '*.md' -print0 | xargs -0 cat | wc -l
find docs/design -name '*.md' | wc -l
find docs/design -name '*.md' -print0 | xargs -0 cat | wc -l
find docs/plan -name '*.md' | wc -l
find docs/plan -name '*.md' -print0 | xargs -0 cat | wc -l
find docs/reports -name '*.md' | wc -l
find docs/reports -name '*.md' -print0 | xargs -0 cat | wc -l
find docs/standards -name '*.md' | wc -l
find docs/standards -name '*.md' -print0 | xargs -0 cat | wc -l
find docs/i18n -name '*.md' | wc -l

rg -c '^    - title:' docs/index.md
rg -c '^      link:' docs/index.md
sed -n '34,56p' docs/.vitepress/config.ts
sed -n '56,220p' docs/.vitepress/config.ts
rg -n 'README_TARGETS|quick-start|warningLimit|errorLimit' scripts/docs/check-line-count.mjs | head -20
```

## 3 建议改动

### 3.1 两个平面

| 平面 | 读者 | 内容 | 入口 |
| :--- | :--- | :--- | :--- |
| 人类文档 | 博主、自部署者、贡献者 | 快速开始、功能、部署、配置、迁移、开发、排障 | README + 文档站主导航 |
| Agent / 治理 | AI、维护者、审计 | 设计、规划、规范、回归、审计、治理 | `AGENTS.md` + `项目` 入口或仓库内链 |

原则：**人类文档做减法，Agent 文档做加法；两边用链接桥接，不互相复制。**

### 3.2 前门合同

**README**

- 目标 ≤180 行。
- 结构：一句话定位 → 核心特性 → 在线体验 → 快速开始（Vercel / Docker 两条命令）→ 文档入口 → 贡献 / 许可。
- “技术栈 / 项目结构 / AI 协同开发”移到开发文档，README 只留 3 行 + 链接。
- “Hexo 迁移工具”移到独立迁移指南，README 只留一句 + 链接。
- 保留多语言镜像，但只同步用户入口页；内部文档不扩翻。

**文档首页**

- 目标 ≤80 行。
- 三条路径：我是博主 / 我是自部署者 / 我是贡献者。
- 放“快速开始”和“部署”两个主按钮，不放“开始阅读 → 路线图”。
- 保留功能特性、方案对比、部署指南、快速开始四张用户卡；其余内部卡全部移出。
- 增加一个“常用任务”区：部署、配置、写文章、AI 翻译、从 Hexo 迁移。

**quick-start**

- 目标 ≤120 行；第一个代码块在前 25 行内。
- 只保留：本地零配置启动、Vercel 一键部署、Docker 最小运行、下一步。
- “正式部署检查清单”“Cloudflare 外围能力”“Newsletter 链路验证”移到 deploy / troubleshooting。
- 每步给预期结果；失败时链到排障页。

**导航**

- 顶部 5 项 + GitHub：使用 / 开发 / 参考 / 项目 / GitHub。
- 使用：快速开始 / 功能 / 部署 / 配置 / 从 Hexo 迁移。
- 开发：本地开发 / 架构 / 模块 / 测试 / AI 协同。
- 参考：API / 环境变量 / 数据库。
- 项目：规划 / 规范 / 治理 / 回归与审计。
- 侧栏把“翻译治理 / 开发 / AI 协同”移入开发组；内部文档统一收进“项目”。
- P0 先做 root（简体中文）；en-US / zh-TW / ko-KR / ja-JP 的导航与首页在 P2 同步，P0 不要求全 locale 一次改完，但不得新增内部入口。

### 3.3 应用文档类型

- tutorial：第一次成功（本地跑起来、部署上线）。
- how-to：部署到 Vercel / Docker、配置对象存储、配置 AI、从 Hexo 迁移。
- reference：环境变量、API、数据库表。
- explanation：架构、模块、设计取舍；用 ADR 记录“为什么”。
- troubleshooting：部署失败、数据库连接、AUTH_SECRET、存储、AI 配额。

Top tasks 先覆盖 5 个：部署、配置、写文章/发布、AI 翻译、从 Hexo 迁移。

### 3.4 按项目分档

| 分档 | 内容 | 理由 |
| :--- | :--- | :--- |
| **必须（P0）** | README、文档首页、quick-start、顶部导航 | 这是“第一眼能不能用”的问题；不改内部文档 |
| **建议（P1）** | guide 拆为使用 / 开发 / 参考（`legal-templates` 归入使用或参考）；新增配置、迁移、排障页；内部文档收进“项目”；`docs/project/index.md` | 让博主、自部署者、贡献者各自找到入口 |
| **可跳过（P2）** | `check:front-door` / `check:human-docs`；line-count 收紧；ADR 模板；`llms.txt`；翻译范围收敛 | 不阻塞 P0 / P1，下一阶段再做 |

### 3.5 文档站

- 保留 VitePress；不迁移生成器。
- 保留现有 local search 与 `editLink`。
- 不新增多版本文档站；momei 是应用，只维护 latest。
- 翻译只覆盖用户入口页（快速开始、部署、配置、功能、迁移）；内部文档标 `source-only`。
- 首页不再展示内部卡片；内部入口收进“项目”。
- `llms.txt` 作为 P2 可选项。

### 3.6 门禁

现有 `docs:build` 与 `docs:check:*` 已覆盖链接、锚点、行数、翻译 freshness 等，不再堆门禁。最多加 2 项。规则正文建议放 `docs/standards/human-docs.md`（≤120 行，路径与行数为建议，项目可改），只写前门合同、页面类型、禁用词与验收；不复制 `documentation.md` 的治理条款。

门禁只查行数、首个代码块、内部卡片、入口存在性与禁用词；导航项、三条路径、迁移入口等结构性判断由人工 review，避免“提案写了、门禁没查”的漂移。

**`check:front-door`**

- 范围：`README.md`、`docs/index.md`、`docs/guide/quick-start.md`。
- README ≤180 行；首页 ≤80 行；quick-start ≤120 行；第一个代码块 ≤25 行。
- 首页禁止出现 `/plan/`、`/standards/`、`/design/` 卡片；必须出现快速开始与部署入口。
- README 不得保留“技术栈 / 项目结构 / AI 协同开发”的一级章节；检查时按标题正文匹配，允许标题带 emoji。

**`check:human-docs`**

- 范围：`docs/guide/**` 与 `docs/i18n/*/guide/**` 的用户页。
- 用户页禁止 `M\d+`、`AC\d+`、`T\d{3,}` 与“收口 / 闭环 / 门禁 / 事实源 / 原子 / 挂接 / 消费方 / 对齐 / 落地 / 验收 / 回归”。
- `translation-governance` / `development` / `ai-development` 不在用户页范围，移入开发后不参与该规则。
- 允许 allowlist，但每条写理由与移除条件。

同时调整 `docs:check:line-count`：`README.md` 180/240、首页 80/120、quick-start 120/160。**4 个 README 多语言镜像（连同 README.md 共 5 个 target）暂保持 300/400**，待各语种入口同步到 180 行以内再收紧；否则 P2 一落地就会让 `docs:build` 变红。实现时需把 `README_TARGETS` 从 5 文件同构 map 拆成逐文件阈值。

## 4 需要项目 agent 研判的问题

1. 是否接受“人类文档 / Agent 治理文档”两个平面？如果不接受，替代方案是什么？
2. 内部文档继续公开但降级到“项目”，还是移到仓库内私有目录？
3. P0 只改 README、文档首页、quick-start、顶部导航，是否足够？还是要一次拆完 guide 侧栏？
4. README ≤180 行、首页 ≤80 行、quick-start ≤120 行，是否适合 momei？如果太紧，项目希望的上限是多少？
5. `translation-governance` / `development` / `ai-development` 是移动到 `docs/development/`，还是保留路径、只改导航分组？移动需要同步链接与翻译。
6. 新增“配置 / 从 Hexo 迁移 / 排障”页，是否接受？排障先覆盖哪 3 个问题？
7. `check:front-door` / `check:human-docs` 是直接接入 `docs:build` 前置链 / `docs:check:*`，还是先作为 review 检查项跑一个阶段？
8. 翻译范围是否收敛为用户入口页？ja-JP / ko-KR / zh-TW 的现有内部文档是否标 `source-only`？
9. 方案登记在 `docs/design/governance/` 并在 `todo.md` / `backlog.md` 只留一行指针，是否符合项目规划规范？
10. 是否确认本次是 docs-only 改动，不改博客运行时、部署配置或数据库？

## 5 验收标准

### P0（必须）

- [ ] README ≤180 行；不再保留“技术栈 / 项目结构 / AI 协同开发”一级章节（标题正文匹配，允许 emoji）；快速开始与部署命令在前 80 行内。
- [ ] 文档首页 ≤80 行；有快速开始、部署、三条路径；不再出现项目规划 / 待办 / 规范 / 设计 / 治理卡片。
- [ ] quick-start ≤120 行；第一个代码块在前 25 行内；只看这一页能本地启动或部署成功。
- [ ] root locale 顶部导航 5 项 + GitHub；“翻译治理 / API 设计”不再是一级导航；其他 locale 以本次改动前的 nav / 首页为基线，不得新增内部入口。
- [ ] `pnpm docs:build` 通过。

**P0 失败判据**：README 超过 180 行（181–240 行记 warning，仍不通过）；README 仍保留“技术栈 / 项目结构 / AI 协同开发”一级章节（标题正文匹配）；首页超过 80 行（81–120 行记 warning，仍不通过）；quick-start 超过 120 行（121–160 行记 warning，仍不通过）或第一个代码块在 25 行之后；首页仍有内部卡片，或缺少快速开始 / 部署 / 三条路径；root locale 顶部导航仍有内部文档直链；`docs:build` 因本次改动变红且未修复。

### P1（建议）

- [ ] guide 侧栏拆为使用 / 开发 / 参考；翻译治理、开发、AI 协同移入开发组；`legal-templates` 归入使用或参考。
- [ ] 新增配置、从 Hexo 迁移、排障入口；排障至少覆盖部署失败、数据库、AUTH_SECRET。
- [ ] `docs/project/index.md` 就绪，内部文档从“项目”进入。
- [ ] 5 个 top task 有独立 how-to：部署、配置、写文章/发布、AI 翻译、从 Hexo 迁移。
- [ ] `pnpm docs:build` 通过。

**P1 失败判据**：用户指南仍混入 `translation-governance` / `development` / `ai-development`；内部文档仍在主导航；top task 少于 5 个；排障主题少于 3 个。

### P2（可跳过）

- [ ] `check:front-door` / `check:human-docs` 接入或作为 review 检查项；line-count 收紧。
- [ ] ADR 模板、`llms.txt`、翻译范围收敛可选完成。
- [ ] 以上各项不作为 P0 / P1 的阻塞条件。

## 6 回滚

- P0 / P1 回滚：revert 对应文档提交；恢复 `README.md`、`docs/index.md`、`docs/guide/quick-start.md`、`docs/.vitepress/config.ts` 的原内容；内部文档与治理文档不动。
- 新页面：未发布直接删除；已发布保留一个指向旧页的 stub，或从导航移除并删除；不把 `status` frontmatter 当作重定向。
- P2 门禁回滚：移除 `check:front-door` / `check:human-docs` 的脚本、测试、`package.json` 脚本与 `docs:build` 前置链 / `docs:check:*` 条目；若新增 `docs/standards/human-docs.md`，删除该文件；若在 `check-line-count` 的 `STANDARDS_TARGETS` 登记，移除该行；把 `docs:check:line-count` 的 README / 首页 / quick-start 阈值恢复到 P2 前状态；已修复的文档内容保留。
- 回滚验证：P0 / P1 的 diff 只含 docs、`docs/.vitepress/config.ts` 与根 `README.md`；P2 门禁回滚的 diff 另含 `scripts/docs/` 与根 `package.json`；不得含博客运行时 / 数据库 / 部署配置。`pnpm docs:build` 通过；README / 首页 / quick-start 行数回到原值；顶部导航无内部文档直链；链接与锚点检查通过。
- 不改博客运行时、部署配置或数据库；回滚不涉及数据迁移。

## 7 本项目不做什么

- 不重写 177 篇设计文档、67 篇规划文档、51 篇回归/审计文档。
- 不改博客运行时、部署配置、数据库或 i18n 键。
- 不引入新的文档框架；保留 VitePress。
- 不做多版本文档站；应用只维护 latest。
- 不要求全量翻译；只收敛用户入口页，内部文档 `source-only`。
- 不新增超过 2 个文档门禁。
- 不把 `design` / `standards` / `plan` / `reports` 的正文搬进用户指南。

## 8 提交前优化审查记录

- 审查日期：2026-12-13
- 作者自检：初稿完成
- 独立复核第一轮：不通过（blocker 1 / warning 7 / suggest 6）
- 第一轮修订：B1 补 `legal-templates.md` 并修正 7 用户 + 3 内部；W1 补 plan / reports / standards 行数与 guide 三篇行数命令；W2 标题匹配改为标题正文（允许 emoji）；W3 排障判据统一为“3 个主题”；W4 README 镜像暂保持 300/400；W5 明确 P0 只做 root locale；W6 回滚补 `human-docs.md` 与 `STANDARDS_TARGETS`；W7 重写审查记录；S1–S6 逐项处理
- 独立复核第二轮：通过（blocker 0 / warning 2 / suggest 3）
- 第二轮修订：W2-1 改为“4 个镜像（连同 README.md 共 5 个 target）”；W2-2 收窄门禁概括为行数 / 首个代码块 / 内部卡片 / 入口存在性 / 禁用词；S1 注明 `README_TARGETS` 需拆成逐文件阈值；S2 其他 locale 统一到 P2；S3 补“以改动前为基线”的负向条件
- 复审：第二轮通过
- 通知：2026-12-13 momei [#1178](https://github.com/CaoMeiYouRen/momei/issues/1178) 已创建；issue 正文含提案链接与 commit `a0a3ddc`
- 单一目的：通过。只解决“应用文档前门与开发者文档分层”，不混入运行时、部署或数据库改动。
- 无重复：通过。已对比 `docs/proposals/`、`capabilities/registry.json` 与 momei 现有 `docs/standards/documentation.md`；与 dependfix / caomei-ui 的文档提案共用模型但项目不同、不合并。
- 证据可复现：已修订。§2.5 补 plan / reports / standards 行数与 guide 三篇行数命令；§2.3 补 `legal-templates.md`；读数统一标 2026-12-13。
- 按项目分档：通过。仅 momei 受影响，已列 P0 / P1 / P2 与理由。
- 边界清楚：通过。§7 明确不重写内部文档、不改运行时、不引入新框架。
- 验收可判定：已修订。P0 / P1 分别给出可勾选行为与失败判据；排障统一为 3 个主题；README 标题匹配允许 emoji。
- 回滚可执行：已修订。§6 覆盖新页、门禁、`human-docs.md`、`STANDARDS_TARGETS` 与阈值恢复。
- 正文自包含：通过。issue 正文可只带 §1–§7 与提案链接；通知前在 issue 正文回填文件 URL + commit。
- 易变信息标日期：通过。体量与检查读数标 2026-12-13；阶段状态以当日 todo 为准。

<!-- proposal-status:start -->
## 项目研判结论（自动生成）

> 数据源 `docs/proposals/status.json`；由 `node scripts/check-proposals.mjs --write` 生成，请勿手工编辑。

| 项目 | 结论 | 日期 | 依据 |
| :--- | :--- | :--- | :--- |
| momei | 待研判 | — | — |
<!-- proposal-status:end -->
