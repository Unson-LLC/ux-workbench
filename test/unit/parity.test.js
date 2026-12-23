// 画面側に移した計算が、UX Stack の Python と同じ答えを返すか。
// UX_STACK_DIR に別の ux-mode の場所を渡すと、公開用に直す前の正本とも比べられる。
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { plan, providersOf } from "../../src/board/plan.js";
import { coverageCheck, showCheck } from "../../src/board/checks.js";
import { coverageSheet } from "../../src/board/work.js";
import { checkCase } from "../../src/index.js";

const root = process.env.UX_STACK_DIR ?? fileURLToPath(new URL("../../skills/ux-mode", import.meta.url));
const read = p => JSON.parse(readFileSync(p, "utf8"));
const stack = read(new URL("../../skills/ux-mode/references/stack.json", import.meta.url));
const example = name => read(`${root}/examples/${name}`);

let seed = 20261223;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const pick = list => list[Math.floor(rnd() * list.length)], some = (list, p) => list.filter(() => rnd() < p);

function python(jobs) {
  const text = execFileSync("python3", ["-I", "-B", fileURLToPath(new URL("../py_batch.py", import.meta.url)), `${root}/scripts`], { input: JSON.stringify(jobs), encoding: "utf8", maxBuffer: 1 << 28 });
  return JSON.parse(text);
}
const strip = ({ items, ...rest }) => rest;

test("能力、依存、経路が、正本と同じ（説明の文だけは公開用に直してある）", () => {
  const bare = s => ({ ...s, skills: Object.fromEntries(Object.entries(s.skills).map(([k, { description, ...rest }]) => [k, rest])) });
  assert.deepEqual(bare(stack), bare(read(`${root}/references/stack.json`)));
});
test("UX Stack の自己検査が通る", () => { const out = execFileSync("python3", ["-I", `${root}/scripts/check.py`], { encoding: "utf8", env: { ...process.env, PYTHONDONTWRITEBYTECODE: "1" } }); assert.match(out, /planner assertions OK/); });

test("plan: examples と、作った組み合わせで一致する", () => {
  const keys = [...new Set(Object.values(stack.skills).flatMap(s => [s.output, ...s.requires]).concat("scope"))], routes = Object.keys(stack.playbooks);
  const jobs = readdirSync(`${root}/examples`).filter(f => f.startsWith("case")).map(f => example(f));
  for (let i = 0; i < 4000; i++) {
    const c = { routes: some(routes, .15) };
    if (!c.routes.length) c.routes = [pick(routes)];
    if (rnd() < .9) c.valid = some(keys, rnd());
    if (rnd() < .6) c.changed = some(keys, .12);
    if (rnd() < .6) c.depends = Object.fromEntries(some(keys, .3).map(k => [k, some(keys, .12)]));
    if (rnd() < .4) c.extra = Object.fromEntries(some(Object.values(stack.skills).map(s => s.output), .15).map(k => [k, some(keys, .08)]));
    jobs.push(c);
  }
  const want = python(jobs.map(input => ({ kind: "plan", input })));
  let cycles = 0;
  jobs.forEach((input, i) => {
    let got; try { got = plan(stack, input); } catch { got = { error: "ValueError" }; cycles++; }
    assert.deepEqual(got, want[i], JSON.stringify(input));
  });
  assert.ok(cycles > 10 && cycles < 2000, `循環の数 ${cycles}`);
});

// 照合表の一部を、消す・空にする・別の値にする
function damage(value, times) {
  const copy = structuredClone(value), junk = [null, "", "  ", 0, 3, true, [], {}, ["", "x"], "mvp", "later", "out", "na", "no'pe", [1], -1];
  for (let n = 0; n < times; n++) {
    const spots = [];
    (function walk(v) { if (v && typeof v === "object") for (const k of Object.keys(v)) { spots.push([v, k]); walk(v[k]); } })(copy);
    const [at, key] = pick(spots);
    const way = rnd();
    if (way < .4) Array.isArray(at) ? at.splice(key, 1) : delete at[key];
    else if (way < .5 && Array.isArray(at)) at.push(structuredClone(at[key]));
    else at[key] = structuredClone(pick(junk));
  }
  return copy;
}

test("coverage_check: 見本と、壊した照合表で一致する", async () => {
  const base = [example("coverage1.json")];
  base.push(coverageSheet((await checkCase(fileURLToPath(new URL("../../examples/bike-shop", import.meta.url)))).case));
  const jobs = [];
  for (const input of base) for (const built of [false, true]) {
    jobs.push({ kind: "coverage", input, built });
    for (let i = 0; i < 900; i++) jobs.push({ kind: "coverage", input: damage(input, 1 + Math.floor(rnd() * 6)), built });
  }
  const want = python(jobs);
  jobs.forEach((job, i) => assert.deepEqual(strip(coverageCheck(job.input, job.built)), want[i], JSON.stringify(job.input).slice(0, 3000)));
});

test("show_check: 見本と、壊した照合表で一致する", () => {
  const ledger = example("ledger1.json"), coverage = example("coverage1.json");
  const { coverage_none_reason, fixed_values, ...linked } = ledger;
  const jobs = [{ kind: "show", input: ledger }, { kind: "show", input: { ...linked, coverage: "coverage.json" }, coverage }];
  for (let i = 0; i < 1500; i++) jobs.push({ kind: "show", input: damage(ledger, 1 + Math.floor(rnd() * 6)) });
  for (let i = 0; i < 300; i++) jobs.push({ kind: "show", input: { ...damage(linked, 2), coverage: "coverage.json" }, coverage: damage(coverage, 2) });
  const want = python(jobs);
  jobs.forEach((job, i) => assert.deepEqual(strip(showCheck(job.input, () => job.coverage)), want[i], JSON.stringify(job.input)));
});

test("抜けには、必ず場所が付く", () => {
  const known = new Set([...Object.keys(providersOf(stack)), "decisions", "content"]);
  for (let i = 0; i < 300; i++) for (const e of coverageCheck(damage(example("coverage1.json"), 4), true).items) assert.ok(known.has(e.at?.artifact), e.text);
});
