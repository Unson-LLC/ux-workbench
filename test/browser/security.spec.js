import { createSocket } from "node:dgram";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCase } from "../../src/index.js";
import { test, expect, place } from "./fixtures.js";

const bike = fileURLToPath(new URL("../../examples/bike-shop/", import.meta.url));
async function variant(edit, code = "") {
  const dir = await mkdtemp(join(tmpdir(), "uxw-"));
  await cp(bike, dir, { recursive: true });
  const data = JSON.parse(await readFile(join(dir, "case.json"), "utf8"));
  edit(data);
  await writeFile(join(dir, "case.json"), JSON.stringify(data));
  await writeFile(join(dir, "screen.js"), await readFile(join(dir, "screen.js"), "utf8") + code);
  const { html } = await buildCase(dir);
  await rm(dir, { recursive: true });
  return html;
}

test("case.json のどの文字列に印を入れても、ただの文字になる", async ({ page, site }) => {
  const mark = "<i id=x>'\"&", keep = new Set(["schema", "id", "version", "stage", "status", "style", "frame", "needs", "when", "frames"]);
  const walk = (o, key) => { for (const k of Object.keys(o)) { if (keep.has(k)) continue; if (typeof o[k] === "string") o[k] = mark; else if (o[k] && typeof o[k] === "object") walk(o[k], k); } };
  site.pages["/marked"] = await variant(d => { walk(d); d.rules.forEach(r => { r.when = { not: { fact: { pass: "right" } } }; }); });
  await page.goto(`${site.url}/marked`);
  await place(page, "who"); await page.keyboard.press("a");
  for (const key of ["all", "fact", "res"]) await place(page, key);
  await expect(page.locator("#x")).toHaveCount(0);
  await expect(page.locator("#uxw-checks li").first()).toContainText(mark);
  await expect(page.locator("#uxw-nav h1")).toHaveText(mark);
  expect(await page.title()).toContain(mark);
});

test("組み立て済みHTMLの中から、外部と通信できず、差し込まれたスクリプトも動かない", async ({ page, site, watch }) => {
  site.pages["/plain"] = await variant(() => {});
  await page.goto(`${site.url}/plain`);
  const got = await page.evaluate(async base => {
    const tried = await fetch(base + "/host").then(() => "通った", () => "止まった");
    const image = await new Promise(done => { const i = new Image(); i.onload = i.onerror = e => done(e.type); i.src = base + "/x.png"; });
    const s = document.createElement("script"); s.textContent = "window.injected = 1"; document.body.append(s);
    const d = document.createElement("div"); d.innerHTML = "<img src='data:,x' onerror='window.injected = 2'>"; document.body.append(d);
    await new Promise(r => setTimeout(r, 100));
    return { tried, image, injected: window.injected };
  }, site.url);
  expect(got).toEqual({ tried: "止まった", image: "error", injected: undefined });
  expect(watch.problems.every(p => /Content Security Policy/.test(p))).toBe(true);
  watch.problems.length = 0;   // ここでは、止めた記録が console に出るのが正しい
});

test("案件のコードから WebRTC で外部へ送れない。同じスクリプトを別の枠で動かしても送れない", async ({ page, site, watch }) => {
  let hits = 0;
  const receiver = createSocket("udp4", () => { hits++; });
  await new Promise(done => receiver.bind(0, "127.0.0.1", done));
  const send = `(async () => { const p = new RTCPeerConnection({ iceServers: [{ urls: "stun:127.0.0.1:${receiver.address().port}" }] }); p.createDataChannel("x"); await p.setLocalDescription(await p.createOffer()); })().catch(e => { window.stopped = e.name; });`;
  // 対照: 消していないページからは届く。届かない環境なら、この試験は何も確かめていない
  site.pages["/unlocked"] = `<!DOCTYPE html><link rel="icon" href="data:,"><script>${send}</script>`;
  await page.goto(`${site.url}/unlocked`);
  await expect.poll(() => hits).toBeGreaterThan(0);
  site.pages["/webrtc"] = await variant(() => {}, `\n${send}
if (location.href !== "about:srcdoc") { const f = document.createElement("iframe"); f.srcdoc = "<script>" + document.currentScript.textContent + "<" + "/script>"; f.onload = () => { window.nested = true; }; document.body.append(f); }`);
  await page.goto(`${site.url}/webrtc`);
  await page.waitForFunction(() => window.nested);
  hits = 0;
  const inner = page.frames().find(f => f.url() === "about:srcdoc");
  expect(await page.evaluate(() => window.stopped)).toBe("ReferenceError");
  expect(await inner.evaluate(() => typeof RTCPeerConnection)).toBe("undefined");
  await page.waitForTimeout(1000);
  expect(hits).toBe(0);
  receiver.close();
  watch.problems.length = 0;   // 枠の中では道具がないので、案件のコードが例外を出すのが正しい
});

test("画面コードが例外を出しても、道具は動き続ける", async ({ page, site, watch }) => {
  site.pages["/broken"] = await brokenCase();
  await page.goto(`${site.url}/broken`);
  await expect(page.locator(".uxw-broken").first()).toHaveText("この画面は描けませんでした");
  await place(page, "diff"); await page.keyboard.press("a");
  await expect(page.locator("#uxw-send")).toHaveText("結果を渡す 1/5");
  expect(watch.problems.length).toBeGreaterThan(0);
  watch.problems.length = 0;
});
async function brokenCase() {
  const dir = await mkdtemp(join(tmpdir(), "uxw-"));
  await cp(bike, dir, { recursive: true });
  await writeFile(join(dir, "screen.js"), "UXWorkbench.defineScreen({ state: () => ({}), render() { throw new Error('x'); }, card: () => '' });");
  const { html } = await buildCase(dir);
  await rm(dir, { recursive: true });
  return html;
}
