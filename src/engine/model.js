// 判断の検査、条件の評価、つながりの確認、書き出し。DOMを使わない。

export const CASE_SCHEMA = "uxw.case/1";
export const DECISIONS_SCHEMA = "uxw.decisions/1";
export const MAX_DECISIONS_BYTES = 256 * 1024;
export const DECISION_PARTS = ["pick", "no", "memo", "ask", "fact", "scope"];
/** 無くてもよい部分。書かれていないときは、書き出しにも足さない。 */
export const OPTIONAL_PARTS = ["why"];

const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
const plain = o => o !== null && typeof o === "object" && !Array.isArray(o);
export const letter = i => String.fromCharCode(65 + i);

export function emptyDecisions(data) {
  return { schema: DECISIONS_SCHEMA, caseId: data.id, caseVersion: data.version, pick: {}, no: {}, memo: {}, ask: {}, fact: {}, scope: {} };
}

/** 案件の中の id を引けるようにする。 */
export function indexCase(data) {
  const questions = new Map(), options = new Map(), facts = new Map(), scope = new Map();
  data.questions.forEach((question, i) => {
    questions.set(question.id, question);
    question.options.forEach((option, j) => {
      const key = question.id + "." + option.id;
      options.set(key, { key, question, option, letter: letter(j), number: i + 1 });
    });
  });
  data.facts.forEach(f => facts.set(f.id, f));
  data.scope.forEach(s => scope.set(s.id, s));
  return { data, questions, options, facts, scope };
}

function known(index, part, key, value) {
  if (part === "pick") return index.options.has(key + "." + value);
  if (part === "no" || part === "memo") return index.options.has(key);
  if (part === "ask" || part === "why") return index.questions.has(key);
  return index[part === "fact" ? "facts" : "scope"].has(key);
}

const TYPES = {
  pick: v => typeof v === "string",
  no: v => v === true,
  memo: v => typeof v === "string",
  ask: v => typeof v === "string",
  why: v => typeof v === "string" && v.length <= 200,
  fact: v => typeof v === "boolean",
  scope: v => typeof v === "boolean"
};

export function byteLength(value) {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

/** 受け取った判断を、形、大きさ、案件IDで検査する。caseData があれば id の有無も見る。 */
export function validateDecisions(value, { caseId, caseData } = {}) {
  const errors = [];
  if (!plain(value)) return { ok: false, errors: ["判断がオブジェクトではありません"] };
  let bytes = Infinity;
  try { bytes = byteLength(value); } catch { /* 循環参照など */ }
  if (bytes > MAX_DECISIONS_BYTES) return { ok: false, errors: ["判断がJSONで256KBを超えています"] };
  if (value.schema !== DECISIONS_SCHEMA) errors.push(`schema が ${DECISIONS_SCHEMA} ではありません`);
  const wanted = caseId ?? caseData?.id;
  if (typeof value.caseId !== "string" || (wanted !== undefined && value.caseId !== wanted)) errors.push("caseId が違います");
  if (typeof value.caseVersion !== "string") errors.push("caseVersion が文字列ではありません");
  const index = caseData && indexCase(caseData);
  for (const key of Object.keys(value)) {
    if (!["schema", "caseId", "caseVersion", ...DECISION_PARTS, ...OPTIONAL_PARTS].includes(key)) errors.push("知らない項目があります: " + key.slice(0, 40));
  }
  for (const part of [...DECISION_PARTS, ...OPTIONAL_PARTS.filter(p => own(value, p))]) {
    if (!plain(value[part])) { errors.push(part + " がオブジェクトではありません"); continue; }
    for (const [key, v] of Object.entries(value[part])) {
      if (!TYPES[part](v)) errors.push(`${part}.${key.slice(0, 80)} の値の型が違います`);
      else if (index && !known(index, part, key, v)) errors.push(`${part}.${key.slice(0, 80)} は案件にありません`);
    }
  }
  return { ok: errors.length === 0, errors };
}

/** 保存されていた判断を、いまの案件に合わせる。なくなった相手への判断は外して数える。 */
export function restoreDecisions(index, saved) {
  const decisions = emptyDecisions(index.data);
  let dropped = 0;
  for (const part of [...DECISION_PARTS, ...OPTIONAL_PARTS]) {
    if (!plain(saved?.[part])) continue;
    for (const [key, v] of Object.entries(saved[part])) {
      if (TYPES[part](v) && known(index, part, key, v)) (decisions[part] ??= {})[key] = v;
      else dropped++;
    }
  }
  return { decisions, dropped };
}

export const inScope = (index, d, id) => own(d.scope, id) ? d.scope[id] : !!index.scope.get(id)?.in;
export const factState = (d, id) => own(d.fact, id) ? d.fact[id] : null;
export const picked = (d, question) => own(d.pick, question) ? d.pick[question] : null;

/** 条件。書いた項目がすべて成り立つとき真。 */
export function holds(when, index, d) {
  return Object.entries(when).every(([kind, body]) => {
    if (kind === "pick") return Object.entries(body).every(([q, want]) =>
      Array.isArray(want) ? want.includes(picked(d, q)) : picked(d, q) === want);
    if (kind === "scope") return Object.entries(body).every(([id, want]) => inScope(index, d, id) === want);
    if (kind === "fact") return Object.entries(body).every(([id, want]) =>
      ({ true: "right", false: "wrong", null: "open" })[factState(d, id)] === want);
    if (kind === "any") return body.some(w => holds(w, index, d));
    if (kind === "all") return body.every(w => holds(w, index, d));
    if (kind === "not") return !holds(body, index, d);
    return false;
  });
}

export const skipped = (question, index, d) => !!question.skip && holds(question.skip.when, index, d);

const optionName = (index, d, q) => index.options.get(q + "." + picked(d, q))?.option.name ?? "未決定";

/** つながりの確認。決めたことどうしの食い違いを文で返す。 */
export function connections(index, d) {
  const out = [];
  for (const question of index.data.questions) {
    if (question.stage !== "up" || !picked(d, question.id)) continue;
    const { option } = index.options.get(question.id + "." + picked(d, question.id));
    for (const id of option.needs ?? []) {
      const fact = index.facts.get(id), state = factState(d, id);
      if (state === false) out.push(`「${option.name}」は、違うと判断した「${fact.short}」を前提にしている。`);
      else if (fact.status !== "confirmed" && state !== true) out.push(`「${option.name}」の前提「${fact.short}」は、まだ仮説のまま。`);
    }
  }
  for (const rule of index.data.rules ?? []) {
    if (holds(rule.when, index, d)) out.push(rule.text.replace(/\{([a-z][a-z0-9-]*)\}/g, (all, q) => index.questions.has(q) ? optionName(index, d, q) : all));
  }
  return out;
}

/** 案が頼っている事実の一行。warn は、前提が崩れているとき真。 */
export function needsLine(index, d, option) {
  const needs = option.needs ?? [];
  if (!needs.length) return { text: "頼っている仮説はない", warn: false };
  const broken = needs.filter(id => factState(d, id) === false);
  if (broken.length) return { text: `前提が崩れた：${broken.map(id => `「${index.facts.get(id).short}」`).join("")}は違う`, warn: true };
  return {
    text: "前提：" + needs.map(id => {
      const fact = index.facts.get(id);
      return fact.short + (fact.status === "confirmed" || factState(d, id) === true ? "" : "（まだ仮説）");
    }).join("、"),
    warn: false
  };
}

/** AIに渡す文章。 */
export function decisionsToText(index, d) {
  const { data } = index;
  const lines = [`# ${data.title}：人が決めたこと`, "", "## 現場の事実",
    ...data.facts.map(f => `${f.text} → ${({ true: "合っている", false: "違う", null: "人の判断なし" })[factState(d, f.id)]}（${f.source}）`),
    "", "## 今回の範囲",
    ...data.scope.map(s => `${inScope(index, d, s.id) ? "今回" : "あとで"}: ${s.who}　${s.text}${own(d.scope, s.id) ? "" : "（AIの案のまま）"}`), ""];
  data.questions.forEach((question, i) => {
    const entries = question.options.map(o => index.options.get(question.id + "." + o.id));
    const chosen = index.options.get(question.id + "." + picked(d, question.id));
    lines.push(`## ${i + 1} ${question.title}`,
      skipped(question, index, d) ? question.skip.text : chosen ? `決定: ${chosen.letter} ${chosen.option.name}` : "決定: なし（未決定）");
    if (chosen && own(d.why, question.id)) lines.push("理由: " + d.why[question.id]);
    const out = entries.filter(e => own(d.no, e.key));
    if (out.length) lines.push("外した案: " + out.map(e => `${e.letter} ${e.option.name}`).join("、"));
    entries.filter(e => own(d.memo, e.key)).forEach(e => lines.push(`メモ（${e.letter} ${e.option.name}）: ${d.memo[e.key]}`));
    if (own(d.ask, question.id)) lines.push("別の案の依頼: " + d.ask[question.id]);
    lines.push("");
  });
  const found = connections(index, d);
  if (found.length) lines.push("## つながりの確認", ...found.map(x => "- " + x));
  return lines.join("\n").trim() + "\n";
}

export const decisionsToJson = d => JSON.stringify(d, null, 2) + "\n";
