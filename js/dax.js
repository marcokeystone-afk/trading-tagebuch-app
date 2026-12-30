// DAX-Signal: Ausbruch aus der Asia-Range in Richtung des Trends, ohne Netz und ohne KI. Es wird nur gemeldet, nie gehandelt.
// Regel vom 30.12.2026: DE40, Uhrzeiten in Deutschland. Trend: letzter Tagesschluss gegen den Schnitt der 50 Schlüsse davor. Asia-Range: 2 bis 8 Uhr. Die erste 5-Minuten-Kerze zwischen 9 und 17 Uhr, die außerhalb schließt,
// entscheidet den Tag: im Trend mitgehen, gegen den Trend heute nichts. Stop 0,25 der mittleren Tagesspanne aus 14 Tagen, kein Ziel. Der Stop folgt dem besten Kurs mit 0,5 Tagesspannen Abstand, Schluss um 17:30 Uhr.
// Befund nach 2 Punkten Kosten (OANDA, 1 Minute): 2024 +0,25 R (134), 2025 +0,17 (128), 2026 +0,14 (128), zusammen +0,19 ±0,16, 40 % im Plus, Rückgang bis 14 R. 2021 bis 2023 +0,05. Gewählt aus 170 Varianten an 2024 und 2025,
// 2026 erst am Schluss angesehen. Der echte Vorteil ist wahrscheinlich kleiner. Bis 0.65.0 stand hier der Bruch der Vorwochen-Linien, seit 2021 nur +0,06 R ±0,11. Wer hier etwas ändert, testet eine andere Regel und zählt neu.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), M = TB.MIN, H = 60 * M, ZONE = 'Europe/Berlin';
  const EPIC = 'DE40', ASIA = [120, 480], OPEN = 9 * 60, LAST = 17 * 60, CLOSE = 17 * 60 + 30, STOP = 0.25, TRAIL = 0.5, TREND = 50, LATE = 10 * M, NEED = 50, KEEP = 300; // Minuten seit Mitternacht in Deutschland. LATE: Älter wird ein Signal nicht mehr gemeldet. NEED: Signale bis zum Urteil
  const PAST = '2024 bis 2026 im Schnitt +0,19 R bei 390 Trades, 40 % davon im Plus. Noch nicht sicher belegt, deshalb nur mit kleiner Position.';
  const mean = l => TB.sum(l) / l.length;

  const shift = {};
  /** Zeitpunkt in Deutschland. Umgestellt wird sonntags früh, da ruht der DAX. */
  function local(ts) {
    const d = Math.floor(ts / TB.DAY), o = (shift[d] ??= TB.parts(d * TB.DAY + 12 * H, ZONE).h - 12), x = ts + o * H;
    return { day: new Date(x).toISOString().slice(0, 10), m: Math.floor(x % TB.DAY / M) };
  }
  const at = (day, m) => TB.zoned(day, 0, m, ZONE);
  /** Trend und Tagesspanne für day, nur aus Tagen davor. bars: Stunden- oder 5-Minuten-Kerzen. null, wenn der Verlauf nicht reicht. */
  function base(bars, day) {
    const by = new Map();
    for (const b of bars) { const t = local(b.ts); if (t.day >= day || t.m < 480 || t.m >= 1320 || TB.weekday(t.day) > 4) continue; let d = by.get(t.day); if (!d) by.set(t.day, d = { day: t.day, h: -Infinity, l: Infinity, on: new Set() }); d.h = Math.max(d.h, b.h); d.l = Math.min(d.l, b.l); d.c = b.c; if (t.m >= OPEN && t.m < CLOSE) d.on.add(Math.floor(t.m / 60)); }
    const l = [...by.values()].filter(d => d.on.size >= 5).sort((a, b) => (a.day < b.day ? -1 : 1)); if (l.length <= TREND) return null; // Feiertage mit nur wenigen Kursen zählen nicht
    const p = l.slice(-15), range = mean(p.slice(1).map((d, i) => Math.max(d.h, p[i].c) - Math.min(d.l, p[i].c))), last = l[l.length - 1].c;
    return range > 0 ? { day, range, trend: last > mean(l.slice(-TREND - 1, -1).map(d => d.c)) ? 'long' : 'short' } : null;
  }
  /** Asia-Range und Ausbruch des Tages aus fertigen 5-Minuten-Kerzen: { hi, lo, dir, ts, c, a }. dir ist null, solange nichts ausbrach; ts ist der Schluss der Kerze, a ihr Briefkurs. null ohne Asia-Range. */
  function look(bars, day, now) {
    const l = bars.filter(x => x.ts + 5 * M <= now).map(x => ({ ...x, ...local(x.ts) })).filter(x => x.day === day).sort((x, y) => x.ts - y.ts), n = l.filter(x => x.m >= ASIA[0] && x.m < ASIA[1]); if (n.length <= 40) return null;
    const hi = Math.max(...n.map(x => x.h)), lo = Math.min(...n.map(x => x.l)), x = l.find(v => v.m >= OPEN && v.m < LAST && (v.c > hi || v.c < lo));
    return { hi, lo, ...(x ? { dir: x.c > hi ? 'long' : 'short', ts: x.ts + 5 * M, c: x.c, a: x.a ? x.a.c : null } : { dir: null }) };
  }
  const r1 = v => Math.round(v * 10) / 10;
  /** Einstieg, Stop und Abstand zum Nachziehen, auf eine Stelle gerundet. */
  function plan(s, range) { const k = s.dir === 'long' ? 1 : -1, e = k > 0 && s.a != null ? s.a : s.c; return { dir: s.dir, ts: s.ts, entry: r1(e), stop: r1(e - k * STOP * range), trail: r1(TRAIL * range) }; }
  /** Was aus einem Signal wurde, aus fertigen Kerzen ab dem Einstieg: { r, how } am Stop oder zum Schluss, sonst { stop } mit dem nachgezogenen Stop. null, wenn Kurse fehlen. */
  function follow(p, bars, now) {
    const end = at(local(p.ts).day, CLOSE), l = bars.filter(b => b.ts >= p.ts && b.ts < end && b.ts + 5 * M <= now).sort((a, b) => a.ts - b.ts), long = p.dir === 'long', k = long ? 1 : -1, d = Math.abs(p.entry - p.stop); if (!l.length || !(d > 0) || l[0].ts - p.ts > LATE) return null;
    const side = b => (long || !b.a ? b : b.a), out = (v, how) => ({ r: Math.round(k * (v - p.entry) / d * 1000) / 1000, how }); let stop = k * p.stop; // Geschlossen wird Long zum Geldkurs, Short zum Briefkurs
    for (const b of l) { const s = side(b); if (k * s.o <= stop) return out(s.o, 'stop'); if (k * (long ? s.l : s.h) <= stop) return out(k * stop, 'stop'); stop = Math.max(stop, k * (long ? s.h : s.l) - p.trail); } // Ein neues Hoch hebt den Stop erst ab der nächsten Kerze
    return now < end ? { stop: r1(k * stop) } : end - l[l.length - 1].ts > 30 * M ? null : out(side(l[l.length - 1]).c, 'zeit');
  }
  /** Ergebnis aller gemeldeten Signale. verdict erst ab NEED. */
  function stats(list) {
    const l = (list || []).filter(x => x.r != null).map(x => x.r), n = l.length; if (!n) return { n, avg: null, band: null, wins: null, verdict: null };
    const avg = mean(l), band = n > 1 ? 1.96 * Math.sqrt(TB.sum(l.map(v => (v - avg) ** 2)) / (n - 1) / n) : null; return { n, avg, band, wins: l.filter(v => v > 0).length / n, verdict: n < NEED ? null : avg - band > 0 ? 'plus' : avg + band < 0 ? 'minus' : 'offen' };
  }
  const px = v => v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), clock = ts => { const p = TB.parts(ts, TB.DUBAI); return `${String(p.h).padStart(2, '0')}:${String(p.m).padStart(2, '0')}`; };
  /** Die Meldung aufs iPhone. */
  const text = p => ({ title: `DAX-Signal: ${p.dir === 'long' ? 'Long' : 'Short'} bei ${px(p.entry)}`, text: `Ausbruch aus der Asia-Range im Trend. Stop ${px(p.stop)}, kein festes Ziel. Stop mit ${px(p.trail)} Punkten Abstand zum besten Kurs nachziehen, spätestens ${clock(at(local(p.ts).day, CLOSE))} Uhr raus. Probe, nur klein.` });
  TB.dax = { EPIC, ASIA, OPEN, LAST, CLOSE, STOP, TRAIL, LATE, NEED, KEEP, PAST, local, at, base, look, plan, follow, stats, text, px, clock };
  if (typeof module !== 'undefined') module.exports = TB.dax;
})(typeof window !== 'undefined' ? window : globalThis);
