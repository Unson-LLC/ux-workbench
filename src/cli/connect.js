// AIごとのつなぎ方1行と、そのまま頼める1文。
import { readFileSync } from "node:fs";
import { basename, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("../../bin/ux-workbench.js", import.meta.url)), { name, version } = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));
/** 配布物なら npx、手元に写した物なら node で動かす。版は、いま開いている画面とそろえる。 */
const command = dir => bin.includes(`${sep}node_modules${sep}`) ? ["npx", "-y", `${name}@${version}`, "mcp", dir] : ["node", bin, "mcp", dir];
const quoted = s => /^[\w@./:+-]+$/.test(s) ? s : process.platform === "win32" ? `"${s}"` : `'${s.replaceAll("'", "'\\''")}'`;
export const ASK_LAP = "UX Workbench の「まず1周」を進めて", ASK_NEXT = "UX Workbench の案件の続きを進めて";

export function connectInfo(dir, { lap = false } = {}) {
  const at = resolve(dir), id = basename(at).replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "") || "ux-workbench", run = command(at), line = run.map(quoted).join(" "), then = process.platform === "win32" ? ";" : "&&";
  const how = "新しいターミナルに貼って、Enter を押す", note = "道具を使ってよいか聞かれたら、許可する";
  return {
    ask: lap ? ASK_LAP : ASK_NEXT,
    tools: [
      { id: "claude", name: "Claude Code", how, line: `claude mcp add ${id} -- ${line} ${then} claude`, note },
      { id: "codex", name: "Codex", how, line: `codex mcp add ${id} -- ${line} ${then} codex`, note },
      { id: "other", name: "Cursor・ほか", how: "AIの MCP の設定に足して、AIを開き直す", line: JSON.stringify({ mcpServers: { [id]: { command: run[0], args: run.slice(1) } } }), note }
    ]
  };
}
