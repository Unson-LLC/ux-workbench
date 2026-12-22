import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { checkCase } from "./check.js";
import { buildCase } from "./build.js";
import { initCase } from "./init.js";
import { serveCase } from "./serve.js";

const USAGE = `使い方
  ux-workbench init <dir>                  ひな形を置く
  ux-workbench check <dir>                 案件を検査する
  ux-workbench build <dir> -o out.html     1つのHTMLにまとめる
  ux-workbench serve <dir> [--port 4173]   手元で開く（127.0.0.1 のみ）
`;

export async function main(argv) {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, allowPositionals: true, options: { output: { type: "string", short: "o" }, port: { type: "string", short: "p" }, help: { type: "boolean", short: "h" } } });
  } catch (error) { console.error(error.message + "\n\n" + USAGE); return 2; }
  const { values, positionals: [command, dir, ...rest] } = parsed;
  if (values.help) { console.log(USAGE); return 0; }
  const port = values.port === undefined ? 4173 : Number(values.port);
  if (!["init", "check", "build", "serve"].includes(command) || !dir || rest.length || !(Number.isInteger(port) && port >= 0 && port < 65536) || (command === "build" && !values.output)) { console.error(USAGE); return 2; }
  const report = warnings => warnings.forEach(w => console.error("注意  " + w));
  try {
    if (command === "init") {
      await initCase(dir);
      console.log(`${dir} にひな形を置きました。\n次: ux-workbench serve ${dir}`);
    } else if (command === "check") {
      const { errors, warnings } = await checkCase(dir);
      report(warnings);
      errors.forEach(e => console.error("エラー  " + e));
      if (errors.length) { console.error(`${errors.length}件を直してください`); return 1; }
      console.log("問題はありません");
    } else if (command === "build") {
      const { html, warnings } = await buildCase(dir);
      report(warnings);
      await writeFile(values.output, html);
      console.log(`${values.output} に書きました（${Math.ceil(Buffer.byteLength(html) / 1024)}KB）`);
    } else {
      const { errors, warnings } = await checkCase(dir);
      report(warnings);
      if (errors.length) { errors.forEach(e => console.error("エラー  " + e)); return 1; }
      const { url } = await serveCase(dir, port);
      console.log(`${url} で開けます。止めるときは Ctrl+C`);
      return undefined;   // 待ち続ける
    }
    return 0;
  } catch (error) { console.error(error.message); return 1; }
}
