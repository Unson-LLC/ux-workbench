import { createServer } from "node:http";
import { buildCase } from "./build.js";

const escapeHtml = s => s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);

/** 127.0.0.1 だけで待つ。開くたびに組み立て直すので、直したら読み直せばよい。 */
export function serveCase(dir, port) {
  const server = createServer(async (request, response) => {
    const send = (status, body, type = "text/html") => response.writeHead(status, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store", "x-content-type-options": "nosniff" }).end(body);
    // ほかのサイトの名前でここを指されても答えない
    const host = (request.headers.host ?? "").replace(/:\d+$/, "");
    if (host !== "127.0.0.1" && host !== "localhost") return send(403, "forbidden", "text/plain");
    if (request.method !== "GET" && request.method !== "HEAD") return send(405, "method not allowed", "text/plain");
    if (new URL(request.url, "http://127.0.0.1").pathname !== "/") return send(404, "not found", "text/plain");
    try { send(200, (await buildCase(dir)).html); } catch (error) { send(500, `<!DOCTYPE html><meta charset="utf-8"><title>検査に落ちました</title><pre>${escapeHtml(error.message)}</pre>`); }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve({ server, url: `http://127.0.0.1:${server.address().port}/` }));
  });
}
