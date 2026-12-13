# 提案：认证平台文档前门与任务分层（caomei-auth 试点）

> 能力：—（应用文档前门模型，试点后再评估登记 capability）
> 发起：2026-12-13 ｜ 状态：已通知（caomei-auth [#783](https://github.com/CaoMeiYouRen/caomei-auth/issues/783)；逐项目结论见文末生成块）
> 审查：2026-12-13 独立复核第二轮通过（blocker 0 / warning 7 / suggest 3；warning 理由：项目导航歧义、P1 侧栏判据、设计治理链接、P2 行数语义、P2-B 复选框、en-US 基线、复审回填）
> 通知：2026-12-13 caomei-auth [#783](https://github.com/CaoMeiYouRen/caomei-auth/issues/783)
> 影响项目：caomei-auth

## 1 变更摘要

caomei-auth 的文档分区已经比 momei 清楚：`usage` / `deployment` / `login-config` / `api` / `development` / `design` 各自独立。问题不在“没有分类”，而在**前门仍是目录，不是入口**：

- `docs/index.md` 46 行，是 6 段目录；用户手册排在第 4 段，前 3 段是项目计划、规范、架构设计；
- 顶部导航 7 项，其中“开发设计”“项目计划”“更多”是内部/混合入口；
- README 345 行，特性、技术栈、功能列表、开发命令、部署、贡献混在一起；
- 用户页偏长：getting-started 282 行、FAQ 522 行、app-integration 514 行、Docker 611 行、数据库 568 行、短信登录 836 行、API admin 995 行；
- 当前阶段 36「10 语收尾」已登记（2026-12-13，未开始），文档改动不应与 i18n 键冲突。

本提案建议：

1. 把文档分成“人类文档平面”和“Agent / 治理平面”；
2. 先修前门：README、docs/index、getting-started、顶部导航；
3. 用户区按任务组织：使用 / 部署 / 登录配置；内部文档收进“项目”；
4. 长 reference 页可以保留，但要在页首给“最短路径”，把细节下沉；
5. 只加 2 个文档门禁，不重写 154 篇设计文档。

当前阶段 36 是 i18n 收尾，P0 / P1 只做 root（简体中文）；en-US 同步放 P2，避免和阶段 36 抢翻译面。

## 2 背景与证据

### 2.1 文档体量

| 指标 | 读数（2026-12-13） |
| :--- | :--- |
| `docs` 总量 | 290 篇 42,267 行 |
| `docs/usage` | 8 篇 2,511 行 |
| `docs/deployment` | 12 篇 3,540 行 |
| `docs/login-config` | 15 篇 4,388 行 |
| `docs/api` | 6 篇 3,024 行 |
| `docs/development` | 6 篇 1,353 行 |
| `docs/design` | 154 篇 14,505 行 |
| `docs/standards` | 11 篇 1,720 行 |
| `docs/plan` | 57 篇 5,472 行 |
| `docs/archive` | 3 篇 467 行 |

本篇读数快照 `2ea151e0`（2026-12-13）。`design` + `plan` + `standards` + `archive` 合计约 22,000 行，用户手册（usage + deployment + login-config）约 10,400 行；内部文档约是用户文档的 2 倍。caomei-auth 没有 momei 那么极端，但内部文档仍占据首页前 3 段。

### 2.2 前门

- `README.md` 345 行；一级章节包括特性、在线体验、快速开始、技术栈、功能列表、为什么选择、文档、开发命令、部署、贡献、许可证、作者、支持作者、Star History、Contributors。
- `docs/index.md` 46 行，6 段目录：项目计划、项目规范、架构与设计、用户与部署手册、开发者指南、历史归档。用户手册排在第 4 段。
- 顶部导航 7 项：首页 / 部署指南 / 使用文档 / 登录配置 / 开发设计 / 项目计划 / 更多；其中“开发设计”“项目计划”“更多”是内部/混合入口。
- `docs/usage` 侧栏 8 项：使用概览、方案对比、快速开始、用户管理、应用集成、演示模式、常见问题、故障排除；这一组已经是任务型，但首页没有把它作为主入口。
- `docs/deployment` 12 篇、`docs/login-config` 15 篇，分区清楚；问题是首页没有把“部署”和“登录配置”放到第一屏。

### 2.3 用户页密度

| 页面 | 行数 | 现状 |
| :--- | :--- | :--- |
| `docs/usage/getting-started.md` | 282 | 快速开始 + 环境要求 + 安装 + 生产部署 + 多段说明 |
| `docs/usage/faq.md` | 522 | FAQ 合集 |
| `docs/usage/app-integration.md` | 514 | 应用集成总览 + 多协议细节 |
| `docs/deployment/docker.md` | 611 | Docker 部署 + 运维细节 |
| `docs/deployment/database.md` | 568 | 数据库配置 + 多数据库细节 |
| `docs/login-config/sms-login.md` | 836 | 短信登录 + 多 provider 配置 |
| `docs/api/admin.md` | 995 | 管理端 API 参考 |

长 reference 页不是原罪；问题是任务页和 reference 页没有分层。getting-started 应只保留“最短成功路径”，FAQ / integration / provider / API 细节留在 reference 或专题页。

### 2.4 当前阶段与 i18n

- `docs/plan/todo.md`：阶段 36「10 语收尾（ru-RU / pt-BR）」已登记（2026-12-13，未开始，9 小条目）。
- 文档站当前是 root（简体中文）+ en-US；`docs/i18n` 17 篇，en-US 16 篇。
- 阶段 36 会改应用 i18n 键与 locale 文件；文档 P0 / P1 只做 root，不碰 i18n 键，en-US 文档同步放 P2。
- `docs/standards/documentation.md` 41 行，只有目录、格式、维护、风格、链接/锚点约定；没有前门合同、页面类型、用户文档禁用词。

### 2.5 现有规则

- `docs:build` 已移除 `ignoreDeadLinks`，`docs:anchors` 对 `docs/`、README、AGENTS 的相对链接与站点绝对链接阻断；死链防线是完整的。
- 没有 README / 首页 / getting-started 的行数或前门结构门禁；345 行的 README 和 46 行的目录首页都不会被拦。
- `docs/standards/documentation.md` 没有“页面类型”“前门合同”“用户文档禁用词”；现有规范主要保证链接、格式和同步。
- 当前没有 `check:front-door` / `check:human-docs` 类脚本。

### 2.6 可复现检查

```bash
# 在 caomei-auth 仓库根目录执行

wc -l README.md docs/index.md docs/usage/getting-started.md docs/usage/faq.md docs/usage/app-integration.md
wc -l docs/deployment/docker.md docs/deployment/database.md docs/login-config/sms-login.md docs/api/admin.md
find docs -name '*.md' | wc -l
find docs -name '*.md' -print0 | xargs -0 cat | wc -l
for d in usage deployment login-config api development design standards plan archive; do
  echo "$d: $(find "docs/$d" -name '*.md' | wc -l) files / $(find "docs/$d" -name '*.md' -print0 | xargs -0 cat | wc -l) lines"
done
find docs/i18n -name '*.md' | wc -l
find docs/i18n/en-US -name '*.md' | wc -l

rg -n '^### ' docs/index.md
rg -n '^## ' README.md
git rev-parse --short HEAD
sed -n '67,115p' .vitepress/config.ts
sed -n '115,260p' .vitepress/config.ts
wc -l docs/standards/documentation.md
rg -n 'ignoreDeadLinks|docs:anchors|docs:build' .vitepress/config.ts package.json | head -20
sed -n '1,40p' docs/plan/todo.md
```

## 3 建议改动

### 3.1 两个平面

| 平面 | 读者 | 内容 | 入口 |
| :--- | :--- | :--- | :--- |
| 人类文档 | 管理员、自部署者、接入方、贡献者 | 快速开始、部署、登录配置、应用集成、用户管理、FAQ、排障、开发 | README + 文档站主导航 |
| Agent / 治理 | AI、维护者、审计 | 设计治理 / ADR、规划、规范、归档 | `AGENTS.md` + `项目` 入口或仓库内链 |

原则：**人类文档做减法，Agent 文档做加法；两边用链接桥接，不互相复制。**

### 3.2 前门合同

**README**

- 目标 ≤180 行。
- 结构：一句话定位 → 核心特性 → 在线体验 → 快速开始（Docker / Vercel / Node 三选一）→ 文档入口 → 贡献 / 许可。
- “技术栈 / 功能列表 / 开发命令”移到开发文档或功能页，README 只留 3 行 + 链接；检查时按标题正文匹配，允许标题带 emoji。
- “为什么选择草梅 Auth”保留 3 条核心差异，不展开整张对比表；对比表移到 `docs/usage/comparison.md`。
- Star History / Contributors 可保留，但不占前 100 行。

**文档首页**

- 目标 ≤80 行。
- 三条路径：我是管理员 / 我是接入方 / 我是贡献者。
- 第一屏放“快速开始”“部署指南”“登录配置”“应用集成”四个用户入口。
- “项目计划 / 规范 / 架构与设计 / 历史归档”不再出现在首页；收进“项目”。
- 保留“方案对比”与“FAQ”作为次级入口。

**getting-started**

- 目标 ≤200 行；第一个代码块在前 25 行内。
- 只保留：环境要求、安装、最小配置、启动、验证、下一步。
- “生产部署”“多数据库”“第三方集成”“演示模式”移到 deployment / usage 专题页。
- 每步给预期结果；失败时链到 troubleshooting。

**导航**

- 顶部 5 项 + GitHub：使用 / 部署 / 登录配置 / 开发 / 项目 / GitHub。
- 使用：快速开始 / 用户管理 / 应用集成 / 演示模式 / FAQ / 故障排除。
- 部署：部署概览 / Docker / Vercel / Node.js / 数据库 / 第三方集成。
- 登录配置：配置概览 / 邮箱 / 短信 / 匿名 / 社交登录（GitHub、Google、Microsoft、Apple 等）。
- 开发：本地开发 / 架构概览 / 数据库 / API / 设计概览。
- 项目：路线图（`/docs/plan/roadmap`）/ 规范（`/docs/standards/development`）/ 设计治理（`/docs/design/governance/`）/ 归档（`/docs/archive/completed-work`）。
- P0 只做 root（简体中文）；en-US 在 P2 同步。
- `docs/design/**` 不搬家：架构 / 数据库 / API 概览从“开发”入口进，设计治理 / ADR 从“项目”入口进；UI/UX、Demo、安全与 2FA 设计作为人类 explanation，链接到治理页但不复制正文。

### 3.3 应用文档类型

- tutorial：第一次成功（本地启动、Docker 部署）。
- how-to：配置邮箱 / 短信 / 社交登录、接入 OAuth 应用、管理用户、迁移数据库。
- reference：API、环境变量、数据库表、provider 配置。
- explanation：架构、认证流程、安全模型；设计决策用 ADR。
- troubleshooting：部署失败、数据库连接、回调地址、邮件/短信发送、OAuth 回调。

Top tasks 先覆盖 5 个：部署、登录配置、应用接入、用户管理、故障排查。

### 3.4 按项目分档

| 分档 | 内容 | 理由 |
| :--- | :--- | :--- |
| **必须（P0）** | README、docs/index、getting-started、顶部导航 | 第一眼找不到用户入口；不改内部文档 |
| **建议（P1）** | 把已存在的 `app-integration` / `troubleshooting` 提升为首页 / 使用区入口，不重复建页；不重排 deployment / login-config 现有侧栏，只补页首最短路径；内部文档收进“项目”；`docs/project/index.md` | 让管理员、接入方、贡献者各自找到入口 |
| **可跳过（P2）** | P2-A：`check:front-door` / `check:human-docs` + 行数预算；P2-B（独立候选）：ADR 模板、en-US 同步、`llms.txt` | 不阻塞 P0 / P1，等阶段 36 收口后再做；P2-B 可另立条目 |

### 3.5 文档站

- 保留 VitePress；不迁移生成器。
- 保留现有 `docs:build` / `docs:anchors` 的严格死链检查。
- 不新增多版本文档站；应用只维护 latest。
- en-US 只同步用户入口页（快速开始、部署、登录配置、应用集成）；内部文档 `source-only`。
- 首页不再展示项目计划 / 规范 / 架构设计 / 历史归档；内部入口收进“项目”。
- `llms.txt` 作为 P2 可选项。

### 3.6 门禁

现有 `docs:build` / `docs:anchors` 已覆盖死链与锚点，不再堆门禁。最多加 2 项。规则正文可放 `docs/standards/human-docs.md`（≤120 行，路径与行数为建议，项目可改），只写前门合同、页面类型、禁用词与验收；不复制 `documentation.md` 的格式条款。

**`check:front-door`**

- 范围：`README.md`、`docs/index.md`、`docs/usage/getting-started.md`。
- README ≤180 行；首页 ≤80 行；getting-started ≤200 行；第一个代码块 ≤25 行。
- 首页不出现指向 plan / standards / design / archive 的目录段或链接（含 `./plan/...` 相对链接；按解析后的链接判断，不按字符串匹配）；必须出现快速开始、部署、登录配置、应用集成入口。
- 顶部 5 项 + GitHub；“开发设计 / 项目计划”不再是一级导航。
- 门禁只查行数、首个代码块、内部目录段 / 链接、入口存在性与导航一级项；三条路径、任务覆盖等语义项由人工 review。

**`check:human-docs`**

- 范围：`docs/usage/**`、`docs/deployment/**`、`docs/login-config/**` 的用户页。
- 用户页禁止 `M\d+`、`AC\d+`、`T\d{3,}` 与“收口 / 闭环 / 门禁 / 事实源 / 原子 / 挂接 / 消费方 / 对齐 / 落地 / 验收 / 回归”。
- `docs/api/**`、`docs/development/**`、`docs/design/**` 不在用户页范围。
- 启用前先跑初始命中清单：已知 `docs/deployment/database.md:504`（“落地”）、`docs/login-config/social/twitter.md:73` / `facebook.md:57`（“阶段 28 M4”）；先清理或列入 allowlist，再接入门禁。
- 允许 allowlist，但每条写理由与移除条件。

P2-A 把 P0 硬线固化进行数脚本：README 160/180、首页 70/80、getting-started 180/200；斜线前为 warning，斜线后为 error 硬上限。不要用 240/120/260 这类更宽的 error 线，否则会比 P0 更松。若项目已有行数脚本，优先复用。

## 4 需要项目 agent 研判的问题

1. 是否接受“人类文档 / Agent 治理文档”两个平面？如果不接受，替代方案是什么？
2. 内部文档继续公开但降级到“项目”，还是移到仓库内私有目录？
3. P0 只改 README、docs/index、getting-started、顶部导航，是否足够？还是要一次拆完 usage / deployment 侧栏？
4. README ≤180 行、首页 ≤80 行、getting-started ≤200 行，是否适合 caomei-auth？如果太紧，项目希望的上限是多少？
5. 顶部导航改成“使用 / 部署 / 登录配置 / 开发 / 项目 / GitHub”，是否接受？“登录配置”是否值得一级入口？
6. 长 reference 页（FAQ 522、app-integration 514、Docker 611、database 568、sms-login 836、api/admin 995）是否只加“页首最短路径”，不强制拆分？
7. `check:front-door` / `check:human-docs` 是接入 CI / `docs:build` 前置步骤，还是先作为 review 检查项跑一个阶段？
8. 阶段 36 期间只做 root、en-US 放 P2，是否可以？阶段 36 收口后是否需要单独的翻译同步批次？
9. 方案登记在 `docs/design/governance/` 并在 `todo.md` / `backlog.md` 只留一行指针，是否符合项目规划规范？
10. 是否确认本次是 docs-only 改动，不改认证运行时、i18n 键或数据库？

## 5 验收标准

### P0（必须）

- [ ] README ≤180 行；“技术栈 / 功能列表 / 开发命令”不再是一级章节（标题正文匹配，允许 emoji）；快速开始在前 80 行内。
- [ ] 文档首页 ≤80 行；有快速开始、部署、登录配置、应用集成；不再出现指向项目计划 / 规范 / 架构设计 / 历史归档的目录段或链接（含相对链接）。
- [ ] getting-started ≤200 行；第一个代码块在前 25 行内；只看这一页能本地启动。
- [ ] root locale 顶部导航 5 项 + GitHub，其中“项目”是唯一承载内部文档的一级入口；“开发设计 / 项目计划 / 更多”不再是一级导航；en-US nav 与本次改动前一致（diff 为空）。
- [ ] `pnpm docs:build` 与 `pnpm docs:anchors` 通过。

**P0 失败判据**：README 超过 180 行（181–240 行记 warning，仍不通过）；README 仍保留“技术栈 / 功能列表 / 开发命令”一级章节（标题正文匹配，允许 emoji）；首页超过 80 行（81–120 行记 warning，仍不通过）；getting-started 超过 200 行（201–260 行记 warning，仍不通过）或第一个代码块在 25 行之后；首页仍有指向 plan / standards / design / archive 的目录段或链接，或缺少快速开始 / 部署 / 登录配置 / 应用集成；root locale 除“项目”外仍有旧一级内部入口（开发设计 / 项目计划 / 更多），或 en-US nav 与改动前有 diff；`docs:build` / `docs:anchors` 因本次改动变红且未修复。warning 仅记录，不改变 P0 不通过结论。

### P1（建议）

- [ ] usage 侧栏已任务型，保留；deployment / login-config 现有侧栏不重排；Q6 列出的长 reference 页加“最短路径”页首。
- [ ] 5 个 top task 有独立入口：部署、登录配置、应用接入、用户管理、故障排查；可复用现有 `app-integration` / `user-management` / `troubleshooting` / `deployment` / `login-config` 页，不要求新建 5 页。
- [ ] 故障排查至少覆盖部署失败、数据库连接、OAuth 回调、邮件/短信发送。
- [ ] `docs/project/index.md` 就绪，内部文档从“项目”进入。
- [ ] `pnpm docs:build` 与 `pnpm docs:anchors` 通过。

**P1 失败判据**：用户区仍把项目计划 / 规范 / 设计作为一级入口；top task 少于 5 个；故障排查主题少于 4 个；Q6 长 reference 页没有页首最短路径。

### P2（可跳过）

- [ ] P2-A（本提案目标）：`check:front-door` / `check:human-docs` 接入或作为 review 检查项；P0 硬线固化、warning 提前。
- P2-B（独立候选，不并入 P2 验收）：ADR 模板、en-US 同步、`llms.txt`；可另立条目。
- [ ] 以上各项不作为 P0 / P1 的阻塞条件。

## 6 回滚

- P0 / P1 回滚：revert 对应文档提交；恢复 `README.md`、`docs/index.md`、`docs/usage/getting-started.md`、`.vitepress/config.ts` 的原内容；内部文档与治理文档不动。
- 新页面：未发布直接删除；已发布保留一个指向旧页的 stub，或从导航移除并删除；不把 `status` frontmatter 当作重定向。
- P2 门禁回滚：移除 `check:front-door` / `check:human-docs` 的脚本、测试、`package.json` 脚本与 CI / `docs:build` 前置步骤条目；若新增 `docs/standards/human-docs.md`，删除该文件；把行数预算恢复到 P2 前状态；已修复的文档内容保留。
- 回滚验证：P0 / P1 的 diff 只含 docs、`.vitepress/config.ts` 与根 `README.md`；P2 门禁回滚的 diff 另含 `scripts/`、根 `package.json`，若接 CI 则另含 `.github/workflows/*.yml`；不得含认证运行时 / i18n 键 / 数据库。`pnpm docs:build` 与 `pnpm docs:anchors` 通过；README / 首页 / getting-started 行数回到原值；顶部导航恢复为改动前 7 项（含原“开发设计 / 项目计划 / 更多”下拉）；链接与锚点检查通过。
- 不改认证运行时、i18n 键或数据库；回滚不涉及数据迁移。

## 7 本项目不做什么

- 不重写 154 篇设计文档、57 篇规划文档、11 篇规范文档。
- 不改认证运行时、i18n 键、数据库或部署配置。
- 不引入新的文档框架；保留 VitePress。
- 不做多版本文档站；应用只维护 latest。
- 不要求全量翻译；只收敛用户入口页，内部文档 `source-only`。
- 不新增超过 2 个文档门禁。
- 不把 `design` / `standards` / `plan` / `archive` 的正文搬进用户指南。
- 不与阶段 36 的 i18n 键批次混提；文档改动单独提交。

## 8 提交前优化审查记录

- 审查日期：2026-12-13
- 作者自检：初稿完成
- 独立复核第一轮：不通过（blocker 2 / warning 8 / suggest 5）
- 第一轮修订：B1 首页改为“目录段 / 链接（含相对链接）”并让门禁按解析链接判断；B2 回滚改为恢复改动前 7 项导航；W1 把“新增入口”改为提升已有 `app-integration` / `troubleshooting`；W2 补快照 commit 与目录循环命令；W3 明确 design 的“开发概览 / 项目治理”双入口；W4 补 en-US 基线；W5 补初始 allowlist 命中；W6 P2 diff 加 `.github/workflows`；W7 重写审查记录；W8 P2 拆 A/B；S1–S5 逐项处理
- 独立复核第二轮：通过（blocker 0 / warning 7 / suggest 3）
- 第二轮修订：W1 改为“除‘项目’外不得有旧一级内部入口”；W2 删除侧栏重排要求、top task 改为复用现有页；W3 设计治理链接改为 `/docs/design/governance/`；W4 行数预算改为 160/180、70/80、180/200；W5 P2-B 改为非 checkbox；W6 en-US nav 要求 diff 为空；W7 回填本轮结论；S1–S3 逐项处理
- 复审：第二轮通过
- 通知：2026-12-13 caomei-auth [#783](https://github.com/CaoMeiYouRen/caomei-auth/issues/783) 已创建；issue 正文含提案链接与 commit `3e0ca6d`
- 单一目的：通过。只解决“认证平台文档前门与任务分层”，不混入认证运行时、i18n 键或数据库改动。
- 无重复：通过。已对比 `docs/proposals/`、`capabilities/registry.json` 与 caomei-auth 现有 `docs/standards/documentation.md`；与 [dependfix 提案](./2026-12-12-human-readable-docs.md)、[caomei-ui 提案](./2026-12-12-caomei-ui-docs-front-door.md)、[momei 提案](./2026-12-13-momei-docs-front-door.md) 共用模型但项目不同、不合并；本提案的差异是 login-config / API / deployment 与阶段 36 i18n 约束。
- 证据可复现：已修订。§2.1 标快照 `2ea151e0`；§2.6 补目录循环、README / 首页标题命令；读数统一标 2026-12-13。
- 按项目分档：通过。仅 caomei-auth 受影响，已列 P0 / P1 / P2 与理由。
- 边界清楚：通过。§7 明确不重写内部文档、不改运行时、不引入新框架、不与阶段 36 混提。
- 验收可判定：已修订。P0 / P1 分别给出可勾选行为与失败判据；首页按目录段 / 链接判定；回滚按 7 项导航判定。
- 回滚可执行：已修订。§6 覆盖新页、门禁、`human-docs.md`、行数预算、CI workflow 与导航恢复。
- 正文自包含：通过。issue 正文可只带 §1–§7 与提案链接；通知前在 issue 正文回填文件 URL + commit。
- 易变信息标日期：通过。体量与检查读数标 2026-12-13 与快照 `2ea151e0`；阶段 36 以当日 todo 为准。

<!-- proposal-status:start -->
## 项目研判结论（自动生成）

> 数据源 `docs/proposals/status.json`；由 `node scripts/check-proposals.mjs --write` 生成，请勿手工编辑。

| 项目 | 结论 | 日期 | 依据 |
| :--- | :--- | :--- | :--- |
| caomei-auth | 待研判 | — | — |
<!-- proposal-status:end -->
