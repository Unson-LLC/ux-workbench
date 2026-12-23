// 配布物。0.2.0 に、試験で生まれた .pyc が混ざったことがある。
import { test } from "node:test";
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { difference, expected, packed } from "../../scripts/check-package.js";

const root = fileURLToPath(new URL("../../", import.meta.url));

test("配布物の一覧が、控えと同じ", () => assert.deepEqual(difference(packed(), expected()), []));

test("試験で生まれたファイルがあっても、配布物に入らない。知らないファイルは見つける", async t => {
  const dir = await mkdtemp(join(tmpdir(), "uxw-pack-")); t.after(() => rm(dir, { recursive: true }));
  for (const f of ["package.json", ...expected()]) { await mkdir(join(dir, f, ".."), { recursive: true }); await cp(join(root, f), join(dir, f)); }
  await mkdir(join(dir, "skills/ux-mode/scripts/__pycache__")); await writeFile(join(dir, "skills/ux-mode/scripts/__pycache__/plan.cpython-312.pyc"), "x"); await writeFile(join(dir, "skills/ux-mode/scripts/plan.pyc"), "x");
  assert.deepEqual(difference(packed(dir), expected()), []);
  await writeFile(join(dir, "src/cli/left.log"), "x"); assert.deepEqual(difference(packed(dir), expected()), ["余計: src/cli/left.log"]);
});
