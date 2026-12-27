// Diagramme: Kontokurve, Tagesverlauf, R-Verteilung (eigenes SVG) und Kurschart (Lightweight Charts).
(function () {
  'use strict';
  const TB = window.TB, css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const tip = document.getElementById('tip');
  function showTip(x, y, html) { tip.innerHTML = html; tip.hidden = false; const r = tip.getBoundingClientRect(); tip.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x - r.width / 2)) + 'px'; tip.style.top = Math.max(8, y - r.height - 14) + 'px'; }
  const hideTip = () => { tip.hidden = true; };
  function niceStep(span, n) { const raw = span / n, p = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= raw); }

  /** Kontostand als Fläche mit Fadenkreuz. pts: [{ x, y, label }] */
  function equity(el, pts, fmt) {
    const W = el.clientWidth, H = Math.max(142, Math.min(250, W * 0.27)), R = 50, B = 26, T = 12;
    let lo = Math.min(...pts.map(p => p.y)), hi = Math.max(...pts.map(p => p.y));
    if (hi - lo < 1) { lo -= 100; hi += 100; }
    const st = niceStep(hi - lo, 3); lo = Math.floor(lo / st + 0.02) * st; hi = Math.ceil(hi / st - 0.02) * st; // Ein paar Cent unter null öffnen keinen eigenen Abschnitt
    const x = i => pts.length < 2 ? 0 : i / (pts.length - 1) * (W - R - 8), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    let g = '<defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--gain)" stop-opacity=".22"/><stop offset="1" stop-color="var(--gain)" stop-opacity="0"/></linearGradient></defs>';
    for (let v = lo; v <= hi + 1e-6; v += st) g += `<path d="M0 ${y(v)}H${W - R}" stroke="var(--line)"/><text x="${W - R + 8}" y="${y(v) + 4}">${fmt(v)}</text>`;
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.y).toFixed(1)}`).join(''), last = pts.length - 1;
    const ticks = [...new Set((W < 500 ? [0, .5, 1] : [0, .33, .66, 1]).map(f => Math.round(f * last)))];
    g += `<path d="${line}L${x(last)} ${H - B}L0 ${H - B}Z" fill="url(#fade)"/><path d="${line}" fill="none" stroke="var(--gain)" stroke-width="1.75" stroke-linejoin="round"/>`;
    g += ticks.map(i => `<text x="${x(i)}" y="${H - 5}" text-anchor="${i === 0 ? 'start' : i === last ? 'end' : 'middle'}">${pts[i].label}</text>`).join('');
    g += `<g id="cross"><path stroke="var(--axis)" d=""/><circle r="5" fill="var(--gain)" stroke="var(--card)" stroke-width="2.5" cx="${x(last)}" cy="${y(pts[last].y)}"/></g>`;
    el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.style.height = H + 'px'; el.innerHTML = g;
    const c = el.querySelector('circle'), l = el.querySelector('#cross path');
    el.onpointermove = e => { const r = el.getBoundingClientRect(), i = Math.max(0, Math.min(last, Math.round((e.clientX - r.left) / (W - R - 8) * last))); c.setAttribute('cx', x(i)); c.setAttribute('cy', y(pts[i].y)); l.setAttribute('d', `M${x(i)} ${T}V${H - B}`); showTip(r.left + x(i), r.top + y(pts[i].y), `${pts[i].label}<br><b>${fmt(pts[i].y)} $</b>`); };
    el.onpointerleave = () => { hideTip(); l.setAttribute('d', ''); c.setAttribute('cx', x(last)); c.setAttribute('cy', y(pts[last].y)); };
  }

  /** Tagesverlauf mit Asia-Range und Ergebnis je Trade. items: [{ ts, v, label }] */
  function dayChart(el, day, now, items) {
    const W = el.clientWidth, H = 128, rg = TB.asiaRange(day), a = rg.start, b = Math.max(rg.end + 11 * 60 * TB.MIN, now), x = t => (t - a) / (b - a) * W, mid = 62;
    const max = Math.max(1, ...items.map(i => Math.abs(i.v))), h = v => Math.max(3, Math.abs(v) / max * 34);
    const hour = t => TB.parts(t, TB.DUBAI).h + ' Uhr';
    let g = `<rect x="0" y="12" width="${x(rg.end)}" height="88" rx="10" fill="var(--range)"/><text x="10" y="92">Asia-Range</text><path d="M0 ${mid}H${W}" stroke="var(--axis)"/><path d="M${x(now)} 12V100" stroke="var(--axis)"/><text x="${x(now) + 5}" y="98">jetzt</text>`;
    // Beträge nur dort anschreiben, wo Platz ist, die größten zuerst. Alle stehen in der Liste daneben.
    const named = [];
    for (const i of [...items].sort((p, q) => Math.abs(q.v) - Math.abs(p.v))) if (named.every(o => (o.v >= 0) !== (i.v >= 0) || Math.abs(x(o.ts) - x(i.ts)) > (o.label.length + i.label.length) * 3.6 + 6)) named.push(i);
    items.forEach(i => {
      const w = 10, X = x(i.ts) - w / 2, up = i.v >= 0, k = h(i.v);
      g += `<path fill="var(${up ? '--gain' : '--loss'})" d="${up ? `M${X} ${mid}v${-(k - 4 < 0 ? 0 : k - 4)}a4 4 0 0 1 4-4h${w - 8}a4 4 0 0 1 4 4V${mid}Z` : `M${X} ${mid}v${k - 4 < 0 ? 0 : k - 4}a4 4 0 0 0 4 4h${w - 8}a4 4 0 0 0 4-4V${mid}Z`}" stroke="var(--card)"/>${named.includes(i) ? `<text class="ink" text-anchor="middle" x="${X + w / 2}" y="${up ? mid - k - 9 : mid + k + 19}">${i.label}</text>` : ''}`;
    });
    g += [rg.start, rg.end, rg.end + 5 * 60 * TB.MIN, b].map((t, i, z) => `<text y="122" x="${x(t)}" text-anchor="${i === 0 ? 'start' : i === z.length - 1 ? 'end' : 'middle'}">${hour(t)}</text>`).join('');
    el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.style.height = H + 'px'; el.innerHTML = g;
  }

  /** Verteilung der Ergebnisse in R, Klassen von halben R. */
  function histogram(el, rs) {
    const W = el.clientWidth, H = W < 500 ? 160 : 190, zero = H - 40, lo = -2, hi = 3.5, st = .5, n = (hi - lo) / st, bins = Array(n).fill(0);
    rs.forEach(r => bins[Math.max(0, Math.min(n - 1, Math.floor((r - lo) / st)))]++);
    const max = Math.max(1, ...bins), w = W / n, gap = Math.max(2, w * 0.18), y = v => 22 + (1 - v / max) * (zero - 22), lab = v => (v < 0 ? '−' : '') + String(Math.abs(v)).replace('.', ',');
    let g = '';
    bins.forEach((b, i) => {
      const a = lo + i * st, name = i === 0 ? `unter ${lab(a + st)} R` : i === n - 1 ? `${lab(a)} R und mehr` : `${lab(a)} bis ${lab(a + st)} R`;
      if (b) g += `<path fill="var(${a < 0 ? '--loss' : '--gain'})" d="M${i * w + gap} ${zero}V${Math.min(zero, y(b) + 4)}a4 4 0 0 1 4-4h${w - 8 - 2 * gap}a4 4 0 0 1 4 4V${zero}Z"/>`;
      if (b === max) g += `<text class="ink" text-anchor="middle" x="${(i + .5) * w}" y="${y(b) - 6}">${b}</text>`;
      g += `<rect data-t="${name}: ${b} Trades" x="${i * w}" y="0" width="${w}" height="${zero}" fill="transparent"/>`;
    });
    g += `<path d="M0 ${zero}H${W}" stroke="var(--axis)"/>` + [-1, 0, 1, 2, 3].map(v => `<text text-anchor="middle" x="${(v - lo) / st * w}" y="${zero + 18}">${v > 0 ? '+' : ''}${lab(v)} R</text>`).join('');
    el.setAttribute('viewBox', `0 0 ${W} ${H - 14}`); el.style.height = H - 14 + 'px'; el.innerHTML = g;
    el.onpointermove = e => { const t = e.target.dataset && e.target.dataset.t; t ? showTip(e.clientX, e.clientY, t) : hideTip(); };
    el.onpointerleave = hideTip;
  }

  /** Kurschart eines Trades. Zeiten werden als Dubai-Zeit gezeigt. */
  let chart = null;
  function price(el, bars, range, t, lage) {
    dropPrice();
    const small = el.clientWidth < 500, L = window.LightweightCharts, ink = css('--ink'), soft = css('--soft'), off = 4 * 3600, sec = ts => Math.floor(ts / 1000) + off;
    chart = L.createChart(el, { autoSize: true, layout: { background: { color: 'transparent' }, textColor: soft, fontFamily: 'Geist, system-ui, sans-serif', fontSize: small ? 10 : 11, attributionLogo: true },
      grid: { vertLines: { visible: false }, horzLines: { color: css('--line') } }, rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
      localization: { locale: 'de-DE', priceFormatter: v => v.toLocaleString('de-DE', { maximumFractionDigits: t.idx === 'GOLD' ? 1 : 0 }) }, handleScroll: { vertTouchDrag: false } });
    const s = chart.addSeries(L.CandlestickSeries, { upColor: css('--gain'), downColor: css('--loss'), wickUpColor: css('--gain'), wickDownColor: css('--loss'), borderVisible: false, priceLineVisible: false, lastValueVisible: false });
    s.setData(bars.map(b => ({ time: sec(b.ts), open: b.o, high: b.h, low: b.l, close: b.c })));
    // Asia-Range als Fläche zwischen Hoch und Tief
    const box = chart.addSeries(L.BaselineSeries, { baseValue: { type: 'price', price: range ? range.lo : 0 }, topLineColor: css('--axis'), topFillColor1: css('--gain') + '2E', topFillColor2: css('--gain') + '2E', bottomLineColor: 'transparent', bottomFillColor1: 'transparent', bottomFillColor2: 'transparent', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    if (range) box.setData(bars.filter(b => b.ts >= (range.start || 0) && b.ts < range.end).map(b => ({ time: sec(b.ts), value: range.hi })));
    if (lage) {
      // Nur was in der Nähe des Trades liegt, sonst staucht es den Chart
      const lo = Math.min(...bars.map(b => b.l)), hi = Math.max(...bars.map(b => b.h)), pad = (hi - lo) * 0.25, near = (a, b) => b >= lo - pad && a <= hi + pad;
      for (const z of lage.bands || ['long', 'short'].map(d => TB.lage.nearest(lage, d))) {
        if (!z || !near(z.lo, z.hi)) continue; const { dir } = z;
        const c = css(dir === 'long' ? '--gain' : '--loss'), band = chart.addSeries(L.BaselineSeries, { baseValue: { type: 'price', price: z.lo }, topLineColor: c, topFillColor1: c + '26', topFillColor2: c + '26', bottomLineColor: 'transparent', bottomFillColor1: 'transparent', bottomFillColor2: 'transparent', lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
        band.setData(bars.filter(b => b.ts >= z.ts).map(b => ({ time: sec(b.ts), value: z.hi })));
      }
      if (lage.prev) for (const [v, l] of [[lage.prev.hi, 'Vortag Hoch'], [lage.prev.lo, 'Vortag Tief']]) if (near(v, v)) s.createPriceLine({ price: v, color: css('--axis'), lineWidth: 1, lineStyle: 1, title: small ? '' : l });
    }
    s.createPriceLine({ price: t.entry, color: ink, lineWidth: 1, lineStyle: 2, title: small ? '' : 'Einstieg' });
    if (t.stop != null) s.createPriceLine({ price: t.stop, color: css('--loss'), lineWidth: 1, lineStyle: 2, title: small ? '' : 'Stop' });
    if (t.aim != null) { // Trade des Bots: Stop und Ziel gehören immer ins Bild
      const all = [t.entry, t.stop, t.aim].filter(Number.isFinite);
      s.applyOptions({ autoscaleInfoProvider: old => { const x = old(); if (x && x.priceRange) x.priceRange = { minValue: Math.min(x.priceRange.minValue, ...all), maxValue: Math.max(x.priceRange.maxValue, ...all) }; return x; } });
      s.createPriceLine({ price: t.aim, color: css('--gain'), lineWidth: 1, lineStyle: 2, title: small ? '' : 'Ziel' });
    }
    // Bei mehreren Positionen jeder Ein- und Ausstieg für sich, beschriftet nur der erste Einstieg und der letzte Ausstieg
    const shift = t.salt === undefined ? 0 : TB.sample.STEP, long = t.dir === 'long', at = ts => Math.floor(sec(ts - shift) / 300) * 300, legs = t.legs || [t], marks = [];
    const put = (list, look, name) => { const l = [...new Set(list.map(at))].sort((a, b) => a - b), k = name === 'Einstieg' ? 0 : l.length - 1; l.forEach((time, i) => marks.push({ time, color: ink, ...look, text: i !== k ? '' : list.length > 1 ? `${list.length} ${name}e` : name })); };
    put(legs.map(l => l.entryTs), { position: long ? 'belowBar' : 'aboveBar', shape: long ? 'arrowUp' : 'arrowDown' }, 'Einstieg');
    put(legs.flatMap(l => (l.exits ? l.exits.map(x => x.ts) : l.exitTs != null ? [l.exitTs] : [])), { position: long ? 'aboveBar' : 'belowBar', shape: 'circle' }, 'Ausstieg');
    marks.sort((a, b) => a.time - b.time);
    L.createSeriesMarkers(s, marks);
    chart.timeScale().fitContent();
  }
  function dropPrice() { if (chart) { chart.remove(); chart = null; } }
  TB.charts = { equity, dayChart, histogram, price, dropPrice, hideTip };
})();
