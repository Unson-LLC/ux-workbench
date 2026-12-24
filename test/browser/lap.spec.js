// 入口から1枚まで。人の役を画面で、AIの役をMCPの道具でする。
import { test as base, expect } from "@playwright/test";
import { cp, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startPage } from "../../src/cli/start.js";
import { createTools } from "../../src/cli/mcp.js";
import { draft, trouble } from "../lap-draft.js";
import { geometry } from "./geometry.js";

const test = base.extend({ entry: async ({ page }, use) => {
  const parent = await mkdtemp(join(tmpdir(), "uxw-entry-")), s = await startPage(parent, 0), problems = [];
  page.on("console", m => { if (["error", "warning"].includes(m.type())) problems.push(m.text()); }); page.on("pageerror", e => problems.push(String(e))); page.on("request", r => { if (!/^(http:\/\/127\.0\.0\.1:|data:|blob:)/.test(r.url())) problems.push("外部の読み込み: " + r.url()); });
  await page.goto(s.url); await use({ parent, url: s.url, f: page.frameLocator("iframe") }); await page.close(); await s.close(); await rm(parent, { recursive: true }); expect(problems).toEqual([]);
} });

test("1280×800: 案の画面を下まで見ながら選べて、答えで崩れた推薦は印が変わる", async ({ page, entry: { f } }) => {
  await page.setViewportSize({ width: 1280, height: 800 }); await page.locator("[data-sample=lap]").click(); await f.locator("[data-do=lap-answer]").click(); await expect(f.locator(".tg")).toHaveText("AIの推薦"); await expect(f.locator('[data-opt="send"] [data-do=lap-pick]')).toBeInViewport({ ratio: 1 });
  await f.locator('[data-lap="ask"]').click(); await f.locator('[data-v="迎えの直前"]').click(); await f.locator('[data-v="手が空いたときだけ"]').click(); await f.locator("[data-do=lap-answer]").click(); await expect(f.locator(".tg")).toHaveText("答えの前の推薦");
  await f.locator("#road").evaluate(r => { const e = r.querySelector(".op-s"); r.scrollTop += e.getBoundingClientRect().bottom - r.getBoundingClientRect().bottom + 4; });
  for (const id of ["send", "agree", "soon"]) { await expect(f.locator(`[data-opt="${id}"] [data-do=lap-pick]`)).toBeInViewport({ ratio: 1 }); await expect(f.locator(`[data-opt="${id}"] .op-s`)).toBeInViewport({ ratio: .99 }); }
  const [bar, screen] = await Promise.all([f.locator(".op header").first().boundingBox(), f.locator(".op-s").first().boundingBox()]); expect(bar.y + bar.height).toBeLessThanOrEqual(screen.y + 1);
  await f.locator('[data-opt="send"] [data-value="17:00"]').click(); await f.locator('[data-opt="send"] [data-go="sent"]').click(); await expect(f.locator('[data-opt="send"] .big')).toHaveText("17:00 に変更");
  await f.locator('[data-opt="soon"] [data-do=lap-pick]').click(); await expect(f.locator(".sh-g li", { hasText: "先生は、夕方でも" })).toContainText("頼んだ人は「手が空いたときだけ」と答えた。現場ではまだ確かめていない"); await expect(f.locator(".sh-g li", { hasText: "先生は、夕方でも" }).locator(".is-key")).toHaveCount(0);
  const tops = await f.locator(".sh-w li b").evaluateAll(l => l.map(e => e.getBoundingClientRect().top)); expect(new Set(tops).size).toBe(1);
});

test("選ぶと、案件と画面の「確かめ方」が「人が選んだ」になり、元に戻すか取り消すと残らない", async ({ page, entry: { parent, f } }) => {
  const NOT_YET = "案を並べただけ。まだ選んでいない", dir = join(parent, "ux-case"), kept = async () => { const { check, content } = JSON.parse(await readFile(join(dir, "case.json"), "utf8")).artifacts.decisions.versions.at(-1); return [content.choices.pick.way ?? null, check]; };
  await cp(new URL("../../examples/pickup-change", import.meta.url), dir, { recursive: true }); await page.reload(); await page.locator("#cases button").click(); await f.locator("[data-do=lap-answer]").click(); expect(await kept()).toEqual([null, NOT_YET]);
  await f.locator('[data-opt="soon"] [data-do=lap-pick]').click(); await expect.poll(kept).toEqual(["soon", "人が選んだ"]); await f.locator("#b-case").click(); await f.locator("#pop [data-do=undo]").click(); await expect.poll(kept).toEqual([null, NOT_YET]);
  await f.locator("[data-do=lap-answer]").click(); await f.locator('[data-opt="soon"] [data-do=lap-pick]').click(); await expect.poll(kept).toEqual(["soon", "人が選んだ"]); await f.locator("[data-view=map]").click(); await f.locator('[data-art="decisions"]').click(); await expect(f.locator("#stage .ins")).toContainText("人が選んだ"); await expect(f.locator("#stage .ins")).not.toContainText("まだ選んでいない");
  await f.locator('[data-tab="way"]').click(); await f.locator('[data-opt="way.soon"] [data-do=pick]').click(); await expect.poll(kept).toEqual([null, NOT_YET]); await expect(f.locator("#stage .ins")).toContainText(NOT_YET);
});

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`見本: AI無しで、問い、案、1枚、深める所まで行ける ${width}px`, async ({ page, entry: { parent, f } }) => {
    const sound = async () => { await page.waitForTimeout(120); expect(await f.locator("body").evaluate(geometry)).toEqual([]); };
    await page.setViewportSize({ width, height }); await page.locator("[data-sample=lap]").click(); await expect(f.locator("h1")).toHaveText("見落としていませんか"); await sound();
    await f.locator('[data-v="迎えの直前"]').click(); await f.locator("[data-do=lap-answer]").click(); await expect(f.locator(".op")).toHaveCount(3); await expect(f.locator('[data-opt="send"] dl')).toContainText("直前に送っても、先生が一覧を見る前に着いてしまう"); await sound();
    const a = f.locator('[data-opt="send"]'); await expect(a.locator('[data-go="sent"]')).toBeDisabled(); await a.locator('[data-value="17:00"]').click(); await a.locator("input").pressSequentially("祖母"); await expect(a.locator("input")).toBeFocused(); await a.locator('[data-go="sent"]').click(); await expect(a.locator(".big")).toHaveText("17:00 に変更"); await expect(a.locator(".card")).toContainText("祖母");
    await f.locator('[data-opt="soon"] [data-do=lap-pick]').click(); await expect(f.locator(".sh-o b")).toContainText("着く前に知らせる"); await expect(f.locator(".sh-g")).toContainText("選んだ案が頼っている"); await expect(f.locator(".sh-r")).toHaveCount(2); await expect(f.locator(".dp-r li")).toHaveCount(6); await sound();
    await f.locator("[data-deep]").first().click(); await expect(f.locator(".dt h2")).toHaveText("事実"); await expect(f.locator(".nx")).toHaveCount(1); await expect(f.locator(".is-focus")).toContainText("「事実」を深める"); await expect(f.locator(".is-focus .nx-w")).toContainText("推測"); await expect(f.locator(".d4")).toHaveCount(0); await expect(f.locator(".is-focus [data-do=ok]")).toBeVisible(); await sound(); if (width < 760) await f.locator(".dt .bk").click(); await f.locator("[data-view=lap]").click(); await expect(f.locator(".sh")).toBeVisible(); expect(await readdir(parent)).toEqual([]);
  });

  test(`材料が無くても、1文だけで始められる ${width}px`, async ({ page, entry: { parent, f } }) => {
    await page.setViewportSize({ width, height }); await page.locator("#trouble").fill(trouble); await page.locator("#new .pri").click(); await expect(page.locator(".er")).toContainText("「無い」を選べます"); await page.locator("[data-kind=none]").click(); await page.locator("#new .pri").click(); await expect(f.locator("#cn-line")).toBeVisible();
    const tools = createTools(join(parent, "ux-case")), { value } = await tools.call("read_status", {}, "試験"); expect(value.lap.material).toEqual({ trouble, none: true }); await tools.close();
  });

  test(`自分の題材: つなぎ方が出て、つながると変わり、下書きが自動で出て、ファイルになる ${width}px`, async ({ page, entry: { parent, f } }) => {
    await page.setViewportSize({ width, height }); await page.locator("#new .pri").click(); await expect(page.locator(".er")).toContainText("1文で"); await page.locator("#trouble").fill(trouble); await page.locator("[data-kind=text]").click(); await page.locator("#text").fill("変更は電話だけで受けている"); await page.locator("#new .pri").click();
    await expect(f.locator("#cn-line")).toContainText("claude mcp add ux-case"); await f.locator('[data-ai="codex"]').click(); await expect(f.locator("#cn-line")).toContainText("codex mcp add"); expect(await f.locator("body").evaluate(geometry)).toEqual([]);
    const dir = join(parent, "ux-case"), tools = createTools(dir), ai = async (name, args = {}) => { const got = await tools.call(name, args, "試験"); if (got.error) throw new Error(got.error); };
    await tools.hello("claude-code"); await expect(f.locator("h1")).toHaveText("つながった。あとは頼むだけ"); await ai("read_status"); await ai("read_status"); await expect(f.locator("h1")).toHaveText("Claude Code が下書きを作っている"); await ai("draft_first_lap", draft()); await expect(f.locator(".ms-c.is-big")).toContainText("迎えに来る人が変わる");
    await f.locator("[data-do=lap-answer]").click(); await f.locator('[data-opt="send"] [data-do=lap-pick]').click(); await expect(f.locator(".sh")).toBeVisible(); await expect.poll(async () => JSON.parse(await readFile(join(dir, "case.json"), "utf8")).artifacts.decisions.versions.at(-1).content.choices.pick.way).toBe("send");
    const [file] = await Promise.all([page.waitForEvent("download"), f.locator("[data-do=lap-file]").click()]), html = await readFile(await file.path(), "utf8"); await tools.close();
    // 受け取った人は、1枚から見て、案を触れる
    const other = await page.context().newPage(); await other.route("http://127.0.0.1:1/", r => r.fulfill({ contentType: "text/html; charset=utf-8", body: html })); await other.goto("http://127.0.0.1:1/"); await expect(other.locator(".sh-o b")).toContainText("時刻を送る"); await other.locator('.sh [data-value="18:00"]').click(); await other.locator('.sh [data-go="sent"]').click(); await expect(other.locator(".sh .big")).toHaveText("18:00 に変更"); await other.close();
  });
}
