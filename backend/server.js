'use strict';

/**
 * WebShell MVP backend server (with minimal secure shell)
 * - HTTP (8080) + HTTPS (8443) static: serves frontend/index.html
 * - WebSocket (root path "/"): JWT (RS256, aud=webshell) verification on handshake
 * - PTY spawn (bash/powershell), stdin/stdout/resize, 15s ping keepalive
 * - stdin rate limiting and stdout backpressure enabled via env
 */

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');
const url = require('url');
const crypto = require('crypto');
const WebSocket = require('ws');
const pty = require('node-pty');

const HTTP_PORT = Number(process.env.PORT || 8080);
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 8443);
const ROOT_DIR = path.join(__dirname, '..');
const STATIC_INDEX = path.join(ROOT_DIR, 'frontend', 'index.html');

// Safety limits
const MAX_WS_PAYLOAD = 64 * 1024; // 64 KiB per message
const MAX_STDIN_BYTES = 64 * 1024; // server-side stdin guard
const MAX_COLS = 1000;
const MAX_ROWS = 1000;

// Backpressure & rate limits (per-connection)
const WS_STDIN_BPS = Number(process.env.WS_STDIN_BPS || 262144); // bytes/sec
const WS_STDOUT_WINDOW = Number(process.env.WS_STDOUT_WINDOW || 65536); // bytes per flush
const WS_STDOUT_INTERVAL_MS = Number(process.env.WS_STDOUT_INTERVAL_MS || 16); // flush interval
const WS_MAX_SESSIONS = Number(process.env.WS_MAX_SESSIONS || 0); // 0 = unlimited
const WS_BUFFERED_HIGH_WATER = 512 * 1024; // internal pause threshold

let ACTIVE_SESSIONS = 0;

function log(...args) {
  const ts = new Date().toISOString();
  console.log(`[${ts}]`, ...args);
}

function safeJsonParse(str) {
  try {
    return JSON.parse(str);
  } catch (e) {
    return undefined;
  }
}

function serveIndex(req, res) {
  fs.readFile(STATIC_INDEX, 'utf8', (err, data) => {
    if (err) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.end('500 Internal Server Error');
      log('Error reading index.html:', err.message);
      return;
    }
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(data);
  });
}

function httpHandler(req, res) {
  try {
    const { method } = req;
    const parsed = url.parse(req.url || '/');
    if (method === 'GET' || method === 'HEAD') {
      if (parsed.pathname === '/' || parsed.pathname === '/index.html' || parsed.pathname === '/frontend/index.html') {
        return serveIndex(req, res);
      }
      if (parsed.pathname === '/healthz') {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      if (parsed.pathname === '/favicon.ico') {
        res.statusCode = 204;
        return res.end();
      }
      // Default: serve index for any unknown path in MVP
      return serveIndex(req, res);
    }
    res.statusCode = 405;
    res.end('Method Not Allowed');
  } catch (e) {
    res.statusCode = 500;
    res.end('Internal Server Error');
    log('HTTP handler error:', e && e.stack || e);
  }
}

const httpServer = http.createServer(httpHandler);

const httpsOptions = (() => {
  try {
    const key = fs.readFileSync(path.join(ROOT_DIR, 'certs', 'dev.key'));
    const cert = fs.readFileSync(path.join(ROOT_DIR, 'certs', 'dev.crt'));
    return { key, cert };
  } catch (e) {
    log('HTTPS cert load failed (dev only):', e.message);
    return undefined;
  }
})();

const httpsServer = httpsOptions ? https.createServer(httpsOptions, httpHandler) : null;

// Minimal JWT (RS256) verification using Node crypto
const JWT_AUD = 'webshell';
let JWT_PUB_KEY = null;
try {
  JWT_PUB_KEY = fs.readFileSync(path.join(ROOT_DIR, 'keys', 'jwtRS256.key.pub'));
} catch (e) {
  log('JWT public key not found, place keys/jwtRS256.key.pub for verification');
}

function b64urlDecode(str) {
  // Replace URL-safe chars and pad
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = str.length % 4;
  if (pad) str += '='.repeat(4 - pad);
  return Buffer.from(str, 'base64');
}

function verifyJwtRS256(token) {
  if (!JWT_PUB_KEY) throw new Error('no-public-key');
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('malformed');
  const [h, p, s] = parts;
  const header = safeJsonParse(b64urlDecode(h).toString('utf8'));
  const payload = safeJsonParse(b64urlDecode(p).toString('utf8'));
  if (!header || header.alg !== 'RS256' || header.typ !== 'JWT') throw new Error('bad-alg');
  if (!payload) throw new Error('bad-payload');
  // exp/nbf checks (seconds)
  const now = Math.floor(Date.now() / 1000);
  if (payload.nbf && now < Number(payload.nbf)) throw new Error('nbf');
  if (payload.exp && now >= Number(payload.exp)) throw new Error('exp');
  if (payload.aud !== JWT_AUD) throw new Error('aud');
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${h}.${p}`);
  verifier.end();
  const sigOk = verifier.verify(JWT_PUB_KEY, b64urlDecode(s));
  if (!sigOk) throw new Error('sig');
  return payload; // valid
}

// Attach WebSocket servers to both HTTP and HTTPS
function attachWSS(server, label) {
  const wss = new WebSocket.Server({
    server,
    maxPayload: MAX_WS_PAYLOAD,
    perMessageDeflate: false,
  });

  function heartbeat() { this.isAlive = true; }

  const pingInterval = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (ws.isAlive === false) {
        try { ws.terminate(); } catch (_) {}
        return;
      }
      ws.isAlive = false;
      try { ws.ping(); } catch (_) {}
    });
  }, 15_000);

  wss.on('close', () => clearInterval(pingInterval));

  wss.on('connection', (ws, req) => {
    // Optional global session cap
    if (WS_MAX_SESSIONS > 0 && ACTIVE_SESSIONS >= WS_MAX_SESSIONS) {
      try { ws.close(1013, 'server busy'); } catch (_) {}
      try {
        const remote = req && req.socket ? `${req.socket.remoteAddress}:${req.socket.remotePort}` : 'unknown';
        console.log(JSON.stringify({ ts: new Date().toISOString(), level: 'warn', event: 'session.reject', remote, reason: 'max_sessions' }));
      } catch (_) {}
      return;
    }

    ws.isAlive = true;
    ws.on('pong', heartbeat);

    // Extract JWT from subprotocol or query param
    let token;
    try {
      const hdr = req.headers['sec-websocket-protocol'];
      if (hdr && typeof hdr === 'string') {
        const parts = hdr.split(',').map(s => s.trim());
        const jwtProto = parts.find(x => x.startsWith('jwt.'));
        if (jwtProto) token = jwtProto.slice(4);
      }
      if (!token) {
        const parsed = url.parse(req.url || '/', true);
        token = parsed.query && parsed.query.token || undefined;
      }
    } catch (_) {}

    // Verify token
    try {
      const payload = verifyJwtRS256(token);
      ws._jwt = payload; // attach for logging if needed
    } catch (e) {
      log('JWT verify failed:', e.message);
      try { ws.close(1008, 'invalid token'); } catch (_) {}
      return;
    }

    const remote = req && req.socket ? `${req.socket.remoteAddress}:${req.socket.remotePort}` : 'unknown';
    const sid = crypto.randomBytes(8).toString('hex');
    console.log(JSON.stringify({ ts: new Date().toISOString(), level: 'info', event: 'session.open', sid, remote, label }));
    ACTIVE_SESSIONS++;

    // Determine shell based on platform
    const isWindows = process.platform === 'win32';
    const shell = isWindows ? 'powershell.exe' : '/bin/bash';
    const shellArgs = isWindows ? ['-NoLogo'] : ['-l'];
    const initialCols = 80;
    const initialRows = 24;

    let ptyProcess;
    try {
      ptyProcess = pty.spawn(shell, shellArgs, {
        name: 'xterm-256color',
        cols: initialCols,
        rows: initialRows,
        cwd: process.env.HOME || os.homedir() || process.cwd(),
        env: { ...process.env, TERM: 'xterm-256color' },
      });
    } catch (e) {
      log('Failed to spawn PTY:', e && e.stack || e);
      try { ws.close(1011, 'PTY spawn failed'); } catch (_) {}
      return;
    }

    const sendJson = (obj) => {
      if (ws.readyState !== WebSocket.OPEN) return;
      try { ws.send(JSON.stringify(obj)); } catch (e) { log('WS send error:', e && e.stack || e); }
    };

    // ===== STDOUT backpressure (windowed flush) =====
    const stdoutQueue = [];
    let stdoutQueuedBytes = 0;
    function enqueueStdout(str) {
      try {
        const buf = Buffer.from(str, 'utf8');
        stdoutQueue.push(buf);
        stdoutQueuedBytes += buf.length;
      } catch (_) {}
    }

    function flushStdoutWindow() {
      if (ws.readyState !== WebSocket.OPEN) return;
      const buffered = ws.bufferedAmount || 0;
      if (buffered > WS_BUFFERED_HIGH_WATER) {
        // Skip this cycle due to client backpressure
        console.log(JSON.stringify({ ts: new Date().toISOString(), level: 'info', event: 'stdout.backpressure.skip', sid, remote, buffered }));
        return;
      }
      let budget = WS_STDOUT_WINDOW;
      let sent = 0;
      while (budget > 0 && stdoutQueue.length > 0) {
        const buf = stdoutQueue[0];
        if (buf.length <= budget) {
          try { ws.send(JSON.stringify({ type: 'stdout', data: buf.toString('utf8') })); } catch (_) {}
          sent += buf.length;
          budget -= buf.length;
          stdoutQueuedBytes -= buf.length;
          stdoutQueue.shift();
        } else {
          const part = buf.subarray(0, budget);
          try { ws.send(JSON.stringify({ type: 'stdout', data: part.toString('utf8') })); } catch (_) {}
          sent += part.length;
          stdoutQueuedBytes -= part.length;
          stdoutQueue[0] = buf.subarray(budget);
          budget = 0;
        }
      }
      if (sent > 0) {
        console.log(JSON.stringify({ ts: new Date().toISOString(), level: 'info', event: 'stdout.window.flush', sid, remote, sentBytes: sent, queuedBytes: stdoutQueuedBytes, bufferedAmount: ws.bufferedAmount }));
      }
    }

    ptyProcess.onData((data) => {
      enqueueStdout(data);
    });

    ptyProcess.onExit(({ exitCode, signal }) => {
      log('PTY exited', { exitCode, signal });
      sendJson({ type: 'exit', code: exitCode, signal });
      try { ws.close(1000, 'PTY exited'); } catch (_) {}
    });

    // ===== STDIN rate limiting (token bucket) =====
    const stdinQueue = [];
    let stdinQueuedBytes = 0;
    const capacity = Math.max(1, WS_STDIN_BPS);
    let tokens = capacity; // allow a burst of 1s by default
    let lastRefill = Date.now();

    function refillTokens() {
      const now = Date.now();
      const deltaMs = now - lastRefill;
      if (deltaMs > 0) {
        const add = (capacity / 1000) * deltaMs;
        tokens = Math.min(capacity, tokens + add);
        lastRefill = now;
      }
    }

    function drainStdinQueue() {
      refillTokens();
      while (stdinQueue.length > 0 && tokens > 0) {
        const buf = stdinQueue[0];
        if (buf.length <= tokens) {
          try { ptyProcess.write(buf.toString('utf8')); } catch (e) { log('PTY write error:', e && e.stack || e); }
          tokens -= buf.length;
          stdinQueuedBytes -= buf.length;
          stdinQueue.shift();
        } else {
          const part = buf.subarray(0, Math.floor(tokens));
          if (part.length > 0) {
            try { ptyProcess.write(part.toString('utf8')); } catch (e) { log('PTY write error:', e && e.stack || e); }
            tokens -= part.length;
            stdinQueuedBytes -= part.length;
            stdinQueue[0] = buf.subarray(part.length);
          }
          break;
        }
      }
    }

    const stdinTimer = setInterval(() => {
      try { drainStdinQueue(); } catch (_) {}
    }, 20);

    // Periodic stdout flush timer
    const stdoutTimer = setInterval(() => {
      try { flushStdoutWindow(); } catch (_) {}
    }, Math.max(1, WS_STDOUT_INTERVAL_MS));

    // WS → PTY stdin / resize
    ws.on('message', (message, isBinary) => {
      try {
        if (isBinary) return; // ignore
        if (typeof message !== 'string') message = message.toString('utf8');
        const payload = safeJsonParse(message);
        if (!payload || typeof payload !== 'object') return;
        const t = payload.type;
        if (t === 'stdin') {
          const data = typeof payload.data === 'string' ? payload.data : '';
          const size = Buffer.byteLength(data, 'utf8');
          if (size > MAX_STDIN_BYTES) { log('stdin too large'); return; }
          // Apply token-bucket rate limiting
          refillTokens();
          const buf = Buffer.from(data, 'utf8');
          let consumed = 0;
          if (tokens >= size) {
            try { ptyProcess.write(data); } catch (e) { log('PTY write error:', e && e.stack || e); }
            tokens -= size;
            consumed = size;
          } else {
            const allowed = Math.floor(tokens);
            if (allowed > 0) {
              try { ptyProcess.write(buf.subarray(0, allowed).toString('utf8')); } catch (e) { log('PTY write error:', e && e.stack || e); }
              consumed = allowed;
            }
            const remain = buf.subarray(consumed);
            if (remain.length > 0) {
              stdinQueue.push(remain);
              stdinQueuedBytes += remain.length;
              console.log(JSON.stringify({ ts: new Date().toISOString(), level: 'info', event: 'stdin.throttle', sid, remote, enqueuedBytes: remain.length, queuedBytes: stdinQueuedBytes, reason: 'exceed_bps' }));
            }
            tokens -= allowed;
            if (tokens < 0) tokens = 0;
          }
        } else if (t === 'resize') {
          let cols = Number(payload.cols) || 0;
          let rows = Number(payload.rows) || 0;
          if (!Number.isFinite(cols) || !Number.isFinite(rows)) return;
          cols = Math.max(1, Math.min(MAX_COLS, Math.floor(cols)));
          rows = Math.max(1, Math.min(MAX_ROWS, Math.floor(rows)));
          try { ptyProcess.resize(cols, rows); } catch (e) { log('PTY resize error:', e && e.stack || e); }
        }
      } catch (e) {
        log('WS message handler error:', e && e.stack || e);
      }
    });

    ws.on('close', (code, reason) => {
      console.log(JSON.stringify({ ts: new Date().toISOString(), level: 'info', event: 'session.close', sid, remote, code, reason: reason && reason.toString() }));
      try { ptyProcess.kill(); } catch (_) {}
      try { clearInterval(stdinTimer); } catch (_) {}
      try { clearInterval(stdoutTimer); } catch (_) {}
      stdinQueue.length = 0; stdoutQueue.length = 0; stdinQueuedBytes = 0; stdoutQueuedBytes = 0;
      if (ACTIVE_SESSIONS > 0) ACTIVE_SESSIONS--;
    });

    ws.on('error', (err) => {
      console.log(JSON.stringify({ ts: new Date().toISOString(), level: 'error', event: 'session.error', sid, remote, message: (err && err.message) || String(err) }));
      try { ptyProcess.kill(); } catch (_) {}
      try { clearInterval(stdinTimer); } catch (_) {}
      try { clearInterval(stdoutTimer); } catch (_) {}
      stdinQueue.length = 0; stdoutQueue.length = 0; stdinQueuedBytes = 0; stdoutQueuedBytes = 0;
      if (ACTIVE_SESSIONS > 0) ACTIVE_SESSIONS--;
    });
  });
}

attachWSS(httpServer, 'HTTP');
if (httpsServer) attachWSS(httpsServer, 'HTTPS');

httpServer.listen(HTTP_PORT, () => {
  log(`HTTP server listening on http://localhost:${HTTP_PORT}`);
  log(`WS endpoint (HTTP): /`);
});

if (httpsServer) {
  httpsServer.listen(HTTPS_PORT, () => {
    log(`HTTPS server listening on https://localhost:${HTTPS_PORT}`);
    log(`WS endpoint (HTTPS): /`);
  });
} else {
  log('HTTPS server not started (certs missing)');
}
