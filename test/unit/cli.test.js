import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile, cp, mkdir } from "node:fs/promises";
import { request } from "node:http";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkCase, buildCase } from "../../src/index.js";
import { checkData, checkScreen, checkStyle } from "../../src/cli/check.js";
import { serveCase } from "../../src/cli/serve.js";
import { legacyCase } from "../legacy.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const bikeDir = join(root, "examples/bike-shop");
const bike = async () => JSON.parse(await readFile(join(bikeDir, "board.json"), "utf8"));
const cli = (...args) => spawnSync(process.execPath, [join(root, "bin/ux-workbench.js"), ...args], { encoding: "utf8" });
async function temp(t) { const dir = await mkdtemp(join(tmpdir(), "uxw-")); t.after(() => rm(dir, { recursive: true })); return dir; }

test("見本とひな形は検査を通る", async () => {
  for (const dir of ["examples/pickup-change", "examples/bike-shop", "test/cases-0.1/library-desk", "templates/basic"]) assert.deepEqual((await checkCase(join(root, dir))).errors, [], dir);
});

test("case.json の誤りを見つける", async () => {
  const cases = [
    [d => { delete d.title; }, /title がありません/],
    [d => { d.extra = 1; }, /知らない項目 extra/],
    [d => { d.facts[0].source = " "; }, /facts\[0\]\.source: 空です/],
    [d => { delete d.facts[0].source; }, /source がありません/],
    [d => { d.facts[2].status = "confirmed"; }, /hypothesis にしてください/],
    [d => { d.questions[0].options[0].needs = ["nope"]; }, /事実 nope はありません/],
    [d => { d.questions[0].options[0].line = "TODO"; }, /書きかけ/],
    [d => { d.questions[0].options[0].steps[0].lane = 3; }, /列番号/],
    [d => { d.questions[0].options[0].recommended = true; }, /推薦は1つまで/],
    [d => { d.questions[2].frame = "pc"; }, /枠 pc は frames にありません/],
    [d => { d.questions[2].frame = "toString"; }, /frames にありません/],
    [d => { d.questions[1].id = "who"; }, /who が重なっています/],
    [d => { d.questions[1].id = "scope"; }, /使えない名前/],
    [d => { d.questions.push(d.questions.shift()); }, /下流の問いより前/],
    [d => { d.questions = d.questions.slice(0, 2); }, /下流の問い/],
    [d => { d.questions[0].options.length = 1; }, /2〜8個/],
    [d => { d.rules[0].when.pick.who = "nope"; }, /案 nope はありません/],
    [d => { d.rules[0].when = {}; }, /条件が要ります/],
    [d => { d.rules[0].when = { any: { pick: {} } }; }, /any/],
    [d => { d.rules[0].text = "{nope}"; }, /問い nope はありません/],
    [d => { d.questions[4].skip.when = { scope: { nope: false } }; }, /範囲 nope はありません/],
    [d => { d.facts = "x"; }, /facts: 配列/],
    [d => { d.questions[0] = null; }, /questions\[0\]: オブジェクト/]
  ];
  for (const [edit, pattern] of cases) { const d = await bike(); edit(d); const { errors } = checkData(d); assert.ok(errors.some(e => pattern.test(e)), `${pattern}\n${errors.join("\n")}`); }
  for (const v of [null, [], 1, {}]) assert.ok(checkData(v).errors.length);
});

test("case.json が JSON として読めても、オブジェクトでなければ検査で止める", async t => {
  const dir = await temp(t), out = join(dir, "out.html");
  await cp(join(root, "test/cases-0.1/library-desk"), dir, { recursive: true });
  for (const text of ["null", "[]", "1", '"x"', "true"]) {
    await writeFile(join(dir, "case.json"), text);
    const r = await checkCase(dir);
    assert.ok(r.errors.some(e => /オブジェクトが要ります/.test(e)), text);
    assert.equal(r.case, null, text);
    assert.equal(cli("check", dir).status, 1, text);
    const b = cli("build", dir, "-o", out);
    assert.equal(b.status, 1, text);
    assert.doesNotMatch(b.stderr, /TypeError|Cannot read/, text);
  }
});

test("画面コードと見た目の約束を見る", () => {
  const define = "UXWorkbench.defineScreen({});\n";
  assert.deepEqual(checkScreen(define).errors, []);
  for (const bad of ["fetch('/x')", "import('x')", "localStorage.x", "window.parent.x", "eval('1')", "`<img src=\"https://cdn.test.invalid/x.png\">`", "`<b onclick=\"x()\">`"]) assert.equal(checkScreen(define + bad).errors.length, 1, bad);
  assert.match(checkScreen("let = ;").errors[0], /文法/);
  assert.match(checkScreen("1").errors[0], /defineScreen/);
  assert.deepEqual(checkStyle(".screen a,.card b:is(i,u){color:red}@media(min-width:1px){.screen .x{top:0}}@keyframes a{from{top:0}to{top:1px}}").errors, []);
  for (const bad of ["body{top:0}", ".screens a{top:0}", ".screen a,b{top:0}", "@import 'x';", ".screen{background:url(x.png)}", ".screen{background:url(//x.invalid/a)}", "/*</style>*/"]) assert.ok(checkStyle(bad).errors.length, bad);
});

test("組み立てたHTMLは、外部を読まず、案件の文字で壊れない", async t => {
  const dir = await temp(t);
  await cp(await legacyCase("examples/bike-shop"), dir, { recursive: true });
  const d = await bike();
  d.title = "</title><script>alert(1)</script>$&";
  await writeFile(join(dir, "case.json"), JSON.stringify(d));
  await writeFile(join(dir, "screen.js"), (await readFile(join(bikeDir, "screen.js"), "utf8")) + "\nconst note = '</script><!--{{case}}';\n");
  const { html } = await buildCase(dir);
  assert.equal(html.match(/<script[ >]/g).length, 3, "script 要素は3つ");
  assert.equal(html.match(/<\/script>/g).length, 3);
  assert.ok(html.includes("<title>&lt;/title&gt;&lt;script&gt;"));
  assert.ok(html.includes("{{case}}"), "案件の中の文字は差し込み口として扱わない");
  assert.match(html, /default-src 'none'; script-src 'sha256-[^']+' 'sha256-[^']+'; style-src 'unsafe-inline'; img-src data:; font-src data:/);
  const data = JSON.parse(html.match(/<script type="application\/json"[^>]*>(.*?)<\/script>/s)[1]);
  assert.equal(data.title, d.title);
});

test("CLI: init → check → build、終了コード", async t => {
  const dir = await temp(t), mine = join(dir, "My Case"), out = join(dir, "out.html");
  assert.equal(cli("init", mine).status, 0);
  assert.equal(JSON.parse(await readFile(join(mine, "case.json"), "utf8")).id, "my-case");
  assert.equal(cli("init", mine).status, 1, "中身のあるフォルダには書かない");
  assert.equal(cli("check", mine).status, 0);
  assert.equal(cli("build", mine, "-o", out).status, 0);
  assert.match(await readFile(out, "utf8"), /^<!DOCTYPE html>/);
  await writeFile(join(mine, "case.json"), "{");
  assert.equal(cli("check", mine).status, 1);
  assert.equal(cli("build", mine, "-o", out).status, 1);
  await mkdir(join(dir, "empty"));
  assert.match(cli("check", join(dir, "empty")).stderr, /case\.json がありません/);
  for (const args of [["start", mine], ["--port", "x"], ["build", mine], ["nope", mine], ["serve", mine, "--port", "x"], ["check", mine, "--nope"]]) assert.equal(cli(...args).status, 2, args.join(" "));
  assert.equal(cli("--help").status, 0);
});

test("serve は 127.0.0.1 だけで待ち、ほかの名前には答えない", async t => {
  const { server, url } = await serveCase(bikeDir, 0);
  t.after(() => server.close());
  assert.equal(server.address().address, "127.0.0.1");
  assert.equal((await fetch(url)).status, 200);
  assert.equal((await fetch(url + "case.json")).status, 404);
  assert.equal((await fetch(url, { method: "POST" })).status, 405);
  const status = await new Promise(done => request(url, { headers: { host: "evil.invalid" } }, r => { r.resume(); done(r.statusCode); }).end());
  assert.equal(status, 403);
});
