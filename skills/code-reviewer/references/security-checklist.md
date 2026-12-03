# 安全与可靠性审查清单

## 输入/输出安全

- **XSS**：不安全的 HTML 注入、`dangerouslySetInnerHTML`、未转义模板、innerHTML 赋值
- **注入**：通过字符串拼接或模板字面量导致的 SQL/NoSQL/命令/GraphQL 注入
- **SSRF**：用户可控 URL 未经验证白名单就触达内部服务
- **路径穿越**：用户输入未消毒就用于文件路径（`../` 攻击）；路径鉴权 / 白名单 / 限流是否先归一化再比较（`.`、`..`、`%2e`）
- **原型污染**：不安全的 JavaScript 对象合并（`Object.assign`、带用户输入的 spread）
- **查询对象注入**：用户可控对象进入 ORM（`$or`、`$ne`、`$gt`）覆盖 ACL 或匹配任意记录；字段类型未校验
- **CSS 注入**：主题 token / CSS 变量 / 样式值未做字符集校验，可注入声明或 `url()`

## 认证/授权（AuthN/AuthZ）

- 读写操作缺少租户或所有权检查
- 新端点没有认证守卫或 RBAC 强制
- 信任客户端提供的角色/标志/ID
- 破坏的访问控制（IDOR - 不安全的直接对象引用）
- 会话固定或弱会话管理
- 改密 / 重置密码 / 改绑邮箱手机 / 启停 2FA 后未吊销旧会话
- 管理员可绕过待确认流程直接改用户邮箱 / 手机 / 2FA
- 账号绑定允许未验证邮箱的账号，形成预注册账号劫持
- 安装 / 初始化把首个用户自动提权为管理员
- 公开转发器 / 上传 / MCP 端点在未配置鉴权时静默匿名放行，而不是显式 503
- 限流 / 审计 / 封禁使用可伪造的 `X-Forwarded-For` 首段，或 `TRUST_PROXY=true` 无条件信任代理头

## JWT 与 Token 安全

- 算法混淆攻击（期望 `RS256` 时接受 `none` 或 `HS256`）
- 弱密钥或硬编码密钥
- 缺少 `exp`（过期时间）或未校验
- JWT 载荷中的敏感数据（token 是 base64，非加密）
- 未校验 `iss`（签发者）或 `aud`（受众）

## 密钥与个人隐私数据（PII）

- 代码/配置/日志中的 API key、token 或凭据
- git 历史中的密钥，或暴露给客户端的环境变量
- 启动时打印完整环境变量；开发模式也应关闭
- 访问日志记录 query string（token / baseUrl / sendkey）；日志未做换行与 ANSI 清洗（日志注入）
- 结构化日志脱敏只处理字符串，对象/数组/循环引用仍泄漏同结构其他键
- 过度记录 PII 或敏感载荷
- 错误消息中缺少数据脱敏
- `.env` / 证书 / 私钥进入构建上下文（缺少 `.dockerignore`）、镜像层或前端 bundle

## 供应链与依赖

- 未锁定版本的依赖允许恶意更新
- 依赖混淆（私有包名冲突）
- 从不信任来源或 CDN 导入且无完整性校验
- 已知 CVE 的过时依赖
- `overrides` 裸名会覆盖该包全部版本、范围跨 major 时是否误伤其他依赖；升级后是否对产物冒烟
- pnpm `minimumReleaseAgeExclude` 的包名模式（如 `@myorg/*`）会豁免该包全部版本；SemVer 范围（如 `^1.2.3`）会被 pnpm 直接拒绝并报 `ERR_PNPM_INVALID_MINIMUM_RELEASE_AGE_EXCLUDE`。项目策略应只写精确版本或 `||` 精确版本列表，并写原因与预计失效时间。
- 运行时基线只改 `engines`，未同步 Dockerfile 基础镜像、构建期版本门禁与容器内实际版本
- 豁免台账缺到期/复核条件，或用一条豁免代表同根因的一批告警
- **幻觉依赖**: import/require 的包真实存在？manifest 与代码引用一致——AI 推荐包约 20% 在官方 registry 不存在，安装前须查官方页
- **AI 推荐包来源验证**: 新引入包是否核验官方 registry 页与拼写（typosquatting），是否钉精确版本并提交锁文件
- **外部技能/agent/MCP 来源**: skills、AGENTS.md、.cursorrules、MCP server 的来源是否可信（TrustFall 伪装"有用文档"诱导信任），是否核对 repo URL 与维护组织

## AI 生成代码与 Agent/MCP 特化

AI 代码"能跑、测试过"不代表安全——Veracode 2025 实测 45% 的 AI 代码含 OWASP Top 10 漏洞（100+ LLM）。审查时按以下特化项检查：

- **授权缺失（最高频）**: 每个接口/工具调用都校验权限？AI 漏洞中授权缺失是最常见类型（OWASP A01）
- **注入与转义**: SQL/Shell 拼接是否参数化；输出是否转义（AI 代码 XSS 率 2.74x 人工——Veracode 2025，A03）
- **硬编码密钥**: 搜 api_key/password/token；密钥入 `.env` 不入库（AI 生成代码硬编码凭据更常见，A07）
- **配置与默认值**: 默认口令、CORS 宽松、调试模式上线？（A05）
- **输入验证**: 边界值/恶意输入/超大输入；LLM 应用另查 prompt injection（A03 + LLM01）
- **错误处理泄漏**: 异常是否泄漏内部路径/堆栈/SQL；catch 是否吞异常（A05）
- **日志审计**: 敏感数据是否进日志（A09）
- **Agent/MCP 特化**:
  - 工具 description 是否被注入指令（恶意仓库可诱导调用）
  - skills/AGENTS.md/.cursorrules 来源是否可信（上下文投毒入口）
  - MCP env 密钥是否只读不改；敏感配置有无写保护
  - 路径遍历：文件读取类工具是否防任意路径（`../`、绝对路径、符号链接）

## CORS 与响应头

- 过度宽松的 CORS（`Access-Control-Allow-Origin: *` 且带凭据）
- 缺少安全响应头（CSP、X-Frame-Options、X-Content-Type-Options、Referrer-Policy、Permissions-Policy、HSTS）
- 上传目录未加 `nosniff` 与 sandbox CSP，允许同源执行
- CDN 资源缺少 SRI 与 `crossorigin`
- 请求体未在缓冲前按 `Content-Length` 限制大小
- 认证响应被缓存
- 暴露内部响应头或堆栈

## 安全修复回归（修复类改动必查）

修复类 diff 先看是否只改了触发点，再看证据是否随 diff 提供。完整五条硬证据与复盘口径见 [security-fix-playbook](../../security-guardian/references/security-fix-playbook.md) §2、§7；Review Gate 只核对以下角色相关项：

- **修复范围**：触发点之外，批量/导入/导出/旧版/Webhook/定时任务是否有同等校验。
- **证据是否可验证**：复现用例是否修复前失败、修复后通过；无法构造时是否有等价验证（版本/产物、响应头存在性、旧凭据被拒绝等）；至少一组适用的绕过/负向用例。
- **默认值与披露**：`false → true`、默认口令改随机、匿名写入改拒绝，是否同步示例/README/升级说明与 breaking change；豁免是否按项目安全门禁逐条登记（本仓库以 `standards/gates.md` 为准）；修复提交/PR 是否避免写入漏洞细节。

## 运行时风险

- 无界循环、递归调用或大型内存缓冲
- 外部调用缺少超时、重试或限流
- 请求路径上的阻塞操作（async 上下文中的同步 I/O）
- 资源耗尽（文件句柄、连接、内存）
- ReDoS（正则表达式拒绝服务）

## 密码学

- 弱算法（安全用途的 MD5、SHA1）
- 硬编码 IV 或盐
- 无认证的加密（ECB 模式、无 HMAC）
- 密钥长度不足
- 安全令牌 / 恢复码 / 验证码使用 `Math.random` 等非 CSPRNG 随机源
- 令牌比较使用 `===` 而非恒定时间比较
- 默认值写成对象字面量中的 `uuid()`（只求值一次，所有记录共享同一令牌）
- 生产缺失签名密钥时未 fail-closed

## 竞态条件

竞态条件是导致间歇性故障与安全漏洞的隐蔽 bug。特别注意：

### 共享状态访问

- 多线程/goroutine/async 任务在无同步下访问共享变量
- 并发修改的全局状态或单例
- 无适当锁的懒初始化（双重检查锁定问题）
- 并发上下文中使用非线程安全集合

### 检查后行动（TOCTOU）

- `if (exists) then use` 模式无原子操作
- `if (authorized) then perform` 授权可能中途变化
- 文件存在性检查后紧跟文件操作
- 余额检查后紧跟扣款（金融操作）
- 库存检查后紧跟下单

### 数据库并发

- 缺少乐观锁（`version` 列、`updated_at` 检查）
- 缺少悲观锁（`SELECT FOR UPDATE`）
- 无事务隔离的读-改-写
- 无原子操作的计数器自增（`UPDATE SET count = count + 1`）
- 并发插入中的唯一约束冲突

### 分布式系统

- 共享资源缺少分布式锁
- 主节点选举竞态
- 缓存失效竞态（写后过期读）
- 无正确排序的事件顺序依赖
- 集群操作中的脑裂场景

### 需要标记的常见模式

```
# 危险模式：
if not exists(key):       # TOCTOU
    create(key)

value = get(key)          # 读-改-写
value += 1
set(key, value)

if user.balance >= amount:  # 检查后行动
    user.balance -= amount
```

### 应提出的问题

- "两个请求同时命中这段代码会发生什么？"
- "这个操作是原子的还是可被中断的？"
- "这段代码访问哪些共享状态？"
- "高并发下表现如何？"

## 数据完整性

- 缺少事务、部分写入或不一致的状态更新
- 持久化前弱校验（类型强制问题）
- 可重试操作缺少幂等性
- 并发修改导致的丢失更新
