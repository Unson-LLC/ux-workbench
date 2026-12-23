// coverage_check.py と show_check.py の移植。文は元と同じに保ち、どこの抜けか（at）を足す。
// at: { artifact, ...場所 }。画面が、その場所に印を付けるために使う。

export const STAGES = { onboarding: "初回導入・開始前", daily: "日常運用", exception: "割込み・例外対応", handover: "引継ぎ・権限移譲", exit: "終了・解約・アーカイブ" };
export const LIFECYCLE_OPS = { create: "作成", read: "閲覧・検索", update: "編集・更新", suspend: "停止・保留", cancel: "取消・やり直し", resume: "再開", archive: "終了・アーカイブ", export: "出力・引継ぎ" };
export const EDGE_CASES = { empty_state: "初回・空状態", unauthorized: "権限不足", interrupted: "通信断・途中離脱", cancel_undo: "取消・戻し", conflict: "重複・競合" };
const SLICES = ["mvp", "later", "out"], OP_STATUS = ["mvp", "later", "na"], SYSTEM = "システム";
const NOT_LISTED = "固定で書いた値の洗い出し（fixed_values）がまだ。0 件だったなら values を空の一覧にする";

const isText = v => typeof v === "string" && v.trim() !== "";
export const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
const textList = v => Array.isArray(v) && v.every(isText);
const rowsOf = v => Array.isArray(v) ? v.map(r => isObject(r) ? r : {}) : [];
const objectOf = v => isObject(v) ? v : {};
const pyText = s => { const q = s.includes("'") && !s.includes('"') ? '"' : "'"; return q + s.replace(/\\/g, "\\\\").replaceAll(q, "\\" + q) + q; };
// Python が文に埋めるときの書き方
const repr = v => typeof v === "string" ? pyText(v) : py(v);
const py = v => v === null || v === undefined ? "None" : v === true ? "True" : v === false ? "False"
  : Array.isArray(v) ? `[${v.map(repr).join(", ")}]` : isObject(v) ? `{${Object.entries(v).map(([k, x]) => `${pyText(k)}: ${repr(x)}`).join(", ")}}` : String(v);
const truthy = v => !(v === null || v === undefined || v === false || v === 0 || v === "" || (Array.isArray(v) && !v.length) || (isObject(v) && !Object.keys(v).length));
const oneWay = (row, setting) => setting.some(k => k in row) !== ("fixed_reason" in row);

function decided(row, label, roles, at) {
  if (!oneWay(row, ["set_by", "where"])) return [{ text: `${label}: 誰がどこで決めるか（set_by と where）か、固定の理由（fixed_reason）の、どちらか一方を書く`, at }];
  if ("fixed_reason" in row) return isText(row.fixed_reason) ? [] : [{ text: `${label}: 固定の理由（fixed_reason）が空`, at }];
  const errors = [];
  if (!textList(row.set_by) || !row.set_by.length) errors.push({ text: `${label}: 決める人（set_by）がない。役割の一覧で書く`, at });
  else if (roles) for (const r of row.set_by) if (!roles.has(r)) errors.push({ text: `${label}: 決める人（set_by）の「${r}」が、ストーリーにも操作の役割にもない`, at });
  if (!isText(row.where)) errors.push({ text: `${label}: 決める場所（where）がない`, at });
  return errors;
}

/** attrs は {object, name} の一覧。照合表が無いとき（null）は、値ごとに set_by と where を直接書く。 */
function fixedValues(given, attrs, artifact) {
  if (given === null || given === undefined) return [{ text: NOT_LISTED, at: { artifact, part: "fixed" } }];
  const fv = objectOf(given), errors = [], push = (text, at = {}) => errors.push({ text, at: { artifact, part: "fixed", ...at } });
  if (!isText(fv.ref)) push("fixed_values: 洗い出した試作の場所と版（ref）がない");
  if (!Array.isArray(fv.values)) push("fixed_values: 洗い出した値の一覧（values）がない。0 件なら空の一覧にする");
  rowsOf(fv.values).forEach((v, i) => {
    const { value } = v, known = isText(value) || typeof value === "number" || typeof value === "boolean";
    const label = known ? `固定値「${typeof value === "string" ? value : JSON.stringify(value)}」` : `固定値 ${i + 1}`, at = { artifact, part: "fixed", index: i };
    if (!known || !isText(v.found_in)) push(`${label}: 値（value）か見つけた場所（found_in）がない`, { index: i });
    const extra = (attrs === null ? ["attribute"] : ["set_by", "where"]).filter(k => k in v);
    if (extra.length) push(`${label}: ${extra.join("・")} はここに書かない。` + (attrs === null ? "網羅の照合表が無いので、set_by と where を書く" : "決める人と場所は、objects の項目に書く"), { index: i });
    else if (attrs === null || ("fixed_reason" in v && !("attribute" in v))) errors.push(...decided(v, label, null, at));
    else if (!oneWay(v, ["attribute"])) push(`${label}: 設定する項目（attribute）か、固定の理由（fixed_reason）の、どちらか一方を書く`, { index: i });
    else {
      const hits = attrs.filter(a => `${a.object}.${a.name}` === v.attribute);
      if (!hits.length) push(`${label}: objects にない項目 ${py(v.attribute)} を参照している`, { index: i });
      else if (hits.length > 1) push(`${label}: 項目 ${v.attribute} があいまい（${hits.length} 通りに読める）。対象か項目の名前を変える`, { index: i });
    }
  });
  return errors;
}

const finish = (items, rest) => ({ ok: !items.length, errors: items.map(e => e.text), items, ...rest });

export function coverageCheck(spec, built = false) {
  if (!isObject(spec)) return finish([{ text: "網羅照合表の形が違う（JSON のオブジェクトにする）", at: { artifact: "flow" } }], { not_checked: [], summary: {} });
  const items = [], notChecked = [];
  let deferred = 0;
  const add = (artifact, text, at = {}) => items.push({ text, at: { artifact, ...at } });

  // 1. ストーリーマップ（役割 × 時期）
  const map = objectOf(spec.story_map), notes = objectOf(map.stage_none_reasons), stories = rowsOf(map.stories);
  if (!stories.length) add("experience", "story_map.stories が 1 件もない");
  const storyIds = [], mvpStories = new Set(), stagesSeen = new Set(), titleOf = {};
  stories.forEach((s, i) => {
    const id = s.id, label = isText(s.title) ? s.title : `ストーリー ${i + 1}`, at = { story: id ?? null, index: i, label };
    if (!isText(id)) add("experience", `${label}: ストーリー ID（id）がない`, at); else { storyIds.push(id); titleOf[id] ??= label; }
    if (!isText(s.role) || !isText(s.title)) add("experience", `${label}: 役割（role）かタイトル（title）がない`, at);
    if (!isText(s.stage) || !(s.stage in STAGES)) add("experience", `${label}: 時期（stage）が許可値（${Object.keys(STAGES).join("/")}）にない`, at); else stagesSeen.add(s.stage);
    if (!SLICES.includes(s.slice)) add("experience", `${label}: スライス（slice: mvp / later / out）が未定義`, at);
    else if (s.slice === "mvp") { if (isText(id)) mvpStories.add(id); }
    else { if (!isText(s.reason)) add("experience", `${label}: ${s.slice} にした理由（reason）がない`, at); deferred++; }
  });
  if (new Set(storyIds).size !== storyIds.length) add("experience", "story_map.stories の id が重複している");
  const allStories = new Set(storyIds);
  for (const [key, label] of Object.entries(STAGES)) if (!stagesSeen.has(key) && !isText(notes[key])) add("experience", `ストーリーマップの時期「${label}（${key}）」が空。該当なしなら stage_none_reasons.${key} に理由を書く`, { stage: key, label });

  // 2. 対象 × 8操作 × 役割
  const objects = rowsOf(spec.objects);
  if (!objects.length) add("objects", "objects（OOUX 対象一覧）が 1 件もない");
  const names = [], mvpOps = new Set(), allOps = new Set(), attrs = [], roles = new Set([SYSTEM]);
  stories.forEach(s => isText(s.role) && roles.add(s.role));
  objects.forEach(o => Object.entries(objectOf(o.operations)).forEach(([k, c]) => { if (k in LIFECYCLE_OPS && isObject(c) && textList(c.roles)) c.roles.forEach(r => roles.add(r)); }));
  objects.forEach((o, i) => {
    if (!isText(o.name)) return add("objects", `オブジェクト ${i + 1}: 名前（name）がない`);
    const name = o.name, own = rowsOf(o.attributes), ops = objectOf(o.operations);
    names.push(name);
    if (!own.length) add("objects", `${name}: 項目（attributes）が 1 件もない`, { object: name, label: name });
    own.forEach((a, j) => {
      if (!isText(a.name)) return add("objects", `${name} の項目 ${j + 1}: 名前（name）がない`, { object: name });
      const at = { artifact: "objects", object: name, attribute: a.name, label: `${name}の「${a.name}」` };
      if (attrs.some(x => x.object === name && x.name === a.name)) items.push({ text: `${name}.${a.name}: 項目の名前が重複している`, at });
      else attrs.push({ object: name, name: a.name });
      items.push(...decided(a, `${name}.${a.name}`, roles, at));
    });
    for (const [key, label] of Object.entries(LIFECYCLE_OPS)) {
      const id = `${name}.${key}`, cell = ops[key], at = { object: name, op: key, label: `${name}の「${label}」` };
      allOps.add(id);
      if (!isObject(cell)) { add("objects", `${name} の操作「${label}（${key}）」が未定義（空欄禁止）`, at); continue; }
      if (!OP_STATUS.includes(cell.status)) add("objects", `${id}: status（mvp / later / na）が未定義`, at);
      else if (cell.status === "mvp") { if (!textList(cell.roles) || !cell.roles.length) add("objects", `${id}: mvp 操作に実行ロール（roles）がない`, at); mvpOps.add(id); }
      else { if (!isText(cell.reason)) add("objects", `${id}: ${cell.status} にした理由（reason）がない`, at); deferred++; }
    }
  });
  if (new Set(names).size !== names.length) add("objects", "objects の name が重複している");

  // 2b. 試作に固定で書いた値
  const fv = spec.fixed_values;
  if (!("fixed_values" in spec) && !built) notChecked.push(NOT_LISTED); else items.push(...fixedValues(fv, attrs, "mock"));
  const fixedCount = isObject(fv) && Array.isArray(fv.values) ? fv.values.length : null;

  // 3. 流れと突き合わせる
  const flows = rowsOf(spec.flows), flowIds = [], seenStories = new Set(), seenOps = new Set();
  if (!flows.length) add("flow", "flows（ユーザーフロー一覧）が 1 件もない");
  flows.forEach((f, i) => {
    const label = isText(f.title) ? f.title : `フロー ${i + 1}`, at = { flow: f.id ?? null, label };
    if (!isText(f.id) || !isText(f.title)) add("flow", `${label}: id または title がない`, at); else flowIds.push(f.id);
    if (!textList(f.covers_stories)) add("flow", `${label}: covers_stories は空でない文字列配列にする`, at);
    else for (const id of f.covers_stories) { if (!allStories.has(id)) add("flow", `${label}: 存在しないストーリー ${id} を参照している`, at); seenStories.add(id); }
    if (!textList(f.covers_ops)) add("flow", `${label}: covers_ops は文字列配列にする`, at);
    else for (const id of f.covers_ops) { if (!allOps.has(id)) add("flow", `${label}: 存在しないオブジェクト操作 ${id} を参照している`, at); seenOps.add(id); }
  });
  if (new Set(flowIds).size !== flowIds.length) add("flow", "flows の id が重複している");
  const validFlows = new Set(flowIds);
  for (const id of [...mvpStories].filter(x => !seenStories.has(x)).sort()) add("flow", `MVP ストーリー ${id} がどのフローにも紐づいていない`, { story: id, label: titleOf[id] });
  for (const id of [...mvpOps].filter(x => !seenOps.has(x)).sort()) {
    const cut = id.lastIndexOf("."), object = id.slice(0, cut), op = id.slice(cut + 1);
    add("flow", `OOUX 必須操作 ${id} がどのフローにも紐づいていない`, { object, op, label: `${object}の「${LIFECYCLE_OPS[op]}」` });
  }

  // 4. 例外5種
  const edges = objectOf(spec.edge_cases);
  for (const [key, label] of Object.entries(EDGE_CASES)) {
    const ec = edges[key], at = { edge: key, label };
    if (!isObject(ec)) { add("flow", `エッジケース「${label}（${key}）」が未検討`, at); continue; }
    if (textList(ec.handled_in) && ec.handled_in.length) {
      const unknown = ec.handled_in.filter(id => !validFlows.has(id));
      if (unknown.length) add("flow", `エッジケース ${key}: 存在しないフロー参照 ${py(unknown)}`, at);
    } else if (!isText(ec.na_reason)) add("flow", `エッジケース「${label}（${key}）」: 対応フロー（handled_in）か対象外理由（na_reason）がない`, at);
  }

  // 5. 実在アプリとの照合
  const ref = objectOf(spec.reference_check), refAt = { part: "reference", label: "実在アプリとの照合" };
  if (isText(ref.source)) { if (!textList(ref.checked_flows) || !ref.checked_flows.length) add("flow", "reference_check: source があるのに照合したフロー（checked_flows）がない", refAt); }
  else if (!isText(ref.none_reason)) add("flow", "reference_check: 実在アプリ照合の出典（source）か未実施理由（none_reason）がない", refAt);

  return finish(items, {
    not_checked: notChecked,
    summary: { mvp_stories: mvpStories.size, mvp_ops: mvpOps.size, flows: validFlows.size, deferred_or_out_count: deferred, fixed_values: fixedCount }
  });
}

const SOURCES = { answers: "本人の答え・決定の記録", requirements: "要件・受入条件", field: "現場の記録・実物", previous: "前の版・前の試作" };
const count = v => Number.isInteger(v) && v >= 0;

/** readCoverage(場所) は、網羅の照合表を返す。 */
export function showCheck(ledger, readCoverage = () => null) {
  if (!isObject(ledger)) return finish([{ text: "照合表の形が違う（JSON のオブジェクトにする）", at: { artifact: "decisions" } }], { tell_first: [] });
  const items = [], tell = [], add = (artifact, text, at = {}) => items.push({ text, at: { artifact, ...at } });
  const sources = rowsOf(ledger.sources), found = [];
  for (const [kind, label] of Object.entries(SOURCES)) {
    const same = sources.filter(s => s.kind === kind), at = { part: "sources", source: kind, label };
    if (!same.length || !same.every(s => isText(s.ref) || isText(s.none_reason))) add("decisions", `${label}（${kind}）: 読んだ場所か、無いと言える理由がない`, at);
    for (const s of same) {
      const ids = "ids" in s ? s.ids : isText(s.ref) ? null : [];
      if (truthy(ids) && !isText(s.ref)) add("decisions", `${label}（${kind}）: 決定の番号があるのに、読んだ場所（ref）がない`, at);
      if (Array.isArray(ids) && ids.every(isText)) found.push(...ids);
      else add("decisions", `${label}（${kind}）: 読んで拾った決定の番号（ids）がない。無かったなら空の一覧にする`, at);
    }
  }
  const decisions = rowsOf(ledger.decisions);
  if (!decisions.length && !isText(ledger.no_decisions_reason)) add("decisions", "決めたことが 1 件もない。無いなら no_decisions_reason に理由を書く");
  const listed = decisions.map(d => d.id).filter(isText);
  if (listed.length !== decisions.length || new Set(listed).size !== listed.length) add("decisions", "決定の番号（id）が、ないか重なっている");
  for (const v of [...new Set(found)].filter(v => !listed.includes(v)).sort()) add("decisions", `拾った決定 ${v} が、照合表の decisions にない`, { decision: v });
  for (const v of [...new Set(listed)].filter(v => !found.includes(v)).sort()) add("decisions", `決定 ${v} が、どの出どころの ids にもない`, { decision: v });
  decisions.forEach((d, i) => {
    const name = isText(d.text) ? d.text : `決定 ${i + 1}`, at = { decision: d.id ?? null, index: i, label: name };
    if (!isText(d.text) || !isText(d.source)) add("decisions", `${name}: 内容か出どころがない`, at);
    if (!["kept", "later", "dropped"].includes(d.status)) add("decisions", `${name}: 扱い（kept / later / dropped）が決まっていない`, at);
    else if (d.status === "kept") { if (!isText(d.where)) add("decisions", `${name}: どの画面・操作に入れたか（where）がない`, at); }
    else {
      if (!isText(d.reason)) add("decisions", `${name}: 入れない理由（reason）がない`, at);
      if (d.status === "later" && !isText(d.tried)) add("decisions", `${name}: 今できないと確かめた方法（tried）がない`, at);
      if (d.status === "dropped" && !isText(d.approval)) add("decisions", `${name}: やめると決めた本人の答え（approval）がない`, at);
      tell.push(`${d.status === "later" ? "後回し" : "やめた"}: ${name}（${"reason" in d ? py(d.reason) : "理由なし"}）`);
    }
  });
  const content = rowsOf(ledger.content);
  if (!content.length) add("content", "載せる中身の表（content）がない");
  content.forEach((c, i) => {
    const name = isText(c.kind) ? c.kind : `中身 ${i + 1}`, { real, shown, with_media: media } = c, at = { index: i, label: name };
    if (!isText(c.kind) || !isText(c.basis)) add("content", `${name}: 種類か、実際の量の根拠（basis）がない`, at);
    if (![real, shown, media].every(count)) return add("content", `${name}: 実際の量・載せた量・画像つきの量（real / shown / with_media）は 0 以上の整数で書く`, at);
    if (media > shown) add("content", `${name}: 画像つきの量が、載せた量より多い`, at);
    for (const [short, label, key] of [[shown < real, `実際 ${real} 件のうち ${shown} 件だけ`, "less_reason"], [media < shown, `${shown} 件のうち画像は ${media} 件`, "media_reason"]]) {
      if (!short) continue;
      if (!isText(c[key])) add("content", `${name}: ${label}。それで確かめられる理由（${key}）がない`, at);
      tell.push(`中身の不足: ${name}は${label}（${truthy(c[key]) ? py(c[key]) : "理由なし"}）`);
    }
  });
  const name = objectOf(ledger.name), scope = Array.isArray(name.scope) ? name.scope : [], covers = Array.isArray(name.covers) ? name.covers : [];
  if (!isText(name.label) || !scope.length || !scope.every(isText)) add("decisions", "名前（name.label）か、扱う範囲（name.scope）がない（空文字不可）", { part: "name" });
  const outside = scope.filter(s => !covers.includes(s));
  if (outside.length) add("decisions", `名前「${py(name.label)}」から分からない範囲がある: ${outside.map(py).join("・")}`, { part: "name" });

  const has = "coverage" in ledger, none = "coverage_none_reason" in ledger, link = { part: "coverage" };
  if (has === none) add("mock", "網羅の照合表の場所（coverage）か、無い理由（coverage_none_reason）の、どちらか一方を書く", link);
  else if (has) {
    if ("fixed_values" in ledger) add("mock", "fixed_values が 2 か所にある。網羅の照合表のほうにだけ書く", link);
    if (isText(ledger.coverage)) items.push(...coverageCheck(readCoverage(ledger.coverage), true).items.map(e => ({ text: `網羅の照合表: ${e.text}`, at: e.at, nested: true })));
    else add("mock", "網羅の照合表の場所（coverage）が空", link);
  } else {
    if (!isText(ledger.coverage_none_reason)) add("mock", "網羅の照合表が無い理由（coverage_none_reason）が空", link);
    items.push(...fixedValues(ledger.fixed_values, null, "mock"));
  }
  return finish(items, { tell_first: tell });
}
