import { test } from "node:test";
import assert from "node:assert/strict";
import { hostAdapter, localAdapter, createSaver } from "../../src/engine/adapters.js";

const data = { id: "c", version: "2" };
const decisions = memo => ({ schema: "uxw.decisions/1", caseId: "c", caseVersion: "2", pick: {}, no: {}, memo, ask: {}, fact: {}, scope: {} });
const until = async ok => { for (let i = 0; i < 400 && !ok(); i++) await new Promise(r => setTimeout(r, 5)); assert.ok(ok(), "待っても起きなかった"); };

function setup(options = {}) {
  let listen = null;
  const sent = [], got = [], parent = { postMessage: (m, target) => sent.push([m, target]) };
  const self = { addEventListener: (_, f) => { listen = f; }, removeEventListener: () => { listen = null; } };
  const adapter = hostAdapter(data, { self, parent, ...options });
  const channel = new MessageChannel();
  channel.port1.onmessage = e => got.push(e.data);
  const init = (more = {}, event = {}) => listen?.({ source: parent, ports: [channel.port2], data: { type: "uxw.init", protocol: 1, caseId: "c", caseVersion: "2", decisions: null, revision: "r7", readOnly: false, user: { label: "担当" }, ...more }, ...event });
  return { adapter, sent, got, init, reply: m => channel.port1.postMessage(m), close: () => { channel.port1.close(); channel.port2.close(); }, listening: () => !!listen };
}

test("host: ready を1回送り、版を次の保存に使う", async t => {
  const h = setup(); t.after(h.close);
  assert.deepEqual(h.sent, [[{ type: "uxw.ready", protocol: 1 }, "*"]]);
  h.init();
  assert.equal(await h.adapter.load(), null);
  assert.deepEqual(h.adapter.status(), { connected: true, label: "埋め込み先に保存", user: "担当" });
  const first = h.adapter.save(decisions({})); await until(() => h.got.length === 1);
  assert.equal(h.got[0].baseRevision, "r7");
  h.reply({ type: "nope" }); h.reply(null); h.reply({ type: "uxw.saved", requestId: "other", revision: "bad" });
  h.reply({ type: "uxw.saved", requestId: h.got[0].requestId, revision: "r8" });
  assert.deepEqual(await first, { ok: true, revision: "r8" });
  const second = h.adapter.save(decisions({})); await until(() => h.got.length === 2);
  assert.equal(h.got[1].baseRevision, "r8");
  h.reply({ type: "uxw.error", requestId: h.got[1].requestId, code: "unavailable", message: "" });
  assert.equal((await second).code, "unavailable");
});

test("host: 親以外、違う版、port のない init は受け付けない", async t => {
  const h = setup(); t.after(h.close);
  h.init({}, { source: {} }); h.init({ protocol: 2 }); h.init({}, { ports: [] }); h.init({ type: "x" });
  assert.ok(h.listening());
  assert.equal((await h.adapter.save(decisions({}))).code, "unavailable");
  const other = setup(); t.after(other.close);
  other.init({ caseVersion: "1" });
  assert.equal(other.adapter.status().connected, false);
  assert.match(other.adapter.status().label, /違います/);
});

test("host: 衝突の後は二度と送らない", async t => {
  const h = setup(); t.after(h.close); h.init();
  const save = h.adapter.save(decisions({})); await until(() => h.got.length === 1);
  h.reply({ type: "uxw.error", requestId: h.got[0].requestId, code: "conflict", message: "x" });
  assert.equal((await save).code, "conflict");
  assert.equal((await h.adapter.save(decisions({}))).code, "conflict");
  assert.equal(h.got.length, 1);
});

test("host: 閲覧のみと大きすぎる内容は送らない。返事がなければ失敗にし、遅れた版は受け取る", async t => {
  const view = setup(); t.after(view.close); view.init({ readOnly: true });
  assert.equal((await view.adapter.save(decisions({}))).code, "forbidden");
  const h = setup({ timeout: 20 }); t.after(h.close); h.init();
  assert.equal((await h.adapter.save(decisions({ a: "あ".repeat(100000) }))).code, "invalid");
  assert.equal(h.got.length, 0);
  assert.equal((await h.adapter.save(decisions({}))).code, "unavailable");
  await until(() => h.got.length === 1);
  h.reply({ type: "uxw.saved", requestId: h.got[0].requestId, revision: "late" });
  // 版が届いたかは外から見えないので、次の保存に使われるまで送ってみる
  for (let i = 0; i < 50 && h.got.at(-1).baseRevision !== "late"; i++) await h.adapter.save(decisions({}));
  await until(() => h.got.at(-1).baseRevision === "late");
});

test("local: 使えないブラウザでは保存できないと答える", async () => {
  const map = new Map(), good = localAdapter(data, () => ({ getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) }));
  assert.equal(await good.load(), null);
  assert.deepEqual(await good.save(decisions({})), { ok: true, revision: null });
  assert.deepEqual(await good.load(), decisions({}));
  const bad = localAdapter(data, () => { throw new Error("SecurityError"); });
  assert.equal(await bad.load(), null);
  assert.equal((await bad.save(decisions({}))).ok, false);
  assert.equal(bad.status().connected, false);
});

test("saver: 待つ間の変更は次の1回にまとめ、最後の内容を送る", async () => {
  const seen = [], notes = []; let value = { n: 0 }, release;
  const saver = createSaver({ save: v => { seen.push(v.n); return new Promise(r => { release = () => r({ ok: true }); }); } }, () => value, s => notes.push(s.state));
  saver.request(); value = { n: 1 }; saver.request(); value = { n: 2 }; saver.request();
  release(); await until(() => seen.length === 2); release(); await until(() => notes.includes("saved"));
  assert.deepEqual(seen, [0, 2]);
  assert.deepEqual(notes, ["saving", "saving", "saved"]);
});

test("saver: 遅れて届いた返事に表示を合わせる。次を送った後なら合わせない", async () => {
  const notes = [], late = []; let next = 0;
  const saver = createSaver({ save: async () => (next++ === 1 ? { ok: true } : { ok: false, code: "unavailable", message: "", late: new Promise(r => late.push(r)) }) }, () => ({}), s => notes.push(s.state));
  saver.request(); await until(() => notes.length === 2);
  saver.request(); await until(() => notes.length === 4);
  late[0]({ ok: false, code: "conflict", message: "" });
  saver.request(); await until(() => notes.length === 6);
  late[1]({ ok: true }); await until(() => notes.length === 7);
  assert.deepEqual(notes, ["saving", "failed", "saving", "saved", "saving", "failed", "saved"]);
});

test("host: 待つ時間と、状態を出すのはどちらかを、埋め込み先から受け取る", async t => {
  const h = setup({ timeout: 20 }); t.after(h.close);
  assert.equal(h.adapter.hostStatus, false);
  h.init({ saveTimeoutMs: 60000, hostStatus: true });
  assert.equal(h.adapter.hostStatus, true);
  const save = h.adapter.save(decisions({})); await until(() => h.got.length === 1);
  await new Promise(r => setTimeout(r, 60));
  h.reply({ type: "uxw.saved", requestId: h.got[0].requestId, revision: "r8" });
  assert.deepEqual(await save, { ok: true, revision: "r8" });
});

test("host: 衝突で止まった後の変更も、埋め込み先が知っている失敗として返す", async t => {
  const h = setup(); t.after(h.close); h.init({ hostStatus: true }); await h.adapter.load();
  const first = h.adapter.save(decisions({})); await until(() => h.got.length === 1);
  h.reply({ type: "uxw.error", requestId: h.got[0].requestId, code: "conflict", message: "" });
  assert.equal((await first).told, true);
  const again = await h.adapter.save(decisions({ a: "x" }));
  assert.deepEqual([again.ok, again.code, again.told, h.got.length], [false, "conflict", true, 1]);
});
