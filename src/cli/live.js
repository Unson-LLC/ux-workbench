// 手元で開いたときの外側のページ。中の枠とは埋め込みの約束（docs/embedding.md）で話し、案件フォルダとの受け渡しを受け持つ。
import { storeAdapter } from "../board/store.js";

const { token, id, home, sample, connect } = JSON.parse(document.querySelector("#config").textContent), frame = document.querySelector("iframe"), bar = document.querySelector("#bar");
let now = null, port = null, link = null, place = location.hash, turn = Promise.resolve(), count = 0;

const api = (path, body) => fetch(path, { method: body ? "POST" : "GET", headers: { "x-uxw-token": token, ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
function say(text, buttons = []) {
  bar.hidden = !text; bar.querySelector("span").textContent = text; bar.querySelectorAll("button").forEach(b => b.remove());
  for (const [label, run] of buttons) { const b = document.createElement("button"); b.textContent = label; b.addEventListener("click", run); bar.append(b); }
}
/** 1つずつ、来た順に扱う。 */
const queue = work => { turn = turn.then(work).catch(error => { console.error(error); }); return turn; };
async function load() { const r = await api("/api/case"), got = await r.json(); if (!r.ok) throw new Error(got.message); return got; }

async function open() { now = await load(); port = null; document.title = `${now.case.title} — UX Workbench`; frame.src = `/case?${++count}${place}`; }
addEventListener("message", e => {
  if (e.source !== frame.contentWindow || e.data?.type !== "uxw.ready" || e.data.protocol !== 1 || port) return;
  const c = new MessageChannel(); port = c.port1; port.onmessage = ({ data }) => receive(data);
  frame.contentWindow.postMessage({ type: "uxw.init", protocol: 1, caseId: now.case.id, caseVersion: now.case.version, decisions: null, revision: now.revision, readOnly: false, live: true, keeper: sample ? "見本の写し" : "案件フォルダ" }, "*", [c.port2]);
  port.postMessage({ type: "uxw.case", case: now.case, revision: now.revision }); tell();
});
/** AIとのつながりを、中の画面へ。見本では、つなぎ方を出さない。 */
const tell = () => port?.postMessage({ type: "uxw.link", ...(sample ? {} : connect), home: !!home && !sample, ai: link });
/** 案件を、触れる1つのHTMLとして受け取る。 */
async function take() {
  const r = await fetch("/case"); if (!r.ok) return say("ファイルにできませんでした。");
  const a = document.createElement("a"), url = URL.createObjectURL(await r.blob()); a.href = url; a.download = `${now.case.title.replace(/[\\/:*?"<>|]/g, " ")}.html`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}
document.querySelector("#sample")?.querySelector("button").addEventListener("click", () => { location.href = home; });
function receive(m) {
  if (m?.type === "uxw.place" && /^(#(item|phase|lap)=[\w-]+)?$/.test(m.hash)) { place = m.hash; history.replaceState(null, "", place || "/"); }
  if (m?.type === "uxw.go") { if (m.to === "home" && home) location.href = home; if (m.to === "file") take(); return; }
  if (m?.type !== "uxw.save") return;
  const to = port, answer = v => to.postMessage({ requestId: m.requestId, ...v });
  queue(async () => {
    let r, got;
    try { r = await api("/api/save", { baseRevision: m.baseRevision, work: m.decisions }); got = await r.json(); } catch { return answer({ type: "uxw.error", code: "unavailable", message: "手元の serve が止まっています" }); }
    if (r.ok) { now = { ...now, ...got }; return answer({ type: "uxw.saved", revision: got.revision, case: got.case }); }
    if (r.status === 409 && got.case) { now = { ...now, ...got }; to.postMessage({ type: "uxw.case", case: got.case, revision: got.revision }); return answer({ type: "uxw.error", code: "conflict", message: "" }); }
    answer({ type: "uxw.error", code: "invalid", message: got.message ?? "" });
  });
}

let trouble = "";
function listen() {
  const events = new EventSource("/api/events?token=" + token), told = text => { if (trouble !== text) { trouble = text; say(text); } };
  events.onmessage = ({ data }) => queue(async () => {
    const m = JSON.parse(data);
    if (m.error) return told("案件の書き方に誤りがあります。直るまで、前の中身を出しています。\n" + m.error);
    if (trouble) told("");
    if (JSON.stringify(m.ai) !== JSON.stringify(link)) { link = m.ai; tell(); }
    if (m.frame !== now.frame) return open();
    if (m.revision === now.revision && m.assets === now.assets) return;
    const before = now; now = await load();
    // 自分の続けた保存より遅れて着いた、前の版の知らせ。変わっていない物を渡すと、「元に戻す」が消える
    const images = now.assets !== before.assets; if (now.revision === before.revision && !images) return;
    port?.postMessage({ type: "uxw.case", case: now.case, revision: now.revision, ...(images ? { assets: now.files } : {}) });
  });
  events.onerror = () => { trouble = "切れた"; if (events.readyState === EventSource.CLOSED) say("手元の serve とつながっていません。もう一度起動してから、読み直してください。", [["読み直す", () => location.reload()]]); else say("手元の serve とつながっていません。起動すると、続きから使えます。"); };
}
// 開いたままのタブに、AIが渡した番地が入ったとき
addEventListener("hashchange", () => { place = location.hash; frame.src = `/case?${count}${place}`; });

/** 0.2 までの serve は、変更をこのブラウザに残していた。残っていれば、案件フォルダに入れるかを聞く。 */
async function keptInBrowser() {
  const store = storeAdapter({ id }), work = await store.load();
  if (!work || !(work.schema === "uxw.decisions/1" || Object.keys(work.artifacts ?? {}).length || Object.keys(work.memo ?? {}).length || work.routes)) return;
  say("前の版で入れた変更が、このブラウザに残っています。", [["案件フォルダに入れる", () => queue(async () => {
    const r = await api("/api/save", { baseRevision: now.revision, work, kept: true }), got = await r.json();
    if (!r.ok) return say(`入れられませんでした。${got.message}`, [["閉じる", () => say("")]]);
    now = { ...now, ...got }; port?.postMessage({ type: "uxw.case", case: got.case, revision: got.revision });
    if (got.left.length) return say(`入れました。ただし、案件の側が新しい ${got.left.join("、")} は、ブラウザに残したままです。`, [["閉じる", () => say("")]]);
    await store.save(null); try { localStorage.removeItem("uxw:" + id); } catch { /* 使えない環境 */ }
    say("入れました。", [["閉じる", () => say("")]]);
  })], ["いまは入れない", () => say("")]]);
}
queue(open).then(() => { listen(); return keptInBrowser(); }).catch(error => say(error.message));
