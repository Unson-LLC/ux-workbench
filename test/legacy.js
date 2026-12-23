// 0.1 の形の案件。見本の画面案（board.json）は 0.1 の case.json と同じ物なので、置き直して作る。
import { cp, mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export async function legacyCase(dir) {
  const to = await mkdtemp(join(tmpdir(), "uxw-"));
  await cp(fileURLToPath(new URL("../" + dir, import.meta.url)), to, { recursive: true });
  await rm(join(to, "assets"), { recursive: true, force: true });
  await rename(join(to, "board.json"), join(to, "case.json"));
  return to;
}
