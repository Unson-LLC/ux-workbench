// AIの口（MCP）と、手元の serve の書き込み口。人の判断を書けないこと、上書きしないこと、外へ出ないこと。
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { cp, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { TOOLS, createSession, createTools } from "../../src/cli/mcp.js";
import { serveCase } from "../../src/cli/serve.js";
import { checkCase, validateWork } from "../../src/index.js";
import { addAsks, addVersion, answerAsk, applyWork, asksOf, checkAsks, clone, freshAnswers, judge, latest, needsOf, rebase, review, roadOf, workOf } from "../../src/board/work.js";
import { loadStack } from "../../src/board/stack.js";
import { drawContent } from "../../src/board/views.js";
import { blankCase, legacyCase } from "../legacy.js";

const root = fileURLToPath(new URL("../../", import.meta.url)), S = loadStack(), me = { kind: "human", name: "店主" };
async function shop(t) { const dir = await mkdtemp(join(tmpdir(), "uxw-mcp-")); t.after(() => rm(dir, { recursive: true })); await cp(join(root, "examples/bike-shop"), dir, { recursive: true }); return dir; }
const disk = async dir => JSON.parse(await readFile(join(dir, "case.json"), "utf8"));
const target = (more = {}) => ({ item: "target", base_version: 1, content: { view: "target", who: "お客さん", outcome: "自分で変えられる", keeps: ["電話も受ける"], fails: [{ text: "電話", value: null }] }, basis: ["聞き取り"], ...more });

test("段階は、UX Stack の全部の成果を1回ずつ持ち、依存の順と矛盾しない", () => {
  assert.ok(S.phases.length >= 5 && S.phases.length <= 7);
  for (const [k, b] of Object.entries(S.stack.playbooks)) assert.ok(S.route(k) !== b.intent && S.route(k).length <= 12, `${k} に、画面に出す短い名前がない`);
  const all = S.phases.flatMap(p => p.keys); assert.deepEqual([...all].sort(), [...S.keys].sort());
  for (const { output, requires } of Object.values(S.stack.skills)) for (const a of requires) assert.ok(S.phaseOf(a) <= S.phaseOf(output), `${a} が ${output} より後の段階にある`);
  for (const p of S.phases) for (const [i, k] of p.keys.entries()) for (const a of S.made(k) ? S.skill(k).requires : []) if (S.phaseOf(a) === S.phaseOf(k)) assert.ok(p.keys.indexOf(a) < i, `${p.name} の中で、${a} が ${k} より後にある`);
  for (const k of S.keys) {
    const { why, how, needs } = S.item(k); assert.ok(why.endsWith("。") && why.split("。").length === 2, `${k} の「何のために」は1文`); assert.ok(needs.length, k); if (!S.made(k)) assert.ok(how, `${k} の作り方がない`);
    const html = drawContent(S.samples.items[k], { small: true, edit: false, asset: n => S.samples.assets[n], wide: () => false, trusted: () => false, questions: () => null, gaps: () => [], story: () => null }); assert.ok(html.length > 60 && !/画像が無い|描けません|undefined/.test(html), `${k} の見本`);
  }
});

test("道のりは、どの進め方でも、次の1つがいまの段階にあり、済みと残りの数が合う", async t => {
  const base = { schema: "uxw.case/2", id: "x", version: "1", title: "x", extra: {}, memo: {}, asks: {}, artifacts: {} };
  for (const route of Object.keys(S.stack.playbooks)) {
    const c = { ...clone(base), routes: [route] };
    // 何も無い所から、出された番のとおりに進めると、終わりまで行ける
    for (let i = 0; ; i++) {
      const r = review(S, c), road = roadOf(S, r); assert.equal(road.reduce((a, p) => a + p.keys.length, 0), r.needed.size, route);
      if (!r.next) { assert.ok(road.every(p => p.state === "done"), route); break; }
      const now = road.find(p => p.state === "now"); assert.ok(now.keys.includes(r.next.key)); assert.ok(road.slice(0, road.indexOf(now)).every(p => p.state === "done"), `${route}: 手前の段階が残っている`); assert.ok(i < 200, `${route} が終わらない（${r.next.key} ${r.next.act}）`);
      const { key, act } = r.next;
      if (act === "answer") asksOf(S, c, key).filter(a => !a.answer).forEach(a => answerAsk(S, c, key, a.id, "答え", me)); else if (r.next.who === "ai") addVersion(S, c, key, { content: { view: "markdown", text: "x" }, by: { kind: "ai", name: "AI" }, basis: ["x"] }); else judge(c, key, "read", "", me);
    }
  }
  const c = (await checkCase(await shop(t))).case, r = review(S, c);
  assert.deepEqual(needsOf(S, c, r, "context").filter(x => x.source === "human").map(x => [x.text, x.miss]), [["恐れていること", 2]]);
});

test("問いと答え: 人だけが答えられ、次の版ができるまで「まだ入っていない」", async t => {
  const c = (await checkCase(await shop(t))).case; addAsks(c, "target", [{ text: "一" }, { text: "一" }, { text: "二", choices: ["a", "b"] }], { kind: "ai", name: "AI" }); assert.deepEqual(c.asks.target.map(a => a.id), ["q1", "q2"]); assert.equal(review(S, c).next.act, "answer");
  c.asks.target.forEach(a => answerAsk(S, c, "target", a.id, "はい", me)); assert.equal(review(S, c).info.target.step.act, "use"); assert.equal(freshAnswers(c, "target").length, 2);
  addVersion(S, c, "target", { content: clone(latest(c, "target").content), by: { kind: "ai", name: "AI" } }); assert.equal(freshAnswers(c, "target").length, 0); assert.equal(review(S, c).info.target.step.act, "confirm");
  assert.deepEqual(checkAsks(S, c.asks), []);
  for (const edit of [a => { a.answer.by.kind = "ai"; }, a => { a.text = "あ".repeat(121); }, a => { a.id = "Q 1"; }, a => { a.x = 1; }, a => { a.choices = ["1つだけ"]; }]) { const x = clone(c.asks); edit(x.target[0]); assert.equal(checkAsks(S, x).length, 1, String(edit)); }
  // 埋め込み先へは、問いが変わったときだけ、違いに入る
  const base = (await checkCase(join(root, "examples/bike-shop"))).case, work = workOf(base, { ...clone(base), asks: c.asks }); assert.ok(validateWork(work, { caseId: base.id }).ok); assert.deepEqual(applyWork(S, base, work).case.asks.target, c.asks.target); assert.ok(!("asks" in workOf(base, clone(base))) && !("removed" in workOf(base, clone(base))));
});

test("載せ替え: 別々の変更は両方残り、同じ成果物ならフォルダの側を残して、外した物を返す", async () => {
  const base = (await checkCase(join(root, "examples/bike-shop"))).case, mine = clone(base), theirs = clone(base), v = k => ({ content: { view: "markdown", text: k }, by: me });
  mine.memo.states = "私"; judge(mine, "work", "read", "", me); addVersion(S, mine, "cause", v("新しい")); answerAsk(S, mine, "authority", "q1", "よい", me); addVersion(S, theirs, "target", v("AI")); theirs.memo.rules = "AI"; addAsks(theirs, "ia", [{ text: "入口は" }], { kind: "ai", name: "AI" });
  const { case: c, left } = rebase(base, mine, theirs); assert.equal(left, null); assert.deepEqual(c.memo, { states: "私", rules: "AI" }); assert.equal(latest(c, "work").state, "Valid"); assert.equal(latest(c, "target").v, 2); assert.ok(latest(c, "cause")); assert.equal(c.asks.authority[0].answer.text, "よい"); assert.equal(c.asks.ia.length, 1);
  judge(mine, "target", "read", "", me); const clash = rebase(base, mine, theirs); assert.deepEqual(Object.keys(clash.left), ["target"]); assert.equal(latest(clash.case, "target").v, 2); assert.equal(latest(clash.case, "target").verdict, undefined);
  // 元に戻す: 入れた成果物と答えが、無かったことになる
  const undone = rebase(mine, base, mine).case; assert.ok(!undone.artifacts.cause); assert.equal(undone.asks.authority[0].answer, undefined); assert.deepEqual(undone.memo, {});
});

test("AIが入れた物は必ず仮説で、人の確認、決定、理由、答えは書けない", async t => {
  const dir = await shop(t), tools = createTools(dir), was = await readFile(join(dir, "case.json"), "utf8"), refused = async (name, args, say) => { const { error } = await tools.call(name, args, "x"); assert.match(error ?? "通った", say); assert.equal(await readFile(join(dir, "case.json"), "utf8"), was, "断ったら、何も書かない"); };
  for (const more of [{ state: "Verified" }, { verdict: { verdict: "proved" } }, { by: { kind: "human", name: "店主" } }]) await refused("put_artifact", target(more), /書けません。人の確認、決定、理由は/);
  await refused("ask_human", { item: "target", questions: [{ text: "よいですか", answer: "はい" }] }, /書けません/);
  const d = (await disk(dir)).artifacts.decisions.versions[0].content, put = content => ({ item: "decisions", base_version: 1, content, basis: ["x"] });
  await refused("put_artifact", put({ ...d, choices: { ...d.choices, pick: { ...d.choices.pick, pick: "near" } } }), /choices/); await refused("put_artifact", put({ ...d, choices: { ...d.choices, why: { pick: "AIが考えた理由" } } }), /choices/);
  const forged = clone(d); forged.ledger.decisions.find(x => x.status === "dropped").approval = "本人の答え"; delete forged.choices; await refused("put_artifact", put(forged), /approval/);
  const { choices, ...rest } = d; const made = await tools.call("put_artifact", put(rest), "x"); assert.equal(made.error, undefined);
  const v = (await disk(dir)).artifacts.decisions.versions.at(-1); assert.deepEqual([v.v, v.state, v.by, v.verdict, v.content.choices], [2, "Hypothesis", { kind: "ai", name: "AI（x）" }, undefined, choices], "人の決定は、そのまま引き継ぐ");
  assert.deepEqual(TOOLS.map(x => x.name), ["read_status", "read_artifact", "put_artifact", "ask_human", "draft_first_lap", "open_screen"]);
});

test("版の衝突、形の誤り、知らない項目は、何も書かずに断る。同時に書いても1つずつ", async t => {
  const dir = await shop(t), tools = createTools(dir), was = await readFile(join(dir, "case.json"), "utf8"), refused = async (args, say) => { const { error } = await tools.call("put_artifact", args, "x"); assert.match(error ?? "通った", say); assert.equal(await readFile(join(dir, "case.json"), "utf8"), was); };
  await refused(target({ base_version: 0 }), /いま第1版です/); await refused(target({ inputs: { brief: 9 } }), /もとにした「依頼」は、いま第1版/); await refused(target({ inputs: { nope: 1 } }), /という成果はありません/); await refused(target({ item: "../x" }), /という項目はありません/);
  await refused(target({ content: { view: "gallery", images: [{ asset: "../../secret.png", caption: "x" }] } }), /assets\/.* がありません/); await refused(target({ content: { view: "nope" } }), /content\.view/); await refused(target({ content: { view: "markdown", text: "TODO" } }), /書きかけ/); await refused(target({ basis: [] }), /basis/);
  const both = await Promise.all([createTools(dir), createTools(dir)].map((x, i) => x.call("put_artifact", target({ basis: ["同時" + i] }), "x"))); assert.deepEqual(both.map(x => !!x.error).sort(), [false, true], "片方だけが入る"); assert.equal((await disk(dir)).artifacts.target.versions.length, 2);
  const many = await Promise.all(["work", "ia", "flow", "rules"].map(item => createTools(dir).call("ask_human", { item, questions: [{ text: "1つ目" }] }, "x"))); assert.ok(many.every(x => !x.error)); assert.equal(Object.keys((await disk(dir)).asks).length, 5, "別の項目への書き込みは、どれも消えない");
  assert.match((await tools.call("ask_human", { item: "cause", questions: [{ text: "x" }] }, "x")).error, /使わない項目/); assert.deepEqual((await readdir(dir)).filter(n => /lock|tmp/.test(n)), []);
});

test("案件フォルダの外を指すつなぎは、読みも書きもしない", async t => {
  const dir = await shop(t), out = await mkdtemp(join(tmpdir(), "uxw-out-")); t.after(() => rm(out, { recursive: true })); await writeFile(join(out, "secret.png"), "秘密"); await symlink(join(out, "secret.png"), join(dir, "assets/leak.png"));
  for (const [name, args] of [["read_status", {}], ["put_artifact", target()]]) assert.match((await createTools(dir).call(name, args, "x")).error, /外を指しています/);
  assert.match((await createTools(join(out, "none")).call("put_artifact", target(), "x")).error, /init で置いて/); assert.match((await createTools(await legacyCase("examples/bike-shop")).call("read_status", {}, "x")).error, /upgrade/);
});

test("MCP: 新旧の始め方に答え、標準出力には約束の文だけを出し、入力が閉じると終わる", async () => {
  const meta = (v = "2026-07-28") => ({ _meta: { "io.modelcontextprotocol/protocolVersion": v, "io.modelcontextprotocol/clientCapabilities": {}, "io.modelcontextprotocol/clientInfo": { name: "Some Client!", version: "1" } } });
  const say = createSession({ call: async (name, args, client) => ({ value: { name, client } }) }, { name: "ux-workbench", version: "0" }), ask = (method, params, id = 1) => say({ jsonrpc: "2.0", id, method, params });
  const found = (await ask("server/discover", meta())).result; assert.deepEqual([found.resultType, found.supportedVersions, found.cacheScope, typeof found.ttlMs], ["complete", ["2026-07-28"], "public", "number"]);
  assert.deepEqual((await ask("tools/list", meta("1900-01-01"))).error, { code: -32022, message: "Unsupported protocol version", data: { supported: ["2026-07-28"], requested: "1900-01-01" } });
  const list = (await ask("tools/list", meta())).result; assert.equal(list.tools.length, 6); assert.equal(list.resultType, "complete"); assert.match((await ask("tools/call", { name: "read_status", ...meta() })).result.content[0].text, /Some Client!/);
  assert.equal((await ask("initialize", { protocolVersion: "2099-01-01" })).result.protocolVersion, "2025-11-25"); assert.equal((await ask("initialize", { protocolVersion: "2025-06-18", clientInfo: { name: "old" } })).result.protocolVersion, "2025-06-18");
  const old = (await ask("tools/call", { name: "read_status", arguments: {} })).result; assert.ok(!("resultType" in old)); assert.match(old.content[0].text, /old/); assert.equal((await ask("nope", {})).error.code, -32601); assert.equal((await ask("tools/call", { name: "nope" })).error.code, -32602); assert.equal(await say({ jsonrpc: "2.0", method: "notifications/initialized" }), null); assert.equal((await say([])).error.code, -32600);
  const dir = await blankCase(), run = spawn(process.execPath, [join(root, "bin/ux-workbench.js"), "mcp", dir]); let out = "", err = ""; run.stdout.on("data", d => { out += d; }); run.stderr.on("data", d => { err += d; });
  run.stdin.end(["{", JSON.stringify({ jsonrpc: "2.0", id: "a", method: "tools/call", params: { name: "open_screen", arguments: {} } }), JSON.stringify({ jsonrpc: "2.0", id: "b", method: "ping" })].join("\n") + "\n");
  assert.equal(await new Promise(done => run.on("close", done)), 0); const lines = out.trim().split("\n").map(l => JSON.parse(l)); assert.deepEqual(lines.map(l => l.id), [null, "a", "b"]); assert.match(lines[1].result.content.at(-1).text, /http:\/\/127\.0\.0\.1:\d+\//); assert.equal(err, "");
});

test("serve の書き込み口: 合い言葉、送り元、名前のどれが違っても断る", async t => {
  const dir = await shop(t), { url, close } = await serveCase(dir, 0); t.after(close); const { port } = new URL(url), page = await (await fetch(url)).text(), { token } = JSON.parse(/id="config">(.*?)<\/script>/.exec(page)[1]);
  const send = (path, headers, body, method = body ? "POST" : "GET") => new Promise((done, no) => { const q = request({ host: "127.0.0.1", port, path, method, headers }, r => { let s = ""; r.on("data", d => { s += d; }); r.on("end", () => done({ status: r.statusCode, text: s, headers: r.headers })); }); q.on("error", no); q.end(body); });
  const host = `127.0.0.1:${port}`, good = { host, origin: `http://${host}`, "content-type": "application/json", "x-uxw-token": token }, { revision } = JSON.parse((await send("/api/case", good)).text), was = await readFile(join(dir, "case.json"), "utf8");
  const work = memo => ({ schema: "uxw.work/1", caseId: "bike-shop", caseVersion: "2", artifacts: {}, from: {}, memo }), body = JSON.stringify({ baseRevision: revision, work: work({ states: "x" }) });
  for (const [why, change] of [["合い言葉が無い", { "x-uxw-token": "" }], ["合い言葉が違う", { "x-uxw-token": "0".repeat(48) }], ["別のサイト", { origin: "https://evil.invalid" }], ["隔離した枠", { origin: "null" }], ["送り元が無い", { origin: "" }], ["DNS rebinding", { host: `evil.invalid:${port}`, origin: `http://evil.invalid:${port}` }], ["番号の違う名前", { host: "127.0.0.1:1", origin: "http://127.0.0.1:1" }], ["フォームの形", { "content-type": "text/plain" }], ["別のサイトからの印", { "sec-fetch-site": "cross-site" }]]) assert.equal((await send("/api/save", { ...good, ...change }, body)).status, 403, why);
  for (const path of ["/api/case", "/api/events"]) assert.equal((await send(path, { host })).status, 403, path); assert.equal((await send("/", { host: "evil.invalid" })).status, 403); assert.equal(await readFile(join(dir, "case.json"), "utf8"), was);
  assert.equal((await send("/api/save", good, JSON.stringify({ baseRevision: revision, work: { ...work({}), caseId: "other" } }))).status, 400); assert.equal((await send("/api/save", good, "{")).status, 400); assert.equal((await send("/api/save", { ...good, "sec-fetch-site": "same-origin" }, body)).status, 200); assert.deepEqual((await disk(dir)).memo, { states: "x" });
  const again = await send("/api/save", good, body); assert.equal(again.status, 409, "古い版をもとにした保存は、上書きしない"); assert.equal(JSON.parse(again.text).case.memo.states, "x");
  const frame = await send("/case", { host }); assert.match(frame.headers["content-security-policy"], /^sandbox allow-scripts allow-popups; frame-ancestors 'self'$/); assert.match(frame.text, /default-src 'none'/); assert.ok(!frame.text.includes(token), "合い言葉は、案件の画面に渡さない"); assert.ok(!/connect-src/.test(frame.text)); assert.match((await send("/", { host })).headers["content-security-policy"], /frame-ancestors 'none'/);
});

test("serve: 0.1 の形の案件は、0.1 と同じに、そのまま出す", async t => {
  const { url, close } = await serveCase(await legacyCase("examples/bike-shop"), 0); t.after(close); const html = await (await fetch(url)).text(); assert.match(html, /id="uxw-case"/); assert.ok(!/iframe title/.test(html));
});

test("init --title は、例の文が無い案件を置く", async t => {
  const dir = await mkdtemp(join(tmpdir(), "uxw-init-")); t.after(() => rm(dir, { recursive: true })); const cli = (...a) => spawnSync(process.execPath, [join(root, "bin/ux-workbench.js"), ...a], { encoding: "utf8" });
  assert.equal(cli("init", join(dir, "a"), "--title", "見直し", "--route", "extend", "--route", "automation").status, 0); const c = await disk(join(dir, "a")); assert.deepEqual([c.title, c.routes, c.artifacts], ["見直し", ["extend", "automation"], {}]); assert.equal((await checkCase(join(dir, "a"))).errors.length, 0);
  assert.match(cli("init", join(dir, "b"), "--title", "x", "--route", "nope").stderr, /進め方はありません/);
});
