// Deterministic HTTP target for E2E tests (started by Playwright on port 4100).
import http from "node:http";
import { WebSocketServer } from "ws";

const port = Number(process.env.ECHO_PORT ?? 4100);
const server = http
  .createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", `http://localhost:${port}`);
      if (url.pathname === "/health") return res.end("ok");
      if (url.pathname === "/slow") return setTimeout(() => res.end("slow"), 5000);
      if (url.pathname === "/html") {
        res.setHeader("content-type", "text/html");
        return res.end("<h1>Hello preview</h1><script>window.parent.pwned=1</script>");
      }
      if (url.pathname.startsWith("/status/")) {
        res.statusCode = Number(url.pathname.split("/")[2]) || 500;
        return res.end();
      }
      if (url.pathname === "/upload") {
        res.setHeader("content-type", "application/json");
        return res.end(
          JSON.stringify({
            contentType: req.headers["content-type"],
            length: body.length,
            hasFile: body.includes("filename="),
            body: body.slice(0, 2000),
          }),
        );
      }
      if (url.pathname === "/cookie") {
        res.setHeader("set-cookie", "session=xyz; Path=/; HttpOnly");
        res.setHeader("content-type", "application/json");
        return res.end(JSON.stringify({ cookie: req.headers.cookie ?? null }));
      }
      res.setHeader("content-type", "application/json");
      res.setHeader("x-echo", "1");
      res.end(
        JSON.stringify({
          method: req.method,
          path: url.pathname,
          query: Object.fromEntries(url.searchParams),
          headers: req.headers,
          body,
        }),
      );
    });
  })
  .listen(port, "127.0.0.1", () => console.log(`echo server on ${port}`));

// WebSocket echo on /ws
const wss = new WebSocketServer({ server, path: "/ws" });
wss.on("connection", (ws) => {
  ws.send("welcome");
  ws.on("message", (data, binary) =>
    ws.send(binary ? data : `echo:${data.toString()}`, { binary }),
  );
});
