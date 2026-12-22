// Marktlage: Trend, Zonen, Handelszeiten, Asia-Range und Vortag. Eigene Nachrechnung verbreiteter Chart-Regeln.
// Andere Programme mit denselben Begriffen können einzelne Zonen anders zeichnen.
// Alles rechnet nur mit abgeschlossenen Kerzen, damit der Test an alten Kursen nichts aus der Zukunft weiß.
(function (root) {
  'use strict';
  const TB = root.TB, MIN = TB.MIN, H1 = 60 * MIN, H4 = 240 * MIN, STEP = 5 * MIN;
  const RULE = {
    swing: 5, swingSmall: 3,      // Kerzen links und rechts eines Hochs oder Tiefs: 1 und 4 Stunden, 5 Minuten
    minStars: 2,                  // schwächere Zonen zählen nicht
    memory: 12,                   // so viele 5-Minuten-Kerzen darf die Berührung her sein, bis die Bestätigung kommt
    buffer: 0.1,                  // Abstand des Stops hinter der Zone, in durchschnittlichen Stundenspannen
    target: 2,                    // Ziel als Vielfaches des Stops
    maxCost: 0.1,                 // Spread höchstens dieser Anteil des Stops
    closeHour: 22,                // spätestens dann raus, Uhrzeit Amsterdam
  };
  const TIMES = TB.TIMES, tradable = TB.tradable;
  // Amsterdamer Uhrzeit je Stunde nur einmal ermitteln, sonst dauert der Test an langen Kursverläufen Minuten
  let hourKey = null, hourVal = null;
  const clock = ts => { const k = Math.floor(ts / H1); if (k !== hourKey) { hourKey = k; hourVal = TB.parts(ts, TB.AMS); } return hourVal; };

  /** Verfolgt Hochs, Tiefs, Brüche und Zonen einer Zeiteinheit, Kerze für Kerze. */
  function tracker(len) {
    const bars = [], ranges = [], me = { trend: null, atr: null, zones: [], event: null, push };
    let high = null, low = null;
    const pivot = (i, k, s) => { for (let j = i - len; j <= i + len; j++) if (j !== i && (s * bars[j][k] > s * bars[i][k] || (j < i && bars[j][k] === bars[i][k]))) return false; return true; };
    function push(b) {
      const prev = bars[bars.length - 1], i = bars.push(b) - 1;
      ranges.push(prev ? Math.max(b.h, prev.c) - Math.min(b.l, prev.c) : b.h - b.l);
      if (ranges.length > 14) ranges.shift();
      const atr = me.atr = ranges.length === 14 ? TB.mean(ranges) : null;
      me.event = null;
      // Zonen: ein Schlusskurs hinter der Zone macht sie ungültig, ein Docht nicht
      me.zones = me.zones.filter(z => (z.dir === 'long' ? b.c >= z.lo : b.c <= z.hi));
      for (const z of me.zones) {
        if (i - z.at === 1 && (z.dir === 'long' ? b.l > bars[z.at - 1].h : b.h < bars[z.at - 1].l)) z.gap = 1;
        if (i - z.at <= 3 && (z.dir === 'long' ? b.h - z.level : z.level - b.l) >= 1.5 * z.atr) z.move = 1;
        z.stars = Math.min(3, 1 + z.gap + z.move + z.vol);
      }
      const p = i - len;
      if (p >= len) {
        if (pivot(p, 'h', 1)) high = { v: bars[p].h, i: p };
        if (pivot(p, 'l', -1)) low = { v: bars[p].l, i: p };
      }
      // Bruch zählt nur mit Schlusskurs
      if (high && b.c > high.v) { broke('long', high); high = null; } else if (low && b.c < low.v) { broke('short', low); low = null; }
      function broke(dir, s) {
        me.event = { dir, turn: me.trend !== null && me.trend !== dir, level: s.v, ts: b.ts };
        me.trend = dir;
        if (!atr || b.h - b.l < atr) return;
        for (let j = i - 1; j >= Math.max(1, s.i); j--) {
          const c = bars[j], against = dir === 'long' ? c.c < c.o : c.c > c.o;
          if (!against) continue;
          if (c.h - c.l >= 0.3 * atr) {
            const v = bars.slice(Math.max(0, i - 20), i).map(x => x.v), vol = b.v > 0 && v.length === 20 && v.every(x => x > 0) && b.v >= 1.5 * TB.mean(v) ? 1 : 0;
            const move = (dir === 'long' ? b.h - s.v : s.v - b.l) >= 1.5 * atr ? 1 : 0;
            me.zones = me.zones.filter(z => z.ts !== c.ts || z.dir !== dir);
            me.zones.push({ dir, lo: c.l, hi: c.h, ts: c.ts, at: i, level: s.v, atr, gap: 0, move, vol, stars: Math.min(3, 1 + move + vol) });
          }
          return;
        }
      }
    }
    return me;
  }

  /** Läuft über 5-Minuten-Kerzen und kennt nach jeder Kerze die ganze Lage. bars: [{ ts, o, h, l, c, v? }] */
  function market() {
    const m = { h1: tracker(RULE.swing), h4: tracker(RULE.swing), m5: tracker(RULE.swingSmall), turn: null, asia: null, prev: null, day: null, now: null, push };
    const acc = { h1: null, h4: null }, SIZE = { h1: H1, h4: H4 };
    let today = null;
    function flush(k, ts) { const a = acc[k]; if (a && ts >= a.ts + SIZE[k]) { m[k].push(a); acc[k] = null; } }
    function push(b) {
      const p = clock(b.ts);
      for (const k of ['h1', 'h4']) {
        flush(k, b.ts);
        const a = acc[k];
        if (!a) acc[k] = { ts: Math.floor(b.ts / SIZE[k]) * SIZE[k], o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 };
        else { a.h = Math.max(a.h, b.h); a.l = Math.min(a.l, b.l); a.c = b.c; a.v += b.v || 0; }
        flush(k, b.ts + STEP);
      }
      if (p.day !== m.day) { if (today && today.n >= 36) m.prev = today; today = { hi: b.h, lo: b.l, n: 1 }; m.day = p.day; m.asia = null; }
      else { today.n++; today.hi = Math.max(today.hi, b.h); today.lo = Math.min(today.lo, b.l); }
      const a = m.asia;
      if (p.h >= TIMES.asia[0] && p.h < TIMES.asia[1]) { if (!a) m.asia = { hi: b.h, lo: b.l, hiTaken: false, loTaken: false, out: null }; else { a.hi = Math.max(a.hi, b.h); a.lo = Math.min(a.lo, b.l); } }
      else if (a) { if (b.h > a.hi) a.hiTaken = true; if (b.l < a.lo) a.loTaken = true; if (b.c > a.hi) a.out = 'long'; else if (b.c < a.lo) a.out = 'short'; }
      m.m5.push(b); m.last = b; m.now = b.ts + STEP;
      if (m.m5.event && m.m5.event.turn) m.turn = { dir: m.m5.event.dir, ts: m.now };
      return m;
    }
    return m;
  }
  const read = bars => { const m = market(); for (const b of bars) m.push(b); return m; };

  /** Gemeinsamer Trend: nur wenn 1 Stunde und 4 Stunden dieselbe Richtung zeigen. */
  const trend = m => (m.h1.trend && m.h1.trend === m.h4.trend ? m.h1.trend : null);
  /** Nächste gültige Zone je Seite. Enthält eine Zone den Kurs, ist der Abstand 0. */
  function nearest(m, dir) {
    const c = m.last.c, d = z => (dir === 'long' ? Math.max(0, c - z.hi) : Math.max(0, z.lo - c));
    return m.h1.zones.filter(z => z.dir === dir && z.stars >= RULE.minStars).map(z => ({ ...z, away: d(z) })).sort((a, b) => a.away - b.away || b.stars - a.stars)[0] || null;
  }

  /** Orte, an denen der Rücklauf mit der letzten Kerze angekommen ist. */
  function touched(m, dir, before) {
    const b = m.last, a = m.asia, long = dir === 'long', out = [];
    for (const z of m.h1.zones) if (z.dir === dir && z.stars >= RULE.minStars && (long ? b.l <= z.hi && b.c >= z.lo : b.h >= z.lo && b.c <= z.hi)) out.push({ kind: 'zone', edge: long ? z.lo : z.hi });
    if (a && clock(b.ts).h >= TIMES.asia[1]) {
      const near = long ? a.hi : a.lo, far = long ? a.lo : a.hi;
      if (before === dir && (long ? b.l <= near : b.h >= near)) out.push({ kind: 'retest', edge: near });      // Ausbruch, dann zurück an den Rand
      if (long ? b.l < far && b.c > far : b.h > far && b.c < far) out.push({ kind: 'sweep', edge: far });        // Fehlausbruch gegen den Trend
    }
    return out;
  }

  /** Lässt die festen Regeln über alte Kurse laufen. setup: 'zone' (Rücklauf) oder 'break' (Ausbruch aus der Asia-Range). Höchstens ein Trade pro Tag. */
  function backtest(bars, setup, spread) {
    const m = market(), trades = []; let pos = null, doneDay = null, seen = [];
    const close = (exit, reason, ts) => { const s = pos.dir === 'long' ? 1 : -1; trades.push({ ...pos, exit, exitTs: ts, exitReason: reason, r: (s * (exit - pos.entry) - spread) / pos.dist }); pos = null; };
    for (const b of bars) {
      const before = m.asia && m.asia.out, wasDay = m.day, wasLast = m.last;
      const p = clock(b.ts);
      if (pos && p.day !== wasDay) close(wasLast.c, 'time', wasLast.ts + STEP);
      m.push(b);
      if (p.day !== wasDay) seen = [];
      if (pos) {
        const long = pos.dir === 'long', gap = long ? b.o < pos.stop : b.o > pos.stop;
        if (long ? b.l <= pos.stop : b.h >= pos.stop) close(gap ? b.o : pos.stop, 'stop', m.now);              // Stop vor Ziel, wenn beides in einer Kerze liegt
        else if (long ? b.h >= pos.target : b.l <= pos.target) close(pos.target, 'target', m.now);
        else if (clock(m.now).h >= RULE.closeHour) close(b.c, 'time', m.now);
        continue;
      }
      if (doneDay === p.day || !m.asia || p.h < TIMES.asia[1]) continue;
      let dir, stop, kind;
      if (setup === 'break') {
        if (m.asia.out === before || before) continue;
        dir = m.asia.out; kind = 'break'; stop = dir === 'long' ? m.asia.lo : m.asia.hi;
      } else {
        dir = trend(m);
        if (!dir) { seen = []; continue; }
        seen = seen.filter(x => x.dir === dir && x.left-- > 0);
        for (const t of touched(m, dir, before)) seen.push({ ...t, dir, left: RULE.memory, ext: dir === 'long' ? b.l : b.h });
        for (const x of seen) x.ext = dir === 'long' ? Math.min(x.ext, b.l) : Math.max(x.ext, b.h);
        const e = m.m5.event;
        if (!seen.length || !e || !e.turn || e.dir !== dir || !tradable(m.now - 1) || !m.h1.atr) continue;
        const x = seen[seen.length - 1], pad = RULE.buffer * m.h1.atr;
        kind = x.kind; stop = dir === 'long' ? Math.min(x.edge, x.ext) - pad : Math.max(x.edge, x.ext) + pad;
      }
      const entry = b.c, dist = Math.abs(entry - stop), s = dir === 'long' ? 1 : -1;
      if (s * (entry - stop) <= 0 || spread > RULE.maxCost * dist) continue;
      pos = { setup, kind, dir, entry, stop, dist, target: entry + s * RULE.target * dist, entryTs: m.now }; doneDay = p.day;
    }
    return trades;
  }
  /** Auswertung in R mit 95-%-Spanne; zweiter Zeitraum getrennt, damit er den ersten prüft. */
  function verdict(trades, splitTs) {
    const part = l => { const s = TB.stats(l.map(t => ({ ...t, net: t.r, risk: 1 })), 1); return { n: s.n, winRate: s.winRate, avgR: s.avgR, sumR: s.sumR, ci: s.ci, profitFactor: s.profitFactor, ddR: s.ddAbs, trust: TB.confidence(s) }; };
    return { all: part(trades), first: part(trades.filter(t => t.entryTs < splitTs)), second: part(trades.filter(t => t.entryTs >= splitTs)) };
  }

  TB.lage = { RULE, tracker, market, read, trend, nearest, touched, backtest, verdict };
  if (typeof module !== 'undefined') module.exports = TB.lage;
})(typeof window !== 'undefined' ? window : globalThis);
