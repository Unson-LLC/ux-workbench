// 案件フォルダの読み書き。画面（serve）と AI（mcp）の両方が、ここだけを通って書く。
import { createHash } from "node:crypto";
import { open, realpath, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { checkCase, checkWorkbench } from "./check.js";
import { pretty, toFile } from "./move.js";
import { WORKBENCH_SCHEMA, clone } from "../board/work.js";
import { loadStack } from "../board/stack.js";

export const digest = (...parts) => { const h = createHash("sha256"); parts.forEach(p => h.update(String(p?.length ?? 0) + ":").update(p ?? "")); return h.digest("hex").slice(0, 20); };
/** 直せば続けられる失敗。code は conflict（先に変わっていた）か invalid（形や決まりに合わない）。 */
export const refuse = (code, message, more = {}) => Object.assign(new Error(message), { code, ...more });
const NAMES = ["case.json", "board.json", "screen.js", "screen.css"];
const list = errors => errors.map(e => "  " + e).join("\n");

/** 中のファイルが、つなぎ（symlink）でフォルダの外を指していたら断る。 */
async function stayInside(dir) {
  const root = await realpath(dir), assets = await readdir(join(dir, "assets")).catch(() => []);
  for (const name of [...NAMES, "assets", ...assets.map(a => join("assets", a))]) {
    const at = await realpath(join(dir, name)).catch(() => null);
    if (at && at !== join(root, name) && !at.startsWith(root + sep)) throw refuse("invalid", `${name} は、案件フォルダの外を指しています。読み書きしません`);
  }
}

/** いまの形の案件を読む。検査に落ちるか、0.1 の形なら例外。 */
export async function readFolder(dir) {
  await stayInside(dir);
  const checked = await checkCase(dir);
  if (checked.errors.length) throw refuse("invalid", `案件の検査に落ちました\n${list(checked.errors)}`);
  if (checked.case.schema !== WORKBENCH_SCHEMA) throw refuse("invalid", "0.1 の形の案件です。先に npx @unson/ux-workbench upgrade で移してください");
  return { ...checked, S: loadStack(), revision: digest(checked.files["case.json"], checked.files["board.json"]) };
}

const LOCK_OLD = 10000, wait = ms => new Promise(done => setTimeout(done, ms));
/** 画面と AI が別のプロセスから同時に書いても、1つずつにする。 */
async function withLock(dir, work) {
  const file = join(dir, ".uxw-lock");
  for (let i = 0; ; i++) {
    try { await (await open(file, "wx")).close(); break; }
    catch (e) {
      if (e.code !== "EEXIST") throw e;
      const age = await stat(file).then(s => Date.now() - s.mtimeMs, () => 0);
      if (age > LOCK_OLD) await rm(file, { force: true }); else if (i > 100) throw refuse("conflict", "ほかの書き込みが終わりません。少し待って、もう一度試してください"); else await wait(40);
    }
  }
  try { return await work(); } finally { await rm(file, { force: true }); }
}

/**
 * 案件を書き換える。edit(案件の写し, S) が返した物を、検査を通ったときだけ、置き換えで書く。
 * expect を渡すと、読んだ後に案件が変わっていたら、何も書かずに断る。
 */
export async function updateFolder(dir, edit, { expect } = {}) {
  await stayInside(dir);
  return withLock(dir, async () => {
    const now = await readFolder(dir);
    if (expect !== undefined && expect !== now.revision) throw refuse("conflict", "案件が、先に変わっています", { now });
    const next = await edit(clone(now.case), now.S), { errors } = checkWorkbench(now.S, toFile(clone(next)), { assets: now.assetNames, board: now.case.board ?? null });
    if (errors.length) throw refuse("invalid", `決まりに合わないので、書きませんでした\n${list(errors)}`);
    const text = pretty(toFile(clone(next))), file = await realpath(join(dir, "case.json")), temp = `${file}.${process.pid}.tmp`;
    try { await writeFile(temp, text, { mode: (await stat(file)).mode }); await rename(temp, file); } finally { await rm(temp, { force: true }); }
    return { before: now, after: await readFolder(dir), next };
  });
}

/** 変わったかを、安く見分けるための印。 */
export async function traceOf(dir) {
  const assets = await readdir(join(dir, "assets")).catch(() => []);
  return (await Promise.all([...NAMES, ...assets.sort().map(a => join("assets", a))].map(async n => { const s = await stat(join(dir, n)).catch(() => null); return s ? `${n}:${s.mtimeMs}:${s.size}` : ""; }))).join("|");
}
