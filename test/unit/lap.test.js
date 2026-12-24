// まず1周。まとめて下書きする道具でも、人の判断を書かない。弱い案と、出どころの無い数は入れない。1枚は仮説を隠さない。
import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkCase, buildCase } from "../../src/index.js";
import { createTools } from "../../src/cli/mcp.js";
import { newCase, startPage } from "../../src/cli/start.js";
import { serveCase } from "../../src/cli/serve.js";
import { connectInfo } from "../../src/cli/connect.js";
import { checkDraft } from "../../src/cli/draft.js";
import { updateFolder } from "../../src/cli/folder.js";
import { lapEnd } from "../../src/cli/guide.js";
import { putTag, readTag } from "../../src/cli/presence.js";
import { addVersion, answerAsk, applyWork, clone, judge, latest, pickOption, reviseDecisions, review, workOf } from "../../src/board/work.js";
import { loadStack } from "../../src/board/stack.js";
import { lapStep, sheetOf, sheetText, thinOf } from "../../src/board/lap.js";
import { draft, trouble } from "../lap-draft.js";

const S = loadStack(), me = { kind: "human", name: "先生" }, root = fileURLToPath(new URL("../../", import.meta.url));
async function lap(t, material = { kind: "text", text: "電話だけで受けている。先週は12件あった。" }) { const parent = await mkdtemp(join(tmpdir(), "uxw-lap-")); t.after(() => rm(parent, { recursive: true, force: true })); const dir = await newCase(parent, { trouble, ...material }), tools = createTools(dir); t.after(() => tools.close()); return { parent, dir, tools, ai: (name, args = {}) => tools.call(name, args, "試験"), disk: async () => JSON.parse(await readFile(join(dir, "case.json"), "utf8")) }; }

test("材料1つと1文から案件を置く。足りなければ置かない", async t => {
  const { parent, dir, disk } = await lap(t), c = await disk(); assert.deepEqual(c.routes, ["first-lap"]); assert.equal(c.artifacts.brief.versions[0].content.quote, trouble); assert.equal(c.artifacts.brief.versions[0].by.kind, "human"); assert.match(dir, /ux-case$/);
  assert.match(await newCase(parent, { trouble, kind: "url", url: "https://a.example/x" }), /ux-case-2$/);
  const png = "data:image/png;base64," + (await readFile(join(root, "examples/bike-shop/assets/now-pick.png"))).toString("base64"), third = await newCase(parent, { trouble, kind: "image", image: png }); assert.deepEqual((await checkCase(third)).errors, []); assert.deepEqual(await readdir(join(third, "assets")), ["material.png"]);
  const before = await readdir(parent); for (const bad of [{}, { trouble: "" , kind: "url", url: "https://a.example" }, { trouble, kind: "url", url: "javascript:1" }, { trouble, kind: "text", text: " " }, { trouble, kind: "image", image: "data:image/svg+xml;base64,AA==" }, { trouble, kind: "x" }]) await assert.rejects(newCase(parent, bad), { code: "invalid" }); assert.deepEqual(await readdir(parent), before);
});

test("AIが読む物は1回で足り、下書きは全部が仮説として入る", async t => {
  const { dir, ai, disk } = await lap(t), { value: { lap: l, tell_now: told } } = await ai("read_status"); assert.match(told, /聞くことは、多くて3つ/); assert.equal(l.turn, "AI"); assert.match(l.material.text, /電話だけ/); assert.match(l.guide, /draft_first_lap/);
  const got = await ai("draft_first_lap", draft()); assert.equal(got.error, undefined); assert.equal(got.value.questions.length, 2); assert.deepEqual((await checkCase(dir)).errors, []); await buildCase(dir);
  const c = await disk(); for (const [k, { versions }] of Object.entries(c.artifacts)) { const v = versions.at(-1); assert.ok(["Hypothesis", "Unknown"].includes(v.state), k); assert.equal(v.by.kind, "ai"); assert.equal(v.verdict, undefined); }
  assert.equal(c.artifacts.brief.versions[1].content.quote, trouble); assert.deepEqual(c.artifacts.decisions.versions[0].content.choices, { pick: {} }); assert.ok(c.artifacts.target.versions[0].content.fails.every(f => f.value === null)); assert.equal((await ai("read_status")).value.lap.turn, "人");
});

test("人の判断は書けず、人が選んだ後と、版が違うときは断る", async t => {
  const { dir, ai, disk } = await lap(t); for (const extra of [{ choices: { pick: { way: "send" } } }, { state: "Verified" }, { answer: "はい" }]) assert.match((await ai("draft_first_lap", { ...draft(), ...extra })).error, /書けません/); assert.match((await ai("draft_first_lap", draft({ base_version: 3 }))).error, /第0版/);
  assert.equal((await ai("draft_first_lap", draft())).error, undefined);
  // 選ぶ前なら、頼まれて作り直せる。答えた問いは残り、聞けるのは合わせて3つまで
  await updateFolder(dir, c => { answerAsk(S, c, "target", "q1", "迎えの直前", me); return c; });
  const more = draft({ base_version: 1 }); assert.match((await ai("draft_first_lap", { ...more, questions: [...more.questions, { ...more.questions[0], text: "三つめ" }] })).error, /あと2つ/); assert.equal((await ai("draft_first_lap", { base_version: 1, questions: [more.questions[1]] })).error, undefined); assert.deepEqual((await disk()).asks.target.map(a => !!a.answer), [true, false]);
  await updateFolder(dir, c => { reviseDecisions(S, c, pickOption("way", "send"), me); return c; }); const was = await disk(); assert.match((await ai("draft_first_lap", draft({ base_version: 2 }))).error, /もう案を選んで/); assert.deepEqual(await disk(), was);
  // 1項目ずつの口からも、比べた案の説明と決定は変わらない
  const cur = was.artifacts.decisions.versions.at(-1), put = await ai("put_artifact", { item: "decisions", base_version: cur.v, content: { view: "decisions", lap: { missed: [], options: {}, breaks: {}, checks: [] } }, basis: ["x"] }); assert.equal(put.error, undefined); const now = (await disk()).artifacts.decisions.versions.at(-1).content; assert.deepEqual(now.lap, cur.content.lap); assert.equal(now.choices.pick.way, "send");
});

test("弱い案と、出どころの無い数は入れず、直した所だけで送り直せる", async t => {
  const says = (edit, pattern, more) => { const d = draft(); edit(d); const bad = checkDraft(d, more); assert.ok(bad.some(b => pattern.test(b)), `${pattern}\n${bad.join("\n")}`); }; assert.deepEqual(checkDraft(draft()), []);
  says(d => { d.options[1].idea = d.options[0].idea + "。"; }, /考え方.*同じ/); says(d => { d.options[1].screens = d.options[0].screens; }, /画面がほとんど同じ/); says(d => { d.options[0].lose = "特になし"; }, /lose に/);
  says(d => { d.options[0].screens[0].html = "<p>絵だけ</p>"; }, /どこ|行けません/); says(d => { d.options[0].screens[0].html += '<button class="btn">押す</button>'; }, /何も起きない/); says(d => { d.options[0].screens[0].html += '<button data-go="nope">x</button>'; }, /行き先 nope/); says(d => { d.options[0].screens[0].html += '<img src="x" onerror="1">'; }, /<img> は使えません/); says(d => { d.options[0].screens[0].html += '<div onclick="x()">x</div>'; }, /onclick は使えません/);
  says(d => { d.questions[0].choices[1].breaks[0].why = "この案の土台だから。"; }, /だれに何が起きるか/);
  says(d => { d.questions[1].choices[0].text = "分からない"; }, /ほかに、選べる答えを2つ以上/);
  says(d => { d.questions[0].choices[1].breaks.push({ id: "soon", why: "受付の手が止まる" }); }, /どの案も成り立たなくなる/);
  says(d => { d.options[0].gain = "電話が30%減る"; }, /30%.*出どころ/); says(d => { d.missed[0].why = "週に12件の迷いが起きる"; }, /12件/); says(d => { d.facts[0].source = "未確認"; }, /guess/); says(d => { d.questions[0].choices.forEach(x => { x.breaks = [{ id: "send", why: "受付の手が止まる" }]; }); }, /成り立つ案が同じ/);
  const d = draft(); d.missed[0].why = "先週の12件のうちに迷いがある"; assert.deepEqual(checkDraft(d, { grounds: "先週は12件あった" }), [], "材料にある数は書ける");
  const { ai, disk } = await lap(t), weak = draft(); weak.options[0].lose = "特になし"; const { error } = await ai("draft_first_lap", weak); assert.match(error, /直した所だけ/); assert.equal((await disk()).artifacts.target, undefined);
  assert.equal((await ai("draft_first_lap", { base_version: 0, options: [{ id: "send", lose: draft().options[0].lose }] })).error, undefined);
});

test("1枚は、推測と答えの無い問いを仮説として出し、薄い順に次を勧める", async t => {
  const { dir, ai } = await lap(t); await ai("draft_first_lap", draft()); let c = (await checkCase(dir)).case; assert.equal(lapStep(c), "ask"); assert.equal(sheetOf(S, c), null); assert.equal(lapStep(c, "sheet"), "ask");
  answerAsk(S, c, "target", "q1", "迎えの直前", me); answerAsk(S, c, "target", "q2", "分からない", me); reviseDecisions(S, c, pickOption("way", "send"), me); assert.equal(lapStep(c), "sheet");
  let s = sheetOf(S, c); assert.equal(s.chosen.id, "send"); assert.equal(s.rest.length, 1); assert.equal(s.guesses[0].key, true); assert.ok(s.guesses.some(g => g.note === "頼んだ人も、まだ分からない")); assert.ok(s.guesses.some(g => /AIの下書き/.test(g.note))); assert.equal(s.against.length, 1); assert.match(sheetText(s), /## まだ仮説のこと/); assert.match(sheetText(s), /先生が見る前に着く/);
  assert.deepEqual(thinOf(S, c).list.slice(0, 2).map(x => x.key), ["evidence", "target"]);
  // 項目に「合っている」を付けても、推測は推測のまま
  c = clone(c); judge(c, "evidence", "read", "", me); judge(c, "target", "read", "", me); s = sheetOf(S, c); assert.ok(s.guesses.some(g => g.key)); assert.ok(!s.guesses.some(g => /AIの下書き/.test(g.note))); assert.equal(thinOf(S, c).list[0].key, "evidence");
  // 選んだ後に元の事実が変わったら、1枚に出す
  assert.deepEqual(s.moved, []); const later = clone(c), ev = latest(later, "evidence"); addVersion(S, later, "evidence", { content: { ...ev.content, facts: ev.content.facts.filter(f => f.kind !== "guess") }, by: me }); assert.deepEqual(sheetOf(S, later).moved, ["事実"]); assert.match(sheetText(sheetOf(S, later)), /選んだ後に、「事実」が変わった/); assert.ok(!sheetOf(S, later).guesses.some(g => g.key));
  assert.equal(review(S, { ...c, routes: ["first-lap", "redesign"] }).needed.has("flow"), true); assert.ok(latest(c, "decisions"));
});

test("頼んだ人が答えた推測は、答えとして出し、確かめたことにはしない", async t => {
  const { dir, ai } = await lap(t), d = draft(); d.questions[1].about = ["E2"]; const bad = draft(); bad.questions[1].about = ["E1"]; assert.match((await ai("draft_first_lap", bad)).error, /about の E1/); delete bad.questions[1].about; assert.ok((await ai("draft_first_lap", bad)).error);
  assert.equal((await ai("draft_first_lap", d)).error, undefined); const c = (await checkCase(dir)).case, about = () => sheetOf(S, c).guesses.find(g => /自分の電話/.test(g.text)); reviseDecisions(S, c, pickOption("way", "send"), me);
  assert.equal(about().key, true); answerAsk(S, c, "target", "q2", "分からない", me); assert.equal(about().key, true);
  c.asks.target.find(a => a.id === "q2").answer.text = "見られる"; assert.deepEqual([about().key, about().told, about().note], [undefined, true, "頼んだ人は「見られる」と答えた。現場ではまだ確かめていない"]); assert.match(sheetText(sheetOf(S, c)), /現場ではまだ確かめていない/);
  const mid = clone(c); reviseDecisions(S, mid, x => { x.pick = {}; }, me); assert.match(lapEnd(S, mid), /まだ仮説: 全部（推測のうち1件は、頼んだ人の答えがある。現場ではまだ確かめていない）/);
  assert.equal(latest(c, "evidence").content.facts[1].kind, "guess"); assert.match(thinOf(S, c).list.find(x => x.key === "evidence").why, /1件は、頼んだ人の答えだけ/); assert.match(lapEnd(S, c), /現場では確かめていない物: 1件/); assert.ok(!/まだ仮説:.*自分の電話/.test(lapEnd(S, c)));
});

test("案を選ぶと「確かめ方」の注記も変わり、取り消すと「人が選んだ」が残らない", async t => {
  const NOT_YET = "案を並べただけ。まだ選んでいない", dir = await mkdtemp(join(tmpdir(), "uxw-lap-")); t.after(() => rm(dir, { recursive: true, force: true })); await cp(join(root, "examples/pickup-change"), dir, { recursive: true });
  const c = (await checkCase(dir)).case, now = () => latest(c, "decisions"), pick = option => reviseDecisions(S, c, pickOption("way", option), me); assert.equal(now().check, NOT_YET); assert.deepEqual(now().content.choices.pick, {});
  // 下流が使っていない版は、その場で書き換わる
  const v = now().v; pick("soon"); assert.deepEqual([now().v, now().state, now().content.choices.pick.way, now().check], [v, "Verified", "soon", "人が選んだ"]);
  pick("send"); assert.equal(now().check, "人が選んだ"); pick("send"); assert.deepEqual(now().content.choices.pick, {}); assert.equal(now().check, NOT_YET);
  // 選ばずに範囲だけを変えても、選んだことにしない
  reviseDecisions(S, c, x => { x.scope.main = true; }, me); assert.equal(now().check, NOT_YET);
  // 下流が使っている版は、新しい版になる。前の版の注記は変えない
  pick("soon"); addVersion(S, c, "mock", { content: { view: "markdown", text: "画面" }, by: me, inputs: { decisions: now().v } }); pick("soon"); assert.deepEqual([now().v, now().check], [v + 1, NOT_YET]); assert.equal(c.artifacts.decisions.versions.at(-2).check, "人が選んだ");
  addVersion(S, c, "mock", { content: { view: "markdown", text: "画面" }, by: me, inputs: { decisions: now().v } }); pick("agree"); assert.deepEqual([now().v, now().check], [v + 2, "人が選んだ"]);
});

test("画面から届いた選択と取り消しも、案件の注記に出る。前の道具で残った注記は、開くだけでは変えない", async t => {
  const dir = await mkdtemp(join(tmpdir(), "uxw-lap-")), file = join(dir, "case.json"); t.after(() => rm(dir, { recursive: true, force: true })); await cp(join(root, "examples/pickup-change"), dir, { recursive: true });
  const base = (await checkCase(dir)).case, chosen = clone(base), send = (from, to) => applyWork(S, clone(from), workOf(from, to), me).case; reviseDecisions(S, chosen, pickOption("way", "soon"), me);
  const saved = send(base, chosen); assert.equal(latest(saved, "decisions").check, "人が選んだ"); assert.equal(latest(send(saved, base), "decisions").check, "案を並べただけ。まだ選んでいない");
  // 0.4.1 までの道具が残した形: 選んであるのに、注記は並べただけのまま
  const old = clone(chosen); latest(old, "decisions").check = "案を並べただけ。まだ選んでいない"; delete old.board; await writeFile(file, JSON.stringify(old, null, 1)); const before = await readFile(file, "utf8");
  const opened = await checkCase(dir); assert.deepEqual(opened.errors, []); const text = sheetText(sheetOf(S, opened.case)); assert.match(text, /選んだ案: 着く前に知らせる/); assert.ok(!text.includes("まだ選んでいない")); await buildCase(dir); const s = await serveCase(dir, 0); await fetch(s.url); await s.close(); assert.equal(await readFile(file, "utf8"), before);
  reviseDecisions(S, opened.case, pickOption("way", "send"), me); assert.equal(latest(opened.case, "decisions").check, "人が選んだ");
});

test("つなぎ方は1行で、AIがいる間だけ札が出る。画面が開いていれば同じURLを返す", async t => {
  const { dir, tools, ai } = await lap(t), info = connectInfo("/tmp/a b/it's", { lap: true }); for (const x of info.tools) assert.ok(!x.line.includes("\n")); assert.match(info.tools[0].line, /^claude mcp add it-s -- .* mcp '\/tmp\/a b\/it'\\''s' && claude$/); assert.ok(JSON.parse(info.tools[2].line).mcpServers["it-s"]);
  assert.equal(await readTag(dir, "ai"), null); await tools.hello("claude-code"); assert.equal((await readTag(dir, "ai")).client, "Claude Code"); await ai("read_status"); await ai("read_status"); assert.equal((await readTag(dir, "ai")).doing, "draft"); await ai("draft_first_lap", draft()); assert.equal((await readTag(dir, "ai")).doing, "");
  const { url, close } = await serveCase(dir, 0); assert.equal((await ai("open_screen")).value.url, url); await close(); assert.equal(await readTag(dir, "screen"), null); await tools.close(); assert.equal(await readTag(dir, "ai"), null);
  await putTag(join(dir, "nope"), "ai", {}); // 書けなくても止まらない
});

test("入口は、合い言葉の無い頼みを断り、見本は配布物を汚さず写しで開く", async t => {
  const parent = await mkdtemp(join(tmpdir(), "uxw-start-")), s = await startPage(parent, 0); t.after(() => rm(parent, { recursive: true })); t.after(() => s.close());
  const html = await (await fetch(s.url)).text(), { token } = JSON.parse(/id="config">(.*?)<\/script>/s.exec(html)[1]), origin = s.url.slice(0, -1), post = (path, body, headers) => fetch(origin + path, { method: "POST", headers: { "content-type": "application/json", origin, "x-uxw-token": token, ...headers }, body: JSON.stringify(body) });
  assert.equal((await post("/api/sample", { which: "lap" }, { "x-uxw-token": "x" })).status, 403); assert.equal((await post("/api/sample", { which: "lap" }, { origin: "https://evil.example" })).status, 403); assert.equal((await post("/api/sample", { which: "../.." })).status, 400); assert.equal((await post("/api/open", { name: "../x" })).status, 400);
  const { url } = await (await post("/api/sample", { which: "lap" })).json(); assert.equal((await fetch(url)).status, 200); assert.equal((await (await post("/api/sample", { which: "lap" })).json()).url, url); assert.deepEqual(await readdir(parent), []); assert.ok(!(await readdir(join(root, "examples/pickup-change"))).some(f => f.startsWith(".uxw")));
  assert.equal((await post("/api/new", { trouble, kind: "url", url: "https://a.example" })).status, 200); assert.deepEqual(await readdir(parent), ["ux-case"]); assert.match(await (await fetch(s.url)).text(), /"name":"ux-case"/);
});

test("会話の案内は、画面と同じ段階の名前と番号で、仮説と確かめた物を分けて言う", async t => {
  const parent = await mkdtemp(join(tmpdir(), "uxw-say-")); t.after(() => rm(parent, { recursive: true, force: true })); const dir = join(parent, "talk"), names = S.phases.map((p, i) => `${i + 1} ${p.name}`), made = [], link = () => { const x = createTools(dir); made.push(x); return async (name, args = {}) => x.call(name, args, "試験"); }; t.after(() => Promise.all(made.map(x => x.close())));
  // 案件がまだ無くても、始める前の案内が出る。困りごとをもらうまでは作らない
  let ai = link(); const first = (await ai("read_status")).value; for (const n of names) assert.ok(first.tell_now.includes(n), n); assert.match(first.tell_now, /材料1つ/); assert.match(first.tell_after_material, /1段目「現場を知る」.*聞くことは、多くて3つ/s); assert.match((await ai("draft_first_lap", draft())).error, /困りごと1文/); assert.deepEqual(await readdir(parent), []);
  const got = await ai("draft_first_lap", { base_version: 0, start: { trouble, text: "変更は電話だけで受けている" } }); assert.equal(got.error, undefined); assert.match(got.value.screen, /^http:\/\/127\.0\.0\.1:/); assert.match(got.value.tell_now, /まだ仮説: 全部/); assert.ok(got.value.tell_now.split("\n").length <= 3);
  const c = (await checkCase(dir)).case; assert.deepEqual([c.artifacts.brief.versions[0].by.kind, c.artifacts.brief.versions[0].state], ["ai", "Hypothesis"]);
  // 同じつながりでは全体の案内を繰り返さない。つなぎ直したら、道のりといまの場所から
  assert.ok(!(await ai("read_status")).value.tell_now.includes(names[5])); ai = link(); const again = (await ai("read_status")).value.tell_now; assert.match(again, /^続きから。いま: まず1周の 4つのうち2つ目「答える」/); for (const n of names) assert.ok(again.includes(n), n);
  // 深める所まで来たら、段階の始めと終わりだけ言う
  await updateFolder(dir, x => { reviseDecisions(S, x, pickOption("way", "send"), me); x.routes = ["first-lap", "redesign"]; return x; }); ai = link(); const back = (await ai("read_status")).value; assert.ok(back.next && !back.phases, "再開の最初は、案内だけ"); assert.ok((await ai("read_status")).value.phases); let say = back.tell_now; assert.match(say, /1 現場を知る（仮説3・まだ2）/); assert.match(say, /1段目「現場を知る」でできた物/); assert.ok(!/確認済み/.test(say));
  await updateFolder(dir, x => { for (const k of ["brief", "evidence", "surface"]) judge(x, k, "read", "", me); return x; }); ai = link(); say = (await ai("read_status")).value.tell_now; assert.match(say, /1 現場を知る（確認済み3・まだ2）/); assert.match(say, /いま1段目「現場を知る」。これから、/);
  // 段階の途中では黙り、切れ目で言う
  const put = async item => (await ai("put_artifact", { item, base_version: 0, content: { view: "markdown", text: "先生" }, basis: ["メモ"] })).value; assert.equal((await put("context")).tell_now === undefined || /確認済み/.test((await put("states")).tell_now), true);
});
