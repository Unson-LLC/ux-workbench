// 組み立てた見本と、約束どおりに応答する埋め込み先の代役を、手元のサーバーで出す。
import { test as base, expect } from "@playwright/test";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { buildCase } from "../../src/index.js";
import { blankCase, legacyCase } from "../legacy.js";

const root = fileURLToPath(new URL("../../", import.meta.url));

// 代役の埋め込み先。store に保存し、mode で失敗を作る。
const HOST = `<!DOCTYPE html><meta charset="utf-8"><title>host</title><link rel="icon" href="data:,">
<style>html,body{margin:0;height:100%}iframe{display:block;width:100%;height:100%;border:0}</style><body><script>
const host = window.host = { mode: "ok", saves: [], store: { decisions: null, revision: null }, readOnly: false, readies: 0 };
let frame, port;
addEventListener("message", e => {
  if (e.source !== frame.contentWindow || e.data?.type !== "uxw.ready" || e.data.protocol !== 1) return;
  host.readies++; host.origin = e.origin;
  if (host.mode === "silent") return;
  const c = new MessageChannel(); port = c.port1;
  port.onmessage = m => {
    const s = m.data; if (s?.type !== "uxw.save") return;
    host.saves.push(s);
    if (host.mode === "hold") { host.release = () => answer(s); return; }
    answer(s);
  };
  frame.contentWindow.postMessage({ type: "uxw.init", protocol: 1, caseId: host.caseId ?? new URL(frame.src).pathname.slice(1), caseVersion: "1", decisions: host.store.decisions, revision: host.store.revision, readOnly: host.readOnly, user: { label: "担当" }, ...host.init }, "*", [c.port2]);
});
function answer(s) {
  if (!["ok", "hold"].includes(host.mode)) return port.postMessage({ type: "uxw.error", requestId: s.requestId, code: host.mode, message: "" });
  if (s.baseRevision !== host.store.revision) return port.postMessage({ type: "uxw.error", requestId: s.requestId, code: "conflict", message: "" });
  host.store = { decisions: s.decisions, revision: "r" + host.saves.length };
  port.postMessage({ type: "uxw.saved", requestId: s.requestId, revision: host.store.revision });
}
host.open = id => { frame?.remove(); frame = document.createElement("iframe"); frame.sandbox = "allow-scripts"; frame.title = "case"; frame.src = "/" + id; document.body.append(frame); };
</script>`;

export const test = base.extend({
  site: [async ({}, use) => {
    const pages = { "/host": HOST };
    // 0.1 の形の3つと、いまの形の2つ（/board は見本、/start はひな形）
    for (const [path, dir] of [["/bike-shop", await legacyCase("examples/bike-shop")], ["/library-desk", root + "test/cases-0.1/library-desk"], ["/my-case", await legacyCase("templates/basic")], ["/board", root + "examples/bike-shop"], ["/start", root + "templates/basic"], ["/blank", await blankCase()]]) pages[path] = (await buildCase(dir)).html;
    const server = createServer((q, r) => { const body = pages[q.url]; r.writeHead(body ? 200 : 404, { "content-type": "text/html; charset=utf-8" }).end(body); });
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    await use({ url: `http://127.0.0.1:${server.address().port}`, pages });
    server.close();
  }, { scope: "worker" }],
  // どのテストでも、console の誤りと、ページ以外の読み込みを許さない
  watch: [async ({ page, site }, use) => {
    const problems = [];
    page.on("console", m => { if (["error", "warning"].includes(m.type())) problems.push(m.text()); });
    page.on("pageerror", e => problems.push(String(e)));
    page.on("request", r => { if (!r.url().startsWith(site.url) && !/^(data|blob):/.test(r.url())) problems.push("外部の読み込み: " + r.url()); });
    const watch = { problems };
    await use(watch);
    expect(watch.problems).toEqual([]);
  }, { auto: true }]
});
export { expect };

export const place = (page, id) => page.locator(`#uxw-nav [data-place="${id}"]`).click();
export const view = (page, id) => page.locator(`.screen[data-view="${id}"]`);
