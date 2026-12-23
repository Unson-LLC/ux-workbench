// 画面の形の検査。はみ出し、重なり、薄い字、小さすぎる字を探し、見つけた物を文で返す。ページの中で動く。
export const geometry = () => {
  const seen = e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden'; };
  const box = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }, hit = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1;
  const bad = [], stage = !document.querySelector('#stage').hidden, root = stage ? document.querySelector('#stage') : document.body, map = document.body.classList.contains('is-map');
  if (document.documentElement.scrollWidth > innerWidth) bad.push('ページが横にはみ出す ' + document.documentElement.scrollWidth);
  if (!stage && map && innerWidth > 760) {
    const cards = [...document.querySelectorAll('.uxw-card')], far = document.querySelector('#world').classList.contains('is-far'), view = box(document.querySelector('#view'));
    if (far) { cards.forEach(c => { const b = box(c); if (b[0] < view[0] || b[2] > view[2] || b[1] < view[1] || b[3] > view[3]) bad.push('盤面の外 ' + c.dataset.art);
        c.querySelectorAll('h2,.st,.tile footer>*').forEach(t => { if (!seen(t)) return; const r = document.createRange(); r.selectNodeContents(t); const q = r.getBoundingClientRect(); if (q.left < b[0] || q.right > b[2] || q.bottom > b[3] + 1) bad.push('字がはみ出す ' + c.dataset.art + ' ' + t.textContent); const px = parseFloat(getComputedStyle(t).fontSize) * c.getBoundingClientRect().width / c.offsetWidth; if (px < 10.4) bad.push('字が小さい ' + px + ' ' + t.textContent); });
        const parts = [...c.querySelectorAll('h2,.st,.mic,.tile footer')].filter(seen).map(box); parts.forEach((p, i) => parts.slice(i + 1).forEach(q => { if (hit(p, q)) bad.push('中で重なる ' + c.dataset.art); })); });
      const flags = [...document.querySelectorAll('.flag')].filter(f => seen(f) && !f.matches('.is-hit')).map(f => [f.textContent, box(f)]);
      flags.forEach(([t, f]) => cards.forEach(c => { if (hit(f, box(c))) bad.push('札が重なる ' + t + ' ' + c.dataset.art); })); }
    cards.forEach((c, i) => cards.slice(i + 1).forEach(d => { if (hit(box(c), box(d))) bad.push('カードが重なる ' + c.dataset.art + ' ' + d.dataset.art); }));
  }
  // 字と、その下の地の濃さの差。いちばん近い、色のある地と比べる
  const lum = c => { const v = c.map(x => { x /= 255; return x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, rgb = s => (s.match(/[\d.]+/g) || []).map(Number);
  const ground = e => { for (; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length === 3 || c[3] > .9) return c.slice(0, 3); } return [230, 232, 234]; };
  root.querySelectorAll(stage ? '#stage .ins *, #stage>header *, #stage .art-pane *' : '#road *, .it *, .uxw-card h2, .uxw-card .st, .uxw-card .tile footer *, #now *, #toast *').forEach(e => {
    if (!seen(e) || e.closest('.pv.is-sample,.is-dim,.is-slim,:disabled,.mic,.mk,.screen,.is-no,svg') || ![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return;
    const a = lum(rgb(getComputedStyle(e).color).slice(0, 3)), b = lum(ground(e)), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05); if (k < 4.4) bad.push('字が薄い ' + k.toFixed(1) + ' ' + e.textContent.slice(0, 16)); });
  const say = document.querySelector('#toast');
  if (seen(say)) { const t = box(say); if (t[0] < 0 || t[2] > innerWidth || t[3] > innerHeight) bad.push('知らせが画面の外');  if (t[3] - t[1] > 90) bad.push('知らせが縦に伸びている ' + (t[3] - t[1]));
    if (!stage && map && innerWidth > 760 && document.querySelector('#world').classList.contains('is-far')) document.querySelectorAll('.uxw-card').forEach(c => { if (hit(t, box(c))) bad.push('知らせがカードに重なる ' + c.dataset.art); }); }
  document.querySelectorAll('.qh>span,.qh>button').forEach(e => { const r = document.createRange(); r.selectNodeContents(e); if (seen(e) && r.getBoundingClientRect().height > 30) bad.push('見出しの横が折れている ' + e.textContent); });
  if (!stage && !map) {
    const sheet = innerWidth <= 760 && document.querySelector('.dt'), page = sheet || document.querySelector('#road');
    // 段階どうし、項目どうし、ボタンどうしが重ならず、中身が枠から出ない
    for (const what of ['.ph>:first-child', '.im', '.dc>div>section', '.d4 button']) { const l = [...page.querySelectorAll(what)].filter(seen).map(e => [e.textContent.slice(0, 14), box(e)]); l.forEach(([t, a], i) => l.slice(i + 1).forEach(([u, b]) => { if (hit(a, b)) bad.push('道のりで重なる ' + t + ' / ' + u); })); }
    page.querySelectorAll('.ph>:first-child *,.im *,.nx *,.nd-l *,.d4 *').forEach(e => { if (!seen(e) || e.closest('.pv')) return; const own = e.closest('.im,.nx,.nd-l,.d4,.ph'), b = box(own), r = box(e); if (r[0] < b[0] - 8 || r[2] > b[2] + 1 || r[3] > b[3] + 1) bad.push('道のりではみ出す ' + e.className + ' ' + e.textContent.slice(0, 16)); });
    page.querySelectorAll('.tn,.wh em,.im em,.so,.pri').forEach(e => { if (seen(e) && e.getBoundingClientRect().height < parseFloat(getComputedStyle(e).fontSize) * 1.3) bad.push('札がつぶれている ' + e.textContent); if (seen(e) && !e.matches('.pri') && e.getBoundingClientRect().height > 28) bad.push('札が折れている ' + e.textContent); });
    if (innerWidth <= 760) page.querySelectorAll('button,summary').forEach(e => { const r = e.getBoundingClientRect(); if (seen(e) && !e.closest('.nd-l,.wt') && r.height < 32) bad.push('押す所が低い ' + r.height + ' ' + e.textContent.slice(0, 14)); });
  }
  const bar = [...document.querySelectorAll('#bar>*,#now>*')].filter(seen).map(e => [e.id || e.className, box(e)]);
  if (!stage) bar.forEach(([n, a], i) => bar.slice(i + 1).forEach(([m, b]) => { if (hit(a, b)) bad.push('帯が重なる ' + n + ' ' + m); }));
  if (!stage) document.querySelectorAll('#now>*').forEach(e => { if (e.scrollWidth > e.clientWidth + 1) bad.push('帯の中がはみ出す ' + e.className); });
  if (stage) for (const pane of ['.art-pane', '.ins', '#stage>header']) { const p = document.querySelector(pane), b = box(p); p.querySelectorAll('*').forEach(e => { if (!seen(e) || e.closest('.screen,.tb,.qs,.sm,.lane-flow,iframe')) return; const r = box(e); if (r[2] > b[2] + 1 || r[0] < b[0] - 1) bad.push('はみ出す ' + pane + ' ' + e.tagName + '.' + e.className + ' ' + e.textContent.slice(0, 20)); }); }
  if (stage) { const words = [...document.querySelectorAll('.acts button,.opt header>*,.qh>*')].filter(seen).map(e => [e.textContent, box(e)]); words.forEach(([t, a], i) => words.slice(i + 1).forEach(([u, b]) => { if (hit(a, b)) bad.push('ボタンか見出しが重なる ' + t + ' / ' + u); })); }
  return [...new Set(bad)].slice(0, 12);
};
