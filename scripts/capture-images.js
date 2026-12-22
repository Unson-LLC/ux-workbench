// README の画像を、見本から撮り直す。
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { serveCase } from "../src/cli/serve.js";

const root = fileURLToPath(new URL("../", import.meta.url));
await mkdir(root + "docs/images", { recursive: true });
const browser = await chromium.launch();
async function capture(id, shots, viewport = { width: 1440, height: 900 }) {
  const { server, url } = await serveCase(root + "examples/" + id, 0);
  const page = await browser.newPage({ viewport, reducedMotion: "reduce" });
  await page.goto(url);
  for (const { name, picks = [], place } of shots) {
    for (const key of picks) { await page.locator(`#uxw-nav [data-place="${key.split(".")[0]}"]`).click(); await page.locator(`[data-pick="${key}"]`).click(); }
    await page.locator(`#uxw-nav [data-place="${place}"]`).click();
    await page.mouse.move(720, 880); await page.waitForTimeout(400);
    await page.screenshot({ path: `${root}docs/images/${name}.png` });
  }
  await page.close(); server.close();
}
await Promise.all([
  capture("bike-shop", [{ name: "bike-shop-all", picks: ["who.mix", "src.staff", "pick.week", "diff.btn"], place: "all" }, { name: "bike-shop-options", place: "pick" }]),
  capture("library-desk", [{ name: "library-desk-options", picks: ["list.split"], place: "list" }])
]);
await browser.close();
