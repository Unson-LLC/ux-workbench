// 道具と案件を、外部と通信しない1つのHTMLにまとめる。
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { checkCase } from "./check.js";
import { stackDefinition } from "../board/stack.js";
import { WORKBENCH_SCHEMA } from "../board/work.js";

const source = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, source), "utf8");
// 依存される側から順に並べる。0.1 の形の案件（uxw.case/1）は engine、いまの形（uxw.case/2）は board で開く
const ENGINE = ["engine/model.js", "engine/layout.js", "engine/adapters.js", "engine/engine.js"];
const BOARD = ["engine/model.js", "engine/adapters.js", "board/plan.js", "board/checks.js", "board/work.js", "board/views.js", "board/options.js", "board/lap.js", "board/road.js", "board/store.js", "board/app.js"];

/** 道具のモジュールを1つのスクリプトにつなぐ。import は1行、export は宣言の前だけ、という約束で書いてある。 */
export async function bundleEngine(version, kind = "engine") {
  const parts = await Promise.all((kind === "board" ? BOARD : ENGINE).map(read));
  const scoped = parts.map(code => code.replace(/^import .*;$/gm, "").replace(/^export (?=(async )?(function|const|let|class)\b)/gm, "").trim());
  return `(() => {\n"use strict";\n${scoped.join("\n\n")}\n})();`.replaceAll("{{version}}", version);
}

const escapeHtml = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const forScript = code => code.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
// WebRTC は CSP で止まらないので、案件のコードと同じスクリプトの先頭で消す。別のスクリプトで消すと、
// 案件が自分のスクリプトだけを srcdoc の iframe で動かして避けられる。delete は、案件が巻き上げで差し替えられない。
const LOCK = ["RTCPeerConnection", "webkitRTCPeerConnection", "mozRTCPeerConnection"].map(name => `delete window.${name};`).join(" ");
const STRICT = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*(["'])use strict\1/;
// もう付いている物には、重ねて付けない（画面から戻った HTML を、もう一度組み立てることがある）
const lockScreen = code => code.startsWith(LOCK) || code.startsWith(`"use strict"; ${LOCK}`) ? code : `${STRICT.test(code) ? '"use strict"; ' : ""}${LOCK}\n${code}`;
const digest = (...parts) => { const h = createHash("sha256"); parts.forEach(p => h.update(p + "\0")); return h.digest("hex").slice(0, 20); };
const hash = code => `'sha256-${createHash("sha256").update(code).digest("base64")}'`;

/** 道具のCSSを、題材の画面（.screen と .card の中）に効かせない。詳細度は変えない。 */
export function fenceCss(css) {
  const [open, inside] = css.split("/* fence */"), FENCE = ":where(:not(.screen *,.card *))";
  return open + inside.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}|@[^{}]*(?=\{)|([^{}@;]+)(?=\{)/g, (all, selectors) => selectors === undefined ? all
    : selectors.split(/,(?![^()]*\))/).map(s => { const [, body, pseudo] = /^([\s\S]*?)(::[\w-]+)?\s*$/.exec(s); return body + FENCE + (pseudo ?? ""); }).join(","));
}

/** 案件に入れた HTML の成果物。中のスクリプトを、CSP に載せて動くようにする。取り込んだだけの物は動かない。 */
function unlockPages(data) {
  const hashes = [];
  for (const { versions } of Object.values(data.artifacts)) for (const { content } of versions) if (content.view === "html" && typeof content.html === "string") {
    content.html = content.html.replace(/\r\n?/g, "\n").replace(/(<script(?![^>]*\ssrc\s*=)[^>]*>)([\s\S]*?)(<\/script\s*>)/gi, (all, head, code, tail) => { const locked = lockScreen(code); hashes.push(hash(locked)); return head + locked + tail; });
  }
  return hashes;
}

/** 画面に渡す形にする。CSP に載せる印を返す。 */
export { unlockPages };
/** 組み立て直さないと変わらない所の印。中身（case）と画像だけの変更なら、開いたまま入れ替えられる。 */
export const frameOf = ({ csp, css, screen, version }, data) => digest(csp, css, screen, version, data.id, data.version, JSON.stringify(data.board ?? null));

async function buildBoard({ case: data, files, warnings }) {
  const version = await toolVersion(), [shell, css, engine] = await Promise.all([read("board/shell.html"), read("board/board.css"), bundleEngine(version, "board")]);
  const scripts = { engine: `\n${forScript(engine)}\n`, screen: `\n${forScript(lockScreen((data.board ? files["screen.js"] : "").replace(/\r\n?/g, "\n")))}\n` }, pages = unlockPages(data);
  const csp = ["default-src 'none'", `script-src ${[...new Set([hash(scripts.engine), hash(scripts.screen), ...pages])].join(" ")}`, "style-src 'unsafe-inline'", "img-src data: blob:", "font-src data:", "base-uri 'none'", "form-action 'none'"].join("; ");
  const json = v => JSON.stringify(v).replace(/</g, "\\u003c");
  const slots = {
    csp, version, title: escapeHtml(data.title), css: `${fenceCss(css)}\n/* 案件 */\n${data.board ? files["screen.css"] : ""}`,
    stack: json(stackDefinition()), assets: json(files.assets), case: json(data), engine: scripts.engine.slice(1, -1), screen: scripts.screen.slice(1, -1)
  };
  return { html: fill(shell, slots), case: data, warnings, files, frame: frameOf(slots, data) };
}

const toolVersion = async () => JSON.parse(await readFile(new URL("../../package.json", import.meta.url), "utf8")).version;
const fill = (shell, slots) => shell.replace(/\{\{(\w+)\}\}/g, (_, name) => slots[name]);

export async function buildCase(dir) {
  const checked = await checkCase(dir), { errors, warnings, case: data, files } = checked;
  if (errors.length) throw Object.assign(new Error(`検査に落ちました\n${errors.map(e => "  " + e).join("\n")}`), { errors, warnings });
  if (data.schema === WORKBENCH_SCHEMA) return buildBoard(checked);
  const version = await toolVersion(), [shell, css, engine] = await Promise.all([read("engine/shell.html"), read("engine/engine.css"), bundleEngine(version)]);
  const scripts = { engine: `\n${forScript(engine)}\n`, screen: `\n${forScript(lockScreen(files["screen.js"].replace(/\r\n?/g, "\n")))}\n` };
  const csp = ["default-src 'none'", `script-src ${hash(scripts.engine)} ${hash(scripts.screen)}`, "style-src 'unsafe-inline'", "img-src data:", "font-src data:", "base-uri 'none'", "form-action 'none'"].join("; ");
  const slots = {
    csp, version, title: escapeHtml(data.title),
    css: `${css}\n/* 案件 */\n${files["screen.css"]}`,
    case: JSON.stringify(data).replace(/</g, "\\u003c"),
    engine: scripts.engine.slice(1, -1), screen: scripts.screen.slice(1, -1)
  };
  return { html: fill(shell, slots), case: data, warnings };
}
