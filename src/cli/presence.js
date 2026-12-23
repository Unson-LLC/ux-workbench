// だれが案件を開いているか。AIの口（mcp）と画面（serve）が、案件フォルダに小さな札を置いて知らせ合う。
// 書けなくても、仕事は止めない。札を置いたプロセスがもう無ければ、無い物として扱う。
import { readFile, rename, writeFile } from "node:fs/promises";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const file = (dir, kind) => join(dir, `.uxw-${kind}.json`), mine = new Set();
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === "EPERM"; } };
function clear(at) { mine.delete(at); try { if (JSON.parse(readFileSync(at, "utf8")).pid === process.pid) rmSync(at, { force: true }); } catch { /* もう無い */ } }
let hooked = false;

export async function putTag(dir, kind, value) {
  const at = file(dir, kind), temp = `${at}.${process.pid}`;
  if (!hooked) { hooked = true; process.on("exit", () => mine.forEach(clear)); }
  try { await writeFile(temp, JSON.stringify({ ...value, pid: process.pid })); await rename(temp, at); mine.add(at); } catch { rmSync(temp, { force: true }); }
}
export async function readTag(dir, kind) { try { const v = JSON.parse(await readFile(file(dir, kind), "utf8")); return Number.isInteger(v.pid) && alive(v.pid) ? v : null; } catch { return null; } }
export const dropTag = (dir, kind) => clear(file(dir, kind));
/** Ctrl+C でも、札と一時フォルダを片付けて終わる。 */
export function endCleanly() { for (const [name, code] of [["SIGINT", 130], ["SIGTERM", 143]]) process.once(name, () => process.exit(code)); }
