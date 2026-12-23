// Wie sich ein Markt nach früheren gleichen Terminen bewegt hat, ausgezählt aus den gespeicherten Kursen des PCs. Nur Zählungen, kein Rat.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), W = TB.wache || require('./wache.js'), NY = 'America/New_York', FRA = 'Europe/Berlin', STEP = 5 * TB.MIN;
  // Tage, an denen wirklich veröffentlicht wurde, aus den Archiven von bls.gov, bea.gov, federalreserve.gov und ecb.europa.eu, gelesen am 23.12.2026. Durch die Haushaltssperren in den USA fielen im Herbst 2025 Termine aus oder verschoben sich.
  // Vom 23.12.2026 an kommen die Termine aus wache.js, die Zählung wächst also von selbst weiter.
  const PAST = {
    jobs: [[8, 30, NY], '2024-01-05 2024-02-02 2024-03-08 2024-04-05 2024-05-03 2024-06-07 2024-07-05 2024-08-02 2024-09-06 2024-10-04 2024-11-01 2024-12-06 2025-01-10 2025-02-07 2025-03-07 2025-04-04 2025-05-02 2025-06-06 2025-07-03 2025-08-01 2025-09-05 2025-11-20 2025-12-16 2026-01-09 2026-02-11 2026-03-06 2026-04-03 2026-05-08 2026-06-05 2026-07-02 2026-08-07 2026-09-04 2026-10-02 2026-11-06 2026-12-04'],
    cpi: [[8, 30, NY], '2024-01-11 2024-02-13 2024-03-12 2024-04-10 2024-05-15 2024-06-12 2024-07-11 2024-08-14 2024-09-11 2024-10-10 2024-11-13 2024-12-11 2025-01-15 2025-02-12 2025-03-12 2025-04-10 2025-05-13 2025-06-11 2025-07-15 2025-08-12 2025-09-11 2025-10-24 2025-12-18 2026-01-13 2026-02-13 2026-03-11 2026-04-10 2026-05-12 2026-06-10 2026-07-14 2026-08-12 2026-09-11 2026-10-14 2026-11-10 2026-12-10'],
    bip: [[8, 30, NY], '2024-01-25 2024-01-26 2024-02-28 2024-02-29 2024-03-28 2024-03-29 2024-04-25 2024-04-26 2024-05-30 2024-05-31 2024-06-27 2024-06-28 2024-07-25 2024-07-26 2024-08-29 2024-08-30 2024-09-26 2024-09-27 2024-10-30 2024-10-31 2024-11-27 2024-12-19 2024-12-20 2025-01-30 2025-01-31 2025-02-27 2025-02-28 2025-03-27 2025-03-28 2025-04-30 2025-05-29 2025-05-30 2025-06-26 2025-06-27 2025-07-30 2025-07-31 2025-08-28 2025-08-29 2025-09-25 2025-09-26 2025-12-23 2026-01-22 2026-02-20 2026-03-13 2026-04-09 2026-04-30 2026-05-28 2026-06-25 2026-07-30 2026-08-26 2026-09-30 2026-10-29 2026-11-25'],
    fed: [[14, 0, NY], '2024-01-31 2024-03-20 2024-05-01 2024-06-12 2024-07-31 2024-09-18 2024-11-07 2024-12-18 2025-01-29 2025-03-19 2025-05-07 2025-06-18 2025-07-30 2025-09-17 2025-10-29 2025-12-10 2026-01-28 2026-03-18 2026-04-29 2026-06-17 2026-07-29 2026-09-16 2026-10-28 2026-12-09'],
    ezb: [[14, 15, FRA], '2024-01-25 2024-03-07 2024-04-11 2024-06-06 2024-07-18 2024-09-12 2024-10-17 2024-12-12 2025-01-30 2025-03-06 2025-04-17 2025-06-05 2025-07-24 2025-09-11 2025-10-30 2025-12-18 2026-02-05 2026-03-19 2026-04-30 2026-06-11 2026-07-23 2026-09-10 2026-10-29'],
    ppi: [[8, 30, NY], '2024-02-16 2024-03-14 2024-04-11 2024-05-14 2024-06-13 2024-07-12 2024-08-13 2024-09-12 2024-10-11 2024-11-14 2024-12-12 2025-01-14 2025-02-13 2025-03-13 2025-04-11 2025-05-15 2025-06-12 2025-07-16 2025-08-14 2025-09-10 2025-11-25 2026-01-14 2026-01-30 2026-02-27 2026-03-18 2026-04-14 2026-05-13 2026-06-11 2026-07-15 2026-08-13 2026-09-10 2026-10-15 2026-11-13 2026-12-15'],
    stellen: [[10, 0, NY], '2024-03-06 2024-04-02 2024-05-01 2024-06-04 2024-07-02 2024-07-30 2024-09-04 2024-10-01 2024-10-29 2024-12-03 2025-01-07 2025-02-04 2025-03-11 2025-04-01 2025-04-29 2025-06-03 2025-07-01 2025-07-29 2025-09-03 2025-09-30 2025-12-09 2026-01-07 2026-02-05 2026-03-13 2026-03-31 2026-05-05 2026-06-02 2026-06-30 2026-08-04 2026-09-01 2026-09-29 2026-11-03 2026-12-01'],
  };
  const SPAN = 60 * TB.MIN, LEAST = 10; // Gemessen wird die Stunde nach dem Termin. Unter zehn Fällen sagt die Zählung nichts
  const kind = key => key.split('/')[0];
  /** Alle vergangenen Zeitpunkte je Terminart, deren Stunde schon vorbei ist. */
  const times = now => Object.fromEntries(Object.entries(PAST).map(([k, [at, days]]) => [k, [...days.split(' ').map(d => TB.zoned(d, ...at)), ...W.EVENTS.filter(e => kind(e.key) === k).map(e => e.ts)].filter(ts => ts + SPAN <= now)]));

  /** Misst aus den Kerzen einer Stunde, wie weit es hinauf und hinunter ging und wo sie endete, in Prozent des Kurses beim Termin. bars: [Zeit, Anfang, Hoch, Tief, Ende]. null, wenn Kerzen fehlen. */
  function measure(bars, ts) {
    const l = bars.filter(b => b[0] >= ts && b[0] < ts + SPAN); if (l.length < 10 || l[0][0] !== ts || l[l.length - 1][0] < ts + SPAN - 2 * STEP) return null;
    const p = l[0][1], pct = v => Math.round((v - p) / p * 1e6) / 1e4; return [ts, pct(Math.max(...l.map(b => b[2]))), pct(Math.min(...l.map(b => b[3]))), pct(l[l.length - 1][4])];
  }
  /** Antwort des PCs ({ Markt: Kerzen }) wird zu { Markt: { Terminart: [Messung] } }. */
  function collect(all, now) {
    const T = times(now);
    return Object.fromEntries(Object.entries(all).map(([idx, bars]) => { const by = new Map(bars.map((b, i) => [b[0], i])); return [idx, Object.fromEntries(Object.entries(T).map(([k, l]) => [k, l.map(ts => (by.has(ts) ? measure(bars.slice(by.get(ts), by.get(ts) + 13), ts) : null)).filter(Boolean)]))]; }));
  }
  const at = (l, q) => { const s = [...l].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
  /** Zählung für einen Markt und einen Termin, Weiten in Punkten beim heutigen Kurs. null, wenn es zu wenige Fälle gibt. only: { test, least } zählt nur einen Teil der Termine (prognose.js). */
  function stats(found, idx, key, price, only) {
    let l = ((found || {})[idx] || {})[kind(key)]; if (l && only) l = l.filter(x => only.test(x[0])); if (!l || l.length < (only ? only.least : LEAST) || !price) return null;
    const far = l.map(([, u, d]) => Math.max(u, -d)); return { n: l.length, usual: at(far, 0.5) / 100 * price, rare: at(far, 0.9) / 100 * price, up: l.filter(x => x[3] > 0).length, down: l.filter(x => x[3] < 0).length };
  }
  /** In wie vielen Fällen die Stunde danach bis zum nächsten Stop des offenen Trades gereicht hätte. o wie in wache.js where(). */
  function toStop(found, key, o) {
    const l = ((found || {})[o.idx] || {})[kind(key)], s = o.dir === 'long' ? 1 : -1, d = o.price == null ? [] : o.stops.filter(x => x != null).map(x => s * (o.price - x)); if (!l || l.length < LEAST || !d.length || Math.min(...d) <= 0) return null;
    const need = Math.min(...d) / o.price * 100; return { n: l.length, hit: l.filter(([, u, dn]) => (s > 0 ? -dn : u) >= need).length };
  }
  const num = v => Math.abs(v).toLocaleString('de-DE', { maximumFractionDigits: Math.abs(v) < 100 ? (Math.abs(v) < 10 ? 1 : 0) : 0 });
  const pct = (a, n) => `${Math.round(a / n * 100)} %`;
  const share = s => `${pct(s.up, s.n)} höher, ${pct(s.down, s.n)} tiefer (${s.n} Fälle)`;
  const usualText = (s, idx) => `${TB.market(idx)}: ${share(s)}. Typisch ${num(s.usual)} Punkte, jeder zehnte Termin über ${num(s.rare)}.`;
  const stopText = (r, o) => `${TB.market(o.idx)} ${o.dir === 'long' ? 'Long' : 'Short'}: In ${pct(r.hit, r.n)} der früheren Fälle (${r.hit} von ${r.n}) reichte die Stunde danach bis zu deinem Stop.`;
  /** Dieselbe Zählung als Fakten für Fragen an den Assistenten. price: Markt zu Kurs. */
  const facts = (found, now, price) => Object.keys(PAST).flatMap(k => { const e = W.EVENTS.find(x => kind(x.key) === k && x.ts > now) || W.EVENTS.find(x => kind(x.key) === k), p = TB.parts(e.ts, TB.DUBAI); return W.affects(e).map(idx => { const s = stats(found, idx, k, price(idx)); return s && { id: `termin_${k}_${idx}`, label: `Früher nach dem Termin „${e.title}“`, level: 'fakt', text: `In der Stunde nach früheren Terminen, ${usualText(s, idx)}${e.ts > now ? ` Nächster Termin: ${TB.dayOf(e.ts).split('-').reverse().join('.')}, ${p.h}:${String(p.m).padStart(2, '0')} Uhr.` : ''}` }; }).filter(Boolean); });

  TB.frueher = { PAST, SPAN, times, measure, collect, stats, toStop, share, usualText, stopText, facts, num };
  if (typeof module !== 'undefined') module.exports = TB.frueher;
})(typeof window !== 'undefined' ? window : globalThis);
