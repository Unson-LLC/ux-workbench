import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const COMMAND = /(?<!npx @unson\/)\bux-workbench +(?:init|check|build|serve|import|skills|upgrade)\b/;
const BARE = /npx (?:-\S+ +)*ux-workbench\b/;
const NOTE = /別の作者|different author/;   // 「付けないと別の物が動く」と知らせる行だけは、付かない形を書いてよい

function wrong(text) {
  return text.split("\n").flatMap((line, i) =>
    COMMAND.test(line) || (BARE.test(line) && !NOTE.test(line)) ? [`${i + 1}: ${line.trim()}`] : []);
}

test("利用者に見せるコマンドは、npx @unson/ux-workbench で始まる", () => {
  for (const bad of ["次: ux-workbench serve x", "`ux-workbench build x`", "npx ux-workbench init x", "npx -y ux-workbench", "@unson/ux-workbench init x"]) assert.equal(wrong(bad).length, 1, bad);
  for (const good of ["npx @unson/ux-workbench init x", "node bin/ux-workbench.js check x", "手引き `ux-workbench` を置く", "cd ux-workbench"]) assert.deepEqual(wrong(good), [], good);

  const files = ["README.md", "README.en.md", "CHANGELOG.md", "CONTRIBUTING.md", ...["bin", "src", "docs", "skills", "templates", "examples"].flatMap(dir =>
    readdirSync(join(root, dir), { recursive: true, withFileTypes: true }).filter(e => e.isFile() && /\.(md|js|json|html|css|py|ya?ml|txt)$/.test(e.name)).map(e => join(dir, e.parentPath.slice(join(root, dir).length), e.name)))];
  assert.deepEqual(files.flatMap(f => wrong(readFileSync(join(root, f), "utf8")).map(x => `${f}:${x}`)), []);
  for (const f of ["README.md", "README.en.md", "src/cli/main.js"]) assert.match(readFileSync(join(root, f), "utf8"), NOTE, `${f} に、別の作者の同名パッケージの注意がない`);
});
