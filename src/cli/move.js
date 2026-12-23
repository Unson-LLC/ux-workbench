// 案件の形を移す upgrade と、ブラウザで入れた変更をフォルダへ戻す import。
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { checkCase } from "./check.js";
import { WORKBENCH_SCHEMA, applyWork, emptyChoices } from "../board/work.js";
import { loadStack } from "../board/stack.js";

/** 短い物は1行にまとめた JSON。差分を人が読めるようにする。 */
export function tidy(value, pad = "") {
  const line = JSON.stringify(value, null, 1).replace(/\n\s*/g, " ");
  if (value === null || typeof value !== "object" || line.length + pad.length <= 160) return line;
  const inner = pad + "  ", list = Array.isArray(value), rows = list ? value.map(v => inner + tidy(v, inner)) : Object.entries(value).map(([k, v]) => `${inner}${JSON.stringify(k)}: ${tidy(v, inner)}`);
  return `${list ? "[" : "{"}\n${rows.join(",\n")}\n${pad}${list ? "]" : "}"}`;
}
export const pretty = v => tidy(v) + "\n";
const today = () => new Date().toLocaleDateString("sv-SE");
const parse = async file => { try { return JSON.parse(await readFile(file, "utf8")); } catch (e) { throw new Error(`${file}: JSONとして読めません（${e.message}）`); } };
/** フォルダに書く形。組み立てのときに足した物は除く。 */
export function toFile({ board, ...data }) {
  for (const { versions } of Object.values(data.artifacts)) for (const { content } of versions) if (content.view === "html" && content.file) delete content.html;
  for (const key of ["extra", "memo", "asks"]) if (!Object.keys(data[key] ?? {}).length) delete data[key];
  if (!data.extraReason) delete data.extraReason;
  return data;
}

/** 0.1 の案件を、いまの形にする。案件に書いてあることだけを移し、ほかの成果物は作らない。 */
export function upgradeData(old) {
  const by = { kind: "tool", name: "0.1 からの移し替え" }, version = (content, more = {}) => ({ versions: [{ v: 1, at: today(), by, state: "Hypothesis", content, inputs: {}, basis: ["0.1 の case.json"], overturn: [], open: [], check: "形を移しただけ。中身は確かめていない", ...more }] });
  return {
    schema: WORKBENCH_SCHEMA, id: old.id, version: old.version, title: old.title, routes: ["redesign"],
    artifacts: {
      evidence: version({ view: "facts", facts: old.facts.map(f => ({ id: f.id, kind: f.status === "confirmed" ? "record" : "guess", text: f.text, source: f.source })), unseen: [] }),
      surface: version({ view: "live", show: "base" }),
      decisions: version({ view: "decisions", choices: emptyChoices() }, { inputs: { evidence: 1 } })
    }
  };
}

export async function upgradeCase(from, to, decisionsFile) {
  const { errors, case: old } = await checkCase(from);
  if (errors.length) throw new Error(`検査に落ちました\n${errors.map(e => "  " + e).join("\n")}`);
  if (old.schema === WORKBENCH_SCHEMA) throw new Error(`${from} は、もういまの形です`);
  let data = { ...upgradeData(old), extra: {}, memo: {}, asks: {}, board: old }, dropped = 0;
  if (decisionsFile) {
    const got = applyWork(loadStack(), data, await parse(decisionsFile), { kind: "human", name: "0.1 での判断" });
    if (got.error) throw new Error(`${decisionsFile}: ${got.error}`);
    ({ case: data, dropped } = got);
  }
  await mkdir(to, { recursive: true });
  if ((await readdir(to)).length) throw new Error(`${to} は空ではありません。新しいフォルダを指定してください`);
  await writeFile(join(to, "case.json"), pretty(toFile(data)));
  for (const [name, target] of [["case.json", "board.json"], ["screen.js", "screen.js"], ["screen.css", "screen.css"]]) await copyFile(join(from, name), join(to, target));
  return { dropped };
}

export async function importWork(file, dir) {
  const { errors, case: data } = await checkCase(dir);
  if (errors.length) throw new Error(`検査に落ちました\n${errors.map(e => "  " + e).join("\n")}`);
  if (data.schema !== WORKBENCH_SCHEMA) throw new Error(`${dir} は 0.1 の形です。先に npx @unson/ux-workbench upgrade で移してください`);
  const got = applyWork(loadStack(), data, await parse(file));
  if (got.error) throw new Error(`${file}: ${got.error}`);
  await writeFile(join(dir, "case.json"), pretty(toFile(got.case)));
  return { left: Object.keys(got.left ?? {}), dropped: got.dropped ?? 0 };
}
