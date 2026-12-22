// Zonen, Struktur und Level je Zeiteinheit, nachgerechnet nach der Beschreibung und den Einstellungen, mit denen Marco seine Charts liest (22.12.2026).
// Nur zur Beschreibung der Marktlage beim Einstieg. Was sich nicht nachrechnen lässt, fehlt hier: die Punkte für Liquidität und geschätzte Liquidationen.
(function (root) {
  'use strict';
  const TB = root.TB, MIN = TB.MIN, H1 = 60 * MIN, DAY = TB.DAY, NY = 'America/New_York';
  const SET = {
    block: { swing: 3, look: 10, move: 1.2, size: 0.3, volume: 1.3, stars: 2, max: 5 }, // Order Blocks: Hoch oder Tief aus 3 Kerzen je Seite, auch für Trend und Hochs und Tiefs, Rückblick, Mindestspanne der Bruchkerze und Mindestgröße in ATR; das Volumen gilt ab dem 1,3-Fachen als hoch (Annahme)
    zone: { swing: 5, next: 0.5, cap: 1, broken: 10 },                     // Zonen aus dem Bruch einer Stunde, höchstens eine Stundenspanne (ATR) hoch; ohne Gegenkerze eine halbe
    pattern: { swing: 5, match: 0.5, shoulder: 1.25, height: 2, forget: 150 }, // Abstände in ATR; Schultern dürfen weiter auseinanderliegen als zwei Hochs, abgelesen an einem Beispiel
    stop: 0.2, near: 3,                                                    // Stop-Puffer in ATR; Level, die höchstens so viele Punkte auseinanderliegen, gelten als starke Zone
  };
  const TF = { m5: 5 * MIN, m15: 15 * MIN, h1: H1, h4: 4 * H1, d: DAY };
  // Der Handelstag der Charts beginnt um 17 Uhr in New York. Der Abstand zur Weltzeit wird je Stunde nur einmal ermittelt.
  const offs = new Map();
  function shift(ts) { const k = Math.floor(ts / H1); let o = offs.get(k); if (o === undefined) { const p = TB.parts(k * H1, NY); o = Date.parse(`${p.day}T00:00:00Z`) + p.h * H1 - k * H1 + 7 * H1; offs.set(k, o); if (offs.size > 60000) offs.clear(); } return o; }
  /** Nummer des Handelstags, gezählt in Tagen seit 1970. */
  const dayNo = ts => Math.floor((ts + shift(ts)) / DAY);
  const START = { d: ts => dayNo(ts) * DAY - shift(ts), h4: ts => { const s = shift(ts); return Math.floor((ts + s) / TF.h4) * TF.h4 - s; } };
  /** Fasst Kerzen zu einer größeren Zeiteinheit zusammen. Die letzte ist unfertig, wenn at vor ihrem Ende liegt, und fällt dann weg. */
  function gather(bars, tf, at) {
    const out = [], size = TF[tf], key = START[tf] || (ts => Math.floor(ts / size) * size); let a = null;
    for (const b of bars) { const ts = key(b.ts); if (!a || a.ts !== ts) out.push(a = { ts, o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 }); else { a.h = Math.max(a.h, b.h); a.l = Math.min(a.l, b.l); a.c = b.c; a.v += b.v || 0; } }
    if (a && a.ts + size > at) out.pop();
    return out;
  }

  /** Struktur einer Zeiteinheit: Trend, Brüche, letzte Hochs und Tiefs, verteidigte Punkte, Order Blocks und die Zonen aus dem letzten Bruch. */
  function structure(bars, len) {
    const S = SET.block, me = { trend: null, atr: null, blocks: [], lost: [], breaks: [], highs: [], lows: [], strong: { long: null, short: null }, zones: { long: null, short: null }, range: null, bars };
    let high = null, low = null, tr = 0;
    const pivot = (i, k, s) => { for (let j = i - len; j <= i + len; j++) if (j !== i && (s * bars[j][k] > s * bars[i][k] || (j < i && bars[j][k] === bars[i][k]))) return false; return true; };
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i], prev = bars[i - 1], range = prev ? Math.max(b.h, prev.c) - Math.min(b.l, prev.c) : b.h - b.l;
      // Durchschnittliche Spanne aus 14 Kerzen, geglättet nach Wilder
      if (i < 14) { tr += range / 14; if (i === 13) me.atr = tr; } else me.atr = (me.atr * 13 + range) / 14;
      const atr = me.atr;
      // Nur ein Schlusskurs hinter der Zone macht sie ungültig
      const dead = z => (z.dir === 'long' ? b.c < z.lo : b.c > z.hi);
      for (const z of me.blocks) if (dead(z) && z.stars >= S.stars) me.lost.push({ ...z, lost: b.ts });
      me.blocks = me.blocks.filter(z => !dead(z)); me.lost = me.lost.slice(-2);
      for (const d of ['long', 'short']) { const z = me.zones[d]; if (z && !z.broken && dead(z)) z.broken = i; if (z && z.broken && i - z.broken > SET.zone.broken) me.zones[d] = null; }
      // Lücke zwischen Zone und erster Kerze nach dem Bruch
      for (const z of me.blocks) if (i - z.at === 1 && hole(z.dir, i)) { z.gap = 1; z.stars = rate(z); }
      const p = i - len;
      if (p >= len) {
        if (pivot(p, 'h', 1)) { const was = me.highs[me.highs.length - 1]; high = { v: bars[p].h, i: p, ts: bars[p].ts, atr, name: was && bars[p].h <= was.v ? 'LH' : 'HH' }; me.highs.push(high); }
        if (pivot(p, 'l', -1)) { const was = me.lows[me.lows.length - 1]; low = { v: bars[p].l, i: p, ts: bars[p].ts, atr, name: was && bars[p].l >= was.v ? 'HL' : 'LL' }; me.lows.push(low); }
      }
      if (high && b.c > high.v) { broke('long', high, i); high = null; } else if (low && b.c < low.v) { broke('short', low, i); low = null; }
    }
    // Spanne: letztes Hoch und Tief; läuft der Kurs darüber hinaus, wandert die Grenze mit
    const hi = me.highs[me.highs.length - 1], lo = me.lows[me.lows.length - 1];
    if (hi && lo) me.range = { hi: Math.max(hi.v, ...bars.slice(hi.i).map(b => b.h)), lo: Math.min(lo.v, ...bars.slice(lo.i).map(b => b.l)) };
    return me;

    /** Lücke aus drei Kerzen, die mit Kerze i endet. */
    function hole(dir, i) { return dir === 'long' ? bars[i].l > bars[i - 2].h : bars[i].h < bars[i - 2].l; }
    /** Sterne: einer für die kräftige Bruchkerze, ohne die es keine Zone gibt, je einer für eine Lücke und hohes Volumen. */
    function rate(z) { return 1 + z.gap + z.vol; }
    function broke(dir, s, i) {
      const b = bars[i], up = dir === 'long', atr = me.atr;
      me.breaks.push({ dir, turn: me.trend !== null && me.trend !== dir, v: s.v, ts: b.ts, i }); me.trend = dir;
      const own = up ? me.lows : me.highs, base = own[own.length - 1]; if (base) me.strong[dir] = base;
      if (!atr) return;
      let c = null, at = -1;
      for (let j = i - 1; j >= Math.max(0, i - S.look); j--) if (up ? bars[j].c < bars[j].o : bars[j].c > bars[j].o) { c = bars[j]; at = j; break; }
      const pad = SET.zone.next * atr, most = SET.zone.cap * atr;
      me.zones[dir] = up ? { dir, hi: s.v, lo: c && c.l < s.v ? Math.max(c.l, s.v - most) : s.v - pad, at: i, ob: !!(c && c.l < s.v), ts: b.ts, turn: me.breaks[me.breaks.length - 1].turn } : { dir, lo: s.v, hi: c && c.h > s.v ? Math.min(c.h, s.v + most) : s.v + pad, at: i, ob: !!(c && c.h > s.v), ts: b.ts, turn: me.breaks[me.breaks.length - 1].turn };
      if (!c || c.h - c.l < S.size * atr || b.h - b.l < S.move * atr) return;
      const v = bars.slice(Math.max(0, i - 20), i).map(x => x.v), vol = b.v > 0 && v.length === 20 && v.every(x => x > 0) && b.v >= S.volume * TB.mean(v) ? 1 : 0;
      let gap = 0; for (let j = at + 2; j <= i; j++) if (hole(dir, j)) gap = 1;
      let z = { dir, lo: c.l, hi: c.h, ts: c.ts, at: i, gap, vol };
      // Überlappende Zonen derselben Richtung werden eine
      for (const o of me.blocks.filter(x => x.dir === dir && x.lo <= z.hi && x.hi >= z.lo)) { z = { ...z, lo: Math.min(z.lo, o.lo), hi: Math.max(z.hi, o.hi), ts: Math.min(z.ts, o.ts), gap: Math.max(z.gap, o.gap), vol: Math.max(z.vol, o.vol) }; me.blocks.splice(me.blocks.indexOf(o), 1); }
      z.stars = rate(z); me.blocks.push(z);
    }
  }

  /**
   * Wie oft der Kurs seit Kerze from schon in der Zone war, gezählt auf ihrer eigenen Zeiteinheit. Aufeinanderfolgende Kerzen sind ein Besuch,
   * er endet erst mit einer Kerze ganz außerhalb. Der Weg beim Bruch, aus dem die Zone entstand, und der noch laufende Besuch zählen nicht.
   */
  function tests(bars, from, dir, lo, hi) {
    let n = 0, inside = true, born = true;
    for (let i = from + 1; i < bars.length; i++) {
      const now = dir === 'long' ? bars[i].l <= hi : bars[i].h >= lo;
      if (inside && !now) { if (!born) n++; born = false; }
      inside = now;
    }
    return n;
  }
  /**
   * Wo ein Einstieg zum Kurs price lag: zone ist die Zone in Handelsrichtung, an der er stand, mit der Zahl früherer Tests, sonst null.
   * Zuerst zählt die Zone aus dem Stundenbruch, dann die Order Blocks ab der kleinsten Zeiteinheit, so wie der Chart sie zeigt.
   * Bis zu einer durchschnittlichen 5-Minuten-Spanne daneben gilt noch als an der Zone (Annahme).
   * spot ist die Lage in der 4-Stunden-Spanne von 0 (Tief) bis 1 (Hoch).
   */
  function entry(z, dir, price) {
    const box = (dir === 'long' ? z.buy : z.sell).box, all = [box && { ...box, tf: 'auto' }, ...Object.keys(TF).flatMap(tf => z.blocks[tf][dir].map(b => ({ ...b, tf })))].filter(Boolean);
    const at = all.find(b => price >= b.lo - z.atr.m5 && price <= b.hi + z.atr.m5), r = z.range.h4;
    return { zone: at ? { tf: at.tf, lo: at.lo, hi: at.hi, seen: at.seen } : null, spot: r && r.hi > r.lo ? +Math.min(1, Math.max(0, (price - r.lo) / (r.hi - r.lo))).toFixed(2) : null };
  }

  /** Chartmuster nach ihrem Stand bei der letzten Kerze: im Aufbau oder mit Schlusskurs jenseits der Nackenlinie. Steigende Muster werden gespiegelt gerechnet. */
  function patterns(st) {
    const P = SET.pattern, { bars } = st, end = bars.length - 1, out = [];
    for (const s of [1, -1]) {
      const pts = s > 0 ? st.highs : st.lows, low = b => (s > 0 ? b.l : -b.h), high = b => (s > 0 ? b.h : -b.l), val = p => s * p.v;
      const dip = (a, b) => { let k = a + 1; for (let j = a + 1; j < b; j++) if (low(bars[j]) < low(bars[k])) k = j; return { i: k, v: low(bars[k]) }; };
      const top = (a, b) => { let m = -Infinity; for (let j = a + 1; j < b; j++) m = Math.max(m, high(bars[j])); return m; };
      for (let q = 1; q < pts.length; q++) {
        const last = pts[q], atr = last.atr, found = []; if (!atr || end - last.i > 2 * P.forget) continue;
        for (let k = q - 1; k >= 0 && last.i - pts[k].i <= P.forget; k--) {
          const p = pts[k], n = dip(p.i, last.i), hi = Math.max(val(p), val(last));
          if (Math.abs(val(p) - val(last)) <= P.match * atr && top(p.i, last.i) <= hi && hi - n.v >= P.height * atr) { found.push({ form: s > 0 ? 'top' : 'bottom', at: last.i, line: () => n.v, peak: hi, base: n.v, from: p.ts }); break; }
        }
        heads: for (let k = q - 1; k > 0 && last.i - pts[k].i <= P.forget; k--) for (let j = k - 1; j >= 0 && last.i - pts[j].i <= P.forget; j--) {
          const head = pts[k], left = pts[j], n1 = dip(left.i, head.i), n2 = dip(head.i, last.i), slope = (n2.v - n1.v) / (n2.i - n1.i), line = i => n1.v + slope * (i - n1.i);
          if (val(head) - Math.max(val(left), val(last)) < P.match * atr || Math.abs(val(left) - val(last)) > P.shoulder * atr || top(left.i, last.i) > val(head)) continue;
          if (Math.abs(n1.v - n2.v) > (val(head) - Math.max(n1.v, n2.v)) / 2) continue; // Steile Nackenlinien liegen beim Bruch weit weg vom Muster
          if (val(head) - line(head.i) < P.height * atr || Math.min(val(left), val(last)) <= Math.max(n1.v, n2.v)) continue;
          found.push({ form: s > 0 ? 'shoulders' : 'inverse', at: last.i, line, peak: val(head), base: line(head.i), from: left.ts }); break heads;
        }
        for (const f of found) {
          let hit = null, dead = false;
          for (let i = f.at + 1; i <= end && !hit && !dead; i++) { const c = s * bars[i].c; if (c > f.peak) dead = true; else if (c < f.line(i)) hit = i; else if (i - f.at > P.forget) dead = true; }
          if (dead || (hit !== null && (end - hit > P.forget || hit < f.at + P.swing && f.at + P.swing > end))) continue;
          const neck = f.line(hit ?? end);
          out.push({ form: f.form, dir: s > 0 ? 'short' : 'long', from: f.from, neck: s * neck, target: s * (neck - (f.peak - f.base)), broke: hit === null ? null : bars[hit].ts, last: hit ?? f.at + P.swing });
        }
      }
    }
    // Je Nackenlinie nur einmal, das jüngste zuerst
    const seen = new Set(), key = f => `${f.form}${f.neck.toFixed(1)}`;
    return out.sort((a, b) => b.last - a.last || b.from - a.from).filter(f => !seen.has(key(f)) && seen.add(key(f)));
  }

  /** Vorperioden: Hoch, Mitte und Tief der letzten abgeschlossenen Periode. 3D und 2W zählen TradingView ab einem Tag, der sich nur aus einem Beispiel ableiten ließ. */
  const monday = d => Math.floor((d - 4) / 7), date = d => new Date(d * DAY);
  function levels(days, today) {
    const real = days.map(b => ({ ...b, d: dayNo(b.ts + H1) })), weekend = real.some(b => (b.d + 3) % 7 > 4), year = d => date(d).getUTCFullYear();
    const open = d => { const a = Date.UTC(year(d), 0, 1) / DAY; if (weekend) return d - a; let n = 0; for (let x = a; x < d; x++) if ((x + 3) % 7 < 5) n++; return n; };
    const KEYS = { D: d => d, '3D': d => year(d) * 1000 + Math.floor(open(d) / 3), W: monday, '2W': d => Math.floor(monday(d) / 2), M: d => year(d) * 12 + date(d).getUTCMonth(), '3M': d => Math.floor((year(d) * 12 + date(d).getUTCMonth()) / 3), '12M': year };
    const out = [];
    for (const [tf, key] of Object.entries(KEYS)) {
      const now = key(today), before = real.filter(b => key(b.d) < now), last = before.length && key(before[before.length - 1].d), l = before.filter(b => key(b.d) === last);
      if (!l.length || l.length === before.length && tf !== 'D') continue; // Reicht der Bestand nicht über den Beginn der Periode zurück, wären Hoch und Tief unvollständig
      const hi = Math.max(...l.map(b => b.h)), lo = Math.min(...l.map(b => b.l)); out.push({ tf, hi, lo, mid: (hi + lo) / 2 });
    }
    return out;
  }
  /** Level aus mehreren Vorperioden, die fast auf demselben Kurs liegen. */
  function strong(list) {
    const pts = list.flatMap(l => [['hi', l.hi], ['mid', l.mid], ['lo', l.lo]].map(([side, v]) => ({ tf: l.tf, side, v }))).sort((a, b) => a.v - b.v), out = []; let g = [];
    const flush = () => { if (new Set(g.map(x => x.tf)).size > 1) out.push({ lo: g[0].v, hi: g[g.length - 1].v, of: g.map(x => x.tf + ' ' + x.side) }); g = []; };
    for (const p of pts) { if (g.length && p.v - g[g.length - 1].v > SET.near) flush(); g.push(p); }
    flush(); return out;
  }

  const HOURS = { asia: [20, 24], london: [2, 5], us: [7, 10] };
  /** Letzte fertige Sitzung je Markt, in New Yorker Zeit, und ob Hoch und Tief danach geholt wurden. */
  function sessions(bars, at) {
    const out = {}, recent = bars.filter(b => b.ts >= at - 4 * DAY);
    for (const [k, [from, to]] of Object.entries(HOURS)) {
      let s = null, last = null; const during = ts => { const h = ((ts + shift(ts)) % DAY / H1 + 17) % 24; return h >= from && h < to; };
      for (const b of recent) {
        const day = dayNo(b.ts);
        if (during(b.ts)) { if (!s || s.day !== day) s = { day, from: b.ts, hi: b.h, lo: b.l, hiTaken: null, loTaken: null }; else { s.hi = Math.max(s.hi, b.h); s.lo = Math.min(s.lo, b.l); } continue; }
        if (!s) continue;
        last = s; if (b.h > s.hi) s.hiTaken ??= b.ts; if (b.l < s.lo) s.loTaken ??= b.ts;
      }
      if (s && !during(at)) last = s;
      if (last) out[k] = last;
    }
    return out;
  }

  /** Ganze Kerzenreihe einer großen Zeiteinheit: alte Kerzen aus dem Bestand, die jüngsten aus den feinen Kursen. */
  function long(old, bars, tf, at) {
    const fresh = gather(bars, tf, at).slice(1), from = fresh.length ? fresh[0].ts : at - TF[tf] + 1;
    return [...(old || []).filter(b => b.ts < from), ...fresh];
  }

  /** Die ganze Lage zum Zeitpunkt at aus fertigen 5-Minuten-Kerzen bars, dazu ältere 4-Stunden- und Tageskerzen. Kleine Zahlenreihen, damit sie an jedem Trade gespeichert werden kann. */
  function read({ bars, h4, d }, at) {
    const fine = bars.filter(b => b.ts + TF.m5 <= at); if (fine.length < 300) return null;
    const price = fine[fine.length - 1].c, digits = price >= 10000 ? 1 : 2, n = v => (v == null ? null : +v.toFixed(digits));
    const list = { m5: fine, m15: gather(fine, 'm15', at), h1: gather(fine, 'h1', at), h4: long(h4, fine, 'h4', at), d: long(d, fine, 'd', at) }, small = {}, big = {};
    for (const k of Object.keys(TF)) { small[k] = structure(list[k], SET.block.swing); big[k] = structure(list[k], SET.zone.swing); }
    const away = z => (z.dir === 'long' ? Math.max(0, price - z.hi) : Math.max(0, z.lo - price)), side = (k, dir) => small[k].blocks.filter(z => z.dir === dir && z.stars >= SET.block.stars).sort((a, b) => away(a) - away(b)).slice(0, SET.block.max);
    const pad = SET.stop * small.m5.atr, blocks = {};
    for (const k of Object.keys(TF)) blocks[k] = Object.fromEntries(['long', 'short'].map(dir => [dir, side(k, dir).slice(0, k === 'm5' ? 5 : 3).map(z => ({ lo: n(z.lo), hi: n(z.hi), stars: z.stars, seen: tests(list[k], z.at, dir, z.lo, z.hi), ts: z.ts, ...(k === 'm5' ? { stop: n(dir === 'long' ? z.lo - pad : z.hi + pad) } : {}) }))]));
    const lev = levels(list.d, dayNo(at)), ses = sessions(fine, at), range = k => big[k].range && { hi: n(big[k].range.hi), lo: n(big[k].range.lo) }, wide = big.h4.range, day = lev.find(l => l.tf === 'D');
    // Zonen aus dem Stundenbruch mit ihren Gründen; ohne gültige Zone die nächste am verteidigten Hoch oder Tief
    const zone = dir => {
      const up = dir === 'long', z = big.h1.zones[dir], base = big.h1.strong[dir], half = SET.zone.next * big.h1.atr, why = [], gone = z && z.broken ? { lo: n(z.lo), hi: n(z.hi) } : null;
      const box = z && !z.broken ? { lo: z.lo, hi: z.hi, at: z.at, next: false } : base && (up ? price >= base.v : price <= base.v) ? { lo: up ? base.v : base.v - half, hi: up ? base.v + half : base.v, at: base.i, next: true } : null;
      if (!box) return { box: null, gone };
      why.push(box.next ? 'strong' : z.turn ? 'choch' : 'bos'); if (!box.next && z.ob) why.push('h1');
      for (const k of ['h4', 'd']) if (small[k].blocks.some(o => o.dir === dir && o.stars >= SET.block.stars && o.lo <= box.hi && o.hi >= box.lo)) why.push(k);
      const inside = v => v != null && v >= box.lo && v <= box.hi;
      if (day && inside(up ? day.lo : day.hi)) why.push('prev');
      if (ses.asia && inside(up ? ses.asia.lo : ses.asia.hi)) why.push('asia');
      if (wide && (up ? (box.lo + box.hi) / 2 < (wide.hi + wide.lo) / 2 : (box.lo + box.hi) / 2 > (wide.hi + wide.lo) / 2)) why.push('half');
      return { box: { lo: n(box.lo), hi: n(box.hi), next: box.next, stars: why.length, seen: tests(list.h1, box.at, dir, box.lo, box.hi), why }, gone };
    };
    // Bruchlevel, die der Kurs seitdem nicht wieder berührt hat
    const open = k => ['long', 'short'].flatMap(dir => { const s = big[k]; return s.breaks.filter(b => b.dir === dir && s.bars.slice(b.i + 1).every(x => (dir === 'long' ? x.l > b.v : x.h < b.v)) && (dir === 'long' ? price > b.v : price < b.v)).slice(-3).map(b => ({ dir, v: n(b.v), ts: b.ts })); });
    // Kerzen ohne Docht auf einer Seite, deren Kante noch nicht überschritten wurde
    const flat = k => { const l = list[k]; return ['hi', 'lo'].flatMap(s => l.filter((b, i) => b.h > b.l && (s === 'hi' ? Math.max(b.o, b.c) === b.h : Math.min(b.o, b.c) === b.l) && l.slice(i + 1).every(x => (s === 'hi' ? x.h <= b.h : x.l >= b.l)) && fine.every(x => x.ts < b.ts + TF[k] || (s === 'hi' ? x.h <= b.h : x.l >= b.l))).slice(-3).map(b => ({ side: s, v: n(s === 'hi' ? b.h : b.l), ts: b.ts }))); };
    const swing = l => l.length ? { v: n(l[l.length - 1].v), name: l[l.length - 1].name } : null, lost = small.m5.lost[small.m5.lost.length - 1], forms = patterns(big.m5);
    return {
      v: 3, at, price: n(price), bias: Object.fromEntries(Object.keys(TF).map(k => [k, small[k].trend])), lost: lost ? { dir: lost.dir, ts: lost.lost } : null,
      atr: { m5: n(small.m5.atr), h1: n(big.h1.atr), h4: n(big.h4.atr) }, blocks, sell: zone('short'), buy: zone('long'),
      range: { m15: range('m15'), h1: range('h1'), h4: range('h4') }, swings: { hi: swing(small.h1.highs), lo: swing(small.h1.lows), strongHi: small.h1.strong.short && n(small.h1.strong.short.v), strongLo: small.h1.strong.long && n(small.h1.strong.long.v) },
      levels: lev.map(l => ({ tf: l.tf, hi: n(l.hi), mid: n(l.mid), lo: n(l.lo) })), strong: strong(lev).map(s => ({ ...s, lo: n(s.lo), hi: n(s.hi) })),
      sessions: Object.fromEntries(Object.entries(ses).map(([k, s]) => [k, { hi: n(s.hi), lo: n(s.lo), hiTaken: s.hiTaken, loTaken: s.loTaken }])),
      open: { h1: open('h1'), m15: open('m15') }, flat: { h1: flat('h1'), h4: flat('h4') }, patterns: forms.slice(0, 2).map(({ last, ...f }) => ({ ...f, neck: n(f.neck), target: n(f.target) })),
    };
  }

  TB.zonen = { SET, TF, gather, structure, patterns, levels, strong, sessions, tests, entry, read, dayNo, shift, START };
  if (typeof module !== 'undefined') module.exports = TB.zonen;
})(typeof window !== 'undefined' ? window : globalThis);
