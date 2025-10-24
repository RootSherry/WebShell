## 1. 实施
- [x] WebSocket 服务端，按连接创建 PTY
- [x] 消息协议（stdin/stdout/resize/exit）
- [x] 握手阶段 JWT 校验（RS256）
- [x] 保活（ping/pong）与断连清理
- [x] 输入负载大小限制与防护

## 2. 验证
- [x] 交互运行 vim/top
- [x] 验证 resize 反映到 `$COLUMNSx$LINES`
- [x] 验证双标签不串流
- [x] 验证缺失/无效 token 被拒绝
