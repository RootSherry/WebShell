## ADDED Requirements（新增需求）

### Requirement: 基于 WebSocket 的交互式 PTY
系统应当通过 WebSocket 消息将浏览器与操作系统 PTY 桥接，提供双向、低延迟的交互式终端。

#### Scenario: 交互运行 vim
- **WHEN** 用户在终端输入 `vim test.txt`
- **THEN** 终端可接受按键（插入、保存、退出）
- **AND** 界面更新无乱码

#### Scenario: 运行 top 并持续刷新
- **WHEN** 用户运行 `top`
- **THEN** 终端呈现连续刷新
- **AND** 直到用户退出，键盘导航均可用

### Requirement: 消息协议与大小限制
系统应当支持 `stdin`、`stdout`、`resize`、`exit` 类型的 JSON 消息，并实施合理的大小限制以防滥用。

#### Scenario: 执行最大负载与 stdin 保护
- **WHEN** 客户端发送的消息超过服务端限制
- **THEN** 服务端不会写入 PTY，并记录保护事件

### Requirement: 支持 Resize
系统应当及时将客户端的终端尺寸变更应用到 PTY。

#### Scenario: Resize 反映到 Shell
- **WHEN** 浏览器调整到指定列数与行数
- **THEN** `echo $COLUMNSx$LINES` 显示更新后的尺寸

### Requirement: 会话隔离
系统应当按 WebSocket 连接隔离会话，确保输入/输出不会在标签页或用户之间交叉。

#### Scenario: 双标签不串流
- **WHEN** 两个浏览器标签分别连接并运行不同命令
- **THEN** 输出保持隔离在各自标签页

### Requirement: 握手阶段 JWT 认证
系统应当在 WebSocket 握手期间验证短期 JWT（RS256），可通过子协议 `jwt.<token>` 或查询参数 `?token=` 传递。无有效 token 的连接必须被拒绝。

#### Scenario: 缺失或无效 token 被拒绝
- **WHEN** 客户端无 token 或 token 无效
- **THEN** 服务端在启动 PTY 前关闭连接

### Requirement: 保活与清理
系统应当通过 ping/pong 保持连接健康，并终止陈旧或关闭的连接，清理 PTY 进程。

#### Scenario: 断开时清理 PTY
- **WHEN** WebSocket 关闭
- **THEN** 服务器终止对应 PTY 并释放资源
