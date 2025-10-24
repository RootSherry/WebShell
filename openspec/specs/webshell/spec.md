# Spec: WebShell

This spec describes the current, deployed behavior of the WebShell.

## Requirements

### Requirement: Interactive PTY over WebSocket
The system MUST provide a bidirectional, low-latency interactive terminal bridged from the browser to an OS PTY via WebSocket messages.

#### Scenario: Run vim interactively
- **WHEN** the user types `vim test.txt` in the terminal
- **THEN** the terminal accepts keystrokes (insert, save, exit)
- **AND** the UI shows updates without garbled characters

#### Scenario: Run top with live updates
- **WHEN** the user runs `top`
- **THEN** the terminal renders continuous updates
- **AND** keyboard navigation works until the user quits

### Requirement: Message protocol and size limits
The system MUST support JSON messages of types `stdin`, `stdout`, `resize`, and `exit`, and MUST enforce sane size limits to prevent abuse.

#### Scenario: Enforce max payload and stdin guard
- **WHEN** a client sends a message larger than the server limit
- **THEN** the server DOES NOT write it to the PTY and logs a guard event

### Requirement: Resize support
The system MUST apply terminal size changes from the client to the PTY promptly.

#### Scenario: Resize reflects in shell
- **WHEN** the browser resizes to specific columns and rows
- **THEN** `echo $COLUMNSx$LINES` reflects the updated size in the shell

### Requirement: Session isolation
The system MUST isolate sessions per WebSocket connection so that input/output never crosses between tabs or users.

#### Scenario: Two tabs do not cross-stream
- **WHEN** two browser tabs connect and run different commands
- **THEN** outputs remain isolated to their respective tabs

### Requirement: JWT authentication on handshake
The system MUST validate a short-lived JWT (RS256) during WebSocket handshake using either a subprotocol `jwt.<token>` or a `?token=` query parameter. Connections without a valid token MUST be rejected.

#### Scenario: Missing or invalid token is rejected
- **WHEN** a client connects without a token or with an invalid token
- **THEN** the server closes the connection before starting the PTY

### Requirement: Keepalive and cleanup
The system MUST keep connections healthy using ping/pong and MUST terminate stale or closed connections, cleaning up the PTY process.

#### Scenario: PTY is cleaned on disconnect
- **WHEN** the WebSocket closes
- **THEN** the server terminates the backing PTY and releases resources

### Requirement: Stdin rate limiting per connection
The system MUST limit stdin throughput per WebSocket connection to a configurable cap to prevent resource abuse.

#### Scenario: Throttle bursts above cap
- **WHEN** a client sends stdin faster than the configured cap
- **THEN** the server throttles writes so the effective rate does not exceed the cap

### Requirement: Stdout backpressure windowing
The system MUST apply windowed backpressure to stdout to prevent unbounded buffering and memory growth.

#### Scenario: Large stdout is windowed
- **WHEN** the PTY produces a large amount of output
- **THEN** the server queues and streams data in bounded windows without OOM
