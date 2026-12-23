// 保存先。load() -> 判断|null、save(判断) -> {ok, revision}、status() -> {connected, label}。
// 失敗は例外にせず {ok:false, code, message} で返す。
import { MAX_DECISIONS_BYTES, byteLength } from "./model.js";

export const PROTOCOL = 1;
const REPLY_TIMEOUT = 15000;

/** ブラウザ内の保存。単体で開いたときの既定。 */
export function localAdapter(data, getStorage) {
  const key = "uxw:" + data.id;
  let broken = false;
  const storage = () => getStorage();   // 触るだけで例外になる環境がある
  return {
    kind: "local", readOnly: false,
    async load() {
      let text = null;
      try { text = storage().getItem(key); } catch { broken = true; return null; }
      if (!text) return null;
      try { return JSON.parse(text); } catch { return null; }
    },
    async save(decisions) {
      try {
        storage().setItem(key, JSON.stringify(decisions));
        broken = false;
        return { ok: true, revision: null };
      } catch {
        broken = true;
        return { ok: false, code: "unavailable", message: "このブラウザには保存できません" };
      }
    },
    status: () => ({ connected: !broken, label: broken ? "このブラウザには保存できません" : "このブラウザに保存" })
  };
}

/**
 * 埋め込み先への保存。親とのやり取りは、最初の1往復だけ window で行い、以後は渡された port だけを使う。
 * onChange は、つながり方が変わったときに呼ばれる。
 */
export function hostAdapter(data, { self, parent, onChange = () => {}, onCase = null, onLink = () => {}, timeout = REPLY_TIMEOUT, maxBytes = MAX_DECISIONS_BYTES }) {
  let port = null, revision = null, readOnly = true, user = "", stopped = null, count = 0, hostStatus = false, live = false, keeper = "埋め込み先";
  const waiting = new Map();
  let label = "埋め込み先の返事を待っています", connected = false;

  function settle(requestId, answer) {
    const entry = waiting.get(requestId);
    if (!entry) return;
    clearTimeout(entry.timer);
    waiting.delete(requestId);
    entry.resolve(answer);
  }

  function receive({ data: message }) {
    if (message === null || typeof message !== "object") return;
    if (message.type === "uxw.saved") {
      if (!waiting.has(message.requestId)) return;
      revision = message.revision ?? null;
      if (live && message.case) onCase(message.case, { saved: true });
      settle(message.requestId, { ok: true, revision });
    } else if (message.type === "uxw.case" && live && message.case?.id === data.id) {
      // 案件の側が変わった。保存していない変更は、受け取った側で載せ替えて、もう一度送る
      revision = message.revision ?? null;
      onCase(message.case, { assets: message.assets });
    } else if (message.type === "uxw.link" && live) onLink(message);
    else if (message.type === "uxw.error") {
      const code = ["conflict", "forbidden", "invalid", "unavailable"].includes(message.code) ? message.code : "unavailable";
      if (code === "conflict" && live) return settle(message.requestId, { ok: true, revision });
      if (code === "conflict" && waiting.has(message.requestId)) stopped = "conflict";
      settle(message.requestId, { ok: false, code, told: true, message: typeof message.message === "string" ? message.message.slice(0, 200) : "" });
    }
  }

  const loaded = new Promise(resolve => {
    self.addEventListener("message", function listen(event) {
      const m = event.data;
      if (event.source !== parent || m === null || typeof m !== "object" || m.type !== "uxw.init" || m.protocol !== PROTOCOL || event.ports.length !== 1) return;
      self.removeEventListener("message", listen);
      if (m.caseId !== data.id || m.caseVersion !== data.version) {
        label = "埋め込み先の案件と、この画面の案件が違います";
        event.ports[0].close();
        onChange();
        return;
      }
      port = event.ports[0];
      port.onmessage = receive;
      revision = m.revision ?? null;
      readOnly = m.readOnly === true;
      hostStatus = m.hostStatus === true;
      live = m.live === true && !!onCase;
      if (typeof m.keeper === "string" && m.keeper) keeper = m.keeper.slice(0, 40);
      if (Number.isFinite(m.saveTimeoutMs)) timeout = Math.min(Math.max(m.saveTimeoutMs, 1000), 120000);
      user = typeof m.user?.label === "string" ? m.user.label.slice(0, 80) : "";
      connected = true;
      label = readOnly ? "閲覧のみ" : `${keeper}に保存`;
      resolve(m.decisions ?? null);
      onChange();
    });
  });
  parent.postMessage({ type: "uxw.ready", protocol: PROTOCOL }, "*");   // 秘密は含まない

  return {
    kind: "host",
    get readOnly() { return readOnly; },
    get hostStatus() { return hostStatus; },
    get live() { return live; },
    get keeper() { return keeper; },
    /** 開いている場所を知らせる。案件の側が画面を読み直しても、同じ所に戻れる。 */
    place(hash) { if (live) port.postMessage({ type: "uxw.place", hash }); },
    /** 外側のページに頼む。home は入口へ戻る、file はこの案件を1つのファイルで受け取る。 */
    go(to) { if (live) port.postMessage({ type: "uxw.go", to }); },
    load: () => loaded,
    save(decisions) {
      if (!port) return Promise.resolve({ ok: false, code: "unavailable", message: label });
      if (readOnly) return Promise.resolve({ ok: false, code: "forbidden", message: "" });
      if (stopped) return Promise.resolve({ ok: false, code: stopped, told: true, message: "" });   // 止まったことは、埋め込み先が先に知らせている
      if (byteLength(decisions) > maxBytes) return Promise.resolve({ ok: false, code: "invalid", message: `大きすぎます（全体で${maxBytes / 1024}KBまで）` });
      return new Promise(resolve => {
        const requestId = "r" + ++count;
        const timer = setTimeout(() => {
          // 遅れて届いた返事も受け取れるように、待ちは残す
          const entry = waiting.get(requestId);
          if (!entry) return;
          const late = new Promise(done => { entry.resolve = done; });
          resolve({ ok: false, code: "unavailable", message: "返事がありません", late });
        }, timeout);
        waiting.set(requestId, { resolve, timer });
        port.postMessage({ type: "uxw.save", requestId, baseRevision: revision, decisions });
      });
    },
    status: () => ({ connected, label, user })
  };
}

/** 保存を1件ずつ送る。待つ間の変更は次の1回にまとめる。 */
export function createSaver(adapter, read, notify) {
  let running = false, dirty = false, answer = null;
  const tell = a => notify(a.ok ? { state: "saved" } : { state: "failed", code: a.code, message: a.message, told: a.told === true });
  async function run() {
    running = true;
    do {
      dirty = false;
      notify({ state: "saving" });
      answer = await adapter.save(structuredClone(read()));
    } while (dirty && answer.code !== "conflict");
    running = false;
    tell(answer);
    // 待ちきれなかった保存の返事が後から届いたら、その間に次を送っていない限り、表示を実際に合わせる
    const shown = answer;
    shown.late?.then(next => { if (!running && answer === shown) { answer = next; tell(next); } });
  }
  return { request() { dirty = true; if (!running) run(); } };
}
