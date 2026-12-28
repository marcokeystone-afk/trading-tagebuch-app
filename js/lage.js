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
    returnIn: 48,                 // so viele 5-Minuten-Kerzen nach dem Durchbruch zählt ein Rücktest noch
    even: 0.15,                   // so weit dürfen Böden, Hochs oder Schultern auseinanderliegen, gemessen an der Höhe des Musters
    span: 100, wait: 60,          // Chartmuster: höchste Breite, und so lange gilt es ohne Schlusskurs über der Nackenlinie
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
    const bars = [], ranges = [], me = { trend: null, atr: null, zones: [], event: null, highs: [], lows: [], bars, push };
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
        if (pivot(p, 'h', 1)) { high = { v: bars[p].h, i: p }; me.highs = [...me.highs.slice(-11), high]; }
        if (pivot(p, 'l', -1)) { low = { v: bars[p].l, i: p }; me.lows = [...me.lows.slice(-11), low]; }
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

  const FORMS = { bottom: 'Doppelboden', top: 'Doppelhoch', shoulders: 'Schulter-Kopf-Schulter', inverse: 'Umgekehrte Schulter-Kopf-Schulter', shouldersEarly: 'Schulter-Kopf-Schulter, früh', inverseEarly: 'Umgekehrte Schulter-Kopf-Schulter, früh' };
  /** Findet Chartmuster in einer Zeiteinheit. Ein Muster gilt mit dem Schlusskurs jenseits der Nackenlinie (neck).
      Nur bei Schulter-Kopf-Schulter gilt auch der frühe Einstieg (early): Die rechte Schulter steht, und eine Kerze schließt jenseits aller Kurse seit der Schulter. */
  function patterns(t) {
    let forming = [], known = {};
    // Alles wird für steigende Muster gerechnet; fallende werden dafür gespiegelt (s = -1)
    function search(s, dir) {
      const pts = s > 0 ? t.lows : t.highs, last = pts[pts.length - 1], low = b => (s > 0 ? b.l : -b.h), high = b => (s > 0 ? b.h : -b.l);
      if (!last || known[dir] === last.i || !t.atr) return;
      known[dir] = last.i;
      const between = (a, b) => t.bars.slice(a + 1, b), peak = (a, b) => { let k = a + 1; for (let j = a + 1; j < b; j++) if (high(t.bars[j]) > high(t.bars[k])) k = j; return { i: k, v: high(t.bars[k]) }; };
      const val = p => s * p.v, add = (form, line, floor, height, from) => { if (height >= 2 * t.atr) forming.push({ form, dir, rank: form === 'inverse' || form === 'shoulders' ? 1 : 0, line, floor: s * floor, s, from, at: last.i, born: t.bars.length - 1 }); };
      const old = pts.slice(0, -1).filter(p => last.i - p.i <= RULE.span).reverse();
      for (const p of old) {
        const base = Math.min(val(p), val(last)), n = peak(p.i, last.i), h = n.v - base;
        if (Math.abs(val(p) - val(last)) > RULE.even * h || between(p.i, last.i).some(b => low(b) < base)) continue;
        add(s > 0 ? 'bottom' : 'top', () => s * n.v, base, h, p.i); break;
      }
      search: for (const head of old) for (const left of old) {
        if (left.i >= head.i) continue;
        const n1 = peak(left.i, head.i), n2 = peak(head.i, last.i), h = (n1.v + n2.v) / 2 - val(head);
        if (Math.min(val(left), val(last)) - val(head) < RULE.even * h || Math.abs(val(left) - val(last)) > 2 * RULE.even * h) continue;
        if (between(left.i, last.i).some(b => low(b) < val(head))) continue;
        const slope = (n2.v - n1.v) / (n2.i - n1.i);
        add(s > 0 ? 'inverse' : 'shoulders', i => s * (n1.v + slope * (i - n1.i)), val(last), h, left.i); break search;
      }
    }
    return () => {
      const i = t.bars.length - 1, b = t.bars[i];
      search(1, 'long'); search(-1, 'short');
      forming = forming.filter(f => i - f.born <= RULE.wait && f.s * b.c > f.s * f.floor);
      const hit = forming.filter(f => f.s * b.c > f.s * f.line(i)), fresh = hit.filter(f => f.born < i).sort((x, y) => y.rank - x.rank)[0]; // SKS vor Doppelboden und Doppelhoch
      forming = forming.filter(f => !hit.includes(f));
      const since = f => t.bars.slice(f.at, i).every(x => (f.s > 0 ? b.c > x.h : b.c < x.l)), soon = forming.find(f => f.rank && !f.early && since(f));
      if (soon) soon.early = true;
      const out = (f, form) => f && { form, dir: f.dir, line: f.line(i), floor: f.floor, from: t.bars[f.from].ts };
      return { neck: out(fresh, fresh && fresh.form), early: out(soon, soon && soon.form + 'Early') };
    };
  }

  /** Läuft über 5-Minuten-Kerzen und kennt nach jeder Kerze die ganze Lage. bars: [{ ts, o, h, l, c, v? }] */
  function market() {
    // sweep, retest, pattern, early: jeweils das letzte Ereignis; now === m.now heißt, es geschah mit der letzten Kerze
    const m = { h1: tracker(RULE.swing), h4: tracker(RULE.swing), m5: tracker(RULE.swingSmall), turn: null, sweep: null, retest: null, pattern: null, early: null, asia: null, london: null, prev: null, day: null, now: null, push };
    const acc = { h1: null, h4: null }, SIZE = { h1: H1, h4: H4 }, find = patterns(m.m5);
    let today = null, levels = [], broken = [], n = 0;
    function flush(k, ts) { const a = acc[k]; if (a && ts >= a.ts + SIZE[k]) { m[k].push(a); acc[k] = null; } }
    const watch = (name, r) => { levels = levels.filter(l => l.name !== name); if (r) levels.push({ name, side: 'hi', v: r.hi }, { name, side: 'lo', v: r.lo }); };
    function push(b) {
      const p = clock(b.ts), zonesBefore = m.h1.zones; n++;
      for (const k of ['h1', 'h4']) {
        flush(k, b.ts);
        const a = acc[k];
        if (!a) acc[k] = { ts: Math.floor(b.ts / SIZE[k]) * SIZE[k], o: b.o, h: b.h, l: b.l, c: b.c, v: b.v || 0 };
        else { a.h = Math.max(a.h, b.h); a.l = Math.min(a.l, b.l); a.c = b.c; a.v += b.v || 0; }
        flush(k, b.ts + STEP);
      }
      if (p.day !== m.day) { if (today && today.n >= 36) m.prev = today; today = { hi: b.h, lo: b.l, n: 1 }; m.day = p.day; m.asia = m.london = null; levels = []; watch('Vortag', m.prev); }
      else { today.n++; today.hi = Math.max(today.hi, b.h); today.lo = Math.min(today.lo, b.l); }
      for (const k of ['asia', 'london']) {
        const a = m[k], inside = p.h >= TIMES[k][0] && p.h < TIMES[k][1];
        if (inside) { if (!a) m[k] = { hi: b.h, lo: b.l, hiTaken: false, loTaken: false, out: null }; else { a.hi = Math.max(a.hi, b.h); a.lo = Math.min(a.lo, b.l); } continue; }
        if (!a) continue;
        if (!a.done) { a.done = true; watch(k === 'asia' ? 'Asia' : 'London', a); }
        if (b.h > a.hi) a.hiTaken = true; if (b.l < a.lo) a.loTaken = true;
        if (b.c > a.hi) a.out = 'long'; else if (b.c < a.lo) a.out = 'short';
      }
      m.m5.push(b); m.last = b; m.now = b.ts + STEP;
      // Rücktest: Der Kurs kommt an ein durchbrochenes Level zurück und schließt auf der richtigen Seite
      broken = broken.filter(l => n - l.at <= RULE.returnIn && (l.dir === 'long' ? b.c >= l.v : b.c <= l.v));
      for (const l of broken) if (l.dir === 'long' ? b.l <= l.v : b.h >= l.v) m.retest = { dir: l.dir, name: l.name, v: l.v, ext: l.dir === 'long' ? b.l : b.h, ts: m.now };
      // Fehlausbruch: Docht hinter dem Level, Schlusskurs wieder davor. Mit Schlusskurs dahinter ist es ein Durchbruch.
      levels = levels.filter(l => {
        const hi = l.side === 'hi';
        if (hi ? b.h <= l.v : b.l >= l.v) return true;
        if (hi ? b.c > l.v : b.c < l.v) broken.push({ dir: hi ? 'long' : 'short', name: `${l.name}-${hi ? 'Hoch' : 'Tief'}`, v: l.v, at: n });
        else m.sweep = { dir: hi ? 'short' : 'long', name: `${l.name}-${hi ? 'Hoch' : 'Tief'}`, v: l.v, ext: hi ? b.h : b.l, ts: m.now };
        return false;
      });
      for (const z of zonesBefore) if (z.stars >= RULE.minStars && !m.h1.zones.includes(z) && (z.dir === 'long' ? b.c < z.lo : b.c > z.hi)) broken.push({ dir: z.dir === 'long' ? 'short' : 'long', name: 'Zone', v: z.dir === 'long' ? z.lo : z.hi, at: n });
      if (m.m5.event && m.m5.event.turn) m.turn = { dir: m.m5.event.dir, ts: m.now };
      const f = find(); if (f.neck) m.pattern = { ...f.neck, ts: m.now }; if (f.early) m.early = { ...f.early, ts: m.now };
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

  /** Hält die Lage fest, wie sie beim Einstieg war, klein genug zum Speichern. at ist der Zeitpunkt der letzten fertigen Kerze.
      Zonen, Range und Ereignisse stehen mit ihren Kursen da, damit sie sich später mit Bildern aus anderen Programmen vergleichen lassen. */
  function facts(m) {
    if (!m || !m.last) return null;
    const n = v => (v == null ? null : +v.toFixed(2)), box = r => r && { hi: n(r.hi), lo: n(r.lo) }, ev = e => e && { dir: e.dir, ts: e.ts, ...(e.name ? { name: e.name } : {}), ...(e.form ? { form: e.form } : {}), ...(e.v ?? e.line) != null ? { v: n(e.v ?? e.line) } : {} };
    const zone = dir => m.h1.zones.filter(z => z.dir === dir).map(z => ({ z, d: dir === 'long' ? Math.max(0, m.last.c - z.hi) : Math.max(0, z.lo - m.last.c) })).sort((a, b) => a.d - b.d).slice(0, 3).map(({ z }) => ({ lo: n(z.lo), hi: n(z.hi), ts: z.ts, stars: z.stars }));
    return { v: 1, at: m.now, price: n(m.last.c), h1: m.h1.trend, h4: m.h4.trend, m5: m.m5.trend, atr: n(m.h1.atr), asia: m.asia && m.asia.done ? { ...box(m.asia), out: m.asia.out, hiTaken: m.asia.hiTaken, loTaken: m.asia.loTaken } : null,
      london: m.london && m.london.done ? box(m.london) : null, prev: box(m.prev), buy: zone('long'), sell: zone('short'), sweep: ev(m.sweep), retest: ev(m.retest), pattern: ev(m.pattern), early: ev(m.early), turn: ev(m.turn) };
  }

  /** Zonen in Trendrichtung, die die letzte Kerze berührt hat. */
  const inZone = (m, dir) => m.h1.zones.filter(z => z.dir === dir && z.stars >= RULE.minStars && (dir === 'long' ? m.last.l <= z.hi && m.last.c >= z.lo : m.last.h >= z.lo && m.last.c <= z.hi));

  /** Lässt die festen Regeln über alte Kurse laufen. setups: break, zone, sweep, retest und pattern, dazu 'early' (Schulter-Kopf-Schulter an der rechten Schulter)
      und 'break-mid' (Range-Ausbruch mit Stop in der Mitte der Range). Jede Art wird für sich gerechnet, höchstens ein Trade pro Tag.
      Kurse sind Geldkurse: Long kauft zum Briefkurs, Short kauft beim Schließen zum Briefkurs zurück. b.s ist der Spread der Kerze, sonst gilt spread. */
  function runner(setups, spread = 0, idx = 'DE40') {
    const m = market(), books = setups.map(setup => ({ setup, trades: [], pos: null, doneDay: null, seen: [] }));
    function close(k, exit, reason, ts) { const p = k.pos, s = p.dir === 'long' ? 1 : -1; k.trades.push({ ...p, exit, exitTs: ts, exitReason: reason, r: s * (exit - p.entry) / p.dist }); k.pos = null; }
    /** Einstiegssignal einer Art nach der letzten Kerze: Richtung und Stop oder null. */
    function signal(k, before) {
      const { setup } = k, b = m.last, pad = m.h1.atr && RULE.buffer * m.h1.atr;
      if (setup === 'break' || setup === 'break-mid') {
        const dir = m.asia.out; if (before || !dir) return null;
        return { dir, stop: setup === 'break-mid' ? (m.asia.hi + m.asia.lo) / 2 : dir === 'long' ? m.asia.lo : m.asia.hi };
      }
      if (setup === 'pattern' || setup === 'early') {
        const f = m[setup]; if (!f || f.ts !== m.now || !pad) return null;
        return { dir: f.dir, stop: f.dir === 'long' ? f.floor - pad : f.floor + pad, form: f.form };
      }
      const way = trend(m);
      k.seen = k.seen.filter(x => x.left-- > 0 && (setup !== 'zone' || x.dir === way));
      if (setup === 'zone' && way) for (const z of inZone(m, way)) k.seen.push({ dir: way, left: RULE.memory, ext: way === 'long' ? Math.min(z.lo, b.l) : Math.max(z.hi, b.h) });
      const e = setup !== 'zone' && m[setup]; if (e && e.ts === m.now) k.seen.push({ dir: e.dir, left: RULE.memory, ext: e.ext });
      for (const x of k.seen) x.ext = x.dir === 'long' ? Math.min(x.ext, b.l) : Math.max(x.ext, b.h);
      // Nach einem Rücktest läuft der Trend schon, dort genügt der nächste Bruch in Ausbruchsrichtung
      const t = m.m5.event, x = t && (t.turn || setup === 'retest') && k.seen.filter(y => y.dir === t.dir).pop();
      return x && pad && tradable(m.now - 1, idx) ? { dir: x.dir, stop: x.dir === 'long' ? x.ext - pad : x.ext + pad } : null;
    }
    function push(b) {
      const before = m.asia && m.asia.out, wasDay = m.day, wasLast = m.last, p = clock(b.ts), sp = Math.max(0, b.s ?? spread), day = p.day !== wasDay;
      if (day) for (const k of books) { if (k.pos) close(k, wasLast.c + (k.pos.dir === 'long' ? 0 : Math.max(0, wasLast.s ?? spread)), 'time', wasLast.ts + STEP); k.seen = []; }
      m.push(b);
      const late = clock(m.now).h >= RULE.closeHour;
      for (const k of books) {
        if (k.pos) {
          const { dir, stop, target } = k.pos, long = dir === 'long', add = long ? 0 : sp, o = b.o + add;            // Kurs, zu dem diese Seite schließen kann
          if (long ? b.l <= stop : b.h + add >= stop) close(k, long ? Math.min(o, stop) : Math.max(o, stop), 'stop', m.now); // Stop vor Ziel, wenn beides in einer Kerze liegt
          else if (long ? b.h >= target : b.l + add <= target) close(k, target, 'target', m.now);
          else if (late) close(k, b.c + add, 'time', m.now);
          continue;
        }
        if (k.doneDay === p.day || late) continue;
        // Vor dem Ende der Asia-Range handelt nur ein Markt ohne Zeitgrenze, und auch der keinen Range-Ausbruch
        if ((!m.asia || p.h < TIMES.asia[1]) && (TB.HOURS[idx] || k.setup.startsWith('break'))) continue;
        const g = signal(k, before); if (!g) continue;
        const s = g.dir === 'long' ? 1 : -1, entry = s > 0 ? b.c + sp : b.c, dist = s * (entry - g.stop);
        if (s * (b.c - g.stop) <= 0 || sp > RULE.maxCost * dist) continue;
        k.pos = { setup: k.setup, ...(g.form ? { form: g.form } : {}), dir: g.dir, entry, stop: g.stop, dist, target: entry + s * RULE.target * dist, entryTs: m.now }; k.doneDay = p.day;
      }
    }
    return { push, trades: Object.fromEntries(books.map(k => [k.setup, k.trades])) };
  }
  const backtest = (bars, setup, spread, idx) => { const r = runner([setup], spread, idx); for (const b of bars) r.push(b); return r.trades[setup]; };
  /** Auswertung in R mit 95-%-Spanne; zweiter Zeitraum getrennt, damit er den ersten prüft. */
  function verdict(trades, splitTs) {
    const part = l => { const s = TB.stats(l.map(t => ({ ...t, net: t.r, risk: 1 })), 1); return { n: s.n, winRate: s.winRate, avgR: s.avgR, sumR: s.sumR, ci: s.ci, profitFactor: s.profitFactor, ddR: s.ddAbs, trust: TB.confidence(s) }; };
    return { all: part(trades), first: part(trades.filter(t => t.entryTs < splitTs)), second: part(trades.filter(t => t.entryTs >= splitTs)) };
  }

  TB.lage = { RULE, tracker, market, read, FORMS, trend, nearest, facts, runner, backtest, verdict };
  if (typeof module !== 'undefined') module.exports = TB.lage;
})(typeof window !== 'undefined' ? window : globalThis);
