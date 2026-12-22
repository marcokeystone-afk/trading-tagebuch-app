// Erfundene Beispieldaten. Kurse, Trades und Bewertungen sind simuliert und haben nichts mit einem echten Konto zu tun.
(function (root) {
  'use strict';
  const TB = root.TB, MIN = TB.MIN, STEP = 5 * MIN;
  const IDX = { DE40: { base: 24000, vol: 9, spread: 1.5 }, GOLD: { base: 4300, vol: 2.2, spread: 0.5 }, BTCUSD: { base: 88000, vol: 55, spread: 40 } };
  const TODAY = '2026-12-22', FIRST = '2025-10-01', START_BALANCE = 40000;

  function rng(seed) { let a = 2166136261; for (const c of seed) a = Math.imul(a ^ c.charCodeAt(0), 16777619); return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185 * r());

  /** 5-Minuten-Kerzen von Beginn der Asia-Range bis 18 Uhr Amsterdam. */
  const barCache = {};
  function bars(day, idx, salt) {
    const key = day + idx + (salt || '');
    if (barCache[key]) return barCache[key];
    const r = rng('b' + key), c = IDX[idx], { start, end } = TB.asiaRange(day), stop = end + 12 * 60 * MIN;
    const days = (Date.parse(day) - Date.parse(FIRST)) / TB.DAY;
    let p = c.base * (1 + 0.03 * Math.sin(days / 40) + days * 0.00004) + gauss(r) * c.vol * 6;
    const mid = p, trend = r() < 0.52 ? (r() < 0.5 ? -1 : 1) * (0.1 + r() * 0.12) : 0, out = [];
    for (let ts = start; ts < stop; ts += STEP) {
      const inRange = ts < end, v = c.vol * (inRange ? 0.55 : 1), o = p;
      p += gauss(r) * v + (inRange ? (mid - p) * 0.05 : trend * c.vol);
      const hi = Math.max(o, p) + Math.abs(gauss(r)) * v * 0.45, lo = Math.min(o, p) - Math.abs(gauss(r)) * v * 0.45;
      out.push({ ts, o, h: hi, l: lo, c: p });
    }
    return (barCache[key] = out);
  }
  function rangeOf(day, bs) { const e = TB.asiaRange(day).end, a = bs.filter(b => b.ts < e); return { hi: Math.max(...a.map(b => b.h)), lo: Math.min(...a.map(b => b.l)) }; }

  /** Lässt einen Trade gegen die Kerzen laufen. Berührt eine Kerze Stop und Ziel, zählt der Stop. */
  function run(day, idx, bs, i, dir, dist, risk, opt) {
    const c = IDX[idx], s = dir === 'long' ? 1 : -1, entry = bs[i].c, size = risk / dist, stop = entry - s * dist, target = entry + s * dist * (opt.target || 2);
    let best = 0, worst = 0, exit = null, reason = null, j = i + 1;
    const last = Math.min(bs.length - 1, i + (opt.maxBars || 60));
    for (; j <= last; j++) {
      const b = bs[j], fav = s * ((s > 0 ? b.h : b.l) - entry), adv = -s * ((s > 0 ? b.l : b.h) - entry);
      if (adv >= dist) { exit = stop; reason = 'stop'; worst = dist; break; }
      worst = Math.max(worst, adv);
      if (fav >= dist * (opt.target || 2)) { exit = target; reason = 'target'; best = dist * (opt.target || 2); break; }
      best = Math.max(best, fav);
    }
    if (exit == null) { j = last; exit = bs[j].c; reason = 'manual'; }
    const spreadCost = c.spread * size, net = s * (exit - entry) * size - spreadCost;
    return { idx, dir, entryTs: bs[i].ts + STEP, exitTs: bs[j].ts + STEP, entry, exit, stop, size, risk, net: Math.round(net), mfe: best * size, mae: worst * size, spreadCost, financing: 0, exitReason: reason, salt: opt.salt || '' };
  }

  function build() {
    const trades = [], marks = {}, skipped = [];
    let id = 1;
    const add = (t, place, plan) => { t.id = 't' + id++; trades.push(t); if (place) marks[t.id] = { place, plan, setup: plan === 'plan' || t.entryTs < TB.asiaRange(TB.dayOf(t.entryTs)).end ? 'break' : 'none' }; return t; };
    for (let day = FIRST; day < TODAY; day = TB.addDays(day, 1)) {
      if (TB.weekday(day) > 4) continue;
      const r = rng('d' + day), x = r(), idx = r() < 0.55 ? 'DE40' : r() < 0.55 ? 'GOLD' : 'BTCUSD';
      if (x > 0.56) { if (x > 0.82) skipped.push({ day, idx }); continue; }
      const bs = bars(day, idx), rg = rangeOf(day, bs), end = TB.asiaRange(day).end, k = bs.findIndex(b => b.ts >= end);
      const base = [400, 500, 600, 750, 800][Math.floor(r() * 5)];
      if (r() < 0.07) { const e = add(run(day, idx, bs, k - 8, r() < 0.5 ? 'long' : 'short', (rg.hi - rg.lo) * 0.5, base, { target: 1.5, maxBars: 30 }), r() < 0.6 ? 'away' : 'desk', 'broken'); marks[e.id].setup = 'break'; if (e.exitReason === 'stop') continue; }
      let i = bs.findIndex((b, n) => n >= k && n < bs.length - 30 && (b.c > rg.hi || b.c < rg.lo));
      if (i < 0) continue;
      const dir = bs[i].c > rg.hi ? 'long' : 'short', dist = (rg.hi - rg.lo) * 0.75;
      let t = add(run(day, idx, bs, i, dir, dist, base, { target: 1.8 + r(), maxBars: 78 }), 'desk', 'plan');
      if (r() < 0.05) { t.stop = null; t.risk = null; }                     // Stop fehlt: R bleibt leer
      let guard = 0;
      while (t.net < 0 && r() < (guard ? 0.45 : 0.42) && guard++ < 4) {      // Frusttrades nach Verlust
        const at = bs.findIndex(b => b.ts >= t.exitTs + Math.floor(r() * 9) * STEP);
        if (at < 0 || at > bs.length - 8) break;
        const d2 = bs[at].c > bs[Math.max(0, at - 3)].c ? 'long' : 'short';  // läuft dem Kurs hinterher
        t = add(run(day, idx, bs, at, d2, dist * 0.45, Math.min(2400, base * (1.2 + r())), { target: 1.1, maxBars: 24 }), r() < 0.65 ? 'away' : 'desk', 'broken');
      }
    }
    return { trades, marks, skipped };
  }

  /** Beispielsituationen für „heute“, damit sich der Check in jeder Lage ausprobieren lässt. */
  const SCENES = {
    normal: { label: 'Mitten am Tag', time: [14, 10] },
    early: { label: 'Range läuft noch', time: [8, 20] },
    us: { label: 'New York ist offen', time: [17, 30] },
    stopped: { label: 'Nach zwei Stop-Losses', time: [12, 5] },
    stale: { label: 'PC ist aus, alter Stand', time: [14, 10] },
  };
  function today(scene) {
    const T = (h, m) => TB.zoned(TODAY, h, m, TB.DUBAI), out = [], now = T(...SCENES[scene].time);
    let H = 'H1';                                                            // erste Variante, in der der Ausbruch am Vormittag sein Ziel erreicht
    for (let n = 1; n < 200; n++) {
      const b = bars(TODAY, 'DE40', 'H' + n), g = rangeOf(TODAY, b), k = b.findIndex(x => x.ts >= TB.asiaRange(TODAY).end), i = b.findIndex((x, m) => m >= k && (x.c > g.hi || x.c < g.lo));
      if (i < 0 || i > k + 24) continue;
      const t = run(TODAY, 'DE40', b, i, b[i].c > g.hi ? 'long' : 'short', (g.hi - g.lo) * 0.75, 600, { target: 2, maxBars: 30 });
      if (t.exitReason === 'target') { H = 'H' + n; break; }
    }
    const bs = bars(TODAY, 'DE40', H), at = ts => bs.findIndex(b => b.ts >= ts), rg = rangeOf(TODAY, bs);
    const make = (id, idx, salt, i, dir, dist, risk, o) => Object.assign(run(TODAY, idx, bars(TODAY, idx, salt), i, dir, dist, risk, { salt, ...o }), { id });
    if (scene === 'normal' || scene === 'stopped') {
      const k = at(TB.asiaRange(TODAY).end), i = bs.findIndex((b, n) => n >= k && (b.c > rg.hi || b.c < rg.lo)), dir = bs[i].c > rg.hi ? 'long' : 'short', dist = (rg.hi - rg.lo) * 0.75;
      if (scene === 'normal') {
        out.push(make('h1', 'DE40', H, i, dir, dist, 600, { target: 2, maxBars: 36 }));
        const f = bars(TODAY, 'BTCUSD', 'H'), fk = f.findIndex(b => b.ts >= T(12, 0));
        out.push(make('h2', 'BTCUSD', 'H', fk, 'long', 900, 600, { maxBars: 9, target: 9 }));
        const q = bars(TODAY, 'GOLD', 'H'), qk = q.findIndex(b => b.ts >= T(13, 20)), cur = q.filter(b => b.ts + STEP <= now).pop();
        const o = make('h3', 'GOLD', 'H', qk, cur.c > q[qk].c ? 'long' : 'short', 29, 500, {});
        o.openNet = Math.round((o.dir === 'long' ? 1 : -1) * (cur.c - o.entry) * o.size - o.spreadCost);
        Object.assign(o, { exitTs: null, exit: null, net: null, mfe: null, mae: null, exitReason: null });
        out.push(o);
      } else {
        const stopped = (id, i) => {
          const j = bs.findIndex((b, n) => n > i && n < i + 40 && Math.abs(b.c - bs[i].c) > 20), s = bs[j].c > bs[i].c ? 'short' : 'long';
          out.push(make(id, 'DE40', H, i, s, Math.abs(bs[j].c - bs[i].c) * 0.8, 800, { maxBars: 40, target: 9 }));
          return j;
        };
        stopped('h5', stopped('h4', i) + 2);
      }
    }
    return { trades: out, now, salts: scene === 'us' ? { DE40: 'N38', GOLD: 'N9', BTCUSD: 'N1' } : { DE40: H, GOLD: 'H', BTCUSD: 'H' }, syncedTs: scene === 'stale' ? TB.zoned(TB.addDays(TODAY, -1), 21, 40, TB.DUBAI) : now - MIN };
  }

  TB.sample = { build, today, bars, rangeOf, SCENES, TODAY, START_BALANCE, IDX, STEP };
  if (typeof module !== 'undefined') module.exports = TB.sample;
})(typeof window !== 'undefined' ? window : globalThis);
