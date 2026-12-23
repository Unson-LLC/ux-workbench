// 「まず1周」の、短い下書き。試験で使う。
export const trouble = "お迎え時間の変更が電話で来て、手が止まる";
const page = (body, go, text) => `<header class="top">お迎え</header><main class="body">${body}</main><footer class="foot"><button class="btn" data-go="${go}">${text}</button></footer>`;
export const draft = (more = {}) => structuredClone({
  base_version: 0, wants: ["手を止めない"], keeps: ["電話も受ける"],
  facts: [{ id: "E1", text: "変更は電話だけで受けている", kind: "said", source: "メモ 1行目" }, { id: "E2", text: "保護者は自分の電話で画面を開ける", kind: "guess", source: "見立て" }],
  unseen: ["電話の記録"], now: [{ caption: "電話を受けて、板に書く" }], target: { who: "夕方の先生", outcome: "手を止めずに変更を受け取れる", measures: ["止まった回数"] },
  missed: [{ text: "迎えに来る人が変わる日がある", why: "引き渡してよいか、先生が迷う", source: "材料には無い。一般に起きること" }],
  questions: [
    { text: "変更は、いつ分かりますか", why: "直前なら合わない案がある", about: [], choices: [{ text: "前の日まで" }, { text: "迎えの直前", breaks: [{ id: "send", why: "先生が見る前に着く" }] }] },
    { text: "先生は画面を見られますか", about: [], choices: [{ text: "見られる" }, { text: "見られない", breaks: [{ id: "soon", why: "知らせに気づかない" }] }] }],
  title: "変更をどう伝えてもらうか", frame: "phone",
  options: [
    { id: "send", name: "時刻を送る", idea: "保護者が新しい時刻を選んで送り、先生は後で一覧を見る", gain: "電話が鳴らない", lose: "先生が見る前に着くと、保護者を待たせる", needs: ["E2"], screens: [
      { id: "pick", html: `<main class="body"><h2>何時にしますか</h2><div class="chips"><button class="chip" data-set="time" data-value="17:00">17:00</button><button class="chip" data-set="time" data-value="18:00">18:00</button></div><label class="field">ひとこと<input data-set="word"></label></main><footer class="foot"><button class="btn" data-go="sent" data-need="time">送る</button></footer>` },
      { id: "sent", html: page('<p class="big">{{time}} に変更</p><p data-show="word">{{word}}</p>', "pick", "はじめに戻る") }] },
    { id: "soon", name: "着く前に知らせる", idea: "時刻の約束をやめ、向かうときにだけ知らせる", gain: "変更という仕事が無くなる", lose: "先生は、帰り支度の段取りを前もって組めない", screens: [
      { id: "go", html: page('<div class="card"><h2>いま向かいますか</h2><p>クラブに知らせます</p></div>', "told", "いま出る") }, { id: "told", html: page('<ul class="list"><li class="row"><span>支度を始めました</span><span class="tag">先生</span></li></ul>', "go", "戻る") }] }],
  recommended: "send", checks: [{ text: "変更の来る時刻", how: "1週間、電話のたびに印を付けてもらう" }], ...more });
