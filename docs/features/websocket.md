# WebSocket Client

Workspace → **WebSocket**. Enter a `ws://` or `wss://` URL, optional handshake headers and
subprotocols, then Connect. Send text or binary (base64) messages; the log shows sent and
received messages with time and size during the session. Disconnect, Reconnect, and optional
automatic reconnection.

The browser connects to the execution service gateway with a single-use ticket; the gateway
connects to the target through the same destination security checks as HTTP requests, and
sends your cookie jar for matching domains. Limits: 5 sessions per user, 1 MB per message,
10 minutes idle, 1 hour per session. Messages are not stored; only session metadata (URL,
times, message counts, close code).

Not supported: `{{variable}}` resolution in WebSocket URLs and headers (see ADR-021).
