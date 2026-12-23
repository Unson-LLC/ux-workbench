// 盤面、開いた成果物、次にやること、受け渡し。能力の名前や数は、ここには書かない。
import { readStack, review, impactOf, latest, clone, judge, keepAsIs, reviseDecisions, noteDecisions, pickOption, giveReason, revise, addVersion, requestText, readResult, compareContent, coverageSheet, showSheet, openQuestions, skippedInputs, decisionsOf, boardIndex, workOf, applyWork, rebase, answerAsk, holeAsks, openAsks, MAX_WORK_BYTES } from "./work.js";
import { esc, drawContent, drawMicro } from "./views.js";
import { createOptions } from "./options.js";
import { roadView } from "./road.js";
import { LAP_ITEM, LAP_QUESTION, brokenBy, connectView, lapAsks, lapOf, lapPick, lapStep, lapView, sheetOf, sheetText, thinOf } from "./lap.js";
import { storeAdapter } from "./store.js";
import { hostAdapter, createSaver } from "../engine/adapters.js";
import { factState, picked, skipped } from "../engine/model.js";

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const narrow = () => innerWidth <= 760;
const VERSION = "{{version}}", HOST_PATIENCE = 1500;   // 埋め込み先の返事を、何も出さずに待つ時間
let screen = null;
function defineScreen(definition) {
  if (screen) throw new Error("defineScreen は1回だけ呼べます");
  if (typeof definition?.state !== "function" || typeof definition?.render !== "function") throw new Error("defineScreen には state と render が要ります");
  screen = definition;
}
const FAR = .55, CARD_W = 640, CARD_H = 590, SLIM_H = 200, GAP_X = 150, GAP_Y = 150;

function start() {
  const json = id => JSON.parse($("#" + id).textContent);
  const defined = readStack(json("uxw-stack")), assets = json("uxw-assets"), bundled = json("uxw-case"), { stack } = defined;
  // 画面案があるときは、選ぶ所であることを名前に出す
  const n = k => k === "decisions" && bundled.board ? "画面案と決定" : defined.name(k), S = { ...defined, name: n };
  let c = clone(bundled), r = null, open = null, tab = null, shown = null, versus = null, impact = null, fresh = new Set(), base = bundled, map = false, phase = null, item = null, cam = { x: 0, y: 0, z: .2 }, L = null, undo = [], optionsOf = null;
  // まず1周。lap は1周の画面を出しているか、lapAt は人が見たい段、link は AI とのつながり
  let focus = null, lap = !!S.lap && c.routes.length === 1 && c.routes[0] === S.lap, lapAt = null, link = null, aiTab = null;

  /* ───── 画像。同じ画像を何度も書かないよう、番地に替える ───── */
  const urls = new Map(), wides = new Set(), drafts = new Map();
  function takeAssets(list) {
    return Promise.all(Object.entries(list).map(([name, src]) => new Promise(done => {
      const [head, body] = src.split(","), bytes = Uint8Array.from(atob(body), x => x.charCodeAt(0)), i = new Image();
      if (urls.has(name)) URL.revokeObjectURL(urls.get(name));
      urls.set(name, URL.createObjectURL(new Blob([bytes], { type: /data:([^;]+)/.exec(head)[1] }))); wides.delete(name);
      i.onload = () => { if (i.naturalWidth > i.naturalHeight * 1.1) wides.add(name); done(); }; i.onerror = done; i.src = urls.get(name);
    })));
  }
  const measured = takeAssets(assets);
  const pages = new Set(Object.values(bundled.artifacts).flatMap(a => a.versions.map(v => v.content.html).filter(Boolean)));
  const questionsOf = content => { const d = decisionsOf(c, content); return d && c.board.questions.map(q => skipped(q, boardIndex(c), d) || !!picked(d, q.id)); };
  const ctx = (small, edit = false) => ({ small, edit: edit && !locked(), asset: name => urls.get(name) ?? null, wide: name => wides.has(name), trusted: html => pages.has(html), questions: questionsOf, gaps: k => r.info[k]?.gaps ?? [], story: id => latest(c, "experience")?.content.stories?.find(s => s.id === id) });

  /* ───── 保存。単体ではこのブラウザに、埋め込まれたら埋め込み先に残す。残すのは、組み立てた案件からの違いだけ ───── */
  const framed = window.parent !== window;
  const adapter = framed ? hostAdapter(bundled, { self: window, parent: window.parent, onChange: () => { if (drawnOnce) draw(); }, onCase: takeCase, onLink: next => { link = next; if (drawnOnce) { now(); if (popName === "ai") $("#pop").innerHTML = aiPop(); if (lap && !busy()) road(); } }, maxBytes: MAX_WORK_BYTES }) : storeAdapter(bundled);
  let ready = false, sent = null, waiting = null, saving = null, notice = "", leftOver = null, drawnOnce = false;
  const locked = () => !ready || adapter.readOnly;
  const saver = createSaver(adapter, () => { settle(true); sent = clone(c); return workOf(base, c); }, next => { saving = next; showStatus(); });
  const keep = () => saver.request();
  const me = () => ({ kind: "human", name: adapter.status().user || "あなた" });
  const FAILED = {
    conflict: "保存できていません。ほかの人が先に保存しました。ここでの変更はこの画面にだけ残っています。開き直すと消えるので、先に変更を写してください。",
    forbidden: "保存できていません。保存する権限がありません。", invalid: "保存できていません。内容が受け付けられませんでした。", unavailable: "保存できていません。"
  };
  // 埋め込み先が保存の状態を出すときは、同じことを重ねず、ここでできることだけを出す
  const KEPT = "ここでの変更は、この画面に残っています。", KEPT_CONFLICT = "ここでの変更はこの画面にだけ残っています。開き直すと消えるので、先に変更を写してください。";
  function showStatus() {
    const { connected, label } = adapter.status(), box = $("#uxw-status"); let text = "", quiet = "", buttons = [];
    if (saving?.state === "failed") {
      text = adapter.hostStatus && saving.told ? (saving.code === "conflict" ? KEPT_CONFLICT : KEPT) : FAILED[saving.code] + (saving.message && saving.code !== "conflict" ? `（${saving.message}）` : "");
      buttons = [["status-copy", "変更を写す"]]; if (saving.code !== "conflict") buttons.unshift(["status-retry", "もう一度保存"]);
    } else if (notice) { text = notice; buttons = [...(leftOver ? [["status-left", "外した分を写す"]] : []), ["status-close", "閉じる"]]; }
    else if (adapter.kind === "host") {
      if (!ready) text = label + "。つながるまで、変更は入れられません。";
      else if (!connected || !adapter.hostStatus) quiet = !connected || adapter.readOnly ? label : ({ saving: "保存しています", saved: "保存しました" })[saving?.state] ?? label;
    }
    box.hidden = !text; document.body.classList.toggle("has-alert", !!text);
    const line = $("span", box); if (line.textContent !== text) line.textContent = text;
    const html = buttons.map(([act, t]) => `<button data-do="${act}">${t}</button>`).join(""), side = $("div", box);
    if (side.dataset.html !== html) { side.dataset.html = html; side.innerHTML = html; }
    $$(".sv").forEach(e => { if (e.textContent !== quiet) e.textContent = quiet; });
  }
  /* ───── 案件フォルダの側の変更を、開いたまま受け取る ───── */
  const busy = () => { const e = document.activeElement; return dlg.open || $$(".judge").some(x => x.innerHTML) || !!e?.matches(FIELD) && !!e.closest("#stage") && !e.closest("[data-live]"); };
  /** saved は、自分の保存への返事に付いてきた物。 */
  async function takeCase(next, { assets: more = {}, saved = false } = {}) {
    if (Object.keys(more).length) await takeAssets(more);
    if (!saved && (!ready || busy())) { waiting = next; return; }
    const from = saved ? sent : base, got = rebase(from, c, next), changed = saved ? [] : S.keys.filter(k => JSON.stringify(next.artifacts[k]) !== JSON.stringify(from.artifacts[k]));
    const asked = saved ? [] : S.keys.filter(k => (next.asks?.[k] ?? []).filter(a => !a.answer).length > (from.asks?.[k] ?? []).filter(a => !a.answer).length);
    base = next; c = got.case; waiting = null;
    if (got.left) { leftOver = got.left; notice = `案件フォルダの側が先に変わったため、${Object.keys(got.left).map(k => `「${n(k)}」`).join("")}への、ここでの変更は外しました。`; }
    // 自分の「元に戻す」で、AIの変更まで消さない
    if (!saved) { undo = []; fresh = new Set(changed); }
    recompute(); draw(); if (Object.keys(workOf(base, c).artifacts).length || workOf(base, c).asks) keep();
    if (changed.length || asked.length) toast(asked.length ? `「${asked.map(n).join("」「")}」に、AIからの問いがある` : `「${changed.map(n).join("」「")}」が新しくなった`);
  }
  /** 入力の途中で待たせていた変更を、手が空いたら入れる。 */
  function settle(now) {
    if (!waiting || !now && busy()) return [];
    const next = waiting; waiting = null; if (!now) { takeCase(next); return []; }
    const got = rebase(base, c, next), changed = S.keys.filter(k => JSON.stringify(next.artifacts[k]) !== JSON.stringify(base.artifacts[k]));
    base = next; c = got.case; if (got.left) leftOver = got.left; undo = []; recompute(); return changed;
  }
  async function copyText(text) {
    // 埋め込みの中では許されず、試すだけで警告が出るので、はじめから下の方法を使う
    if (!framed) try { await navigator.clipboard.writeText(text); return true; } catch { /* 下の方法で続ける */ }
    const t = document.createElement("textarea"), back = document.activeElement;
    t.value = text; t.style.cssText = "position:fixed;left:0;top:0;opacity:0"; ($("dialog[open]") ?? document.body).append(t); t.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch { /* 呼んだ側で案内する */ }
    t.remove(); back?.focus?.({ preventScroll: true });
    return ok;
  }

  const options = createOptions({ screen, fell: (q, o) => q === LAP_QUESTION && !!lapOf(c) && brokenBy(c, o).length > 0, current: () => ({ board: c.board, d: decisionsOf(c, optionsOf ?? undefined) ?? decisionsOf(c, { view: "decisions" }) }) });

  /* ───── 数え方。上の帯と同じく、いまの経路で使う物を数え、使わない物は添える ───── */
  const counted = keys => { const used = keys.filter(k => r.needed.has(k)).length, rest = keys.length - used; return { used, rest, text: used ? `${used}件${rest ? `（ほかに、この経路で使わない${rest}件）` : ""}` : `この経路で使わない${rest}件` }; };
  const freshText = keys => { const { used, text } = counted(keys), total = [...r.needed].filter(k => r.info[k].cur && r.info[k].state === "Stale").length; return `${text}が${total > used && used ? "新しく" : ""}古くなった`; };

  /* ───── 変える。前の形を残し、影響を盤面で見せる ───── */
  function change(what, fn, { stay = false, on = here(), late = false } = {}) {
    if (locked()) return;
    // 見ていた物が裏で新しくなっていたら、見ていない版に判断を付けない。答え（late）は、版によらず受け取る
    if (settle(true).includes(on) && !late) { draw(); return toast(`「${n(on)}」が、先に新しくなっていた。見直してから、もう一度`); }
    undo.push({ c: clone(c), what }); if (undo.length > 30) undo.shift();
    const before = new Set(Object.values(r.info).filter(i => i.state === "Stale").map(i => i.key));
    fn(); recompute();
    fresh = new Set(Object.values(r.info).filter(i => i.state === "Stale" && !before.has(i.key)).map(i => i.key));
    const back = !stay && fresh.size;
    if (back && open) { closeStage(); fitAll(true); }
    draw(); if (back && map && narrow()) scrollTo(0, 0); keep();
    toast(`${what}${fresh.size ? `。${freshText([...fresh])}` : ""}`, true);
  }
  function takeBack() { if (locked()) return; const last = undo.pop(); if (!last) return; const route = String(c.routes); c = last.c; fresh = new Set(); options.reset(); recompute(); draw(); if (route !== String(c.routes)) fitAll(true); keep(); toast(`元に戻した：${last.what}`, undo.length > 0); }
  function recompute() { r = review(S, c); L = layout(); }

  /* ───── 言葉 ───── */
  const stateName = (k, state = r.info[k].state) => k === "decisions" && r.info[k].undecided ? `残り${r.info[k].undecided}` : !r.info[k].cur ? S.labels.states.Unknown : state === "Unknown" ? "分からない" : state === "Valid" && r.info[k].step ? "途中" : S.labels.stateByOutput?.[k]?.[state] ?? S.labels.states[state];
  const stateCls = k => r.info[k].cur ? "s-" + r.info[k].state : "s-None";
  const count = k => openAsks(S, c, k).length;
  const DO = {
    answer: k => `「${n(k)}」の、${count(k)}つの問いに答える`, gather: k => `AIに「${n(k)}」を集めさせる`, use: k => `あなたの答えを、AIに「${n(k)}」へ入れさせる`,
    confirm: k => `「${n(k)}」の下書きが合っているか、決める`, give: k => r.info[k].cur ? `「${n(k)}」の、分からない所を渡す` : `「${n(k)}」を渡す`, decide: k => `「${n(k)}」の残り${r.info[k].undecided}つを選ぶ`,
    recheck: k => `「${n(k)}」が、いまも使えるか決める`, make: k => `AIに「${n(k)}」を作らせる`, remake: k => `AIに「${n(k)}」を作り直させる`
  };
  const SHORT = { answer: "問いに答える", gather: "AIに集めさせる", use: "AIに答えを入れさせる", confirm: "合っているか決める", give: "渡す", decide: "選ぶ", recheck: "まだ使えるか決める", make: "AIに作らせる", remake: "AIに作り直させる" };
  const isMine = k => { const s = r.info[k].step; return !!s && s.who === "human" && s.ready; };
  const why = k => { const i = r.info[k], cur = i.cur; if (!cur) return i.needed ? "この経路で要る" : "この経路では要らない";
    if (cur.rejected) return `「違う」と判断した${cur.verdict?.why ? "：" + cur.verdict.why : ""}`;
    if (i.moved.length) return i.moved.map(m => `もとの「${n(m.key)}」が、第${m.used}版から第${m.now}版に変わった`).join("。");
    if (i.state === "Stale") { const up = [...Object.keys(cur.inputs ?? {})].filter(a => r.stale.has(a)); return `もとの${up.map(a => `「${n(a)}」`).join("と") || "成果物"}が古い`; }
    if (i.state === "Unknown" && cur.open.length) return `まだ要る物：${cur.open.join("。")}`;
    return S.labels.stateHelpByOutput?.[k]?.[i.state] ?? S.labels.stateHelp[i.state]; };
  const mark = k => `<i class="mk ${stateCls(k)}" aria-hidden="true"></i>`;

  /* ───── 盤面の配置 ───── */
  function layout() {
    const cols = [], pos = {}, active = k => r.needed.has(k);
    for (const k of S.keys) if (active(k) || S.made(k) || latest(c, k)) (cols[S.columns[k]] ??= []).push(k);
    // 1列が高くなると全体が縮んで字が入らない。人が渡す物は使う側より左ならよいので、空いた列へ送る
    const tall = list => list.reduce((t, k) => t + (active(k) ? 1 : .45), 0);
    for (let i = cols.length - 1; i > 0; i--) while (tall(cols[i] ?? []) > 4.1) {
      const k = cols[i].findLast(x => !S.made(x) && active(x)), to = [...cols.keys()].slice(1, i).filter(j => cols[j]).sort((x, y) => tall(cols[x]) - tall(cols[y]) || y - x)[0];
      if (!k || to === undefined || tall(cols[to]) + 1 >= tall(cols[i])) break;
      cols[i].splice(cols[i].indexOf(k), 1); cols[to].push(k);
    }
    const from = k => Object.keys(latest(c, k)?.inputs ?? {}).concat(S.made(k) ? S.skill(k).requires : []), rank = {};
    cols.forEach(list => {
      const mid = k => { const p = from(k).map(a => rank[a]).filter(x => x !== undefined); return p.length ? p.reduce((a, b) => a + b) / p.length : .5; };
      list.sort((a, b) => active(b) - active(a) || mid(a) - mid(b)).forEach((k, i) => { rank[k] = (i + .5) / list.length; });
    });
    const high = list => list.reduce((h, k) => h + (active(k) ? CARD_H : SLIM_H) + GAP_Y, -GAP_Y), H = Math.max(...cols.filter(Boolean).map(high));
    let x = 0;
    for (const list of cols.filter(Boolean)) {
      let y = (H - high(list)) / 2;
      for (const k of list) { const h = active(k) ? CARD_H : SLIM_H; pos[k] = { x, y, w: CARD_W, h, slim: !active(k) }; y += h + GAP_Y; }
      x += CARD_W + GAP_X;
    }
    return { pos, w: x - GAP_X, h: H };
  }
  const linksOf = k => { const cur = latest(c, k); return cur?.inputs ? Object.keys(cur.inputs) : S.made(k) ? [...S.skill(k).requires, ...(c.extra?.[k] ?? [])] : []; };

  /* ───── 上の帯 ───── */
  const label = c0 => c0.routes.map(S.route).join(" ＋ ");
  function bar() {
    $("#b-case").innerHTML = `<b>${esc(c.title)}</b><i class="dn"></i>`;
    $("#b-route").innerHTML = `<span>${esc(label(c))}</span><i class="dn"></i>`;
    document.title = `${c.title} — UX Workbench`;
  }
  const usedGaps = () => r.checks.all.filter(g => r.needed.has(g.at.artifact));
  /** つながりの図の、印の読み方と数。道のりでは出さない。 */
  function now() {
    const by = {}, w = { Verified: "決定・確認", Valid: "済み", Hypothesis: "仮説", Stale: "古い", Unknown: "分からない", None: "無い" };
    [...r.needed].forEach(k => { const s = r.info[k].cur ? r.info[k].state : "None"; by[s] = (by[s] ?? 0) + 1; });
    $("#now").innerHTML = Object.keys(w).filter(s => by[s]).map(s => `<span><i class="mk s-${s}" aria-hidden="true"></i>${w[s]}<b>${by[s]}</b></span>`).join("");
    const gaps = usedGaps().length, g = $("#b-gaps"); g.innerHTML = `見落とし<b>${gaps}</b>`; g.hidden = !gaps;
    const at = map ? "map" : lap ? "lap" : "road", only = lap && !lapPick(c);
    $$("[data-view]").forEach(b => { b.setAttribute("aria-pressed", String(b.dataset.view === at)); if (b.dataset.view === "lap") b.hidden = !lapOf(c); });
    // 1周の途中では、まだ要らない見方と進め方を出さない
    $("#b-view").hidden = only; $("#b-route").hidden = only; g.hidden ||= lap;
    const ai = $("#b-ai"); ai.hidden = !link?.tools?.length || only && !lapOf(c); ai.innerHTML = `<i class="${link?.ai ? "is-on" : ""}"></i>${link?.ai ? esc(link.ai.client || "AI") : lapOf(c) ? "AIに頼む" : "AIをつなぐ"}`;
    document.body.classList.toggle("is-map", map);
  }

  /* ───── 道のり ───── */
  const calm = html => html.replace(/ data-(at|do|v|real|act)="[^"]*"/g, "");   // 縮めて見せる物は、押せない
  function road() {
    if (lap) return drawLap();
    const el = $("#road"), from = document.activeElement?.dataset?.draft, sel = from && [document.activeElement.selectionStart, document.activeElement.selectionEnd], top = $(".dc", el)?.scrollTop ?? 0;
    const plain = { ...ctx(true), gaps: () => [], story: () => null, questions: () => null, asset: name => S.samples.assets[name] ?? null, wide: () => false };
    el.innerHTML = roadView({
      S, c, r, phase, item, focus: focus && focus === item && lapOf(c) ? { key: focus, why: thinOf(S, c).list.find(x => x.key === focus)?.why ?? "" } : null, drafts, fresh, live: adapter.live === true, locked: locked(), small: narrow(), name: n, mark, stateCls, why, state: k => stateName(k), say: s => DO[s.act](s.key), short: s => SHORT[s.act], decided: k => k === "decisions" ? decisionsOf(c) : null,
      sample: k => calm(drawContent(S.samples.items[k], plain)),
      preview: k => { const x = latest(c, k).content; return !open && c.board && screen && x.view === "live" ? options.shape({ width: narrow() ? innerWidth - 64 : 460, height: 300, show: x.show }) : calm(plainArt(x) ?? drawContent(x, ctx(true))); }
    });
    if (!open && $("[data-live]", el)) options.paint(el);
    const back = from && $(`[data-draft="${CSS.escape(from)}"]`, el); if (back) { back.focus({ preventScroll: true }); try { back.setSelectionRange(...sel); } catch { /* 数の欄 */ } }
    if ($(".dc", el)) $(".dc", el).scrollTop = top;
    lock(el);
  }
  /** まず1周の画面。 */
  function drawLap({ top = false } = {}) {
    const el = $("#road"), from = document.activeElement, draft = from?.dataset?.draft, sel = draft && [from.selectionStart, from.selectionEnd]; if (open) return;
    const pad = narrow() ? 24 : innerWidth <= 1180 ? 40 : 80, step = lapStep(c, lapAt);
    el.innerHTML = lapView({ S, c, step, drafts, link, aiTab, live: adapter.live === true, locked: locked(), small: narrow(), width: Math.min(1320, innerWidth - pad), height: el.clientHeight, home: link?.home === true, asset: name => urls.get(name) ?? null, screen: (id, scale) => options.live(id, scale) });
    if ($("[data-live]", el)) options.paint(el);
    const back = draft && $(`[data-draft="${CSS.escape(draft)}"]`, el); if (back) { back.focus({ preventScroll: true }); back.setSelectionRange(...sel); }
    if (top) { el.scrollTop = 0; if (narrow()) scrollTo(0, 0); $("h1", el)?.focus({ preventScroll: true }); }
    tick(); lock(el);
  }
  function goLap(step) { lap = true; map = false; lapAt = step; now(); drawLap({ top: true }); place(); }
  /** 待っている間、何分たったかを出す。 */
  function tick() { $$("[data-since]").forEach(e => { const s = Math.max(0, Math.round((Date.now() - +e.dataset.since) / 1000)); e.textContent = `${Math.floor(s / 60)}分${String(s % 60).padStart(2, "0")}秒たった`; }); }
  setInterval(tick, 1000);
  const aiPop = () => `<h2>AIとつなぐ</h2>${connectView(link, aiTab, !!lapOf(c))}`;
  /** 段階を開く、閉じる。項目を開く、閉じる。 */
  function goPhase(id) { phase = phase === id ? null : id; item = null; road(); $(`[data-phase="${id}"]`)?.focus({ preventScroll: true }); reveal(phase && `[data-phase="${id}"]`); place(); }
  function goItem(k) {
    const back = item; map = false; lap = false; closePop(); item = k || null; if (k) phase = S.phases[S.phaseOf(k)].id;
    if (k && !r.needed.has(k)) return openArtifact(k);
    now(); road(); if (k) $(".dt")?.focus({ preventScroll: true }); else $(`[data-item="${back}"]`)?.focus({ preventScroll: true });
    if (!narrow()) reveal(k ? ".pn" : null); else if (!k) reveal(`[data-item="${back}"]`); place();
  }
  const reveal = at => { const e = at && $(at, $("#road")); if (e) e.scrollIntoView({ block: "nearest", behavior: "instant" }); };
  /** 開いている場所を、番地に残す。読み直しても、AIが渡したURLからも、同じ所が開く。 */
  function place() { const hash = lap && lapAt ? "#lap=" + lapAt : item ? "#item=" + item : phase ? "#phase=" + phase : ""; if (framed) adapter.place?.(hash); else history.replaceState(null, "", hash || location.pathname + location.search); }
  function fromHash() { const [, kind, id] = /^#(item|phase|lap)=([\w-]+)$/.exec(location.hash) ?? []; if (kind === "lap" && lapOf(c)) { lap = true; lapAt = id; } else if (kind === "item" && S.keys.includes(id) && r.needed.has(id)) { lap = false; item = id; phase = S.phases[S.phaseOf(id)].id; } else if (kind === "phase" && S.phases.some(p => p.id === id)) { lap = false; phase = id; item = null; } }

  /* ───── 盤面 ───── */
  const byline = i => i.cur ? `第${i.cur.v}版・${i.cur.by.kind === "ai" ? "AI" : i.cur.by.kind === "human" ? "人" : "道具"}` : S.made(i.key) ? "" : "人が渡す";
  // 触れる画面は、引いた盤面と版の比較では、文で出す
  const plainArt = content => { const d = decisionsOf(c, content); return d ? `<div class="art">${options.brief(c.board, d)}</div>` : content.view === "live" ? `<div class="art"><p>${content.show === "base" ? "いまの画面を、触れる形で写した物" : "決めたことを重ねた、触れる画面"}</p></div>` : null; };
  function card(k) {
    const i = r.info[k], p = L.pos[k], mine = isMine(k), here = r.next?.key === k, hit = impact?.list.find(x => x.key === k);
    const cls = ["uxw-card", stateCls(k), p.slim ? "is-slim" : "", mine ? "is-mine" : "", here ? "is-here" : "", fresh.has(k) ? "is-fresh" : "", impact ? impact.key === k ? "is-source" : hit ? "is-hit" : "is-dim" : ""].join(" ");
    const flag = here ? `次はこれ` : mine ? "あなたの番" : "", gaps = i.gaps.length;
    const small = i.cur ? ctx(true) : null, content = i.cur?.content;
    const body = !i.cur ? `<p class="none">${esc(S.made(k) ? S.skill(k).description : "人が渡す物")}</p>` : plainArt(content) ?? drawContent(content, small);
    return `<article class="${cls}" style="left:${p.x}px;top:${p.y}px;width:${p.w}px;height:${p.h}px" data-art="${k}" role="button" tabindex="0" aria-label="${esc(n(k))}、${esc(stateName(k))}${mine ? "、あなたの番" : ""}${gaps ? `、抜け${gaps}件` : ""}">
      ${flag ? `<span class="flag ${mine ? "is-mine" : ""}">${flag}${here && mine ? "・あなた" : ""}</span>` : ""}${hit ? `<span class="flag is-hit">${hit.already ? "もう古い" : "古くなる"}</span>` : ""}
      <header><h2>${esc(n(k))}</h2>${p.slim ? `<span class="st">${i.cur ? `${mark(k)}使わない` : "使わない"}</span>` : `<span class="st">${mark(k)}${esc(stateName(k))}</span>`}</header>
      ${p.slim ? "" : `<div class="tile"><div class="mic">${i.cur ? drawMicro(content, small) : ""}</div><footer>${gaps ? `<b class="gap">抜け ${gaps}</b>` : ""}<span>${esc(byline(i))}</span></footer></div>
      <div class="body"><div class="fit">${body}</div></div><footer class="bf">${gaps ? `<b class="gap">抜け ${gaps}</b>` : ""}<span>${esc(byline(i))}</span></footer>`}</article>`;
  }
  function wires() {
    const { pos } = L, hits = new Set(impact ? [impact.key, ...impact.list.map(x => x.key)] : []);
    $("#wires").innerHTML = Object.keys(pos).filter(k => !pos[k].slim).flatMap(k => linksOf(k).filter(a => pos[a] && !pos[a].slim).map(a => {
      const p = pos[a], q = pos[k], x1 = p.x + p.w, y1 = p.y + p.h / 2, x2 = q.x, y2 = q.y + q.h / 2, back = x2 <= x1, m = back ? 220 : Math.max(75, (x2 - x1) / 2);
      const d = back ? `M${x1} ${y1}C${x1 + m} ${y1} ${x2 - m} ${y2} ${x2} ${y2}` : `M${x1} ${y1}C${x1 + m} ${y1} ${x2 - m} ${y2} ${x2} ${y2}`;
      const on = impact ? hits.has(a) && hits.has(k) : r.next?.key === k || r.next?.key === a, old = r.info[a].state === "Stale" || r.info[k].moved.some(x => x.key === a);
      return `<path d="${d}" class="${on ? "is-on" : ""} ${old ? "is-old" : ""} ${impact && !on ? "is-dim" : ""}" vector-effect="non-scaling-stroke"/>`;
    })).join("");
  }
  function board() { $("#cards").innerHTML = Object.keys(L.pos).sort((a, b) => L.pos[a].x - L.pos[b].x || L.pos[a].y - L.pos[b].y).map(card).join(""); wires(); document.body.classList.toggle("is-impact", !!impact); }

  /* ───── スマホ。盤面を縮めず、番の順に並べる ───── */
  function line() {
    const used = new Set(), take = (title, keys, open_ = true) => { const l = keys.filter(k => !used.has(k)); l.forEach(k => used.add(k)); return l.length ? open_ ? `<section><h2>${title}<span>${l.length}</span></h2>${l.map(item).join("")}</section>` : `<details><summary>${title}<span>${l.length}</span></summary>${l.map(item).join("")}</details>` : ""; };
    const item = k => { const i = r.info[k], s = i.step, hit = impact?.list.some(x => x.key === k); return `<button class="it ${stateCls(k)} ${isMine(k) ? "is-mine" : ""} ${fresh.has(k) ? "is-fresh" : ""} ${hit ? "is-hit" : ""}" data-open="${k}"><b>${esc(n(k))}</b><span class="st">${mark(k)}${esc(stateName(k))}</span><small>${isMine(k) ? SHORT[s.act] : i.state === "Stale" && i.cur ? esc(why(k)) : s && !s.ready ? `${esc(s.waits.map(n).join("・"))}を待っている` : esc(byline(i))}</small>${i.gaps.length ? `<em class="gap">抜け ${i.gaps.length}</em>` : ""}</button>`; };
    if (impact) { const hits = impact.list.map(x => x.key); $("#line").innerHTML = take(`「${esc(n(impact.key))}」を変えると古くなる`, hits.filter(k => r.needed.has(k))) + take("この経路では使わない", hits); return; }
    const steps = r.steps.map(s => s.key), order = [...S.keys].sort((a, b) => S.columns[a] - S.columns[b]), stale = order.filter(k => r.info[k].cur && r.info[k].state === "Stale" && r.needed.has(k));
    $("#line").innerHTML = take("あなたの番", r.mine.map(s => s.key)) + take("AIの番", r.ais.map(s => s.key)) + take("古くなった", stale) + take("順番を待っている", steps) + take("済み", order.filter(k => r.needed.has(k))) + take("この経路では使わない", order.filter(k => S.made(k) || latest(c, k)), false);
  }

  /* ───── 開いた成果物 ───── */
  const memoOf = at => c.memo[at] ? `<button class="memo" data-do="memo" data-v="${esc(at)}">${esc(c.memo[at])}</button>` : "";
  const person = b => `${b.kind === "ai" ? "AI" : b.kind === "human" ? "人" : "道具"}<span>${esc(b.name.replace(/^AI（(.*)）$/, "$1"))}</span>`;
  const li = items => items.length ? `<ul>${items.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : '<p class="hole">書かれていない</p>';
  function stageBody(k, cur, width, height) {
    if (!cur) return `<div class="empty"><h3>まだ無い</h3><p>${esc(S.made(k) ? S.skill(k).description : "人が渡す物。AIは作らない。")}</p><div class="acts">${S.made(k) ? `<button class="pri" data-do="hand">AIに渡す</button>` : ""}<button data-do="edit">成果物を入れる</button></div></div>`;
    const content = cur.content;
    if (c.board && screen && content.view === "live") return options.shape({ width, height, show: content.show });
    if (c.board && screen && content.view === "decisions") {
      optionsOf = content;
      const q = c.board.questions, d = decisionsOf(c, content), t = tab ?? openQuestions(c, content)[0]?.id ?? q[0].id, kept = content.ledger?.decisions?.length; tab = t;
      const nav = [["=fact", "事実"], ...q.map((x, i) => [x.id, `<i class="${picked(d, x.id) ? "is-go" : ""}"></i>${i + 1} ${esc(x.nav)}`]), ["=scope", "範囲"], ["=shape", esc(c.board.result.title)], ...(kept ? [["=kept", "決めたことの扱い"]] : [])];
      const room = { width, height };
      return `<nav class="qs">${nav.map(([id, text]) => `<button data-tab="${id}" aria-current="${t === id}">${text}</button>`).join("")}</nav>${t === "=scope" ? options.scopeList() : t === "=fact" ? options.factList() : t === "=shape" ? options.shape(room) : t === "=kept" ? drawContent(content, ctx(false, cur === latest(c, k))) : options.question(t, room)}`;
    }
    return drawContent(content, ctx(false, cur === latest(c, k)));
  }
  function inspector(k, cur, isLatest) {
    const i = r.info[k], s = i.step, hits = i.cur ? impactOf(S, c, k) : [], skip = i.cur ? skippedInputs(S, c, k) : [], versions = c.artifacts[k]?.versions ?? [];
    const part = (t, body, cls = "") => `<section class="${cls}"><h3>${t}</h3>${body}</section>`;
    const acts = !i.cur ? "" : !isLatest ? `<button data-do="latest">いまの版へ</button>` : i.state === "Stale" ? `${i.moved.length || i.cur.rejected ? `<button class="pri" data-do="asis">このまま使える</button>` : ""}${S.made(k) ? `<button data-do="hand">AIに作り直させる</button>` : `<button data-do="edit">新しい版を入れる</button>`}`
      : decisionsOf(c, i.cur.content) || i.state === "Unknown" ? "" : `<button class="${isMine(k) ? "pri" : ""}" data-do="ok">確かめた</button><button data-do="ng">違う</button>${s?.act === "remake" && s.ready ? `<button class="pri" data-do="hand">AIに作り直させる</button>` : ""}`;
    return `<section class="sum"><p class="st">${mark(k)}<b>${esc(stateName(k))}</b></p><p>${esc(why(k))}</p>${s && !s.ready && i.state !== "Stale" ? `<p class="wt">先に決まる物：${s.waits.map(a => `<button data-open="${a}">${esc(n(a))}</button>`).join("")}</p>` : ""}${acts ? `<div class="acts">${acts}</div>` : ""}<div class="judge"></div>${i.cur && isLatest ? `<div class="acts sub"><button data-do="edit">中身を変える</button><button data-do="memo" data-v="${k}">メモ</button>${S.made(k) ? `<button data-do="hand">AIに渡す</button>` : ""}</div>${memoOf(k)}` : ""}</section>
      ${i.gaps.length ? part(`抜け ${i.gaps.length}`, `<ul class="gl">${i.gaps.map((g, x) => `<li><button data-gap="${k}:${x}">${esc(gapTitle(g))}<span>${esc(g.at.label ?? "")}</span></button></li>`).join("")}</ul>`, "gp") : ""}
      ${i.cur && isLatest ? part(`ここを変えると${hits.length ? `、${counted(hits.map(h => h.key)).text}が古くなる` : ""}`, hits.length ? `<p class="chips">${hits.map(h => `<button data-open="${h.key}" class="${h.already ? "is-old" : ""}">${esc(n(h.key))}</button>`).join("")}</p><button class="tx" data-do="impact">盤面で見る</button>` : "<p>古くなる物は無い</p>") : ""}
      ${cur ? part("版", `<ol class="vs">${[...versions].reverse().map(v => `<li><button data-ver="${v.v}" aria-current="${v === cur}"><b>第${v.v}版</b><span>${esc(v.at)}</span></button></li>`).join("")}</ol>${versions.length > 1 ? `<button class="tx" data-do="versus">版を比べる</button>` : ""}`) : ""}
      ${cur ? part("だれが作ったか", `<p class="who">${person(cur.by)}</p>`) + part("確かめ方", `<p>${esc(cur.verdict ? `${cur.verdict.at} に人が判断：${{ proved: "実物や現場で確かめた", read: "読んで、合っていると判断した", wrong: "違う" }[cur.verdict.verdict]}${cur.verdict.why ? "。" + cur.verdict.why : ""}` : cur.check || "書かれていない")}</p>`) + part("何をもとに", li(cur.basis)) : ""}
      ${cur ? part("使った物", `<ul class="in">${Object.entries(cur.inputs ?? {}).map(([a, v]) => { const m = latest(c, a)?.v !== v; return `<li class="${m ? "is-old" : ""}"><button data-open="${a}">${esc(n(a))}</button><span>第${v}版${m ? `（いまは第${latest(c, a)?.v ?? "–"}版）` : ""}</span></li>`; }).join("") || "<li>無い</li>"}${isLatest ? skip.map(a => `<li class="is-skip"><button data-open="${a}">${esc(n(a))}</button><span>使っていない</span></li>`).join("") : ""}</ul>`) : part("要る物", `<ul class="in">${(S.made(k) ? S.skill(k).requires : []).map(a => `<li><button data-open="${a}">${esc(n(a))}</button><span>${esc(stateName(a))}</span></li>`).join("") || "<li>無い</li>"}</ul>`)}
      ${cur ? part("これが違えば覆る", li(cur.overturn)) + part("分かっていないこと", li(cur.open)) : ""}
      ${S.made(k) ? part("使う能力", `<p class="sk"><code>ux-${esc(S.provider[k])}</code>${esc(S.skill(k).description)}</p>`) : ""}`;
  }
  function stage() {
    const el = $("#stage"); el.hidden = !open; document.body.classList.toggle("is-open", !!open);
    if (!open) { el.innerHTML = ""; return; }
    const k = open, versions = c.artifacts[k]?.versions ?? [], cur = versions.find(v => v.v === shown) ?? versions.at(-1) ?? null, isLatest = cur === (versions.at(-1) ?? null);
    const side = $(".ins", el)?.scrollTop ?? 0, main = $(".art-pane", el)?.scrollTop ?? 0, same = el.dataset.key === `${k}/${tab}/${shown}/${!!versus}`;
    const width = narrow() ? innerWidth - 32 : innerWidth - 372 - 64, height = innerHeight - 330;
    optionsOf = null;
    const body = versus ? compareView(k) : stageBody(k, cur, width, height);
    el.innerHTML = `<header><button data-do="close" class="bk">← ${map ? narrow() ? "一覧" : "つながり" : "道のり"}</button><h2 id="st-name">${esc(n(k))}</h2>${cur && !isLatest ? `<span class="old">第${cur.v}版（前の版）</span>` : ""}${isMine(k) ? '<span class="flag is-mine">あなたの番</span>' : ""}<span class="sp"></span><span class="sv"></span><button data-step="-1" aria-label="前の成果物">‹</button><button data-step="1" aria-label="次の成果物">›</button></header><div class="cols"><div class="art-pane" tabindex="-1">${body}</div><aside class="ins">${inspector(k, cur, isLatest)}</aside></div>`;
    el.dataset.key = `${k}/${tab}/${shown}/${!!versus}`;
    if (same) { $(".ins", el).scrollTop = side; $(".art-pane", el).scrollTop = main; }
    if ($("[data-live],[data-upcard]", $(".art-pane", el))) options.paint($(".art-pane", el));
    if (!isLatest) $$(".opt .acts button,.scope button,.qh button", el).forEach(b => { b.disabled = true; });
    lock(el); showStatus();
  }
  function compareView(k) {
    const v = c.artifacts[k].versions, a = v.find(x => x.v === versus[0]), b = v.find(x => x.v === versus[1]), diff = compareContent(a.content, b.content);
    const pick = (side, cur) => `<select data-vs="${side}" aria-label="比べる版">${v.map(x => `<option value="${x.v}" ${x === cur ? "selected" : ""}>第${x.v}版　${esc(x.at)}</option>`).join("")}</select>`, KIND = { gone: "消えた", new: "増えた", changed: "変わった" };
    const draw_ = x => plainArt(x.content) ?? drawContent(x.content, ctx(false));
    return `<div class="vsh"><h3>変わったところ ${diff.length}</h3><button data-do="versus">比べるのをやめる</button></div><ul class="df">${diff.slice(0, 60).map(d => `<li class="is-${d.kind}"><i>${KIND[d.kind]}</i><span>${d.kind === "changed" ? `<s>${esc(d.from.slice(0, 160))}</s> → ` : ""}${esc(d.text.slice(0, 160))}</span></li>`).join("") || "<li>同じ中身</li>"}</ul><div class="vs2"><div>${pick(0, a)}${draw_(a)}</div><div>${pick(1, b)}${draw_(b)}</div></div>`;
  }
  function openArtifact(k, where) {
    if (!r.info[k]) return;
    $$("#road .judge").forEach(x => { x.innerHTML = ""; });
    if (open !== k) { tab = null; shown = null; versus = null; }
    open = k; impact = null; closePop();
    if (where?.decision && c.board) tab = "=kept";
    board(); stage();
    if (!where) return $(".art-pane")?.focus({ preventScroll: true });
    const ids = [where.story && `miss:${where.story}`, where.op && `miss:${where.object}.${where.op}`, where.story && `story:${where.story}`, where.op && `op:${where.object}.${where.op}`, where.attribute && `attr:${where.object}.${where.attribute}`, where.decision && `decision:${where.decision}`, where.edge && `edge:${where.edge}`, where.stage && `stage:${where.stage}`, where.part && `part:${where.part}`, where.part === "fixed" && `fixed:${where.index}`, k === "content" && `row:${where.index}`].filter(Boolean);
    const spot = ids.flatMap(id => $$(`[data-at="${CSS.escape(id)}"]`, $("#stage"))).find(e => e.offsetParent);
    if (spot) { spot.scrollIntoView({ block: "center" }); spot.classList.add("is-lit"); setTimeout(() => spot.classList.remove("is-lit"), 2600); }
  }
  function closeStage() { const back = open; open = null; versus = null; shown = null; tab = null; stage(); if (!map) road(); if (back) $(!map ? `#road [data-item="${back}"]` : narrow() ? `#line [data-open="${back}"]` : `[data-art="${back}"]`)?.focus({ preventScroll: true }); }

  /* ───── 見落とし ───── */
  const gapTitle = g => g.at.artifact === "flow" && (g.at.story || g.at.op) ? "流れに入っていない" : g.at.op ? "どうするか決まっていない" : g.at.attribute ? "だれが決めるか空欄" : g.at.decision ? "本人に確かめずにやめた" : g.at.artifact === "content" ? "実際の件数が無い" : g.at.part === "reference" ? "まだ比べていない" : g.at.part === "fixed" ? "固定した値の扱いが空欄" : g.at.edge ? "うまくいかないときが未検討" : g.at.stage ? "時期が空欄" : "書き方の抜け";
  function gapsPop() {
    const list = usedGaps(), rest = r.checks.all.length - list.length, by = new Map(); list.forEach(g => { const t = gapTitle(g); by.set(t, [...(by.get(t) ?? []), g]); });
    const rank = ["流れに入っていない", "本人に確かめずにやめた", "どうするか決まっていない", "だれが決めるか空欄"], at = t => rank.indexOf(t) < 0 ? 9 : rank.indexOf(t);
    const none = !r.checks.coverage ? `<p class="na">体験・扱う対象・流れがそろうと、網羅の検査が動く。いまは${["experience", "objects", "flow"].filter(k => !latest(c, k)).map(n).join("・")}が無い。</p>` : "";
    return `<h2>見落とし ${list.length}</h2>${none}${rest ? `<p class="na">この経路で使わない成果物に、ほか${rest}件</p>` : ""}${[...by].sort((a, b) => at(a[0]) - at(b[0])).map(([t, l]) => `<section><h3>${t}<span>${l.length}</span></h3>${l.map(g => { const s = ctx().story(g.at.story); return `<button data-gap="${g.at.artifact}:${r.info[g.at.artifact].gaps.indexOf(g)}"><b>${esc(g.at.label ?? g.text)}</b>${s?.note ? `<span>${esc(s.note)}</span>` : ""}<small>${esc(n(g.at.artifact))}</small></button>`; }).join("")}</section>`).join("")}`;
  }

  /* ───── 重ねて出す小さな箱 ───── */
  let popName = null;
  function pop(name) {
    if (popName === name) return closePop();
    if (narrow()) hush();
    popName = name; const el = $("#pop"); el.hidden = false; el.className = "p-" + name;
    if (name === "gaps") el.innerHTML = gapsPop();
    if (name === "ai") el.innerHTML = aiPop();
    if (name === "route") el.innerHTML = `<h2>どこまで進めるか</h2><div class="rt">${Object.keys(stack.playbooks).map(k => `<label><input type="checkbox" data-route="${k}" ${c.routes.includes(k) ? "checked" : ""}><span>${esc(S.route(k))}</span></label>`).join("")}</div>${Object.entries(c.extra).filter(([, v]) => v.length).map(([k, v]) => `<p class="na">足した順番：「${esc(n(k))}」の前に「${esc(v.map(n).join("・"))}」。${esc(c.extraReason ?? "")}</p>`).join("")}<p class="na">UX Stack ${esc(S.version)}</p>`;
    if (name === "case") el.innerHTML = `<h2>${esc(c.title)}</h2><p class="na">${esc(adapter.kind === "host" ? `変更は、${adapter.keeper}に残る` : adapter.status().label)}</p>${undo.length ? `<button data-do="undo">元に戻す：${esc(undo.at(-1).what)}</button>` : ""}<button data-do="edit-new">成果物を手で入れる</button>${adapter.live ? "" : '<button data-do="export">変更を書き出す</button><button data-do="import">変更を読み戻す</button><button data-do="reset">この案件を最初に戻す</button>'}`;
    lock(el); el.tabIndex = -1; el.focus({ preventScroll: true });
  }
  function closePop() { popName = null; $("#pop").hidden = true; }

  /* ───── 入れる・渡す ───── */
  const dlg = $("#dlg");
  const impactLine = k => { if (!latest(c, k)) return ""; const l = impactOf(S, c, k).filter(x => !x.already); return l.length ? `<p class="imp"><b>${counted(l.map(x => x.key)).text}が古くなる</b>${l.map(x => `<span>${esc(n(x.key))}</span>`).join("")}</p>` : '<p class="imp">古くなる物は無い</p>'; };
  const chooser = (id, k, only = () => true) => `<select id="${id}" aria-label="成果物">${[...S.keys].filter(only).sort((a, b) => S.columns[a] - S.columns[b]).map(x => `<option value="${x}" ${x === k ? "selected" : ""}>${esc(n(x))}</option>`).join("")}</select>`;
  function editDialog(k, mode = latest(c, k) ? "now" : "paste") {
    const cur = latest(c, k), text = mode === "now" && cur ? ["markdown"].includes(cur.content.view) ? cur.content.text : JSON.stringify(cur.content, null, 1) : "";
    dlg.className = "d-edit";
    dlg.innerHTML = `<form method="dialog"><h2>${cur ? "中身を変える" : "成果物を入れる"}</h2><div class="r1">${chooser("e-key", k)}<div class="tabs">${[["now", "いまの中身"], ["paste", "貼り付け"], ["file", "ファイル"], ["link", "リンク"]].filter(([m]) => m !== "now" || cur).map(([m, t]) => `<button type="button" data-mode="${m}" aria-pressed="${m === mode}">${t}</button>`).join("")}</div></div>
      ${mode === "file" ? `<label class="file"><input type="file" id="e-file" accept=".md,.txt,.json,.html,.htm,image/*"><span>Markdown・JSON・HTML・画像</span></label>` : mode === "link" ? `<input id="e-url" type="url" placeholder="https://" aria-label="リンク"><input id="e-title" placeholder="名前" aria-label="名前">` : `<textarea id="e-text" aria-label="中身" placeholder="Markdown、JSON、HTML">${esc(text)}</textarea>`}
      <fieldset><legend>作ったのは</legend><label><input type="radio" name="by" value="human" ${mode === "now" || !S.made(k) ? "checked" : ""}>人</label><label><input type="radio" name="by" value="ai" ${mode !== "now" && S.made(k) ? "checked" : ""}>AI（仮説として入れる）</label></fieldset>
      <div id="e-imp">${impactLine(k)}</div><p class="er" role="alert"></p><div class="acts"><button type="button" data-do="dlg-close">やめる</button><button type="button" class="pri" data-do="edit-ok">${cur ? `第${cur.v + 1}版にする` : "入れる"}</button></div></form>`;
    dlg.dataset.mode = mode; if (!dlg.open) dlg.showModal();
  }
  const readFile = (f, as) => new Promise((ok, no) => { const q = new FileReader(); q.onload = () => ok(q.result); q.onerror = () => no(q.error); as === "url" ? q.readAsDataURL(f) : q.readAsText(f); });
  async function editOk() {
    const err = t => { $(".er", dlg).textContent = t; }, k = $("#e-key").value, mode = dlg.dataset.mode, human = $('[name=by]:checked', dlg).value === "human";
    let got;
    if (mode === "file") {
      const f = $("#e-file").files[0]; if (!f) return err("ファイルを選んでください");
      if (/^image\//.test(f.type)) got = { key: k, content: { view: "image", name: f.name, data: await readFile(f, "url") } };
      else { const t = await readFile(f); got = /\.html?$/i.test(f.name) ? { key: k, content: { view: "html", name: f.name, html: t } } : readResult(S, t, k); }
    } else if (mode === "link") { const url = $("#e-url").value.trim(); if (!/^https?:\/\/\S+$/i.test(url)) return err("https:// で始まるリンクを入れてください"); got = { key: k, content: { view: "link", url, title: $("#e-title").value.trim() } }; }
    else { const t = $("#e-text").value; got = /^\s*(<!doctype html|<html)/i.test(t) ? { key: k, content: { view: "html", html: t } } : readResult(S, t, k); }
    if (got.error) return err(got.error);
    take(got, human, mode === "now");
  }
  function take(got, human, edited) {
    const prev = latest(c, got.key), same = edited && prev ? prev : null;
    dlg.close();
    change(`「${n(got.key)}」を${prev ? `第${prev.v + 1}版にした` : "入れた"}`, () => {
      addVersion(S, c, got.key, { content: got.content, by: human ? me() : { kind: "ai", name: "AI（渡した結果）" }, state: human ? "Valid" : "Hypothesis", basis: got.basis ?? same?.basis ?? [], overturn: got.overturn ?? same?.overturn ?? [], open: got.open ?? same?.open ?? [], inputs: got.inputs && Object.keys(got.inputs).length ? got.inputs : undefined, check: human ? "人が入れた" : "まだ人が確かめていない" });
      options.reset(); shown = null; versus = null;
    }, { on: got.key });
    if (!fresh.size) openArtifact(got.key);
  }
  function handDialog(k, mode = "out") {
    k ??= r.ais[0]?.key ?? r.steps.find(s => s.who === "ai")?.key ?? r.steps.find(s => S.made(s.key))?.key ?? Object.values(S.stack.skills)[0].output;
    dlg.className = "d-hand"; const lack = [...(S.skill(k)?.requires ?? []), ...(c.extra?.[k] ?? [])].filter(a => !r.usable.has(a)), text = requestText(S, c, r, k);
    dlg.innerHTML = `<form method="dialog"><h2>AIに渡す</h2><div class="r1">${chooser("h-key", k)}<div class="tabs"><button type="button" data-hand="out" aria-pressed="${mode === "out"}">依頼文</button><button type="button" data-hand="in" aria-pressed="${mode === "in"}">戻った物を入れる</button></div></div>
      ${mode === "out" ? `<p class="imp">${lack.length ? `<b>まだ確かでない入力</b>${lack.map(a => `<span>${esc(n(a))}</span>`).join("")}` : "<b>入力はそろっている</b>"}</p><textarea id="h-text" readonly aria-label="依頼文">${esc(text)}</textarea>` : `<div id="e-imp">${impactLine(k)}</div><textarea id="h-back" aria-label="戻った物" placeholder="AIの返事を、そのまま貼る"></textarea>`}
      <p class="er" role="alert"></p><div class="acts"><button type="button" data-do="dlg-close">閉じる</button>${mode === "out" ? '<button type="button" class="pri" data-do="copy">写す</button>' : '<button type="button" class="pri" data-do="hand-ok">仮説として入れる</button>'}</div></form>`;
    dlg.dataset.hand = mode; if (!dlg.open) dlg.showModal();
  }
  function memoDialog(at) { dlg.className = "d-memo"; dlg.innerHTML = `<form method="dialog"><h2>メモ</h2><textarea id="m-text" aria-label="メモ">${esc(c.memo[at] ?? "")}</textarea><div class="acts"><button type="button" data-do="dlg-close">やめる</button><button type="button" class="pri" data-do="memo-ok" data-v="${esc(at)}">残す</button></div></form>`; dlg.showModal(); $("#m-text").focus(); }
  function noteDialog(title, value, done) {
    dlg.className = "d-memo"; dlg.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2><textarea id="m-text" aria-label="${esc(title)}">${esc(value ?? "")}</textarea><div class="acts"><button type="button" data-do="dlg-close">やめる</button><button type="button" class="pri" data-do="note-ok">残す</button></div></form>`;
    dlg.run = () => { const text = $("#m-text").value.trim(); dlg.close(); if (text !== (value ?? "")) done(text); }; dlg.showModal(); $("#m-text").focus();
  }
  function pickDialog(q, v, run) {
    const l = impactOf(S, c, "decisions").filter(x => !x.already); if (!l.length) return run();
    const o = q && boardIndex(c).options.get(`${q}.${v}`)?.option;
    dlg.className = "d-ask"; dlg.innerHTML = `<form method="dialog"><h2>${o ? `「${esc(o.name)}」に変える` : "範囲を変える"}</h2>${impactLine("decisions")}<div class="acts"><button type="button" data-do="dlg-close">やめる</button><button type="button" class="pri" data-do="ask-ok">変える</button></div></form>`; dlg.run = run; dlg.showModal();
  }
  function judgeForm(verdict) {
    const box = $(open ? "#stage .judge" : "#road .judge"), l = verdict === "wrong" ? impactOf(S, c, here()).filter(x => !x.already) : [];
    box.innerHTML = `<div class="jf">${verdict === "wrong" ? `${impactLine(here())}<label>何が違うか<input id="j-why"></label><div class="acts"><button class="pri" data-do="wrong">違うとする</button><button data-do="judge-close">やめる</button></div>` : `<label>どう確かめたか<input id="j-why"></label><div class="acts col"><button class="pri" data-do="proved">実物や現場で確かめた</button><button data-do="read">読んで、合っていた</button></div>`}</div>`;
    $("#j-why").focus();
  }

  /* ───── 書き出しと読み戻し ───── */
  function save(name, data) { const a = document.createElement("a"), url = URL.createObjectURL(new Blob([data], { type: "application/json" })); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); }
  const SHEETS = {
    work: ["変更", () => workOf(base, c), `${bundled.id}.work.json`], coverage: ["網羅の照合表", () => coverageSheet(c), "coverage.json"], ledger: ["見せる前の照合表", () => showSheet(c, !!r.checks.coverage), "ledger.json"]
  };
  function exportDialog(kind = "work") {
    dlg.className = "d-export"; dlg.dataset.kind = kind;
    dlg.innerHTML = `<form method="dialog"><h2>書き出す</h2><div class="r1"><div class="tabs">${Object.entries(SHEETS).map(([k, [t]]) => `<button type="button" data-sheet="${k}" aria-pressed="${k === kind}">${t}</button>`).join("")}</div></div><textarea id="x-text" readonly aria-label="書き出した中身">${esc(JSON.stringify(SHEETS[kind][1](), null, 1))}</textarea><div class="acts"><button type="button" data-do="dlg-close">閉じる</button>${framed ? "" : '<button type="button" data-do="export-file">ファイルに残す</button>'}<button type="button" class="pri" data-do="copy">写す</button></div></form>`;
    if (!dlg.open) dlg.showModal();
  }
  function importDialog() {
    dlg.className = "d-import";
    dlg.innerHTML = `<form method="dialog"><h2>変更を読み戻す</h2><textarea id="i-text" aria-label="書き出した中身" placeholder="書き出した JSON を貼る"></textarea><input type="file" id="i-file" accept=".json" aria-label="ファイル"><p class="er" role="alert"></p><div class="acts"><button type="button" data-do="dlg-close">やめる</button><button type="button" class="pri" data-do="import-ok">読み戻す</button></div></form>`;
    dlg.showModal();
  }
  const leftText = left => `前の版での変更のうち、${Object.keys(left).map(k => `「${n(k)}」`).join("")}は、案件の側が新しくなっているため外しました。`;
  function importOk() {
    const err = t => { $(".er", dlg).textContent = t; }; let data;
    try { data = JSON.parse($("#i-text").value); } catch { return err("JSON として読めません"); }
    if (data?.schema === "uxw.case/1" || data?.schema === "uxw.case/2") return err("これは案件のファイルです。案件は、フォルダに置いて npx @unson/ux-workbench build で組み立ててください（0.1 の形は npx @unson/ux-workbench upgrade で移せます）");
    const got = applyWork(S, base, data, me()); if (got.error) return err(got.error);
    dlg.close(); options.reset(); leftOver = got.left; if (got.left) notice = leftText(got.left);
    change("変更を読み戻した", () => { c = got.case; }, { stay: true }); open = null; draw(); fitAll();
  }
  let toastTimer = 0;
  function hush() { clearTimeout(toastTimer); $("#toast").hidden = true; }
  function toast(text, back) { const el = $("#toast"); el.innerHTML = `<span>${esc(text)}</span>${back ? '<button data-do="undo">元に戻す</button>' : ""}`; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, back ? 12000 : 4000); }

  /* ───── カメラ ───── */
  const V = $("#view"), W = $("#world");
  function apply(glide) {
    W.classList.toggle("is-glide", !!glide); W.classList.toggle("is-far", cam.z < FAR);
    W.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.z})`; W.style.setProperty("--k", 1 / cam.z);
    let g = 24 * cam.z; while (g < 14) g *= 2; V.style.backgroundSize = `${g}px ${g}px`; V.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
    $("#zoom output").textContent = Math.round(cam.z * 100) + "%";
  }
  function fitZ() { const b = V.getBoundingClientRect(); return Math.min(1, (b.width - 56) / L.w, (b.height - 74) / L.h); }
  function fitAll(glide) { if (narrow() || !map) return; const b = V.getBoundingClientRect(), z = fitZ(); cam = { z, x: (b.width - L.w * z) / 2, y: 40 + Math.max(0, (b.height - 74 - L.h * z) / 2) }; apply(glide); }
  function zoomAt(z, x, y) { z = Math.min(1.5, Math.max(Math.min(.12, fitZ()), z)); const k = z / cam.z; cam = { z, x: x - (x - cam.x) * k, y: y - (y - cam.y) * k }; apply(); }
  V.addEventListener("wheel", e => { e.preventDefault(); const u = e.deltaMode === 1 ? 16 : 1, b = V.getBoundingClientRect(); if (e.ctrlKey || e.metaKey) zoomAt(cam.z * Math.exp(-Math.max(-60, Math.min(60, e.deltaY * u)) * .01), e.clientX - b.x, e.clientY - b.y); else { cam.x -= (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * u; cam.y -= (e.shiftKey && !e.deltaX ? 0 : e.deltaY) * u; apply(); } }, { passive: false });
  const fingers = new Map(); let moved = false, spread = 0;
  V.addEventListener("pointerdown", e => { if (e.button) return; fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size === 1) moved = false; if (fingers.size === 2) { const [a, b] = [...fingers.values()]; spread = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  addEventListener("pointermove", e => {
    const was = fingers.get(e.pointerId); if (!was) return;
    if (!moved && Math.hypot(e.clientX - was[0], e.clientY - was[1]) < 5) return;
    moved = true; V.classList.add("is-pan"); fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), o = V.getBoundingClientRect(); zoomAt(cam.z * d / (spread || d), (a[0] + b[0]) / 2 - o.x, (a[1] + b[1]) / 2 - o.y); spread = d; }
    else { cam.x += e.clientX - was[0]; cam.y += e.clientY - was[1]; apply(); }
  });
  const lift = e => { fingers.delete(e.pointerId); if (!fingers.size) V.classList.remove("is-pan"); };
  addEventListener("pointerup", lift); addEventListener("pointercancel", lift);
  V.addEventListener("click", e => { if (moved) { moved = false; e.stopPropagation(); e.preventDefault(); return; } const k = e.target.closest("[data-art]")?.dataset.art; if (k) openArtifact(k); else if (impact) { impact = null; draw(); } });

  /* ───── 操作 ───── */
  const ACT = {
    close: closeStage, latest: () => { shown = null; stage(); }, ok: () => judgeForm("ok"), ng: () => judgeForm("wrong"), "judge-close": () => { $$(".judge").forEach(x => { x.innerHTML = ""; }); },
    proved: () => verdict("proved"), read: () => verdict("read"), wrong: () => verdict("wrong"),
    asis: () => { const k = here(); change(`「${n(k)}」は、このまま使えるとした`, () => keepAsIs(c, k), { stay: true }); },
    edit: () => editDialog(open), hand: () => handDialog(here() ?? undefined),
    cp: async t => { t.textContent = await copyText($("#" + t.dataset.v).textContent) ? "写した" : "選んで写してください"; },
    "lap-copy": async t => { t.textContent = await copyText(sheetText(sheetOf(S, c))) ? "写した" : "写せませんでした"; },
    "lap-file": () => { adapter.go("file"); toast("ダウンロードを始めた。1つのHTMLなので、メールやチャットでそのまま渡せる"); },
    "lap-answer": () => {
      const got = lapAsks(c).map(a => [a, drafts.get(`${LAP_ITEM}/${a.id}`)?.trim()]).filter(([a, v]) => v && v !== a.answer?.text);
      got.forEach(([a]) => drafts.delete(`${LAP_ITEM}/${a.id}`)); lapAt = "pick";
      if (got.length) change(`${got.length}つの問いに答えた`, () => got.forEach(([a, v]) => answerAsk(S, c, LAP_ITEM, a.id, v, me())), { stay: true, late: true });
      hush(); goLap("pick");
    },
    "lap-pick": t => { const v = t.dataset.v, go = () => { hush(); goLap("sheet"); }; if (lapPick(c) === v) return go(); pickDialog(LAP_QUESTION, v, () => { lapAt = "sheet"; change("案を選んだ", () => reviseDecisions(S, c, pickOption(LAP_QUESTION, v), me()), { stay: true }); go(); }); },
    say: async t => { t.textContent = await copyText($("#say").textContent) ? "写した" : "写せませんでした"; },
    answer: () => sendAnswers((k, id, text) => answerAsk(S, c, k, id, text, me())), fill: fillHoles,
    "edit-new": () => { closePop(); editDialog(r.steps.find(s => !latest(c, s.key))?.key ?? r.next?.key ?? S.keys[0], "paste"); },
    impact: () => { const k = open; closeStage(); impact = { key: k, list: impactOf(S, c, k) }; map = true; now(); fitAll(true); draw(); if (narrow()) scrollTo(0, $("#line").offsetTop - 12); }, "impact-close": () => { impact = null; draw(); },
    versus: () => { const v = c.artifacts[open].versions; versus = versus ? null : [v.at(-2).v, v.at(-1).v]; stage(); },
    memo: t => memoDialog(t.dataset.v), "memo-ok": t => { const at = t.dataset.v, text = $("#m-text").value.trim(); dlg.close(); if (text === (c.memo[at] ?? "")) return; change(text ? "メモを残した" : "メモを消した", () => { if (text) c.memo[at] = text; else delete c.memo[at]; }, { stay: true }); },
    omemo: t => { const id = t.dataset.v, { letter, option } = boardIndex(c).options.get(id); noteDialog(`案${letter}　${option.name} へのメモ`, decisionsOf(c).memo[id], text => change(text ? "メモを残した" : "メモを消した", () => noteDecisions(c, x => { if (text) x.memo[id] = text; else delete x.memo[id]; }), { stay: true })); },
    owhy: t => { const q = t.dataset.v; noteDialog("選んだ理由（任意）", decisionsOf(c).why?.[q], text => { if (text.length > 200) return toast("理由は200文字までにする"); change(text ? "理由を残した" : "理由を消した", () => noteDecisions(c, giveReason(q, text)), { stay: true }); }); },
    oask: t => { const id = t.dataset.v; noteDialog("別の案を頼む", decisionsOf(c).ask[id], text => change(text ? "別の案を頼んだ" : "依頼を消した", () => noteDecisions(c, x => { if (text) x.ask[id] = text; else delete x.ask[id]; }), { stay: true })); },
    "note-ok": () => dlg.run(),
    fact: t => { const { q, v } = t.dataset, on = !!v, now = factState(decisionsOf(c), q); change("事実への判断を変えた", () => noteDecisions(c, x => { if (now === on) delete x.fact[q]; else x.fact[q] = on; }), { stay: true }); },
    pick: t => { const { q, v } = t.dataset; pickDialog(q, v, () => change("決定を変えた", () => reviseDecisions(S, c, pickOption(q, v), me()), { stay: true })); },
    scope: t => { const { q, v } = t.dataset; pickDialog(null, null, () => change("範囲を変えた", () => reviseDecisions(S, c, x => { x.scope[q] = !!v; }, me()), { stay: true })); },
    out: t => { const id = t.dataset.v, was = decisionsOf(c).no[id]; change(was ? "案を戻した" : "案を外した", () => noteDecisions(c, x => { if (was) delete x.no[id]; else x.no[id] = true; }), { stay: true }); },
    counts: () => { const rows = $$("[data-real]"), k = open; if (rows.some(x => x.value !== "" && !/^\d+$/.test(x.value))) return toast("件数は、0以上の整数で入れる");
      const all = rows.every(x => x.value !== ""); change(all ? "実際の件数を入れた" : "分かっている件数だけ入れた", () => { revise(S, c, k, x => rows.forEach(f => { x.rows[+f.dataset.real].real = f.value === "" ? null : +f.value; }), { state: all ? "Valid" : "Unknown", said: "件数は、人が入れた", by: me() }); if (all) latest(c, k).open = []; }, { stay: true }); },
    later: t => { const id = t.dataset.v, s = latest(c, "experience").content.stories.find(x => x.id === id), l = impactLine("experience"); dlg.className = "d-ask"; dlg.innerHTML = `<form method="dialog"><h2>「${esc(s.title)}」は、今回やらない</h2>${l}<input id="l-why" aria-label="理由" placeholder="理由"><p class="er" role="alert"></p><div class="acts"><button type="button" data-do="dlg-close">やめる</button><button type="button" class="pri" data-do="later-ok" data-v="${esc(id)}">あとでにする</button></div></form>`; dlg.showModal(); $("#l-why").focus(); },
    "later-ok": t => { const why = $("#l-why").value.trim(); if (!why) { $(".er", dlg).textContent = "理由を入れてください"; return; } dlg.close(); change("今回の範囲から外した", () => revise(S, c, "experience", x => { const s = x.stories.find(y => y.id === t.dataset.v); s.slice = "later"; s.reason = why; }, { said: "範囲は、人が決めた", by: me() }), { stay: true }); },
    approve: t => change("やめることを認めた", () => { const cur = latest(c, "decisions"), d = cur.content.ledger.decisions.find(x => x.id === t.dataset.v); d.approval = `本人の答え（${new Date().toLocaleDateString("sv-SE")}）`; }, { stay: true }),
    "dlg-close": () => dlg.close(), "ask-ok": () => { dlg.close(); dlg.run(); }, "edit-ok": editOk,
    "hand-ok": () => { const got = readResult(S, $("#h-back").value, $("#h-key").value); if (got.error) { $(".er", dlg).textContent = got.error; return; } take(got, false); },
    copy: async t => { const area = $("textarea", dlg), ok = await copyText(area.value); if (!ok) { area.focus(); area.select(); } t.textContent = ok ? "写した" : "選んだので、写してください"; },
    "status-copy": async t => { t.textContent = await copyText(JSON.stringify(workOf(base, c), null, 1)) ? "写した" : "「変更を書き出す」から写してください"; },
    "status-left": async t => { t.textContent = await copyText(JSON.stringify(leftOver, null, 1)) ? "写した" : "写せませんでした"; },
    "status-retry": keep, "status-close": () => { notice = ""; leftOver = null; showStatus(); },
    undo: () => { closePop(); takeBack(); }, export: () => { closePop(); exportDialog(); }, "export-file": () => save(SHEETS[dlg.dataset.kind][2], $("#x-text").value), import: () => { closePop(); importDialog(); }, "import-ok": importOk,
    reset: () => { closePop(); change("最初に戻した", () => { c = clone(base); options.reset(); }, { stay: true }); }
  };
  const here = () => open ?? item;
  /** 書いた問いだけを受け取る。1つも書いていなければ、何もしない。 */
  function sendAnswers(put) {
    const k = item, got = [...drafts].filter(([key, v]) => key.startsWith(k + "/") && v.trim()).map(([key, v]) => [key.slice(k.length + 1), v.trim()]);
    if (!got.length) { $("#road [data-draft]")?.focus(); return toast("答えを選ぶか、短く書く"); }
    got.forEach(([id]) => drafts.delete(`${k}/${id}`));
    change(`${got.length}つの問いに答えた`, () => got.forEach(([id, text]) => put(k, id, text)), { stay: true, late: true });
  }
  function fillHoles() {
    const k = item, holes = holeAsks(S, c, k), bad = holes.some(h => { const v = drafts.get(`${k}/${h.id}`)?.trim(); return v && v !== "分からない" && !/^\d+$/.test(v); }); if (bad) return toast("件数は、0以上の整数で入れる");
    const got = holes.filter(h => /^\d+$/.test(drafts.get(`${k}/${h.id}`)?.trim() ?? "")); if (!got.length) return toast("数を入れる。分からなければ、空のままでよい");
    const values = got.map(h => +drafts.get(`${k}/${h.id}`)); holes.forEach(h => drafts.delete(`${k}/${h.id}`));
    change("実際の件数を入れた", () => { revise(S, c, k, x => got.forEach((h, i) => { x[h.list][h.index][h.field] = values[i]; }), { state: got.length === holes.length ? "Valid" : "Unknown", said: "件数は、人が入れた", by: me() }); if (got.length === holes.length) latest(c, k).open = []; }, { stay: true });
  }
  function verdict(v) { const k = here(), text = $("#j-why").value.trim(); change({ proved: `「${n(k)}」を、実物で確かめた`, read: `「${n(k)}」は合っているとした`, wrong: `「${n(k)}」を、違うとした` }[v], () => judge(c, k, v, text, me()), { stay: v !== "wrong" }); }

  const FIELD = "input,select,textarea", picks = el => el.matches("select,input[type=checkbox],input[type=radio],input[type=date],input[type=time]");
  // 日本語の変換の途中では描き直さない
  const field = wanted => e => { const el = e.target; if (el.closest?.("[data-live]") && el.matches(FIELD) && el.dataset.act && picks(el) === wanted && !e.isComposing) options.act(el, el.matches("input[type=checkbox]") ? el.checked : el.value); };
  document.addEventListener("change", field(true)); document.addEventListener("input", field(false)); document.addEventListener("compositionend", field(false));
  document.addEventListener("input", e => { if (e.target.dataset?.draft) { drafts.set(e.target.dataset.draft, e.target.value); $$(`[data-fill="${CSS.escape(e.target.dataset.draft)}"]`).forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === e.target.value))); } });
  document.addEventListener("focusout", () => setTimeout(settle)); dlg.addEventListener("close", () => setTimeout(settle)); addEventListener("hashchange", () => { fromHash(); draw(); });
  document.addEventListener("submit", e => { if (e.target.closest("[data-live],#road")) e.preventDefault(); });
  document.addEventListener("click", e => {
    if (e.target.closest("[data-live]")) {
      if (e.target.closest("a")) e.preventDefault();   // 画面の中のリンクで、道具から離れない
      const target = e.target.closest("[data-act]");
      if (target && !target.matches(FIELD) && !target.disabled) options.act(target, target.dataset.value);
      return;
    }
    const t = e.target.closest("button,[data-open]");
    if (!e.target.closest("#pop,#b-case,#b-route,[data-pop]")) closePop();
    if (!t || t.disabled) return;
    const d = t.dataset;
    if (d.do) return locked() && EDITS.includes(d.do) ? undefined : ACT[d.do]?.(t);
    if (d.gap) { const [k, x] = d.gap.split(":"), g = r.info[k].gaps[+x]; return openArtifact(k, g.at); }
    if (d.lap) return goLap(d.lap);
    if (d.ai) { aiTab = d.ai; if (t.closest("#pop")) $("#pop").innerHTML = aiPop(); else road(); return; }
    if (d.goHome !== undefined) return adapter.go("home");
    if (d.deep) { const next = stack.playbooks[S.lap].next, k = d.deep; if (locked()) return; focus = k; if (!c.routes.includes(next)) change("1周の先の道のりを開いた", () => { c.routes = [...c.routes, next]; }, { stay: true }); goItem(k); $("#road").scrollTop = 0; return; }
    if (d.phase) return goPhase(d.phase);
    if (d.item !== undefined) return goItem(d.item);
    if (d.fill) { drafts.set(d.fill, drafts.get(d.fill) === d.v ? "" : d.v); return road(); }
    if (d.view) { if (d.view === "lap") return goLap(null); map = d.view === "map"; if (!map) lap = false; impact = null; draw(); if (map) fitAll(); place(); return; }
    if (d.open) return openArtifact(d.open);
    if (d.pop) return pop(d.pop);
    if (d.z !== undefined) { const b = V.getBoundingClientRect(); return +d.z ? zoomAt(cam.z * (+d.z > 0 ? 1.35 : 1 / 1.35), b.width / 2, b.height / 2) : fitAll(true); }
    if (d.tab) { tab = d.tab; return stage(); }
    if (d.ver) { shown = +d.ver; versus = null; tab = null; return stage(); }
    if (d.step) return step(+d.step);
    if (d.mode) return editDialog($("#e-key").value, d.mode);
    if (d.hand) return handDialog($("#h-key").value, d.hand);
    if (d.sheet) return exportDialog(d.sheet);
    if (t.id === "b-case") return pop("case"); if (t.id === "b-route") return pop("route"); 
  });
  document.addEventListener("change", e => {
    const t = e.target; if (t.closest("[data-live]")) return;
    if (t.id === "i-file" && t.files[0]) readFile(t.files[0]).then(text => { $("#i-text").value = text; });
    if (t.dataset.route) { const on = $$("[data-route]:checked").map(x => x.dataset.route); if (!on.length) { t.checked = true; return; } impact = null; change("進め方を変えた", () => { c.routes = Object.keys(stack.playbooks).filter(k => on.includes(k)); }, { stay: true }); fitAll(true); }
    if (t.id === "e-key") editDialog(t.value, dlg.dataset.mode === "now" && !latest(c, t.value) ? "paste" : dlg.dataset.mode);
    if (t.id === "h-key") handDialog(t.value, dlg.dataset.hand);
    if (t.dataset.vs) { versus[+t.dataset.vs] = +t.value; stage(); }
  });
  function step(by) { const order = Object.keys(L.pos).sort((a, b) => L.pos[a].x - L.pos[b].x || L.pos[a].y - L.pos[b].y); openArtifact(order[(order.indexOf(open) + by + order.length) % order.length]); }
  document.addEventListener("keydown", e => {
    if (dlg.open || e.target.matches?.(FIELD)) return;
    if (e.key === "Escape") { if (popName) closePop(); else if (open) closeStage(); else if (impact) { impact = null; draw(); } else if (!map && item) goItem(""); else if (!map && phase) goPhase(phase); return; }
    if ((e.metaKey || e.ctrlKey) && e.key === "z" && !e.shiftKey) { e.preventDefault(); return takeBack(); }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.key === "Enter" || e.key === " ") && e.target.dataset.art) { e.preventDefault(); return openArtifact(e.target.dataset.art); }
    if (open && e.key === "ArrowRight") step(1); if (open && e.key === "ArrowLeft") step(-1);
    if (!open && e.key === "0") fitAll(true);
  });

  // 見るだけのとき、つながるまでの間は、変える操作を止める
  const EDITS = ["asis", "ok", "ng", "edit", "memo", "pick", "scope", "out", "counts", "later", "approve", "omemo", "owhy", "oask", "fact", "import", "reset", "undo", "proved", "read", "wrong", "edit-ok", "hand-ok", "import-ok", "answer", "fill", "edit-new", "lap-answer", "lap-pick"];
  function lock(root = document) { if (!locked()) return; $$("[data-do]", root).forEach(b => { if (EDITS.includes(b.dataset.do)) b.disabled = true; }); $$("[data-route],[data-real],[data-hand=in],[data-fill],[data-draft]", root).forEach(b => { b.disabled = true; }); }
  function draw() { bar(); now(); road(); board(); line(); stage(); apply(); const el = $("#toast"); if (impact) { clearTimeout(toastTimer); const l = impact.list.filter(x => !x.already); el.innerHTML = `<span>「${esc(n(impact.key))}」を変えると、${l.length ? counted(l.map(x => x.key)).text + "が古くなる" : "新しく古くなる物は無い"}</span><button data-do="impact-close">見るのをやめる</button>`; el.hidden = false; } else if ($("[data-do=impact-close]", el)) el.hidden = true; showStatus(); }
  let wasNarrow = narrow();
  addEventListener("resize", () => { if (!narrow()) fitAll(); if (open && (wasNarrow !== narrow() || !narrow())) stage(); if (wasNarrow !== narrow() || lap) road(); wasNarrow = narrow(); });
  async function begin() { recompute(); fromHash(); drawnOnce = true; draw(); fitAll(); document.documentElement.dataset.ready = "1"; }
  const loading = adapter.load().then(async saved => {
    await measured;
    ready = true;
    if (saved) {
      const got = applyWork(S, bundled, saved, me());
      c = got.case; leftOver = got.left;
      if (got.error) notice = `前の変更を読めませんでした（${got.error}）。いまの案件をそのまま出しています。`;
      else if (got.left) notice = leftText(got.left);
      else if (got.dropped) notice = `前の版での判断のうち${got.dropped}件は、いまの案件に当てはまらないため外しました。`;
    }
    options.reset(); await begin(); settle();
  });
  if (framed) setTimeout(() => { if (!drawnOnce) measured.then(() => { if (!drawnOnce) begin(); }); }, HOST_PATIENCE);
  return loading;
}

globalThis.UXWorkbench = Object.freeze({ version: VERSION, defineScreen, esc });
document.addEventListener("DOMContentLoaded", () => {
  if (JSON.parse($("#uxw-case").textContent).board && !screen) { document.body.textContent = "screen.js が画面を登録していません"; return; }
  start();
});
