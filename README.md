# WebShell — 浏览器交互式终端（MVP）

通过 WebSocket 将浏览器与系统 PTY（伪终端）桥接，前端使用 xterm.js 渲染，实现低延迟、可交互的 Web 终端体验。后端基于 Node.js + ws + node-pty，支持 JWT 鉴权、WSS、stdin 限流与 stdout 背压。

> 本项目采用 OpenSpec 规范驱动开发：`openspec/specs` 描述“当前真相”，`openspec/changes` 管理“变更提案”。

## 功能特性
- 交互式终端：浏览器输入与终端输出双向流转，可运行 `vim`、`top` 等交互程序
- 终端尺寸同步：前端 resize 即时同步到 PTY
- 会话隔离：每个 WebSocket 连接独立 PTY，互不串流
- 安全基线：JWT（RS256）握手校验，建议使用 WSS；Origin 白名单与 HSTS 可按后续变更开启
- 性能与稳定性：
  - stdin 限流（token-bucket，默认每连接 256 KiB/s，可调）
  - stdout 窗口化背压（避免无限缓冲与 OOM）

## 目录结构
```
backend/          # Node.js 服务：HTTP(S)+WS、PTY、限流与背压
frontend/         # 前端示例：xterm.js+fit 插件
certs/            # 本地开发证书（dev.crt/dev.key）
keys/             # JWT 密钥（仅提交公钥 .pub；私钥已被忽略）
openspec/         # OpenSpec 规范与变更
package.json      # npm 脚本与依赖
Dockerfile        # 容器化（可选）
```

## 环境要求
- Node.js 20.x/22.x（LTS）
- macOS（本地开发）或 Linux（部署目标）

## 快速开始
1) 安装依赖
```bash
npm install
```

2) 准备 JWT 公钥（后端仅需公钥验证）
- 将 RS256 公钥放置于 `keys/jwtRS256.key.pub`
- 如需生成一对密钥（示例）：
```bash
# 生成私钥（请勿提交仓库）
openssl genrsa -out keys/jwtRS256.key 2048
# 生成公钥（提交 .pub 即可）
openssl rsa -in keys/jwtRS256.key -pubout -out keys/jwtRS256.key.pub
```

3) 启动服务
```bash
npm start
# HTTP:  http://localhost:8080
# HTTPS: https://localhost:8443  （如 certs/dev.crt/dev.key 存在）
```

4) 注入/传递 Token 并访问
- 浏览器访问时，前端会从 `localStorage.webshell_jwt` 或 URL `?token=` 读取 token。
- 你可以暂时把一个测试 JWT 放入地址栏参数：
  `https://localhost:8443/?token=eyJ...`

> 生产环境请使用安全的签发流程（短期 token、aud="webshell"、exp≤15min）。

## 运行时配置（环境变量）
- WS_STDIN_BPS：每连接 stdin 限速（字节/秒），默认 `262144`（约 256 KiB/s）
- WS_STDOUT_WINDOW：每次 flush 发送的 stdout 窗口字节数，默认 `65536`
- WS_STDOUT_INTERVAL_MS：flush 间隔，默认 `16` ms
- WS_MAX_SESSIONS：总会话上限（0 表示不限制），默认 `0`

示例：
```bash
WS_STDIN_BPS=131072 WS_STDOUT_WINDOW=32768 WS_STDOUT_INTERVAL_MS=16 npm start
```

## 安全提示
- 私钥与开发证书已通过 `.gitignore` 忽略（`keys/*.key`、`certs/*.key`）。请勿提交任何私钥/生产证书。
- 建议生产使用 WSS，仅允许受信 Origin（后续变更 `add-origin-allowlist-and-hsts`）。
- 日志中避免记录敏感内容（token、机密输出）。

## OpenSpec 工作流
- 查看规格与变更：
```bash
openspec list --specs
openspec list --changes
openspec view
```
- 规格文件：`openspec/specs/webshell/spec.md`
- 已完成的变更：`openspec/changes/archive/2025-10-24-mvp-ws-pty/`、`openspec/changes/add-rate-limits/`

## 常见问题
- 证书缺失：若 `certs/dev.crt/dev.key` 不存在，将仅启动 HTTP 端口（8080）。
- token 无效：握手被关闭（1008），检查 RS256 公钥、`aud`/`exp` 等字段。
- 大量 IO：观察限流/背压相关的结构化日志（stdin.throttle / stdout.window.flush）。

## 许可证
当前 `package.json` 标注为 `UNLICENSED`，如需开源请添加合适的 LICENSE 文件并更新此处说明。
