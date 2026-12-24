import { test, expect, place, view } from "./fixtures.js";

const SIZES = { "1440px": { width: 1440, height: 900 }, "1280x720": { width: 1280, height: 720 }, "390px": { width: 390, height: 844 } };

for (const [size, viewport] of Object.entries(SIZES)) for (const id of ["bike-shop", "library-desk", "my-case"]) {
  test(`${id} ${size}: どの場所でも、はみ出しと見切れがない`, async ({ page, site }) => {
    await page.setViewportSize(viewport);
    await page.goto(`${site.url}/${id}`);
    const places = await page.locator("#uxw-nav [data-place]").evaluateAll(l => l.map(b => b.dataset.place));
    for (const key of places) {
      await place(page, key);
      const found = await page.evaluate(({ key, narrow }) => {
        const out = [], near = !document.querySelector("#uxw-world").classList.contains("is-far");
        const box = e => e.getBoundingClientRect(), inside = r => r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1;
        if (document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight) out.push("ページが動く");
        document.querySelectorAll(".uxw-bar").forEach(e => { if (e.offsetWidth && !inside(box(e))) out.push("操作部: " + e.id); });
        // 画面は枠の横に、カードは枠の中に収まる
        document.querySelectorAll(".screen").forEach(e => { if (e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight) out.push("画面: " + e.dataset.view); });
        document.querySelectorAll(".uxw-sheet").forEach(e => { if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) out.push("カード: " + e.textContent.slice(0, 20)); });
        document.querySelectorAll(".uxw-flow div").forEach(e => { if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1) out.push("流れの箱: " + e.textContent); });
        const inQuestion = !["all", "up", "down", "res"].includes(key);
        if (inQuestion && !near) out.push("寄っても操作が出ない");
        if (near && !["all", "up", "down"].includes(key)) {
          const cards = [...document.querySelectorAll(narrow && key !== "res" ? ".uxw-opt.is-sel" : ".uxw-opt.is-here")];
          const covers = [...document.querySelectorAll(".uxw-bar")].filter(e => e.offsetWidth).map(box);
          cards.forEach(c => { if (!inside(box(c.querySelector(".uxw-frame")))) out.push("枠が画面の外: " + c.dataset.o); });
          cards.flatMap(c => [...c.querySelectorAll(".uxw-acts button")]).forEach(b => { const r = box(b); if (!inside(r) || covers.some(c => r.left < c.right && c.left < r.right && r.top < c.bottom && c.top < r.bottom)) out.push("ボタンが隠れる: " + b.textContent); });
        }
        return out;
      }, { key, narrow: viewport.width < 761 });
      expect(found, key).toEqual([]);
    }
  });
}

for (const viewport of [{ width: 390, height: 844 }, { width: 768, height: 1024 }, { width: 1280, height: 720 }]) test(`${viewport.width}px: 食い違いの確認が出ても、結果に寄ると確認欄が画面に収まる`, async ({ page, site }) => {
  await page.setViewportSize(viewport);
  await page.goto(`${site.url}/my-case`);
  // 狭い画面では、画面の端にある案は押すと同時に寄って動く。先にその案へ移ってから押す
  await place(page, "sort"); if (viewport.width <= 760) await page.locator('#uxw-step [data-go="1"]').click();
  await page.locator('[data-pick="sort.suggest"]').click();
  await expect(page.locator('[data-pick="sort.suggest"]')).toHaveText("決定を取り消す");
  await place(page, "input"); await page.locator('[data-pick="input.words"]').click();
  await place(page, "res");
  await expect(page.locator("#uxw-checks li").first()).toBeVisible();
  await page.waitForTimeout(400);
  const r = await page.locator("#uxw-checks").evaluate(e => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; });
  expect(r.left).toBeGreaterThanOrEqual(-1);
  expect(r.top).toBeGreaterThanOrEqual(-1);
  expect(r.right).toBeLessThanOrEqual(viewport.width + 1);
  expect(r.bottom).toBeLessThanOrEqual(viewport.height + 1);
});

test("案の画面を、最後まで操作できる", async ({ page, site }) => {
  await page.goto(`${site.url}/bike-shop`);
  await place(page, "pick");
  const week = view(page, "pick.week");
  await expect(week.getByRole("button", { name: "変更する" })).toBeDisabled();
  await week.getByRole("button", { name: "12月25日(金) 15時" }).click();
  await week.getByRole("button", { name: "変更する" }).click();
  await expect(week).toContainText("予約を変更しました");
  await expect(week).toContainText("15:00");
  await view(page, "pick.near").getByRole("button", { name: "次の3つを見る" }).click();
  await expect(view(page, "pick.near").locator(".slot").first()).toContainText("15:00");
  const dial = view(page, "pick.dial");
  await dial.getByRole("slider").press("ArrowRight");
  await expect(dial.locator(".dial .h")).toHaveText("10:00");
  await expect(dial.getByRole("slider")).toBeFocused();
  await place(page, "diff");
  await view(page, "diff.pair").getByLabel("日付").selectOption("27");
  await view(page, "diff.pair").getByLabel("時刻").selectOption("16");
  await expect(view(page, "diff.pair").locator(".ba")).toContainText("16:00");
});

test("決める、外す、メモ、範囲が、画面と確認に効き、開き直しても残る", async ({ page, site }) => {
  await page.goto(`${site.url}/bike-shop`);
  await expect(page.locator("#uxw-status")).toBeHidden();
  const card = id => page.locator(`.uxw-opt[data-o="${id}"]`);
  await place(page, "who"); await card("who.ok").getByRole("button", { name: "これにする" }).click();
  await place(page, "src"); await card("src.staff").getByRole("button", { name: "これにする" }).click();
  await expect(card("src.staff")).toContainText("前提：作業できない枠がある（まだ仮説）");
  await place(page, "undo"); await card("undo.ask").getByRole("button", { name: "これにする" }).click();
  await card("undo.after").getByRole("button", { name: "外す" }).click();
  await card("undo.ask").getByRole("button", { name: "メモ" }).click();
  await page.getByRole("textbox", { name: "メモ" }).fill("<img src=x onerror=alert(1)>");
  await page.getByRole("button", { name: "残す" }).click();
  await expect(card("undo.ask").locator(".uxw-memo")).toHaveText("<img src=x onerror=alert(1)>");
  await place(page, "res");
  await expect(page.locator("#uxw-checks li")).toHaveCount(3);
  await expect(page.locator("#uxw-checks")).toContainText("二重の確認");
  await expect(view(page, "res.choose")).toContainText("変更を申し込む");

  await page.reload();
  await expect(page.locator("#uxw-send")).toHaveText("結果を渡す 3/5");
  await place(page, "scope"); await card("scope.undo").getByRole("button", { name: "あとで" }).click();
  await expect(page.locator("#uxw-send")).toHaveText("結果を渡す 2/4");
  await expect(page.locator('[data-h="undo"] .uxw-state')).toHaveText("今回は作らない");
  await place(page, "fact"); await card("fact.staff").getByRole("button", { name: "違う" }).click();
  await place(page, "src"); await expect(card("src.staff")).toContainText("前提が崩れた");
});

test("結果を、文章とJSONで渡せる。消すときは2回押す", async ({ page, site, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`${site.url}/bike-shop`);
  await place(page, "diff"); await page.keyboard.press("a");
  await page.locator("#uxw-send").click();
  const out = page.getByRole("textbox", { name: "結果" });
  await expect(out).toHaveValue(/決定: A 前と後を並べる/);
  await page.getByRole("button", { name: "JSON" }).click();
  const json = JSON.parse(await out.inputValue());
  expect(json).toEqual({ schema: "uxw.decisions/1", caseId: "bike-shop", caseVersion: "1", pick: { diff: "pair" }, no: {}, memo: {}, ask: {}, fact: {}, scope: {} });
  await page.getByRole("button", { name: "コピー", exact: true }).click();
  await expect(page.locator("#uxw-copy")).toHaveText("コピーしました");
  expect(JSON.parse(await page.evaluate(() => navigator.clipboard.readText()))).toEqual(json);
  await page.getByRole("button", { name: "判断をすべて消す" }).click();
  expect(JSON.parse(await out.inputValue()).pick).toEqual({ diff: "pair" });
  await page.getByRole("button", { name: "本当に消す" }).click();
  expect(JSON.parse(await out.inputValue()).pick).toEqual({});
});

test("キーボードだけで、移る、決める、外す、メモする", async ({ page, site }) => {
  await page.goto(`${site.url}/library-desk`);
  const current = page.locator('#uxw-nav [aria-current="true"]');
  await page.keyboard.press("2"); await expect(current).toContainText("並べ方");
  await page.keyboard.press("ArrowRight"); await expect(page.locator(".is-sel")).toHaveAttribute("data-o", "list.split");
  await page.keyboard.press("a"); await expect(page.locator('[data-o="list.split"]')).toHaveClass(/is-yes/);
  await page.keyboard.press("x"); await expect(page.locator('[data-o="list.split"]')).toHaveClass(/is-no/);
  await page.keyboard.press("m"); await page.keyboard.type("見出しを太く"); await page.keyboard.press("Tab"); await page.keyboard.press("Tab"); await page.keyboard.press("Enter");
  await expect(page.locator('[data-o="list.split"] .uxw-memo')).toHaveText("見出しを太く");
  await page.keyboard.press("4"); await expect(current).toContainText("決まった形");
  await page.keyboard.press("u"); await expect(current).toHaveText("上流");
  await page.keyboard.press("0"); await expect(current).toHaveText("全体");
});

test("指とホイールで動かせる。動かした後に、案を押したことにならない", async ({ page, site }) => {
  await page.goto(`${site.url}/bike-shop`);
  const world = page.locator("#uxw-world"), at = () => world.evaluate(e => e.style.transform);
  await place(page, "pick");
  const before = await at();
  await page.mouse.move(700, 400); await page.mouse.down(); await page.mouse.move(600, 350, { steps: 5 }); await page.mouse.up();
  const after = await at();
  expect(after).not.toBe(before);
  await expect(view(page, "pick.week").locator(".on")).toHaveCount(0);
  await page.mouse.wheel(0, 100); expect(await at()).not.toBe(after);
  const zoom = page.locator("#uxw-zoom output"), was = await zoom.textContent();
  await page.getByRole("button", { name: "縮小" }).click(); await expect(zoom).not.toHaveText(was);
});

test("PCの画面：探す欄は打っている間もフォーカスと文字の位置を保ち、日本語の変換を切らない", async ({ page, site }) => {
  await page.goto(`${site.url}/library-desk`);
  await place(page, "list");
  const desk = view(page, "list.table"), word = desk.getByRole("searchbox");
  await word.click();
  await page.keyboard.type("20"); await page.keyboard.press("ArrowLeft"); await page.keyboard.type("9");
  await expect(word).toHaveValue("290"); await expect(word).toBeFocused();
  await word.fill(""); await word.click();
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.imeSetComposition", { text: "ほ", selectionStart: 1, selectionEnd: 1 });
  await cdp.send("Input.imeSetComposition", { text: "ほし", selectionStart: 2, selectionEnd: 2 });
  await expect(desk.locator("tbody tr")).toHaveCount(5);
  await cdp.send("Input.insertText", { text: "星" });
  await expect(word).toHaveValue("星");
  await expect(desk.locator("tbody tr")).toHaveCount(1);
  await word.fill("");
  await desk.getByRole("checkbox").first().uncheck();
  await desk.getByRole("button", { name: "2人にメールを送る" }).click();
  await expect(desk.getByText("送った")).toHaveCount(2);
});

test("前の版の判断は、当てはまるものだけ引き継ぎ、外した数を出す", async ({ page, site }) => {
  await page.goto(`${site.url}/bike-shop`);
  await page.evaluate(() => localStorage.setItem("uxw:bike-shop", JSON.stringify({ schema: "uxw.decisions/1", caseId: "bike-shop", caseVersion: "0", pick: { who: "mix", gone: "x" }, no: {}, memo: {}, ask: {}, fact: {}, scope: {} })));
  await page.reload();
  await expect(page.locator("#uxw-status")).toContainText("1件は、いまの案件に当てはまらないため外しました");
  await expect(page.locator("#uxw-send")).toHaveText("結果を渡す 1/5");
  await page.locator("#uxw-status").getByRole("button", { name: "閉じる" }).click();
  await expect(page.locator("#uxw-status")).toBeHidden();
});

for (const width of [1440, 1180, 1024]) test(`全体表示 ${width}px: 右端の見出しと「残り」が切れない`, async ({ page, site }) => {
  await page.setViewportSize({ width, height: 900 });
  for (const path of ["/my-case", "/bike-shop", "/library-desk"]) {
    await page.goto(site.url + path); await page.locator('#uxw-nav [data-place="all"]').click(); await page.waitForTimeout(400);
    const over = await page.locator(".uxw-q, .uxw-q *").evaluateAll(all => all.filter(e => { const r = e.getBoundingClientRect(); return r.width && getComputedStyle(e).visibility !== "hidden" && r.right > innerWidth; }).map(e => e.textContent.slice(0, 30)));
    expect(over, path).toEqual([]);
  }
});
