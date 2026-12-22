// 町の図書館の窓口。館も本も利用者も架空です。
(() => {
"use strict";
const { esc } = UXWorkbench;
const ITEMS = [
  { id: "1", card: "1042", book: "川べりの植物図鑑", mail: true, limit: "12/27" },
  { id: "2", card: "2210", book: "はじめての製本", mail: false, limit: "12/27" },
  { id: "3", card: "0387", book: "星を数える夜", mail: true, limit: "12/28" },
  { id: "4", card: "1975", book: "町の橋の歴史", mail: true, limit: "12/28" },
  { id: "5", card: "3106", book: "豆の料理帖", mail: false, limit: "12/28" }
];
const DAYS = [["木", 24, true], ["金", 25, true], ["土", 26, true], ["日", 27, true], ["月", 28, false]];

const auto = v => v.pick("sender") === "auto";
const canCall = v => v.inScope("call");

function row(v, item) {
  const sent = v.state.sent[item.id], on = !v.state.off[item.id];
  const status = sent ? `<span class="ok">${sent}</span>`
    : item.mail ? auto(v) ? '<span class="ok">自動で送信済み</span>' : `<label><input type="checkbox" data-act="toggle" data-key="t${item.id}" data-item="${item.id}" ${on ? "checked" : ""}>送る</label>`
    : canCall(v) ? `<button class="line" data-act="called" data-key="c${item.id}" data-value="${item.id}">電話した</button>` : '<span class="sub">メールなし</span>';
  return `<tr><td>${esc(item.book)}</td><td>利用者 ${esc(item.card)}</td><td>${item.mail ? "メール" : "<b>電話</b>"}</td><td>${esc(item.limit)}</td><td>${status}</td></tr>`;
}
const table = (v, items) => items.length
  ? `<table><thead><tr><th>本</th><th>予約した人</th><th>連絡</th><th>期限</th><th></th></tr></thead><tbody>${items.map(i => row(v, i)).join("")}</tbody></table>`
  : '<p class="sub">当てはまる人はいません</p>';

function desk(v) {
  const word = v.state.word.trim(), list = v.pick("list");
  const items = ITEMS.filter(i => !word || i.book.includes(word) || i.card.includes(word));
  if (!list) {
    return `<header><strong>戻った本</strong><span class="sub">12月24日</span></header><div class="main" data-scroll><table><thead><tr><th>本</th><th>予約の札</th></tr></thead><tbody>${ITEMS.map(i => `<tr><td>${esc(i.book)}</td><td>あり</td></tr>`).join("")}</tbody></table></div>`;
  }
  const waiting = ITEMS.filter(i => i.mail && !v.state.sent[i.id] && !v.state.off[i.id]).length;
  const body = list === "split"
    ? `<h4>メールで知らせる人</h4>${table(v, items.filter(i => i.mail))}<h4>電話が要る人</h4>${table(v, items.filter(i => !i.mail))}`
    : table(v, items);
  return `<header><strong>今日連絡する人</strong><input type="search" data-act="word" data-key="word" value="${esc(v.state.word)}" placeholder="本か利用者の番号で探す" aria-label="本か利用者の番号で探す"></header><div class="main" data-scroll>${body}</div>${auto(v) ? "" : `<footer><button class="go" data-act="send" data-key="send" ${waiting ? "" : "disabled"}>${waiting ? `${waiting}人にメールを送る` : "送る人はいません"}</button></footer>`}`;
}

function letter(v) {
  const limit = v.pick("limit");
  const how = {
    date: '<p class="big">12月27日(日)まで</p>',
    days: '<p class="big">あと4日</p>',
    open: `<ul class="days">${DAYS.map(([w, d, open]) => `<li class="${open ? "" : "shut"}">${w}<b>${d}</b>${open ? "開館" : "休館"}</li>`).join("")}</ul><p>27日の閉館までにお越しください。</p>`
  }[limit] ?? "<p>期限内にお越しください。</p>";
  return `<header><strong>町の図書館</strong></header><div class="main"><p class="hello">予約の本が届きました</p><div class="book">川べりの植物図鑑</div><h4>取り置きの期限</h4>${how}</div>${v.inScope("extend") ? `<footer><button class="go" data-act="extend" data-key="extend" ${v.state.extended ? "disabled" : ""}>${v.state.extended ? "3日延ばしました" : "期限を3日延ばす"}</button></footer>` : ""}`;
}

UXWorkbench.defineScreen({
  state: () => ({ word: "", off: {}, sent: {}, extended: false }),
  render: v => v.frame === "desk" ? desk(v) : letter(v),
  act(v, { act, value, el }) {
    const s = v.state;
    if (act === "word") s.word = value;
    if (act === "toggle") { if (value) delete s.off[el.dataset.item]; else s.off[el.dataset.item] = true; }
    if (act === "called") s.sent[value] = "電話した";
    if (act === "send") ITEMS.forEach(i => { if (i.mail && !s.off[i.id]) s.sent[i.id] ??= "送った"; });
    if (act === "extend") s.extended = true;
  },
  note(v) {
    if (v.frame !== "desk" || v.kind === "result") return "";
    // 最初から見えている人数を、描いた画面から数える
    const box = v.el.querySelector(".main"), rows = [...box.querySelectorAll("tbody tr")];
    const bottom = box.getBoundingClientRect().bottom;
    return `スクロールせずに見えるのは${rows.filter(r => r.getBoundingClientRect().bottom <= bottom + 1).length}人`;
  }
});
})();
