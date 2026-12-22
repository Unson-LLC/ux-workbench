// 案の画面。case.json の下流の問いと案に合わせて描き分ける。
// 書き方は docs/case-format.md の「3. screen.js」。
(() => {
"use strict";
const { esc } = UXWorkbench;
const KINDS = ["傘", "かばん", "鍵", "財布"], COLORS = ["黒", "青", "赤", "白"];

const chips = (act, list, now) => `<div class="chips">${list.map(x => `<button class="${x === now ? "on" : ""}" data-act="${act}" data-key="${act}${x}" data-value="${x}" aria-pressed="${x === now}">${x}</button>`).join("")}</div>`;

const INPUT = {
  words: s => `<label>落とした物<textarea data-act="words" data-key="words" placeholder="色、形、中身など">${esc(s.words)}</textarea></label>`,
  choose: s => `<h4>種類</h4>${chips("kind", KINDS, s.kind)}<h4>色</h4>${chips("color", COLORS, s.color)}`
};
const filled = (way, s) => way === "words" ? s.words.trim() !== "" : !!(s.kind && s.color);

UXWorkbench.defineScreen({
  state: () => ({ words: "", kind: "", color: "", done: false }),
  render(view) {
    const s = view.state, way = view.pick("input");
    if (!way) return '<header>忘れ物</header><main><p>受付へお電話ください。</p></main>';
    if (s.done) return '<header>忘れ物</header><main><h3>届け出を受け付けました</h3></main><footer><button class="second" data-act="reset" data-key="reset">書き直す</button></footer>';
    return `<header>忘れ物</header><main>${INPUT[way](s)}</main><footer><button class="go" data-act="send" data-key="send" ${filled(way, s) ? "" : "disabled"}>届け出る</button></footer>`;
  },
  act(view, { act, value }) {
    const s = view.state;
    if (act === "words" || act === "kind" || act === "color") s[act] = value;
    if (act === "send") s.done = true;
    if (act === "reset") Object.assign(s, { words: "", kind: "", color: "", done: false });
  }
});
})();
