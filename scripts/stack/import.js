// UX Stack の正本から、公開用の skills/ux-* を作る。
//   node scripts/stack/import.js <正本の skills フォルダ> [版の印]
// 正本と公開用の差は rules.json にだけ書く。正本の文は公開できないので、行（または1ファイル）の
// ハッシュで指し、置き換えた後の文だけを持つ。正本の行が変わると決まりが当たらなくなり、ここで止まる。
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL("./", import.meta.url)), out = fileURLToPath(new URL("../../skills/", import.meta.url));
export const lineHash = text => createHash("sha256").update(text).digest("hex").slice(0, 16);

const walk = dir => readdirSync(dir).flatMap(name => { const p = join(dir, name); return statSync(p).isDirectory() ? walk(p) : [p]; });

/** files は { 場所: 中身 }。決まりを当てた { 場所: 中身 } と、直すべき点を返す。 */
export function transform(files, rules, readOverride) {
  const made = {}, problems = [], used = new Set();
  for (const [file, text] of Object.entries(files)) {
    const whole = rules.files.find(r => r.file === file);
    if (whole) {
      used.add(whole);
      if (lineHash(text) !== whole.was) problems.push(`${file}: 正本が変わった。scripts/stack/${whole.with} を見直して was を新しくする（いま ${lineHash(text)}）`);
      made[file] = readOverride(whole.with);
      continue;
    }
    const own = rules.lines.filter(r => r.file === file);
    made[file] = text.split("\n").flatMap(line => {
      const rule = own.find(r => r.was === lineHash(line));
      if (!rule) return [line];
      used.add(rule);
      return rule.to === null ? [] : [rule.to];
    }).join("\n");
  }
  for (const r of [...rules.files, ...rules.lines]) if (!used.has(r)) problems.push(`${r.file}: 決まり ${r.was}（${r.why}）に当たる行が、正本に無い。いまの行を見て書き直す`);
  return { made, problems };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [from, mark] = process.argv.slice(2);
  if (!from || !existsSync(join(from, "ux-mode/references/stack.json"))) { console.error("正本の skills フォルダ（ux-mode がある所）を渡してください"); process.exit(2); }
  const names = readdirSync(from).filter(n => /^ux-[a-z]+$/.test(n));
  const files = Object.fromEntries(names.flatMap(n => walk(join(from, n))).filter(p => /\.(md|json|py)$/.test(p)).map(p => [relative(from, p), readFileSync(p, "utf8")]));
  const { made, problems } = transform(files, JSON.parse(readFileSync(join(here, "rules.json"), "utf8")), name => readFileSync(join(here, name), "utf8"));
  if (problems.length) { console.error(problems.join("\n") + "\n何も書き換えていません"); process.exit(1); }
  const temp = mkdtempSync(join(tmpdir(), "ux-stack-"));
  for (const [file, text] of Object.entries(made)) { mkdirSync(dirname(join(temp, file)), { recursive: true }); writeFileSync(join(temp, file), text); }
  for (const n of readdirSync(out).filter(n => /^ux-[a-z]+$/.test(n) && n !== "ux-workbench")) rmSync(join(out, n), { recursive: true });
  cpSync(temp, out, { recursive: true }); rmSync(temp, { recursive: true });
  if (mark) writeFileSync(fileURLToPath(new URL("../../src/board/stack-version.json", import.meta.url)), JSON.stringify({ version: mark }) + "\n");
  console.log(`skills/ に ${Object.keys(made).length} ファイルを書きました。\n続けて npm run check:private と npm run test:unit を流し、git diff を人が読んでください`);
}
