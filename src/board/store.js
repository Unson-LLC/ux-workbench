// 単体で開いたときの保存先。取り込んだ画像も入るので、localStorage ではなく IndexedDB に置く。
/** localAdapter（0.1）と同じ約束で動く。0.1 で残した判断があれば、最初の1回だけ読む。 */
export function storeAdapter(data, { getDatabase = () => window.indexedDB, getStorage = () => window.localStorage } = {}) {
  let db = null, broken = false;
  const key = "uxw:" + data.id;
  const settle = request => new Promise((ok, no) => { request.onsuccess = () => ok(request.result); request.onerror = () => no(request.error); });
  async function connect() {
    if (db) return db;
    const request = getDatabase().open("ux-workbench", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("work");
    return db = await settle(request);
  }
  return {
    kind: "local", readOnly: false,
    async load() {
      try {
        const kept = await settle((await connect()).transaction("work").objectStore("work").get(key));
        if (kept) return kept;
      } catch { broken = true; }
      try { return JSON.parse(getStorage().getItem(key)); } catch { return null; }
    },
    async save(work) {
      try {
        const run = (await connect()).transaction("work", "readwrite");
        run.objectStore("work").put(work, key);
        await new Promise((ok, no) => { run.oncomplete = ok; run.onerror = run.onabort = () => no(run.error); });
        broken = false;
        return { ok: true, revision: null };
      } catch {
        broken = true;
        return { ok: false, code: "unavailable", message: "このブラウザには保存できません" };
      }
    },
    status: () => ({ connected: !broken, label: broken ? "このブラウザには保存できません。閉じる前に書き出す" : "変更は、このブラウザに残る" })
  };
}
