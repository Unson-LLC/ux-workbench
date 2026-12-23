import { test, expect } from "./fixtures.js";

const open = async (page, site, setup = {}) => {
  await page.goto(`${site.url}/host`);
  await page.evaluate(s => { Object.assign(host, s); host.open("bike-shop"); }, setup);
  const frame = page.frameLocator("iframe");
  await expect(frame.locator(".uxw-opt").first()).toBeAttached();
  return { frame, status: frame.locator("#uxw-status"), go: id => frame.locator(`[data-place="${id}"]`).click(), async pick(id) {
      // スマホでは1案ずつ出るので、その案まで進む
      const card = frame.locator(`.uxw-opt[data-o="${id}"]`);
      if (page.viewportSize().width < 761) for (let i = 0; i < 8 && !/is-sel/.test(await card.getAttribute("class")); i++) await frame.getByRole("button", { name: "次の案" }).click();
      await frame.locator(`[data-pick="${id}"]`).click();
    } };
};

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`埋め込み ${viewport.width}px: 選ぶ → 保存 → 開き直すと続きから`, async ({ page, site }) => {
    await page.setViewportSize(viewport);
    const w = await open(page, site);
    await expect(w.status).toHaveText("埋め込み先に保存");
    await w.go("diff"); await w.pick("diff.pair");
    await expect(w.status).toHaveText("保存しました");
    await w.pick("diff.pair"); await w.pick("diff.pair");
    await expect.poll(() => page.evaluate(() => host.store.decisions.pick.diff)).toBe("pair");
    const saves = await page.evaluate(() => host.saves);
    expect(saves[0].baseRevision).toBeNull();
    expect(saves.slice(1).every(s => s.baseRevision)).toBe(true);
    expect(await page.evaluate(() => [host.readies, host.origin])).toEqual([1, "null"]);
    await page.evaluate(() => host.open("bike-shop"));
    await expect(w.frame.locator("#uxw-send")).toHaveText("結果を渡す 1/5");
    await expect(w.status).toHaveText("埋め込み先に保存");
    await w.go("undo"); await w.pick("undo.ask");
    await expect(w.status).toHaveText("保存しました");
  });
}

test("返事が来るまで「保存しました」と出さない", async ({ page, site }) => {
  const w = await open(page, site, { mode: "hold" });
  await w.go("diff"); await w.pick("diff.pair");
  await expect(w.status).toHaveText("保存しています");
  await expect.poll(() => page.evaluate(() => typeof host.release)).toBe("function");
  await page.evaluate(() => { host.mode = "ok"; host.release(); });
  await expect(w.status).toHaveText("保存しました");
});

test("待ちきれなかった保存が後から済んだら、「保存しました」に直す", async ({ page, site }) => {
  const w = await open(page, site, { mode: "hold", init: { saveTimeoutMs: 1000 } });
  await w.go("diff"); await w.pick("diff.pair");
  await expect(w.status).toContainText("返事がありません");
  await page.evaluate(() => { host.mode = "ok"; host.release(); });
  await expect(w.status).toHaveText("保存しました");
  await w.go("undo"); await w.pick("undo.ask");
  await expect.poll(() => page.evaluate(() => host.store.decisions.pick.undo)).toBe("ask");
});

test("埋め込み先が状態を出すときは、重ねて出さず、失敗したときの操作だけを出す", async ({ page, site }) => {
  const w = await open(page, site, { init: { hostStatus: true } });
  await expect(w.status).toBeHidden();
  await w.go("diff"); await w.pick("diff.pair");
  await expect.poll(() => page.evaluate(() => host.store.decisions?.pick.diff)).toBe("pair");
  await expect(w.status).toBeHidden();
  await page.evaluate(() => { host.mode = "unavailable"; });
  await w.go("undo"); await w.pick("undo.ask");
  await expect(w.status).toContainText("この画面に残っています");
  await expect(w.status).not.toContainText("保存できていません");
  await page.evaluate(() => { host.mode = "ok"; });
  await w.frame.getByRole("button", { name: "もう一度保存" }).click();
  await expect.poll(() => page.evaluate(() => host.store.decisions.pick.undo)).toBe("ask");
  await expect(w.status).toBeHidden();
  await page.evaluate(() => { host.store.revision = "ほかの人"; });
  await w.go("pick"); await w.pick("pick.week");
  await expect(w.status).toContainText("先に結果をコピーしてください");
  await expect(w.status).not.toContainText("ほかの人が先に保存しました");
});

test("失敗しても判断は残り、もう一度保存できる", async ({ page, site }) => {
  const w = await open(page, site, { mode: "unavailable" });
  await w.go("diff"); await w.pick("diff.pair");
  await expect(w.status).toContainText("保存できていません");
  await expect(w.frame.locator('[data-o="diff.pair"]')).toHaveClass(/is-yes/);
  await page.evaluate(() => { host.mode = "ok"; });
  await w.frame.getByRole("button", { name: "もう一度保存" }).click();
  await expect(w.status).toHaveText("保存しました");
});

for (const width of [1440, 390]) test(`衝突 ${width}px: 上書きせず、その場で結果をコピーできる`, async ({ page, site }) => {
  await page.setViewportSize({ width, height: 844 });
  const w = await open(page, site);
  await w.go("diff"); await w.pick("diff.pair");
  await expect(w.status).toHaveText("保存しました");
  await page.evaluate(() => { host.store.revision = "ほかの人"; });
  await w.go("undo"); await w.pick("undo.ask");
  await expect(w.status).toContainText("ほかの人が先に保存しました");
  await expect(w.frame.getByRole("button", { name: "もう一度保存" })).toHaveCount(0);
  const count = await page.evaluate(() => host.saves.length);
  // 止まった後の変更も送らないが、コピーには入る
  await w.go("pick"); await w.pick("pick.week");
  await page.evaluate(() => { document.addEventListener("paste", e => { window.pasted = e.clipboardData.getData("text"); }); });
  await w.frame.getByRole("button", { name: "結果をコピー" }).click();
  await expect(w.frame.getByRole("button", { name: "コピーしました" })).toBeVisible();
  await page.evaluate(() => { const t = document.createElement("textarea"); document.body.prepend(t); t.focus(); });
  await page.keyboard.press("ControlOrMeta+V");
  const pasted = await page.evaluate(() => window.pasted);
  expect(pasted).toContain("決定: B 変える前に聞き直す");
  expect(pasted).toContain("決定: B 週の表から選ぶ");
  expect(await page.evaluate(() => [host.saves.length, host.store.revision])).toEqual([count, "ほかの人"]);
});

test("閲覧のみでは、画面は触れるが判断は変えられない", async ({ page, site }) => {
  const w = await open(page, site, { readOnly: true });
  await expect(w.status).toHaveText("閲覧のみ");
  await w.go("diff");
  await expect(w.frame.locator('[data-pick="diff.pair"]')).toBeDisabled();
  await w.frame.locator('.screen[data-view="diff.pair"] .cta').click();
  await expect(w.frame.locator('.screen[data-view="diff.pair"]')).toContainText("予約を変更しました");
  await page.keyboard.press("a");
  expect(await page.evaluate(() => host.saves.length)).toBe(0);
});

test("返事がない、または別の案件なら、つながっていないと出し、判断を入れさせない", async ({ page, site }) => {
  const w = await open(page, site, { mode: "silent" });
  await expect(w.status).toContainText("返事を待っています");
  await w.go("diff");
  await expect(w.frame.locator('[data-pick="diff.pair"]')).toBeDisabled();
  const other = await open(page, site, { caseId: "other" });
  await expect(other.status).toContainText("案件が違います");
});

test("中のコードは、埋め込み先に触れられない", async ({ page, site }) => {
  await open(page, site);
  const inner = page.frames().find(f => f.url().endsWith("/bike-shop"));
  const got = await inner.evaluate(() => {
    const attempt = f => { try { f(); return "触れた"; } catch (e) { return e.name; } };
    return [attempt(() => parent.document.body), attempt(() => document.cookie), attempt(() => localStorage.length), attempt(() => parent.host.store)];
  });
  expect(got).toEqual(["SecurityError", "SecurityError", "SecurityError", "SecurityError"]);
});
