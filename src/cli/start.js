// 入口。見本を触るか、自分の題材で始めるかを選ぶ画面を、127.0.0.1 で出す。
// 見本は、一時フォルダへの写しで開く。配布物にも、いまの場所にも書かない。
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import { cp, mkdtemp, readFile, readdir, realpath, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { WORKBENCH_SCHEMA, addVersion } from "../board/work.js";
import { initCase } from "./init.js";
import { refuse, updateFolder } from "./folder.js";
import { serveCase, trusted } from "./serve.js";

const root = fileURLToPath(new URL("../../", import.meta.url)), own = name => readFile(new URL(name, import.meta.url), "utf8");
const SAMPLES = { lap: "examples/pickup-change", deep: "examples/bike-shop" }, MAX_BODY = 12 * 1024 * 1024, IMAGE = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const cut = (s, n) => [...s].length > n ? [...s].slice(0, n - 1).join("") + "…" : s;

/** まだ使っていないフォルダの名前。 */
export function freeName(parent) { for (let i = 1; ; i++) { const name = i === 1 ? "ux-case" : `ux-case-${i}`; if (!existsSync(join(parent, name))) return name; } }

/** 材料1つと、困りごと1行から、案件を置く。 */
export async function newCase(parent, { trouble, kind, url, text, image } = {}) {
  const said = String(trouble ?? "").replace(/\s+/g, " ").trim();
  if (!said || said.length > 200) throw refuse("invalid", "何に困っているかを、200文字までで書いてください");
  let material, body = null;
  if (kind === "url") {
    const at = String(url ?? "").trim(); if (!/^https?:\/\/[^\s"<>]+$/i.test(at) || at.length > 2000) throw refuse("invalid", "https:// か http:// で始まるURLを入れてください");
    material = { url: at };
  } else if (kind === "text") {
    const all = String(text ?? "").trim(); if (!all) throw refuse("invalid", "文章を貼ってください"); if (all.length > 100000) throw refuse("invalid", "文章は10万文字までにしてください");
    body = ["material.md", all + "\n"]; material = { doc: "material.md", excerpt: cut(all, 240) };
  } else if (kind === "image") {
    const [, type, data] = /^data:([\w/+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(image ?? "")) ?? []; if (!IMAGE[type]) throw refuse("invalid", "png、jpg、webp の画像を選んでください");
    const name = `material.${IMAGE[type]}`; body = [`assets/${name}`, Buffer.from(data, "base64")]; material = { image: name };
  } else if (kind === "none") material = { none: true };
  else throw refuse("invalid", "材料を1つ選んでください");
  const dir = join(parent, freeName(parent));
  await initCase(dir, { title: cut(said, 24), routes: ["first-lap"] });
  if (body) await writeFile(join(dir, body[0]), body[1]);
  await updateFolder(dir, (c, S) => { addVersion(S, c, "brief", { content: { view: "brief", quote: said, wants: [], keeps: [], material }, by: { kind: "human", name: "あなた" }, state: "Valid", basis: ["本人が書いた1文"], check: "本人の言葉のまま" }); return c; });
  return dir;
}

/** 会話でもらった困りごとと材料で、案件を置く。書いたのはAIなので、仮説として入れる。 */
export async function startCase(dir, { trouble, url, text, image }, who) {
  if (url !== undefined && !/^https?:\/\/[^\s"<>]+$/i.test(url)) throw refuse("invalid", "start.url は https:// か http:// で始まるURLにしてください");
  const type = image && Object.entries({ png: "png", jpg: "jpg", jpeg: "jpg", webp: "webp" }).find(([e]) => image.toLowerCase().endsWith("." + e))?.[1];
  if (image && !type) throw refuse("invalid", "start.image は png、jpg、webp のファイルの場所にしてください");
  const bytes = image && await readFile(image).catch(() => { throw refuse("invalid", `start.image の ${image} を読めません`); }), material = url ? { url } : text ? { doc: "material.md", excerpt: cut(text, 240) } : image ? { image: `material.${type}` } : null;
  await initCase(dir, { title: cut(trouble.replace(/\s+/g, " ").trim(), 24), routes: ["first-lap"] });
  if (bytes) await writeFile(join(dir, "assets", material.image), bytes); else if (text && !url) await writeFile(join(dir, "material.md"), text + "\n");
  await updateFolder(dir, (c, S) => { addVersion(S, c, "brief", { content: { view: "brief", quote: trouble, quoteNote: "会話で聞いた言葉。AIが写した", wants: [], keeps: [], ...(material ? { material } : {}) }, by: { kind: "ai", name: who }, basis: ["本人の言葉（会話）"], overturn: ["頼んだ人が、違うと言う"], check: "まだ人が確かめていない" }); return c; });
}

/** すぐ下にある、いまの形の案件。続きから開ける。 */
async function casesIn(parent) {
  const found = await Promise.all((await readdir(parent, { withFileTypes: true }).catch(() => [])).filter(e => e.isDirectory() && !e.name.startsWith(".") && e.name !== "node_modules").slice(0, 200).map(async e => {
    try { const c = JSON.parse(await readFile(join(parent, e.name, "case.json"), "utf8")); return c.schema === WORKBENCH_SCHEMA && typeof c.title === "string" ? { name: e.name, title: c.title } : null; } catch { return null; }
  }));
  return found.filter(Boolean).slice(0, 8);
}

export async function startPage(parent, port) {
  const at = resolve(parent), token = randomBytes(24).toString("hex"), open = new Map(), temps = new Set(); let url = "";
  process.on("exit", () => temps.forEach(t => rmSync(t, { recursive: true, force: true })));
  /** 案件ごとに1つだけ開く。 */
  async function show(key, make) { if (!open.has(key)) open.set(key, make()); try { return (await open.get(key)).url; } catch (e) { open.delete(key); throw e; } }
  const sample = which => show("sample:" + which, async () => { const temp = await realpath(await mkdtemp(join(tmpdir(), "ux-workbench-"))); temps.add(temp); await cp(root + SAMPLES[which], temp, { recursive: true }); return serveCase(temp, 0, { home: url, sample: true }); });
  const folder = dir => show("case:" + dir, () => serveCase(dir, 0, { home: url }));
  async function page() {
    const script = `\n(() => {\n"use strict";\n${await own("start-page.js")}\n})();\n`, slots = { script, config: JSON.stringify({ token, folder: join(at, freeName(at)), cases: await casesIn(at) }).replace(/</g, "\\u003c") };
    return { html: (await own("start.html")).replace(/\{\{(\w+)\}\}/g, (_, k) => slots[k]), csp: `default-src 'none'; script-src 'sha256-${createHash("sha256").update(script).digest("base64")}'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` };
  }
  const run = {
    "/api/sample": ({ which }) => { if (!Object.hasOwn(SAMPLES, which)) throw refuse("invalid", "その見本はありません"); return sample(which); },
    "/api/new": async body => folder(await newCase(at, body)),
    "/api/open": async ({ name }) => { if (!(await casesIn(at)).some(c => c.name === name)) throw refuse("invalid", "その案件はありません"); return folder(join(at, name)); }
  };
  const server = createServer(async (request, response) => {
    const send = (status, body, type = "text/html", more = {}) => response.writeHead(status, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", ...more }).end(body), json = (status, v) => send(status, JSON.stringify(v), "application/json");
    try {
      const path = new URL(request.url, "http://127.0.0.1").pathname, name = (request.headers.host ?? "").replace(/:\d+$/, "");
      if (!["127.0.0.1", "localhost"].includes(name)) return send(403, "forbidden", "text/plain");
      if (Object.hasOwn(run, path)) {
        if (request.method !== "POST") return send(405, "method not allowed", "text/plain");
        if (!trusted(request, request.headers["x-uxw-token"], token, server.address().port)) return send(403, "forbidden", "text/plain");
        const chunks = []; let size = 0; for await (const c of request) { size += c.length; if (size > MAX_BODY) throw refuse("invalid", "材料が大きすぎます（画像は8MBまで）"); chunks.push(c); }
        let body; try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw refuse("invalid", "JSON として読めません"); }
        return json(200, { url: await run[path](body ?? {}) });
      }
      if (path !== "/") return send(404, "not found", "text/plain");
      if (!["GET", "HEAD"].includes(request.method)) return send(405, "method not allowed", "text/plain");
      const { html, csp } = await page(); return send(200, html, "text/html", { "content-security-policy": csp });
    } catch (e) { if (!response.headersSent) json(e.code === "invalid" ? 400 : 500, { message: e.message }); else response.end(); }
  });
  const listen = p => new Promise((ok, no) => { server.once("error", no); server.listen(p, "127.0.0.1", () => { server.off("error", no); ok(); }); });
  await listen(port).catch(e => { if (e.code !== "EADDRINUSE") throw e; return listen(0); });
  url = `http://127.0.0.1:${server.address().port}/`;
  return { url, close: async () => { for (const x of open.values()) await (await x).close(); temps.forEach(t => rmSync(t, { recursive: true, force: true })); temps.clear(); await new Promise(done => { server.close(done); server.closeAllConnections(); }); } };
}

/** 既定のブラウザで開く。開けなくても、URLは端末に出ている。 */
export function openBrowser(url) {
  const [cmd, args] = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  const child = spawn(cmd, args, { stdio: "ignore", detached: true }); child.on("error", () => {}); child.unref();
}
