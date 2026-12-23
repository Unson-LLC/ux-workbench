import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { indexCase, emptyDecisions, validateDecisions, restoreDecisions, holds, connections, needsLine, decisionsToText, decisionsToJson } from "../../src/engine/model.js";

const bike = JSON.parse(readFileSync(new URL("../../examples/bike-shop/board.json", import.meta.url)));
const index = indexCase(bike);
const decide = parts => ({ ...emptyDecisions(bike), ...parts });

test("条件は、書いた項目がすべて成り立つときだけ真", () => {
  const d = decide({ pick: { who: "ok" }, fact: { pass: false }, scope: { undo: false } });
  const yes = [{ pick: { who: "ok" } }, { pick: { who: ["ok", "mix"] } }, { pick: { src: null } }, { scope: { undo: false, move: true } }, { fact: { pass: "wrong", calls: "open" } }, { any: [{ pick: { who: "mix" } }, { pick: { who: "ok" } }] }, { not: { pick: { who: "mix" } } }];
  const no = [{ pick: { who: "mix" } }, { pick: { who: "ok" }, scope: { undo: true } }, { all: [{ pick: { who: "ok" } }, { fact: { pass: "right" } }] }, { unknown: {} }];
  yes.forEach(w => assert.equal(holds(w, index, d), true, JSON.stringify(w)));
  no.forEach(w => assert.equal(holds(w, index, d), false, JSON.stringify(w)));
});

test("つながりの確認は、崩れた前提、仮説のままの前提、案件の規則を出す", () => {
  assert.deepEqual(connections(index, decide({ pick: { who: "mix", src: "staff" }, fact: { pass: false } })), [
    "「例外だけ店」は、違うと判断した「8割はそのまま通る」を前提にしている。",
    "「空きと勤務」の前提「作業できない枠がある」は、まだ仮説のまま。",
    "「例外だけ店」には店が返事をする画面が要るが、今回の範囲に入っていない。"
  ]);
  assert.deepEqual(connections(index, decide({ pick: { src: "staff" }, fact: { staff: true } })), []);
});

test("前提の一行", () => {
  const option = index.options.get("src.staff").option;
  assert.deepEqual(needsLine(index, decide({}), option), { text: "前提：作業できない枠がある（まだ仮説）", warn: false });
  assert.equal(needsLine(index, decide({ fact: { staff: false } }), option).warn, true);
  assert.equal(needsLine(index, decide({}), index.options.get("who.ok").option).text, "頼っている仮説はない");
});

test("判断の検査は、形、大きさ、案件IDを見る", () => {
  const ok = decide({ pick: { who: "mix" }, no: { "who.auto": true }, memo: { "who.mix": "良い" }, ask: { pick: "ほかに" }, fact: { pass: true }, scope: { reply: true } });
  assert.deepEqual(validateDecisions(ok, { caseId: "bike-shop", caseData: bike }), { ok: true, errors: [] });
  const bad = [null, [], "x", { ...ok, schema: "x" }, { ...ok, extra: 1 }, { ...ok, pick: [] }, { ...ok, pick: { who: 1 } }, { ...ok, no: { "who.auto": 1 } }, { ...ok, fact: { pass: 1 } }, { ...ok, caseVersion: 1 }];
  bad.forEach(v => assert.equal(validateDecisions(v, { caseId: "bike-shop" }).ok, false, JSON.stringify(v)));
  assert.equal(validateDecisions(ok, { caseId: "other" }).ok, false);
  assert.equal(validateDecisions({ ...ok, pick: { who: "none" } }, { caseId: "bike-shop" }).ok, true, "caseData がなければ id の有無は見ない");
  assert.equal(validateDecisions({ ...ok, pick: { who: "none" } }, { caseData: bike }).ok, false);
  assert.match(validateDecisions({ ...ok, memo: { "who.mix": "あ".repeat(90000) } }, {}).errors[0], /256KB/);
  const loop = { ...ok }; loop.memo = loop;
  assert.equal(validateDecisions(loop, {}).ok, false);
});

test("読み込むとき、いまの案件にない判断は外して数える", () => {
  const saved = JSON.parse('{"pick":{"who":"gone","src":"open","__proto__":"x","constructor":"y"},"no":{"who.ok":true},"memo":{"x.y":"z"},"fact":{"pass":"yes"},"scope":null}');
  const { decisions, dropped } = restoreDecisions(index, saved);
  assert.deepEqual(decisions.pick, { src: "open" });
  assert.deepEqual(decisions.no, { "who.ok": true });
  assert.equal(dropped, 5);
  assert.equal({}.x, undefined);
  assert.equal(restoreDecisions(index, null).dropped, 0);
});

test("書き出し：文章とJSON", () => {
  const d = decide({ pick: { who: "ok", undo: "ask" }, no: { "pick.near": true, "pick.dial": true }, memo: { "who.ok": "返事は\n翌日まで" }, ask: { diff: "色で見せる" }, scope: { reply: true }, fact: { calls: true } });
  const text = decisionsToText(index, d);
  for (const part of ["# 予約の変更：人が決めたこと", "→ 合っている（電話の記録2週間分）", "今回: お店　申し込みや相談に、手の空いたときに返事をする\n", "日時を変える（AIの案のまま）", "決定: B 店が認める", "メモ（B 店が認める）: 返事は\n翌日まで", "外した案: A 近い空きを3つ出す、D つまみで前後にずらす", "別の案の依頼: 色で見せる", "決定: なし（未決定）", "- 店が認めるまで確定しないので"]) assert.ok(text.includes(part), part);
  assert.ok(decisionsToText(index, decide({ scope: { undo: false } })).includes("## 5 間違えたとき、どう戻すか\n今回は作らない"));
  assert.deepEqual(JSON.parse(decisionsToJson(d)), d);
});
