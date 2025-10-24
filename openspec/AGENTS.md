# OpenSpec 使用说明

面向基于 OpenSpec 进行规范驱动开发的 AI 编码助手。

## TL;DR 快速清单

- 查找现有工作：`openspec spec list --long`、`openspec list`（全文搜索仅用 `rg`）
- 确定范围：新增能力 vs 修改现有能力
- 选择唯一的 `change-id`：kebab-case，动词开头（`add-`、`update-`、`remove-`、`refactor-`）
- 脚手架：`proposal.md`、`tasks.md`、`design.md`（按需），以及受影响能力的差异规格
- 编写差异：使用 `## ADDED|MODIFIED|REMOVED|RENAMED Requirements`；每条至少包含一个 `#### Scenario:`
- 校验：`openspec validate [change-id] --strict` 并修复问题
- 审批：在提案获批前不要开始实现

## 三阶段工作流

### 阶段 1：创建变更
需要创建提案的场景：
- 新增功能或能力
- 破坏性变更（API、Schema）
- 架构或模式变更
- 性能优化（改变行为）
- 安全模式更新

触发示例：
- “帮我创建一个变更提案”
- “帮我做个计划”
- “帮我写个 proposal”
- “我想创建一个规范提案/规范”

宽松匹配指引：
- 包含：`proposal`、`change`、`spec` 之一
- 同时包含：`create`、`plan`、`make`、`start`、`help` 之一

不需要提案的情况：
- Bug 修复（恢复预期行为）
- 拼写、格式、注释
- 依赖更新（非破坏性）
- 配置变更
- 针对既有行为的测试

**流程**
1. 阅读 `openspec/project.md`、执行 `openspec list` 与 `openspec list --specs` 获取上下文。
2. 选择唯一动词前缀的 `change-id`，在 `openspec/changes/<id>/` 下创建 `proposal.md`、`tasks.md`、可选 `design.md`，以及各能力的规格差异文件。
3. 使用 `## ADDED|MODIFIED|REMOVED Requirements` 语法编写差异，每条至少一个 `#### Scenario:`。
4. 运行 `openspec validate <id> --strict` 修复问题后再分享提案。

### 阶段 2：实现变更
将以下步骤作为 TODO 逐一完成：
1. 阅读 `proposal.md` —— 明确要构建的内容
2. 阅读 `design.md`（如有）—— 复核技术决策
3. 阅读 `tasks.md` —— 获取实现清单
4. 顺序实现清单项 —— 逐项完成
5. 完成确认 —— 确保 `tasks.md` 中每项均已完成
6. 更新清单 —— 所有工作完成后将每项标记为 `- [x]`
7. 审批闸门 —— 未获批不要开始实现

### 阶段 3：归档变更
部署完成后，单独提交 PR：
- 将 `changes/[name]/` → `changes/archive/YYYY-MM-DD-[name]/`
- 若能力发生变化，更新 `specs/`
- 对仅工具类变更使用 `openspec archive <change-id> --skip-specs --yes`（始终显式传入 change-id）
- 运行 `openspec validate --strict` 确认归档变更通过校验

## 开始任何任务之前

**上下文检查清单：**
- [ ] 阅读相关规格：`specs/[capability]/spec.md`
- [ ] 检查 `changes/` 中的待处理变更是否冲突
- [ ] 阅读 `openspec/project.md` 了解约定
- [ ] 执行 `openspec list` 查看活跃变更
- [ ] 执行 `openspec list --specs` 查看现有能力

**在创建规格前：**
- 总是先检查能力是否已存在
- 优先修改现有规格而不是新建重复项
- 使用 `openspec show [spec]` 查看当前状态
- 若请求有歧义，先问 1–2 个澄清问题再脚手架

### 搜索指引
- 枚举规格：`openspec spec list --long`（脚本可加 `--json`）
- 枚举变更：`openspec list`（或 `openspec change list --json`，已废弃但可用）
- 查看详情：
  - 规格：`openspec show <spec-id> --type spec`（可加 `--json` 过滤）
  - 变更：`openspec show <change-id> --json --deltas-only`
- 全文搜索（ripgrep）：`rg -n "Requirement:|Scenario:" openspec/specs`

## 快速开始

### CLI 命令

```bash
# 基本命令
openspec list                  # 列出活跃变更
openspec list --specs          # 列出规格
openspec show [item]           # 显示变更或规格
openspec validate [item]       # 校验变更或规格
openspec archive <change-id> [--yes|-y]   # 部署后归档（非交互模式加 --yes）

# 项目管理
openspec init [path]           # 初始化 OpenSpec
openspec update [path]         # 更新指引文件

# 交互模式
openspec show                  # 交互选择查看
openspec validate              # 批量校验

# 调试
openspec show [change] --json --deltas-only
openspec validate [change] --strict
```

### 命令参数

- `--json` —— 机器可读输出
- `--type change|spec` —— 指定类型
- `--strict` —— 严格校验
- `--no-interactive` —— 关闭交互
- `--skip-specs` —— 归档时不更新规格
- `--yes`/`-y` —— 跳过确认提示（非交互归档）

## 目录结构

```
openspec/
├── project.md              # 项目约定
├── specs/                  # 已实现真相（当前状态）
│   └── [capability]/       # 单一能力
│       ├── spec.md         # 需求与场景
│       └── design.md       # 技术模式
├── changes/                # 提案（期望变更）
│   ├── [change-name]/
│   │   ├── proposal.md     # Why/What/Impact
│   │   ├── tasks.md        # 实现清单
│   │   ├── design.md       # 技术决策（可选）
│   │   └── specs/          # 规格差异
│   │       └── [capability]/
│   │           └── spec.md # ADDED/MODIFIED/REMOVED
│   └── archive/            # 已完成的变更
```

## 创建变更提案

### 决策树

```
新的请求？
├─ 修复 Bug（恢复规范行为） → 直接修复
├─ 拼写/格式/注释 → 直接修复
├─ 新功能/新能力 → 创建提案
├─ 破坏性变更 → 创建提案
├─ 架构变更 → 创建提案
└─ 不清楚 → 创建提案（更安全）
```

### 提案结构

1. **创建目录：** `changes/[change-id]/`（kebab-case、动词前缀、唯一）

2. **撰写 proposal.md：**
```markdown
## Why
[1–2 句描述问题/机会]

## What Changes
- [变更清单]
- [用 **BREAKING** 标注破坏性变更]

## Impact
- 影响的规格： [列出能力]
- 影响的代码： [关键文件/系统]
```

3. **创建规格差异：** `specs/[capability]/spec.md`
```markdown
## ADDED Requirements
### Requirement: 新增功能
系统应当提供……

#### Scenario: 成功场景
- **WHEN** 用户执行操作
- **THEN** 期望结果

## MODIFIED Requirements
### Requirement: 既有功能
[完整描述修改后的需求]

## REMOVED Requirements
### Requirement: 旧功能
**Reason**: [移除原因]
**Migration**: [迁移方式]
```
如果涉及多个能力，请在 `changes/[change-id]/specs/<capability>/spec.md` 下为每个能力分别创建差异文件。

4. **创建 tasks.md：**
```markdown
## 1. Implementation
- [ ] 1.1 创建数据库结构
- [ ] 1.2 实现 API 接口
- [ ] 1.3 Add frontend component
- [ ] 1.4 Write tests
```

5. **Create design.md when needed:**
Create `design.md` if any of the following apply; otherwise omit it:
- Cross-cutting change (multiple services/modules) or a new architectural pattern
- New external dependency or significant data model changes
- Security, performance, or migration complexity
- Ambiguity that benefits from technical decisions before coding

Minimal `design.md` skeleton:
```markdown
## Context
[Background, constraints, stakeholders]

## Goals / Non-Goals
- Goals: [...]
- Non-Goals: [...]

## Decisions
- Decision: [What and why]
- Alternatives considered: [Options + rationale]

## Risks / Trade-offs
- [Risk] → Mitigation

## Migration Plan
[Steps, rollback]

## Open Questions
- [...]
```

## Spec File Format

### Critical: Scenario Formatting

**CORRECT** (use #### headers):
```markdown
#### Scenario: User login success
- **WHEN** valid credentials provided
- **THEN** return JWT token
```

**WRONG** (don't use bullets or bold):
```markdown
- **Scenario: User login**  ❌
**Scenario**: User login     ❌
### Scenario: User login      ❌
```

Every requirement MUST have at least one scenario.

### Requirement Wording
- Use SHALL/MUST for normative requirements (avoid should/may unless intentionally non-normative)

### Delta Operations

- `## ADDED Requirements` - New capabilities
- `## MODIFIED Requirements` - Changed behavior
- `## REMOVED Requirements` - Deprecated features
- `## RENAMED Requirements` - Name changes

Headers matched with `trim(header)` - whitespace ignored.

#### When to use ADDED vs MODIFIED
- ADDED: Introduces a new capability or sub-capability that can stand alone as a requirement. Prefer ADDED when the change is orthogonal (e.g., adding "Slash Command Configuration") rather than altering the semantics of an existing requirement.
- MODIFIED: Changes the behavior, scope, or acceptance criteria of an existing requirement. Always paste the full, updated requirement content (header + all scenarios). The archiver will replace the entire requirement with what you provide here; partial deltas will drop previous details.
- RENAMED: Use when only the name changes. If you also change behavior, use RENAMED (name) plus MODIFIED (content) referencing the new name.

Common pitfall: Using MODIFIED to add a new concern without including the previous text. This causes loss of detail at archive time. If you aren’t explicitly changing the existing requirement, add a new requirement under ADDED instead.

Authoring a MODIFIED requirement correctly:
1) Locate the existing requirement in `openspec/specs/<capability>/spec.md`.
2) Copy the entire requirement block (from `### Requirement: ...` through its scenarios).
3) Paste it under `## MODIFIED Requirements` and edit to reflect the new behavior.
4) Ensure the header text matches exactly (whitespace-insensitive) and keep at least one `#### Scenario:`.

Example for RENAMED:
```markdown
## RENAMED Requirements
- FROM: `### Requirement: Login`
- TO: `### Requirement: User Authentication`
```

## Troubleshooting

### Common Errors

**"Change must have at least one delta"**
- Check `changes/[name]/specs/` exists with .md files
- Verify files have operation prefixes (## ADDED Requirements)

**"Requirement must have at least one scenario"**
- Check scenarios use `#### Scenario:` format (4 hashtags)
- Don't use bullet points or bold for scenario headers

**Silent scenario parsing failures**
- Exact format required: `#### Scenario: Name`
- Debug with: `openspec show [change] --json --deltas-only`

### Validation Tips

```bash
# Always use strict mode for comprehensive checks
openspec validate [change] --strict

# Debug delta parsing
openspec show [change] --json | jq '.deltas'

# Check specific requirement
openspec show [spec] --json -r 1
```

## Happy Path Script

```bash
# 1) Explore current state
openspec spec list --long
openspec list
# Optional full-text search:
# rg -n "Requirement:|Scenario:" openspec/specs
# rg -n "^#|Requirement:" openspec/changes

# 2) Choose change id and scaffold
CHANGE=add-two-factor-auth
mkdir -p openspec/changes/$CHANGE/{specs/auth}
printf "## Why\n...\n\n## What Changes\n- ...\n\n## Impact\n- ...\n" > openspec/changes/$CHANGE/proposal.md
printf "## 1. Implementation\n- [ ] 1.1 ...\n" > openspec/changes/$CHANGE/tasks.md

# 3) Add deltas (example)
cat > openspec/changes/$CHANGE/specs/auth/spec.md << 'EOF'
## ADDED Requirements（新增需求）
### Requirement: 双因素认证
用户在登录时必须提供第二重验证要素。

#### Scenario: 需要 OTP
- **WHEN** 用户提供有效凭据
- **THEN** 需要进行一次性验证码（OTP）校验
EOF

# 4) Validate
openspec validate $CHANGE --strict
```

## 多能力示例（Multi-Capability Example）

```
openspec/changes/add-2fa-notify/
├── proposal.md
├── tasks.md
└── specs/
    ├── auth/
    │   └── spec.md   # ADDED：双因素认证
    └── notifications/
        └── spec.md   # ADDED：OTP 邮件通知
```

auth/spec.md
```markdown
## ADDED Requirements（新增需求）
### Requirement: 双因素认证
...
```

notifications/spec.md
```markdown
## ADDED Requirements（新增需求）
### Requirement: OTP 邮件通知
...
```

## 最佳实践（Best Practices）

### 简单优先
- 优先将新增代码控制在 100 行以内
- 在需求不足以证明前，尽量保持单文件实现
- 无充分理由时避免引入框架
- 选择成熟、可验证的模式

### 触发复杂度的条件
仅在以下情况下增加复杂度：
- 性能数据表明现方案过慢
- 明确的规模需求（>1000 用户、>100MB 数据）
- 多个已验证用例需要抽象

### 清晰引用
- 代码位置使用 `file.ts:42` 格式
- 规格引用使用 `specs/auth/spec.md`
- 关联变更与 PR 做交叉链接

### 能力命名
- 使用动词-名词：`user-auth`、`payment-capture`
- 每个能力仅一个目的
- 遵循 10 分钟可理解规则
- 若描述需要使用 “AND”，则考虑拆分

### 变更 ID 命名
- 使用 kebab-case，简短且具描述性：`add-two-factor-auth`
- 优先使用动词前缀：`add-`、`update-`、`remove-`、`refactor-`
- 保证唯一性；冲突时可追加 `-2`、`-3` 等

## 工具选择指南（Tool Selection Guide）

| 任务 | 工具 | 原因 |
|------|------|-----|
| 按模式查找文件 | Glob | 快速模式匹配 |
| 搜索代码内容 | Grep | 高效正则搜索 |
| 读取特定文件 | Read | 直接文件访问 |
| 探索未知范围 | Task | 多步骤调查 |

## 错误恢复（Error Recovery）

### 变更冲突
1. 运行 `openspec list` 查看活跃变更
2. 检查规格是否重叠
3. 与变更所有者协调
4. 视情况合并提案

### 校验失败
1. 使用 `--strict` 运行
2. 检查 JSON 输出细节
3. 确认规格文件格式规范
4. 确保场景格式正确

### 上下文缺失
1. 先阅读 project.md
2. 检查相关规格
3. 查看最近归档
4. 提出澄清问题

## 速查表（Quick Reference）

### Stage Indicators
- `changes/` —— 提案，尚未实现
- `specs/` —— 已实现并上线
- `archive/` —— 已完成的变更

### File Purposes
- `proposal.md` —— Why 与 What
- `tasks.md` —— 实施步骤
- `design.md` —— 技术决策
- `spec.md` —— 需求与行为

### CLI 基本用法
```bash
openspec list              # 进行中的内容？
openspec show [item]       # 查看详情
openspec validate --strict # 是否正确？
openspec archive <change-id> [--yes|-y]  # 标记完成（自动化加 --yes）
```

请牢记：规格是真相，变更是提案。保持二者同步。
