// 道具本体。作業面、カメラ、問い、判断。題材を一切知らない。
import { indexCase, emptyDecisions, restoreDecisions, inScope, factState, picked, skipped, connections, needsLine, decisionsToText, decisionsToJson } from "./model.js";
import { layoutCase, upHeight, isWide } from "./layout.js";
import { localAdapter, hostAdapter, createSaver } from "./adapters.js";

const VERSION = "{{version}}";
const NEAR = .5;                  // これより引くと、短い表示に切り替える
const NOTE_NEAR = .535;           // 事実と範囲のカードは字が多いので、少し早く切り替える
const HOST_PATIENCE = 1500;       // 埋め込み先の返事を、何も出さずに待つ時間

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const narrow = () => innerWidth <= 760;

let screen = null;
function defineScreen(definition) {
  if (screen) throw new Error("defineScreen は1回だけ呼べます");
  if (typeof definition?.state !== "function" || typeof definition?.render !== "function") throw new Error("defineScreen には state と render が要ります");
  screen = definition;
}

function start(data) {
  const index = indexCase(data), L = layoutCase(data);
  const ups = data.questions.filter(q => q.stage === "up"), downs = data.questions.filter(q => q.stage === "down");
  const world = $("#uxw-world"), V = $("#uxw-view"), statusBox = $("#uxw-status");
  const labels = { confirmed: "確認できた事実", hypothesis: "まだ仮説", ...data.labels };
  const frameOf = name => data.frames[name];
  // 全体を見たときの見出しを、横に長い案件でも同じ大きさで読めるようにする
  const kMax = 4 * Math.max(1, L.width / 6460);

  let S = emptyDecisions(data);
  let cam = { x: 0, y: 0, z: .3 }, sel = null, place = "all", far = false, nearLimit = NEAR;

  /* ───── 保存 ───── */
  const framed = window.parent !== window;
  const adapter = framed
    ? hostAdapter(data, { self: window, parent: window.parent, onChange: () => connectionChanged() })
    : localAdapter(data, () => window.localStorage);
  let ready = false, saving = null;
  const readOnly = () => !ready || adapter.readOnly;
  const saver = createSaver(adapter, () => S, next => { saving = next; showStatus(); });

  const FAILED = {
    conflict: "保存できていません。ほかの人が先に保存しました。ここでの判断はこの画面にだけ残っています。開き直すと消えるので、先に結果をコピーしてください。",
    forbidden: "保存できていません。保存する権限がありません。",
    invalid: "保存できていません。内容が受け付けられませんでした。",
    unavailable: "保存できていません。"
  };
  // 埋め込み先が保存の状態を出すときは、同じことを重ねず、ここでできることだけを出す
  const KEPT = "ここでの判断は、この画面に残っています。", KEPT_CONFLICT = "ここでの判断はこの画面にだけ残っています。開き直すと消えるので、先に結果をコピーしてください。";
  let notice = "";
  function showStatus() {
    const { connected, label } = adapter.status();
    let text = "", alert = false, buttons = [];
    if (saving?.state === "failed") {
      alert = true;
      text = adapter.hostStatus && saving.told ? (saving.code === "conflict" ? KEPT_CONFLICT : KEPT)
        : FAILED[saving.code] + (saving.message && saving.code !== "conflict" ? `（${saving.message}）` : "");
      buttons = [["copy", "結果をコピー"]];
      if (saving.code !== "conflict") buttons.unshift(["retry", "もう一度保存"]);
    } else if (notice) { alert = true; text = notice; buttons = [["dismiss", "閉じる"]]; }
    else if (adapter.kind === "host") {
      if (!ready) { alert = true; text = label + "。つながるまで、判断は入れられません。"; }
      else if (!connected || !adapter.hostStatus) text = !connected || adapter.readOnly ? label : ({ saving: "保存しています", saved: "保存しました" })[saving?.state] ?? label;
    }
    statusBox.hidden = !text;
    document.body.classList.toggle("has-status", !!text && !alert);
    statusBox.classList.toggle("is-alert", alert);
    const line = $("span", statusBox);
    if (line.textContent !== text) line.textContent = text;
    const html = buttons.map(([act, t]) => `<button data-status="${act}">${t}</button>`).join(""), box = $("div", statusBox);
    if (box.dataset.html !== html) { box.dataset.html = html; box.innerHTML = html; }
  }
  function connectionChanged() { if (built) { showStatus(); } }
  statusBox.addEventListener("click", async e => {
    const act = e.target.dataset.status;
    if (act === "retry") saver.request();
    if (act === "dismiss") { notice = ""; showStatus(); }
    if (act === "copy") e.target.textContent = await copyText(decisionsToText(index, S)) ? "コピーしました" : "「結果を渡す」からコピーしてください";
  });

  /* ───── 題材の画面 ───── */
  const views = new Map();
  const reader = (question, option, blank) => ({
    pick: q => blank ? null : q === question ? option : picked(S, q),
    inScope: id => inScope(index, S, id),
    fact: id => factState(S, id)
  });
  function addView(id, frame, { kind, question = null, option = null, screen: name = null }) {
    const view = { kind, question, option, screen: name, frame, state: null, get el() { return $(`[data-view="${id}"]`); } };
    Object.assign(view, reader(question, option, kind === "base"));
    views.set(id, view);
  }
  addView("base", data.base.frame, { kind: "base" });
  downs.forEach(q => q.options.forEach(o => addView(q.id + "." + o.id, q.frame, { kind: "option", question: q.id, option: o.id })));
  data.result.screens.forEach(s => addView("res." + s.id, s.frame, { kind: "result", screen: s.id }));

  function guard(what, fn, fallback) {
    try { return fn(); } catch (error) { console.error(`screen.js の ${what} で失敗しました`, error); return fallback; }
  }
  const broken = '<div class="uxw-broken">この画面は描けませんでした</div>';
  function draw(view) {
    const el = view.el;
    if (!el) return;
    const from = el.contains(document.activeElement) ? document.activeElement : null, active = from?.dataset.key;
    let caret = null; try { caret = from && [from.selectionStart, from.selectionEnd]; } catch { /* 文字の位置を持たない欄 */ }
    const scrolls = $$("[data-scroll]", el).map(x => x.scrollTop);
    el.innerHTML = guard("render", () => screen.render(view), broken);
    $$("[data-scroll]", el).forEach((x, i) => { x.scrollTop = scrolls[i] ?? 0; });
    const to = active && $$("[data-key]", el).find(x => x.dataset.key === active);
    if (!to) return;
    to.focus({ preventScroll: true });
    if (caret?.[0] != null) try { to.setSelectionRange(...caret); } catch { /* 同上 */ }
  }
  const resetViews = () => views.forEach(view => { view.state = guard("state", () => screen.state(view), {}); });
  function act(view, target, value) {
    const again = guard("act", () => screen.act?.(view, { act: target.dataset.act, value, el: target }));
    if (again !== false) draw(view);
  }

  /* ───── 描画 ───── */
  let built = false;
  const at = p => `left:${p.x}px;top:${p.y}px;width:${p.w}px`;

  function flowCard(question, body) {
    const lanes = question.flow.lanes, n = lanes.length, steps = body.steps ?? [], W = 324;
    const cx = lanes.map((_, i) => W * (i + .5) / n), box = Math.min(98, W / n - 10), top = i => i * 70 + 2;
    const height = upHeight(question) - 144;
    const rules = lanes.slice(1).map((_, i) => `<path d="M${W * (i + 1) / n} 0V${height}" stroke="#e6e8ea"/>`).join("");
    const lines = steps.slice(1).map((step, i) => `<path d="M${cx[steps[i].lane]} ${top(i) + 50}V${top(i) + 60}H${cx[step.lane]}V${top(i + 1)}" fill="none" stroke="#6d757e" stroke-width="1.5" ${step.rare ? 'stroke-dasharray="4 4"' : ""}/>`).join("");
    const gone = body.gone?.length ? `${esc(question.flow.goneLabel ?? "なくなる仕事")}<br>${body.gone.map(x => `<s>${esc(x)}</s>`).join("")}` : esc(body.note ?? "");
    return `<div class="uxw-sheet"><div class="uxw-lanes" style="grid-template-columns:repeat(${n},1fr)">${lanes.map(l => `<span>${esc(l.label)}</span>`).join("")}</div><div class="uxw-flow" style="height:${height}px"><svg width="${W}" height="${height}">${rules}${lines}</svg>${steps.map((step, i) => `<div class="${step.rare ? "is-rare" : "is-" + lanes[step.lane].style}" style="left:${cx[step.lane] - box / 2}px;top:${top(i)}px;width:${box}px">${esc(step.text)}</div>`).join("")}</div>${gone ? `<div class="uxw-gone">${gone}</div>` : ""}</div>`;
  }
  const cardOf = (question, option) => question.flow
    ? flowCard(question, option ?? question.current)
    : `<div class="uxw-sheet card" data-card="${question.id}" data-option="${option?.id ?? ""}"></div>`;
  function drawCards() {
    $$("[data-card]").forEach(el => {
      const { card: question, option } = el.dataset, o = option || null;
      el.innerHTML = guard("card", () => screen.card({ question, option: o, ...reader(question, o, false) }), broken);
    });
  }

  function build() {
    const flat = (p, body) => `<div class="uxw-frame is-flat" style="height:${p.h}px">${body}</div>`;
    const framedScreen = (id, name) => { const f = frameOf(name); return `<div class="uxw-frame" style="height:${f.height}px;border-radius:${f.radius ?? 0}px"><div class="screen" data-view="${id}" data-frame="${name}"></div></div>`; };
    const head = (key, title, extra = "") => `<div class="uxw-q" data-h="${key}"><h2 class="uxw-t">${esc(title)}</h2><span class="uxw-state uxw-t"></span>${extra}</div>`;
    const pair = (kind, id, list) => `<div class="uxw-acts uxw-two">${list.map(([v, t]) => `<button class="uxw-t" data-edit data-set="${kind}" data-id="${id}" data-v="${v}">${t}</button>`).join("")}</div>`;
    const note = id => `<div class="uxw-note uxw-t" data-f="${id}"></div>`;
    const I = L.items;

    let h = head("base", data.base.title) + `<article class="uxw-opt" data-b="base" style="${at(I.base)}">${framedScreen("base", data.base.frame)}<div class="uxw-under"><p class="uxw-t">${esc(data.base.line)}</p>${note("base")}</div></article>`;
    h += head("fact", "現場の事実") + data.facts.map(f => `<article class="uxw-opt is-up" data-b="fact" data-o="fact.${f.id}" style="${at(I["fact." + f.id])}">${flat(I["fact." + f.id], `<div class="uxw-sheet uxw-fact"><span class="uxw-kind uxw-t ${f.status === "confirmed" ? "" : "is-hyp"}">${esc(labels[f.status])}</span><span class="uxw-long uxw-t">${esc(f.text)}</span><span class="uxw-short uxw-t">${esc(f.short)}</span><span class="uxw-src uxw-t">${esc(f.source)}</span></div>`)}<div class="uxw-under">${pair("fact", f.id, [["1", "合っている"], ["0", "違う"]])}</div></article>`).join("");
    h += head("scope", "つくる範囲") + data.scope.map(s => `<article class="uxw-opt is-up" data-b="scope" data-o="scope.${s.id}" style="${at(I["scope." + s.id])}">${flat(I["scope." + s.id], `<div class="uxw-sheet uxw-fact"><span class="uxw-kind uxw-t">${esc(s.who)}</span><span class="uxw-long uxw-t">${esc(s.text)}</span><span class="uxw-short uxw-t">${esc(s.short)}</span></div>`)}<div class="uxw-under">${pair("scope", s.id, [["1", "今回"], ["0", "あとで"]])}</div></article>`).join("");
    data.questions.forEach((q, i) => {
      const up = q.stage === "up";
      h += head(q.id, `${i + 1}　${q.title}`, `<button class="uxw-t" data-edit data-ask="${q.id}">別の案を頼む</button>`);
      if (q.current) { const p = I["current." + q.id]; h += `<article class="uxw-opt is-up" data-b="${q.id}" style="${at(p)}"><div class="uxw-name uxw-t"><b>いま</b></div>${flat(p, cardOf(q, null))}<div class="uxw-under"><p class="uxw-t">${esc(q.current.line)}</p></div></article>`; }
      q.options.forEach(o => {
        const { key, letter } = index.options.get(q.id + "." + o.id), p = I[key];
        h += `<article class="uxw-opt ${up ? "is-up" : ""}" data-b="${q.id}" data-o="${key}" style="${at(p)}" aria-label="案${letter} ${esc(o.name)}"><div class="uxw-name uxw-t"><b>${letter}<span class="uxw-nm">${up ? " " : "　"}${esc(o.name)}</span></b>${o.recommended ? '<span class="uxw-rec uxw-t">AIの推薦</span>' : ""}</div>${up ? flat(p, cardOf(q, o)) : framedScreen(key, q.frame)}<div class="uxw-under"><p class="uxw-t">${esc(o.line)}</p>${note(key)}<div class="uxw-acts"><button class="uxw-t uxw-pick" data-edit data-pick="${key}"></button><button class="uxw-t" data-edit data-no="${key}"></button><button class="uxw-t" data-edit data-memo="${key}">メモ</button></div><div class="uxw-slot"></div></div></article>`;
      });
    });
    h += `<div id="uxw-checks" data-b="res" style="left:${L.blocks.res.x}px;top:${L.blocks.res.y + L.blocks.res.h + 70}px"></div>`;
    h += head("res", data.result.title) + data.result.screens.map(s => `<article class="uxw-opt" data-b="res" style="${at(I["res." + s.id])}">${framedScreen("res." + s.id, s.frame)}<div class="uxw-under"><p class="uxw-t">${esc(s.line)}</p>${note("res." + s.id)}</div></article>`).join("");
    $("#uxw-items").innerHTML = h;
    $$(".uxw-q").forEach(e => { const b = L.blocks[e.dataset.h]; e.style.left = b.x + "px"; e.dataset.y = b.y; e.dataset.gap = index.questions.has(e.dataset.h) ? 1 : 0; });
    built = true;
    resetViews();
    refresh();
  }

  /** 判断が変わった後、題材の画面と、その下の事実を描き直す。 */
  function refresh() {
    views.forEach(view => { guard("update", () => screen.update?.(view)); draw(view); });
    drawCards();
    notes();
  }
  function notes() {
    $$("[data-f]").forEach(e => {
      const id = e.dataset.f, entry = index.options.get(id);
      if (entry?.question.stage === "up") {
        const { text, warn } = needsLine(index, S, entry.option);
        e.classList.toggle("uxw-warn", warn);
        e.textContent = text;
        return;
      }
      e.textContent = (screen.note ? guard("note", () => screen.note(views.get(id)), "") : entry?.option.note) ?? "";
    });
  }

  const placeOf = key => key.split(".")[0];
  function sync() {
    for (const [key, { question, option }] of index.options) {
      const e = $(`[data-o="${key}"]`), yes = picked(S, question.id) === option.id, no = !!S.no[key];
      e.classList.toggle("is-yes", yes); e.classList.toggle("is-no", no); e.classList.toggle("is-sel", sel === key); e.classList.toggle("is-noted", !!S.memo[key]);
      $("[data-pick]", e).textContent = yes ? "決定を取り消す" : "これにする"; $("[data-no]", e).textContent = no ? "戻す" : "外す";
      $(".uxw-slot", e).innerHTML = S.memo[key] ? `<button class="uxw-memo uxw-t" data-edit data-memo="${key}">${esc(S.memo[key])}</button>` : "";
    }
    $$("[data-set]").forEach(b => { const { set, id, v } = b.dataset; b.setAttribute("aria-pressed", (set === "scope" ? inScope(index, S, id) : factState(S, id)) === (v === "1")); });
    data.facts.forEach(f => { const e = $(`[data-o="fact.${f.id}"]`); e.classList.toggle("is-no", factState(S, f.id) === false); e.classList.toggle("is-sel", sel === "fact." + f.id); });
    data.scope.forEach(s => { const e = $(`[data-o="scope.${s.id}"]`); e.classList.toggle("is-later", !inScope(index, S, s.id)); e.classList.toggle("is-sel", sel === "scope." + s.id); });

    const live = data.questions.filter(q => !skipped(q, index, S)), total = live.length, done = live.filter(q => picked(S, q.id)).length, found = connections(index, S);
    const state = key => $(`[data-h="${key}"] .uxw-state`), now = data.scope.filter(s => inScope(index, S, s.id)).length;
    state("fact").textContent = `仮説 ${data.facts.filter(f => f.status !== "confirmed" && factState(S, f.id) === null).length}件`;
    state("scope").textContent = `今回 ${now}件・あとで ${data.scope.length - now}件`;
    $("#uxw-checks").innerHTML = found.length ? `<h3 class="uxw-t">つながりの確認　${found.length}件</h3><ul class="uxw-t">${found.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : done ? '<h3 class="uxw-t">つながりの確認　問題なし</h3>' : "";
    data.questions.forEach(q => {
      const e = state(q.id), skip = skipped(q, index, S), entry = index.options.get(q.id + "." + picked(S, q.id));
      e.textContent = skip ? q.skip.text : entry ? `${entry.letter}に決定` : "未決定";
      e.classList.toggle("is-done", !!entry && !skip);
      $(`[data-ask="${q.id}"]`).textContent = S.ask[q.id] ? "依頼を直す" : "別の案を頼む";
    });
    const r = state("res");
    r.textContent = done < total ? `残り${total - done}つ` : found.length ? `要確認${found.length}件` : "すべて決定";
    r.classList.toggle("is-done", done === total && !found.length);
    $("#uxw-send").textContent = `結果を渡す ${done}/${total}`;

    const entry = q => [q.id, `<i></i>${data.questions.indexOf(q) + 1} ${esc(q.nav)}`];
    const nav = $("#uxw-nav"), scroll = nav.scrollLeft, focus = nav.contains(document.activeElement) && document.activeElement.dataset.place;
    nav.innerHTML = `<h1>${esc(data.title)}</h1>` + [["all", "全体"], ["up", "上流"], ["fact", "現場"], ...ups.map(entry), ["scope", "範囲"], ["down", "下流"], ...downs.map(entry), ["res", esc(data.result.title)]].map(([key, l]) => `<button data-place="${key}" class="${S.pick[key] ? "is-ok" : ""} ${key === "up" || key === "down" ? "is-part" : ""}" aria-current="${place === key}">${l}</button>`).join("");
    nav.scrollLeft = scroll;
    if (focus) $(`[data-place="${focus}"]`, nav)?.focus({ preventScroll: true });
    $("#uxw-step span").textContent = sel ? `${L.order.indexOf(sel) + 1}/${L.order.length}` : "";
    document.body.classList.toggle("is-readonly", readOnly());
    $$("[data-edit]").forEach(b => { b.disabled = readOnly(); });
    $("#uxw-wipe").hidden = readOnly();
    wires(); map(); showStatus();
  }

  function wires() {
    const curve = (a, b, color, w, dash) => { const m = (a[0] + b[0]) / 2; return `<path d="M${a} C${m},${a[1]} ${m},${b[1]} ${b}" fill="none" stroke="${color}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ""} vector-effect="non-scaling-stroke"/>`; };
    const reachTo = (x, to, y, color, w, dash) => x < to ? curve([x, y], [to, y], color, w, dash) : "";
    const go = "#0b7a4b", idle = "#7b848d", soft = "#8f98a1", center = key => L.blocks[key].y + L.blocks[key].h / 2;
    const facts = [L.blocks.fact.r + 20, L.up.joinY], scope = [L.blocks.scope.x - 20, L.up.joinY];
    const baseIn = [L.blocks.base.x - 20, center("base")], baseOut = [L.blocks.base.r + 20, center("base")], res = [L.blocks.res.x - 20, center("res")];
    let h = ups.length ? "" : curve(facts, scope, idle, 1.5);
    ups.forEach(q => {
      const y = center(q.id), end = L.up.columnR + 20, p = S.pick[q.id], c = p ? go : idle, w = p ? 2.5 : 1.5;
      h += curve(facts, [L.up.columnX - 20, y], idle, 1.5) + reachTo(L.blocks[q.id].r + 20, end, y, c, w) + curve([end, y], scope, c, w);
    });
    h += curve([L.blocks.scope.r + 20, scope[1]], baseIn, idle, 1.5);
    downs.forEach(q => {
      const y = center(q.id), end = L.down.columnR + 20, p = S.pick[q.id];
      h += curve(baseOut, [L.down.columnX - 20, y], idle, 1.5) + reachTo(L.blocks[q.id].r + 20, end, y, p ? go : soft, p ? 2.5 : 1.5, p ? "" : "4 5");
      h += p ? curve([end, y], res, go, 2.5) : curve([end, y], res, soft, 1.5, "4 5");
    });
    $("#uxw-wires").innerHTML = h;
  }

  /* ───── カメラ ───── */
  function apply(glide) {
    world.classList.toggle("is-glide", !!glide);
    world.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.z})`;
    const k = Math.min(kMax, Math.max(1, 1 / cam.z));
    far = cam.z < nearLimit;
    world.style.setProperty("--uxw-k", k); world.classList.toggle("is-far", far); world.classList.toggle("is-small", cam.z < NOTE_NEAR); world.classList.toggle("is-mid", cam.z < NOTE_NEAR && cam.z >= .4); world.classList.toggle("is-tight", cam.z < .47);
    $$(".uxw-q").forEach(e => { e.style.top = (+e.dataset.y - (+e.dataset.gap ? 18 + 26 * k : 22)) + "px"; });
    let g = 24 * cam.z; while (g < 14) g *= 2; V.style.backgroundSize = `${g}px ${g}px`; V.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
    $("#uxw-zoom output").textContent = Math.round(cam.z * 100) + "%"; map();
  }
  const room = () => {
    const status = narrow() && !statusBox.hidden ? statusBox.offsetHeight + 6 : 0;
    return { t: (narrow() ? 66 : 76) + status, b: narrow() ? 72 : 20, px: narrow() ? 14 : 40 };
  };
  const fit = (w, h, max = 1) => { const { t, b, px } = room(); return Math.min(max, (innerWidth - px * 2) / w, (innerHeight - t - b) / h); };
  function frame(x, y, w, h, max = 1) {
    const { t, b, px } = room(), z = fit(w, h, max);
    cam = { z, x: px + (innerWidth - px * 2 - w * z) / 2 - x * z, y: t + (innerHeight - t - b - h * z) / 2 - y * z };
    apply(true);
    $("#uxw-dock").classList.toggle("is-slim", place !== "all");
  }
  /** 問いや案に寄る。引かないと入らないときは、見出しと操作が入る余白を取り、操作のボタンを残す。 */
  function focus(x, y, w, h, above, below, close, max) {
    let z = fit(w, h + above + below, max);
    if (close && z < NEAR) {
      for (let i = 0; i < 4; i++) { const k = Math.min(kMax, 1 / z); above = 26 + 58 * k; below = 16 + 112 * k; z = fit(w, h + above + below, max); }
      nearLimit = z * .9;
    }
    frame(x, y - above, w, h + above + below, max);
  }
  /** 事実や範囲の列に寄る。低い画面でも判断のボタンを残し、入り切らないときは選んでいるカードを中心にする。 */
  function column(B, item) {
    const h = B.h + 200, least = .4, z = fit(B.w, h), top = B.y - 85;
    if (z < NEAR) nearLimit = least * .9;
    if (z >= least) return frame(B.x, top, B.w, h);
    const { t, b } = room(), seen = (innerHeight - t - b) / least;
    frame(B.x, Math.min(top + h - seen, Math.max(top, item.y + item.h / 2 - seen / 2)), B.w, seen);
  }
  /** 見出しは引くほど大きく描くので、右端の見出しと「残り」が切れない幅まで引き直す。 */
  function reach(x, y, w, h) {
    const right = () => Math.max(x + w, ...$$(".uxw-q", world).map(e => L.blocks[e.dataset.h].x + e.offsetWidth + 30 * Math.min(kMax, 1 / cam.z)));
    for (let i = 0; i < 4 && right() * cam.z + cam.x > innerWidth - 8; i++) frame(x, y, right() - x, h);
  }
  const COLUMNS = 1740;   // スマホの枠が4つ並ぶ幅
  function go(key, item) {
    place = key;
    const B = L.blocks[key], P = L.items;
    if (B && key !== "res" && key !== "base") { if (!sel || placeOf(sel) !== key || item) sel = item || L.order.find(i => placeOf(i) === key); } else sel = null;
    showStatus();
    nearLimit = NEAR;
    if (key === "all") frame(0, 0, L.width, L.height);
    else if (key === "up") frame(0, L.up.y - 130, L.up.w, L.up.h + 170);
    else if (key === "down") frame(L.down.x, L.down.y - 190, L.down.w, L.down.h + 250);
    else if (key === "res") {
      const checks = $("#uxw-checks"), found = connections(index, S).length;
      const near = () => focus(B.x, B.y, B.w, B.h, 90, found ? Math.max(240, 100 + checks.offsetHeight) : 110, data.result.screens.some(s => isWide(frameOf(s.frame))));
      checks.style.width = "";
      near();
      // 確認欄が画面の右へはみ出すときだけ、結果の列と同じ幅に折り返し、伸びた高さで寄せ直す
      if (found && (B.x + checks.offsetWidth) * cam.z + cam.x > innerWidth) { checks.style.width = B.w + "px"; near(); }
    }
    else if (narrow()) focus(P[sel].x - 6, P[sel].y, P[sel].w + 12, P[sel].h, 100, 230, true);
    else if (key === "fact" || key === "scope") column(B, P[sel]);
    else {
      const span = index.questions.get(key).stage === "up" ? L.up.columnR - L.up.columnX : L.down.columnR - L.down.columnX;
      const w = Math.max(B.w, Math.min(span, COLUMNS));
      // 低い画面では、右下の拡大ボタンに操作が隠れないように下を空ける
      const low = innerHeight - 96 < (B.h + 320) * fit(w, 1, 1.1), dock = low && (innerHeight - 152) / (B.h + 320) >= NEAR ? 56 / ((innerHeight - 152) / (B.h + 320)) : 0;
      focus(B.x, B.y, w, B.h, 105, 215 + dock, true, 1.1);
    }
    const near = key === "up" ? ["fact", ...ups.map(q => q.id), "scope"] : key === "down" ? ["base", ...downs.map(q => q.id), "res"] : key === "all" ? null : [key];
    world.classList.toggle("is-focus", !!near);
    $$("[data-b],[data-h]", world).forEach(e => e.classList.toggle("is-here", !!near && near.includes(e.dataset.b || e.dataset.h)));
    sync();
    if (key === "all") reach(0, 0, L.width, L.height); else if (key === "down") reach(L.down.x, L.down.y - 190, L.down.w, L.down.h + 250);
  }
  const roam = () => { world.classList.remove("is-focus"); $("#uxw-dock").classList.remove("is-slim"); };
  function zoomAt(z, cx, cy) { roam(); z = Math.min(2, Math.max(Math.min(.12, fit(L.width, L.height)), z)); const r = z / cam.z; cam = { z, x: cx - (cx - cam.x) * r, y: cy - (cy - cam.y) * r }; apply(); }

  // 画面の中のスクロール。寄っていて、選んでいる案のときだけ中を動かす
  function scroller(target) {
    const art = target.closest(".uxw-opt"), box = target.closest("[data-scroll]");
    return box && art && !far && box.scrollHeight > box.clientHeight + 1 && (art.dataset.o ? art.dataset.o === sel : place === "res") ? box : null;
  }
  V.addEventListener("wheel", e => {
    e.preventDefault();
    const u = e.deltaMode === 1 ? 16 : 1, zoom = e.ctrlKey || e.metaKey, box = !zoom && scroller(e.target);
    if (box) box.scrollTop += e.deltaY * u;
    else if (zoom) zoomAt(cam.z * Math.exp(-Math.max(-60, Math.min(60, e.deltaY * u)) * .01), e.clientX, e.clientY);
    else { roam(); cam.x -= e.deltaX * u; cam.y -= e.deltaY * u; apply(); }
  }, { passive: false });
  const pts = new Map(); let moved = false, origin = null, inside = null;
  V.addEventListener("pointerdown", e => {
    if (e.target.closest("input,select,textarea") || e.button > 0) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { moved = false; origin = [e.clientX, e.clientY]; inside = e.pointerType === "touch" ? scroller(e.target) : null; }
  });
  addEventListener("pointermove", e => {
    const p = pts.get(e.pointerId); if (!p) return;
    const n = [e.clientX, e.clientY];
    if (pts.size === 2) {
      const o = [...pts].find(([i]) => i !== e.pointerId)[1], d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      moved = true; zoomAt(cam.z * d(n, o) / Math.max(1, d(p, o)), (n[0] + o[0]) / 2, (n[1] + o[1]) / 2);
      cam.x += (n[0] - p[0]) / 2; cam.y += (n[1] - p[1]) / 2; apply(); pts.set(e.pointerId, n); return;
    }
    if (!moved && Math.hypot(n[0] - origin[0], n[1] - origin[1]) < 6) return;
    if (inside) { moved = true; inside.scrollTop -= (n[1] - p[1]) / cam.z; pts.set(e.pointerId, n); return; }
    if (!moved) { moved = true; roam(); V.classList.add("is-pan"); }
    cam.x += n[0] - p[0]; cam.y += n[1] - p[1]; pts.set(e.pointerId, n); apply();
  });
  const release = e => { pts.delete(e.pointerId); if (!pts.size) { V.classList.remove("is-pan"); setTimeout(() => { moved = false; }, 0); } };
  addEventListener("pointerup", release); addEventListener("pointercancel", release);

  /* ───── 操作 ───── */
  function changed() { saver.request(); refresh(); sync(); }
  const put = (part, key, value) => { if (value) S[part][key] = value; else delete S[part][key]; };
  function choose(key) {
    if (readOnly()) return;
    const { question, option } = index.options.get(key);
    if (picked(S, question.id) === option.id) delete S.pick[question.id]; else { S.pick[question.id] = option.id; delete S.no[key]; }
    changed();
  }
  function drop(key) {
    if (readOnly()) return;
    const { question, option } = index.options.get(key);
    if (S.no[key]) delete S.no[key]; else { S.no[key] = true; if (picked(S, question.id) === option.id) delete S.pick[question.id]; }
    changed();
  }
  const memoBox = $("#uxw-memo"); let memoDone = null;
  function write(title, hint, value, done) {
    if (readOnly()) return;
    const t = $("textarea", memoBox);
    $("h3", memoBox).textContent = title; $("p", memoBox).textContent = hint; t.value = value || ""; memoDone = done;
    memoBox.showModal(); t.focus();
  }
  $("[data-ok]", memoBox).onclick = () => { memoDone($("textarea", memoBox).value.trim()); memoBox.close(); changed(); };
  $$("[data-close]").forEach(b => { b.onclick = () => b.closest("dialog").close(); });
  const memo = key => { const { letter, option } = index.options.get(key); write(`案${letter}　${option.name}`, "良いところ、直したいところを一言で。", S.memo[key], v => put("memo", key, v)); };

  const viewOf = el => views.get(el.closest("[data-view]")?.dataset.view);
  const FIELD = "input,select,textarea";
  V.addEventListener("click", e => {
    if (moved) { e.preventDefault(); e.stopPropagation(); return; }
    const art = e.target.closest("[data-o].uxw-opt"), view = viewOf(e.target);
    if (view && e.target.closest("a")) e.preventDefault();   // 画面の中のリンクで、道具から離れない
    if (far && art) { go(placeOf(art.dataset.o), art.dataset.o); return; }
    if (art && sel !== art.dataset.o) { sel = art.dataset.o; place = placeOf(sel); sync(); }
    if (view) {
      const target = e.target.closest("[data-act]");
      if (target && !target.matches(FIELD) && !target.disabled) act(view, target, target.dataset.value);
      return;
    }
    const b = e.target.closest("button"); if (!b) return;
    const d = b.dataset;
    if (d.set) {
      const v = d.v === "1";
      if (d.set === "fact" && factState(S, d.id) === v) delete S.fact[d.id]; else S[d.set][d.id] = v;
      changed();
    } else if (d.pick) choose(d.pick); else if (d.no) drop(d.no); else if (d.memo) memo(d.memo);
    else if (d.ask) write("別の案を頼む", `「${index.questions.get(d.ask).title}」に、どんな案が足りないかを書いてください。`, S.ask[d.ask], v => put("ask", d.ask, v));
  }, true);
  V.addEventListener("submit", e => e.preventDefault());
  const picks = el => el.matches("select,input[type=checkbox],input[type=radio],input[type=date],input[type=time]");
  const valueOf = el => el.matches("input[type=checkbox]") ? el.checked : el.value;
  const field = wanted => e => { const el = e.target, view = viewOf(el); if (view && el.matches(FIELD) && el.dataset.act && picks(el) === wanted && !e.isComposing) act(view, el, valueOf(el)); };
  V.addEventListener("change", field(true));
  V.addEventListener("input", field(false));
  V.addEventListener("compositionend", field(false));   // 変換の途中では描き直さない

  $("#uxw-nav").addEventListener("click", e => { const b = e.target.closest("[data-place]"); if (b) go(b.dataset.place); });
  $("#uxw-zoom").addEventListener("click", e => { const z = e.target.dataset.z; if (z) zoomAt(cam.z * (z > 0 ? 1.25 : .8), innerWidth / 2, innerHeight / 2); });
  function step(n) { const l = L.order, i = ((sel ? l.indexOf(sel) + n : 0) + l.length) % l.length; go(placeOf(l[i]), l[i]); }
  $("#uxw-step").addEventListener("click", e => { const n = +e.target.dataset.go; if (n) step(n); });
  addEventListener("keydown", e => {
    if ($("dialog[open]") || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.(FIELD)) return;
    const k = e.key.toLowerCase(), n = /^[1-9]$/.test(k) ? +k : 0, count = data.questions.length;
    if (k === "arrowright") step(1); else if (k === "arrowleft") step(-1); else if (k === "0") go("all");
    else if (n && n <= count) go(data.questions[n - 1].id); else if (n === count + 1 || k === "r") go("res");
    else if (k === "u") go("up"); else if (k === "d") go("down");
    else if (index.options.has(sel) && k === "a") choose(sel); else if (index.options.has(sel) && k === "x") drop(sel); else if (index.options.has(sel) && k === "m") memo(sel);
    else return;
    e.preventDefault();
  });

  /* ───── 結果 ───── */
  const resultBox = $("#uxw-result"), out = $("#uxw-out"), copy = $("#uxw-copy"); let format = "text";
  function showResult() {
    out.value = format === "json" ? decisionsToJson(S) : decisionsToText(index, S);
    copy.textContent = "コピー";
    $$("[data-format]").forEach(b => b.setAttribute("aria-pressed", b.dataset.format === format));
  }
  async function copyText(text) {
    // 埋め込みの中では許されず、試すだけで警告が出るので、はじめから下の方法を使う
    if (!framed) try { await navigator.clipboard.writeText(text); return true; } catch { /* 下の方法で続ける */ }
    const open = $("dialog[open]"), t = document.createElement("textarea"), back = document.activeElement;
    t.value = text; t.style.cssText = "position:fixed;left:0;top:0;opacity:0";
    (open ?? document.body).append(t); t.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch { /* 下で手動を案内する */ }
    t.remove(); back?.focus?.({ preventScroll: true });
    return ok;
  }
  $("#uxw-send").onclick = () => { showResult(); resultBox.showModal(); };
  $$("[data-format]").forEach(b => { b.onclick = () => { format = b.dataset.format; showResult(); }; });
  copy.onclick = async () => { if (await copyText(out.value)) copy.textContent = "コピーしました"; else { out.focus(); out.select(); copy.textContent = "選択しました。手動でコピーしてください"; } };
  let armed = false;
  $("#uxw-wipe").onclick = e => {
    const b = e.target;
    if (!armed) { armed = true; b.textContent = "本当に消す"; setTimeout(() => { armed = false; b.textContent = "判断をすべて消す"; }, 3000); return; }
    S = emptyDecisions(data); changed(); showResult();
  };

  /* ───── 現在位置 ───── */
  const mc = $("#uxw-map"), mx = mc.getContext("2d"), ms = Math.min(340 / L.width, 284 / L.height), mo = [(352 - L.width * ms) / 2, (296 - L.height * ms) / 2];
  function map() {
    mx.clearRect(0, 0, 352, 296);
    for (const [id, p] of Object.entries(L.items)) {
      const o = index.options.get(id);
      mx.fillStyle = o && picked(S, o.question.id) === o.option.id ? "#0b7a4b" : o && S.no[id] ? "#e2e5e8" : "#aab1b8";
      mx.fillRect(mo[0] + p.x * ms, mo[1] + p.y * ms, p.w * ms, p.h * ms);
    }
    mx.strokeStyle = "#15181c"; mx.lineWidth = 3;
    const x = Math.max(2, mo[0] - cam.x / cam.z * ms), y = Math.max(2, mo[1] - cam.y / cam.z * ms), x2 = Math.min(350, mo[0] + (innerWidth - cam.x) / cam.z * ms), y2 = Math.min(294, mo[1] + (innerHeight - cam.y) / cam.z * ms);
    if (x2 > x && y2 > y) mx.strokeRect(x, y, x2 - x, y2 - y);
  }
  mc.onclick = e => { const r = mc.getBoundingClientRect(), x = ((e.clientX - r.left) * 2 - mo[0]) / ms, y = ((e.clientY - r.top) * 2 - mo[1]) / ms; cam.x = innerWidth / 2 - x * cam.z; cam.y = innerHeight / 2 - y * cam.z; apply(true); };
  V.addEventListener("scroll", () => { V.scrollTop = V.scrollLeft = 0; });
  V.addEventListener("focusin", e => { const a = e.target.closest("[data-o].uxw-opt"), r = e.target.getBoundingClientRect(); if (a && (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)) go(placeOf(a.dataset.o), a.dataset.o); });
  let timer; addEventListener("resize", () => { clearTimeout(timer); timer = setTimeout(() => go(place, sel), 120); });

  /* ───── 起動 ───── */
  function open() { build(); go(narrow() ? "fact" : "all"); }
  const loading = adapter.load().then(saved => {
    const restored = restoreDecisions(index, saved);
    S = restored.decisions; ready = true;
    if (restored.dropped) notice = `前の版での判断のうち${restored.dropped}件は、いまの案件に当てはまらないため外しました。`;
    if (built) { resetViews(); refresh(); sync(); } else open();
  });
  if (framed) setTimeout(() => { if (!built) open(); }, HOST_PATIENCE);
  return loading;
}

globalThis.UXWorkbench = Object.freeze({ version: VERSION, defineScreen, esc });
document.addEventListener("DOMContentLoaded", () => {
  if (!screen) { document.body.textContent = "screen.js が画面を登録していません"; return; }
  start(JSON.parse($("#uxw-case").textContent));
});
