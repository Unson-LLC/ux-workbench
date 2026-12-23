// 手元の serve。AI（MCPの道具）と人（画面）が、同じ案件フォルダを同時に使う。
import { test as base, expect } from "@playwright/test";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { serveCase } from "../../src/cli/serve.js";
import { createTools } from "../../src/cli/mcp.js";
import { geometry } from "./geometry.js";

const root = fileURLToPath(new URL("../../", import.meta.url));
const test = base.extend({
  shop: async ({ page }, use) => {
    const dir = await mkdtemp(join(tmpdir(), "uxw-live-")), problems = [];
    await cp(root + "examples/bike-shop", dir, { recursive: true });
    const { url, close } = await serveCase(dir, 0), tools = createTools(dir); await tools.call("read_status", {}, "試験");
    page.on("console", m => { if (["error", "warning"].includes(m.type())) problems.push(m.text()); }); page.on("pageerror", e => problems.push(String(e)));
    page.on("request", r => { if (!r.url().startsWith(url) && !/^(data|blob):/.test(r.url())) problems.push("外部の読み込み: " + r.url()); });
    const f = page.frameLocator("iframe");
    await use({
      dir, url, f, problems, disk: async () => JSON.parse(await readFile(join(dir, "case.json"), "utf8")),
      ai: async (name, args) => { const got = await tools.call(name, args, "試験"); if (got.error) throw new Error(got.error); return got.value; },
      open: async (hash = "") => { await page.goto(url + hash); await expect(f.locator('html[data-ready="1"]')).toBeAttached(); await expect(f.locator("#road .path")).toBeVisible(); }
    });
    await tools.close(); await page.close(); await close(); await rm(dir, { recursive: true });
    expect(problems).toEqual([]);
  }
});
const target = outcome => ({ item: "target", content: { view: "target", who: "お客さん", outcome, keeps: ["電話も受ける"], fails: [{ text: "電話の件数", value: null }] }, basis: ["聞き取り"] });

test("AIの変更が、読み直さずに、開いている所へ出る", async ({ page, shop }) => {
  await shop.open("#item=target"); const f = shop.f; await expect(f.locator(".dt h2")).toHaveText("目的"); await f.locator("body").evaluate(b => { b.dataset.same = "1"; });
  await shop.ai("put_artifact", { ...target("電話をかけずに、日時を変えられる"), base_version: 1 });
  await expect(f.locator(".pv")).toContainText("電話をかけずに"); await expect(f.locator("#toast")).toContainText("「目的」が新しくなった"); await expect(f.locator('body[data-same="1"]')).toBeAttached();
  await shop.ai("ask_human", { item: "work", questions: [{ text: "理由の記録は、だれが見ていますか", choices: ["店主", "だれも見ていない"] }] });
  await f.locator('[data-phase="trim"]').click(); await f.locator('.im[data-item="work"]').click(); await expect(f.locator(".d4")).toContainText("理由の記録は、だれが見ていますか");
  await expect(page).toHaveURL(/#item=work$/);
  // 画像と、動くHTMLの成果物も、開いたまま入る
  await cp(root + "examples/bike-shop/assets/new-done.png", join(shop.dir, "assets/made.png")); await writeFile(join(shop.dir, "assets/try.html"), '<!doctype html><p id="o">元</p><script>document.getElementById("o").textContent = "動いた"</script>');
  await shop.ai("put_artifact", { item: "task", base_version: 0, content: { view: "gallery", images: [{ asset: "made.png", caption: "試す画面" }] }, basis: ["撮った画面"] });
  await f.locator('[data-phase="verify"]').click(); await f.locator('.im[data-item="task"]').click(); await expect.poll(() => f.locator(".pv img").evaluate(i => i.naturalWidth)).toBeGreaterThan(0);
  await shop.ai("put_artifact", { item: "task", base_version: 1, content: { view: "html", file: "try.html" }, basis: ["作った画面"] });
  await expect(f.locator(".pv")).toContainText("画面が動きます"); await f.locator(".d2 .tx").click(); await expect(f.frameLocator(".fr").locator("#o")).toHaveText("動いた");
});

test("人の答え、確認、決定、理由が案件に残り、AIが次に読める", async ({ page, shop }) => {
  await shop.open("#item=authority"); const f = shop.f, act = (at, name) => f.locator(`${at} [data-do="${name}"]`).first().click();
  await f.locator('[data-v="前の日までならよい"]').click(); await act("#road", "answer"); await expect(f.locator("#bar .sv")).toHaveText("保存しました"); await expect(f.locator(".say")).toHaveText("UX Workbench の「任せ方」を進めて");
  expect(await shop.ai("read_status", {})).toMatchObject({ new_answers: [{ item: "authority", answer: "前の日までならよい" }] }); expect(await shop.ai("read_artifact", { item: "任せ方" })).toContain("→ 前の日までならよい（まだ中身に入っていない）");
  await f.locator('[data-phase="aim"]').click(); await f.locator('.im[data-item="target"]').click(); await act("#road", "ok"); await f.locator("#j-why").fill("店主と読んだ"); await act("#road", "read"); await expect.poll(async () => (await shop.disk()).artifacts.target.versions[0].verdict?.why).toBe("店主と読んだ");
  await f.locator('[data-phase="choose"]').click(); await f.locator('.im[data-item="decisions"]').click(); await f.locator(".d2 .tx").click(); await f.locator('[data-tab="pick"]').click(); await f.locator('[data-opt="pick.near"] [data-do=pick]').click(); await act("#dlg", "ask-ok"); await act(".opt.is-yes", "owhy"); await f.locator("#m-text").fill("迷わない"); await act("#dlg", "note-ok");
  await expect.poll(async () => (await shop.disk()).artifacts.decisions.versions.at(-1).content.choices).toMatchObject({ pick: { pick: "near" }, why: { pick: "迷わない" } });
  // 元に戻すと、案件からも消える
  await f.locator("#toast [data-do=undo]").click(); await expect.poll(async () => (await shop.disk()).artifacts.decisions.versions.at(-1).content.choices.why).toBeUndefined();
  await page.reload(); await expect(f.locator('html[data-ready="1"]')).toBeAttached(); await expect(f.locator(".is-now b").first()).toHaveText("仕事を減らし、任せ方を決める");
  await f.locator("#b-case").click(); await expect(f.locator("#pop")).toContainText("変更は、案件フォルダに残る"); await expect(f.locator("#pop [data-do=import],#pop [data-do=reset]")).toHaveCount(0);
});

test("人が書いている途中にAIが書いても、どちらも消えない", async ({ shop }) => {
  await shop.open("#item=authority"); const f = shop.f, box = f.locator("[data-draft]"); await box.fill("店に電話して"); await box.focus();
  await shop.ai("put_artifact", { ...target("新しい目的"), base_version: 1 }); await expect(f.locator("#toast")).toContainText("新しくなった"); await expect(box).toHaveValue("店に電話して"); await expect(box).toBeFocused();
  await f.locator("#road [data-do=answer]").click(); await expect.poll(async () => (await shop.disk()).asks.authority[0].answer?.text).toBe("店に電話して");
  expect((await shop.disk()).artifacts.target.versions.length).toBe(2);
});

test("自分の保存の知らせが遅れて着いても、元に戻せる", async ({ page, shop }) => {
  // 知らせだけを遅らせ、2つ目の保存の後に、1つ目の知らせが着くようにする
  await page.addInitScript(() => { const Real = window.EventSource; window.EventSource = class extends Real { set onmessage(run) { super.onmessage = e => setTimeout(() => { run(e); window.told = (window.told ?? 0) + 1; }, 1500); } }; });
  await shop.open("#item=authority"); const f = shop.f, act = name => f.locator(`#road [data-do="${name}"]`).first().click(), target = async () => (await shop.disk()).artifacts.target.versions[0].verdict;
  await f.locator('[data-v="前の日までならよい"]').click(); await act("answer"); await expect(f.locator("#bar .sv")).toHaveText("保存しました"); await page.waitForTimeout(600);
  await f.locator('[data-phase="aim"]').click(); await f.locator('.im[data-item="target"]').click(); await act("ok"); await f.locator("#j-why").fill("店主と読んだ"); await act("read"); await expect.poll(async () => (await target())?.why).toBe("店主と読んだ");
  await expect.poll(() => page.evaluate(() => window.told)).toBeGreaterThanOrEqual(3); await page.waitForTimeout(200);
  await f.locator("#b-case").click(); await f.locator("#pop [data-do=undo]").click(); await expect.poll(target).toBeFalsy();
});

test("見ている間にAIが新しい版を入れたら、見ていない版に判断を付けない", async ({ shop }) => {
  await shop.open("#item=target"); const f = shop.f; await f.locator("#road [data-do=ok]").click(); await f.locator("#j-why").fill("合っていた");
  await shop.ai("put_artifact", { ...target("別の目的"), base_version: 1 }); await f.locator("body").page().waitForTimeout(900); await expect(f.locator("#j-why")).toHaveValue("合っていた");
  await f.locator("#road [data-do=read]").click(); await expect(f.locator("#toast")).toContainText("先に新しくなっていた"); await expect(f.locator(".pv")).toContainText("別の目的");
  expect((await shop.disk()).artifacts.target.versions.map(v => [v.state, !!v.verdict])).toEqual([["Hypothesis", false], ["Hypothesis", false]]);
});

test("0.2 までにブラウザへ残した変更を、案件フォルダに入れられる", async ({ page, shop }) => {
  await shop.open(); const work = { schema: "uxw.work/1", caseId: "bike-shop", caseVersion: "2", artifacts: {}, from: {}, memo: { states: "期限切れも見る" } };
  await page.evaluate(work => new Promise(done => { const q = indexedDB.open("ux-workbench", 1); q.onupgradeneeded = () => q.result.createObjectStore("work"); q.onsuccess = () => { const t = q.result.transaction("work", "readwrite"); t.objectStore("work").put(work, "uxw:bike-shop"); t.oncomplete = () => { q.result.close(); done(); }; }; }), work);
  await page.reload(); await page.getByRole("button", { name: "案件フォルダに入れる" }).click(); await expect(page.locator("#bar")).toContainText("入れました"); expect((await shop.disk()).memo).toEqual({ states: "期限切れも見る" });
  await page.reload(); await expect(shop.f.locator("#road .path")).toBeVisible(); await expect(page.locator("#bar")).toBeHidden();
});

test("案件の書き方に誤りがある間は知らせ、直ると続きから使える", async ({ page, shop }) => {
  await shop.open("#item=target"); const file = join(shop.dir, "case.json"), was = await readFile(file, "utf8");
  await writeFile(file, "{"); await expect(page.locator("#bar")).toContainText("誤りがあります"); await writeFile(file, was); await expect(page.locator("#bar")).toBeHidden(); await expect(shop.f.locator(".dt h2")).toHaveText("目的");
  // 画面案のコードが変わったときは、枠ごと読み直し、同じ所に戻る
  await writeFile(join(shop.dir, "screen.css"), (await readFile(join(shop.dir, "screen.css"), "utf8")) + "\n.screen .added{top:0}\n"); await expect.poll(() => shop.f.locator("style").first().evaluate(e => e.textContent.includes(".added")).catch(() => false)).toBe(true); await expect(shop.f.locator(".dt h2")).toHaveText("目的");
});

for (const [width, height] of [[1440, 900], [390, 844]]) test(`AIの番の項目が、形を崩さずに出る ${width}px`, async ({ page, shop }) => {
  await page.setViewportSize({ width, height }); await shop.open("#item=task"); await expect(shop.f.locator(".say")).toBeVisible(); await page.waitForTimeout(100); expect(await shop.f.locator("body").evaluate(geometry)).toEqual([]);
});
