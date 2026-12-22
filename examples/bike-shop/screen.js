// みなと輪店の予約アプリ。店も数字も架空です。
// 3つの下流の問い（選び方・伝え方・戻し方）の部品を差し替えて、1つの画面を組み立てる。
(() => {
"use strict";
const DAYS = [{ d: 24, w: "木", t: [16] }, { d: 25, w: "金", t: [10, 13, 15, 17] }, { d: 26, w: "土", t: [11, 13] }, { d: 27, w: "日", t: [10, 15, 16] }, { d: 29, w: "火", t: [10, 11, 16] }];
const SLOTS = DAYS.flatMap(x => x.t.map(h => ({ d: x.d, w: x.w, h })));
const OLD = { d: 24, w: "木", h: 11 }, GOAL = SLOTS[3];   // 比べるときの目標は金曜15時

const day = s => `12月${s.d}日(${s.w})`, hr = s => s.h + ":00";
const same = (a, b) => !!a && !!b && a.d === b.d && a.h === b.h;

// 選べる枠の決め方（上流の問い src）
const AVAIL = {
  open: () => true,
  staff: s => !(s.d === 24 && s.h >= 13) && s.d !== 26,
  time: s => AVAIL.staff(s) && s.h + 2 <= 18
};

/** いま効いている決定。まだ決めていない問いは、いまの画面と同じ作りにする。 */
const config = v => ({
  who: v.pick("who") ?? "auto",
  src: v.pick("src") ?? "open",
  pick: v.pick("pick") ?? "none",
  diff: v.pick("diff") ?? "none",
  undo: v.kind === "option" && v.question === "undo" ? v.option : v.kind !== "base" && v.inScope("undo") && v.pick("undo") || "none"
});
const avail = v => SLOTS.filter(AVAIL[config(v).src]);
const left = (v, d) => avail(v).filter(s => s.d === d);
const dialSlot = v => avail(v).find(s => same(s, v.state.slot)) ?? avail(v)[0];

const PICK = {
  none(v) {
    const { day: d, slot } = v.state;
    return `<div class="lab">新しい日時</div><select data-act="date" data-key="date" aria-label="日付"><option value="">日付を選択</option>${DAYS.filter(x => left(v, x.d).length).map(x => `<option value="${x.d}" ${d === x.d ? "selected" : ""}>12月${x.d}日(${x.w})</option>`).join("")}</select><select data-act="time" data-key="time" aria-label="時刻" ${d ? "" : "disabled"}><option value="">時刻を選択</option>${left(v, d).map(s => `<option ${slot && slot.h === s.h ? "selected" : ""} value="${s.h}">${hr(s)}</option>`).join("")}</select>`;
  },
  near(v) {
    const from = v.state.page, all = avail(v);
    return `<div class="lab">近い空き</div>${all.slice(from, from + 3).map(s => `<button class="slot ${same(s, v.state.slot) ? "on" : ""}" data-act="slot" data-key="s${SLOTS.indexOf(s)}" data-value="${SLOTS.indexOf(s)}"><span>${day(s)}</span><b>${hr(s)}</b></button>`).join("")}<button class="more" data-act="page" data-key="page">${from + 3 < all.length ? "次の3つを見る" : "最初の3つに戻る"}</button>`;
  },
  week(v) {
    const cell = (x, h) => {
      const i = SLOTS.indexOf(left(v, x.d).find(s => s.h === h));
      return i < 0 ? '<span class="c">–</span>' : `<button class="c ${same(SLOTS[i], v.state.slot) ? "on" : ""}" data-act="slot" data-key="s${i}" data-value="${i}" aria-label="${day(SLOTS[i])} ${h}時"><span>${h}:00</span></button>`;
    };
    return `<div class="grid"><span></span>${DAYS.map(x => `<div class="h">${x.w}<b>${x.d}</b></div>`).join("")}${[10, 11, 13, 15, 16, 17].map(h => `<span class="tm">${h}時</span>` + DAYS.map(x => cell(x, h)).join("")).join("")}</div>`;
  },
  day(v) {
    const d = v.state.day || avail(v)[0].d;
    return `<div class="days">${DAYS.map(x => { const n = left(v, x.d).length; return `<button class="${x.d === d ? "on" : ""}" ${n ? "" : "disabled"} data-act="day" data-key="d${x.d}" data-value="${x.d}">${x.w}<b>${x.d}</b>${n ? "空き" + n : "なし"}</button>`; }).join("")}</div><div class="times">${left(v, d).map(s => `<button class="${same(s, v.state.slot) ? "on" : ""}" data-act="slot" data-key="s${SLOTS.indexOf(s)}" data-value="${SLOTS.indexOf(s)}">${hr(s)}</button>`).join("")}</div>`;
  },
  dial(v) {
    const s = dialSlot(v), all = avail(v);
    return `<div class="dial"><div class="d">${day(s)}</div><div class="h">${hr(s)}</div><input type="range" min="0" max="${all.length - 1}" value="${all.indexOf(s)}" data-act="dial" data-key="dial" aria-label="空いている日時" aria-valuetext="${day(s)} ${hr(s)}"><div class="ends"><span>早い</span><span>空いている時刻だけに止まります</span><span>遅い</span></div></div>`;
  }
};

function gap(s) {
  const m = (s.d - OLD.d) * 24 + s.h - OLD.h, d = Math.trunc(m / 24), h = m - d * 24;
  return [d ? d + "日" : "", h ? Math.abs(h) + "時間" : ""].filter(Boolean).join("と") + "あと";
}
const DIFF = {
  none: () => "",
  btn: () => "",
  pair: s => `<div class="ba"><div class="old"><small>${day(OLD)}</small><b>${hr(OLD)}</b></div><span>→</span><div><small>${day(s)}</small><b>${hr(s)}</b></div></div>`,
  say: s => `<p class="say">${OLD.w}曜${hr(OLD)}から<em>${s.w}曜${hr(s)}</em>へ。<small>いまの予約より${gap(s)}になります。</small></p>`,
  strip: s => `<div class="strip">${[24, 25, 26, 27, 28, 29].map((d, i) => `<div>${"木金土日月火"[i]} ${d}${d === OLD.d ? `<span class="o">${hr(OLD)}</span>` : ""}${d === s.d ? `<span class="n">${hr(s)}</span>` : ""}${d === 28 ? "<span>定休</span>" : ""}</div>`).join("")}</div>`
};
const cta = (c, s) => {
  const w = c.who === "ok" ? ["で申し込む", "変更を申し込む"] : ["に変更する", "変更する"];
  return c.diff === "btn" && s ? `${s.d}日(${s.w}) ${hr(s)}${w[0]}` : w[1];
};

function doneScreen(v, c) {
  const s = v.state.slot ?? GOAL, ask = c.who === "ok";
  const after = ask ? "<p>お店が確かめて返事をします。それまでは元の予約のままです。</p>" : c.undo === "none" ? "<p>間違えた場合は、お店へお電話ください。</p>" : "";
  const back = c.undo === "after" ? `<div class="undo"><span>${ask ? "返事の前なら取り消せます" : "あと10分は戻せます"}</span><button data-act="reset" data-key="undo">${ask ? "取り消す" : "元に戻す"}</button></div>`
    : c.undo === "again" ? '<button class="second" data-act="reset" data-key="again">別の日時を選び直す</button>' : "";
  return `<div class="top">みなと輪店</div><div class="fin"><h4>${ask ? "変更を申し込みました" : "予約を変更しました"}</h4><div class="tk">${day(s)}<b>${hr(s)}</b><small>前後ブレーキの調整</small></div>${after}</div><div class="foot">${back}</div>`;
}
function overlay(v, c, s) {
  const ask = c.who === "ok";
  if (v.state.step === "ask") return `<div class="veil"><div class="sheet"><h4>この日時に変更しますか</h4><p>${day(s)} ${hr(s)}<br>${ask ? "お店が認めると、予約が変わります。" : "元の枠は、ほかの方が予約できるようになります。"}</p><button class="cta" data-act="yes" data-key="yes">${ask ? "申し込む" : "変更する"}</button><button class="second" data-act="close" data-key="close">選び直す</button></div></div>`;
  if (v.state.step === "talk") return '<div class="veil"><div class="sheet"><h4>合う日時がないとき</h4><p>お店に相談できます。返事があるまで、いまの予約はそのままです。</p><button class="cta" data-act="close" data-key="close">閉じる</button></div></div>';
  return "";
}
function render(v) {
  const c = config(v), s = c.pick === "dial" ? dialSlot(v) : v.state.slot;
  if (v.state.step === "done") return doneScreen(v, c);
  return `<div class="top"><button class="back" data-act="reset" data-key="back" aria-label="最初に戻る"><svg width="11" height="19" viewBox="0 0 11 19" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 1.5l-8 8 8 8"/></svg></button>予約の変更${c.who === "mix" ? '<button class="ask" data-act="talk" data-key="talk">店に相談</button>' : ""}</div><div class="now"><strong>前後ブレーキの調整</strong><span>いまの予約　${day(OLD)} ${hr(OLD)}</span>${c.src === "open" ? "" : '<span class="only">整備できる人がいる枠だけを出しています</span>'}</div><div class="body">${PICK[c.pick](v)}<div class="diff">${s ? DIFF[c.diff](s) : ""}</div></div><div class="foot"><button class="cta" data-act="go" data-key="go" ${s ? "" : "disabled"}>${cta(c, s)}</button></div>${overlay(v, c, s)}`;
}

const blank = () => ({ slot: null, day: 0, page: 0, step: "pick" });
function state(v) {
  const chosen = { slot: GOAL, day: GOAL.d, page: 3, step: "pick" };
  if (v.kind === "base" || v.question === "pick") return blank();
  if (v.question === "diff" || v.screen === "choose") return chosen;
  return { ...chosen, step: v.option === "ask" ? "ask" : "done" };
}

function act(v, { act, value, el }) {
  const s = v.state;
  if (act === "slot") { s.slot = SLOTS[value]; s.day = s.slot.d; }
  if (act === "day" || act === "date") { s.day = +value; s.slot = null; }
  if (act === "time") s.slot = SLOTS.find(x => x.d === s.day && x.h === +value) ?? null;
  if (act === "page") s.page = s.page + 3 >= avail(v).length ? 0 : s.page + 3;
  if (act === "go") { if (config(v).pick === "dial") s.slot = dialSlot(v); s.step = config(v).undo === "ask" ? "ask" : "done"; }
  if (act === "talk") s.step = "talk";
  if (act === "yes") s.step = "done";
  if (act === "close") s.step = "pick";
  if (act === "reset") v.state = blank();
  if (act === "dial") {
    // つまみを描き直すと指から離れるので、文字だけを書き換える
    const slot = avail(v)[+value], c = config(v), find = q => v.el.querySelector(q);
    s.slot = slot; s.day = slot.d;
    find(".dial .d").textContent = day(slot); find(".dial .h").textContent = hr(slot);
    el.setAttribute("aria-valuetext", day(slot) + " " + hr(slot));
    find(".diff").innerHTML = DIFF[c.diff](slot); find(".cta").textContent = cta(c, slot);
    return false;
  }
}
/** 枠の決め方が変わって、選んでいた枠がなくなったら最初に戻す。 */
function update(v) { if (v.state.slot && !avail(v).includes(v.state.slot)) v.state = state(v); }

/** 操作の回数は、いま選べる枠から数える。部品の大きさは、描いた画面から測る。 */
function note(v) {
  if (v.kind === "result") return "";
  const all = avail(v), presses = {
    near: () => Math.floor(all.indexOf(GOAL) / 3) + 2,
    week: () => 2,
    day: () => all[0].d === GOAL.d ? 2 : 3,
    dial: () => 2
  };
  const count = v.kind === "base" ? 5 : v.question === "pick" ? presses[v.option]() : 0;
  const small = Math.min(...[...v.el.querySelectorAll("button,select,input")].map(b => Math.min(b.offsetWidth, b.offsetHeight)));
  return [
    count ? `金曜15時へ変えるまで${count}回` : v.option === "ask" ? "操作が1回増える" : "操作は増えない",
    Number.isFinite(small) && small < 44 ? `押しにくい部品あり（${small}px）` : ""
  ].filter(Boolean).join("　");
}

/** 上流のカード：その決め方で、何枠から選べるか。 */
function card({ option }) {
  const rows = [
    ["台帳の空き", true, DAYS.map(x => x.t.length)],
    ["整備士の勤務", option !== "open", ["午前", "○", "休み", "○", "○"]],
    ["作業は2時間", option === "time", ["○", "17時×", "○", "○", "○"]]
  ];
  const counts = DAYS.map(x => SLOTS.filter(s => s.d === x.d && AVAIL[option](s)).length);
  return `<div class="srcg"><span></span>${DAYS.map(x => `<span>${x.d}${x.w}</span>`).join("")}${rows.map(([label, on, cells]) => `<span class="l ${on ? "" : "off"}">${label}</span>` + cells.map(c => on ? `<span class="${/午前|休|×/.test(c) ? "cut" : ""}">${c}</span>` : '<span class="off">–</span>').join("")).join("")}<span class="l sum">出す枠</span>${counts.map(c => `<span class="sum">${c}</span>`).join("")}</div><p class="tot"><b>${counts.reduce((a, b) => a + b)}</b>枠から選べる</p>`;
}

UXWorkbench.defineScreen({ state, render, act, update, note, card });
})();
