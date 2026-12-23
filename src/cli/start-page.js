// 入口の画面の動き。
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], { token, folder, cases } = JSON.parse($("#config").textContent);
let kind = "url", image = null;
const say = text => { $(".er").textContent = text; };
async function go(path, body, button) {
  say(""); button.disabled = true;
  try {
    const r = await fetch(path, { method: "POST", headers: { "x-uxw-token": token, "content-type": "application/json" }, body: JSON.stringify(body) }), got = await r.json().catch(() => ({ message: "開けませんでした。画面を読み直してください" }));
    if (r.ok) { location.href = got.url; return; }
    say(got.message);
  } catch { say("起動したコマンドが止まっています。もう一度起動して、読み直してください"); }
  button.disabled = false;
}
function choose(next) { kind = next; $$("[data-kind]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.kind === kind))); $$("[data-for]").forEach(d => { d.hidden = d.dataset.for !== kind; }); }
/** 大きな画像は、AIが読める大きさのまま縮める。 */
async function take(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file?.type ?? "")) return say("png、jpg、webp の画像を選んでください");
  const url = URL.createObjectURL(file), i = new Image(); i.src = url;
  try { await i.decode(); } catch { return say("画像として読めませんでした"); }
  const k = Math.min(1, 1800 / Math.max(i.naturalWidth, i.naturalHeight));
  if (k < 1 || file.size > 900000) { const c = document.createElement("canvas"); c.width = Math.round(i.naturalWidth * k); c.height = Math.round(i.naturalHeight * k); c.getContext("2d").drawImage(i, 0, 0, c.width, c.height); image = c.toDataURL("image/jpeg", .88); }
  else image = await new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(file); });
  say(""); choose("image"); $("#drop img")?.remove(); i.alt = "選んだ画像"; $("#drop").prepend(i); $("#drop span").textContent = "選び直す";
}
$("#where").textContent = folder;
$$("[data-sample]").forEach(b => b.addEventListener("click", () => go("/api/sample", { which: b.dataset.sample }, b)));
$$("[data-kind]").forEach(b => b.addEventListener("click", () => choose(b.dataset.kind)));
$("#file").addEventListener("change", e => { if (e.target.files[0]) take(e.target.files[0]); });
$("#drop").addEventListener("dragover", e => { e.preventDefault(); $("#drop").classList.add("is-over"); });
$("#drop").addEventListener("dragleave", () => $("#drop").classList.remove("is-over"));
$("#drop").addEventListener("drop", e => { e.preventDefault(); $("#drop").classList.remove("is-over"); take(e.dataTransfer.files[0]); });
document.addEventListener("paste", e => { const f = [...(e.clipboardData?.files ?? [])].find(x => /^image\//.test(x.type)); if (f) { e.preventDefault(); take(f); } });
$("#new").addEventListener("submit", e => {
  e.preventDefault(); const trouble = $("#trouble").value.trim();
  if (!trouble) { $("#trouble").focus(); return say("何に困っているかを、1文で書いてください"); }
  const material = kind === "url" ? $("#url").value.trim() : kind === "text" ? $("#text").value.trim() : image;
  if (kind !== "none" && !material) return say({ url: "画面のURLを入れてください。無ければ「無い」を選べます", text: "文章を貼ってください。無ければ「無い」を選べます", image: "画像を選んでください。無ければ「無い」を選べます" }[kind]);
  go("/api/new", { trouble, kind, ...(kind === "none" ? {} : { [kind]: material }) }, $("#new .pri"));
});
for (const c of cases) { const li = document.createElement("li"), b = document.createElement("button"), t = document.createElement("b"), s = document.createElement("small"); t.textContent = c.title; s.textContent = c.name; b.append(t, s); b.addEventListener("click", () => go("/api/open", { name: c.name }, b)); li.append(b); $("#cases ul").append(li); }
$("#cases").hidden = !cases.length;
