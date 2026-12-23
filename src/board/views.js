// 成果物の実物を描く。どれも文字列を返し、置かれた幅（container）で形を変える。
import { STAGES, LIFECYCLE_OPS, EDGE_CASES, isObject } from "./checks.js";

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const list = v => Array.isArray(v) ? v : [];
const rows = v => list(v).filter(isObject);
const each = (v, fn) => list(v).map(fn).join("");
const HOLE = '<span class="hole">空欄</span>';
const val = v => v === null || v === undefined || v === "" ? HOLE : esc(v);
const bullets = (title, items, cls = "") => list(items).length ? `<section class="bl ${cls}"><h4>${esc(title)}</h4><ul>${each(items, x => `<li>${esc(x)}</li>`)}</ul></section>` : "";
const lacks = items => bullets("材料に無く、書けなかったこと", items, "is-lack");
const at = (kind, id) => `data-at="${esc(kind + ":" + id)}"`;
const STAGE_SHORT = { onboarding: "使い始め", daily: "ふだん", exception: "うまくいかないとき", handover: "引き継ぎ", exit: "終わり" };
const OP_SHORT = { create: "作る", read: "見る", update: "変える・決める", suspend: "止める", cancel: "取り消す", resume: "再開", archive: "終えて見返す", export: "外へ出す" };
const EDGE_SHORT = { empty_state: "何も無い", unauthorized: "権限が無い", interrupted: "途中で切れた", cancel_undo: "戻したい", conflict: "重なった" };
const SLICE = { mvp: "今回", later: "あとで", out: "やらない" };
const FACT = { said: "本人の言葉", seen: "画面で見た", code: "コードで確認", record: "記録で確認", guess: "推測" };

const image = (ctx, name, alt) => { const src = ctx.asset(name); return src ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" draggable="false">` : `<div class="noimg">画像が無い</div>`; };
/** 流れに入っていない話と操作。流れの検査が、体験と対象の側にも印を付ける。 */
const unlinked = ctx => new Set(ctx.gaps("flow").map(g => g.at.story ?? (g.at.op && `${g.at.object}.${g.at.op}`)).filter(Boolean));

const later = (ctx, id) => ctx.edit ? `<button class="ltr" data-do="later" data-v="${esc(id)}">今回はやらない</button>` : "";
function table(heads, body, cls = "") { return `<div class="tb"><table class="${cls}"><thead><tr>${heads.map(h => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table></div>`; }
const cell = (label, html, cls = "") => `<td data-l="${esc(label)}" class="${cls}">${html}</td>`;

let drawn = 0;
function stateMap(c, tall) {
  const nodes = rows(c.nodes).map(n => ({ ...n, col: Number(n.col) || 0, row: Number(n.row) || 0 })); if (!nodes.length) return '<p class="na">状態は、まだ無い</p>';
  const NW = tall ? 122 : 150, NH = 46, PX = tall ? 144 : 246, PY = tall ? 126 : 126, id = "ar" + ++drawn;
  const spot = Object.fromEntries(nodes.map(n => [n.id, tall ? { x: n.row * PX + 5, y: n.col * PY + 22 } : { x: n.col * PX + 6, y: n.row * PY + 6 }]));
  const W = Math.max(...Object.values(spot).map(p => p.x)) + NW + 6, H = Math.max(...Object.values(spot).map(p => p.y)) + NH + 6;
  const pairs = new Set(rows(c.edges).map(e => e.from + ">" + e.to));
  const lines = rows(c.edges).filter(e => spot[e.from] && spot[e.to]).map(e => {
    const a = spot[e.from], b = spot[e.to], shift = pairs.has(e.to + ">" + e.from) ? (e.from < e.to ? 34 : -34) : 0;
    const ax = a.x + NW / 2, ay = a.y + NH / 2, bx = b.x + NW / 2, by = b.y + NH / 2, dx = bx - ax, dy = by - ay;
    const flat = Math.abs(dx) * NH > Math.abs(dy) * NW, sx = Math.sign(dx), sy = Math.sign(dy);
    const p = flat ? [ax + sx * NW / 2, ay + (shift ? shift / 3 : 0)] : [ax + shift, ay + sy * NH / 2], q = flat ? [bx - sx * NW / 2, by + (shift ? shift / 3 : 0)] : [bx + shift, by - sy * NH / 2];
    const side = tall && flat, mx = (p[0] + q[0]) / 2, my = side ? a.y + (shift < 0 ? -11 : NH + 13) : (p[1] + q[1]) / 2, w = [...e.label].length * 12 + 8;
    return `<path d="M${p}L${q}" marker-end="url(#${id})"/><rect x="${mx - w / 2}" y="${my - 10}" width="${w}" height="20" class="lb"/><text x="${mx}" y="${my + 4}">${esc(e.label)}</text>`;
  }).join("");
  const boxes = nodes.map(n => `<g class="nd is-${esc(n.kind ?? "mid")}"><rect x="${spot[n.id].x}" y="${spot[n.id].y}" width="${NW}" height="${NH}" rx="9"/><text x="${spot[n.id].x + NW / 2}" y="${spot[n.id].y + NH / 2 + 5}">${esc(n.label)}</text></g>`).join("");
  return `<svg class="sm ${tall ? "is-tall" : "is-wide"}" viewBox="0 0 ${W} ${H}" style="max-width:${W * 1.15}px" role="img" aria-label="状態の図"><defs><marker id="${id}" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8z" class="arr"/></marker></defs>${lines}${boxes}</svg>`;
}

function markdown(text) {
  const inline = s => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer noopener">$1</a>');
  const out = [], lines = String(text ?? "").replace(/\r/g, "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; let m;
    if (/^```/.test(l)) { const code = []; while (++i < lines.length && !/^```/.test(lines[i])) code.push(lines[i]); out.push(`<pre>${esc(code.join("\n"))}</pre>`); }
    else if ((m = /^(#{1,6})\s+(.*)/.exec(l))) out.push(`<h${Math.min(6, m[1].length + 2)}>${inline(m[2])}</h${Math.min(6, m[1].length + 2)}>`);
    else if (/^\s*\|.*\|\s*$/.test(l)) {
      const t = []; while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) t.push(lines[i++].trim().slice(1, -1).split("|").map(x => x.trim())); i--;
      const body = t.filter(r => !r.every(x => /^:?-+:?$/.test(x)));
      out.push(`<div class="tb"><table><thead><tr>${body[0].map(x => `<th>${inline(x)}</th>`).join("")}</tr></thead><tbody>${body.slice(1).map(r => `<tr>${r.map(x => `<td>${inline(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`);
    } else if (/^\s*([-*]|\d+\.)\s+/.test(l)) { const items = []; while (i < lines.length && (m = /^\s*(?:[-*]|\d+\.)\s+(.*)/.exec(lines[i]))) { items.push(m[1]); i++; } i--; out.push(`<ul>${items.map(x => `<li>${inline(x)}</li>`).join("")}</ul>`); }
    else if (/^>\s?/.test(l)) out.push(`<blockquote>${inline(l.replace(/^>\s?/, ""))}</blockquote>`);
    else if (l.trim()) { const p = [l]; while (lines[i + 1]?.trim() && !/^(#|```|>|\s*[-*]\s|\s*\d+\.\s|\s*\|)/.test(lines[i + 1])) p.push(lines[++i]); out.push(`<p>${p.map(inline).join("<br>")}</p>`); }
  }
  return `<div class="md">${out.join("")}</div>`;
}
const jsonTree = v => isObject(v) ? `<dl class="js">${Object.entries(v).map(([k, x]) => `<dt>${esc(k)}</dt><dd>${jsonTree(x)}</dd>`).join("")}</dl>` : Array.isArray(v) ? (v.length ? `<ol class="js">${v.map(x => `<li>${jsonTree(x)}</li>`).join("")}</ol>` : "0件") : v === null ? HOLE : esc(v);

function objectsView(c, ctx) {
  const off = unlinked(ctx), objs = rows(c.objects), ops = Object.entries(OP_SHORT);
  const mark = (o, k) => {
    const x = o.operations?.[k], id = `${o.name}.${k}`;
    if (!isObject(x) || !x.status) return ["is-hole", "空欄", "決定にも仕様にも書かれていない"];
    if (x.status === "mvp") return off.has(id) ? ["is-off", list(x.roles).join("・"), "要るのに、流れが無い"] : ["is-on", list(x.roles).join("・"), ""];
    return x.status === "later" ? ["is-later", "あとで", x.reason] : ["is-na", "—", x.reason];
  };
  const wide = `<div class="tb"><table class="mx"><thead><tr><th></th>${ops.map(([k, l]) => `<th title="${esc(LIFECYCLE_OPS[k])}">${l}</th>`).join("")}</tr></thead><tbody>${objs.map(o => `<tr><th>${esc(o.name)}</th>${ops.map(([k]) => { const [cls, t, why] = mark(o, k); return `<td class="${cls}" ${at("op", o.name + "." + k)} title="${esc(why ?? "")}">${cls === "is-off" ? `<i>流れなし</i>` : ""}<span>${esc(t)}</span></td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
  const tight = objs.map(o => `<section class="ob"><h4>${esc(o.name)}</h4><div class="g4">${ops.map(([k, l]) => { const [cls, t, why] = mark(o, k); return `<div class="${cls}" ${at("op", o.name + "." + k)} title="${esc(why ?? "")}"><b>${l}</b><span>${cls === "is-off" ? "流れなし" : esc(t)}</span></div>`; }).join("")}</div></section>`).join("");
  const props = objs.map(o => `<section class="pr"><h4>${esc(o.name)}</h4><ul>${rows(o.attributes).map(a => {
    const hole = !a.set_by && !a.where && !a.fixed_reason;
    return `<li class="${hole ? "is-hole" : ""}" ${at("attr", o.name + "." + a.name)}><b>${esc(a.name)}</b><span>${hole ? "だれが決めるか、空欄" : a.fixed_reason ? "固定。" + esc(a.fixed_reason) : `${esc(list(a.set_by).join("・"))}。${esc(a.where)}`}</span></li>`;
  }).join("")}</ul></section>`).join("");
  return `<div class="legend"><span class="is-on">受け持つ人</span><span class="is-off">要るのに流れが無い</span><span class="is-hole">決まっていない</span><span class="is-na">— 要らない</span></div><div class="w-only">${wide}</div><div class="n-only">${tight}</div><h3>項目を、だれがどこで決めるか</h3><div class="props">${props}</div>`;
}

const VIEWS = {
  brief: c => `<blockquote class="quote">${esc(c.quote)}<small>${esc(c.quoteNote ?? "")}</small></blockquote><div class="two">${bullets("変えてほしいこと", c.wants)}${bullets("守ること", c.keeps)}</div>`,
  facts: (c, ctx) => `<ol class="fx">${rows(c.facts).map(f => `<li class="is-${esc(f.kind)}" ${at("fact", f.id)}><span class="k">${esc(FACT[f.kind] ?? f.kind)}</span><div><b>${esc(f.text)}</b><small>${esc(f.source)}</small></div>${f.image ? `<figure style="--y:${Number(f.look ?? 0) * 100}%">${image(ctx, f.image, "")}</figure>` : ""}</li>`).join("")}</ol>
    ${rows(c.steps).length ? `<h3>1件片づくまでに押す回数（いまの画面）</h3><div class="steps">${rows(c.steps).map(s => `<div><b>${esc(s.now)}</b><span>${esc(s.name)}</span></div>`).join("")}</div>` : ""}${bullets("見ていない・記録が無い", c.unseen, "is-lack")}`,
  roles: c => table(["役割", "めざすこと", "恐れていること", "引き受けること", "決められること", "止める力"], rows(c.roles).map(r => `<tr><th>${esc(r.name)}</th>${[["めざすこと", r.goal], ["恐れていること", r.fear], ["引き受けること", r.duty], ["決められること", r.power], ["止める力", r.veto]].map(([l, v]) => cell(l, val(v), v ? "" : "is-hole")).join("")}</tr>`).join(""), "st") + lacks(c.missing),
  states: c => `<div class="w-only">${stateMap(c, false)}</div><div class="n-only">${stateMap(c, true)}</div><div class="two">${bullets("説明できていない実例", c.unexplained, "is-lack")}${bullets("いまの回避策", c.workarounds)}</div>`,
  rules: c => `<div class="rl">${rows(c.rules).map((r, i) => `<article class="${r.hit ? "" : "is-miss"}"><div class="wt"><p class="wh">${esc(r.when)}</p><p class="th">${esc(r.then)}</p><dl><dt>見る物</dt><dd>${val(r.see)}</dd><dt>失う物</dt><dd>${val(r.lose)}</dd></dl></div><div class="cg"><p class="k">1つ変えると：${esc(r.change)}</p><dl><dt>予測</dt><dd>${val(r.guess)}</dd><dt>実際</dt><dd>${val(r.actual)}</dd></dl><p class="hit">${r.hit ? "予測どおり" : "予測と違った"}</p></div></article>`).join("")}</div>`,
  target: c => `<p class="lead"><small>${esc(c.who)}が、</small>${esc(c.outcome)}</p><div class="two">${bullets("守ること", c.keeps)}<section class="bl"><h4>失敗をどう測るか</h4><ul class="ms">${rows(c.fails).map(f => `<li><span>${esc(f.text)}</span>${f.value === null || f.value === undefined ? '<span class="hole">いまの値なし</span>' : `<b>${esc(f.value)}</b>`}</li>`).join("")}</ul></section></div>${lacks(c.missing)}`,
  compare: c => { const cols = [["keep", "いまのまま"], ["drop", "やめる"], ["auto", "自動にする"], ["hand", "人がする"]];
    return table(["仕事", ...cols.map(x => x[1])], rows(c.rows).map(r => `<tr><th>${esc(r.work)}</th>${cols.map(([k, l]) => { const v = r[k], on = r.pick === k; return cell(l, v ? `${on ? `<i class="pk">${esc(r.pickNote ?? "これにした")}</i>` : ""}${v[0] ? `<span class="mi">${esc(v[0])}</span>` : ""}${v[1] ? `<span class="pl">${esc(v[1])}</span>` : ""}${!v[0] && !v[1] ? "変えない" : ""}` : '<span class="un">考えていない</span>', on ? "is-pick" : v ? "" : "is-un"); }).join("")}</tr>`).join(""), "st cmp") + `<p class="lg"><span class="mi">なくなる負担</span><span class="pl">残る・移る負担</span></p>` + lacks(c.missing); },
  authority: c => table(["すること", "する人", "認める条件", "取り消す", "失敗を引き受ける"], rows(c.acts).map(a => `<tr><th>${esc(a.act)}${a.note ? `<small>${esc(a.note)}</small>` : ""}${a.final ? "<small>一部は消せない</small>" : ""}</th>${[["する人", a.run], ["認める条件", a.approve], ["取り消す", a.undo], ["失敗を引き受ける", a.fail]].map(([l, v]) => cell(l, val(v), v ? "" : "is-hole")).join("")}</tr>`).join(""), "st") + lacks(c.missing),
  experience: (c, ctx) => { const off = unlinked(ctx), stories = rows(c.stories);
    return `<div class="map">${Object.keys(STAGES).map(st => { const own = stories.filter(s => s.stage === st), why = c.stage_none_reasons?.[st]; return `<section ${at("stage", st)}><h4>${STAGE_SHORT[st]}</h4>${Object.keys(SLICE).map(sl => { const l = own.filter(s => s.slice === sl); return l.length ? `<div class="sl is-${sl}">${sl === "mvp" ? "" : `<p class="k">${SLICE[sl]}</p>`}${l.map(s => `<article class="${off.has(s.id) ? "is-off" : ""}" ${at("story", s.id)}>${off.has(s.id) ? "<i>流れなし</i>" : ""}<b>${esc(s.title)}</b><small>${esc(s.role)}</small>${off.has(s.id) && s.note ? `<p>${esc(s.note)}</p>` : ""}${s.reason ? `<p>${esc(s.reason)}</p>` : ""}${off.has(s.id) ? later(ctx, s.id) : ""}</article>`).join("")}</div>` : ""; }).join("")}${own.length ? "" : why ? `<p class="na">${esc(why)}</p>` : `<p class="is-hole">空欄</p>`}</section>`; }).join("")}</div>`; },
  objects: objectsView,
  ia: c => `<div class="ent"><p>${esc(c.entry)}</p><div>${rows(c.places).map(p => `<section class="${p.main ? "is-main" : ""}"><h4>${esc(p.name)}</h4><ul>${each(p.sub, x => `<li>${esc(x)}</li>`)}</ul></section>`).join("")}</div></div><h3>決めるときに、同時に見えるか</h3><div class="see">${rows(c.judgments).map(j => `<section><h4>${esc(j.name)}</h4><p>${each(j.seen, x => `<span class="on">${esc(x)}</span>`)}${each(j.away, x => `<span class="off">${esc(x)}</span>`)}</p></section>`).join("")}</div><p class="lg"><span class="on">見える</span><span class="off">別の画面へ移らないと見えない</span></p>${bullets("置き場所が決まっていない", c.missing, "is-lack")}`,
  flow: (c, ctx) => { const gaps = ctx.gaps("flow"), miss = gaps.filter(g => g.at.story || g.at.op), ref = c.reference_check ?? {};
    return `<div class="fl">${rows(c.flows).map(f => `<section ${at("flow", f.id)}><h4>${esc(f.title)}</h4><ol>${each(f.steps, s => `<li>${esc(s)}</li>`)}</ol>${f.branch ? `<p>${esc(f.branch)}</p>` : ""}</section>`).join("")}</div>
    <h3>うまくいかないとき 5種</h3><div class="ed">${Object.keys(EDGE_CASES).map(k => { const e = c.edge_cases?.[k], to = list(e?.handled_in).map(id => rows(c.flows).find(f => f.id === id)?.title ?? id); return `<div class="${to.length || e?.na_reason ? "" : "is-hole"}" ${at("edge", k)}><b>${EDGE_SHORT[k]}</b><span>${to.length ? esc(to.join("・")) : e?.na_reason ? esc(e.na_reason) : "空欄"}</span></div>`; }).join("")}</div>
    ${miss.length ? `<h3>流れに入っていない ${miss.length}件</h3><ul class="ms2">${miss.map(g => `<li ${at("miss", g.at.story ?? g.at.object + "." + g.at.op)}><b>${esc(g.at.label)}</b>${ctx.story(g.at.story)?.note ? `<small>${esc(ctx.story(g.at.story).note)}</small>` : ""}${g.at.story ? later(ctx, g.at.story) : ""}</li>`).join("")}</ul>` : ""}
    <p class="ref ${ref.source || ref.none_reason ? "" : "is-hole"}" ${at("part", "reference")}><b>実在のアプリと比べたか</b> ${ref.source ? esc(ref.source) : ref.none_reason ? "比べない。" + esc(ref.none_reason) : "まだ比べていない"}</p>`; },
  content: (c, ctx) => table(["種類", "見本", "実際", "画像つき"], rows(c.rows).map((r, i) => `<tr ${at("row", i)}><th>${esc(r.kind)}</th>${cell("見本", `${esc(r.shown ?? "")}件`)}${cell("実際", ctx.edit ? `<label class="num"><input type="number" min="0" step="1" data-real="${i}" value="${Number.isInteger(r.real) ? r.real : ""}" placeholder="記録なし" aria-label="${esc(r.kind)}の実際の件数">件</label>` : Number.isInteger(r.real) ? r.real + "件" : '<span class="hole">記録なし</span>', Number.isInteger(r.real) ? "" : "is-hole")}${cell("画像つき", r.with_media ? r.with_media + "件" : "文字だけ")}</tr>`).join(""), "st ct") + (ctx.edit ? '<div class="acts"><button class="pri" data-do="counts">件数を入れる</button></div>' : ""),
  gallery: (c, ctx) => { const fv = rows(c.fixed_values?.values), holes = new Set(ctx.gaps("objects").filter(g => g.at.attribute).map(g => `${g.at.object}.${g.at.attribute}`));
    return `<div class="gal">${rows(c.images).map(i => { const wide = ctx.wide(i.asset); return `<figure class="${wide ? "is-pc" : "is-sp"}"><div>${image(ctx, i.asset, i.caption)}</div><figcaption>${esc(i.caption)}</figcaption></figure>`; }).join("")}</div>${fv.length ? `<h3>画面に固定で書いた値 ${fv.length}件</h3><ul class="fv">${fv.map((v, i) => `<li ${at("fixed", i)}><b>${esc(v.value)}</b><span class="${holes.has(v.attribute) ? "hole" : ""}">${holes.has(v.attribute) ? "だれが決めるか、空欄" : v.fixed_reason ? esc(v.fixed_reason) : esc(String(v.attribute ?? "").replace(".", "の「")) + (v.attribute ? "」" : "")}</span></li>`).join("")}</ul>` : ""}`; },
  issues: (c, ctx) => { let n = 0; return `<div class="is">${rows(c.screens).map(s => { const pins = rows(s.pins).map(p => ({ ...p, n: ++n })), wide = ctx.wide(s.asset); return `<section class="${wide ? "is-pc" : "is-sp"}"><div class="shot">${image(ctx, s.asset, s.name)}${pins.map(p => `<span class="pin" style="left:${p.x * 100}%;top:${p.y * 100}%">${p.n}</span>`).join("")}</div><div><h4>${esc(s.name)}</h4><ol>${pins.map(p => `<li><span class="pin">${p.n}</span><div><small>${esc(p.kind)}でつまずく</small><b>${esc(p.text)}</b>${p.fixed ? `<small>${esc(p.fixed)}</small>` : ""}</div></li>`).join("")}</ol></div></section>`; }).join("")}</div>${bullets("まだ確かめていない", c.unchecked, "is-lack")}`; },
  tokens: c => `<div class="sw">${rows(c.colors).map(x => `<div><i style="background:${/^#[0-9a-f]{3,8}$/i.test(x.value) ? x.value : "#fff"}"></i><b>${esc(x.name)}</b><small>${esc(x.value)}</small></div>`).join("")}</div><div class="two"><div class="ty">${rows(c.type).map(t => `<p style="font-size:${Number(t.size) || 14}px;font-weight:${Number(t.weight) || 400}">${esc(t.name)}<small>${esc(t.size)}px</small></p>`).join("")}</div>${bullets("決まり", c.rules)}</div>${bullets("欠けていて、足した規則", c.missing, "is-lack")}`,
  markdown: c => markdown(c.text), json: c => jsonTree(c.data ?? c),
  decisions: (c, ctx) => { const word = { kept: "入れた", later: "あとで", dropped: "やめた" }, bad = new Set(ctx.gaps("decisions").map(g => g.at.decision).filter(Boolean));
    return table(["決めたこと・頼まれたこと", "扱い", "どこに入れたか・なぜか"], rows(c.ledger?.decisions).map(d => { const ask = bad.has(d.id) && d.status === "dropped"; return `<tr ${at("decision", d.id)}><th>${esc(d.text)}<small>${esc(d.source)}</small></th>${cell("扱い", word[d.status] ?? HOLE)}${cell("どこ・なぜ", `${esc(d.where ?? d.reason ?? "")}${ask ? `<span class="hole">やめてよいか、本人に確かめていない</span>${ctx.edit ? `<button class="ltr" data-do="approve" data-v="${esc(d.id)}">やめてよい</button>` : ""}` : bad.has(d.id) ? HOLE : ""}`, bad.has(d.id) ? "is-hole" : "")}</tr>`; }).join(""), "st lg-t"); },
  image: c => /^data:image\/(png|jpeg|webp|gif|svg\+xml)[;,]/.test(c.data ?? "") ? `<figure class="one"><img src="${esc(c.data)}" alt="${esc(c.name ?? "取り込んだ画像")}"></figure>` : '<p class="noimg">画像として読めません</p>',
  html: (c, ctx) => ctx.small ? '<p class="noimg">開くと、画面が動きます</p>' : `<iframe class="fr" sandbox="allow-scripts" srcdoc="${esc(c.html)}" title="取り込んだ画面"></iframe>${/<script/i.test(c.html ?? "") && !ctx.trusted(c.html) ? '<p class="na">取り込んだ画面のスクリプトは止めてあります。案件のフォルダに入れて組み立て直すと動きます。</p>' : ""}`,
  link: c => { const ok = /^https?:\/\//i.test(c.url ?? ""); return `<div class="lk"><b>${esc(c.title || "外部のページ")}</b><p>${esc(c.url)}</p>${ok ? `<a href="${esc(c.url)}" target="_blank" rel="noreferrer noopener">別のタブで開く</a>` : ""}<small>中身は、この案件に入っていない</small></div>`; }
};
/** 中身を1行で言う。要る情報の「いまの値」に使う。 */
export function digest(content, board = null, decided = null) {
  const c = content ?? {}, names = (v, f = "name") => { const l = rows(v).map(x => x[f]).filter(Boolean); return l.slice(0, 4).join("、") + (l.length > 4 ? ` ほか${l.length - 4}` : ""); };
  const say = {
    brief: () => c.quote, facts: () => { const g = rows(c.facts).filter(f => f.kind === "guess").length; return `事実${rows(c.facts).length - g}件${g ? `、推測${g}件` : ""}`; },
    roles: () => names(c.roles), states: () => names(c.nodes, "label"), rules: () => `${rows(c.rules).length}つの規則`, target: () => `${c.who ?? ""}が、${c.outcome ?? ""}`,
    compare: () => names(c.rows, "work"), authority: () => names(c.acts, "act"), experience: () => `${rows(c.stories).length}つの話`, objects: () => names(c.objects), ia: () => c.entry, flow: () => names(c.flows, "title"),
    content: () => rows(c.rows).map(r => `${r.kind} ${Number.isInteger(r.real) ? r.real + "件" : "件数なし"}`).join("、"), gallery: () => `画面${rows(c.images).length}枚`, issues: () => `つまずく所${rows(c.screens).reduce((a, s) => a + rows(s.pins).length, 0)}つ`,
    tokens: () => `色${rows(c.colors).length}、字${rows(c.type).length}、決まり${list(c.rules).length}`, live: () => "触れる画面", image: () => "画像", html: () => "HTML の画面", link: () => c.title || c.url,
    decisions: () => decided ? `${rows(board?.questions).filter(q => decided.pick[q.id]).length}つ決定` : `${rows(c.ledger?.decisions).length}件`,
    markdown: () => String(c.text ?? "").split("\n").find(l => l.trim() && !/^\s*(#|\||```)/.test(l))?.replace(/^\s*[-*]\s+/, "").replace(/\*\*/g, "")
  };
  try { return String(say[c.view]?.() ?? "中身がある"); } catch { return "中身がある"; }
}

export const hasView = name => name in VIEWS || name === "live";
export function drawContent(content, ctx) {
  const view = content?.view, known = VIEWS[view];
  try { return `<div class="art v-${esc(known ? view : "json")}">${known ? known(content, ctx) : jsonTree(Object.fromEntries(Object.entries(content ?? {}).filter(([k]) => k !== "view")))}</div>`; }
  catch (error) { console.error("成果物を描けません", error); return '<div class="art"><p class="noimg">この形では描けません。「中身を変える」から、もとのデータを見られます。</p></div>'; }
}

/* ───── 引いて見たときの小さな姿。抜けは枠だけ、ある物は塗り ─────
   枠（160 × 66）は決まっているので、見分けられる大きさで描ける数だけ描き、残りは必ず「ほか◯件」と言う。
   件数で割って縮めない。多いと負の大きさになり、黙って切ると全部に見える。 */
const MW = 160, MH = 66, GAP = 2.4, LEAST = 3, WIDE = 4;
/** 大きさ size の物を、枠の中に step おきに並べられる数。 */
const room = (space, size, step) => Math.max(1, Math.floor((space - size) / step + 1e-6) + 1);
const more = n => n > 0 ? `<small class="mi-more">ほか${n}件</small>` : "";
/** left は、描けなかった件数。 */
const svg = (body, left = 0) => `<svg class="mi-svg" viewBox="0 0 ${MW} ${MH}" preserveAspectRatio="xMinYMin" aria-hidden="true">${body}</svg>${more(left)}`;
const box = (x, y, w, h, v) => v === "hole" ? `<rect x="${x + .9}" y="${y + .9}" width="${w - 1.8}" height="${h - 1.8}" class="m-hole"/>` : v ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" class="${v === "soft" ? "m-soft" : "m-on"}"/>` : "";
/** 行の終わり。続きがあるときは、最後の1つを点にする。 */
const dots = (x, y, w, h) => [0, 1, 2].map(i => box(x + w * (.1 + i * .32), y + h / 2 - Math.min(h, w * .2) / 2, w * .16, Math.min(h, w * .2), "on")).join("");
/** 1行が1件の表。行も列も、見分けられる大きさを下回る前に止める。 */
const grid = cells => {
  const own = cells.slice(0, room(MH, LEAST, LEAST + GAP)), n = own.length, most = room(MW, WIDE, WIDE + GAP), m = Math.min(most, Math.max(1, ...own.map(r => r.length)));
  const cw = (MW - GAP * (m - 1)) / m, ch = Math.min(13, (MH - GAP * (n - 1)) / Math.max(1, n));
  return svg(own.map((r, i) => r.slice(0, m).map((v, j) => (r.length > m && j === m - 1 ? dots : box)(j * (cw + GAP), i * (ch + GAP), cw, ch, v)).join("")).join(""), cells.length - n);
};
const pictures = (left, own) => `<div class="mi-img">${own}</div>${more(left)}`;
const has = v => v ? "on" : "hole";
const MICRO = {
  facts: c => { const l = rows(c.facts), own = l.slice(0, 2 * room(MH, 5.6, 9.4)); return svg(own.map((f, i) => { const col = i % 2, y = Math.floor(i / 2) * 9.4; return box(col * 82, y, 40 + ((f.text.length * 7) % 38), 5.6, f.kind === "guess" ? "hole" : "on"); }).join(""), l.length - own.length); },
  brief: () => svg([140, 152, 96].map((w, i) => box(0, i * 14, w, 7, "on")).join("")), target: () => svg([152, 110].map((w, i) => box(0, i * 14, w, 7, "on")).join("") + [0, 1, 2].map(i => box(i * 40, 38, 34, 14, "hole")).join("")),
  roles: c => grid(rows(c.roles).map(r => [r.goal, r.fear, r.duty, r.power, r.veto].map(has))),
  rules: c => grid(rows(c.rules).map(r => ["on", "on", r.hit ? "on" : "hole"])), authority: c => grid(rows(c.acts).map(a => [a.run, a.approve, a.undo, a.fail].map(has))),
  compare: c => grid(rows(c.rows).map(r => ["keep", "drop", "auto", "hand"].map(k => r.pick === k ? "on" : r[k] ? "soft" : 0))),
  states: c => {
    // 少しはみ出す図は縮めて全部を描く。それでも入らない分は、件数で言う
    const all = rows(c.nodes).map(x => ({ ...x, x: (Number(x.col) || 0) * 42, y: (Number(x.row) || 0) * 25 })), k = Math.max(.6, Math.min(1, MW / Math.max(1, ...all.map(x => x.x + 32)), MH / Math.max(1, ...all.map(x => x.y + 14))));
    const own = all.filter(x => x.x >= 0 && x.y >= 0 && (x.x + 32) * k <= MW + .01 && (x.y + 14) * k <= MH + .01), p = Object.fromEntries(own.map(x => [x.id, x]));
    return svg(rows(c.edges).filter(e => p[e.from] && p[e.to]).map(e => `<path d="M${(p[e.from].x + 16) * k} ${(p[e.from].y + 7) * k}L${(p[e.to].x + 16) * k} ${(p[e.to].y + 7) * k}" class="m-line"/>`).join("") + own.map(x => box(x.x * k, x.y * k, 32 * k, 14 * k, x.kind === "risk" ? "hole" : "on")).join(""), all.length - own.length);
  },
  experience: (c, ctx) => {
    const off = unlinked(ctx), most = room(MH, 7.4, 9.6), stages = Object.keys(STAGES).map(st => rows(c.stories).filter(s => s.stage === st));
    return svg(stages.map((l, i) => l.length ? l.slice(0, most).map((s, j) => box(i * 33, j * 9.6, 28, 7.4, off.has(s.id) ? "hole" : s.slice === "mvp" ? "on" : "soft")).join("") : box(i * 33, 0, 28, 60, "hole")).join(""), stages.reduce((a, l) => a + Math.max(0, l.length - most), 0));
  },
  objects: (c, ctx) => { const off = unlinked(ctx); return grid(rows(c.objects).map(o => Object.keys(LIFECYCLE_OPS).map(k => { const x = o.operations?.[k]; return !x?.status || off.has(`${o.name}.${k}`) ? "hole" : x.status === "mvp" ? "on" : "soft"; }))); },
  ia: c => grid(rows(c.judgments).map(j => [...list(j.seen).map(() => "on"), ...list(j.away).map(() => "hole")])),
  flow: (c, ctx) => {
    // 右は、流れに入っていない物の枠。全部の数は、カードの下の「抜け」に出る。あるときは、手順をその手前で止める
    const all = rows(c.flows), f = all.slice(0, room(MH, 5.4, 8)), miss = ctx.gaps("flow").filter(g => g.at.story || g.at.op).length, holes = Math.min(miss, 3 * room(MH, 10, 13)), most = room(miss ? 100 : MW, 14, 17);
    return svg(f.map((x, i) => list(x.steps).slice(0, most).map((s, j) => (list(x.steps).length > most && j === most - 1 ? dots : box)(j * 17, i * 8, 14, 5.4, "on")).join("")).join("") + Array.from({ length: holes }, (_, i) => box(104 + (i % 3) * 19, Math.floor(i / 3) * 13, 16, 10, "hole")).join(""), all.length - f.length);
  },
  content: c => grid(rows(c.rows).map(r => ["on", Number.isInteger(r.real) ? "on" : "hole"])),
  tokens: c => { const l = rows(c.colors), own = l.slice(0, 5 * room(MH, 25, 30)); return svg(own.map((x, i) => `<rect x="${(i % 5) * 33}" y="${Math.floor(i / 5) * 30}" width="28" height="25" rx="3" fill="${/^#[0-9a-f]{3,8}$/i.test(x.value) ? x.value : "#fff"}" stroke="#b9bec4" stroke-width=".8"/>`).join(""), l.length - own.length); },
  gallery: (c, ctx) => { const l = rows(c.images), own = l.filter((x, i, a) => i < 4 && (ctx.wide(a[0].asset) ? i < 1 || !ctx.wide(x.asset) : true)).slice(0, 3); return pictures(l.length - own.length, own.map(i => image(ctx, i.asset, "")).join("")); },
  issues: (c, ctx) => { const l = rows(c.screens), own = l.slice(0, 3); return pictures(l.length - own.length, own.map(i => image(ctx, i.asset, "")).join("")); },
  decisions: (c, ctx) => {
    const q = ctx.questions(c); if (!q) return grid(rows(c.ledger?.decisions).map(d => ["on", d.status === "kept" ? "on" : "soft"]));
    const own = q.slice(0, 5 * room(MH, 25, 28)), x = i => 14 + (i % 5) * 33, y = i => 14 + Math.floor(i / 5) * 28;
    return svg(own.map((done, i) => `<circle cx="${x(i)}" cy="${y(i)}" r="11" class="${done ? "m-go" : "m-hole"}"/>${done ? `<path d="M${x(i) - 5.5} ${y(i)}l4 4.4 7-8" class="m-tick"/>` : ""}`).join(""), q.length - own.length);
  },
  live: () => svg(box(0, 0, 38, 64, "soft") + box(5, 8, 28, 6, "on") + box(5, 20, 28, 6, "on") + box(5, 50, 28, 8, "on"))
};
export function drawMicro(content, ctx) { try { return MICRO[content?.view]?.(content, ctx) ?? MICRO.brief(content, ctx); } catch { return ""; } }
