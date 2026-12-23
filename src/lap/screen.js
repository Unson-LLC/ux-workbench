// 「まず1周」の案の画面。道具が作った物で、案の中身は OPTIONS にある。
// data-go 押すと移る / data-set 選ぶ・書く / data-need 選ぶまで押せない / data-show 選んだときだけ出す / {{名前}} 選んだ物を出す
(() => {
"use strict";
const OPTIONS = "{{options}}";
const QUESTION = "way", FIELD = "input,select,textarea";
const filled = v => v !== undefined && v !== "" && v !== false;

UXWorkbench.defineScreen({
  state: () => ({ at: 0, put: {} }),
  render(view) {
    const screens = OPTIONS[view.pick(QUESTION)];
    if (!screens) return `<main class="body"><p class="sub">${view.kind === "base" ? "いまの画面は、項目「いまの画面」にある" : "案を選ぶと、ここに出る"}</p></main>`;
    const { put, at } = view.state, box = document.createElement("template");
    box.innerHTML = screens[at].html;
    const all = [...box.content.querySelectorAll("*")], has = name => name.includes("=") ? String(put[name.slice(0, name.indexOf("="))]) === name.slice(name.indexOf("=") + 1) : name.split(/[\s,]+/).filter(Boolean).every(k => filled(put[k]));
    all.forEach((el, i) => {
      const { set, go, need, show, value } = el.dataset;
      if (show !== undefined && !has(show)) return el.remove();
      if (el.matches(".body")) el.dataset.scroll = "";
      if (set === undefined && go === undefined) return;
      el.dataset.act = "do"; el.dataset.key = `${at}-${i}`;
      if (need !== undefined) el.disabled = !has(need);
      if (set === undefined) return;
      if (!el.matches(FIELD)) el.setAttribute("aria-pressed", String(put[set] === value));
      else if (el.matches("[type=checkbox]")) el.toggleAttribute("checked", put[set] === true);
      else if (el.matches("[type=radio]")) el.toggleAttribute("checked", put[set] === el.value);
      else if (el.matches("select")) [...el.options].forEach(o => o.toggleAttribute("selected", o.value === put[set]));
      else if (el.matches("textarea")) el.textContent = put[set] ?? el.textContent; else el.setAttribute("value", put[set] ?? el.getAttribute("value") ?? "");
    });
    const words = document.createTreeWalker(box.content, NodeFilter.SHOW_TEXT);
    while (words.nextNode()) words.currentNode.data = words.currentNode.data.replace(/\{\{([\w-]+)\}\}/g, (_, k) => filled(put[k]) ? put[k] : "—");
    return box.innerHTML;
  },
  act(view, { value, el }) {
    const { set, go } = el.dataset, s = view.state;
    if (set !== undefined) s.put[set] = value;
    if (go !== undefined) { s.at = OPTIONS[view.pick(QUESTION)].findIndex(x => x.id === go); if (s.at === 0) s.put = {}; }
  }
});
})();
