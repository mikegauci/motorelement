import http from "node:http";

const port = Number(process.env.SMOKE_PRINTIFY_STUB_PORT || 4010);
const requests = [];

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
  const send = (status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };

  if (url.pathname === "/health") return send(200, { ok: true });
  if (url.pathname === "/__requests") return send(200, { requests });

  requests.push({ method: req.method, path: url.pathname });

  if (req.method === "GET" && /^\/v1\/shops\/[^/]+\/products\/[^/]+\.json$/.test(url.pathname)) {
    return send(200, { blueprint_id: 6, print_provider_id: 99 });
  }

  return send(418, { error: `Printify stub: ${req.method} ${url.pathname} is not allowed in the smoke test` });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`[printify-stub] listening on ${port}`);
});
