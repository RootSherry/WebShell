# WebShell — Project OpenSpec

## Vision & Scope
- Vision: 在浏览器中提供真实、低延迟、可交互的终端体验，用于远程开发、演示和维护。
- In Scope (MVP):
  - 通过 WebSocket 与后端 PTY 进程交互（本机或容器内 shell）
  - 基于 xterm.js 的终端渲染（支持 UTF-8、ANSI、鼠标/键盘交互）
  - 多会话/多标签隔离
  - 终端 resize 同步与重绘
  - 基于 JWT 的鉴权，WSS 全链路加密
- Out of Scope (MVP):
  - 文件上传/下载、端口转发、SSH 代理
  - 长期会话持久化/回放
  - 细粒度 RBAC/审计留痕与命令录制
  - 多云/多地域路由与多租户资源隔离

## Tech Stack
- Runtime
  - Node.js LTS: 推荐 22.x LTS（可选 20.x LTS）；engines: ">=20 <23"
  - OS 目标环境：Linux x86_64（优先）；macOS 仅用于本地开发
- Core Dependencies（最小集）
  - ws: ^8.17.0（轻量 WebSocket 服务器）
  - node-pty: ^1.0.0（PTY 进程驱动）
  - xterm.js: ^5.3.0（前端终端渲染）
  - xterm-addon-fit: ^0.8.0（前端自适应尺寸，支持 resize）
- Auth Library（二选一，按团队偏好）
  - jsonwebtoken: ^9.0.0 或 jose: ^5.0.0
- Dev（可选）
  - TypeScript ^5.4.x，ESM 模块；ESLint/Prettier（可选）

## Architecture Baseline
- Frontend
  - xterm.js 渲染与输入采集；使用 fit 插件动态匹配容器大小
  - WebSocket 客户端仅通过 WSS 连接：`wss://<host>/ws/pty?sid=<id>&token=<jwt>`
  - 消息协议（客户端→服务端）
    - type: "stdin", data: string（原样字符流）
    - type: "resize", cols: number, rows: number
  - 消息协议（服务端→客户端）
    - type: "stdout", data: string
    - type: "exit", code?: number, signal?: string
- Backend
  - HTTP(S) + ws 升级；每条 WS 连接对应一个 node-pty 会话
  - 连接建立时验证 JWT（详见 Security & Compliance）
  - PTY 启动：受限环境变量/env 白名单、工作目录 whitelist、非 root 用户、交互式 shell（如 /bin/bash -l）
  - 会话管理：sid→{ ws, pty, userId, createdAt, cols, rows }
  - 保活：WS ping/pong；断连/闲置自动回收 PTY
- Isolation
  - 多标签/多会话：每个标签一个独立 sid 与 PTY 映射，禁止跨会话广播
  - 资源上限：每用户/每 IP 并发 PTY 上限；会话超时

## Security & Compliance
- TLS
  - 仅允许 WSS（TLS1.2+）；强制 HSTS；生产使用受信 CA 证书（Nginx/Caddy/Cloud LB 终止 TLS）
- JWT 鉴权（最小可行流程）
  - 签名算法：RS256 或 EdDSA（服务端持私钥验证）
  - Claims 必须项：sub（用户标识）、iat、exp（≤15min）、aud="webshell"、sid（会话级）
  - 获取方式：用户在 HTTPS 页面登录后，通过 REST `POST /api/sessions` 换取短期会话 token（仅用于 WS）
  - 握手携带：浏览器 WebSocket 无自定义 Header，使用
    - 子协议：Sec-WebSocket-Protocol: "jwt.<base64url(jwt))" 或
    - 查询串：`?token=<jwt>`（生产建议子协议优先）
  - 校验要点：签名/exp/nbf/aud/sub/sid，校验 Origin 白名单；拒绝跨站 WebSocket 劫持（CSWSH）
  - Cookie 策略：WS 不依赖 Cookie ；若使用 Cookie，需 SameSite=Strict + Origin 校验 + CSRF 防护
- 资源限额（最小集）
  - 并发：每用户 ≤ 5 PTY，会话总数全局上限可配置
  - 生命周期：空闲超时 10 分钟，最长存活 2 小时（可配置）
  - 速率：上行 stdin 节流（如 256 KiB/s/连接），下行 stdout 窗口化（背压，避免 OOM）
  - 进程/权限：非 root 用户运行；禁用提权；优先在容器内运行并使用 cgroups；若裸机则用 `ulimit/prlimit` 包装 shell
- 审计与最小留痕
  - 记录：会话创建/关闭、认证结果、资源事件（resize/限流/断开）
  - 不记录：用户具体命令/stdout 内容（除非合规需要并获得授权）
- 合规基线
  - 日志中不得包含密钥/令牌/敏感命令输出
  - 支持数据保留期配置与日志滚动

## MVP Requirements
- 交互性
  - 能在浏览器内打开 vim 并进行光标移动、插入/退出、保存退出
  - 能运行 top 并实时刷新，支持上下/左右键与 PageUp/PageDown（若适用）
- Resize 重绘
  - 浏览器窗口或终端容器尺寸变化后，服务器接收新 cols/rows，PTY 正确重设，界面无错位/残影
- 多标签隔离
  - 同一浏览器开两个标签页，两个终端互不串流；在 A 中输入不会出现在 B 中
- 安全基线
  - 非 WSS 连接被拒绝
  - 无有效 JWT 的连接在握手阶段被拒绝
- 可验收标准（验收用例）
  - 用例 1：打开终端，执行 `vim test.txt`，输入内容、保存退出，无乱码；退出码=0
  - 用例 2：打开 `top`，观察刷新 ≥10 秒，滚动/键盘操作无卡顿；关闭 `top` 后终端仍可用
  - 用例 3：同时打开两个标签页，各自运行 `echo A-<random>`/`echo B-<random>`，输出不交叉
  - 用例 4：拖拽调整终端容器尺寸后，执行 `echo $COLUMNSx$LINES`，与前端尺寸匹配
  - 用例 5：在未携带 token 或 token 过期时，WS 握手返回 401/关闭；HTTP 日志记录原因

## Phases & Milestones
- Phase 0 — 骨架搭建（~1d）
  - 初始化项目结构（Node + ws + node-pty + xterm.js 示例）
  - 本地 WSS 开发证书与反向代理（或 dev-only 自签名）
- Phase 1 — 端到端交互（~3d）
  - 建立 WS 协议与消息路由（stdin/stdout/resize/exit）
  - 完成 PTY 生命周期与会话映射（sid）
  - 实现前端 xterm.js 输入/输出与 fit
- Phase 2 — 安全与限额（~2d）
  - JWT 校验、Origin 白名单、WSS 强制
  - 并发/超时/速率限制与背压
- Phase 3 — 稳定性与验收（~2d）
  - 健康检查、日志与最小监控
  - 通过 MVP 验收用例；准备发布工件（Docker 镜像/部署脚本）
- 里程碑
  - M1：能交互运行 `vim`/`top`
  - M2：resize 正常，标签隔离
  - M3：JWT/WSS 全开启，限额生效
  - M4：可在测试环境稳定运行

## Operational Concerns
- 运行与部署
  - 推荐容器化部署（非 root，最小镜像，使用 dumb-init）
  - 反向代理（Nginx/Caddy）处理 TLS 与 静态资源；WS 升级走同域 `/ws/pty`
  - 健康检查：`GET /healthz`（进程就绪 + event loop 延迟阈值）
- 资源与扩缩
  - 单实例最大连接数与平均带宽预算；超过阈值时水平扩缩
  - 进程模型：Node 单进程 + 多实例（建议前置 LB）
- 日志与可观测性
  - 结构化日志（JSON）：level、ts、sid、userId、event、reason
  - 指标：活动会话数、平均 RTT、字节出入量、限流命中、拒绝数
- 故障与恢复
  - 断线重连：前端显示重连提示；不自动重连到旧 PTY（MVP 简化）
  - 孤儿进程回收：WS 断开后延迟 N 秒终止 PTY
- 安全运营
  - 密钥轮换：JWT 公私钥支持热更新/滚动发布
  - 起始 shell 白名单（/bin/bash、/bin/sh）；禁止外部注入自定义二进制

## Open Questions
- 运行域与隔离：面向本机宿主 PTY 还是容器内 PTY（每会话独立容器 vs 共享容器）？
- 认证来源：JWT 的签发方/用户体系接入方式（自建/现有 IdP）？
- 审计需求：是否需要命令级审计/回放（影响数据策略与成本）？
- 最大会话规模与 SLO：目标 QPS/并发/时延阈值？
- 终端特性：是否需要上传/下载、复制粘贴、滚动缓冲大小策略？
- 浏览器支持矩阵：最低版本与移动端支持范围？

---  
附：版本与兼容建议（最小）
- Node.js：22.x LTS（优先）或 20.x LTS
- ws：^8.17.0
- node-pty：^1.0.0
- xterm.js：^5.3.0（配合 xterm-addon-fit ^0.8.0）
- 生产要求：仅 WSS、JWT 必开、Origin 白名单、非 root 运行、空闲/寿命超时、并发上限与背压启用

