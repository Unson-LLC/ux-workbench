// 道のり。段階 → 項目 → 4つのこと（何のため、できあがり、要る情報、次の動き）を、押した所で開く。
// 文字列だけを返す。段階と項目の中身は roadmap.ja.json にあり、ここには書かない。
import { asksOf, holeAsks, needsOf, roadOf } from "./work.js";
import { digest, esc } from "./views.js";

const SOURCE = { have: "もうある", ai: "AIが集められる", human: "人に聞く" };
/**
 * m: { S, c, r, phase, item, drafts, live, small, name, mark, state, stateCls, say, preview, sample, why }
 * focus は、「ここから深める」で押した項目と理由。その項目の、いまやること1つだけを上に出す。
 * live は、案件フォルダにつながっていて、AIが直接書けるとき。
 */
export function roadView(m) {
  const { S, r, name } = m, road = roadOf(S, r), next = r.next, open = road.find(p => p.id === m.phase) ?? null, focus = m.focus?.key === m.item && r.info[m.item]?.step ? m.focus : null;
  const total = road.reduce((a, p) => a + p.keys.length, 0), left = road.reduce((a, p) => a + p.left.length, 0), human = road.reduce((a, p) => a + p.human, 0);
  const mine = next?.who === "human", turn = who => `<em class="tn is-${who}">${who === "human" ? "あなたの番" : "AIの番"}</em>`;
  const hero = `<section class="nx ${mine ? "is-mine" : ""} ${open ? "is-slim" : ""}"><div><p class="nx-t">次にやること${next ? turn(next.who) : ""}</p><h1>${next ? esc(m.say(next)) : "この進め方でやることは、全部終わった"}</h1>${next && !open ? `<p class="nx-w">${esc(S.item(next.key).why)}</p>` : ""}</div>${next && m.item !== next.key ? `<button class="pri" data-item="${next.key}">開く</button>` : ""}</section>`;
  // 狭い画面では、項目が全画面で開くので、その先頭に出す
  const only = focus && !m.small ? focusCard(m, focus) : "";
  const tally = `<p class="tl"><span><b>${total - left}</b> / ${total} 済み</span>${left ? `<span>残り <b>${left}</b></span><span>あなたの番 <b>${human}</b></span><span>AIの番 <b>${left - human}</b></span>` : ""}</p>`;
  const stop = p => `<li class="ph is-${p.state} ${open === p ? "is-open" : ""}"><button data-phase="${p.id}" aria-expanded="${open === p}"><i class="no" aria-hidden="true">${p.state === "done" ? "" : p.no}</i><span class="ph-b"><small class="ph-h">${p.state === "now" ? "いまここ" : p.state === "done" ? "済み" : ""}</small><b>${esc(p.name)}</b><span class="ln">${esc(p.line)}</span><span class="pg"><span class="ds" aria-hidden="true">${p.keys.map(k => `<i class="${r.info[k].step ? r.info[k].cur ? "is-half" : "" : "is-on"}"></i>`).join("")}</span>${p.done} / ${p.keys.length} 済み</span>${p.left.length ? `<span class="wh">${p.human ? `<em class="is-human">あなた ${p.human}</em>` : ""}${p.ai ? `<em class="is-ai">AI ${p.ai}</em>` : ""}</span>` : ""}</span></button>${m.small && open === p ? panel({ ...m, focus }, p) : ""}</li>`;
  // 今回使わない段階も、全体の中での場所が分かるように、薄く残す
  const path = S.phases.map(p => { const own = road.find(x => x.id === p.id); return own ? stop(own) : `<li class="ph is-off"><div><i class="no" aria-hidden="true"></i><span class="ph-b"><small class="ph-h"></small><b>${esc(p.name)}</b><span class="ln">今回は使わない</span></span></div></li>`; }).join("");
  const rest = S.keys.filter(k => !r.needed.has(k) && (S.made(k) || r.info[k].cur));
  return `${only || (focus || m.item && m.item === next?.key ? "" : hero)}<div class="rd ${open ? "is-open" : ""}">${open ? "" : tally}<ol class="path">${path}</ol>${open && !m.small ? panel({ ...m, focus }, open) : ""}</div>${rest.length ? `<details class="un"><summary>この進め方では使わない物 ${rest.length}</summary><p>${rest.map(k => `<button data-open="${k}">${esc(name(k))}</button>`).join("")}</p></details>` : ""}`;
}

function focusCard(m, { key, why }) {
  const s = m.r.info[key].step, who = s.who === "human" ? "あなたの番" : "AIの番";
  return `<section class="nx is-focus"><p class="nx-t">「${esc(m.name(key))}」を深める<em class="tn is-${s.who}">${who}</em></p><h1>${esc(m.say(s))}</h1>${why ? `<p class="nx-w">${esc(why)}</p>` : ""}<div class="nx-m">${move(m, key)}</div></section>`;
}

/** 開いた段階。項目を押す前は並び、押した後は左に並び、右に中身。 */
function panel(m, p) {
  const { S, r, name } = m, item = p.keys.includes(m.item) ? m.item : null;
  const line = k => { const s = r.info[k].step; return !s ? item ? "済み" : "" : s.ready ? m.short(s) : `${s.waits.map(name).join("・")}が先`; };
  const who = k => { const s = r.info[k].step; return s?.ready ? s.who === "human" ? "is-mine" : "is-ai" : ""; };
  const cards = p.keys.map(k => { const i = r.info[k]; return `<button class="im ${m.stateCls(k)} ${who(k)} ${m.fresh.has(k) ? "is-fresh" : ""}" data-item="${k}" aria-current="${k === item}"><b>${esc(name(k))}</b><span class="st">${m.mark(k)}${esc(m.state(k))}</span>${item ? "" : `<span class="im-w">${esc(S.item(k).why)}</span>`}<small>${who(k) === "is-mine" ? "<em>あなた</em>" : who(k) === "is-ai" ? "<em>AI</em>" : ""}${esc(line(k))}</small></button>`; }).join("");
  return `<section class="pn ${item ? "has-item" : ""}" aria-label="${esc(p.name)}"><div class="ims">${cards}</div>${item ? detail(m, p, item) : ""}</section>`;
}

function detail(m, p, k) {
  const { S, r, name } = m, i = r.info[k], sample = !i.cur && S.samples.items[k];
  const part = (n, title, body, more = "") => `<section class="d${n}"><h3><i>${n}</i>${title}${more}</h3>${body}</section>`;
  return `<article class="dt" aria-labelledby="dt-name" tabindex="-1"><header><button class="bk" data-item="" aria-label="${esc(p.name)}へ戻る">←</button><h2 id="dt-name">${esc(name(k))}</h2><span class="st">${m.mark(k)}${esc(m.state(k))}</span></header><div class="dc">${m.focus && m.small ? focusCard(m, m.focus) : ""}<div>
    ${part(1, "何のために", `<p class="d-why">${esc(S.item(k).why)}</p>`)}
    ${i.cur ? part(2, "できあがり", `<div class="pv" inert>${m.preview(k)}</div><button class="tx" data-open="${k}">全部見る・直す</button>`)
    : part(2, "できあがりの見本", sample ? `<div class="pv is-sample" inert>${m.sample(k)}</div><p class="nt">${esc(S.samples.note)}。この案件の中身ではない</p>` : "<p>見本は無い</p>", '<span class="sp-t">見本</span>')}</div><div>
    ${part(3, "要る情報", needs(m, k))}
    ${m.focus ? "" : part(4, "次の動き", move(m, k))}</div></div></article>`;
}

function needs(m, k) {
  const { S, c, r } = m, list = needsOf(S, c, r, k);
  const row = x => {
    const text = x.kind === "input" ? x.source === "have" ? digest(r.info[x.key].cur.content, c.board, m.decided(x.key)) : "まだ無い" : x.value || (x.source === "have" ? "" : r.info[k].cur ? "空欄" : "まだ無い");
    return `<li class="is-${x.source}"><span class="so">${SOURCE[x.source]}</span><div><b>${x.kind === "input" ? `<button data-item="${x.key}">${esc(x.text)}</button>` : esc(x.text)}${x.kind === "input" && x.state !== "None" ? `<small>${m.mark(x.key)}${esc(m.state(x.key))}</small>` : ""}${x.miss ? `<small>${x.miss} / ${x.total} 空欄</small>` : ""}</b>${text ? `<p>${esc(text)}</p>` : ""}</div></li>`;
  };
  const open = r.info[k].cur?.open ?? [], gaps = r.info[k].gaps.length;
  const rank = ["human", "ai", "have"]; list.sort((a, b) => rank.indexOf(a.source) - rank.indexOf(b.source));   // 足りない物を先に
  return `<ul class="nd-l">${list.map(row).join("") || '<li class="is-have"><div>ほかに要る物は無い</div></li>'}</ul>${open.length ? `<p class="d-open"><b>まだ分かっていないこと</b>${esc(open.join("、"))}</p>` : ""}${gaps ? `<button class="tx" data-gap="${k}:0">見落とし ${gaps}件を見る</button>` : ""}`;
}

/** 問い1つ。長い文は求めず、選ぶか、短く書く。 */
function askField(m, k, a) {
  const key = `${k}/${a.id}`, value = m.drafts.get(key) ?? "";
  return `<div class="ak"><label for="ak-${esc(a.id)}">${esc(a.text)}</label>${a.why ? `<small>${esc(a.why)}</small>` : ""}<div class="ch">${[...(a.choices ?? []), "分からない"].map(x => `<button type="button" data-fill="${esc(key)}" data-v="${esc(x)}" aria-pressed="${value === x}">${esc(x)}</button>`).join("")}</div>${a.number ? `<input id="ak-${esc(a.id)}" autocomplete="off" data-draft="${esc(key)}" inputmode="numeric" value="${esc(value)}" placeholder="数">` : `<textarea id="ak-${esc(a.id)}" data-draft="${esc(key)}" rows="2" placeholder="短く書く">${esc(value)}</textarea>`}</div>`;
}

function move(m, k) {
  const { S, c, r, name } = m, i = r.info[k], s = i.step, off = m.locked ? "disabled" : "";
  const waits = s && !s.ready ? `<p class="wt">先に<span>${s.waits.map(a => `<button data-item="${a}">${esc(name(a))}</button>`).join("")}</span>が決まると進める</p>` : "";
  if (!s) return `<p class="ok">${i.cur ? "済み。いまは、することが無い" : "いまは、要らない"}</p>`;
  const form = (list, act) => `<form class="aks" data-asks="${k}">${list.map(a => askField(m, k, a)).join("")}<div class="acts"><button type="button" class="pri" data-do="${act}" ${off}>答える</button></div></form>`;
  const judge = '<div class="judge"></div>';
  if (s.act === "answer") return !s.ready ? waits : form(asksOf(S, c, k).filter(a => !a.answer), "answer");
  if (s.act === "give") { const holes = holeAsks(S, c, k).map(a => ({ ...a, number: true })); return waits + (holes.length ? form(holes, "fill") : `<div class="acts"><button class="pri" data-open="${k}">開いて入れる</button></div>`); }
  if (s.act === "decide") return waits + `<p>触れる案を比べて、残り${i.undecided}つを選ぶ</p><div class="acts"><button class="${s.ready ? "pri" : ""}" data-open="${k}">案を比べる</button></div>`;
  if (s.act === "confirm") return `${waits}<p>AIの下書き。合っているかは、人が決める</p><div class="acts"><button class="${s.ready ? "pri" : ""}" data-do="ok" ${off}>合っている</button><button data-do="ng" ${off}>違う</button></div>${judge}`;
  if (s.act === "recheck") return `${waits}<p>${esc(m.why(k))}</p><div class="acts"><button class="pri" data-do="asis" ${off}>このまま使える</button><button data-open="${k}">新しい版を入れる</button></div>`;
  const told = s.act === "use" ? "<p>あなたの答えを、AIが中身に入れる</p>" : i.state === "Stale" ? `<p>${esc(m.why(k))}</p>` : "";
  if (waits) return waits + told;
  const tail = i.state === "Stale" && (i.moved.length || i.cur?.rejected) ? `<button data-do="asis" ${off}>このまま使える</button>` : s.act === "remake" && i.cur?.state === "Hypothesis" && i.state !== "Stale" ? `<button data-do="ok" ${off}>このまま合っている</button>` : "";
  if (!m.live) return `${told}<p>依頼文を写して、使っているAIに渡す。戻った物は、仮説として入る</p><div class="acts"><button class="pri" data-do="hand">AIに渡す</button>${tail}</div>${judge}`;
  return `${told}<p>つないだAIに、こう頼む</p><p class="say" id="say">UX Workbench の「${esc(name(k))}」を進めて</p><div class="acts"><button class="pri" data-do="say">写す</button>${tail}<button data-do="hand">つないでいないAIに渡す</button></div>${judge}`;
}
