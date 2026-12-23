// 案件フォルダの読み書き。画面（serve）と AI（mcp）の両方が、ここだけを通って書く。
import { createHash } from "node:crypto";
import { open, realpath, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { checkCase, checkData, checkScreen, checkStyle, checkWorkbench } from "./check.js";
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
  if (checked.case.schema !== WORKBENCH_SCHEMA) throw refuse("invalid", "0.1 の形の案件です。先に npx @unson/ux-workbench upgrade <いまの場所> <新しい場所> で移してください。元のフォルダは変わりません");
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
 * expect を渡すと、読んだ後に案件が変わっていたら、何も書かずに断る。edit が { case, files } を返したら、画面案のファイルも一緒に置く。
 */
export async function updateFolder(dir, edit, { expect } = {}) {
  await stayInside(dir);
  return withLock(dir, async () => {
    const now = await readFolder(dir);
    if (expect !== undefined && expect !== now.revision) throw refuse("conflict", "案件が、先に変わっています", { now });
    const made = await edit(clone(now.case), now.S), { case: next, files = {} } = made?.files ? made : { case: made }, board = files["board.json"] ? JSON.parse(files["board.json"]) : now.case.board ?? null;
    const { errors } = checkWorkbench(now.S, toFile(clone(next)), { assets: now.assetNames, board });
    if (files["board.json"]) errors.push(...checkData(board, "board.json").errors, ...checkScreen(files["screen.js"]).errors, ...checkStyle(files["screen.css"]).errors);
    if (errors.length) throw refuse("invalid", `決まりに合わないので、書きませんでした\n${list(errors)}`);
    // 全部を隣に書いてから、続けて置き換える。案件（case.json）は最後
    const text = pretty(toFile(clone(next))), file = await realpath(join(dir, "case.json")), all = [...Object.entries(files).map(([name, body]) => [join(dir, name), body]), [file, text]], temp = at => `${at}.${process.pid}.tmp`, { mode } = await stat(file);
    try { for (const [at, body] of all) await writeFile(temp(at), body, { mode }); for (const [at] of all) await rename(temp(at), at); } finally { for (const [at] of all) await rm(temp(at), { force: true }); }
    return { before: now, after: await readFolder(dir), next };
  });
}

/** いま、だれかが書いている途中か。 */
export const beingWritten = dir => stat(join(dir, ".uxw-lock")).then(s => Date.now() - s.mtimeMs < LOCK_OLD, () => false);

/** 変わったかを、安く見分けるための印。 */
export async function traceOf(dir) {
  const assets = await readdir(join(dir, "assets")).catch(() => []);
  return (await Promise.all([...NAMES, ...assets.sort().map(a => join("assets", a))].map(async n => { const s = await stat(join(dir, n)).catch(() => null); return s ? `${n}:${s.mtimeMs}:${s.size}` : ""; }))).join("|");
}
