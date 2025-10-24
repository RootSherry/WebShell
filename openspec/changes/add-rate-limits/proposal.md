---
id: "add-rate-limits"
title: "增加 stdin 限流与 stdout 背压"
status: completed
owner: root1
created: 2025-10-24
updated: 2025-10-24
specs: [webshell]
---

## Why（为什么）
通过限制上行 stdin 带宽并对 stdout 采用窗口化背压，防止资源滥用并在突发 IO 下稳定交互体验。

## What Changes（变更内容）
- 对每条连接实施 stdin 吞吐上限（如 256 KiB/s），采用令牌桶节流
- 为 stdout 增加窗口化/背压，避免无界缓冲
- 暴露基础指标：活动会话数、stdin 节流次数、stdout 丢弃/延迟次数
- 通过环境变量配置：WS_STDIN_BPS、WS_STDOUT_WINDOW、WS_MAX_SESSIONS

## Impact（影响范围）
- 影响的规格：`specs/webshell/spec.md`
- 影响的代码：`backend/server.js`（WS 处理），可选指标挂钩
- 非破坏性：协议不变；仅在负载下约束行为
