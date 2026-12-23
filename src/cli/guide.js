// AIとの会話に出す、道のりの案内。段階の名前、順番、いまの場所は、画面と同じ元（roadmap.ja.json と roadOf）から出す。
// AIは、返ってきた短い文をそのまま伝えればよい。仮説と、人が確かめた物は、いつも分けて言う。
import { latest, openAsks, review, roadOf } from "../board/work.js";
import { STEPS, lapAsks, lapOf, lapPick, lapStep, sheetOf, thinOf, toldOn } from "../board/lap.js";

export const GETS = "見落としに1つ気づく、触れる案を2〜3個比べて1つ選ぶ、開発や同僚に渡せる1枚が手に入る";
const settled = v => ["Verified", "Valid"].includes(v?.state) && !v.rejected, quoted = l => l.map(x => `「${x}」`).join("");
/** 案を決めたことは、確かめたことではない。 */
const sureWord = k => k === "decisions" ? "決定ずみ" : "確認済み";
const nameIn = (S, c) => k => k === "decisions" && c?.board ? "画面案と決定" : S.name(k);

/** 6段階を1行で。使う段階だけに、仮説、確かめた物、まだ無い物の数を付ける。 */
function roadLine(S, c, r) {
  const road = r ? roadOf(S, r) : [];
  return S.phases.map((p, i) => {
    const own = road.find(x => x.id === p.id), n = { 確認済み: 0, 決定ずみ: 0, 仮説: 0, まだ: 0 }; if (!r) return `${i + 1} ${p.name}`; if (!own) return `${i + 1} ${p.name}（要るときに足す）`;
    own.keys.forEach(k => { const v = latest(c, k); n[!v || (r.info[k].undecided ?? 0) ? "まだ" : settled(v) && r.info[k].state !== "Stale" ? sureWord(k) : "仮説"]++; });
    return `${i + 1} ${p.name}（${Object.entries(n).filter(x => x[1]).map(([w, x]) => `${w}${x}`).join("・")}）`;
  }).join(" → ");
}
const full = (S, c) => review(S, { ...c, routes: [...new Set([...c.routes, S.stack.playbooks[S.lap].next])] });
/** 1周が先に通る段階。 */
const lapPhases = S => { const goals = S.stack.playbooks[S.lap].goals; return S.phases.map((p, i) => [i + 1, p]).filter(([, p]) => p.keys.some(k => goals.includes(k))); };
const lapWhere = step => { const i = STEPS.findIndex(s => s[0] === step); return `まず1周の ${STEPS.length}つのうち${i + 1}つ目「${STEPS[i][1]}」（${STEPS.map(s => s[1]).join(" → ")}）`; };
const lapStart = S => `いま「まず1周」の下書き。${lapPhases(S).map(([n, p]) => `${n}段目「${p.name}」`).join("、")}を、先にひととおり仮説で置く。\n終わると、見落としの候補と、触れる案2〜3個が画面に出る。聞くことは、多くて3つ。`;

/** 始める前の案内。c が無いか、まだ何も作っていないとき。 */
function intro(S, c) {
  const brief = c && latest(c, "brief")?.content, m = brief?.material ?? {}, has = brief?.quote;
  return [`できること: ${GETS}。`, `道のりは6段階: ${roadLine(S)}。`, `いま: ${lapWhere("give")}。1周では${lapPhases(S).map(([n]) => n).join("・")}段目を下書きで通り、残りは後で深める。`,
    "AIがすること: 材料を読み、下書きと案を作る（どれも仮説）。", "あなたがすること: 多くて3つの問いに選んで答え、案を1つ選ぶ。",
    has ? `材料: 受け取っている（${brief.quote}${m.url ? `、${m.url}` : m.image ? "、画像" : m.doc ? "、文章" : m.none ? "。ほかの材料は無い" : ""}）。` : "最初に要る物: 困っていること1文と、材料1つ（画面のURL、画像、文章のどれか。無ければ、無いままでよい）。"].join("\n");
}

const DOING = { answer: "短い問いに答える", confirm: "下書きが合っているかを決める", give: "分からない所を渡す", decide: "案を触って選ぶ", recheck: "まだ使えるかを決める" };
const humanLine = (S, c, r) => { const s = r.next, n = nameIn(S, c); return s?.who === "human" ? `「${n(s.key)}」の${DOING[s.act]}` : ""; };
/** 段階の始め。1〜3行。 */
function phaseStart(S, c, r) {
  const at = roadOf(S, r).find(p => p.state === "now"); if (!at) return "";
  const n = nameIn(S, c), asks = at.keys.reduce((a, k) => a + openAsks(S, c, k).length, 0);
  return `いま${at.no}段目「${at.name}」。これから、${at.line}。\n終わると、${quoted(at.keys.map(n))}がそろう。聞くことは${asks ? `${asks}個` : "、いまは無い"}。`;
}
/** 段階の終わり。人の番で止まったときも出す。 */
function phaseEnd(S, c, r, phase) {
  const n = nameIn(S, c), p = roadOf(S, r).find(x => x.id === phase); if (!p) return "";
  const made = p.keys.filter(k => latest(c, k)), sure = made.filter(k => settled(latest(c, k)) && r.info[k].state !== "Stale"), guess = made.filter(k => !sure.includes(k)), human = humanLine(S, c, r);
  return `${p.no}段目「${p.name}」でできた物: ${quoted(made.map(n)) || "まだ無い"}。\nまだ仮説: ${quoted(guess.map(n)) || "無い"}${["確認済み", "決定ずみ"].map(w => [w, sure.filter(k => sureWord(k) === w)]).filter(x => x[1].length).map(([w, l]) => `。${w}: ${quoted(l.map(n))}`).join("")}。\n次: ${human ? `あなたが、画面で${human}` : r.next ? `AIが「${n(r.next.key)}」を進める` : "この進め方でやることは終わり"}。`;
}

/** read_status に載せる案内。first は会話の最初（始める前か、再開）、start は作業の前、end は人へ渡すとき。 */
export function sayStatus(S, c) {
  if (!c) return { first: intro(S, null), start: lapStart(S) };
  if (S.lap && c.routes.length === 1 && c.routes[0] === S.lap) {
    if (!lapOf(c)) return { first: intro(S, c), ...(latest(c, "brief") ? { start: lapStart(S) } : {}) };
    const step = lapStep(c);
    return { first: `続きから。いま: ${lapWhere(step)}。\n道のり: ${roadLine(S, c, full(S, c))}。`, end: lapEnd(S, c) };
  }
  const r = review(S, c), at = roadOf(S, r).find(p => p.state === "now"), begun = Object.keys(c.artifacts).length > 0, human = r.next?.who === "human", goal = c.routes.map(S.route).join(" ＋ ");
  return { first: `${begun ? "続きから。" : `できること: 「${goal}」を、6段階の道のりに沿って進める。AIが下書きを作り（どれも仮説）、あなたは画面で答え、確かめ、選ぶ。\n`}道のり: ${roadLine(S, c, r)}。${at ? "" : "\n全部終わっている。"}`, ...(human ? { end: phaseEnd(S, c, r, at.id) } : at ? { start: phaseStart(S, c, r) } : {}) };
}
/** まず1周の、下書きの後と、選んだ後。 */
export function lapEnd(S, c) {
  if (!lapPick(c)) {
    const asks = lapAsks(c).filter(a => !a.answer).length, options = c.board.questions[0].options.map(o => o.name), told = (latest(c, "evidence")?.content.facts ?? []).filter(f => f.kind === "guess" && toldOn(c, f)).length;
    return `できた物: ${quoted(S.stack.playbooks[S.lap].goals.filter(k => k !== "decisions").map(S.name))}の下書きと、触れる案${options.length}個（${options.join("、")}）。\nまだ仮説: 全部${told ? `（推測のうち${told}件は、頼んだ人の答えがある。現場ではまだ確かめていない）` : ""}。気づいた見落としの候補は「${lapOf(c).missed[0]?.text ?? ""}」。\n次: あなたが、画面で${asks ? `${asks}つの問いに答え、` : ""}案を触って1つ選ぶ。選ぶと、渡せる1枚がすぐ画面に出る。ここに戻るのは、深めたいときだけでよい。`;
  }
  const s = sheetOf(S, c), open = s.guesses.filter(g => !g.told), told = s.guesses.length - open.length, next = thinOf(S, c).list[0];
  return `できた物: 渡せる1枚。選んだ案は「${s.chosen.name}」（あなたが決めた）。\nまだ仮説: ${open.slice(0, 2).map(g => g.text.replace(/。$/, "")).join("、") || "無い"}${open.length > 2 ? ` ほか${open.length - 2}` : ""}。${told ? `\n頼んだ人の答えだけで、現場では確かめていない物: ${told}件。` : ""}\n次に深めるなら: ${next ? `${S.phaseOf(next.key) + 1}段目「${S.phases[S.phaseOf(next.key)].name}」の「${S.name(next.key)}」。${next.why}` : "残っていない"}`;
}
/** 1つ入れた後。段階の切れ目か、人の番になったときだけ言う。同じ段階の途中では何も言わない。 */
export function sayAfter(S, c, key) {
  const r = review(S, c), id = S.phases[S.phaseOf(key)].id, at = roadOf(S, r).find(p => p.state === "now");
  if (r.next?.who === "ai" && at?.id === id) return undefined;
  return [phaseEnd(S, c, r, id), r.next?.who === "ai" ? phaseStart(S, c, r) : ""].filter(Boolean).join("\n\n");
}
