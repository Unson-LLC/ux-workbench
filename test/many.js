// 件数を変えられる案件。見本の中身を1件ずつ写して、どの成果物も同じ件数にする。
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const COUNTS = [0, 1, 28, 29, 65, 200];
const root = fileURLToPath(new URL("../", import.meta.url)), STAGES = ["onboarding", "daily", "exception", "handover", "exit"];
const times = (n, list, edit = x => x) => Array.from({ length: n }, (_, i) => edit(structuredClone(list[i % list.length]), i));

/** 成果物の中身を、n件ずつにする。content は 成果の名前 → 中身。 */
export function manyContents(content, n) {
  const c = structuredClone(content), some = k => c[k];
  const num = (key, k = "id") => (x, i) => ({ ...x, [k]: `${key}-${i + 1}` });
  some("evidence").facts = times(n, some("evidence").facts, num("E")); some("context").roles = times(n, some("context").roles, num("R"));
  const nodes = times(n, some("states").nodes, (x, i) => ({ ...x, id: "n" + i, col: i % 5, row: Math.floor(i / 5) }));
  Object.assign(some("states"), { nodes, edges: nodes.slice(1).map((x, i) => ({ from: nodes[i].id, to: x.id, label: "次へ" })) });
  some("rules").rules = times(n, some("rules").rules, (x, i) => ({ ...x, hit: i % 3 !== 0 })); some("target").fails = times(n, some("target").fails); some("work").rows = times(n, some("work").rows); some("authority").acts = times(n, some("authority").acts, (x, i) => i % 2 ? x : { ...x, undo: null });
  some("experience").stories = times(n, some("experience").stories, (x, i) => ({ ...x, id: `S-${i + 1}`, stage: STAGES[i % 5] })); some("objects").objects = times(n, some("objects").objects, (x, i) => ({ ...x, name: `${x.name}${i + 1}` }));
  some("ia").places = times(n, some("ia").places); some("ia").judgments = times(n, some("ia").judgments); some("flow").flows = times(n, some("flow").flows, num("F")); some("content").rows = times(n, some("content").rows);
  some("tokens").colors = times(n, some("tokens").colors); some("tokens").type = times(n, some("tokens").type); some("mock").images = times(n, some("mock").images); some("mock").fixed_values.values = times(n, some("mock").fixed_values.values);
  some("issues").screens = times(Math.min(n, 1), some("issues").screens, x => ({ ...x, pins: times(n, x.pins, (p, i) => ({ ...p, x: .05 + (i % 10) * .1, y: .02 + Math.floor(i / 10) * .045 })) }));
  some("decisions").ledger.decisions = times(n, some("decisions").ledger.decisions, num("D")); some("decisions").ledger.sources = some("decisions").ledger.sources.map((s, i) => ({ ...s, ids: i ? [] : some("decisions").ledger.decisions.map(d => d.id) }));
  return c;
}
export async function sampleContents() { const c = JSON.parse(await readFile(join(root, "examples/bike-shop/case.json"), "utf8")); return Object.fromEntries(Object.entries(c.artifacts).map(([k, a]) => [k, a.versions.at(-1).content])); }

/** n件ずつの案件フォルダ。board が無ければ、決めたことは台帳だけになる。 */
export async function manyCase(n, { board = false } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "uxw-many-")), file = join(dir, "case.json"); await cp(join(root, "examples/bike-shop"), dir, { recursive: true });
  const c = JSON.parse(await readFile(file, "utf8")), content = manyContents(await sampleContents(), n);
  for (const [k, a] of Object.entries(c.artifacts)) for (const v of a.versions) v.content = structuredClone(content[k]);
  if (!board) { for (const f of ["board.json", "screen.js", "screen.css"]) await rm(join(dir, f)); delete c.artifacts.surface; for (const a of Object.values(c.artifacts)) for (const v of a.versions) delete v.inputs?.surface; for (const v of c.artifacts.decisions.versions) delete v.content.choices; }
  c.title = `${n}件の案件`; await writeFile(file, JSON.stringify(c)); return dir;
}
