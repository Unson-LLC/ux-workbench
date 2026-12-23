// 見本の画像と、README の画像を撮り直す。
//   npm run images            両方
//   npm run images -- assets  見本の中の画像だけ（組み立ての前に要る）
import { chromium } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { serveCase } from "../src/cli/serve.js";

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
  const { server, url } = await serveCase(root + "examples/bike-shop", 0), page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
  const shot = async name => { await page.waitForTimeout(300); await page.screenshot({ path: `${root}docs/images/${name}.png` }); };
  await page.goto(url); await page.waitForSelector('html[data-ready="1"]');
  await shot("board");
  await page.locator('[data-art="objects"]').click(); await shot("artifact");
  await page.keyboard.press("Escape"); await page.locator('[data-art="decisions"]').click(); await page.locator('[data-tab="pick"]').click(); await shot("options");
  await page.keyboard.press("Escape"); await page.locator('[data-art="evidence"]').click(); await page.locator('[data-do="impact"]').click(); await shot("impact");
  await page.close(); server.close();
}
if (only !== "docs") await captureAssets();
if (only !== "assets") await captureDocs();
await browser.close();
