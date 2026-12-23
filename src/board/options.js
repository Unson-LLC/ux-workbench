// 画面案の工程。触れる案を並べ、選ぶ。題材の画面（screen.js）は 0.1 と同じ約束（state / render / act / update / note / card）で動く。
import { indexCase, letter, inScope, factState, picked, skipped, connections, needsLine } from "../engine/model.js";
import { esc } from "./views.js";

const FLOW_STEP = 70;
/** current() は、いま見せている { board, d }。d は uxw.decisions/1 の判断。 */
export function createOptions({ screen, current, fell = () => false }) {
  const views = new Map(), broken = '<div class="broken">この画面は描けませんでした</div>';
  const at = () => { const { board, d } = current(); return { index: indexCase(board), board, d }; };
  function guard(what, fn, fallback) { try { return fn(); } catch (error) { console.error(`screen.js の ${what} で失敗しました`, error); return fallback; } }
  const reader = (question, option, blank) => ({
    pick: q => blank ? null : q === question ? option : picked(current().d, q),
    inScope: id => { const { index, d } = at(); return inScope(index, d, id); },
    fact: id => factState(current().d, id)
  });
  const spec = id => {
    const { board } = current(), [q, o] = id.split(".");
    if (id === "base") return { kind: "base", question: null, option: null, screen: null, frame: board.base.frame };
    if (q === "res") return { kind: "result", question: null, option: null, screen: o, frame: board.result.screens.find(s => s.id === o).frame };
    return { kind: "option", question: q, option: o, screen: null, frame: board.questions.find(x => x.id === q).frame };
  };
  function viewOf(id) {
    if (!views.has(id)) {
      const own = spec(id), view = { ...own, state: null, get el() { return document.querySelector(`[data-live="${CSS.escape(id)}"]`); } };
      Object.assign(view, reader(own.question, own.option, own.kind === "base"));
      view.state = guard("state", () => screen.state(view), {});
      views.set(id, view);
    }
    return views.get(id);
  }
  const live = (id, scale = 1) => { const { frame } = spec(id), f = current().board.frames[frame]; return `<div class="frame" style="width:${f.width * scale}px;height:${f.height * scale}px;border-radius:${(f.radius ?? 0) * scale}px"><div class="screen" style="width:${f.width}px;height:${f.height}px;border-radius:${f.radius ?? 0}px;transform:scale(${scale})" data-live="${id}" data-frame="${frame}"></div></div>`; };

  function draw(el) {
    const view = viewOf(el.dataset.live), from = el.contains(document.activeElement) ? document.activeElement : null, active = from?.dataset.key;
    let caret = null; try { caret = from && [from.selectionStart, from.selectionEnd]; } catch { /* 文字の位置を持たない欄 */ }
    const tops = [...el.querySelectorAll("[data-scroll]")].map(x => x.scrollTop);
    el.innerHTML = guard("render", () => screen.render(view), broken);
    el.querySelectorAll("[data-scroll]").forEach((x, i) => { x.scrollTop = tops[i] ?? 0; });
    const to = active && [...el.querySelectorAll("[data-key]")].find(x => x.dataset.key === active);
    if (to) { to.focus({ preventScroll: true }); if (caret?.[0] != null) try { to.setSelectionRange(...caret); } catch { /* 同上 */ } }
  }
  /** 置いた枠に、画面とカードと事実を描く。判断が変わった後にも呼ぶ。 */
  function paint(root) {
    root.querySelectorAll("[data-live]").forEach(el => { const view = viewOf(el.dataset.live); guard("update", () => screen.update?.(view)); draw(el); });
    root.querySelectorAll("[data-upcard]").forEach(el => { const { upcard: question, option } = el.dataset, o = option || null; el.innerHTML = guard("card", () => screen.card({ question, option: o, ...reader(question, o, false) }), broken); });
    root.querySelectorAll("[data-note]").forEach(el => {
      const id = el.dataset.note, { index } = at();
      el.textContent = (screen.note ? guard("note", () => screen.note(viewOf(id)), "") : index.options.get(id)?.option.note) ?? "";
    });
  }
  /** 画面の中の操作。描き直しは、screen.js が false を返したときだけしない。 */
  function act(target, value) {
    const el = target.closest("[data-live]"), view = viewOf(el.dataset.live);
    if (guard("act", () => screen.act?.(view, { act: target.dataset.act, value, el: target })) !== false) draw(el);
  }

  function flowCard(q, body) {
    const lanes = q.flow.lanes, n = lanes.length, steps = body.steps ?? [], W = 324, most = Math.max(...[q.current, ...q.options].map(x => x?.steps?.length ?? 0), 5), H = most * FLOW_STEP - 14;
    const cx = lanes.map((_, i) => W * (i + .5) / n), bw = Math.min(98, W / n - 10), top = i => i * FLOW_STEP + 2;
    const lines = steps.slice(1).map((s, i) => `<path d="M${cx[steps[i].lane]} ${top(i) + 50}V${top(i) + 60}H${cx[s.lane]}V${top(i + 1)}" fill="none" stroke="#6d757e" stroke-width="1.5" ${s.rare ? 'stroke-dasharray="4 4"' : ""}/>`).join("");
    const gone = body.gone?.length ? `${esc(q.flow.goneLabel ?? "なくなる仕事")}<br>${body.gone.map(x => `<s>${esc(x)}</s>`).join("")}` : esc(body.note ?? "");
    return `<div class="sheet"><div class="lanes" style="grid-template-columns:repeat(${n},1fr)">${lanes.map(l => `<span>${esc(l.label)}</span>`).join("")}</div><div class="lane-flow" style="height:${H}px"><svg width="${W}" height="${H}">${lanes.slice(1).map((_, i) => `<path d="M${W * (i + 1) / n} 0V${H}" stroke="#e6e8ea"/>`).join("")}${lines}</svg>${steps.map((s, i) => `<div class="${s.rare ? "is-rare" : "is-" + lanes[s.lane].style}" style="left:${cx[s.lane] - bw / 2}px;top:${top(i)}px;width:${bw}px">${esc(s.text)}</div>`).join("")}</div>${gone ? `<div class="gone">${gone}</div>` : ""}</div>`;
  }
  const memoOf = (d, id) => d.memo[id] ? `<button class="memo" data-do="omemo" data-v="${id}">${esc(d.memo[id])}</button>` : "";

  /** 問い1つ分。width は使える幅、height は画面の枠に使える高さ。 */
  function question(id, { width, height }) {
    const { index, board, d } = at(), q = index.questions.get(id), up = q.stage === "up", f = up ? { width: 360, height: 1 } : board.frames[q.frame];
    const n = q.options.length + (q.current ? 1 : 0), gap = 28, one = width < 700;
    // 横に並べ切れないときは、読める大きさを保って折り返す
    const least = Math.min(1, Math.max(225 / f.width, f.width > 500 ? .5 : 0), (width - 4) / f.width), cols = one ? 1 : Math.max(1, Math.min(n, Math.floor((width + gap) / (f.width * least + gap))));
    const scale = Math.min(1, one ? (width - 4) / f.width : (width - gap * (cols - 1)) / cols / f.width, up || one ? 1 : Math.max(.62, height / f.height));
    const body = o => up ? `<div class="frame is-flat" style="width:${360 * scale}px"><div style="width:360px;zoom:${scale}">${q.flow ? flowCard(q, o ?? q.current) : `<div class="sheet card" style="min-height:${q.card.height}px" data-upcard="${q.id}" data-option="${o?.id ?? ""}"></div>`}</div></div>` : live(`${q.id}.${o.id}`, scale);
    const chosen = picked(d, id), skip = skipped(q, index, d);
    return `<div class="qh"><h3>${esc(q.title)}</h3><span class="${chosen && !skip ? "is-go" : ""}">${skip ? esc(q.skip.text) : chosen ? index.options.get(`${id}.${chosen}`).letter + "に決定" : "まだ決めていない"}</span><button class="tx" data-do="oask" data-v="${id}">${d.ask[id] ? "依頼を直す" : "別の案を頼む"}</button></div>${d.ask[id] ? `<p class="memo">${esc(d.ask[id])}</p>` : ""}
      <div class="opts" style="gap:32px ${gap}px">${q.current ? `<article class="opt" style="width:${360 * scale}px"><header><b>いま</b></header>${body(null)}<p>${esc(q.current.line)}</p></article>` : ""}${q.options.map((o, i) => {
        const key = `${q.id}.${o.id}`, yes = chosen === o.id, no = !!d.no[key], needs = up ? needsLine(index, d, o) : null;
        return `<article class="opt ${yes ? "is-yes" : ""} ${no ? "is-no" : ""}" style="width:${f.width * scale}px" data-opt="${key}"><header><b>${letter(i)}　${esc(o.name)}</b>${o.recommended ? `<small>${fell(q.id, o.id) ? "答えの前の推薦" : "AIの推薦"}</small>` : ""}</header>${body(o)}<p>${esc(o.line)}</p>${up ? `<p class="nt ${needs.warn ? "is-warn" : ""}">${esc(needs.text)}</p>` : `<p class="nt" data-note="${key}"></p>`}<div class="acts"><button class="pri" data-do="pick" data-q="${q.id}" data-v="${o.id}">${yes ? "決定を取り消す" : "これにする"}</button>${yes ? "" : `<button data-do="out" data-v="${key}">${no ? "戻す" : "外す"}</button>`}<button data-do="omemo" data-v="${key}">メモ</button>${yes ? `<button data-do="owhy" data-v="${q.id}">${d.why?.[q.id] ? "理由を直す" : "理由を書く"}</button>` : ""}</div>${yes && d.why?.[q.id] ? `<p class="memo">理由：${esc(d.why[q.id])}</p>` : ""}${memoOf(d, key)}</article>`;
      }).join("")}</div>`;
  }
  const pair = (kind, id, now, list) => `<div class="acts">${list.map(([v, t]) => `<button aria-pressed="${now === !!v}" data-do="${kind}" data-q="${id}" data-v="${v}">${t}</button>`).join("")}</div>`;
  const scopeList = () => { const { index, board, d } = at(); return `<div class="qh"><h3>つくる範囲</h3></div><div class="scope">${board.scope.map(s => { const on = inScope(index, d, s.id); return `<section class="${on ? "" : "is-off"}"><small>${esc(s.who)}</small><b>${esc(s.text)}</b>${pair("scope", s.id, on, [["1", "今回"], ["", "あとで"]])}</section>`; }).join("")}</div>`; };
  const factList = () => { const { board, d } = at(); return `<div class="qh"><h3>案が頼っている事実</h3></div><div class="scope">${board.facts.map(x => { const now = factState(d, x.id); return `<section class="${now === false ? "is-off" : ""}"><small>${esc(x.status === "confirmed" ? board.labels?.confirmed ?? "確認できた事実" : board.labels?.hypothesis ?? "まだ仮説")}</small><b>${esc(x.text)}</b><small>${esc(x.source)}</small>${pair("fact", x.id, now, [["1", "合っている"], ["", "違う"]])}</section>`; }).join("")}</div>`; };

  /** 決まった形。いまの画面は show = "base"。 */
  function shape({ width, height, show = "result" }) {
    const { index, board, d } = at(), left = board.questions.filter(q => !skipped(q, index, d) && !picked(d, q.id)).length, bad = connections(index, d);
    const list = show === "base" ? [{ id: "base", line: board.base.line, f: board.frames[board.base.frame] }] : board.result.screens.map(s => ({ id: "res." + s.id, line: s.line, f: board.frames[s.frame] }));
    const total = list.reduce((a, x) => a + x.f.width, 0) + 32 * (list.length - 1), one = width < 700, scale = Math.min(1, width / total, Math.max(.55, height / Math.max(...list.map(x => x.f.height))));
    const frames = `<div class="opts" style="gap:32px">${list.map(({ id, line, f }) => { const k = one ? Math.min(1, width / f.width) : scale; return `<article class="opt" style="width:${f.width * k}px"><header><b>${esc(line)}</b></header>${live(id, k)}<p class="nt" data-note="${id}"></p></article>`; }).join("")}</div>`;
    if (show === "base") return `<div class="qh"><h3>${esc(board.base.title)}</h3></div>${frames}`;
    return `<div class="qh"><h3>${esc(board.result.title)}</h3><span class="${left ? "" : "is-go"}">${left ? `残り${left}` : "すべて決定"}</span></div>${frames}${bad.length ? `<ul class="clash">${bad.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : '<p class="nt">決めたことどうしの食い違いは無い</p>'}`;
  }
  return {
    reset: () => views.clear(), live, question, scopeList, factList, shape, paint, act,
    brief: (board, d) => `<ol class="picks">${board.questions.map(q => { const o = q.options.find(x => x.id === picked(d, q.id)); return `<li class="${o ? "" : "is-open"}"><small>${esc(q.title)}</small><b>${o ? esc(o.name) : "まだ決めていない"}</b></li>`; }).join("")}</ol>`
  };
}
