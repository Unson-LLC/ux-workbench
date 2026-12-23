// 件数が何件でも、小さな図に負の大きさやはみ出しが出ず、描かなかった分は件数で分かる。
import { test } from "node:test";
import assert from "node:assert/strict";
import { drawContent, drawMicro } from "../../src/board/views.js";
import { COUNTS, manyContents, sampleContents } from "../many.js";

const sample = await sampleContents(), ctx = { gaps: () => [], questions: () => null, asset: () => "data:image/png;base64,AA==", wide: () => false, story: () => null, small: true, trusted: () => false };
const numbers = html => [...html.matchAll(/ (x|y|width|height|cx|cy|r|viewBox|d|style)="([^"]*)"/g)].flatMap(([, k, v]) => (v.match(/-?Infinity|NaN|undefined/g) ?? []).map(x => `${k}: ${x}`));
const shapes = html => [...html.matchAll(/<rect x="([^"]*)" y="([^"]*)" width="([^"]*)" height="([^"]*)"/g)].map(m => m.slice(1).map(Number));
const LISTS = { evidence: "facts", context: "roles", states: "nodes", rules: "rules", work: "rows", authority: "acts", experience: "stories", objects: "objects", ia: "judgments", flow: "flows", content: "rows", tokens: "colors", mock: "images" };

for (const n of [...COUNTS, 12, 13, 16, 17]) test(`小さな図: ${n}件`, () => {
  const all = manyContents(sample, n), small = Object.fromEntries(Object.entries(all).map(([k, c]) => [k, drawMicro(c, ctx)]));
  for (const [k, html] of Object.entries(small)) {
    assert.deepEqual(numbers(html), [], k);
    if (k !== "surface") for (const [x, y, w, h] of shapes(html)) { assert.ok(w > 0 && h > 0, `${k}: 大きさ ${w} × ${h}`); assert.ok(x >= 0 && y >= 0 && x + w <= 160.01 && y + h <= 66.01, `${k}: 枠の外 ${[x, y, w, h]}`); }
  }
  const drawn = { ...Object.fromEntries(Object.keys(LISTS).map(k => [k, small[k]])), decisions: small.decisions };
  for (const [k, html] of Object.entries(drawn)) {
    const rest = Number(/ほか(\d+)件/.exec(html)?.[1] ?? 0), svg = html.split("</svg>")[0], own = shapes(svg);
    const seen = ["evidence", "states", "experience"].includes(k) ? own.filter(([x, , w, h]) => !(k === "experience" && h > 50)).length : k === "tokens" ? (svg.match(/<rect/g) ?? []).length : k === "mock" ? (html.match(/<img/g) ?? []).length : new Set(own.map(([, y]) => Math.floor(y / 2.7 + .01))).size;
    if (["evidence", "states", "experience", "tokens", "mock"].includes(k)) assert.equal(seen + rest, n, `${k}: 描いた${seen}件 + ほか${rest}件`);
    else assert.ok(rest ? rest < n && seen > 0 && n - rest <= 12 : n <= 12, `${k}: ${n}件のうち、ほか${rest}件`);
  }
});

test("小さな図: 横に多い行は点で終わり、問いの多い決定は残りの件数が出る", () => {
  const wide = drawMicro({ view: "ia", judgments: [{ name: "x", seen: Array(65).fill("a"), away: Array(65).fill("b") }] }, ctx); for (const [x, , w, h] of shapes(wide)) assert.ok(w > 0 && h > 0 && x + w <= 160.01); assert.equal(shapes(wide).length, 24 + 3);
  const asked = drawMicro({ view: "decisions" }, { ...ctx, questions: () => Array(29).fill(true) }); assert.equal((asked.match(/<circle/g)).length, 10); assert.match(asked, /ほか19件/);
  const steps = drawMicro({ view: "flow", flows: [{ id: "F-1", title: "x", steps: Array(29).fill("a") }] }, ctx); for (const [x, , w] of shapes(steps)) assert.ok(x + w <= 160.01); assert.equal(shapes(steps).length, 8 + 3);
});

for (const n of COUNTS) test(`開いた中身: ${n}件`, () => {
  for (const [k, c] of Object.entries(manyContents(sample, n))) { if (c.view === "live") continue; const html = drawContent(c, ctx); assert.deepEqual(numbers(html), [], k); assert.ok(!html.includes("この形では描けません"), k); }
});
