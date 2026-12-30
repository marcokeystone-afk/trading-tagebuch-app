// Bruch von Hoch oder Tief der Vorwoche beim DAX, ohne Netz und ohne KI. Es wird nur gemeldet, nie gehandelt.
// Regel vom 29.12.2026: DE40. Linien sind Hoch und Tief der letzten Kalenderwoche (Kurse 8 bis 22 Uhr deutscher Zeit). Zwischen 9 und 17 Uhr die erste 5-Minuten-Kerze des Tages, die auf der anderen
// Seite einer Linie schließt als der Kurs um 9 Uhr: mitgehen, nach oben wie nach unten. Je Linie ein Signal am Tag. Stop 0,25 der mittleren Tagesspanne aus 14 Tagen, Ziel doppelt so weit, sonst Schluss um 17:30 Uhr.
// Befund nach Kosten, im Verhältnis zum Kurs (OANDA 2003 bis 11.12.2026): alle 1973 Fälle +0,14 R ±0,06. Unberührte Zeiträume: 2003 bis 2009 +0,14 (685), Mitte 2020 bis Ende 2023 0,00 (283).
// Seit 2021 +0,06 R ±0,11 (485), von Zufall nicht zu unterscheiden. Mit festen 2 Punkten Kosten sind die unberührten Zeiträume zusammen +0,04 ±0,08. Deshalb seit 0.66.0 nur Beobachtung, kein Einstieg.
// Gegen die Linien und zwischen ihnen blieb im Schnitt nichts übrig. Wer hier etwas ändert, testet eine andere Regel und zählt neu.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), M = TB.MIN, H = 60 * M, ZONE = 'Europe/Berlin';
  const EPIC = 'DE40', OPEN = 9 * 60, LAST = 17 * 60, CLOSE = 17 * 60 + 30, STOP = 0.25, GOAL = 2, LATE = 10 * M, NEED = 50; // Minuten seit Mitternacht in Deutschland. LATE: Älter wird ein Signal nicht mehr gemeldet. NEED: Signale bis zum Urteil
  const PAST = 'Seit 2021 brachten solche Brüche im Schnitt +0,06 R bei 485 Fällen. Das ist von Zufall nicht zu unterscheiden.';
  const LINES = { hoch: 'Vorwochenhoch', tief: 'Vorwochentief' }, KEEP = 300;
  const mean = l => TB.sum(l) / l.length;

  const shift = {};
  /** Zeitpunkt in Deutschland. Umgestellt wird sonntags früh, da ruht der DAX. */
  function local(ts) {
    const d = Math.floor(ts / TB.DAY), o = (shift[d] ??= TB.parts(d * TB.DAY + 12 * H, ZONE).h - 12), x = ts + o * H;
    return { day: new Date(x).toISOString().slice(0, 10), m: Math.floor(x % TB.DAY / M) };
  }
  const monday = day => TB.addDays(day, -TB.weekday(day)), at = (day, m) => TB.zoned(day, 0, m, ZONE);
  /** Linien und Tagesspanne für day, nur aus Tagen davor. bars: Stunden- oder 5-Minuten-Kerzen. null, wenn der Verlauf nicht reicht.
      least: so viele Tage müssen da sein. Die Regel braucht 15, die Karte ohne Dienst kommt um die Feiertage mit weniger aus. */
  function base(bars, day, least = 15) {
    const by = new Map();
    for (const b of bars) { const t = local(b.ts); if (t.day >= day || t.m < 480 || t.m >= 1320 || TB.weekday(t.day) > 4) continue; let d = by.get(t.day); if (!d) by.set(t.day, d = { day: t.day, h: -Infinity, l: Infinity, on: new Set() }); d.h = Math.max(d.h, b.h); d.l = Math.min(d.l, b.l); d.c = b.c; if (t.m >= OPEN && t.m < CLOSE) d.on.add(Math.floor(t.m / 60)); }
    const l = [...by.values()].filter(d => d.on.size >= 5).sort((a, b) => (a.day < b.day ? -1 : 1)); if (l.length < least) return null; // Feiertage mit nur wenigen Kursen zählen nicht
    const p = l.slice(-15), range = mean(p.slice(1).map((d, i) => Math.max(d.h, p[i].c) - Math.min(d.l, p[i].c))), mo = monday(day), from = TB.addDays(mo, -7), w = l.filter(d => d.day >= from && d.day < mo);
    return w.length && range > 0 ? { day, range, hoch: Math.max(...w.map(d => d.h)), tief: Math.min(...w.map(d => d.l)) } : null;
  }
  /** Die Signale des Tages aus fertigen 5-Minuten-Kerzen: [{ line, level, dir, ts, c, a }]. ts ist der Schluss der Kerze, a ihr Briefkurs, falls bekannt. */
  function signals(bars, b, now) {
    const l = bars.filter(x => x.ts + 5 * M <= now).map(x => ({ ...x, ...local(x.ts) })).filter(x => x.day === b.day && x.m >= OPEN && x.m < LAST).sort((x, y) => x.ts - y.ts), first = l[0]; if (!first || first.m > OPEN + 15) return []; // Ohne den Kurs um 9 Uhr ist die Seite unklar
    return Object.keys(LINES).flatMap(line => { const level = b[line], up = first.o < level, x = first.o === level ? null : l.find(v => (up ? v.c > level : v.c < level)); return x ? [{ line, level, dir: up ? 'long' : 'short', ts: x.ts + 5 * M, c: x.c, a: x.a ? x.a.c : null }] : []; }).sort((x, y) => x.ts - y.ts);
  }
  /** Einstieg, Stop und Ziel zu einem Signal, auf eine Stelle gerundet. */
  function plan(s, range) { const k = s.dir === 'long' ? 1 : -1, d = STOP * range, e = k > 0 && s.a != null ? s.a : s.c, r = v => Math.round(v * 10) / 10; return { line: s.line, level: r(s.level), dir: s.dir, ts: s.ts, entry: r(e), stop: r(e - k * d), goal: r(e + k * GOAL * d) }; }
  /** Was aus einem Signal wurde, in R: { r, how }. Trifft eine Kerze Stop und Ziel, zählt der Stop. null, wenn Kurse fehlen. */
  function result(p, bars) {
    const day = local(p.ts).day, end = at(day, CLOSE), l = bars.filter(b => b.ts >= p.ts && b.ts < end).sort((a, b) => a.ts - b.ts), long = p.dir === 'long', k = long ? 1 : -1, d = Math.abs(p.entry - p.stop); if (!l.length || !(d > 0) || l[0].ts - p.ts > LATE || end - l[l.length - 1].ts > 30 * M) return null;
    const x = v => k * (v - p.entry) / d, side = b => (long || !b.a ? b : b.a), out = (r, how) => ({ r: Math.round(r * 1000) / 1000, how }); // Geschlossen wird Long zum Geldkurs, Short zum Briefkurs
    for (const b of l) { const s = side(b), o = x(s.o); if (o <= -1 || x(long ? s.l : s.h) <= -1) return out(Math.min(-1, o), 'stop'); if (x(long ? s.h : s.l) >= GOAL) return out(Math.max(GOAL, o), 'ziel'); }
    return out(x(side(l[l.length - 1]).c), 'zeit');
  }
  /** Ergebnis aller gemeldeten Signale. verdict erst ab NEED. */
  function stats(list) {
    const l = (list || []).filter(x => x.r != null).map(x => x.r), n = l.length; if (!n) return { n, avg: null, band: null, wins: null, verdict: null };
    const avg = mean(l), band = n > 1 ? 1.96 * Math.sqrt(TB.sum(l.map(v => (v - avg) ** 2)) / (n - 1) / n) : null; return { n, avg, band, wins: l.filter(v => v > 0).length / n, verdict: n < NEED ? null : avg - band > 0 ? 'plus' : avg + band < 0 ? 'minus' : 'offen' };
  }
  const px = v => v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }), clock = ts => { const p = TB.parts(ts, TB.DUBAI); return `${String(p.h).padStart(2, '0')}:${String(p.m).padStart(2, '0')}`; };
  /** Die Meldung aufs iPhone. */
  const text = p => ({ title: `DAX: ${LINES[p.line]} nach ${p.dir === 'long' ? 'oben' : 'unten'} gebrochen`, text: `Nur beobachten, nicht mitgehen. AXIOM rechnet mit: ${p.dir === 'long' ? 'Long' : 'Short'} ab ${px(p.entry)}, Stop ${px(p.stop)}, Ziel ${px(p.goal)}, bis ${clock(at(local(p.ts).day, CLOSE))} Uhr.` });
  TB.dax = { EPIC, OPEN, LAST, CLOSE, STOP, GOAL, LATE, NEED, KEEP, LINES, PAST, local, at, base, signals, plan, result, stats, text, px, clock };
  if (typeof module !== 'undefined') module.exports = TB.dax;
})(typeof window !== 'undefined' ? window : globalThis);
