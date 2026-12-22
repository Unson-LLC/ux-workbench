// 道具と案件を、外部と通信しない1つのHTMLにまとめる。
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { checkCase } from "./check.js";

const engineDir = new URL("../engine/", import.meta.url);
const read = name => readFile(new URL(name, engineDir), "utf8");
// 依存される側から順に並べる
const MODULES = ["model.js", "layout.js", "adapters.js", "engine.js"];

/** 道具のモジュールを1つのスクリプトにつなぐ。import は1行、export は宣言の前だけ、という約束で書いてある。 */
export async function bundleEngine(version) {
  const parts = await Promise.all(MODULES.map(read));
  const scoped = parts.map(code => code.replace(/^import .*;$/gm, "").replace(/^export (?=(async )?(function|const|let|class)\b)/gm, "").trim());
  return `(() => {\n"use strict";\n${scoped.join("\n\n")}\n})();`.replaceAll("{{version}}", version);
}

const escapeHtml = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const forScript = code => code.replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
// WebRTC は CSP で止まらないので、案件のコードと同じスクリプトの先頭で消す。別のスクリプトで消すと、
// 案件が自分のスクリプトだけを srcdoc の iframe で動かして避けられる。delete は、案件が巻き上げで差し替えられない。
const LOCK = ["RTCPeerConnection", "webkitRTCPeerConnection", "mozRTCPeerConnection"].map(name => `delete window.${name};`).join(" ");
const STRICT = /^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*(["'])use strict\1/;
const lockScreen = code => `${STRICT.test(code) ? '"use strict"; ' : ""}${LOCK}\n${code}`;
const hash = code => `'sha256-${createHash("sha256").update(code).digest("base64")}'`;

export async function buildCase(dir) {
  const { errors, warnings, case: data, files } = await checkCase(dir);
  if (errors.length) throw Object.assign(new Error(`検査に落ちました\n${errors.map(e => "  " + e).join("\n")}`), { errors, warnings });
  const { version } = JSON.parse(await readFile(new URL("../../package.json", import.meta.url), "utf8"));
  const [shell, css, engine] = await Promise.all([read("shell.html"), read("engine.css"), bundleEngine(version)]);
  const scripts = { engine: `\n${forScript(engine)}\n`, screen: `\n${forScript(lockScreen(files["screen.js"].replace(/\r\n?/g, "\n")))}\n` };
  const csp = ["default-src 'none'", `script-src ${hash(scripts.engine)} ${hash(scripts.screen)}`, "style-src 'unsafe-inline'", "img-src data:", "font-src data:", "base-uri 'none'", "form-action 'none'"].join("; ");
  const slots = {
    csp, version, title: escapeHtml(data.title),
    css: `${css}\n/* 案件 */\n${files["screen.css"]}`,
    case: JSON.stringify(data).replace(/</g, "\\u003c"),
    engine: scripts.engine.slice(1, -1), screen: scripts.screen.slice(1, -1)
  };
  return { html: shell.replace(/\{\{(\w+)\}\}/g, (_, name) => slots[name]), case: data, warnings };
}
