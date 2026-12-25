# 项目审计策略模板

> 用途：复制到项目 `AGENTS.md` 的「审计策略」小节；细节多时由 `AGENTS.md` 一行链接到 `docs/standards/audit.md`。
> 政策源：[audit-cadence](../audit-cadence.md)。本模板只给项目参数，不重述政策正文。

## 1. 基本信息

| 项 | 值 |
| :--- | :--- |
| tier | `important` / `normal` |
| externalExposure | `none` / `internal` / `public-web` / `public-api` / `other` |
| securityCadence | `weekly` / `monthly` |
| uiCadence | `weekly` / `monthly` / `weekly + release` / `monthly + release` |
| lastAudit | `YYYY-MM-DD` |
| nextAudit | `YYYY-MM-DD` |
| confirmedBy | `<owner>` |
| confirmedAt | `YYYY-MM-DD` |
| evidencePath | `docs/reports/audit/` |

## 2. 重要项目判定

- [ ] 提供公网 Web / API / 其他外部访问。
- [ ] 涉及登录、会话、权限、身份、租户边界或敏感数据。
- [ ] 是其他项目的关键依赖。
- [ ] 近期有安全告警、安全修复或高频发版。
- [ ] 用户明确指定。

> 命中任一条默认 `important`；外部暴露项目降为 `normal` 必须填写 §5 降级记录。

## 3. 触发条件

### 3.1 安全

- [ ] 登录 / 会话 / 权限 / 输入校验 / 数据写入 / 文件访问 / 外部请求 / 密钥 / 安全配置改动。
- [ ] Dependabot / Code Scanning / 安全公告。
- [ ] 外部访问面变化。
- [ ] 安全修复落地。

### 3.2 UI

- [ ] 页面 / 组件 / 布局 / 表单 / 弹窗 / 表格 / 导航新建或修改。
- [ ] 排版 / 间距 / 对齐 / 截断 / 响应式 / 暗色 / i18n / 动效 / 组件语义改动。
- [ ] 设计 token / 组件库 / 主题 / 字体 / 图标体系改动。
- [ ] 发版前。

## 4. 执行入口

| 项 | 值 |
| :--- | :--- |
| 安全技能 | 全局 `security-guardian` |
| UI 技能 | 全局 `ui-validator` |
| 全局检查 | `node scripts/check-global-skills.mjs --skill security-guardian,ui-validator` |
| 安全命令 / 脚本 | `<project command>` |
| UI 命令 / 脚本 | `<project command>` |
| 发版门禁 | `<workflow / check name>` |
| 告警源 | `<Dependabot / Code Scanning / advisory>` |

> 审计证据 / 发版门禁通过不等于 release 授权；发布前须按上游 `standards/gates.md` §5 完成 git log 审计并取得用户明确人工确认（概括性授权不替代）。

## 5. 降级记录（仅 `normal` + 外部暴露时需要）

| 项 | 值 |
| :--- | :--- |
| downgradeApprovedBy | `<owner>` |
| downgradeReason | `<为什么可以降为 normal>` |
| downgradeExpiresAt | `YYYY-MM-DD` |

## 6. 复查

- [ ] 外部暴露 / 认证方式 / 数据范围 / 发布节奏变化时已重评。
- [ ] 至少每年复查一次。
- [ ] `lastAudit` / `nextAudit` 已更新。
- [ ] 审计摘要与项目计划 / todo 已同步。
