---
id: "0001"
title: "MVP：浏览器 ↔ WS/WSS ↔ node-pty（含 JWT）"
status: completed
owner: root1
created: 2025-10-24
updated: 2025-10-24
specs: [webshell]
---

## Why（为什么）
通过将 WebSocket 流量桥接到操作系统 PTY，在浏览器中提供真实、低延迟的交互式终端，并加入认证与基础安全限制。

## What Changes（变更内容）
- 新增 WebSocket 服务端，为每条连接创建一个 PTY
- 定义 JSON 消息协议：stdin/stdout/resize/exit
- 在 WS 握手阶段实现 JWT（RS256）校验
- 增加 ping/pong 保活与资源清理
- 实施消息大小保护，降低滥用风险

## Impact（影响范围）
- 影响的规格：`specs/webshell/spec.md`
- 影响的代码：`backend/server.js`、`frontend/index.html`、`package.json`、`Dockerfile`
