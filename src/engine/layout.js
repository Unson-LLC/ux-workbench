// 案件から、作業面の配置を計算する。DOMを使わない。
// 数値は作業面の座標（拡大率1のときのpx）。

export const CARD = 360;          // 上流のカードの幅
const GAP = 100;                  // 横に並ぶ案の間
const TOP = 190;                  // 一番上の余白
const COLUMN = 200;               // 列と列の間
const NOTE_H = 230, NOTE_PITCH = 355;       // 事実と範囲のカード
const UP_GAP = 330, DOWN_GAP = 410;         // 問いの行の間（見出しと操作の分）
const WIDE_GAP = 560;             // PCの枠は引いて見ることになり、文字と操作の分の場所が余計に要る
export const isWide = frame => frame.width > 500;
const FLOW_ROW = 70, FLOW_MIN = 5, FLOW_REST = 144;

export const flowHeight = steps => Math.max(FLOW_MIN, steps) * FLOW_ROW - 14;

export function upHeight(question) {
  if (question.card) return question.card.height;
  const steps = [question.current, ...question.options].map(x => x?.steps?.length ?? 0);
  return flowHeight(Math.max(...steps)) + FLOW_REST;
}

const span = (count, size, pitch) => count ? (count - 1) * pitch + size : 0;

export function layoutCase(data) {
  const ups = data.questions.filter(q => q.stage === "up"), downs = data.questions.filter(q => q.stage === "down");
  const items = {}, blocks = {}, order = [];
  const frameOf = name => data.frames[name];

  // 下流の行。まず0から積み、あとで全体をずらす。
  let y = 0;
  const downRows = downs.map((q, i) => {
    const f = frameOf(q.frame), next = downs[i + 1], row = { q, y, f };
    y += f.height + (!next ? 0 : isWide(f) || isWide(frameOf(next.frame)) ? WIDE_GAP : DOWN_GAP);
    return row;
  });
  const downH = y, middle = downH / 2;
  const downW = Math.max(...downRows.map(r => span(r.q.options.length, r.f.width, r.f.width + GAP)));
  const baseFrame = frameOf(data.base.frame), results = data.result.screens.map(s => ({ s, f: frameOf(s.frame) }));
  const resH = Math.max(...results.map(r => r.f.height));
  const downTop = Math.min(0, middle - baseFrame.height / 2, middle - resH / 2);
  const downBottom = Math.max(downH, middle + baseFrame.height / 2, middle + resH / 2);

  // 上流の行。下流の真ん中より少し上から始める。
  let uy = 0;
  const upRows = ups.map(q => { const h = upHeight(q), row = { q, y: uy, h }; uy += h + UP_GAP; return row; });
  const upH = Math.max(uy - UP_GAP, span(data.facts.length, NOTE_H, NOTE_PITCH), span(data.scope.length, NOTE_H, NOTE_PITCH));
  const upStart = middle - 320 - 620;
  const shift = TOP - Math.min(downTop, upStart);
  const upTop = upStart + shift, down = v => v + shift;

  const upW = upRows.length ? Math.max(...upRows.map(r => span(r.q.options.length + (r.q.current ? 1 : 0), CARD, CARD + GAP))) : 0;
  const upX = CARD + COLUMN, scopeX = upRows.length ? upX + upW + COLUMN : upX;
  const baseX = scopeX + CARD + 230, downX = baseX + baseFrame.width + 250, resX = downX + downW + COLUMN;

  const put = (id, x, top, w, h) => { items[id] = { x, y: top, w, h }; };
  const block = (id, x, top, w, h) => { blocks[id] = { x, y: top, w, h, r: x + w }; };

  data.facts.forEach((f, i) => put("fact." + f.id, 0, upTop + i * NOTE_PITCH, CARD, NOTE_H));
  data.scope.forEach((s, i) => put("scope." + s.id, scopeX, upTop + i * NOTE_PITCH, CARD, NOTE_H));
  block("fact", 0, upTop, CARD, span(data.facts.length, NOTE_H, NOTE_PITCH));
  block("scope", scopeX, upTop, CARD, span(data.scope.length, NOTE_H, NOTE_PITCH));

  for (const { q, y: top, h } of upRows) {
    const first = q.current ? 1 : 0;
    if (first) put("current." + q.id, upX, upTop + top, CARD, h);
    q.options.forEach((o, j) => put(q.id + "." + o.id, upX + (j + first) * (CARD + GAP), upTop + top, CARD, h));
    block(q.id, upX, upTop + top, span(q.options.length + first, CARD, CARD + GAP), h);
  }
  put("base", baseX, down(middle - baseFrame.height / 2), baseFrame.width, baseFrame.height);
  block("base", baseX, items.base.y, baseFrame.width, baseFrame.height);
  for (const { q, y: top, f } of downRows) {
    q.options.forEach((o, j) => put(q.id + "." + o.id, downX + j * (f.width + GAP), down(top), f.width, f.height));
    block(q.id, downX, down(top), span(q.options.length, f.width, f.width + GAP), f.height);
  }
  let rx = resX;
  const resY = down(middle - resH / 2);
  for (const { s, f } of results) { put("res." + s.id, rx, resY, f.width, f.height); rx += f.width + GAP; }
  block("res", resX, resY, rx - GAP - resX, resH);

  // 前へ・次へで回る順
  data.facts.forEach(f => order.push("fact." + f.id));
  for (const q of ups) q.options.forEach(o => order.push(q.id + "." + o.id));
  data.scope.forEach(s => order.push("scope." + s.id));
  for (const q of downs) q.options.forEach(o => order.push(q.id + "." + o.id));

  // 上流の線が集まる高さ。行が偶数なら行の間、奇数なら真ん中の行。
  const n = upRows.length, mid = upRows[n >> 1];
  const joinY = upTop + (!n ? span(data.facts.length, NOTE_H, NOTE_PITCH) / 2 : n % 2 ? mid.y + mid.h / 2 : mid.y - 110);

  const width = rx - GAP, height = Math.max(down(downBottom), upTop + upH) + 60;
  return {
    items, blocks, order, width, height,
    up: { x: 0, y: upTop, w: scopeX + CARD, h: upH, columnX: upX, columnR: upX + upW, joinY },
    down: { x: baseX, y: down(downTop), w: width - baseX, h: downBottom - downTop, columnX: downX, columnR: downX + downW }
  };
}
