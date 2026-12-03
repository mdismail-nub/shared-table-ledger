import http from "node:http";
import { handleApiRequest } from "./api-router.ts";

const port = Number(process.env["PORT"] || 8080);
const host = process.env["HOST"] || "0.0.0.0";

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = `http://${req.headers.host || `localhost:${port}`}${req.url || "/"}`;
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === "string") {
        headers.set(key, value);
      } else if (Array.isArray(value)) {
        for (const v of value) headers.append(key, v);
      }
    }

    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    const chunks: Buffer[] = [];
    if (hasBody) {
      for await (const chunk of req) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
    }

    const webRequest = new Request(reqUrl, {
      method: req.method || "GET",
      headers,
      ...(hasBody && chunks.length > 0 ? { body: Buffer.concat(chunks) } : {}),
    });

    const webResponse = await handleApiRequest(webRequest);
    const outHeaders: Record<string, string> = {};
    webResponse.headers.forEach((v, k) => {
      outHeaders[k] = v;
    });
    res.writeHead(webResponse.status, outHeaders);
    const buf = Buffer.from(await webResponse.arrayBuffer());
    res.end(buf);
  } catch (err) {
    console.error("[Standalone API Error]", err);
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Internal server error" }));
  }
});

server.listen(port, host, () => {
  console.log(`[API] Shared Table Ledger TypeScript backend listening on http://${host}:${port}`);
});
