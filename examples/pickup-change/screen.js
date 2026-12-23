// 「まず1周」の案の画面。道具が作った物で、案の中身は OPTIONS にある。
// data-go 押すと移る / data-set 選ぶ・書く / data-need 選ぶまで押せない / data-show 選んだときだけ出す / {{名前}} 選んだ物を出す
(() => {
"use strict";
const OPTIONS = {
 "send": [
  {
   "id": "pick",
   "html": "<header class=\"top\">お迎えの変更</header><main class=\"body\"><div class=\"note\"><b>みなと はるさん</b><p class=\"sub\">きょうの予定 17:30</p></div><h2>何時に変えますか</h2><div class=\"chips\"><button class=\"chip\" data-set=\"time\" data-value=\"16:30\">16:30</button><button class=\"chip\" data-set=\"time\" data-value=\"17:00\">17:00</button><button class=\"chip\" data-set=\"time\" data-value=\"18:00\">18:00</button></div><label class=\"field\">ひとこと（任意）<input data-set=\"word\" placeholder=\"例: 祖母が行きます\"></label></main><footer class=\"foot\"><button class=\"btn\" data-go=\"sent\" data-need=\"time\">送る</button></footer>"
  },
  {
   "id": "sent",
   "html": "<header class=\"top\">お迎えの変更</header><main class=\"body\"><p class=\"sub\">送りました</p><p class=\"big\">{{time}} に変更</p><div class=\"card\" data-show=\"word\"><b>ひとこと</b><p>{{word}}</p></div><p class=\"note\">先生が見たかどうかは、分かりません</p></main><footer class=\"foot\"><button class=\"btn2\" data-go=\"list\">先生の画面を見る</button></footer>"
  },
  {
   "id": "list",
   "html": "<header class=\"top\">きょうの変更（先生）</header><main class=\"body\"><div class=\"list\"><div class=\"row\"><span><b>みなと はる</b><br><span class=\"sub\">17:30 から</span></span><b>{{time}}</b></div><div class=\"row\"><span><b>やまの そら</b><br><span class=\"sub\">18:00 から</span></span><b>17:00</b></div></div></main><footer class=\"foot\"><button class=\"btn2\" data-go=\"pick\">はじめに戻る</button></footer>"
  }
 ],
 "agree": [
  {
   "id": "ask",
   "html": "<header class=\"top\">お迎えの変更</header><main class=\"body\"><div class=\"note\"><b>みなと はるさん</b><p class=\"sub\">きょうの予定 17:30</p></div><h2>何時に変えたいですか</h2><div class=\"chips\"><button class=\"chip\" data-set=\"time\" data-value=\"16:30\">16:30</button><button class=\"chip\" data-set=\"time\" data-value=\"17:00\">17:00</button><button class=\"chip\" data-set=\"time\" data-value=\"18:00\">18:00</button></div></main><footer class=\"foot\"><button class=\"btn\" data-go=\"wait\" data-need=\"time\">先生にお願いする</button></footer>"
  },
  {
   "id": "wait",
   "html": "<header class=\"top\">お迎えの変更</header><main class=\"body\"><span class=\"tag\">返事を待っています</span><p class=\"big\">{{time}} にしたい</p><p>返事が来るまでは、17:30 のままです。</p></main><footer class=\"foot\"><button class=\"btn2\" data-go=\"teacher\">先生の画面へ進む</button></footer>"
  },
  {
   "id": "teacher",
   "html": "<header class=\"top\">お願いが届いています（先生）</header><main class=\"body\"><div class=\"card\"><h2>みなと はる</h2><p>17:30 から {{time}} へ</p></div><p class=\"sub\">了解すると、保護者に知らせます</p></main><footer class=\"foot\"><button class=\"btn2\" data-set=\"answer\" data-value=\"電話します\" data-go=\"done\">電話する</button><button class=\"btn\" data-set=\"answer\" data-value=\"了解しました\" data-go=\"done\">了解</button></footer>"
  },
  {
   "id": "done",
   "html": "<header class=\"top\">お迎えの変更</header><main class=\"body\"><span class=\"tag\">先生から</span><p class=\"big\">{{answer}}</p><div class=\"card\" data-show=\"answer=了解しました\"><b>{{time}} に決まりました</b></div><div class=\"card\" data-show=\"answer=電話します\"><b>まだ 17:30 のままです</b><p class=\"sub\">先生からの電話を待ってください</p></div></main><footer class=\"foot\"><button class=\"btn2\" data-go=\"ask\">はじめに戻る</button></footer>"
  }
 ],
 "soon": [
  {
   "id": "go",
   "html": "<header class=\"top\">お迎え</header><main class=\"body\"><div class=\"note\"><b>みなと はるさん</b><p class=\"sub\">いまは、クラブで遊んでいます</p></div><h2>あとどれくらいで着きますか</h2><button class=\"card\" data-set=\"eta\" data-value=\"すぐ着きます\" data-go=\"told\"><b>すぐ着く</b><p class=\"sub\">もう近くにいる</p></button><button class=\"card\" data-set=\"eta\" data-value=\"いま出ました\" data-go=\"told\"><b>いま出た</b><p class=\"sub\">いつもの道で向かう</p></button><button class=\"card\" data-set=\"eta\" data-value=\"遅くなります\" data-go=\"told\"><b>遅くなる</b><p class=\"sub\">閉まる時刻の近くになる</p></button></main>"
  },
  {
   "id": "told",
   "html": "<header class=\"top\">帰り支度（先生）</header><main class=\"body\"><p class=\"sub\">いま支度を始める子</p><div class=\"card\"><h2>みなと はる</h2><p>{{eta}}</p></div><label class=\"row card\"><span>支度ができた</span><input type=\"checkbox\" data-set=\"ready\"></label><p class=\"note\" data-show=\"ready\">入口で待っていると、保護者に知らせました</p></main><footer class=\"foot\"><button class=\"btn2\" data-go=\"go\">はじめに戻る</button></footer>"
  }
 ]
};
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
