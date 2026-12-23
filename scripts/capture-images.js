// 見本の画像と、README の画像を撮り直す。
//   npm run images            両方
//   npm run images -- assets  見本の中の画像だけ（組み立ての前に要る）
import { chromium } from "@playwright/test";
import { mkdir, mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { buildCase } from "../src/cli/build.js";
import { startPage } from "../src/cli/start.js";

const root = fileURLToPath(new URL("../", import.meta.url)), only = process.argv[2];
await Promise.all(["docs/images", "examples/bike-shop/assets"].map(d => mkdir(root + d, { recursive: true })));
const browser = await chromium.launch();

/** screen.js を1枚の枠に描き、押した後の画面を撮る。案の画面と同じコードなので、絵と実物がずれない。 */
async function captureAssets() {
  const dir = root + "examples/bike-shop/", [code, css] = await Promise.all(["screen.js", "screen.css"].map(f => readFile(dir + f, "utf8")));
  const page = await browser.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 1.5 });
  const RESULT = { who: "mix", src: "staff", pick: "week", diff: "btn", undo: "after" };
  for (const [name, kind, step] of [["now-pick", "base", { slot: null }], ["now-done", "base", { step: "done" }], ["new-pick", "result", { slot: null }], ["new-ready", "result", {}], ["new-done", "result", { step: "done" }], ["new-talk", "result", { step: "talk" }]]) {
    await page.setContent(`<!DOCTYPE html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;font-family:"Hiragino Sans","Noto Sans CJK JP",sans-serif}button,select{font:inherit;color:inherit}.screen{position:relative;width:360px;height:640px;overflow:hidden;background:#fff}${css}</style><div class="screen"></div>`);
    await page.evaluate(({ code, kind, step, RESULT }) => {
      window.UXWorkbench = { esc: String, defineScreen: d => { window.made = d; } }; (0, eval)(code);
      const view = { kind, question: null, option: null, screen: kind === "base" ? null : "choose", el: document.querySelector(".screen"), pick: q => kind === "base" ? null : RESULT[q], inScope: () => true, fact: () => null };
      view.state = { ...window.made.state(view), ...step }; view.el.innerHTML = window.made.render(view);
    }, { code, kind, step, RESULT });
    await page.screenshot({ path: `${dir}assets/${name}.png` });
  }
  await page.close();
}

async function captureDocs() {
  const { html } = await buildCase(root + "examples/bike-shop"), page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const server = createServer((q, r) => r.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html)); await new Promise(done => server.listen(0, "127.0.0.1", done));
  const shot = async (name, clip) => { await page.waitForTimeout(300); await page.screenshot({ path: `${root}docs/images/${name}.png`, ...(clip ? { clip } : {}) }); };
  await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForSelector('html[data-ready="1"]');
  await shot("road", { x: 0, y: 0, width: 1440, height: 680 });
  await page.locator("[data-view=map]").click(); await page.locator('[data-art="evidence"]').click(); await page.locator('[data-do="impact"]').click(); await shot("impact");
  await page.close(); server.close();
  // 入口と、見本の案の比較
  const start = await startPage(await mkdtemp(join(tmpdir(), "uxw-images-")), 0), entry = await browser.newPage({ viewport: { width: 1440, height: 700 }, reducedMotion: "reduce" }), f = entry.frameLocator("iframe");
  await entry.goto(start.url); await entry.evaluate(() => { document.querySelector("#where").textContent = "~/ux-case"; }); await entry.screenshot({ path: `${root}docs/images/start.png` });
  await entry.locator("[data-sample=lap]").click(); await f.locator('[data-v="迎えの直前"]').click(); await f.locator("[data-do=lap-answer]").click(); await f.locator(".op").first().waitFor(); await entry.setViewportSize({ width: 1440, height: 1290 }); await entry.waitForTimeout(400); await entry.screenshot({ path: `${root}docs/images/lap.png` });
  await entry.close(); await start.close();
}
if (only !== "docs") await captureAssets();
if (only !== "assets") await captureDocs();
await browser.close();
