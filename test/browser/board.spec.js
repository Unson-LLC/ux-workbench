// いまの形の案件（uxw.case/2）の盤面。見本を実際に触って確かめる。
import { Buffer } from "node:buffer";
import { test, expect } from "./fixtures.js";
import { geometry } from "./geometry.js";

const SIZES = [["PC", 1440, 900], ["スマホ", 390, 844]];
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAEklEQVR4nGNk+M+ABzDhkxy50gA3RQETD5bUJwAAAABJRU5ErkJggg==", "base64");

async function start(page, site, width = 1440, height = 900, path = "/board") {
  await page.setViewportSize({ width, height });
  await page.goto(site.url + path); await page.waitForSelector('html[data-ready="1"]');
  return tools(page, page, width < 761);
}
/** root は、ページか、埋め込まれた枠。 */
function tools(page, root, small) {
  const act = (name, at = "#stage") => root.locator(`${at} [data-do="${name}"]`).first().click();
  const home = async () => { const back = root.locator("#stage [data-do=close]"); if (await back.isVisible()) await back.click(); };
  return {
    act, home, small,
    async go(key) {
      await home();
      const map = root.locator("[data-view=map]"); if (await map.getAttribute("aria-pressed") !== "true") await map.click();
      if (small) { await root.locator("#line details").evaluateAll(all => all.forEach(d => { d.open = true; })); await root.locator(`#line [data-open="${key}"]`).click(); }
      else await root.locator(`[data-art="${key}"]`).click();
      await expect(root.locator("#stage")).toBeVisible();
    },
    look: async where => { await page.waitForTimeout(60); expect(await page.evaluate(geometry), where).toEqual([]); },
    state: root.locator("#stage .sum .st b"), toast: root.locator("#toast"), dlg: root.locator("#dlg"), stale: root.locator("#now span", { hasText: "古い" }).locator("b"),
    /** 書き出しの窓から、いまの変更を読む。 */
    async work() {
      await home(); await root.locator("#b-case").click(); await act("export", "#pop");
      const text = await root.locator("#x-text").inputValue(); await act("dlg-close", "#dlg"); return JSON.parse(text);
    }
  };
}

for (const [name, width, height] of SIZES) {
  test(`${name}: 開くと、いまの場所、次の番、見落としが分かる`, async ({ page, site }) => {
    const w = await start(page, site, width, height);
    const road = page.locator("#road"); await expect(road.locator(".nx")).toContainText("あなたの番"); await expect(road.locator(".nx h1")).toContainText("目的"); await expect(page.locator("#b-gaps b")).toHaveText("10");
    await expect(road.locator(".ph")).toHaveCount(6); await expect(road.locator(".is-done b").first()).toHaveText("現場を知る"); await expect(road.locator(".is-now b").first()).toHaveText("目的を決める"); await expect(road.locator(".tl")).toHaveText(/8 \/ 19 済み.*残り 11.*あなたの番 10.*AIの番 1/); await expect(page.locator("#view,#line").first()).toBeHidden();
    await w.look("道のり");
    await page.locator("[data-view=map]").click(); await w.look("つながり"); await page.locator("[data-view=road]").click();
    await page.locator("#b-gaps").click(); await w.look("見落とし");
    await page.locator("#pop [data-gap]").first().click(); await expect(page.locator(".is-lit")).toHaveCount(1);
  });

  test(`${name}: 段階を押すと項目が、項目を押すと4つのことが、順に出る`, async ({ page, site }) => {
    const w = await start(page, site, width, height), road = page.locator("#road");
    for (const id of await road.locator("[data-phase]").evaluateAll(all => all.map(e => e.dataset.phase))) {
      await page.locator(`[data-phase="${id}"]`).click(); await expect(page.locator(`[data-phase="${id}"]`)).toHaveAttribute("aria-expanded", "true"); await w.look(id);
      for (const k of await road.locator(".im").evaluateAll(all => all.map(e => e.dataset.item))) {
        await road.locator(`.im[data-item="${k}"]`).click(); await expect(road.locator(".dc>div>section>h3")).toHaveText([/何のために/, /できあがり/, /要る情報/, /次の動き/]); await w.look(`${id} ${k}`);
        if (w.small) await road.locator(".dt .bk").click();
      }
      if (w.small) await page.locator(`[data-phase="${id}"]`).click();
    }
    await page.goto("about:blank"); await page.goto(site.url + "/board#item=target"); await expect(road.locator(".dt h2")).toHaveText("目的");
  });

  test(`${name}: まだ何も無い案件は、見本と短い問いから始まる`, async ({ page, site }) => {
    const w = await start(page, site, width, height, "/blank"), road = page.locator("#road"); await w.look("空の道のり");
    await expect(road.locator(".is-off")).toHaveCount(2); await expect(road.locator(".is-off").last()).toContainText("今回は使わない");   // 使わない段階も、場所は分かる
    await road.locator(".nx .pri").click(); await expect(road.locator(".dt h2")).toHaveText("依頼"); await expect(road.locator(".pv")).toHaveClass(/is-sample/); await expect(road.locator(".sp-t")).toHaveText("見本"); await w.look("空の依頼");
    await road.locator("[data-draft]").first().fill("棚がいっぱいで、本を探すのに時間がかかる"); await road.locator('[data-fill$="/keeps"]').click(); await expect(road.locator("[data-draft]").first()).toHaveValue(/棚がいっぱい/); await w.act("answer", "#road");
    await expect(road.locator("[data-draft]")).toHaveCount(1); await expect(road.locator(".nd-l .is-have")).toHaveCount(2); await road.locator("[data-draft]").fill("すぐ見つかる"); await w.act("answer", "#road");
    await expect(road.locator(".d4")).toContainText("AIに渡す");
    const back = async () => { if (w.small) await road.locator(".dt .bk").click(); }; await back(); const { asks } = await w.work(); await road.locator('.im[data-item="brief"]').click(); expect(asks.brief.map(a => a.answer.text)).toEqual(["棚がいっぱいで、本を探すのに時間がかかる", "分からない", "すぐ見つかる"]);
    await w.act("hand", "#road"); expect(await page.locator("#h-text").inputValue()).toContain("だれが、どんなときに困っていますか → 棚がいっぱいで"); await w.act("dlg-close", "#dlg");
    await back();
    const ph = await road.locator("[data-phase]").evaluateAll(all => all.map(e => e.dataset.phase));
    for (const id of ph) { if (await page.locator(`[data-phase="${id}"]`).getAttribute("aria-expanded") === "false") await page.locator(`[data-phase="${id}"]`).click(); for (const k of await road.locator(".im").evaluateAll(all => all.map(e => e.dataset.item))) { await road.locator(`.im[data-item="${k}"]`).click(); await expect(road.locator(".pv")).toHaveClass(/is-sample/); await w.look(`見本 ${k}`); await back(); } }
  });

  test(`${name}: すべての成果物が、はみ出さず重ならずに開く`, async ({ page, site }) => {
    const w = await start(page, site, width, height); await w.go("evidence"); await w.home();
    const keys = await page.locator("[data-art]").evaluateAll(all => all.map(e => e.dataset.art)); expect(keys.length).toBeGreaterThanOrEqual(19);
    for (const k of keys) { await w.go(k); await w.look(k); }
  });

  test(`${name}: 画面案は、事実から決まった形まで開け、案の中を触れる`, async ({ page, site }) => {
    const w = await start(page, site, width, height); await w.go("decisions");
    for (const t of await page.locator("[data-tab]").evaluateAll(all => all.map(e => e.dataset.tab))) { await page.locator(`[data-tab="${t}"]`).click(); await w.look(t); }
    await page.locator('[data-tab="pick"]').click();
    const live = page.locator('[data-live="pick.week"]'), before = await live.innerHTML();
    await live.locator("button[data-act]:not([disabled])").nth(1).click(); expect(await live.innerHTML()).not.toBe(before);
  });

  test(`${name}: 経路を替えても、19の能力は消えない`, async ({ page, site }) => {
    const w = await start(page, site, width, height);
    for (const route of ["surface-review", "discover", "touch-up"]) {
      await page.locator("#b-route").click();
      await page.evaluate(on => { const all = [...document.querySelectorAll("[data-route]")]; all.find(x => x.dataset.route === on).click(); all.filter(x => x.dataset.route !== on && x.checked).forEach(x => x.click()); }, route);
      await page.keyboard.press("Escape"); await page.waitForTimeout(350); await w.look(route);
      expect(await page.evaluate(() => { const { skills } = JSON.parse(document.querySelector("#uxw-stack").textContent).stack; return Object.values(skills).filter(s => !document.querySelector(`#line [data-open="${s.output}"]`) || !document.querySelector(`[data-art="${s.output}"]`)).length; })).toBe(0);
    }
  });

  test(`${name}: 決定を変える前に影響を見せ、変えた件数が上の数と合い、元に戻せる`, async ({ page, site }) => {
    const w = await start(page, site, width, height), week = page.locator('[data-opt="pick.near"] [data-do=pick]');
    await expect(w.stale).toHaveCount(0);
    await w.go("decisions"); await page.locator('[data-tab="pick"]').click(); await week.click();
    await expect(w.dlg).toContainText("古くなる"); await w.act("dlg-close", "#dlg");
    await expect(page.locator('[data-opt="pick.week"]')).toHaveClass(/is-yes/);
    await week.click(); await w.act("ask-ok", "#dlg");
    const told = Number(/(\d+)件/.exec(await w.toast.textContent())[1]);
    await w.home(); await expect(w.stale).toHaveText(String(told)); await w.look("変えた後");
    await page.locator("#toast [data-do=undo]").click(); await expect(w.stale).toHaveCount(0);
  });

  test(`${name}: 上流の中身を変えると、知らせの件数と「古い」の数が同じになる`, async ({ page, site }) => {
    const w = await start(page, site, width, height); await w.go("evidence"); await w.act("impact");
    const seen = /(\d+)件/.exec(await w.toast.textContent())[1]; await w.look("影響"); await w.act("impact-close", "#toast");
    await w.go("evidence"); await w.act("edit"); const area = page.locator("#e-text"), data = JSON.parse(await area.inputValue());
    data.facts[0].text += "（数え直した）"; data.facts.pop(); await area.fill(JSON.stringify(data)); await expect(page.locator("#e-imp")).toContainText(`${seen}件`); await w.act("edit-ok", "#dlg");
    await expect(w.toast).toContainText(`${seen}件`); await expect(w.stale).toHaveText(seen); await page.waitForTimeout(350); await w.look("古くなった盤面");
    await w.go("evidence"); await w.act("versus"); await expect(page.locator(".df")).toContainText("消えた"); await expect(page.locator(".df")).toContainText("変わった"); await w.look("版を比べる");
  });

  test(`${name}: AIへの依頼文を作り、戻った物を仮説として入れる`, async ({ page, site }) => {
    const w = await start(page, site, width, height); await w.go("context"); await w.act("hand"); await w.look("依頼文");
    for (const want of ["ux-actors", "## 足りないもの", "## 完了条件", "uxw.result/1"]) expect(await page.locator("#h-text").inputValue()).toContain(want);
    await page.locator("[data-hand=in]").click(); await page.locator("#h-back").fill('{"artifact":"nothing"}'); await w.act("hand-ok", "#dlg"); await expect(page.locator("#dlg .er")).toContainText("ありません");
    await page.locator("#h-back").fill('できました。\n```json\n' + JSON.stringify({ schema: "uxw.result/1", artifact: "context", state: "Verified", content: { view: "roles", roles: [{ name: "店主", goal: "試験", fear: null, duty: null, power: null, veto: null }] }, basis: ["試験"], inputs: { evidence: 1 } }) + "\n```"); await w.act("hand-ok", "#dlg");
    const { artifacts } = await w.work(), made = artifacts.context.versions.at(-1); expect([made.v, made.state, made.by.kind]).toEqual([2, "Hypothesis", "ai"]);
  });
}

test("人の判断: 読んだだけと、実物で確かめたを分ける。違うとすると下流が古くなる", async ({ page, site }) => {
  const w = await start(page, site); await w.go("states"); await w.act("ok"); await page.locator("#j-why").fill("台帳と合っていた"); await w.act("read"); await expect(page.locator(".ins")).toContainText("読んで、合っていると判断した");
  expect((await w.work()).artifacts.states.versions[0].state).toBe("Valid");
  await w.go("states"); await w.act("ok"); await w.act("proved"); expect((await w.work()).artifacts.states.versions[0].state).toBe("Verified");
  await w.go("brief"); await w.act("ng"); await w.act("wrong"); await expect(page.locator('[data-art="target"]')).toHaveClass(/s-Stale/);
  await page.keyboard.press("Control+z"); await expect(page.locator('[data-art="target"]')).not.toHaveClass(/s-Stale/);
});

test("道のりの上で、合っているかを決め、件数を短い問いで入れる", async ({ page, site }) => {
  const w = await start(page, site), road = page.locator("#road"); await road.locator(".nx .pri").click(); await w.act("ok", "#road"); await page.locator("#j-why").fill("店主に見てもらった"); await w.act("read", "#road");
  await expect(road.locator(".dt>header .st")).toHaveText("済み"); await expect(road.locator(".nx h1")).toContainText("減らす仕事"); await expect(road.locator(".is-now .wh")).toHaveText("あなた 2"); await page.locator("#toast [data-do=undo]").click(); await expect(road.locator(".dt>header .st")).toContainText("仮説");
  await page.locator('[data-phase="choose"]').click(); await road.locator('.im[data-item="content"]').click(); await road.locator("[data-draft]").fill("3"); await w.act("fill", "#road"); await expect(road.locator(".d4")).toContainText("済み"); await expect(page.locator("#b-gaps b")).toHaveText("9");
  await page.locator('[data-phase="trim"]').click(); await road.locator('.im[data-item="authority"]').click(); await road.locator('[data-fill][data-v="よい"]').click(); await w.act("answer", "#road"); await expect(road.locator(".d4")).toContainText("あなたの答えを、AIが中身に入れる");   // AIの問いに答えると、AIの番になる
  await page.keyboard.press("Escape"); await expect(road.locator(".dt")).toHaveCount(0); await page.keyboard.press("Escape"); await expect(road.locator(".pn")).toHaveCount(0);
});

test("未決を残すと、盤面に「残り」と数が出る", async ({ page, site }) => {
  const w = await start(page, site); await w.go("decisions");
  for (const [q, o] of [["pick", "week"], ["undo", "after"]]) { await page.locator(`[data-tab="${q}"]`).click(); await page.locator(`[data-opt="${q}.${o}"] [data-do=pick]`).click(); const go = page.locator("#dlg [data-do=ask-ok]"); if (await go.isVisible()) await go.click(); }
  await w.home(); await expect(page.locator('[data-art="decisions"] .st').first()).toContainText("残り2"); await w.look("残り2");
});

test("見落としに人が答えると減る。件数、やめる理由、範囲", async ({ page, site }) => {
  const w = await start(page, site), left = page.locator("#b-gaps b");
  await w.go("content"); await page.locator("[data-real]").last().fill("3"); await w.act("counts"); await w.home(); await expect(left).toHaveText("9");
  await w.go("decisions"); await page.locator('[data-tab="=kept"]').click(); await w.act("approve"); await w.home(); await expect(left).toHaveText("8");
  await w.go("flow"); await w.act("later"); await w.act("later-ok", "#dlg"); await expect(page.locator("#dlg .er")).toContainText("理由"); await page.locator("#l-why").fill("次の版で考える"); await w.act("later-ok", "#dlg"); await w.home(); await expect(left).toHaveText("7");
});

test("Markdown、画像、HTML、リンクを入れられ、入れた物は外と通信できない", async ({ page, site, watch }) => {
  const w = await start(page, site), put = async file => { await w.go("cause"); await w.act("edit"); await page.locator("#dlg [data-mode=file]").click(); await page.locator("#e-file").setInputFiles(file); await w.act("edit-ok", "#dlg"); };
  await put({ name: "a.md", mimeType: "text/markdown", buffer: Buffer.from("# 原因\n\n- **一つ目**\n\n| a | b |\n|---|---|\n| 1 | <img src=x onerror=alert(1)> |") }); await expect(page.locator(".v-markdown b")).toHaveText("一つ目"); await expect(page.locator(".v-markdown img")).toHaveCount(0); await w.look("Markdown");
  await put({ name: "c.png", mimeType: "image/png", buffer: PNG }); await expect(page.locator(".v-image img")).toBeVisible(); await w.look("画像");
  await put({ name: "b.html", mimeType: "text/html", buffer: Buffer.from('<!doctype html><p id="o">元の文</p><img src="https://leak.invalid/i.png"><script>document.getElementById("o").textContent = "動いた"</script>') });
  await expect(page.frameLocator(".v-html iframe").locator("#o")).toHaveText("元の文"); await expect(page.locator(".v-html iframe")).toHaveAttribute("sandbox", /^(?!.*allow-same-origin)/);
  await w.act("edit"); await page.locator("#dlg [data-mode=link]").click(); await page.locator("#e-url").fill("javascript:alert(1)"); await w.act("edit-ok", "#dlg"); await expect(page.locator("#dlg .er")).not.toBeEmpty();
  await page.locator("#e-url").fill("https://example.com/spec"); await page.locator("#e-title").fill("仕様"); await w.act("edit-ok", "#dlg"); await expect(page.locator(".v-link")).toContainText("仕様");
  // 止めたことを知らせる警告と、止められた1つの読み込みだけが出る
  expect(watch.problems.filter(p => !/Content Security Policy|leak\.invalid|sandboxed/.test(p))).toEqual([]); watch.problems.length = 0;
});

test("開き直しても残り、書き出した物を読み戻せる", async ({ page, site }) => {
  const w = await start(page, site); await w.go("states"); await w.act("memo"); await page.locator("#m-text").fill("期限切れも見る"); await w.act("memo-ok", "#dlg"); await expect(page.locator("#stage .memo")).toHaveText("期限切れも見る");
  const was = await w.work(); await page.reload(); await page.waitForSelector('html[data-ready="1"]'); expect(await w.work()).toEqual(was);
  await page.locator("#b-case").click(); await w.act("reset", "#pop"); expect((await w.work()).memo).toEqual({});
  await page.locator("#b-case").click(); await w.act("import", "#pop"); await page.locator("#i-text").fill(JSON.stringify(was)); await w.act("import-ok", "#dlg"); expect(await w.work()).toEqual(was);
});

test("このブラウザに残っていた 0.1 の判断を、続きから使う", async ({ page, site }) => {
  await page.goto(site.url + "/host");
  await page.evaluate(() => localStorage.setItem("uxw:bike-shop", JSON.stringify({ schema: "uxw.decisions/1", caseId: "bike-shop", caseVersion: "1", pick: { who: "mix", src: "staff", pick: "near", diff: "btn", undo: "after" }, no: {}, memo: { "pick.near": "これがよい" }, ask: {}, fact: {}, scope: {} })));
  const w = await start(page, site); await w.go("decisions"); await page.locator('[data-tab="pick"]').click(); await expect(page.locator('[data-opt="pick.near"]')).toHaveClass(/is-yes/); await expect(page.locator('[data-opt="pick.near"] .memo')).toHaveText("これがよい");
});

for (const [name, width, height] of SIZES) test(`${name}: ひな形も、形が崩れずに開く`, async ({ page, site }) => {
  const w = await start(page, site, width, height, "/start"); await w.look("ひな形"); for (const k of ["brief", "evidence", "surface", "decisions"]) { await w.go(k); await w.look(k); }
});

/* ───── 埋め込み ───── */
async function embed(page, site, setup = {}) {
  await page.goto(`${site.url}/host`);
  await page.evaluate(s => { Object.assign(host, { caseId: "bike-shop" }, s, { init: { caseVersion: "2", ...s.init } }); host.open("board"); }, setup);
  const f = page.frameLocator("iframe"); await expect(f.locator('html[data-ready="1"]')).toBeAttached(); return { f, box: f.locator("#uxw-status"), quiet: f.locator("#bar .sv"), ...tools(page, f, false) };
}
const memo = async (w, key, text) => { await w.go(key); await w.act("memo"); await w.f.locator("#m-text").fill(text); await w.act("memo-ok", "#dlg"); };

test("埋め込み: 違いだけを uxw.work/1 で保存し、開き直すと続きから", async ({ page, site }) => {
  const w = await embed(page, site); await expect(w.quiet).toHaveText("埋め込み先に保存"); await memo(w, "states", "一つ目"); await expect(w.f.locator("#stage .sv")).toHaveText("保存しました");
  const kept = await page.evaluate(() => host.store.decisions); expect([kept.schema, kept.caseId, kept.memo, Object.keys(kept.artifacts)]).toEqual(["uxw.work/1", "bike-shop", { states: "一つ目" }, []]);
  await page.evaluate(() => host.open("board")); await expect(w.f.locator('html[data-ready="1"]')).toBeAttached(); await w.go("states"); await expect(w.f.locator("#stage .memo")).toHaveText("一つ目");
});

test("埋め込み: 衝突したら上書きせず、変更を写せる", async ({ page, site }) => {
  const w = await embed(page, site); await memo(w, "states", "一つ目"); await expect(w.f.locator("#stage .sv")).toHaveText("保存しました");
  await page.evaluate(() => { host.store.revision = "ほかの人"; }); await memo(w, "rules", "二つ目"); await expect(w.box).toContainText("ほかの人が先に保存しました"); await expect(w.f.locator("[data-do=status-retry]")).toHaveCount(0);
  const count = await page.evaluate(() => host.saves.length); await memo(w, "target", "三つ目"); expect(await page.evaluate(() => host.saves.length)).toBe(count);
  await w.f.locator("[data-do=status-copy]").click(); await expect(w.f.locator("[data-do=status-copy]")).toHaveText("写した"); expect((await w.work()).memo).toEqual({ states: "一つ目", rules: "二つ目", target: "三つ目" });
});

test("埋め込み: 埋め込み先が状態を出すときは、衝突の後の変更でも重ねて出さない", async ({ page, site }) => {
  const w = await embed(page, site, { init: { hostStatus: true } }); await expect(w.quiet).toBeEmpty(); await page.evaluate(() => { host.store.revision = "ほかの人"; });
  for (const [k, t] of [["states", "一つ目"], ["rules", "二つ目"]]) { await memo(w, k, t); await expect(w.box).toContainText("先に変更を写してください"); await expect(w.box).not.toContainText("ほかの人が先に保存しました"); }
});

test("埋め込み: 閲覧のみと、違う案件では、変える操作ができない", async ({ page, site }) => {
  const w = await embed(page, site, { readOnly: true }); await expect(w.quiet).toHaveText("閲覧のみ"); await w.go("states"); for (const b of ["ok", "ng", "edit", "memo"]) await expect(w.f.locator(`#stage [data-do=${b}]`).first()).toBeDisabled();
  await page.keyboard.press("Control+z"); expect(await page.evaluate(() => host.saves.length)).toBe(0);
  const other = await embed(page, site, { caseId: "other" }); await expect(other.box).toContainText("案件が違います"); await other.f.locator("#b-case").click(); await expect(other.f.locator("#pop [data-do=edit-new]")).toBeDisabled();
});

for (const [name, width, height] of [["1440px", 1440, 900], ["390px", 390, 844]]) test(`選んだ理由を任意で残せる。書かなくても進め、開き直しても残る（${name}）`, async ({ page, site }) => {
  const w = await start(page, site, width, height); await w.go("decisions"); await page.locator('[data-tab="pick"]').click();
  const yes = page.locator(".opt.is-yes"), write = yes.locator("[data-do=owhy]");
  await expect(write).toHaveText("理由を書く"); await expect(page.locator("[data-do=owhy]")).toHaveCount(1);
  await write.click(); await page.locator("#m-text").fill("電話の手間を減らす"); await w.act("note-ok", "#dlg"); await expect(yes).toContainText("理由：電話の手間を減らす"); await w.look("選んだ理由");
  await page.reload(); await page.waitForSelector('html[data-ready="1"]'); await w.go("decisions"); await page.locator('[data-tab="pick"]').click(); await expect(yes).toContainText("理由：電話の手間を減らす");
});

test("開いた段階は、端でも下の面と切れ目なくつながり、済みは1回だけ出る", async ({ page, site }) => {
  await start(page, site);
  for (const [at, side] of [["first", "Left"], ["last", "Right"]]) {
    await page.locator("#road .ph button[data-phase]")[at]().click();
    expect(await page.locator("#road .pn").evaluate((e, s) => getComputedStyle(e)[`borderTop${s}Radius`], side)).toBe("0px");
    if (at === "first") for (const t of await page.locator("#road .im").allInnerTexts()) expect(t.match(/済み/g)).toHaveLength(1);
  }
  await expect(page.locator("#b-route")).toHaveText("画面を作る ＋ 任せ方を決める ＋ 使って試す");
});
