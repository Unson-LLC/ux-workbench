// 案件の検査。case.json の形、参照切れ、必須文の欠け、画面コードの約束。案件のコードは実行しない。
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { Script } from "node:vm";
import { CASE_SCHEMA } from "../engine/model.js";
import { WORKBENCH_SCHEMA, checkArtifacts, checkAsks, fillArtifacts, review } from "../board/work.js";
import { hasView } from "../board/views.js";
import { loadStack } from "../board/stack.js";

const ID = /^[a-z][a-z0-9-]{0,39}$/;
const RESERVED = ["all", "up", "down", "fact", "scope", "base", "res", "constructor"];
const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v);

/** 画面案の形（uxw.case/1）だけを検査する。file は、文に出すファイル名。 */
export function checkData(data, file = "case.json") {
  const errors = [], warnings = [];
  const fail = (path, message) => errors.push(`${file} ${path}: ${message}`);
  const warn = (path, message) => warnings.push(`${file} ${path}: ${message}`);

  function shape(value, path, required, optional = []) {
    if (!isObject(value)) { fail(path, "オブジェクトが要ります"); return false; }
    for (const key of required) if (!Object.hasOwn(value, key)) fail(path, `${key} がありません`);
    for (const key of Object.keys(value)) if (![...required, ...optional].includes(key)) fail(path, `知らない項目 ${key} があります`);
    return true;
  }
  function text(owner, key, path, max = 400) {
    if (!isObject(owner) || !Object.hasOwn(owner, key)) return;
    const v = owner[key];
    if (typeof v !== "string") return fail(`${path}.${key}`, "文字列が要ります");
    if (!v.trim()) return fail(`${path}.${key}`, "空です");
    if (v.length > max) fail(`${path}.${key}`, `長すぎます（${max}文字まで）`);
    if (/\b(TODO|TBD|FIXME)\b/.test(v)) fail(`${path}.${key}`, "書きかけの印が残っています");
  }
  function list(value, path, min, max, each) {
    if (!Array.isArray(value)) { if (value !== undefined) fail(path, "配列が要ります"); return []; }
    if (value.length < min || value.length > max) fail(path, `${min}〜${max}個にしてください（いま${value.length}個）`);
    value.forEach((v, i) => each(v, `${path}[${i}]`));
    return value;
  }
  function ids(items, path, reserved = []) {
    const seen = new Set();
    items.forEach((item, i) => {
      const id = item?.id;
      if (id === undefined) return;
      if (typeof id !== "string" || !ID.test(id)) return fail(`${path}[${i}].id`, "英小文字で始まる、英小文字・数字・ハイフンの40文字までにしてください");
      if (reserved.includes(id)) fail(`${path}[${i}].id`, `${id} は使えない名前です`);
      if (seen.has(id)) fail(`${path}[${i}].id`, `${id} が重なっています`);
      seen.add(id);
    });
    return seen;
  }
  const bool = (owner, key, path) => { if (isObject(owner) && Object.hasOwn(owner, key) && typeof owner[key] !== "boolean") fail(`${path}.${key}`, "true か false にしてください"); };

  if (!shape(data, "", ["schema", "id", "version", "title", "frames", "facts", "scope", "questions", "base", "result"], ["labels", "rules"])) return { errors, warnings };
  if (data.schema !== CASE_SCHEMA) fail("schema", `${CASE_SCHEMA} にしてください`);
  if (typeof data.id !== "string" || !ID.test(data.id)) fail("id", "英小文字で始まる、英小文字・数字・ハイフンの40文字までにしてください");
  text(data, "version", "", 40); text(data, "title", "", 40);
  if (data.labels !== undefined && shape(data.labels, "labels", [], ["confirmed", "hypothesis"])) { text(data.labels, "confirmed", "labels", 20); text(data.labels, "hypothesis", "labels", 20); }

  const frames = isObject(data.frames) ? data.frames : {};
  if (!Object.keys(frames).length) fail("frames", "枠が1つ以上要ります");
  for (const [name, f] of Object.entries(frames)) {
    if (!ID.test(name)) fail(`frames.${name}`, "名前は英小文字・数字・ハイフンにしてください");
    if (!shape(f, `frames.${name}`, ["width", "height"], ["radius"])) continue;
    for (const [key, min, max] of [["width", 240, 1920], ["height", 240, 1920], ["radius", 0, 80]]) {
      if (f[key] !== undefined && !(Number.isFinite(f[key]) && f[key] >= min && f[key] <= max)) fail(`frames.${name}.${key}`, `${min}〜${max}の数にしてください`);
    }
  }
  const frame = (owner, path) => { if (isObject(owner) && owner.frame !== undefined && !(typeof owner.frame === "string" && Object.hasOwn(frames, owner.frame))) fail(`${path}.frame`, `枠 ${owner.frame} は frames にありません`); };

  const facts = list(data.facts, "facts", 1, 8, (f, path) => {
    if (!shape(f, path, ["id", "short", "text", "source", "status"])) return;
    text(f, "short", path, 24); text(f, "text", path, 120); text(f, "source", path, 80);
    if (typeof f.text === "string" && f.text.length > 34) warn(`${path}.text`, "35文字以上だと、画面の大きさによって終わりが切れます");
    if (!["confirmed", "hypothesis"].includes(f.status)) fail(`${path}.status`, "confirmed か hypothesis にしてください");
    if (f.status === "confirmed" && /推測|未確認|不明|仮説/.test(f.source ?? "")) fail(`${path}.status`, "出どころが確かめられていない事実は hypothesis にしてください");
  });
  const factIds = ids(facts, "facts");
  const scope = list(data.scope, "scope", 1, 8, (s, path) => {
    if (!shape(s, path, ["id", "who", "short", "text", "in"])) return;
    text(s, "who", path, 24); text(s, "short", path, 24); text(s, "text", path, 120); bool(s, "in", path);
  });
  const scopeIds = ids(scope, "scope");

  const options = new Map();
  const conditions = [];
  function steps(owner, path, lanes) {
    list(owner.steps, `${path}.steps`, 1, 10, (step, p) => {
      if (!shape(step, p, ["lane", "text"], ["rare"])) return;
      text(step, "text", p, 40); bool(step, "rare", p);
      if (!Number.isInteger(step.lane) || step.lane < 0 || step.lane >= lanes) fail(`${p}.lane`, `0〜${lanes - 1}の列番号にしてください`);
    });
    if (owner.gone !== undefined) list(owner.gone, `${path}.gone`, 0, 6, (g, p) => text({ g }, "g", p, 24));
  }
  let downs = 0;
  const questions = list(data.questions, "questions", 1, 9, (q, path) => {
    const up = q?.stage === "up", flow = up && q.flow !== undefined;
    if (!shape(q, path, ["id", "stage", "nav", "title", "options", ...(up ? [] : ["frame"])], ["skip", ...(up ? ["flow", "card", "current"] : [])])) return;
    if (!["up", "down"].includes(q.stage)) fail(`${path}.stage`, "up か down にしてください");
    if (up && downs) fail(path, "上流の問いは、下流の問いより前に置いてください");
    if (q.stage === "down") downs++;
    if (up && (q.flow === undefined) === (q.card === undefined)) fail(path, "上流の問いには flow か card のどちらか1つが要ります");
    text(q, "nav", path, 12); text(q, "title", path, 40); frame(q, path);
    let lanes = 0;
    if (flow && shape(q.flow, `${path}.flow`, ["lanes"], ["goneLabel"])) {
      lanes = list(q.flow.lanes, `${path}.flow.lanes`, 2, 4, (l, p) => {
        if (!shape(l, p, ["label", "style"])) return;
        text(l, "label", p, 12);
        if (!["outline", "muted", "solid"].includes(l.style)) fail(`${p}.style`, "outline か muted か solid にしてください");
      }).length;
      text(q.flow, "goneLabel", `${path}.flow`, 24);
    }
    if (up && q.card !== undefined && shape(q.card, `${path}.card`, ["height"]) && !(Number.isFinite(q.card.height) && q.card.height >= 120 && q.card.height <= 1200)) fail(`${path}.card.height`, "120〜1200の数にしてください");
    if (up && q.current !== undefined && shape(q.current, `${path}.current`, ["line", ...(flow ? ["steps"] : [])], flow ? ["note", "gone"] : [])) {
      text(q.current, "line", `${path}.current`); text(q.current, "note", `${path}.current`, 40);
      if (flow) steps(q.current, `${path}.current`, lanes);
    }
    if (q.skip !== undefined && shape(q.skip, `${path}.skip`, ["when", "text"])) { text(q.skip, "text", `${path}.skip`, 40); conditions.push([q.skip.when, `${path}.skip.when`]); }
    const opts = list(q.options, `${path}.options`, 2, 8, (o, p) => {
      if (!shape(o, p, ["id", "name", "line", ...(flow ? ["steps"] : [])], ["recommended", ...(up ? ["needs"] : ["note"]), ...(flow ? ["gone", "note"] : [])])) return;
      text(o, "name", p, 24); text(o, "line", p, 160); text(o, "note", p, 80); bool(o, "recommended", p);
      if (up && typeof o.name === "string" && o.name.length > 7) warn(`${p}.name`, "8文字以上だと、引いて見たとき隣の案に重なります");
      if (o.needs !== undefined) list(o.needs, `${p}.needs`, 0, 4, (id, at) => { if (!factIds.has(id)) fail(at, `事実 ${id} はありません`); });
      if (flow) steps(o, p, lanes);
    });
    if (typeof q.id === "string") options.set(q.id, ids(opts, `${path}.options`));
    if (opts.filter(o => o?.recommended === true).length > 1) fail(`${path}.options`, "推薦は1つまでです");
  });
  ids(questions, "questions", RESERVED);
  if (Array.isArray(data.questions) && !downs) fail("questions", "下流の問い（stage が down）が1つ以上要ります");

  if (shape(data.base, "base", ["title", "line", "frame"])) { text(data.base, "title", "base", 20); text(data.base, "line", "base"); frame(data.base, "base"); }
  if (shape(data.result, "result", ["title", "screens"])) {
    text(data.result, "title", "result", 20);
    ids(list(data.result.screens, "result.screens", 1, 4, (s, p) => { if (shape(s, p, ["id", "line", "frame"])) { text(s, "line", p); frame(s, p); } }), "result.screens");
  }
  if (data.rules !== undefined) list(data.rules, "rules", 0, 40, (r, p) => {
    if (!shape(r, p, ["when", "text"])) return;
    text(r, "text", p, 200); conditions.push([r.when, `${p}.when`]);
    for (const [, q] of String(r.text).matchAll(/\{([^}]*)\}/g)) if (!options.has(q)) fail(`${p}.text`, `問い ${q} はありません`);
  });

  function condition(when, path) {
    if (!isObject(when) || !Object.keys(when).length) return fail(path, "条件が要ります");
    for (const [kind, body] of Object.entries(when)) {
      const p = `${path}.${kind}`;
      if (kind === "any" || kind === "all") { list(Array.isArray(body) ? body : null, p, 1, 20, condition); continue; }
      if (kind === "not") { condition(body, p); continue; }
      if (!["pick", "scope", "fact"].includes(kind)) { fail(path, `知らない条件 ${kind} があります`); continue; }
      if (!isObject(body) || !Object.keys(body).length) { fail(p, "中身が要ります"); continue; }
      for (const [id, want] of Object.entries(body)) {
        if (kind === "pick") {
          if (!options.has(id)) { fail(p, `問い ${id} はありません`); continue; }
          if (Array.isArray(want) && !want.length) fail(`${p}.${id}`, "案が1つ以上要ります");
          for (const o of Array.isArray(want) ? want : [want]) if (o !== null && !options.get(id).has(o)) fail(`${p}.${id}`, `案 ${o} はありません`);
        } else if (kind === "scope") {
          if (!scopeIds.has(id)) fail(p, `範囲 ${id} はありません`);
          if (typeof want !== "boolean") fail(`${p}.${id}`, "true か false にしてください");
        } else {
          if (!factIds.has(id)) fail(p, `事実 ${id} はありません`);
          if (!["right", "wrong", "open"].includes(want)) fail(`${p}.${id}`, "right か wrong か open にしてください");
        }
      }
    }
  }
  conditions.forEach(([when, path]) => condition(when, path));
  return { errors, warnings };
}

// 実際に止めるのは組み立て済みHTMLのCSPと sandbox。ここでは、動かなくなる書き方を先に知らせる。
const BANNED = [
  [/\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b/, "外部との通信は使えません"],
  [/\bimport\s*\(|^\s*import\s|^\s*export\s/m, "import / export は使えません"],
  [/\b(localStorage|sessionStorage|indexedDB|document\.cookie)\b/, "保存は道具が行います。画面からは使えません"],
  [/\b(window|self|globalThis)\s*\.\s*(parent|top|opener)\b|\bpostMessage\b/, "埋め込み先には触れられません"],
  [/\beval\s*\(|\bnew\s+Function\b/, "文字列をコードとして動かせません"],
  [/\son[a-z]+\s*=\s*["'\\]/, "onclick などの属性は動きません。data-act を使ってください"]
];
const externalUrl = /(?:https?:)?\/\/(?!www\.w3\.org\/)[a-z0-9-]+(?:\.[a-z0-9-]+)+/i;

export function checkScreen(code) {
  const errors = [], warnings = [];
  try { new Script(code, { filename: "screen.js" }); } catch (e) { errors.push(`screen.js: 文法の誤り（${e.message}）`); return { errors, warnings }; }
  if (!/\bUXWorkbench\s*\.\s*defineScreen\s*\(/.test(code)) errors.push("screen.js: UXWorkbench.defineScreen が呼ばれていません");
  code.split("\n").forEach((line, i) => {
    for (const [pattern, message] of BANNED) if (pattern.test(line)) errors.push(`screen.js:${i + 1}: ${message}`);
    if (/(src|href)\s*=\s*\\?["']?\s*(https?:)?\/\//i.test(line)) errors.push(`screen.js:${i + 1}: 外部のファイルは読み込めません`);
    else if (externalUrl.test(line.replace(/^\s*\/\/.*/, ""))) warnings.push(`screen.js:${i + 1}: 外部のURLらしい文字があります`);
  });
  return { errors, warnings };
}

export function checkStyle(css) {
  const errors = [], warnings = [];
  if (/<\/style/i.test(css)) errors.push("screen.css: </style は使えません");
  const body = css.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, " "));
  body.split("\n").forEach((line, i) => {
    if (/@import/i.test(line)) errors.push(`screen.css:${i + 1}: @import は使えません`);
    for (const [, url] of line.matchAll(/url\(\s*["']?([^"')]*)/gi)) if (!/^(data:|#)/i.test(url)) errors.push(`screen.css:${i + 1}: 画像は data: で埋め込んでください`);
  });
  // 道具の見た目を壊さないように、セレクタの先頭を確かめる
  const flat = body.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "").replace(/@(media|supports|container)[^{]*\{/g, "");
  for (const [, selectors] of flat.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    for (const s of selectors.replace(/\([^()]*\)/g, "").split(",").map(x => x.trim()).filter(Boolean)) {
      if (!/^\.(screen|card)(?![\w-])/.test(s)) errors.push(`screen.css: ${s.slice(0, 60)} は .screen か .card から始めてください`);
    }
  }
  return { errors, warnings };
}

const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml" };
const extension = name => /\.[a-z]+$/i.exec(name)?.[0].toLowerCase() ?? "";

/** いまの形（uxw.case/2）の case.json を検査する。S は UX Stack、assets は置いてあるファイル名、board は board.json。 */
export function checkWorkbench(S, data, { assets = [], board = null } = {}) {
  const errors = [], warnings = [], fail = (path, message) => errors.push(`case.json ${path}: ${message}`), warn = (path, message) => warnings.push(`case.json ${path}: ${message}`);
  if (!isObject(data)) return { errors: ["case.json: オブジェクトが要ります"], warnings };
  for (const key of ["schema", "id", "version", "title", "routes", "artifacts"]) if (!Object.hasOwn(data, key)) fail("", `${key} がありません`);
  for (const key of Object.keys(data)) if (!["schema", "id", "version", "title", "routes", "extra", "extraReason", "artifacts", "memo", "asks"].includes(key)) fail("", `知らない項目 ${key} があります`);
  if (typeof data.id !== "string" || !ID.test(data.id)) fail("id", "英小文字で始まる、英小文字・数字・ハイフンの40文字までにしてください");
  for (const [key, max] of [["version", 40], ["title", 40]]) if (typeof data[key] !== "string" || !data[key].trim() || data[key].length > max) fail(key, `${max}文字までの文字列にしてください`);
  const books = Object.keys(S.stack.playbooks);
  if (!Array.isArray(data.routes) || !data.routes.length || !data.routes.every(r => books.includes(r))) fail("routes", `経路を1つ以上選んでください（${books.join(" / ")}）`);
  if (data.extra !== undefined && !(isObject(data.extra) && Object.entries(data.extra).every(([k, v]) => S.made(k) && Array.isArray(v) && v.every(x => S.keys.includes(x))))) fail("extra", "成果の名前と、先に要る成果の一覧にしてください");
  if (Object.keys(data.extra ?? {}).length && !(typeof data.extraReason === "string" && data.extraReason.trim())) fail("extraReason", "順番を足した理由が要ります");
  if (data.memo !== undefined && !(isObject(data.memo) && Object.values(data.memo).every(v => typeof v === "string"))) fail("memo", "文字列だけのオブジェクトにしてください");
  if (data.asks !== undefined) errors.push(...checkAsks(S, data.asks).map(e => "case.json " + e));
  errors.push(...checkArtifacts(S, data.artifacts).map(e => "case.json " + e));
  if (errors.length) return { errors, warnings };

  const used = new Set();
  for (const [key, { versions }] of Object.entries(data.artifacts)) versions.forEach((v, i) => {
    const at = `artifacts.${key}.versions[${i}]`, { content } = v, last = i === versions.length - 1;
    if (!hasView(content.view)) fail(`${at}.content.view`, `${content.view.slice(0, 40)} という見せ方はありません`);
    if (["live"].includes(content.view) && !board) fail(`${at}.content`, "触れる画面には board.json と screen.js が要ります");
    if (content.choices !== undefined && !board) fail(`${at}.content.choices`, "案の判断には board.json が要ります");
    for (const [a, n] of Object.entries(v.inputs ?? {})) if (n && !data.artifacts[a]?.versions.some(x => x.v === n)) fail(`${at}.inputs.${a}`, `第${n}版はありません`);
    if (last && !v.basis?.length) warn(`${at}.basis`, "何をもとにしたかがありません");
    if (last && v.by.kind === "ai" && !v.overturn?.length) warn(`${at}.overturn`, "結論を覆す条件がありません");
    (function walk(value, path) {
      if (typeof value === "string") { if (/\b(TODO|TBD|FIXME)\b/.test(value)) fail(path, "書きかけの印が残っています"); return; }
      if (value === null || typeof value !== "object") return;
      for (const [k, x] of Object.entries(value)) {
        if ((k === "asset" || k === "image" || k === "file") && typeof x === "string") { used.add(x); if (!assets.includes(x)) fail(`${path}.${k}`, `assets/${x} がありません`); }
        walk(x, `${path}.${k}`);
      }
    })(content, `${at}.content`);
  });
  if (board && !data.artifacts.decisions?.versions.every(v => v.content.view === "decisions")) fail("artifacts.decisions", "board.json があるときは、見せ方を decisions にした「決めたこと」が要ります。まだ何も決めていなければ、choices を空にします");
  for (const name of assets) if (!used.has(name)) warn("", `assets/${name} は、どの成果物も使っていません`);
  return { errors, warnings };
}

/** 案件のフォルダを検査する。形は case.json の schema で見分ける。 */
export async function checkCase(dir) {
  const errors = [], warnings = [], files = {};
  const take = r => { errors.push(...r.errors); warnings.push(...r.warnings); }, readIn = async name => { try { files[name] = await readFile(join(dir, name), "utf8"); } catch { /* 無いことは、要るかどうかを決めてから知らせる */ } };
  // 読めなかったときは undefined。null は正しく読めた値なので、checkData に渡して止める
  const parse = name => { try { return JSON.parse(files[name]); } catch (e) { errors.push(`${name}: JSONとして読めません（${e.message}）`); return undefined; } };
  await Promise.all(["case.json", "board.json", "screen.js", "screen.css"].map(readIn));
  const need = names => names.forEach(name => { if (files[name] === undefined) errors.push(`${name} がありません`); });
  need(["case.json"]);
  let data = files["case.json"] === undefined ? undefined : parse("case.json");
  const screens = board => {
    need(["screen.js", "screen.css"]);
    if (files["screen.js"] !== undefined) {
      take(checkScreen(files["screen.js"]));
      if (Array.isArray(board?.questions) && board.questions.some(q => q?.card) && !/\bcard\s*[(:]/.test(files["screen.js"])) errors.push("screen.js: card の問いがあるのに card() がありません");
    }
    if (files["screen.css"] !== undefined) take(checkStyle(files["screen.css"]));
  };
  if (data?.schema !== WORKBENCH_SCHEMA) {
    if (data !== undefined) take(checkData(data));
    screens(data);
    return { errors, warnings, case: errors.length ? null : data, files };
  }

  const S = loadStack(), names = await readdir(join(dir, "assets")).then(l => l.filter(n => !n.startsWith(".")).sort(), () => []);
  let board = null;
  if (files["board.json"] !== undefined) { board = parse("board.json"); if (board) { take(checkData(board, "board.json")); screens(board); } }
  take(checkWorkbench(S, data, { assets: names, board }));
  files.assets = {};
  for (const name of names) {
    const type = MIME[extension(name)], body = await readFile(join(dir, "assets", name));
    if (type) files.assets[name] = `data:${type};base64,${body.toString("base64")}`;
    else if (![".html", ".htm"].includes(extension(name))) errors.push(`assets/${name}: 画像（png、jpg、webp、gif、svg）か html にしてください`);
    if (body.length > 1024 * 1024) warnings.push(`assets/${name}: 1MBを超えています。1つのHTMLに入るので、小さくしてください`);
  }
  if (errors.length) return { errors, warnings, case: null, files };
  fillArtifacts(data.artifacts);
  for (const { versions } of Object.values(data.artifacts)) for (const { content } of versions) if (content.view === "html" && content.file) content.html = await readFile(join(dir, "assets", content.file), "utf8");
  data = { extra: {}, extraReason: "", memo: {}, asks: {}, ...data, ...(board ? { board } : {}) };
  const { checks, next } = review(S, data);
  return { errors, warnings, case: data, files, assetNames: names, next, gaps: checks.all };
}
