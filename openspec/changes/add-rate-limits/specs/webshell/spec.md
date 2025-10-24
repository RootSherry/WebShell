## ADDED Requirements（新增需求）

### Requirement: 每连接 stdin 限流
系统应当对每个 WebSocket 连接的 stdin 吞吐进行可配置上限限制，以防资源滥用。

#### Scenario: 超出上限的突发被节流
- **WHEN** 客户端发送 stdin 的速率超过配置上限
- **THEN** 服务器对写入进行节流，使有效速率不超过上限

### Requirement: stdout 窗口化背压
系统应当对 stdout 应用窗口化的背压，防止无界缓冲与内存增长。

#### Scenario: 大量 stdout 被窗口化
- **WHEN** PTY 产生大量输出
- **THEN** 服务器以有界窗口进行排队与流式发送，避免 OOM
