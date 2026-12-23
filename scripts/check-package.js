// 配布物に入るファイルの一覧が、控え（scripts/package-files.txt）と同じかを見る。違えば落ちる。
//   node scripts/check-package.js           確かめる
//   node scripts/check-package.js --write   意図して変えたとき、控えを書き直す
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url)), note = root + "scripts/package-files.txt";
/** npm が実際に入れるファイルの一覧。 */
export function packed(dir = root) {
  const got = JSON.parse(execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26, shell: process.platform === "win32" }));
  return [Array.isArray(got) ? got[0] : Object.values(got)[0]].flatMap(p => p.files.map(f => f.path)).sort();
}
export const expected = () => readFileSync(note, "utf8").split("\n").filter(Boolean);
export function difference(now, want) { return [...now.filter(f => !want.includes(f)).map(f => `余計: ${f}`), ...want.filter(f => !now.includes(f)).map(f => `足りない: ${f}`)]; }

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const now = packed();
  if (process.argv.includes("--write")) { writeFileSync(note, now.join("\n") + "\n"); console.log(`${now.length}ファイルの一覧を書きました`); }
  else {
    const wrong = difference(now, expected());
    if (wrong.length) { console.error(wrong.join("\n") + "\n配布物が控えと違います。意図した変更なら node scripts/check-package.js --write で控えを直してください"); process.exit(1); }
    console.log(`配布物は控えのとおりです（${now.length}ファイル）`);
  }
}
