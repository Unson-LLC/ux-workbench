// AI が案件を直接読み書きする口（MCP、stdio）。約束の大半は使わないので、SDK は入れずにここで話す。
// 2026-07-28 の、1回ごとに版を名乗る話し方と、2025-11-25 までの initialize から始める話し方の、両方に答える。
// 人の確認、決定、理由、答えを書く道具は置かない。
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { hasView } from "../board/views.js";
import { addAsks, addVersion, checkAsks, decisionsOf, freshAnswers, holeAsks, latest, openAsks, requestText, review, roadOf } from "../board/work.js";
import { loadStack } from "../board/stack.js";
import { readFolder, refuse, updateFolder } from "./folder.js";
import { serveCase } from "./serve.js";
import { DRAFT_FULL, DRAFT_GUIDE, DRAFT_SCHEMA, mergeDraft, putDraft } from "./draft.js";
import { sayAfter, sayStatus, lapEnd } from "./guide.js";
import { startCase } from "./start.js";
import { dropTag, putTag, readTag } from "./presence.js";
import { brokenBy, lapAsks, lapOf, lapPick, sheetOf, sheetText, thinOf } from "../board/lap.js";

const MODERN = ["2026-07-28"], LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"], META = "io.modelcontextprotocol/";
const MAX_OPEN = 5;
const object = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const text = (description, maxLength) => ({ type: "string", description, ...(maxLength ? { minLength: 1, maxLength } : {}) });
const texts = description => ({ type: "array", items: { type: "string" }, description });
const itemArg = text("項目の名前。read_status の item（例: target）か、画面に出ている名前（例: 目的）", 40);

export const TOOLS = [
  { name: "read_status", title: "進み具合と次の番を読む", annotations: { readOnlyHint: true, openWorldHint: false }, inputSchema: object({}),
    description: "UXの案件の、段階、済んだ項目、次にやること、AIができること、人を待っていること、人から新しく届いた答えを返す。最初と、人が画面で答えた後に読む。" },
  { name: "read_artifact", title: "1つの項目の作り方と、要る情報を読む", annotations: { readOnlyHint: true, openWorldHint: false }, inputSchema: object({ item: itemArg }, ["item"]),
    description: "1つの項目について、何のために作るか、手順、もとにする成果の中身と版、人の答えと判断、足りない情報、いまの中身、content の形、put_artifact に渡す base_version を返す。作る前と、直す前に必ず読む。" },
  { name: "put_artifact", title: "成果物の新しい版を入れる", annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    inputSchema: object({
      item: itemArg, base_version: { type: "integer", minimum: 0, description: "read_artifact で読んだ版。まだ無い項目は 0。違っていれば、何も書かずに断る" },
      content: { type: "object", description: "中身。read_artifact が返す content の形に合わせる。材料に無い所は null にして、想像で埋めない。画像は案件の assets フォルダに置き、ファイル名だけを書く" },
      basis: { ...texts("何をもとにしたか。資料の名前や場所。1つ以上"), minItems: 1 }, inputs: { type: "object", additionalProperties: { type: "integer", minimum: 1 }, description: "実際に使った成果と、その版。例 {\"evidence\": 2}。省くと、要る成果のいまの版を全部使ったとみなす" },
      overturn: texts("何が分かれば、この結論が覆るか"), open: texts("まだ分かっていないこと")
    }, ["item", "base_version", "content", "basis"]),
    description: "成果物を、新しい版として入れる。前の版は残る。AIが入れた物は必ず「仮説」になり、合っているかは人が画面で決める。人の確認、画面案の決定、選んだ理由は、ここでは書けない。" },
  { name: "ask_human", title: "人への短い問いを置く", annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: object({
      item: itemArg, questions: { type: "array", minItems: 1, maxItems: 3, description: "1つずつ短く答えられる問い", items: object({ text: text("問い。1つの問いで1つのこと。120文字まで", 120), why: text("なぜ聞くか。省ける", 160), choices: { type: "array", minItems: 2, maxItems: 6, items: { type: "string", minLength: 1, maxLength: 40 }, description: "選べる答え。省ける。人は自由にも書ける" } }, ["text"]) }
    }, ["item", "questions"]),
    description: "資料を探しても分からず、人だけが知っていることを聞く。問いは画面のその項目に出て、答えは read_status と read_artifact で読める。資料から分かることは聞かない。" },
  { name: "draft_first_lap", title: "「まず1周」の下書きを、まとめて入れる", annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }, inputSchema: DRAFT_SCHEMA,
    description: "「まず1周」で始めた案件に、依頼・事実・いまの画面・目的の下書き、見落とし、人への問い（多くて3つ）、触れる案2〜3個を1回で入れる。書き方は read_status の lap.guide にある。全部が仮説として入る。案の質と、出どころの無い数を見て、だめなら何も書かずに直す所を返す。2回目からは、直した所だけを送ればよい。確認と決定は、ここでも書けない。" },
  { name: "open_screen", title: "画面を開くURLを返す", annotations: { readOnlyHint: true, openWorldHint: false }, inputSchema: object({ item: itemArg }),
    description: "人が見て、答え、選ぶための画面のURLを返す（この端末だけで開ける）。開いたままにしておけば、AIの変更はそのまま映り、人の答えは案件に残る。URLを人に伝える。" }
];
const INSTRUCTIONS = "UX Workbench。UXの仕事を、段階ごとに人と進める道具。必ず最初に read_status を読む（「始めたい」「何ができる」「続き」と言われたときも）。返り値の先頭に【利用者への案内】（tell_now）があれば、ほかの道具を呼ぶ前に、その文を全部そのまま会話に書く。画面の道のりと同じ、短い案内なので、省かず、言い換えず、長くしない。人に決めてもらうときだけ画面のURLを添え、そこで何を選ぶかを言う。画面案を会話の中で書き直さない。人が画面で確かめていない物を「確認済み」と言わない。lap があれば「まず1周」で、その guide に沿って draft_first_lap を1回呼び、人に画面を見てもらう。lap が無いか、1周が終わっていれば、次の流れで進める: (1) read_status で次の番を見る。(2) AIの番なら read_artifact で作り方と材料を読み、使える資料（画面、画像、コード、議事録など）を自分で調べてから put_artifact で入れる。(3) 人にしか分からないことは ask_human で短く聞く。(4) 人が会話で資料の場所や答えを渡していれば、画面の問いの答えを待たずに進めてよい。(5) 人の番になったら open_screen のURLを伝えて待つ。手前の段階が人の番で止まっている間は、頼まれない限り、先の段階の項目を作り進めない。材料に無い事実や数字を作らない。人の代わりに確かめたことにしない。";

/* ───── 入力の検査。道具の定義に書いた分だけ ───── */
function wrong(schema, v, at = "") {
  const here = at || "引数";
  if (schema.type === "object") {
    if (v === null || typeof v !== "object" || Array.isArray(v)) return `${here}: オブジェクトが要ります`;
    for (const k of schema.required ?? []) if (v[k] === undefined) return `${here}: ${k} がありません`;
    for (const [k, x] of Object.entries(v)) {
      const s = schema.properties?.[k] ?? (typeof schema.additionalProperties === "object" ? schema.additionalProperties : null);
      if (!s) { if (schema.additionalProperties === false) return `${here}: ${k.slice(0, 40)} は書けません。${["state", "verdict", "by", "why", "approval", "answer"].includes(k) ? "人の確認、決定、理由は、人が画面で入れます" : `使えるのは ${Object.keys(schema.properties).join("、") || "無し"}`}`; continue; }
      const e = wrong(s, x, at ? `${at}.${k}` : k); if (e) return e;
    }
  } else if (schema.type === "array") {
    if (!Array.isArray(v)) return `${here}: 一覧が要ります`;
    if (v.length < (schema.minItems ?? 0) || v.length > (schema.maxItems ?? Infinity)) return `${here}: ${schema.minItems ?? 0}〜${schema.maxItems ?? "上限なし"}個にしてください`;
    for (const [i, x] of v.entries()) { const e = wrong(schema.items, x, `${here}[${i}]`); if (e) return e; }
  } else if (schema.type === "integer") { if (!Number.isInteger(v) || v < (schema.minimum ?? -Infinity)) return `${here}: ${schema.minimum ?? 0} 以上の整数が要ります`; }
  else if (typeof v !== "string") return `${here}: 文字列が要ります`;
  else if ((schema.minLength && !v.trim()) || v.length > (schema.maxLength ?? Infinity)) return `${here}: 空でない、${schema.maxLength}文字までの文字列にしてください`;
  return null;
}

/* ───── 道具の中身 ───── */
const STATE = { Verified: "人が実物で確かめた", Valid: "使える", Hypothesis: "仮説", Stale: "古い", Unknown: "分からない" };
const TODO = { answer: "問いに答える", confirm: "下書きが合っているか決める", give: "分からない所を渡す", decide: "画面案から選ぶ", recheck: "まだ使えるか決める", make: "作る", gather: "材料から集めて作る", remake: "作り直す", use: "人の答えを中身に入れる" };
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function createTools(dir, { serve = serveCase } = {}) {
  let screen = null, kept = null;   // kept は、断られた下書き。直した所だけを受け取るために持っておく
  const materialText = m => m?.doc ? readFile(join(dir, "material.md"), "utf8").catch(() => "") : "";
  const nameOf = (S, c, k) => k === "decisions" && c.board ? "画面案と決定" : S.name(k);
  const find = (S, c, item) => { const k = S.keys.find(x => x === item || nameOf(S, c, x) === item || S.name(x) === item); if (!k) throw refuse("invalid", `「${item}」という項目はありません。使えるのは ${S.keys.map(x => `${x}（${nameOf(S, c, x)}）`).join("、")}`); return k; };
  const turnOf = (S, c, r, k) => { const s = r.info[k].step; return !s ? { turn: "済み" } : { turn: s.who === "human" ? "人" : "AI", todo: TODO[s.act], ...(s.ready ? {} : { waiting_for: s.waits }) }; };

  /** まず1周の、いまの番。 */
  async function lapStatus({ S, case: c }) {
    const chosen = lapPick(c), brief = latest(c, "brief")?.content ?? {}, m = brief.material ?? {}, base = { title: c.title, base_version: latest(c, "decisions")?.v ?? 0 }, wish = decisionsOf(c)?.ask.way;
    const told = lapAsks(c).filter(a => a.answer).map(a => ({ question: a.text, answer: a.answer.text }));
    const material = { trouble: brief.quote ?? "", ...(m.url ? { url: m.url } : {}), ...(m.image ? { image: resolve(dir, "assets", m.image), asset: m.image } : {}), ...(m.doc ? { text: await materialText(m) } : {}), ...(m.none ? { none: true } : {}) };
    if (!lapOf(c)) return { turn: "AI", todo: "tell_now を会話に書いてから、材料を読み、draft_first_lap を1回呼ぶ", ...base, material, assets_folder: resolve(dir, "assets"), guide: DRAFT_GUIDE };
    if (chosen) return { turn: "済み", todo: "1周は終わり。人に続きを頼まれたら、deepen_next の上から1つずつ、read_artifact と put_artifact で進める", ...base, answers: told, sheet: sheetText(sheetOf(S, c)), deepen_next: thinOf(S, c).list.slice(0, 3).map(x => ({ item: x.key, name: S.name(x.key), why: x.why })) };
    if (wish) return { turn: "AI", todo: "人が別の案を頼んだ。draft_first_lap で options などを作り直す（変えない所も送る）", ...base, wish, answers: told, material, guide: DRAFT_GUIDE };
    const none = c.board.questions[0].options.every(o => brokenBy(c, o.id).length);
    return { turn: "人", todo: "人が画面で答えて、案を選ぶのを待つ", ...base, answers: told, ...(none ? { note: "どの案も、人の答えのどれかに合っていない。人に頼まれたら、案を作り直す" } : {}) };
  }
  // このつながりで最初なら全体の案内から、2回目からは段階の始めか終わりだけ。何を言うかを、AIの覚えに任せない
  let greeted = false;
  const tellNow = (say, c) => { const text = [greeted ? "" : say.first, c ? say.end ?? say.start : ""].filter(Boolean).join("\n\n"); greeted = true; return text ? { tell_now: text } : {}; };
  /** 人へ渡すところで、段階の終わりを伝える。 */
  const endOf = (S, c) => { const { end } = sayStatus(S, c); return end ? { tell_now: end } : {}; };
  /** 人の番なら、画面のURLも一緒に返す。 */
  const screenFor = async say => say.end ? { screen: (await run.open_screen({})).url } : {};
  /** まだ案件が無い。フォルダが無いか、空のとき。 */
  const absent = async () => { const l = await readdir(dir).catch(e => { if (e.code !== "ENOENT") throw e; return []; }); return !l.some(n => !n.startsWith(".")); };
  function status({ S, case: c }) {
    const r = review(S, c), road = roadOf(S, r), brief = s => ({ item: s.key, name: nameOf(S, c, s.key), todo: TODO[s.act] });
    return {
      title: c.title, folder: resolve(dir), assets_folder: resolve(dir, "assets"), going: c.routes.map(x => `${S.route(x)}（${S.stack.playbooks[x].intent}）`),
      done: `${r.needed.size - r.steps.length} / ${r.needed.size}`, next: r.next ? { ...brief(r.next), turn: r.next.who === "human" ? "人" : "AI" } : null,
      ai_can_do: r.ais.map(brief), human_waiting: r.mine.map(s => ({ ...brief(s), ...(openAsks(S, c, s.key).length ? { questions: openAsks(S, c, s.key).map(a => a.text) } : {}), ...(s.act === "give" && holeAsks(S, c, s.key).length ? { questions: holeAsks(S, c, s.key).map(a => a.text) } : {}) })),
      new_answers: S.keys.flatMap(k => freshAnswers(c, k).map(a => ({ item: k, question: a.text, answer: a.answer.text }))),
      phases: road.map(p => ({ name: p.name, state: { done: "済み", now: "いまここ", later: "これから" }[p.state], items: p.keys.map(k => ({ item: k, name: nameOf(S, c, k), version: latest(c, k)?.v ?? 0, state: r.info[k].cur ? STATE[r.info[k].state] : "まだ無い", ...turnOf(S, c, r, k) })) })),
      gaps: r.checks.all.filter(g => r.needed.has(g.at.artifact)).slice(0, 30).map(g => `${nameOf(S, c, g.at.artifact)}: ${g.text}`)
    };
  }
  const after = ({ S, case: c }) => { const r = review(S, c); return { next: r.next ? { item: r.next.key, name: nameOf(S, c, r.next.key), turn: r.next.who === "human" ? "人" : "AI", todo: TODO[r.next.act] } : null }; };

  /** 人が決めたことを、AIの版で変えさせない。前の版の決定は、そのまま引き継ぐ。 */
  function guardDecisions(S, c, key, content) {
    const before = latest(c, key)?.content ?? {}, next = { ...content };
    if (next.choices !== undefined && !same(next.choices, before.choices)) throw refuse("invalid", "choices（案の決定、理由、メモ）は、人が画面で入れます。省いて送ってください。いまの決定はそのまま残ります");
    delete next.choices;
    // 1周で人が比べた案の説明は、後から変えさせない。直すのは draft_first_lap だけ
    delete next.lap; if (key === "decisions" && before.lap) next.lap = before.lap;
    if (key === "decisions" && (before.choices || c.board)) next.choices = before.choices ?? { pick: {} };
    const told = new Map((before.ledger?.decisions ?? []).map(d => [d.id, d.approval]));
    for (const d of Array.isArray(next.ledger?.decisions) ? next.ledger.decisions : []) if (d?.approval !== undefined && !same(d.approval, told.get(d.id))) throw refuse("invalid", "approval（やめてよいという本人の答え）は、人が画面で入れます。省いて送ってください");
    // 人が認めたことは、AIが書き落としても残す
    if (Array.isArray(next.ledger?.decisions)) next.ledger = { ...next.ledger, decisions: next.ledger.decisions.map(d => d && d.approval === undefined && told.get(d.id) !== undefined ? { ...d, approval: told.get(d.id) } : d) };
    return next;
  }

  const run = {
    read_status: async () => { if (await absent()) { const say = sayStatus(loadStack(), null); return { ...tellNow(say, null), tell_after_material: say.start, lap: { turn: "人", todo: "tell_now を伝えて、困りごと1文と材料1つをもらう。もらったら、まず tell_after_material の文をそのまま会話に書き、次に draft_first_lap に start を付けて呼ぶ", base_version: 0, guide: DRAFT_GUIDE } }; } const now = await readFolder(dir), { case: c, S } = now, say = sayStatus(S, c), fresh = !greeted, tell = tellNow(say, c), more = await screenFor(say);
      // 途中からの最初の1回は、案内だけを返す。進む材料を一緒に渡すと、案内が人に届かないまま先へ行ってしまう
      if (fresh && Object.keys(c.artifacts).some(k => latest(c, k).by.kind === "ai")) return { ...tell, ...more, next: say.end ? "上の案内と screen のURLを、会話の返事として全部書き、人を待つ。人が決めたと言ったら、もう一度 read_status を呼ぶ" : "上の案内を、会話の返事として全部書き、最後に「このまま進めてよいですか」と聞いて止まる。道具の返り値は人には見えない。よいと言われたら、もう一度 read_status を呼ぶと、進め方が返る" };
      return S.lap && c.routes.includes(S.lap) && c.routes.length === 1 ? { ...tell, ...more, lap: await lapStatus(now) } : { ...tell, ...more, ...status(now) }; },
    draft_first_lap: async (given, who) => {
      const d = kept = kept ? mergeDraft(kept, given) : given, bad = wrong(DRAFT_FULL, d); if (bad) throw refuse("invalid", `まだ入れていません。直した所だけを送ってください\n- ${bad}`);
      if (await absent()) { if (!d.start) throw refuse("invalid", "まだ案件がありません。人に困りごと1文と材料1つを聞き、start に入れて、もう一度呼んでください（ほかの所は送り直さなくてよい）"); await startCase(dir, d.start, who); await show({}); }
      const { assetNames, case: before } = await readFolder(dir), words = await materialText(latest(before, "brief")?.content.material);
      const { after: now } = await updateFolder(dir, (c, S) => ({ files: putDraft(S, c, d, { who, assets: assetNames, materialText: words }), case: c })); kept = null;
      return { tell_now: lapEnd(now.S, now.case), written: "まず1周の下書き（全部、仮説）", options: now.case.board.questions[0].options.map(o => o.name), questions: lapAsks(now.case).filter(a => !a.answer).map(a => a.text), screen: (await run.open_screen({})).url, tell_human: "tell_now と screen のURLを伝えて、ここで止まる" };
    },
    read_artifact: async ({ item }) => {
      const { S, case: c } = await readFolder(dir), k = find(S, c, item), r = review(S, c), cur = latest(c, k), t = turnOf(S, c, r, k);
      return [`item: ${k}`, `base_version: ${cur?.v ?? 0}`, `状態: ${cur ? STATE[r.info[k].state] : "まだ無い"}`, `番: ${t.turn}${t.todo ? `（${t.todo}）` : ""}${t.waiting_for ? `。先に要る物: ${t.waiting_for.join("、")}` : ""}`, "", requestText({ ...S, name: x => nameOf(S, c, x) }, c, r, k, { mcp: true })].join("\n");
    },
    put_artifact: async ({ item, base_version, content, basis, inputs, overturn = [], open = [] }, who) => {
      let key, made;
      const { before, after: now } = await updateFolder(dir, (c, S) => {
        key = find(S, c, item); const cur = latest(c, key);
        if ((cur?.v ?? 0) !== base_version) throw refuse("conflict", `「${nameOf(S, c, key)}」は、いま第${cur?.v ?? 0}版です（渡されたのは第${base_version}版）。何も書いていません。read_artifact で読み直し、違いを取り入れてから、もう一度入れてください`);
        if (typeof content.view !== "string" || !hasView(content.view)) throw refuse("invalid", `content.view は、read_artifact が返す形の view にしてください（いま: ${JSON.stringify(content.view ?? null).slice(0, 40)}）`);
        for (const [a, v] of Object.entries(inputs ?? {})) {
          if (!S.keys.includes(a)) throw refuse("invalid", `inputs の ${a.slice(0, 40)} という成果はありません`);
          if (latest(c, a)?.v !== v) throw refuse("conflict", `もとにした「${nameOf(S, c, a)}」は、いま第${latest(c, a)?.v ?? 0}版です（渡されたのは第${v}版）。何も書いていません。読み直してください`);
        }
        made = addVersion(S, c, key, { content: guardDecisions(S, c, key, content), by: { kind: "ai", name: who }, state: "Hypothesis", basis, overturn, open, inputs, check: "まだ人が確かめていない" });
        return c;
      });
      const { S, case: c } = now, stale = r => Object.values(r.info).filter(i => i.state === "Stale" && r.needed.has(i.key)).map(i => i.key), was = new Set(stale(review(S, before.case))), r = review(S, c);
      const tell = sayAfter(S, c, key);
      return { ...(tell ? { tell_now: tell } : {}), written: key, name: nameOf(S, c, key), version: made, state: "仮説（人が画面で確かめるまで）", became_stale: stale(r).filter(k => !was.has(k)), gaps: r.info[key].gaps.map(g => g.text).slice(0, 20), unanswered: openAsks(S, c, key).map(a => a.text), ...after(now) };
    },
    ask_human: async ({ item, questions }, who) => {
      let key, made;
      const { after: now } = await updateFolder(dir, (c, S) => {
        key = find(S, c, item);
        if (!review(S, c).needed.has(key)) throw refuse("invalid", `「${nameOf(S, c, key)}」は、いまの進め方では使わない項目です。使う項目に聞いてください`);
        made = addAsks(c, key, questions, { kind: "ai", name: who });
        const errors = checkAsks(S, c.asks ?? {}); if (errors.length) throw refuse("invalid", errors.join("\n"));
        if (openAsks(S, c, key).length > MAX_OPEN) throw refuse("invalid", `答えを待っている問いが多すぎます（1項目に${MAX_OPEN}つまで）。先に答えをもらうか、大事な物に絞ってください`);
        return c;
      });
      const { S, case: c } = now;
      return { item: key, name: nameOf(S, c, key), added: made.map(a => a.text), waiting: openAsks(S, c, key).map(a => a.text), note: "人が画面で答えると、read_status の new_answers に出ます。open_screen のURLを人に伝えてください" };
    },
    open_screen: async ({ item }) => {
      const { S, case: c } = await readFolder(dir), k = item === undefined ? null : find(S, c, item);
      const shown = await readTag(dir, "screen"); if (shown?.url) return { ...endOf(S, c), url: shown.url + (k ? `#item=${k}` : ""), note: "もう開いている画面のURL。人に伝える" };
      screen ??= await serve(dir, 4173).catch(e => { if (e.code !== "EADDRINUSE") throw e; return serve(dir, 0); });
      return { ...endOf(S, c), url: screen.url + (k ? `#item=${k}` : ""), note: "このURLを人に伝える。この端末の中だけで開ける。つないでいる間は開いたままにできる" };
    }
  };
  const tag = { client: "", doing: "", since: 0 }, show = more => putTag(dir, "ai", Object.assign(tag, more));
  return {
    /** つないだAIの名前を、画面に知らせる。 */
    hello: client => show({ client: ({ "claude-code": "Claude Code", "codex-mcp-client": "Codex", "cursor-vscode": "Cursor" })[client] ?? String(client ?? "").replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 40), since: Date.now() }),
    async call(name, args, client) {
      const tool = TOOLS.find(t => t.name === name), bad = wrong(tool.inputSchema, args ?? {});
      if (bad) return { error: bad };
      const who = `AI（${String(client ?? "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim().slice(0, 40) || "MCP"}）`;
      if (!tag.since) await this.hello(client);
      try {
        const value = await run[name](args ?? {}, who);
        // 下書きを頼まれて、材料を読み始めたか、入れ終えたか
        if (name === "read_status") await show(value.lap?.guide ? tag.doing ? {} : { doing: "draft", since: Date.now() } : { doing: "" }); else if (tag.doing && name === "draft_first_lap") await show({ doing: "" });
        return { value };
      }
      catch (e) { if (["conflict", "invalid"].includes(e.code)) return { error: e.message }; if (e.code === "ENOENT") return { error: `案件フォルダ ${resolve(dir)} を読めません。先に npx @unson/ux-workbench init で置いてください` }; throw e; }
    },
    close: async () => { dropTag(dir, "ai"); await screen?.close(); }
  };
}

const TELL = "【利用者への案内。次の道具を呼ぶ前に、下の文を省かずそのまま会話に書く。まだ書いていないうちは、ほかの道具を呼ばない】";
/* ───── JSON-RPC ───── */
/** 1通を受けて、返事（無ければ null）を返す。 */
export function createSession(tools, info) {
  let legacyClient = "";
  const fail = (id, code, message, data) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data ? { data } : {}) } });
  return async function answer(m) {
    if (m === null || typeof m !== "object" || Array.isArray(m) || m.jsonrpc !== "2.0" || typeof m.method !== "string") return m && typeof m === "object" && !Array.isArray(m) && ("result" in m || "error" in m) ? null : fail(m?.id, -32600, "Invalid Request");
    if (m.id === undefined) return null;   // 知らせには返事をしない
    if (typeof m.id !== "string" && !Number.isInteger(m.id)) return fail(null, -32600, "Invalid Request");
    const meta = m.params?._meta ?? {}, version = meta[META + "protocolVersion"], modern = version !== undefined || m.method === "server/discover";
    const ok = (result, cache) => ({ jsonrpc: "2.0", id: m.id, result: modern ? { resultType: "complete", ...result, ...(cache ? { ttlMs: 3600000, cacheScope: "public" } : {}), _meta: { [META + "serverInfo"]: info } } : result });
    if (modern) {
      if (typeof version !== "string") return fail(m.id, -32602, `_meta に ${META}protocolVersion が要ります`);
      if (!MODERN.includes(version)) return fail(m.id, -32022, "Unsupported protocol version", { supported: MODERN, requested: version });
      if (meta[META + "clientCapabilities"] === null || typeof meta[META + "clientCapabilities"] !== "object") return fail(m.id, -32602, `_meta に ${META}clientCapabilities が要ります`);
      if (m.method === "server/discover") await tools.hello?.(meta[META + "clientInfo"]?.name);
      if (m.method === "server/discover") return ok({ supportedVersions: MODERN, capabilities: { tools: {} }, instructions: INSTRUCTIONS }, true);
    } else if (m.method === "initialize") {
      legacyClient = m.params?.clientInfo?.name ?? ""; await tools.hello?.(legacyClient);
      return ok({ protocolVersion: LEGACY.includes(m.params?.protocolVersion) ? m.params.protocolVersion : LEGACY[0], capabilities: { tools: {} }, serverInfo: info, instructions: INSTRUCTIONS });
    } else if (m.method === "ping") return ok({});
    if (m.method === "tools/list") return ok({ tools: TOOLS }, true);
    if (m.method === "tools/call") {
      if (!TOOLS.some(t => t.name === m.params?.name)) return fail(m.id, -32602, `Unknown tool: ${String(m.params?.name).slice(0, 60)}`);
      const { value, error } = await tools.call(m.params.name, m.params.arguments, modern ? meta[META + "clientInfo"]?.name : legacyClient);
      // 人へ伝える文は、データに埋もれないように、先頭に分けて置く
      const { tell_now: tell, ...rest } = value !== null && typeof value === "object" ? value : {}, part = text => ({ type: "text", text });
      return ok({ content: error ? [part(error)] : typeof value === "string" ? [part(value)] : [...(tell ? [part(`${TELL}\n\n${tell}`)] : []), part(JSON.stringify(rest, null, 1))], isError: error !== undefined });
    }
    return fail(m.id, -32601, "Method not found");
  };
}

/** 標準入力が閉じるまで待つ。標準出力には、約束の文だけを出す。 */
export async function runMcp(dir, { input = process.stdin, output = process.stdout } = {}) {
  loadStack();
  const { version } = JSON.parse(await readFile(new URL("../../package.json", import.meta.url), "utf8")), tools = createTools(dir), answer = createSession(tools, { name: "ux-workbench", title: "UX Workbench", version });
  const send = v => { if (v) output.write(JSON.stringify(v) + "\n"); };
  let turn = Promise.resolve();
  for await (const line of createInterface({ input, crlfDelay: Infinity })) {
    if (!line.trim()) continue;
    let m; try { m = JSON.parse(line); } catch { send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); continue; }
    // 来た順に1つずつ。書き込みの前後が入れ替わらない
    turn = turn.then(() => answer(m)).then(send, error => { console.error(error); send({ jsonrpc: "2.0", id: m?.id ?? null, error: { code: -32603, message: "Internal error" } }); });
  }
  await turn; await tools.close();
}
