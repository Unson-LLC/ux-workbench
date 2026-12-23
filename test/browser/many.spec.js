// 件数の多い案件。全部の画面を開いて、console の誤り（fixtures が見る）、重なり、はみ出しが無いことを確かめる。
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { buildCase } from "../../src/index.js";
import { COUNTS, manyCase } from "../many.js";
import { test, expect } from "./fixtures.js";
import { geometry } from "./geometry.js";

/** 小さな図の、負の大きさ、枠の外、隠れた「ほか◯件」。 */
const tiles = () => [...document.querySelectorAll(".uxw-card")].flatMap(c => {
  const mic = c.querySelector(".mic"), bad = [], name = c.dataset.art; if (!mic) return bad; const m = mic.getBoundingClientRect(), out = (e, t) => { const b = e.getBoundingClientRect(); if (b.left < m.left - 1 || b.right > m.right + 1 || b.top < m.top - 1 || b.bottom > m.bottom + 1) bad.push(`${name}: ${t}が図の外`); };
  mic.querySelectorAll("rect").forEach(e => { if (!(e.width.baseVal.value > 0 && e.height.baseVal.value > 0)) bad.push(`${name}: 大きさが0以下`); });
  mic.querySelectorAll("rect,circle").forEach(e => out(e, "形")); mic.querySelectorAll(".mi-more").forEach(e => { out(e, "ほか"); if (e.scrollWidth > e.clientWidth + 1) bad.push(`${name}: ほかが切れる`); const s = mic.querySelector("svg,.mi-img")?.getBoundingClientRect(); if (s && s.bottom > e.getBoundingClientRect().top + 1) bad.push(`${name}: ほかが図に重なる`); });
  return [...new Set(bad)];
});
const settle = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));

for (const [width, height] of [[1440, 900], [390, 844]]) for (const n of COUNTS) for (const board of n === 0 || n === 65 ? [false, true] : [false]) {
  test(`${n}件ずつ${board ? "（画面案あり）" : ""}: 全部の画面 ${width}px`, async ({ page, site }) => {
    test.setTimeout(180000);
    const { html } = await buildCase(await manyCase(n, { board })); await page.route(site.url + "/many", r => r.fulfill({ contentType: "text/html; charset=utf-8", body: html }));
    await page.setViewportSize({ width, height }); await page.goto(site.url + "/many"); await page.waitForSelector('html[data-ready="1"]');
    const look = async where => { await settle(page); expect.soft(await page.evaluate(geometry), where).toEqual([]); }, click = sel => page.evaluate(s => document.querySelector(s).click(), sel);
    await look("道のり");
    // 道のりの、全部の段階と項目
    for (const phase of await page.locator("[data-phase]").evaluateAll(l => l.map(e => e.dataset.phase))) {
      if (!await page.locator(`[data-phase="${phase}"][aria-expanded=true]`).count()) await click(`[data-phase="${phase}"]`); await look(`段階 ${phase}`);
      for (const item of await page.locator(".im[data-item]").evaluateAll(l => l.map(e => e.dataset.item))) { await click(`.im[data-item="${item}"]`); await look(`項目 ${item}`); if (width < 760) await click(".dt .bk"); }
    }
    // つながり
    await click("[data-view=map]"); await look("つながり"); expect(await page.evaluate(tiles)).toEqual([]);
    // 全部の成果物
    if (width < 760) await page.locator("#line details").evaluateAll(l => l.forEach(d => { d.open = true; }));
    const at = width < 760 ? "data-open" : "data-art", keys = await page.locator(width < 760 ? "#line [data-open]" : "[data-art]").evaluateAll((l, a) => l.map(e => e.getAttribute(a)), at); expect(keys.length).toBeGreaterThan(12);
    for (const key of keys) {
      await click(`${width < 760 ? "#line " : ""}[${at}="${key}"]`); await expect(page.locator("#stage")).toBeVisible(); await look(`中身 ${key}`);
      for (const tab of await page.locator("#stage [data-tab]").evaluateAll(l => l.map(e => e.dataset.tab))) { await click(`#stage [data-tab="${tab}"]`); await look(`中身 ${key} ${tab}`); }
      await click("#stage [data-do=close]"); if (width < 760) await page.locator("#line details").evaluateAll(l => l.forEach(d => { d.open = true; }));
    }
  });
}

test("問いの案は8個まで。上限で開けて、超えると理由を言う", async ({ page, site }) => {
  const dir = await manyCase(1, { board: true }), file = join(dir, "board.json"), b = JSON.parse(await readFile(file, "utf8")); await writeFile(join(dir, "screen.js"), 'UXWorkbench.defineScreen({ state: () => ({}), render: () => "<main><p>どの案でも描ける画面</p></main>", card: () => "<p>どの案でも描けるカード</p>", act() {} });'); const q = b.questions.find(x => x.stage === "down"), first = q.options;
  const put = async n => { q.options = Array.from({ length: n }, (_, i) => ({ ...structuredClone(first[i % first.length]), id: i < first.length ? first[i].id : `more-${i}`, recommended: false })); await writeFile(file, JSON.stringify(b)); };
  for (const n of [0, 1, 28, 29, 65, 200]) { await put(n); await expect(buildCase(dir)).rejects.toThrow(/2〜8個/); }
  await put(8); const { html } = await buildCase(dir); await page.route(site.url + "/many", r => r.fulfill({ contentType: "text/html; charset=utf-8", body: html }));
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width, height }); await page.goto(site.url + "/many"); await page.waitForSelector('html[data-ready="1"]'); await page.evaluate(() => document.querySelector("[data-view=map]").click()); await page.evaluate(w => document.querySelector(w < 760 ? '#line [data-open="decisions"]' : '[data-art="decisions"]').click(), width); await page.evaluate(() => document.querySelector('[data-tab="pick"]').click());
    await page.evaluate(id => document.querySelector(`#stage [data-tab="${id}"]`).click(), q.id); await settle(page); expect(await page.evaluate(geometry)).toEqual([]);
  }
});
