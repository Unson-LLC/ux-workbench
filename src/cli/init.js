import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { WORKBENCH_SCHEMA } from "../board/work.js";
import { loadStack } from "../board/stack.js";
import { pretty } from "./move.js";

const template = fileURLToPath(new URL("../../templates/basic/", import.meta.url));

/** 案件を置く。title を渡すと、中身の無い案件から始める。渡さなければ、書き方の例が入ったひな形を写す。中身のあるフォルダには書かない。 */
export async function initCase(dir, { title, routes } = {}) {
  const books = Object.keys(loadStack().stack.playbooks), wrong = (routes ?? []).filter(r => !books.includes(r));
  if (wrong.length) throw new Error(`${wrong.join("、")} という進め方はありません。使えるのは ${books.join("、")}`);
  if (routes && !title) throw new Error("--route は --title と一緒に使ってください");
  if (title !== undefined && (!title.trim() || title.length > 40)) throw new Error("--title は、40文字までにしてください");
  await mkdir(dir, { recursive: true });
  if ((await readdir(dir)).some(n => !n.startsWith(".uxw-"))) throw new Error(`${dir} は空ではありません。新しいフォルダを指定してください`);
  const id = basename(resolve(dir)).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+|-+$/g, "").slice(0, 40) || "my-case", file = join(dir, "case.json");
  if (title) {
    await mkdir(join(dir, "assets"));
    await writeFile(file, pretty({ schema: WORKBENCH_SCHEMA, id, version: "1", title: title.trim(), routes: routes?.length ? routes : ["redesign"], artifacts: {} }));
    return id;
  }
  await cp(template, dir, { recursive: true });
  await writeFile(file, (await readFile(file, "utf8")).replace('"id": "my-case"', `"id": "${id}"`));
  return id;
}
