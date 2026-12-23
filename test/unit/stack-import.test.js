import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lineHash, transform } from "../../scripts/stack/import.js";

test("取り込みの決まり: 当たる行だけを直し、正本が変わって当たらなくなったら止まる", () => {
  const rules = { files: [{ file: "b.json", was: lineHash("元"), why: "例", with: "b.json" }], lines: [{ file: "a.md", was: lineHash("内輪の文"), why: "例", to: "一般の文" }, { file: "a.md", was: lineHash("消す文"), why: "例", to: null }] };
  assert.deepEqual(transform({ "a.md": "前\n内輪の文\n消す文\n後", "b.json": "元" }, rules, () => "公開用"), { made: { "a.md": "前\n一般の文\n後", "b.json": "公開用" }, problems: [] });
  assert.equal(transform({ "a.md": "前\n内輪の文を変えた\n消す文", "b.json": "別" }, rules, () => "公開用").problems.length, 2);
});

test("同梱した UX Stack は、取り込みの決まりの結果と食い違わない", () => {
  const rules = JSON.parse(readFileSync(new URL("../../scripts/stack/rules.json", import.meta.url), "utf8")), skill = f => readFileSync(new URL("../../skills/" + f, import.meta.url), "utf8");
  for (const { file, to } of rules.lines) if (to !== null) assert.ok(skill(file).split("\n").includes(to), `${file}: 手で直した跡がある。scripts/stack/rules.json で直す`);
  for (const r of rules.files) assert.equal(skill(r.file), readFileSync(new URL("../../scripts/stack/" + r.with, import.meta.url), "utf8"));
});
