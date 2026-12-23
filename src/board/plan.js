// plan.py の移植。どの能力があり、何に頼るかは stack（データ）からだけ読む。

export const providersOf = stack => Object.fromEntries(Object.entries(stack.skills).map(([name, s]) => [s.output, name]));

function depsReader(stack, depends = {}) {
  const provider = providersOf(stack);
  const standard = k => k in provider ? stack.skills[provider[k]].requires : [];
  return {
    provider, standard,
    // 決めたことと中身は、記録に書き忘れても失効を伝える。scope から作った mock だけは scope が受け持つ
    effective(k) {
      if (!(k in depends)) return standard(k);
      const carry = k === "mock" && depends[k].includes("scope") ? [] : ["decisions", "content"].filter(a => standard(k).includes(a));
      return [...depends[k], ...carry];
    }
  };
}

/** 変わった成果の下流を、記録した依存と標準の依存でたどる。have の中で古くなるものを足して返す。 */
export function propagate(stack, { have, changed, depends }) {
  const { effective } = depsReader(stack, depends), stale = new Set(changed);
  const up = (k, seen) => { if (!seen.has(k)) { seen.add(k); effective(k).forEach(a => up(a, seen)); } return seen; };
  for (;;) {
    const fresh = [...have].filter(k => !stale.has(k) && [...up(k, new Set())].some(a => a !== k && stale.has(a)));
    if (!fresh.length) return stale;
    fresh.forEach(k => stale.add(k));
  }
}

export function plan(stack, given) {
  const { skills, playbooks } = stack, depends = given.depends ?? {}, extra = given.extra ?? {};
  const have = new Set(given.valid ?? []), stale = propagate(stack, { have, changed: given.changed ?? [], depends });
  const { provider, standard } = depsReader(stack, depends);
  const run = [], missing = [], reuse = [], done = new Set(), built = new Set(), flows = new Set();
  const upstream = (k, seen) => { if (!seen.has(k)) { seen.add(k); [...standard(k), ...(depends[k] ?? [])].forEach(a => upstream(a, seen)); } return seen; };

  function visit(k, path, light) {
    if (done.has(k)) return;
    if (path.includes(k)) throw new Error("cycle " + [...path, k].join(" > "));
    // scope から作った mock は、軽い経路の中でだけ再利用できる
    if (have.has(k) && !stale.has(k) && (light || k !== "mock" || !(depends[k] ?? []).includes("scope"))) reuse.push(k);
    else if (!(k in provider)) missing.push(k);
    else {
      const name = provider[k];
      for (const a of [...skills[name].requires, ...(extra[k] ?? [])]) visit(light ? light.replace[a] ?? a : a, [...path, k], light);
      run.push("ux-" + name);
      if ((k === "mock" || k === "prototype") && !light) built.add(k);
      if (k === "flow" && !light) flows.add(k);
    }
    done.add(k);
  }

  // 軽い経路は、追加依存がなく、変更が表面の成果だけで、置き換える成果とその上流が失効していないときに限る
  const books = given.routes.map(r => { if (!playbooks[r]) throw new Error("知らない経路: " + r); return playbooks[r]; });
  for (const book of [...books].sort((a, b) => ("light" in a) - ("light" in b))) {
    let light = book.light ?? null;
    if (light && (Object.values(extra).some(v => v.length) || (given.changed ?? []).some(k => !light.changed_ok.includes(k))
      || Object.keys(light.replace).some(k => [...upstream(k, new Set())].some(a => stale.has(a))))) light = null;
    book.goals.forEach(g => visit(g, [], light));
  }
  return {
    reuse, recheck: [...stale].filter(k => have.has(k)).sort(), missing, candidate_order: run,
    show_check: [...built].sort(), coverage_check: [...flows].sort()
  };
}

/**
 * 盤面の列。依存の深さだけだと後の工程まで左に寄るので、旧工程の番号（legacy）の順に置き、
 * 頼る成果より必ず右へ送る。人が渡すものは、使う側のすぐ左に置く。
 */
export function columnsOf(stack) {
  const provider = providersOf(stack), rank = name => Math.max(0, ...(stack.skills[name].legacy ?? [])), column = {}, depth = {};
  const deep = (k, path = []) => {
    if (!(k in provider) || path.includes(k)) return -1;
    return depth[k] ??= 1 + Math.max(-1, ...stack.skills[provider[k]].requires.map(a => deep(a, [...path, k])));
  };
  const names = Object.keys(stack.skills).sort((a, b) => rank(a) - rank(b) || deep(stack.skills[a].output) - deep(stack.skills[b].output));
  let last = 0;
  for (const name of names) {
    const { output, requires } = stack.skills[name];
    column[output] = last = Math.max(last, ...requires.map(a => (column[a] ?? -1) + 1), deep(output));
  }
  for (const { output, requires } of Object.values(stack.skills)) for (const a of requires) {
    if (!(a in provider)) column[a] = Math.min(column[a] ?? Infinity, Math.max(0, column[output] - 1));
  }
  for (const book of Object.values(stack.playbooks)) for (const [from, to] of Object.entries(book.light?.replace ?? {})) {
    if (!(to in provider)) column[to] = Math.max(column[to] ?? 0, column[from] ?? 0);
  }
  return column;
}
