import { cp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const template = fileURLToPath(new URL("../../templates/basic/", import.meta.url));

/** ひな形を置く。中身のあるフォルダには書かない。 */
export async function initCase(dir) {
  await mkdir(dir, { recursive: true });
  if ((await readdir(dir)).length) throw new Error(`${dir} は空ではありません。新しいフォルダを指定してください`);
  await cp(template, dir, { recursive: true });
  const id = basename(resolve(dir)).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+|-+$/g, "").slice(0, 40) || "my-case";
  const file = join(dir, "case.json");
  await writeFile(file, (await readFile(file, "utf8")).replace('"id": "my-case"', `"id": "${id}"`));
  return id;
}
