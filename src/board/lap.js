// まず1周。材料を渡す → 答える → 選ぶ → 1枚、の4つの画面と、1枚の中身。
// 1枚は保存しない。いつも案件から作り直すので、仮説が確かめた物に化けない。文字列だけを返す。
import { boardIndex, decisionsOf, latest, movedInputs, review, roadOf } from "./work.js";
import { isObject } from "./checks.js";
import { picked, letter } from "../engine/model.js";
import { esc } from "./views.js";

export const LAP_ITEM = "target", LAP_QUESTION = "way";
const objectsIn = v => Array.isArray(v) ? v.filter(isObject) : [], DUNNO = "分からない";
/** 下書きの中の、1周のための部分。無ければ null。 */
export function lapOf(c) {
  const x = latest(c, "decisions")?.content.lap; if (!c.board || !isObject(x) || !boardIndex(c).questions.has(LAP_QUESTION)) return null;
  return { missed: objectsIn(x.missed), checks: objectsIn(x.checks), options: isObject(x.options) ? x.options : {}, breaks: isObject(x.breaks) ? x.breaks : {}, about: isObject(x.about) ? x.about : {} };
}
export const lapAsks = c => { const { breaks } = lapOf(c) ?? { breaks: {} }; return (c.asks?.[LAP_ITEM] ?? []).filter(a => a.id in breaks); };
export const lapPick = c => { const d = decisionsOf(c); return d ? picked(d, LAP_QUESTION) : null; };
/** いまの段。人が前の段を見たいときは wanted。 */
export function lapStep(c, wanted = null) {
  if (!lapOf(c)) return "give";
  const chosen = lapPick(c), own = chosen ? "sheet" : lapAsks(c).length && lapAsks(c).every(a => !a.answer) ? "ask" : "pick";
  return ["ask", "pick"].includes(wanted) || (wanted === "sheet" && chosen) ? wanted : own;
}
/** 人の答えで、その案の前提が崩れる所。答えごとに、理由を付けて返す。 */
export function brokenBy(c, option) {
  const { breaks } = lapOf(c);
  return lapAsks(c).flatMap(a => { const why = a.answer && breaks[a.id]?.[a.answer.text]?.[option]; return typeof why === "string" ? [{ ask: a.text, answer: a.answer.text, why }] : []; });
}

/** 推測を、頼んだ人が答えていれば、その答え。答えは、現場で確かめたことにはしない。 */
export function toldOn(c, fact) {
  const { about } = lapOf(c), a = lapAsks(c).find(x => x.answer && x.answer.text !== DUNNO && Array.isArray(about[x.id]) && about[x.id].includes(fact.id));
  return a ? `頼んだ人は「${a.answer.text}」と答えた。現場ではまだ確かめていない` : "";
}

/* ───── 1枚 ───── */
const settled = v => ["Verified", "Valid"].includes(v?.state) && !v.rejected;
export function sheetOf(S, c) {
  const lap = lapOf(c), id = lapPick(c); if (!lap || !id) return null;
  const q = boardIndex(c).questions.get(LAP_QUESTION), d = decisionsOf(c), target = latest(c, "target"), evidence = latest(c, "evidence"), brief = latest(c, "brief")?.content ?? {}, facts = objectsIn(evidence?.content.facts);
  const option = (o, i) => ({ id: o.id, letter: letter(i), name: o.name, idea: "", gain: o.line, lose: "", needs: [], ...lap.options[o.id], why: d.why?.[LAP_QUESTION] ?? "", broken: brokenBy(c, o.id) }), all = q.options.map(option), chosen = all.find(o => o.id === id);
  // 項目に「合っている」を付けても、推測と書いてある事実は推測のまま。確かめたら、出どころつきの版に直す
  const guess = f => f.kind === "guess", open = facts.filter(f => guess(f) && !toldOn(c, f)), leans = new Set(Array.isArray(chosen.needs) ? chosen.needs : []), asks = lapAsks(c);
  const guesses = [
    ...open.filter(f => leans.has(f.id)).map(f => ({ text: f.text, note: "選んだ案が頼っている", key: true })),
    ...open.filter(f => !leans.has(f.id)).map(f => ({ text: f.text, note: "推測" })),
    ...facts.filter(f => guess(f) && toldOn(c, f)).map(f => ({ text: f.text, note: toldOn(c, f), told: true })),
    ...asks.filter(a => !a.answer || a.answer.text === DUNNO).map(a => ({ text: a.text, ask: true, note: a.answer ? "頼んだ人も、まだ分からない" : "まだ答えていない" })),
    ...(settled(target) ? [] : [{ text: "この1枚の目的（だれが、どうなるか）", note: "AIの下書き。まだ人が確かめていない" }])
  ];
  return {
    title: c.title, question: q.title, quote: brief.quote ?? "", who: target?.content.who ?? "", outcome: target?.content.outcome ?? "", keeps: Array.isArray(target?.content.keeps) ? target.content.keeps : [], chosen, rest: all.filter(o => o !== chosen), guesses,
    known: facts.filter(f => !guess(f)), answers: asks.filter(a => a.answer && a.answer.text !== DUNNO).map(a => ({ ask: a.text, answer: a.answer.text })), against: chosen.broken, moved: movedInputs(c, "decisions").map(x => S.name(x.key)), missed: lap.missed, checks: lap.checks, at: latest(c, "decisions").at
  };
}
const movedLine = s => `選んだ後に、${s.moved.map(x => `「${x}」`).join("")}が変わった。この案のままでよいか、見直す`;
/** 人に渡せる文章（Markdown）。 */
export function sheetText(s) {
  const part = (title, lines) => lines.length ? [`## ${title}`, ...lines.map(l => "- " + l), ""] : [];
  return [`# ${s.title}`, "", ...(s.moved.length ? [movedLine(s), ""] : []), `${s.who}が、${s.outcome}`, "", `もとの困りごと: ${s.quote}`, "",
    ...part(`選んだ案: ${s.chosen.name}`, [s.chosen.idea, `得ること: ${s.chosen.gain}`, `失うこと: ${s.chosen.lose}`, ...(s.chosen.why ? [`選んだ理由: ${s.chosen.why}`] : [])].filter(Boolean)),
    ...part("この案の気がかり", s.against.map(x => `${x.why}（「${x.ask}」に「${x.answer}」と答えた）`)),
    ...part("選ばなかった案", s.rest.map(o => `${o.name}。得ること: ${o.gain}。失うこと: ${o.lose}${o.broken.map(x => `。${x.why}（「${x.ask}」に「${x.answer}」と答えた）`).join("")}`)),
    ...part("まだ仮説のこと", s.guesses.map(g => `${g.text}（${g.note}）`)),
    ...part("見落としかもしれないこと（AIの見立て）", s.missed.map(m => `${m.text}。${m.why}（${m.source}）`)),
    ...part("次に確かめること", s.checks.map(x => `${x.text}: ${x.how}`)),
    ...part("頼んだ人の答え（現場ではまだ確かめていない）", s.answers.map(a => `${a.ask} → ${a.answer}`)), ...part("材料にあったこと", s.known.map(f => `${f.text}（${f.source}）`)),
    `${s.at} に選んだ。画面の中の名前と数は見本。`].join("\n") + "\n";
}

/** 推測で置いた所を、薄い順に。重さは、選んだ案が頼っている物、答えの無い問い、無いまま進んだ物の順。 */
export function thinOf(S, c) {
  const next = S.stack.playbooks[S.lap]?.next, full = review(S, { ...c, routes: [...new Set([...c.routes, next])] }), s = sheetOf(S, c), out = [], add = (key, weight, why, always = false) => { if (full.needed.has(key) && (always || !settled(latest(c, key)))) out.push({ key, weight, why }); };
  if (!s) return { full, list: [] };
  const facts = objectsIn(latest(c, "evidence")?.content.facts), g = facts.filter(f => f.kind === "guess"), lean = s.guesses.find(x => x.key), told = s.guesses.filter(x => x.told).length, blank = s.guesses.filter(x => x.ask);
  if (g.length) add("evidence", (lean ? 90 : 50) + 9 * g.length / facts.length, `${facts.length}件のうち${g.length}件が推測${told ? `（${told}件は、頼んだ人の答えだけ）` : ""}。${lean ? `選んだ案は「${lean.text}」に頼っている` : ""}`, true);
  add("target", blank.length ? 70 + blank.length : 40, blank.length ? `「${blank[0].text}」${blank.length > 1 ? `など${blank.length}つ` : ""}の答えが、まだ無い` : "AIの下書きのまま。だれの何のためかを、まだ確かめていない", !!blank.length);
  if (latest(c, "surface")?.content.view !== "gallery") add("surface", 45, "画面の画像が無く、文だけで置いた");
  add("brief", 30, "変えてほしいことと守ることは、AIの見立て");
  S.phases.flatMap(p => p.keys).forEach((k, i) => { if (!latest(c, k)) add(k, 20 - i / 10, `1周では飛ばした。${S.item(k).why}`); });
  return { full, list: out.sort((a, b) => b.weight - a.weight) };
}

/* ───── 画面 ───── */
export const STEPS = [["give", "渡す"], ["ask", "答える"], ["pick", "選ぶ"], ["sheet", "1枚"]];
const copyable = (id, text, cls = "") => `<div class="cp ${cls}"><code id="${id}">${esc(text)}</code><button data-do="cp" data-v="${id}">写す</button></div>`;

/** つなぎ方と、頼む1文。案件の画面のどこからでも出す。link は { tools, ask, ai } 。 */
export function connectView(link, tab, known = false) {
  const { tools = [], ask = "", ai = null } = link ?? {}, now = tools.find(t => t.id === tab) ?? tools[0];
  if (ai) return `<div class="cn is-on"><p class="cn-s"><i></i><b>${esc(ai.client || "AI")}</b> とつながっている</p>${ai.doing ? "" : `<p>AIに、こう頼む</p>${copyable("cn-ask", ask, "is-ask")}`}</div>`;
  if (!now) return "";
  // 1回つないだ後は、つなぎ直さなくてよい。会話を閉じると、つながりの印だけが消える
  if (known) return `<div class="cn"><p>前につないだAIを開き、こう頼む</p>${copyable("cn-ask", ask, "is-ask")}<details class="cn-m"><summary>まだつないでいない、別のAIを使う</summary>${connectView(link, tab)}</details></div>`;
  return `<div class="cn"><div class="tabs" role="group" aria-label="使っているAI">${tools.map(t => `<button data-ai="${t.id}" aria-pressed="${t === now}">${esc(t.name)}</button>`).join("")}</div>
    <ol><li><p>${esc(now.how)}</p>${copyable("cn-line", now.line)}</li><li><p>AIに、こう頼む</p>${copyable("cn-ask", ask, "is-ask")}${now.note ? `<p class="nt">${esc(now.note)}</p>` : ""}</li></ol><p class="cn-s"><i></i>つながるのを待っている。つながると、ここが変わる</p></div>`;
}

/**
 * m: { S, c, step, drafts, link, aiTab, live, locked, small, width, height, asset, home, screen }
 * live は、案件フォルダにつながっているとき。screen(id, 縮尺) は、触れる画面の HTML を返す。
 */
export function lapView(m) {
  const { c, step } = m, done = !!lapOf(c), at = STEPS.findIndex(s => s[0] === step), chosen = lapPick(c);
  const can = id => id !== "give" && done && (id !== "sheet" || chosen);
  const head = `<ol class="ls">${STEPS.map(([id, name], i) => `<li class="${i < at ? "is-done" : i === at ? "is-now" : ""}" ${i === at ? 'aria-current="step"' : ""}>${can(id) && id !== step ? `<button data-lap="${id}"><i>${i + 1}</i>${name}</button>` : `<span><i>${i + 1}</i>${name}</span>`}</li>`).join("")}</ol>`;
  return `<div class="lap l-${step}">${head}${{ give, ask, pick, sheet }[step](m)}</div>`;
}

function materialOf(m) {
  const b = latest(m.c, "brief")?.content ?? {}, x = isObject(b.material) ? b.material : {}, src = x.image && m.asset(x.image);
  return `<section class="mt"><h2>渡した材料</h2><blockquote>${esc(b.quote ?? "")}</blockquote>${src ? `<img src="${esc(src)}" alt="渡した画像">` : x.url ? `<p class="u">${esc(x.url)}</p>` : x.excerpt ? `<p class="x">${esc(x.excerpt)}</p>` : ""}</section>`;
}
function give(m) {
  const ai = m.link?.ai, busy = ai?.doing;
  const main = !m.live ? "<h1>まだ下書きが無い</h1><p>案件のフォルダを、手元の画面で開いてください</p>"
    : busy ? `<h1 tabindex="-1">${esc(ai.client || "AI")} が下書きを作っている</h1><p class="ld">できると、この画面が自動で変わる。<b data-since="${Number(ai.since) || 0}"></b></p><ul class="cm"><li>見落としかもしれないこと</li><li>選ぶだけで答えられる問い（多くて3つ）</li><li>触って比べられる案 2〜3個</li></ul>`
      : `<h1 tabindex="-1">${ai ? "つながった。あとは頼むだけ" : "使っているAIをつなぐ"}</h1>${connectView(m.link, m.aiTab)}`;
  return `<div class="gv"><div>${main}${m.home && !busy ? `<p class="hm">AIが手元に無いときは、<button data-go-home>見本で最後まで試せます</button></p>` : ""}</div>${materialOf(m)}</div>`;
}

const missedCard = (x, big) => `<article class="ms-c ${big ? "is-big" : ""}"><b>${esc(x.text)}</b><p>${esc(x.why)}</p><small>${esc(x.source)}</small></article>`;
function ask(m) {
  const { c, drafts } = m, lap = lapOf(c), asks = lapAsks(c);
  const one = (a, i) => { const key = `${LAP_ITEM}/${a.id}`, now = drafts.get(key) ?? a.answer?.text ?? "", known = [...(a.choices ?? []), DUNNO], free = now && !known.includes(now);
    return `<section class="q3"><h2><i>${i + 1}</i>${esc(a.text)}</h2>${a.why ? `<p class="nt">${esc(a.why)}</p>` : ""}<div class="q3-c" role="group" aria-label="${esc(a.text)}">${known.map(x => `<button data-fill="${esc(key)}" data-v="${esc(x)}" aria-pressed="${now === x}">${esc(x)}</button>`).join("")}</div><details ${free ? "open" : ""}><summary>自分の言葉で書く（任意）</summary><textarea data-draft="${esc(key)}" rows="2" aria-label="${esc(a.text)}">${esc(free ? now : "")}</textarea></details></section>`; };
  const more = lap.missed.slice(1);
  return `<h1 tabindex="-1">見落としていませんか</h1><p class="ld">AIの見立て。まだ確かめていない</p>${lap.missed.slice(0, 1).map(x => missedCard(x, true)).join("")}${more.length ? `<details class="mr"><summary>ほかの見落とし候補 ${more.length}</summary>${more.map(x => missedCard(x)).join("")}</details>` : ""}
    ${asks.length ? `<h2 class="h">あなたにしか分からないこと ${asks.length}つ</h2><div class="qs3">${asks.map(one).join("")}</div>` : ""}<div class="go"><button class="pri" data-do="lap-answer" ${m.locked ? "disabled" : ""}>触れる案を見る</button>${asks.length ? '<span class="nt">答えなくても進める。答えの無い問いは、仮説として1枚に残る</span>' : ""}</div>`;
}

const brokenLine = x => `<b class="bk-w">${esc(x.why)}</b><small class="bk-a">「${esc(x.ask)}」に「${esc(x.answer)}」と答えたため</small>`;
function pick(m) {
  const { c, S } = m, lap = lapOf(c), d = decisionsOf(c), q = boardIndex(c).questions.get(LAP_QUESTION), f = c.board.frames[q.frame], n = q.options.length, gap = 28, wide = f.width > 500, one = m.small || wide, facts = objectsIn(latest(c, "evidence")?.content.facts);
  // 案の名前と「これにする」を上に残したまま、画面が1つ分、下まで見える大きさにする
  const fit = m.small ? 1 : Math.min(1, Math.max(.75, (m.height - 72) / f.height)), w = fit * (one ? Math.min(f.width, wide && m.width > 1000 ? m.width - 400 : m.width) : Math.min(f.width, (m.width - gap * (n - 1)) / n)), chosen = lapPick(c);
  const card = (o, i) => {
    const x = { idea: "", gain: o.line, lose: "", needs: [], ...lap.options[o.id] }, broken = brokenBy(c, o.id), leans = facts.filter(y => y.kind === "guess" && Array.isArray(x.needs) && x.needs.includes(y.id));
    return `<article class="op ${chosen === o.id ? "is-yes" : ""}" data-opt="${o.id}"><div class="op-h"><header><h2><i>${letter(i)}</i>${esc(o.name)}</h2><button class="pri" data-do="lap-pick" data-v="${o.id}" ${m.locked ? "disabled" : ""}>${chosen === o.id ? "1枚を見る" : "これにする"}</button></header></div><p class="id">${o.recommended ? `<span class="tg ${broken.length ? "is-was" : ""}">${broken.length ? "答えの前の推薦" : "AIの推薦"}</span>` : ""}${esc(x.idea)}</p>
      <div class="op-s">${m.screen(`${LAP_QUESTION}.${o.id}`, w / f.width)}</div>
      <dl><dt>得る</dt><dd>${esc(x.gain)}</dd><dt>失う</dt><dd>${esc(x.lose)}</dd>${leans.length ? `<dt class="is-g">仮説</dt><dd>${leans.map(y => `${esc(y.text)}${toldOn(c, y) ? `<small class="bk-a">${esc(toldOn(c, y))}</small>` : "<br>"}`).join("")}</dd>` : ""}${broken.length ? `<dt>注意</dt><dd>${broken.map(brokenLine).join("")}</dd>` : ""}</dl></article>`;
  };
  const wish = d.ask[LAP_QUESTION], redo = `UX Workbench の案を、頼んだとおりに作り直して`;
  return `<h1 tabindex="-1">${esc(q.title)}</h1><p class="ld">どれも押して動かせる。画面の中の名前と数は見本</p><div class="ops ${wide ? "is-wide" : ""}" style="--n:${one ? 1 : n};--w:${w}px">${q.options.map(card).join("")}</div>
    <div class="go is-l">${wish ? `<div><p class="memo">${esc(wish)}</p>${m.live ? `<p>AIに、こう頼む</p>${copyable("lap-redo", redo, "is-ask")}` : ""}</div>` : ""}<button class="tx" data-do="oask" data-v="${LAP_QUESTION}">${wish ? "頼んだことを直す" : "どれも違う。別の案を頼む"}</button></div>`;
}

function sheet(m) {
  const { S, c } = m, s = sheetOf(S, c), f = c.board.frames[boardIndex(c).questions.get(LAP_QUESTION).frame], room = m.small ? m.width - 40 : f.width > 500 ? 520 : 300, scale = Math.min(1, room / f.width);
  const li = (l, fn) => `<ul>${l.map(x => `<li>${fn(x)}</li>`).join("")}</ul>`, opt = o => `<b>${o.letter}　${esc(o.name)}</b><p>${esc(o.idea)}</p><dl><dt>得る</dt><dd>${esc(o.gain)}</dd><dt>失う</dt><dd>${esc(o.lose)}</dd></dl>`;
  return `<div class="sh-a"><h1 tabindex="-1">渡せる1枚ができた</h1><span class="sp"></span><button data-do="lap-copy">文章で写す</button>${m.live ? '<button class="pri" data-do="lap-file">触れるファイルで受け取る</button>' : ""}</div>
  <article class="sh"><header><p>${esc(s.question)}<span>${esc(s.at)}</span></p><h2><small>${esc(s.who)}が、</small>${esc(s.outcome)}</h2><blockquote>${esc(s.quote)}</blockquote>${s.moved.length ? `<p class="mv">${esc(movedLine(s))}</p>` : ""}</header>
    <section class="sh-c"><div class="sh-p">${m.screen(`res.chosen`, scale)}</div><div><h3>選んだ案</h3><div class="sh-o">${opt(s.chosen)}</div>${s.chosen.why ? `<p class="memo">理由：${esc(s.chosen.why)}</p>` : ""}<button class="tx np" data-do="owhy" data-v="${LAP_QUESTION}">${s.chosen.why ? "理由を直す" : "選んだ理由を足す（任意）"}</button>${s.against.length ? `<div class="ag"><h3>この案の気がかり</h3>${s.against.map(brokenLine).join("")}</div>` : ""}<h3>選ばなかった案</h3>${s.rest.map(o => `<div class="sh-r">${opt(o)}${o.broken.map(brokenLine).join("")}</div>`).join("")}</div></section>
    ${s.answers.length ? `<section class="sh-w"><h3>頼んだ人の答え<small>現場ではまだ確かめていない</small></h3>${li(s.answers, a => `<b>${esc(a.answer)}</b><small>${esc(a.ask)}</small>`)}</section>` : ""}
    <section class="sh-g"><h3>まだ仮説のこと</h3>${li(s.guesses, g => `<b class="${g.key ? "is-key" : ""}">${esc(g.text)}</b><small>${esc(g.note)}</small>`)}</section>
    <section><h3>見落としかもしれないこと<small>AIの見立て</small></h3>${li(s.missed, x => `<b>${esc(x.text)}</b><small>${esc(x.why)}</small>`)}</section>
    <section><h3>次に確かめること</h3>${li(s.checks, x => `<b>${esc(x.text)}</b><small>${esc(x.how)}</small>`)}</section></article>
  ${deeper(m)}`;
}

/** 1周の後。全体の中のどこまで来たかと、薄い順の次の一手。 */
function deeper(m) {
  const { S, c } = m, { full, list } = thinOf(S, c), road = roadOf(S, full);
  return `<section class="dp np"><h2>ここから深める</h2><p class="ld">推測で置いた所が、薄い順</p><ol class="dp-n">${list.slice(0, 3).map(x => `<li><button data-deep="${x.key}" ${m.locked ? "disabled" : ""}><b>${esc(S.name(x.key))}</b><span>${esc(x.why)}</span></button></li>`).join("")}</ol>
    <h3>道のりの全体</h3><ol class="dp-r">${S.phases.map(({ id, name }) => { const p = road.find(x => x.id === id); if (!p) return `<li class="is-off"><b>${esc(name)}</b><span class="ds"></span><small>要るときに足す</small></li>`; const has = p.keys.filter(k => latest(c, k)).length; return `<li><b>${esc(p.name)}</b><span class="ds" aria-hidden="true">${p.keys.map(k => `<i class="${latest(c, k) ? full.info[k].step ? "is-half" : "is-on" : ""}"></i>`).join("")}</span><small>${has ? `下書きまで ${has} / ${p.keys.length}` : "これから"}</small></li>`; }).join("")}</ol></section>`;
}
