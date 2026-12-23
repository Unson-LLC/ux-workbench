// 案件の状態。画面を持たず、案件（case.json）と UX Stack の定義から計算する。
import { plan, propagate, providersOf, columnsOf } from "./plan.js";
import { coverageCheck, showCheck, isObject } from "./checks.js";
import { DECISIONS_SCHEMA, DECISION_PARTS, indexCase, restoreDecisions, skipped, picked, decisionsToText, byteLength } from "../engine/model.js";

export const WORKBENCH_SCHEMA = "uxw.case/2", WORK_SCHEMA = "uxw.work/1", RESULT_SCHEMA = "uxw.result/1";
export const MAX_WORK_BYTES = 2 * 1024 * 1024;
// Stale は書かない。入力の版から計算する
const STATES = ["Verified", "Valid", "Hypothesis", "Unknown"], MAKERS = ["human", "ai", "tool"], VERDICTS = ["proved", "read", "wrong"];
export const clone = v => JSON.parse(JSON.stringify(v));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** 定義から、画面が使う索引を作る。知らない名前も、定義にあれば必ず出る。 */
export function readStack({ stack, labels, contracts = {}, shapes = {}, version = "" }) {
  const provider = providersOf(stack), columns = columnsOf(stack), keys = Object.keys(columns);
  const name = k => labels.outputs[k] ?? (k in provider ? stack.skills[provider[k]].description.split(/[。、]/)[0].slice(0, 12) : k);
  return { stack, labels, contracts, shapes, version, provider, columns, keys, name, made: k => k in provider, skill: k => stack.skills[provider[k]] ?? null };
}

export const latest = (c, k) => c.artifacts[k]?.versions.at(-1) ?? null;

/* ───── 画面案（board.json）と、その判断 ───── */
const boards = new WeakMap();
export function boardIndex(c) { if (!c.board) return null; if (!boards.has(c.board)) boards.set(c.board, indexCase(c.board)); return boards.get(c.board); }
/** 画面案への判断を、uxw.decisions/1 の形で返す。案が変わって相手が無くなった判断は入らない。 */
export function decisionsOf(c, content = latest(c, "decisions")?.content) {
  return c.board && content?.view === "decisions" ? restoreDecisions(boardIndex(c), content.choices).decisions : null;
}
export function openQuestions(c, content) {
  const d = decisionsOf(c, content ?? null);
  return d ? c.board.questions.filter(q => !skipped(q, boardIndex(c), d) && !picked(d, q.id)) : [];
}

/** 入力にした版が、いまの版と違うもの。 */
export const movedInputs = (c, k) => Object.entries(latest(c, k)?.inputs ?? {}).filter(([a, v]) => (latest(c, a)?.v ?? 0) !== v).map(([a, v]) => ({ key: a, used: v, now: latest(c, a)?.v ?? null }));

/** plan.py に渡す形。使える物だけを valid に、旧版が使えない物を changed に置く。 */
export function plannerInput(c) {
  const keys = Object.keys(c.artifacts).filter(k => latest(c, k)), valid = [], changed = [], depends = {};
  for (const k of keys) {
    const cur = latest(c, k);
    if (cur.inputs) depends[k] = Object.keys(cur.inputs);
    if (cur.rejected || movedInputs(c, k).length) changed.push(k);
    if (["Verified", "Valid"].includes(cur.state) && !cur.rejected && !openQuestions(c, cur.content).length) valid.push(k);
  }
  return { routes: c.routes, valid, changed, depends, extra: c.extra ?? {} };
}

export function neededBy(S, c) {
  const all = plan(S.stack, { routes: c.routes, extra: c.extra ?? {} });
  return new Set([...all.candidate_order.map(n => S.stack.skills[n.slice(3)].output), ...all.missing]);
}

/** 1つを変えたときに、作り直しになる物。盤面の左から順に返す。needed は、いまの経路で使う物。 */
export function impactOf(S, c, key) {
  const { depends } = plannerInput(c), have = Object.keys(c.artifacts).filter(k => latest(c, k));
  const now = staleSet(S, c), then = propagate(S.stack, { have, changed: [key], depends }), needed = neededBy(S, c);
  return S.keys.filter(k => k !== key && then.has(k) && latest(c, k)).sort((a, b) => S.columns[a] - S.columns[b]).map(k => ({ key: k, already: now.has(k), needed: needed.has(k) }));
}
export function staleSet(S, c) {
  const { changed, depends } = plannerInput(c);
  return propagate(S.stack, { have: Object.keys(c.artifacts).filter(k => latest(c, k)), changed, depends });
}

/** 標準では要るのに、入力に使っていない物。 */
export function skippedInputs(S, c, k) {
  const cur = latest(c, k), light = c.routes.map(r => S.stack.playbooks[r]?.light).find(Boolean);
  if (!cur?.inputs || !S.made(k)) return [];
  return [...S.skill(k).requires, ...(c.extra?.[k] ?? [])].filter(a => !(a in cur.inputs) && !((light?.replace[a]) in cur.inputs));
}

/** 画面が見るすべて。 */
export function review(S, c) {
  const input = plannerInput(c), result = plan(S.stack, input), stale = staleSet(S, c), needed = neededBy(S, c), usable = new Set(input.valid.filter(k => !stale.has(k)));
  const checks = runChecks(c), info = {};
  for (const k of new Set([...S.keys, ...Object.keys(c.artifacts)])) {
    const cur = latest(c, k), moved = cur ? movedInputs(c, k) : [], undecided = openQuestions(c, cur?.content).length;
    const state = !cur ? "Unknown" : stale.has(k) ? "Stale" : undecided ? "Unknown" : cur.state;
    info[k] = { key: k, cur, state, moved, needed: needed.has(k), gaps: checks.gaps[k] ?? [], undecided };
  }
  // 候補の順。人が渡す物は、使う側の直前に入れる
  const order = result.candidate_order.map(n => S.stack.skills[n.slice(3)].output), steps = [], seen = new Set();
  const step = k => {
    if (seen.has(k)) return; seen.add(k);
    const light = c.routes.map(r => S.stack.playbooks[r]?.light).find(Boolean), i = info[k];
    const needs = S.made(k) ? [...S.skill(k).requires, ...(c.extra?.[k] ?? [])].map(a => light && !usable.has(a) && usable.has(light.replace[a]) ? light.replace[a] : a) : [];
    needs.forEach(a => { if (result.missing.includes(a)) step(a); });
    const waits = needs.filter(a => !usable.has(a)), missed = i.cur ? skippedInputs(S, c, k) : [];
    const act = !S.made(k) ? (i.undecided ? "decide" : i.state === "Stale" ? "recheck" : "give") : i.state === "Stale" ? "remake" : !i.cur ? "make" : i.cur.state === "Hypothesis" && !missed.length ? "confirm" : "remake";
    steps.push({ key: k, act, who: ["confirm", "give", "decide", "recheck"].includes(act) ? "human" : "ai", waits, ready: !waits.length, skipped: missed });
  };
  order.forEach(step); result.missing.forEach(step);
  steps.forEach(s => { info[s.key].step = s; });
  const ready = steps.filter(s => s.ready);
  return { input, result, info, needed, steps, next: ready[0] ?? null, mine: ready.filter(s => s.who === "human"), ais: ready.filter(s => s.who === "ai"), checks, usable, stale };
}

/* ───── 照合表。成果物の中身をそのまま集めるので、二重に書かない ───── */
const contentOf = (c, k) => latest(c, k)?.content ?? {};
export function coverageSheet(c) {
  const e = contentOf(c, "experience"), o = contentOf(c, "objects"), f = contentOf(c, "flow"), made = ["mock", "prototype"].map(k => contentOf(c, k)).find(x => x.fixed_values);
  return {
    story_map: { stories: e.stories ?? [], stage_none_reasons: e.stage_none_reasons ?? {} }, objects: o.objects ?? [], flows: f.flows ?? [],
    edge_cases: f.edge_cases ?? {}, reference_check: f.reference_check ?? {}, ...(made ? { fixed_values: made.fixed_values } : {})
  };
}
export function showSheet(c, linked) {
  const d = contentOf(c, "decisions").ledger ?? {}, content = contentOf(c, "content").rows ?? [];
  return { sources: d.sources ?? [], decisions: d.decisions ?? [], ...(d.no_decisions_reason ? { no_decisions_reason: d.no_decisions_reason } : {}), content, name: d.name ?? {}, ...(linked ? { coverage: "coverage.json" } : { coverage_none_reason: "" }) };
}
export function runChecks(c) {
  const built = !!latest(c, "mock"), hasMap = ["experience", "objects", "flow"].every(k => latest(c, k));
  const coverage = hasMap ? coverageCheck(coverageSheet(c), built) : null, show = built ? showCheck(showSheet(c, hasMap), () => coverageSheet(c)) : null;
  const all = [...(coverage?.items ?? []).map(e => ({ ...e, from: "coverage_check" })), ...(show?.items ?? []).filter(e => !e.nested && (hasMap || e.at.part !== "coverage")).map(e => ({ ...e, from: "show_check" }))];
  const gaps = {};
  all.forEach(e => (gaps[e.at.artifact] ??= []).push(e));
  return { coverage, show, all, gaps };
}

/* ───── 変更。どれも案件を書き換える。by は、だれがしたか ───── */
const today = () => new Date().toLocaleDateString("sv-SE");
const usedBy = (c, k, v) => Object.keys(c.artifacts).some(x => c.artifacts[x].versions.some(y => y.inputs?.[k] === v));

export function addVersion(S, c, key, { content, by, state, basis = [], overturn = [], open = [], check = "", inputs }) {
  const own = c.artifacts[key] ??= { versions: [] }, v = (own.versions.at(-1)?.v ?? 0) + 1;
  // 入力の版は、何も言われなければ、いまある物を使ったとみなす
  const needs = S.made(key) ? [...S.skill(key).requires, ...(c.extra?.[key] ?? [])] : Object.keys(own.versions.at(-1)?.inputs ?? {});
  const used = inputs ?? Object.fromEntries(needs.filter(a => latest(c, a)).map(a => [a, latest(c, a).v]));
  own.versions.push({ v, at: today(), by, state: STATES.includes(state) ? state : "Hypothesis", content, inputs: used, basis, overturn, open, check });
  return v;
}
export function judge(c, key, verdict, why, by) {
  const cur = latest(c, key);
  if (verdict === "wrong") cur.rejected = true; else { cur.state = verdict === "proved" ? "Verified" : "Valid"; delete cur.rejected; }
  cur.verdict = { verdict, why, at: today(), by };
}
/** 上流が変わっても、このまま使えると判断した。入力の版だけを新しくする。 */
export function keepAsIs(c, key) {
  const cur = latest(c, key);
  cur.inputs = Object.fromEntries(Object.keys(cur.inputs ?? {}).map(a => [a, latest(c, a)?.v ?? 0]));
  delete cur.rejected;
}
export const emptyChoices = () => Object.fromEntries(DECISION_PARTS.map(p => [p, {}]));
/** 決定を変える。下流がいまの版を使っていれば、新しい版にする。 */
export function reviseDecisions(S, c, edit, by) {
  const cur = latest(c, "decisions"), next = clone(cur.content);
  next.choices = { ...emptyChoices(), ...next.choices };
  edit(next.choices);
  if (usedBy(c, "decisions", cur.v)) addVersion(S, c, "decisions", { content: next, by, state: "Verified", basis: cur.basis, overturn: cur.overturn, open: cur.open, check: "人が選んだ", inputs: Object.fromEntries(Object.keys(cur.inputs ?? {}).map(a => [a, latest(c, a)?.v ?? 0])) });
  else Object.assign(cur, { content: next, by, state: "Verified" });
}
/** 決定そのものは変えずに、案へのメモや依頼を残す。下流は古くならない。 */
export function noteDecisions(c, edit) { const { content } = latest(c, "decisions"); content.choices = { ...emptyChoices(), ...content.choices }; edit(content.choices); }
/** 人が一部だけを直す。下流が使っていれば新しい版にし、入力の版と状態は引き継ぐ。 */
export function revise(S, c, key, edit, { state, said, by }) {
  const cur = latest(c, key), next = clone(cur.content);
  edit(next);
  if (usedBy(c, key, cur.v)) addVersion(S, c, key, { content: next, by, state: state ?? cur.state, basis: [...cur.basis, said], overturn: cur.overturn, open: cur.open, check: said, inputs: clone(cur.inputs ?? {}) });
  else { cur.content = next; cur.state = state ?? cur.state; cur.basis = [...cur.basis, said]; }
}
/** 案を選ぶ。もう一度選ぶと、未決に戻る。 */
export const pickOption = (question, option) => choices => {
  if (choices.pick[question] === option) delete choices.pick[question]; else { choices.pick[question] = option; delete choices.no[`${question}.${option}`]; }
};

/* ───── AIとの受け渡し ───── */
const plainText = v => typeof v === "string" ? v : JSON.stringify(v, null, 1);
/** 次の能力への依頼文。能力の手順は、UX Stack の定義の文をそのまま使う。 */
export function requestText(S, c, r, key) {
  const n = S.name, skill = S.provider[key], contract = S.contracts[skill], info = r.info[key], cur = info.cur;
  if (!skill) return "";
  const needs = [...S.skill(key).requires, ...(c.extra?.[key] ?? [])], lines = [];
  lines.push(`# ${c.title}：「${n(key)}」を${cur ? "作り直して" : "作って"}ください`, "", `使う能力: ux-${skill}（${contract?.title?.replace(/^ux-\S+（|）$/g, "") ?? ""}）`, `経路: ${c.routes.map(x => S.stack.playbooks[x].intent).join("、")}`, "", "## 手順（UX Stack の定義）", contract?.body ?? S.skill(key).description, "");
  lines.push("## 入力");
  for (const a of needs) { const i = r.info[a]; lines.push(i.cur ? `- ${n(a)}（${a}）第${i.cur.v}版・${S.labels.states[i.state]}・${i.cur.by.name}` : `- ${n(a)}（${a}）: 無い`); }
  if (!needs.length) lines.push("- 記録、いまの画面、聞き取りなどの一次資料。どれを見たかを出どころに書く");
  const lacks = needs.filter(a => !r.usable.has(a));
  lines.push("", "## 足りないもの");
  lines.push(...(lacks.length ? lacks.map(a => `- ${n(a)}: ${r.info[a].cur ? S.labels.states[r.info[a].state] + "。確かな物として扱わない" : "無い。想像で埋めず、missing として返す"}`) : ["- 入力はそろっている"]));
  (cur?.open ?? []).forEach(x => lines.push(`- 前の版で分からなかったこと: ${x}`));
  if (info.gaps.length) { lines.push("", `## いまの抜け ${info.gaps.length}件`); info.gaps.forEach(g => lines.push(`- ${g.at.label ? g.at.label + " — " : ""}${g.text}`)); }
  if (info.moved.length) lines.push("", "## 作り直しの理由", ...info.moved.map(m => `- ${n(m.key)}が、第${m.used}版から第${m.now ?? "–"}版に変わった`));
  if (cur?.verdict?.why) lines.push("", "## 人の判断", `- ${{ wrong: "違う", read: "合っている", proved: "実物で確かめた" }[cur.verdict.verdict]}: ${cur.verdict.why}`);
  if (c.memo[key]) lines.push("", "## 人のメモ", `- ${c.memo[key]}`);
  lines.push("", "## 完了条件", `- ${S.skill(key).description}`, "- 対象、根拠、使った入力の版、分からないこと、結論を覆す条件を添える", "- 材料に無い事実、数字、利用者の声を書かない。無い所は空欄（null）のまま返す", "- 自分で照らしただけの物を「確かめた」と書かない");
  lines.push("", "## 返し方", "次の形の JSON を1つ返す。文章で返すときは Markdown だけでもよい。", "```json", JSON.stringify({ schema: RESULT_SCHEMA, artifact: key, content: S.shapes[key] ?? { view: "markdown", text: "（中身）" }, basis: ["根拠"], inputs: Object.fromEntries(needs.filter(a => r.info[a].cur).map(a => [a, r.info[a].cur.v])), overturn: ["結論を覆す条件"], open: ["分からないこと"] }, null, 1), "```");
  // 手順が、1つ前の成果まで見ることがある（流れは、体験と対象の全件を突き合わせる）
  const behind = [...new Set(needs.flatMap(a => S.made(a) ? S.skill(a).requires : []))].filter(a => !needs.includes(a) && r.info[a].cur), d = decisionsOf(c);
  if (cur || needs.some(a => r.info[a].cur)) lines.push("", "## 入力の中身");
  for (const [list, mark] of [[needs, ""], [behind, "（入力のもと）"]]) for (const a of list) if (r.info[a].cur) {
    const { v, content } = r.info[a].cur, { choices, ...rest } = content;
    lines.push(`### ${n(a)} 第${v}版${mark}`, plainText(rest), "");
    if (a === "decisions" && d) lines.push(decisionsToText(boardIndex(c), d).replace(/^#/gm, "####"));
  }
  if (cur) lines.push(`### 作り直す前の${n(key)} 第${cur.v}版`, plainText(cur.content));
  return lines.join("\n").trimEnd() + "\n";
}

/** 戻った文を読む。AIが「確かめた」と言っても、状態は受け取らない。 */
export function readResult(S, text, fallbackKey) {
  const raw = text.trim(), fenced = /```(?:json)?\s*\n([\s\S]*?)\n```/.exec(raw);
  if (!raw) return { error: "中身が空です" };
  let data = null;
  for (const t of [raw, fenced?.[1]]) if (t && /^[[{]/.test(t.trim())) try { data = JSON.parse(t); break; } catch { /* 次を試す */ }
  if (!data && /^\s*\{/.test(raw)) return { error: "JSON として読めません" };
  if (!isObject(data) || !("artifact" in data || "content" in data || "view" in data)) return { key: fallbackKey, content: data ? { view: "json", data } : { view: "markdown", text: raw } };
  const key = data.artifact ?? fallbackKey, body = "content" in data ? data.content : data;
  if (!S.keys.includes(key)) return { error: `「${String(key).slice(0, 40)}」は、UX Stack の成果にありません` };
  const strings = v => Array.isArray(v) ? v.filter(x => typeof x === "string") : [];
  const inputs = isObject(data.inputs) ? Object.fromEntries(Object.entries(data.inputs).filter(([k, v]) => S.keys.includes(k) && Number.isInteger(v))) : undefined;
  return { key, content: isObject(body) ? typeof body.view === "string" ? body : { view: "json", data: body } : { view: "markdown", text: String(body ?? "") }, basis: strings(data.basis), overturn: strings(data.overturn), open: strings(data.open), inputs };
}

/* ───── 形の検査 ───── */
/** 成果物の一覧を検査し、直すべき点を文で返す。組み立て、読み戻し、埋め込み先が同じ物を使う。 */
export function checkArtifacts(S, artifacts) {
  const errors = [], fail = (at, text) => errors.push(`artifacts.${at}: ${text}`), isText = v => typeof v === "string";
  if (!isObject(artifacts)) return ["artifacts: オブジェクトが要ります"];
  for (const [k, a] of Object.entries(artifacts)) {
    const key = k.slice(0, 40);
    if (!S.keys.includes(k)) { fail(key, `UX Stack の成果にありません（使えるのは ${S.keys.join("、")}）`); continue; }
    if (!Array.isArray(a?.versions) || !a.versions.length) { fail(key, "versions（版の一覧）が1つ以上要ります"); continue; }
    let before = 0;
    a.versions.forEach((v, i) => {
      const at = `${key}.versions[${i}]`;
      if (!isObject(v)) return fail(at, "オブジェクトが要ります");
      for (const x of Object.keys(v)) if (!["v", "at", "by", "state", "content", "inputs", "basis", "overturn", "open", "check", "verdict", "rejected"].includes(x)) fail(at, `知らない項目 ${x.slice(0, 40)} があります`);
      if (!Number.isInteger(v.v) || v.v <= before) fail(`${at}.v`, "前の版より大きい整数にしてください"); else before = v.v;
      if (!isText(v.at) || !/^\d{4}-\d{2}-\d{2}$/.test(v.at)) fail(`${at}.at`, "YYYY-MM-DD にしてください");
      const who = (b, where) => { if (!isObject(b) || !MAKERS.includes(b.kind) || !isText(b.name) || !b.name) fail(where, `kind（${MAKERS.join(" / ")}）と name が要ります`); };
      who(v.by, `${at}.by`);
      if (!STATES.includes(v.state)) fail(`${at}.state`, v.state === "Stale" ? "Stale は書かず、inputs の版から計算させてください" : `${STATES.join(" / ")} のどれかにしてください`);
      if (!isObject(v.content) || !isText(v.content.view)) fail(`${at}.content`, "view のあるオブジェクトが要ります");
      if (v.inputs !== undefined && !(isObject(v.inputs) && Object.entries(v.inputs).every(([x, n]) => S.keys.includes(x) && Number.isInteger(n) && n >= 0))) fail(`${at}.inputs`, "成果の名前と、使った版の番号にしてください");
      for (const x of ["basis", "overturn", "open"]) if (v[x] !== undefined && !(Array.isArray(v[x]) && v[x].every(isText))) fail(`${at}.${x}`, "文字列の一覧にしてください");
      if (v.check !== undefined && !isText(v.check)) fail(`${at}.check`, "文字列にしてください");
      if (v.rejected !== undefined && typeof v.rejected !== "boolean") fail(`${at}.rejected`, "true か false にしてください");
      if (v.verdict !== undefined) {
        if (!isObject(v.verdict) || !VERDICTS.includes(v.verdict.verdict) || !isText(v.verdict.why) || !isText(v.verdict.at)) fail(`${at}.verdict`, `verdict（${VERDICTS.join(" / ")}）、why、at、by が要ります`);
        else { who(v.verdict.by, `${at}.verdict.by`); if (v.verdict.by?.kind !== "human") fail(`${at}.verdict`, "判断できるのは人だけです"); }
      }
      if (v.state === "Verified" && v.by?.kind !== "human" && v.verdict?.verdict !== "proved") fail(`${at}.state`, "人が実物で確かめるまで、Verified にできません");
    });
  }
  return errors;
}
/** 省ける項目を埋める。検査を通った物にだけ使う。 */
export function fillArtifacts(artifacts) {
  for (const a of Object.values(artifacts)) for (const v of a.versions) { v.inputs ??= {}; v.check ??= ""; for (const x of ["basis", "overturn", "open"]) v[x] ??= []; }
  return artifacts;
}

/* ───── 作業（uxw.work/1）。組み立てた案件からの違いだけを、保存し、書き出し、読み戻す ───── */
function fingerprint(v) { let h = 0x811c9dc5; for (const ch of JSON.stringify(v ?? null)) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193) >>> 0; return h.toString(16).padStart(8, "0"); }

export function workOf(base, c) {
  const changed = Object.keys(c.artifacts).filter(k => !same(c.artifacts[k], base.artifacts[k]));
  return {
    schema: WORK_SCHEMA, caseId: base.id, caseVersion: base.version, ...(same(c.routes, base.routes) ? {} : { routes: c.routes }),
    artifacts: Object.fromEntries(changed.map(k => [k, c.artifacts[k]])), from: Object.fromEntries(changed.map(k => [k, fingerprint(base.artifacts[k])])), memo: c.memo
  };
}

export function checkWork(S, value, { caseId } = {}) {
  const errors = [];
  if (!isObject(value)) return { ok: false, errors: ["作業がオブジェクトではありません"] };
  let bytes = Infinity; try { bytes = byteLength(value); } catch { /* 循環参照など */ }
  if (bytes > MAX_WORK_BYTES) return { ok: false, errors: ["作業がJSONで2MBを超えています"] };
  if (value.schema !== WORK_SCHEMA) errors.push(`schema が ${WORK_SCHEMA} ではありません`);
  if (typeof value.caseId !== "string" || (caseId !== undefined && value.caseId !== caseId)) errors.push("caseId が違います");
  if (typeof value.caseVersion !== "string") errors.push("caseVersion が文字列ではありません");
  for (const k of Object.keys(value)) if (!["schema", "caseId", "caseVersion", "routes", "artifacts", "from", "memo"].includes(k)) errors.push("知らない項目があります: " + k.slice(0, 40));
  if (value.routes !== undefined && !(Array.isArray(value.routes) && value.routes.length && value.routes.every(r => typeof r === "string" && Object.hasOwn(S.stack.playbooks, r)))) errors.push("routes に、知らない経路があります");
  for (const part of ["from", "memo"]) if (!isObject(value[part]) || !Object.values(value[part]).every(v => typeof v === "string")) errors.push(`${part} が、文字列だけのオブジェクトではありません`);
  errors.push(...checkArtifacts(S, value.artifacts));
  return { ok: !errors.length, errors };
}

/**
 * 保存されていた作業を、いまの案件に重ねる。案件の側が新しくなっていたら、その成果物は案件の物を使う。
 * left は、重ねられずに外した物。0.1 の判断（uxw.decisions/1）も受け取る。
 */
export function applyWork(S, base, saved, by = { kind: "human", name: "あなた" }) {
  const c = clone(base);
  if (saved?.schema === DECISIONS_SCHEMA) {
    if (!c.board || !latest(c, "decisions")) return { case: c, left: null, error: "この案件には画面案がないので、0.1 の判断を入れられません" };
    if (saved.caseId !== c.board.id && saved.caseId !== c.id) return { case: c, left: null, error: "別の案件の判断です" };
    const { decisions, dropped } = restoreDecisions(boardIndex(c), saved), choices = Object.fromEntries(DECISION_PARTS.map(p => [p, decisions[p]]));
    if (!same(choices, { ...emptyChoices(), ...latest(c, "decisions").content.choices })) reviseDecisions(S, c, x => Object.assign(x, choices), by);
    return { case: c, left: null, dropped };
  }
  const { ok, errors } = checkWork(S, saved, { caseId: base.id });
  if (!ok) return { case: c, left: null, error: errors[0] };
  const left = {}, copy = clone(saved);
  fillArtifacts(copy.artifacts);
  const has = (list, x, judged) => list.some(y => y.v === x.v && same(y.content, x.content) && (!judged || same(y.verdict, x.verdict) && y.state === x.state));
  for (const [k, a] of Object.entries(copy.artifacts)) {
    const own = base.artifacts[k];
    if (!own || copy.from[k] === fingerprint(own) || own.versions.every(v => has(a.versions, v))) c.artifacts[k] = a;
    else if (!a.versions.every(v => has(own.versions, v, true))) left[k] = a;
  }
  if (copy.routes) c.routes = copy.routes;
  c.memo = copy.memo;
  return { case: c, left: Object.keys(left).length ? left : null };
}

/** 2つの版の違い。並びの中は、名前や番号で突き合わせる。 */
export function compareContent(a, b) {
  const out = [], idOf = x => isObject(x) ? x.id ?? x.name ?? x.title ?? x.act ?? x.work ?? x.when ?? x.kind ?? x.asset ?? null : null;
  const word = v => v === null || v === undefined ? "空欄" : typeof v === "string" ? v : typeof v === "object" ? (idOf(v) ?? JSON.stringify(v).slice(0, 80)) : String(v);
  const title = x => isObject(x) ? x.title ?? x.text ?? x.name ?? x.act ?? x.caption ?? idOf(x) : x;
  (function walk(x, y, path) {
    if (JSON.stringify(x) === JSON.stringify(y)) return;
    if (Array.isArray(x) && Array.isArray(y)) {
      if ([...x, ...y].some(v => idOf(v) !== null)) {
        const left = new Map(x.map((v, i) => [idOf(v) ?? i, v])), right = new Map(y.map((v, i) => [idOf(v) ?? i, v]));
        for (const [id, v] of left) right.has(id) ? walk(v, right.get(id), [...path, title(v)]) : out.push({ kind: "gone", path, text: word(title(v)) });
        for (const [id, v] of right) if (!left.has(id)) out.push({ kind: "new", path, text: word(title(v)) });
      } else {
        x.filter(v => !y.includes(v)).forEach(v => out.push({ kind: "gone", path, text: word(v) }));
        y.filter(v => !x.includes(v)).forEach(v => out.push({ kind: "new", path, text: word(v) }));
      }
    } else if (isObject(x) && isObject(y)) for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[k], y[k], [...path, k]);
    else if (typeof x === "string" && typeof y === "string" && (x + y).includes("\n")) {
      const p = x.split("\n"), q = y.split("\n");
      p.filter(l => l.trim() && !q.includes(l)).forEach(l => out.push({ kind: "gone", path, text: l }));
      q.filter(l => l.trim() && !p.includes(l)).forEach(l => out.push({ kind: "new", path, text: l }));
    } else out.push({ kind: "changed", path, from: word(x), text: word(y) });
  })(a, b, []);
  return out;
}
