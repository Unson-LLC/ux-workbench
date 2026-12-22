// 公開してはいけないものが混ざっていないかを見る。
//   node scripts/check-private.js             追跡しているファイル
//   node scripts/check-private.js --history   これまでの全commit（本文、作者、差分）も
// 組織に固有の名前は、ここに書くと漏れるので、環境変数 UXW_PRIVATE_TERMS か、
// 追跡しないファイル .private-terms に1行1語で置く。見つけても語そのものは出さない。
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 });
const HOSTS = /^(127\.0\.0\.1|localhost|github\.com|docs\.github\.com|www\.w3\.org|keepachangelog\.com|semver\.org|registry\.npmjs\.org|docs\.npmjs\.com|img\.shields\.io|claude\.com|nodejs\.org|opencollective\.com|[a-z0-9.-]+\.(invalid|example|test)|(www\.)?example\.(com|org|net))$/i;
const RULES = [
  ["秘密の鍵らしい文字列", /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_\w{20,}|sk-[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|xox[abpr]-[\w-]{10,}|npm_[A-Za-z0-9]{30,}|eyJ[\w-]{20,}\.[\w-]{20,})|-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["個人のフォルダ", /(\/Users\/|\/home\/|[A-Z]:\\Users\\)(?!runner\b)[A-Za-z0-9._-]+/],
  ["メールアドレス", /[A-Za-z0-9._%+-]+@(?!users\.noreply\.github\.com|anthropic\.com)[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/],
  ["社内のアドレス", /\b(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})\b|\.(internal|corp|local)\b(?!\.html)/],
  ["課題番号らしい文字列", /\b(?!(?:UTF|SHA|ISO|MIT|CVE|RFC|HTTP|ES|AES|X|A|ID|CC|BY|BSD|Apache)-)[A-Z]{2,10}-\d{1,6}\b/]
];
const terms = [process.env.UXW_PRIVATE_TERMS ?? "", existsSync(".private-terms") ? readFileSync(".private-terms", "utf8") : ""].join("\n").split("\n").map(t => t.trim().toLowerCase()).filter(Boolean);

export function inspect(text, where) {
  const found = [];
  text.split("\n").forEach((line, i) => {
    const at = `${where}:${i + 1}`;
    for (const [name, pattern] of RULES) if (pattern.test(line)) found.push(`${at}: ${name}`);
    for (const [, host] of line.matchAll(/https?:\/\/([A-Za-z0-9.-]+)/g)) if (!HOSTS.test(host)) found.push(`${at}: 許可していない外部のURL`);
    const low = line.toLowerCase();
    terms.forEach((t, n) => { if (low.includes(t)) found.push(`${at}: 非公開の語 #${n + 1}`); });
  });
  return found;
}

if (process.argv[1]?.endsWith("check-private.js")) {
  const found = [];
  const skip = f => /\.(png|jpg|gif|webp)$/.test(f) || f === "package-lock.json";
  for (const f of git("ls-files", "-z").split("\0").filter(Boolean)) {
    found.push(...inspect(f, "ファイル名 " + f));
    if (!skip(f) && existsSync(f)) found.push(...inspect(readFileSync(f, "utf8"), f));
  }
  if (process.argv.includes("--history")) {
    const log = git("log", "HEAD", "-p", "--no-color", "--format=commit %h%n%an%n%ae%n%B", "--", ".", ":!package-lock.json");
    log.split(/^(?=commit [0-9a-f]{7,}$)/m).forEach(c => found.push(...inspect(c, "履歴 " + c.slice(7, 14))));
  }
  if (found.length) { console.error([...new Set(found)].join("\n")); process.exit(1); }
  console.log(`混入は見つかりませんでした（非公開の語 ${terms.length}件${process.argv.includes("--history") ? "、履歴を含む" : ""}）`);
}
