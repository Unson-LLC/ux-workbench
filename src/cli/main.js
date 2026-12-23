import { writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { checkCase } from "./check.js";
import { buildCase } from "./build.js";
import { initCase } from "./init.js";
import { serveCase } from "./serve.js";
import { runMcp } from "./mcp.js";
import { importWork, upgradeCase } from "./move.js";
import { copySkills } from "./skills.js";
import { openBrowser, startPage } from "./start.js";
import { endCleanly } from "./presence.js";

const USAGE = `使い方
  npx @unson/ux-workbench                             始める。見本を触るか、自分の題材で始めるかを、画面で選ぶ
  npx @unson/ux-workbench init <dir> --title 名前 [--route redesign]   空の案件を置く
  npx @unson/ux-workbench init <dir>                  書き方の例が入ったひな形を置く
  npx @unson/ux-workbench mcp <dir>                   AIをつなぐ（MCP、標準入出力）
  npx @unson/ux-workbench check <dir>                 案件を検査する
  npx @unson/ux-workbench build <dir> -o out.html     1つのHTMLにまとめる
  npx @unson/ux-workbench serve <dir> [--port 4173]   手元で開く（127.0.0.1 のみ）。答えと変更は案件に残る
  npx @unson/ux-workbench import <変更.json> <dir>    画面で書き出した変更を、案件に入れる
  npx @unson/ux-workbench skills <dir>                UX Stack と手引きのスキルを写す
  npx @unson/ux-workbench upgrade <旧> <新> [--decisions 判断.json]   0.1 の案件を、いまの形に移す

npx ux-workbench は別の作者のものです。必ず @unson/ を付けてください。
`;

export async function main(argv) {
  let parsed;
  try {
    parsed = parseArgs({ args: argv, allowPositionals: true, options: { output: { type: "string", short: "o" }, port: { type: "string", short: "p" }, title: { type: "string" }, route: { type: "string", multiple: true }, decisions: { type: "string" }, "no-open": { type: "boolean" }, help: { type: "boolean", short: "h" } } });
  } catch (error) { console.error(error.message + "\n\n" + USAGE); return 2; }
  const { values, positionals: [command = "start", dir, second, ...rest] } = parsed;
  if (values.help) { console.log(USAGE); return 0; }
  const port = values.port === undefined ? 4173 : Number(values.port);
  if (command === "start" && !dir && Number.isInteger(port) && port >= 0 && port < 65536) {
    try {
      endCleanly(); const { url } = await startPage(process.cwd(), port);
      console.log(`${url} を開いてください。このコマンドは、使い終わるまで動かしたままにします（止めるときは Ctrl+C）`);
      if (process.stdout.isTTY && !values["no-open"] && !process.env.CI) openBrowser(url);
      return undefined;
    } catch (error) { console.error(error.message); return 1; }
  }
  if (!["init", "check", "build", "serve", "mcp", "import", "skills", "upgrade"].includes(command) || !dir || ["import", "upgrade"].includes(command) !== !!second || rest.length || !(Number.isInteger(port) && port >= 0 && port < 65536) || (command === "build" && !values.output)) { console.error(USAGE); return 2; }
  const report = warnings => warnings.forEach(w => console.error("注意  " + w));
  try {
    if (command === "init") {
      await initCase(dir, { title: values.title, routes: values.route });
      console.log(`${dir} に${values.title === undefined ? "ひな形" : "空の案件"}を置きました。\n次: npx @unson/ux-workbench serve ${dir}`);
    } else if (command === "mcp") {
      await runMcp(dir);
    } else if (command === "check") {
      const { errors, warnings, next, gaps } = await checkCase(dir);
      report(warnings);
      errors.forEach(e => console.error("エラー  " + e));
      if (errors.length) { console.error(`${errors.length}件を直してください`); return 1; }
      console.log("形に問題はありません");
      if (gaps) {
        gaps.forEach(g => console.log("見落とし  " + g.text));
        console.log(next ? `次: ${next.key}（${next.who === "human" ? "人の番" : "AIの番"}）` : "次: この経路でやることは残っていない");
      }
    } else if (command === "build") {
      const { html, warnings } = await buildCase(dir);
      report(warnings);
      await writeFile(values.output, html);
      console.log(`${values.output} に書きました（${Math.ceil(Buffer.byteLength(html) / 1024)}KB）`);
    } else if (command === "import") {
      const { left, dropped } = await importWork(dir, second);
      console.log(`${second}/case.json に変更を入れました`);
      if (left.length) console.error(`注意  案件の側が新しいため、入れなかった物: ${left.join("、")}`);
      if (dropped) console.error(`注意  いまの案件に当てはまらない判断を${dropped}件外しました`);
    } else if (command === "skills") {
      console.log(`${dir} に ${(await copySkills(dir)).length}個のスキルを置きました`);
    } else if (command === "upgrade") {
      const { dropped } = await upgradeCase(dir, second, values.decisions);
      console.log(`${second} に、いまの形の案件を置きました。元のフォルダは変えていません。\n次: npx @unson/ux-workbench serve ${second}`);
      if (dropped) console.error(`注意  いまの案件に当てはまらない判断を${dropped}件外しました`);
    } else {
      const { errors, warnings } = await checkCase(dir);
      report(warnings);
      if (errors.length) { errors.forEach(e => console.error("エラー  " + e)); return 1; }
      endCleanly(); const { url } = await serveCase(dir, port);
      console.log(`${url} で開けます。画面での答えと変更は、案件フォルダに残ります。止めるときは Ctrl+C`);
      return undefined;   // 待ち続ける
    }
    return 0;
  } catch (error) { console.error(error.message); return 1; }
}
