import { cp, mkdir, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const own = fileURLToPath(new URL("../../skills/", import.meta.url));

/** UX Stack と手引きのスキルを、AIのスキル置き場へ写す。同じ名前の物があれば、何も書かずに止まる。 */
export async function copySkills(dir) {
  const names = (await readdir(own)).filter(n => n.startsWith("ux-")), taken = names.filter(n => existsSync(join(dir, n)));
  if (taken.length) throw new Error(`${dir} に同じ名前のスキルがあります: ${taken.join("、")}\n上書きしません。古い物をどけてから、もう一度実行してください`);
  await mkdir(dir, { recursive: true });
  for (const n of names) await cp(join(own, n), join(dir, n), { recursive: true, filter: from => !from.includes("__pycache__") });
  return names;
}
