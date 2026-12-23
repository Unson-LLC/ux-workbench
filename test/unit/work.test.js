// いまの形の案件。検査、組み立て、作業の保存と読み戻し、0.1 からの移し替え、依頼文と取り込み。
import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkCase, buildCase, validateWork, validateDecisions } from "../../src/index.js";
import { checkWorkbench } from "../../src/cli/check.js";
import { fenceCss } from "../../src/cli/build.js";
import { loadStack } from "../../src/board/stack.js";
import { addVersion, applyWork, checkArtifacts, clone, decisionsOf, impactOf, judge, keepAsIs, latest, noteDecisions, giveReason, pickOption, readResult, requestText, review, reviseDecisions, workOf, MAX_WORK_BYTES } from "../../src/board/work.js";
import { drawContent, drawMicro, hasView } from "../../src/board/views.js";
import { legacyCase } from "../legacy.js";

const root = fileURLToPath(new URL("../../", import.meta.url)), S = loadStack(), me = { kind: "human", name: "店主" };
const shop = async () => (await checkCase(join(root, "examples/bike-shop"))).case;
const cli = (...args) => spawnSync(process.execPath, [join(root, "bin/ux-workbench.js"), ...args], { encoding: "utf8" });
async function temp(t) { const dir = await mkdtemp(join(tmpdir(), "uxw-")); t.after(() => rm(dir, { recursive: true })); return dir; }
const change = base => { const c = clone(base); addVersion(S, c, "evidence", { content: { view: "markdown", text: "# 直した" }, by: me, state: "Valid" }); return c; };

test("UX Stack は、同梱したスキルだけから読む", async () => {
  assert.equal(Object.keys(S.stack.skills).length, 19); assert.deepEqual(Object.keys(S.stack.playbooks).slice(0, 2), ["first-lap", "discover"]); assert.equal(Object.keys(S.stack.playbooks).length, 13);
  for (const k of Object.keys(S.stack.skills)) assert.ok(S.contracts[k].title.startsWith("ux-" + k) && S.contracts[k].body.length > 60, k);
  for (const k of S.keys) assert.ok(S.labels.outputs[k], `${k} の日本語の名前がない`);
  for (const k of [...Object.keys(S.stack.skills).map(x => S.stack.skills[x].output), "brief", "surface", "decisions", "content"]) { assert.ok(hasView(S.shapes[k]?.view), `${k} の形の見本がない`); }
  const ctx = { small: false, edit: false, asset: () => null, wide: () => false, gaps: () => [], story: () => null, trusted: () => false, questions: () => null };
  for (const [k, shape] of Object.entries(S.shapes)) { assert.doesNotMatch(drawContent(shape, ctx), /描けません/, k); drawMicro(shape, ctx); }
});

test("case.json の誤りを見つける", async () => {
  const good = JSON.parse(await readFile(join(root, "examples/bike-shop/case.json"), "utf8")), board = JSON.parse(await readFile(join(root, "examples/bike-shop/board.json"), "utf8")), assets = await readdir(join(root, "examples/bike-shop/assets"));
  const run = d => checkWorkbench(S, d, { assets, board }).errors, v = (d, k) => d.artifacts[k].versions[0];
  assert.deepEqual(run(good), []);
  for (const [edit, want] of [
    [d => { delete d.title; }, /title がありません/], [d => { d.more = 1; }, /知らない項目 more/], [d => { d.routes = ["nope"]; }, /経路を1つ以上/], [d => { delete d.extraReason; }, /理由が要ります/],
    [d => { d.artifacts.nope = d.artifacts.brief; }, /nope: UX Stack の成果にありません/], [d => { v(d, "brief").state = "Stale"; }, /Stale は書かず/], [d => { v(d, "context").state = "Verified"; }, /人が実物で確かめるまで/],
    [d => { v(d, "context").verdict = { verdict: "read", why: "", at: "2026-12-20", by: { kind: "ai", name: "AI" } }; }, /判断できるのは人だけ/], [d => { v(d, "context").inputs = { evidence: 7 }; }, /第7版はありません/],
    [d => { v(d, "brief").content.view = "nope"; }, /nope という見せ方はありません/], [d => { v(d, "evidence").content.facts[3].image = "nope.png"; }, /assets\/nope\.png がありません/], [d => { v(d, "brief").content.quote = "TODO"; }, /書きかけ/],
    [d => { v(d, "brief").by = "店主"; }, /kind（human/], [d => { v(d, "brief").at = "きのう"; }, /YYYY-MM-DD/], [d => { d.artifacts.mock.versions[1].v = 1; }, /前の版より大きい/], [d => { delete d.artifacts.decisions; }, /「決めたこと」が要ります/]
  ]) { const d = clone(good); edit(d); assert.ok(run(d).some(e => want.test(e)), `${want}\n${run(d).join("\n")}`); }
  assert.match(checkWorkbench(S, good, { assets }).errors.join(), /board\.json が要ります/);
  for (const d of [null, [], {}, { artifacts: 1 }, { artifacts: { brief: { versions: [null] } } }]) assert.ok(run(d).length);
});

test("見本: 次は人の番で、見落としが決まった数だけ出る", async () => {
  const c = await shop(), r = review(S, c);
  assert.deepEqual([r.next.key, r.next.who], ["target", "human"]);
  assert.equal(r.checks.all.length, 10);
  assert.ok(r.checks.all.every(g => r.info[g.at.artifact].cur));
});

test("上流を変えると下流が古くなり、このまま使えるとすれば戻る。使う物と使わない物を分けて返す", async () => {
  const c = await shop(), hits = impactOf(S, c, "evidence"), next = change(c), r = review(S, next), stale = Object.values(r.info).filter(i => i.state === "Stale").map(i => i.key);
  assert.deepEqual(new Set(stale), new Set(hits.map(h => h.key)));
  assert.equal(stale.filter(k => r.needed.has(k)).length, hits.filter(h => h.needed).length);
  keepAsIs(next, "context"); assert.equal(review(S, next).info.context.state, "Valid");
  judge(next, "brief", "wrong", "違う", me); assert.equal(review(S, next).info.target.state, "Stale");
});

test("決定を変えると新しい版になり、メモや依頼では下流が古くならない", async () => {
  const c = await shop();
  noteDecisions(c, x => { x.memo["pick.week"] = "字を大きく"; x.ask.pick = "祝日も見たい"; });
  assert.equal(latest(c, "decisions").v, 1); assert.equal(review(S, c).info.mock.state, "Hypothesis");
  reviseDecisions(S, c, pickOption("pick", "near"), me);
  assert.deepEqual([latest(c, "decisions").v, decisionsOf(c).pick.pick, decisionsOf(c).memo["pick.week"]], [2, "near", "字を大きく"]);
  assert.equal(review(S, c).info.mock.state, "Stale");
  reviseDecisions(S, c, pickOption("pick", "near"), me); assert.equal(review(S, c).info.decisions.undecided, 1);
  assert.ok(validateDecisions(decisionsOf(c), { caseData: c.board }).ok, "画面案の判断は、いつでも 0.1 の形で取り出せる");
});

test("依頼文に、手順、足りない物、返す形、選んだ案の名前が入る。戻った物は仮説で入る", async () => {
  const c = await shop(), r = review(S, c), text = requestText(S, c, r, "mock");
  for (const want of ["ux-render", "## 手順", "## 足りないもの", "## 完了条件", "uxw.result/1", "決定: B 週の表から選ぶ", "流れ（flow）第1版"]) assert.ok(text.includes(want), want);
  const empty = { ...c, board: undefined, artifacts: {}, extra: {} }; assert.match(requestText(S, empty, review(S, empty), "evidence"), /"view": "facts"/, "何も無くても、返す形が分かる");
  const got = readResult(S, '返します。\n```json\n{"artifact":"context","state":"Verified","content":{"view":"roles","roles":[]},"inputs":{"evidence":1,"nope":2},"basis":["x",1]}\n```');
  assert.deepEqual([got.key, got.state, got.inputs, got.basis], ["context", undefined, { evidence: 1 }, ["x"]]);
  assert.match(readResult(S, '{"artifact":"nope"}').error, /ありません/); assert.match(readResult(S, "{").error, /読めません/); assert.match(readResult(S, " ").error, /空/);
  assert.deepEqual(readResult(S, "# 文", "cause"), { key: "cause", content: { view: "markdown", text: "# 文" } });
});

test("作業は違いだけを持ち、重ねると元に戻る。案件の側が進んだ物は上書きしない", async () => {
  const base = await shop(), mine = change(base); mine.memo.states = "メモ"; mine.routes = ["redesign"];
  const work = workOf(base, mine);
  assert.deepEqual([Object.keys(work.artifacts), work.memo, work.routes], [["evidence"], { states: "メモ" }, ["redesign"]]);
  assert.ok(validateWork(work, { caseId: "bike-shop" }).ok);
  assert.deepEqual(applyWork(S, base, JSON.parse(JSON.stringify(work))), { case: mine, left: null });
  assert.deepEqual(applyWork(S, mine, work).left, null, "案件に入れた後でも、同じ作業は食い違わない");
  const judged = clone(base); judge(judged, "states", "read", "合っている", me);
  assert.equal(latest(applyWork(S, base, workOf(base, judged)).case, "states").state, "Valid", "同じ版への判断も残る");
  const ahead = clone(base); addVersion(S, ahead, "evidence", { content: { view: "markdown", text: "# 別の直し" }, by: me, state: "Valid" });
  const got = applyWork(S, ahead, work);
  assert.deepEqual(Object.keys(got.left), ["evidence"]); assert.equal(latest(got.case, "evidence").content.text, "# 別の直し"); assert.equal(got.case.memo.states, "メモ");
});

test("validateWork は、違う案件、知らない形、大きすぎる物を断る", async () => {
  const base = await shop(), work = workOf(base, change(base)), bad = edit => { const w = clone(work); edit(w); return validateWork(w, { caseId: "bike-shop" }); };
  for (const edit of [w => { w.caseId = "x"; }, w => { w.schema = "x"; }, w => { w.more = 1; }, w => { w.routes = ["constructor"]; }, w => { w.memo = { a: 1 }; }, w => { w.artifacts.x = 1; }, w => { w.artifacts.evidence.versions[1].by.name = 3; }, w => { w.artifacts.evidence.versions[1].more = 1; }, w => { w.memo.a = "あ".repeat(MAX_WORK_BYTES / 3); }]) assert.equal(bad(edit).ok, false, String(edit));
  for (const v of [null, [], 1, {}]) assert.equal(validateWork(v).ok, false);
});

test("0.1 の案件と判断を、いまの形に移せる", async t => {
  const dir = await temp(t), old = await legacyCase("examples/bike-shop"), to = join(dir, "new"), file = join(dir, "d.json"); t.after(() => rm(old, { recursive: true }));
  await writeFile(file, JSON.stringify({ schema: "uxw.decisions/1", caseId: "bike-shop", caseVersion: "1", pick: { who: "mix", gone: "x" }, no: { "who.auto": true }, memo: { "who.mix": "よい" }, ask: { pick: "ほかも" }, fact: { pass: true }, scope: { reply: true } }));
  const done = cli("upgrade", old, to, "--decisions", file); assert.equal(done.status, 0, done.stderr); assert.match(done.stderr, /1件外しました/);
  const { errors, case: c } = await checkCase(to); assert.deepEqual(errors, []);
  assert.deepEqual(decisionsOf(c), { schema: "uxw.decisions/1", caseId: "bike-shop", caseVersion: "1", pick: { who: "mix" }, no: { "who.auto": true }, memo: { "who.mix": "よい" }, ask: { pick: "ほかも" }, fact: { pass: true }, scope: { reply: true } });
  assert.deepEqual(latest(c, "evidence").content.facts.map(f => f.kind), ["record", "record", "guess", "guess"]);
  assert.equal(review(S, c).info.evidence.state, "Hypothesis", "移しただけの物を、確かめた物にしない");
  assert.equal(await readFile(join(to, "board.json"), "utf8"), await readFile(join(old, "case.json"), "utf8"));
  assert.equal(cli("upgrade", old, to).status, 1, "中身のあるフォルダには書かない"); assert.equal(cli("upgrade", to, join(dir, "again")).status, 1);
});

test("CLI: 画面で書き出した変更をフォルダへ戻せる。スキルは上書きしない", async t => {
  const dir = await temp(t), mine = join(dir, "shop"), file = join(dir, "work.json"); await cp(join(root, "examples/bike-shop"), mine, { recursive: true });
  const base = await shop(); await writeFile(file, JSON.stringify(workOf(base, change(base))));
  assert.equal(cli("import", file, mine).status, 0); assert.equal(latest((await checkCase(mine)).case, "evidence").v, 2);
  assert.equal(cli("import", file, mine).status, 0, "2回入れても同じ"); assert.equal(latest((await checkCase(mine)).case, "evidence").v, 2);
  await writeFile(file, "{}"); assert.equal(cli("import", file, mine).status, 1);
  const to = join(dir, "skills"); assert.equal(cli("skills", to).status, 0); assert.equal((await readdir(to)).length, 21); assert.equal(cli("skills", to).status, 1);
  assert.equal(spawnSync("python3", ["-I", join(to, "ux-mode/scripts/check.py")]).status, 0, "写した先でも、そのまま動く");
  assert.equal(cli("import", file).status, 2);
});

test("組み立てたHTML: スクリプトはハッシュで限り、道具のCSSは題材の画面に効かない", async t => {
  const dir = await temp(t); await cp(join(root, "examples/bike-shop"), dir, { recursive: true });
  const d = JSON.parse(await readFile(join(dir, "case.json"), "utf8")); d.title = "</title><script>alert(1)</script>$&";
  d.artifacts.cause = { versions: [{ v: 1, at: "2026-12-20", by: { kind: "ai", name: "AI" }, state: "Hypothesis", content: { view: "html", file: "page.html" } }] };
  await writeFile(join(dir, "case.json"), JSON.stringify(d)); await writeFile(join(dir, "assets/page.html"), "<!DOCTYPE html><p id=x></p><script>x.textContent = 1</script>");
  const { html } = await buildCase(dir);
  assert.equal(html.match(/<script[ >]/g).length, 5); assert.equal(html.match(/<\/script>/g).length, 5);
  const csp = /content="(default-src[^"]+)"/.exec(html)[1]; assert.match(csp, /^default-src 'none'; script-src( 'sha256-[^']+'){3}; style-src 'unsafe-inline'; img-src data: blob:;/); assert.doesNotMatch(csp, /script-src[^;]*unsafe/);
  const css = fenceCss("*{a:b}/* fence */.a,.b::before{c:d}@media(max-width:9px){.c:not(.d,.e){e:f}}@keyframes k{from{g:h}}"), F = ":where(:not(.screen *,.card *))";
  assert.equal(css, `*{a:b}.a${F},.b${F}::before{c:d}@media(max-width:9px){.c:not(.d,.e)${F}{e:f}}@keyframes k{from{g:h}}`);
});

test("関わる人の id は省ける。あれば、形と重なりを確かめる", async () => {
  const c = await shop(), set = ids => { const x = clone(c.artifacts); latest({ artifacts: x }, "context").content.roles.forEach((r, i) => { if (ids[i] !== undefined) r.id = ids[i]; }); return checkArtifacts(S, x); };
  for (const ids of [[], ["R-1"], ["R-1", "R-2", "R-3"]]) assert.deepEqual(set(ids), []);
  assert.match(set(["R-1", "R-1"]).join(), /重複/);
  for (const id of ["", 1, "1a", "a b", null, "a".repeat(41)]) assert.match(set([id]).join(), /英字で始まる/, String(id));
});

test("選んだ理由は省ける。古い判断はそのまま開け、選び直すと理由は消える", async () => {
  const c = await shop(), old = clone(decisionsOf(c)), ok = d => validateDecisions(d, { caseData: c.board }).ok;
  assert.ok(!("why" in old)); assert.ok(ok(old)); assert.deepEqual(applyWork(S, c, old).case, c, "理由の無い判断を重ねても、何も変わらない");
  noteDecisions(c, giveReason("pick", "電話の手間を減らす")); assert.equal(decisionsOf(c).why.pick, "電話の手間を減らす"); assert.ok(ok(decisionsOf(c)));
  assert.match(requestText(S, c, review(S, c), "mock"), /理由: 電話の手間を減らす/);
  assert.equal(decisionsOf(applyWork(S, await shop(), decisionsOf(c)).case).why.pick, "電話の手間を減らす", "読み戻しても残る");
  for (const why of [null, { pick: 1 }, { nope: "x" }, { pick: "あ".repeat(201) }]) assert.ok(!ok({ ...old, why }), JSON.stringify(why).slice(0, 30));
  noteDecisions(c, giveReason("pick", "")); assert.deepEqual(decisionsOf(c), old);
  noteDecisions(c, giveReason("pick", "x")); reviseDecisions(S, c, pickOption("pick", "near"), me); assert.ok(!("why" in decisionsOf(c)));
});
