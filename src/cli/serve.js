// 手元で開く。案件フォルダとつながった画面を 127.0.0.1 だけで出し、変更を両方向に伝える。
// 案件の画面は、通信できない隔離した枠（iframe）の中で動く。書き込みを頼めるのは、外側の道具のページだけ。
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { buildCase, unlockPages } from "./build.js";
import { digest, refuse, traceOf, updateFolder } from "./folder.js";
import { WORKBENCH_SCHEMA, applyWork } from "../board/work.js";

const escapeHtml = s => s.replace(/[&<>]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const MAX_BODY = 5 * 1024 * 1024, POLL = 400;
const own = name => readFile(new URL(name, import.meta.url), "utf8");

async function outerPage(token, id) {
  const [html, client, store] = await Promise.all([own("live.html"), own("live.js"), own("../board/store.js")]);
  const script = `\n(() => {\n"use strict";\n${store.replace(/^export /gm, "")}\n${client.replace(/^import .*;$/gm, "")}\n})();\n`, hash = `'sha256-${createHash("sha256").update(script).digest("base64")}'`;
  const csp = `default-src 'none'; script-src ${hash}; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
  const slots = { script, config: JSON.stringify({ token, id }).replace(/</g, "\\u003c") };
  return { html: html.replace(/\{\{(\w+)\}\}/g, (_, name) => slots[name]), csp };
}

export async function serveCase(dir, port) {
  const token = randomBytes(24).toString("hex"), listeners = new Set();
  let trace = null, state = null, timer = null, sent = "", running = null;

  /** フォルダが変わっていれば、組み立て直す。 */
  async function look() {
    const now = await traceOf(dir);
    if (now === trace) return state;
    try {
      const { html, case: data, files, frame } = await buildCase(dir);
      state = { html, case: data, frame, files: files?.assets ?? {}, live: data.schema === WORKBENCH_SCHEMA };
      if (state.live) { state.revision = digest(files["case.json"], files["board.json"]); state.assets = digest(JSON.stringify(state.files)); }
    } catch (error) { state = { error: error.message }; }
    trace = now;
    return state;
  }
  const fresh = () => running ??= look().finally(() => { running = null; });
  const shown = s => ({ revision: s.revision, frame: s.frame, assets: s.assets, case: s.case });
  const mark = s => JSON.stringify(s.error ? { error: s.error } : { revision: s.revision, frame: s.frame, assets: s.assets });
  function watch() {
    clearTimeout(timer);
    if (!listeners.size) return;
    timer = setTimeout(async () => { const now = mark(await fresh()); if (now !== sent) { sent = now; listeners.forEach(r => r.write(`data: ${now}\n\n`)); } watch(); }, POLL); timer.unref();
  }

  async function save(request) {
    const chunks = []; let size = 0;
    for await (const chunk of request) { size += chunk.length; if (size > MAX_BODY) throw refuse("invalid", "変更が大きすぎます"); chunks.push(chunk); }
    let body; try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw refuse("invalid", "JSON として読めません"); }
    let left = [], dropped = 0;
    await updateFolder(dir, (data, S) => {
      unlockPages(data);
      // kept は、0.2 までの serve がブラウザに残していた変更。もとの版が違うことがあるので、重ねられた物だけを入れる
      const got = applyWork(S, data, body?.work, undefined, { exact: !body?.kept });
      if (got.error) throw refuse("invalid", got.error);
      if (got.left && !body.kept) throw refuse("conflict", "同じ成果物が、先に変わっています");
      left = Object.keys(got.left ?? {}); dropped = got.dropped ?? 0;
      return got.case;
    }, { expect: String(body?.baseRevision ?? "") });
    return { left, dropped };
  }

  let outer = null;
  const server = createServer(async (request, response) => {
    const send = (status, body, type = "text/html", more = {}) => response.writeHead(status, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "cross-origin-resource-policy": "same-origin", ...more }).end(body);
    const json = (status, value) => send(status, JSON.stringify(value), "application/json"), { headers, method } = request, here = server.address()?.port;
    try {
      // ほかのサイトの名前でここを指されても答えない（DNS rebinding）
      const host = headers.host ?? "", name = host.replace(/:\d+$/, "");
      if (name !== "127.0.0.1" && name !== "localhost") return send(403, "forbidden", "text/plain");
      const url = new URL(request.url, "http://127.0.0.1"), path = url.pathname;
      if (path.startsWith("/api/")) {
        // 読むにも書くにも、この道具のページだけが知る合い言葉が要る。書くときは、送り元も確かめる（CSRF）
        const given = Buffer.from(String(headers["x-uxw-token"] ?? (path === "/api/events" ? url.searchParams.get("token") : "") ?? "")), want = Buffer.from(token);
        if (host !== `${name}:${here}` || given.length !== want.length || !timingSafeEqual(given, want)) return send(403, "forbidden", "text/plain");
        if (headers["sec-fetch-site"] && headers["sec-fetch-site"] !== "same-origin") return send(403, "forbidden", "text/plain");
        if (path === "/api/save") {
          if (method !== "POST") return send(405, "method not allowed", "text/plain");
          if (headers.origin !== `http://${host}` || !/^application\/json\b/.test(headers["content-type"] ?? "")) return send(403, "forbidden", "text/plain");
          try { const { left, dropped } = await save(request); return json(200, { ...shown(await fresh()), left, dropped }); }
          catch (error) { if (!["conflict", "invalid"].includes(error.code)) throw error; const now = await fresh(); return json(error.code === "conflict" ? 409 : 400, { message: error.message, ...(now.error ? {} : shown(now)) }); }
        }
        if (method !== "GET") return send(405, "method not allowed", "text/plain");
        if (path === "/api/case") { const now = await fresh(); return now.error ? json(500, { message: now.error }) : json(200, { ...shown(now), files: now.files }); }
        if (path === "/api/events") {
          response.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
          sent = mark(await fresh()); response.write(`data: ${sent}\n\n`); listeners.add(response); response.on("close", () => listeners.delete(response)); return watch();
        }
        return send(404, "not found", "text/plain");
      }
      if (method !== "GET" && method !== "HEAD") return send(405, "method not allowed", "text/plain");
      if (path !== "/" && path !== "/case") return send(404, "not found", "text/plain");
      const now = await fresh();
      if (now.error) return send(500, `<!DOCTYPE html><meta charset="utf-8"><title>検査に落ちました</title><pre>${escapeHtml(now.error)}</pre>`);
      // 0.1 の形は、0.1 と同じに、そのまま出してブラウザに残す
      if (!now.live) return path === "/" ? send(200, now.html) : send(404, "not found", "text/plain");
      if (path === "/case") return send(200, now.html, "text/html", { "content-security-policy": "sandbox allow-scripts allow-popups; frame-ancestors 'self'" });
      outer ??= await outerPage(token, now.case.id);
      return send(200, outer.html, "text/html", { "content-security-policy": outer.csp });
    } catch (error) { if (!response.headersSent) send(500, error.message, "text/plain"); else response.end(); }
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(port, "127.0.0.1", resolve); });
  const close = () => new Promise(done => { clearTimeout(timer); server.close(done); listeners.forEach(r => r.end()); server.closeAllConnections(); });
  return { server, url: `http://127.0.0.1:${server.address().port}/`, close };
}
