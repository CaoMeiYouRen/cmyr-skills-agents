# Review Gate 证据模板

默认将临时审查记录写入 `artifacts/review-gate/`（已被 git ignore），用于多轮 review 对账与续查。

推荐文件名：`artifacts/review-gate/YYYY-MM-DD-<scope>.md`

## 使用方式

1. 首轮 review 创建一份记录（字段按下方模板预填）。
2. 每轮复查在同一文件追加一个新的 `Round N` 章节。
3. 问题编号保持稳定（`RG-B01`、`RG-W01`、`RG-S01`……），避免上一轮 blocker 在下一轮失联。

## 模板

```md
# Review Gate Record

- 范围:
- 关联 Todo:
- 改动类型:
- 风险等级:（低 / 中 / 高）
- audit-depth:（quick / standard / deep，调用方声明）
- 时间盒:（调用方按 audit-depth 声明）
- 记录路径:

## Round 1（第 1 轮）

### 变更范围
- 文件清单:
- 关键入口:
- 破坏性提交扫描:（提交范围 / `!`、`BREAKING CHANGE:`、`BREAKING-CHANGE:` 命中项 / `Breaking-Review:` 是否由用户本人确认并提供、格式与位置核对结论）
- 发布与推送审计:（是否涉及 push / release / 发布路由；git log 审计摘要；用户确认状态：尚未触发 release，需用户确认 / 不涉及）

### 最低验证要求
- 目标层级:（对照 code-reviewer SKILL.md 验证分级矩阵）
- 需要的命令:

### 已执行验证
- 命令:
- 结果:

### Findings
#### blocker
1. RG-B01 标题
   - 复发属性: 首次 | 复发（上轮编号）
   - 位置:
   - 风险:
   - 修复方向（复发类须含约束载体：治理脚本 / 测试 / 规范必查项）:

#### warning

#### suggest

### Review Gate
- 结论: Pass | Reject
- 失败原因或通过条件:
- 实际用时 / 是否超时间盒:（调用方宿主时钟事后实测回填，agent 自报用时为估算值不作数）
- 本轮新增问题:
- 本轮已关闭问题:
- 待复查问题:

### 未覆盖边界

### 后续补跑计划

## Round 2（第 2 轮）

### 复查说明
- 本轮变更:（只审上轮问题编号对应的修复点 diff）
- 复查结论:
```

## 最低要求

- 必须写明已执行验证与未执行原因。
- 必须区分 `Pass` / `Reject`（Gate 结论）与 `blocker` / `warning` / `suggest`（问题分级）。
- 必须保留未覆盖边界和补跑计划。
- 多轮 review 必须显式记录已关闭和待复查问题。
- 破坏性提交命中时必须记录 `Breaking-Review:` 是否由用户本人确认并提供、来源核对结果、迁移说明与机检结果；未命中也要写明扫描范围与结论。
- Review 记录与 findings 不得要求、指示或建议 AI 自行填写 / 补写 `Breaking-Review:`；命中而缺用户确认时，只能要求改为非破坏性实现 / 提交，或停止并请用户本人确认；AI 自填、来源不明或无法对应最终树 / 消息的记录记为 blocker 并 `Reject`。
- 涉及推送 / 发布时，记录必须包含 git log 审计摘要（提交范围、type/breaking、预期版本、Breaking-Review 来源、迁移 / 风险、目标分支 / 远端状态）、用户明确确认证据与「尚未触发 release，需用户确认」状态；概括授权、未审计、绕门禁或在确认前触发 release 记为 blocker。

## 多轮延续规则

- Round 2+ 只复查上轮未关闭问题编号对应的修复点 diff，不重读全量 diff（复审范围冻结）。
- 第 2 轮仍 Reject 时只输出 blocker 清单，warning / suggest 转 follow-up。
- 第 3 轮仍未 Pass 时，先执行 `SKILL.md` 的"3 轮未过的改进协议"，不得原样续审；第 4 轮起须调用方声明新增预算。
- 已关闭问题在对应编号旁标注关闭轮次；未关闭问题保持编号不变。
- 最终交付时，`Review Gate` 结论与复查基线必须与证据记录一致。
