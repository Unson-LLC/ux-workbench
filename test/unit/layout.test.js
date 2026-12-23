import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { layoutCase } from "../../src/engine/layout.js";

const load = p => JSON.parse(readFileSync(new URL(`../../${p}/${p === "test/cases-0.1/library-desk" ? "case" : "board"}.json`, import.meta.url)));
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

function sound(data, name) {
  const L = layoutCase(data), items = Object.entries(L.items);
  items.forEach(([id, p]) => assert.ok(p.x >= 0 && p.y >= 190 && p.x + p.w <= L.width && p.y + p.h <= L.height, `${name}: ${id} がはみ出す`));
  items.forEach(([a, p], i) => items.slice(i + 1).forEach(([b, q]) => assert.ok(!overlap(p, q), `${name}: ${a} と ${b} が重なる`)));
  assert.equal(L.order.length, new Set(L.order).size);
  return L;
}

test("見本とひな形は、重ならず、はみ出さない", () => ["examples/bike-shop", "test/cases-0.1/library-desk", "templates/basic"].forEach(p => sound(load(p), p)));

test("自転車店の配置は、元の試作と同じ", () => {
  const L = layoutCase(load("examples/bike-shop"));
  assert.deepEqual([L.width, L.height], [6460, 2990]);
  assert.deepEqual(L.items["fact.calls"], { x: 0, y: 620, w: 360, h: 230 });
  assert.deepEqual(L.items["src.open"], { x: 560, y: 1430, w: 360, h: 330 });
  assert.deepEqual(L.items.base, { x: 3090, y: 1240, w: 360, h: 640 });
  assert.deepEqual(L.items["undo.again"], { x: 4620, y: 2290, w: 360, h: 640 });
});

test("問いの数、案の数、枠の大きさを変えても成り立つ", () => {
  const list = (n, f = () => ({})) => Array.from({ length: n }, (_, i) => ({ id: "o" + i, ...f(i) }));
  for (const ups of [0, 1, 3]) for (const downs of [1, 2, 5]) for (const width of [320, 1440]) for (const options of [2, 8]) for (const facts of [1, 8]) {
    sound({
      frames: { a: { width, height: 700 }, b: { width: 360, height: 1500 } }, facts: list(facts), scope: list(facts),
      questions: [...list(ups).map((_, i) => ({ id: "u" + i, stage: "up", card: { height: 300 }, current: { line: "x" }, options: list(options) })), ...list(downs).map((_, i) => ({ id: "d" + i, stage: "down", frame: i % 2 ? "b" : "a", options: list(options) }))],
      base: { frame: "b" }, result: { screens: list(2, i => ({ frame: "ab"[i] })) }
    }, JSON.stringify({ ups, downs, width, options, facts }));
  }
});
