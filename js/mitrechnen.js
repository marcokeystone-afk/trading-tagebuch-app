// Regeln, die der Bot nur mitrechnet, ohne einen Auftrag zu senden: Varianten der Gold-Regel und dieselbe Regel für DE40 und Bitcoin (Marco, 27.12.2026).
// Gerechnet wird nach Handelsschluss aus den 5-Minuten-Kerzen des Tages, mit dem echten Spread. Trifft eine Kerze Stop und Ziel, zählt der Stop.
// Die Liste ist mit Absicht kurz und steht vor dem ersten Ergebnis fest. Wer eine Regel ändert oder ergänzt, gibt ihr eine neue Kennung und fängt bei ihr von vorn an.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), B = TB.bot || require('./bot.js'), M = TB.MIN;
  const RULES = [
    { id: 'gold', epic: 'GOLD', name: 'Gold, Regel des Bots' },
    { id: 'gold-halb', epic: 'GOLD', name: 'Gold, Hälfte bei 1 R, Rest auf Break-Even', half: true },
    { id: 'gold-frei', epic: 'GOLD', name: 'Gold, auch gegen den Trend', free: true },
    { id: 'de40', epic: 'DE40', name: 'DE40, gleiche Regel' },
    { id: 'btc', epic: 'BTCUSD', name: 'Bitcoin, gleiche Regel' },
  ];
  const EPICS = [...new Set(RULES.map(r => r.epic))], NEED = 100, KEEP = 500;
  const Z = 2.58; // Bei fünf Regeln liegt eine leicht durch Zufall vorn, deshalb strenger als die üblichen 1,96 (0,05 geteilt durch 5)

  /** Ein Tag nach einer Regel. bars: Kerzen mit Geldkurs o, h, l, c und Briefkurs a. Liefert { r, dir, how } oder { why }, wenn es keinen Trade gab. */
  function play(rule, bars, base) {
    const from = TB.zoned(base.day, 0, B.OPEN, TB.AMS), close = TB.zoned(base.day, 0, B.CLOSE, TB.AMS), s = B.signal(bars, base, close);
    if (s.state !== 'signal' && !(rule.free && s.state === 'against')) return { why: s.state };
    const l = bars.filter(b => b.ts >= s.ts && b.ts >= from && b.ts < close), first = l[0]; if (!first || first.ts - s.ts > B.LATE) return { why: 'luecke' };
    const long = s.dir === 'long', k = long ? 1 : -1, d = B.STOP * base.range, side = b => (long ? b : b.a); // Geschlossen wird Long zum Geldkurs, Short zum Briefkurs
    if (!(d > 0) || l.some(b => !b.a || b.o == null)) return { why: 'luecke' }; if (first.a.o - first.o > B.MAXSPREAD * d) return { why: 'spread' };
    const entry = long ? first.a.o : first.o, at = p => k * (p - entry) / d; let stop = -1, got = 0, rest = 1; const end = (r, how) => ({ r: Math.round((got + rest * r) * 1000) / 1000, dir: s.dir, how });
    for (const b of l) {
      const x = side(b), open = at(x.o), worst = at(long ? x.l : x.h), best = at(long ? x.h : x.l);
      if (open <= stop) return end(open, 'stop'); if (worst <= stop) return end(stop, 'stop'); // Ein Sprung über den Stop kostet mehr als 1 R
      if (rule.half && rest === 1 && best >= 1) { got = 0.5 * Math.max(1, open); rest = 0.5; stop = 0; if (best < B.GOAL && (at(x.c) <= 0 || (worst <= 0 && open > 0))) return end(0, 'stop'); } // Die Reihenfolge in der Kerze ist unbekannt, im Zweifel lag der Rücklauf danach
      if (best >= B.GOAL) return end(Math.max(B.GOAL, open), 'ziel');
    }
    return end(at(side(l[l.length - 1]).c), 'zeit');
  }

  const fresh = day => ({ since: day, done: {}, rows: Object.fromEntries(RULES.map(r => [r.id, []])), days: {}, spread: {}, gaps: {}, retry: 0 });
  /** Der nächste Tag, der für einen Markt noch fehlt und schon vorbei ist, oder null. Älter als zehn Tage holt er nicht nach. */
  function next(m, epic, now) {
    const t = B.local(now), last = t.m >= B.CLOSE + 10 ? t.day : TB.addDays(t.day, -1), old = TB.addDays(t.day, -10); let d = m.done[epic] ? TB.addDays(m.done[epic], 1) : m.since; if (d < old) d = old;
    while (TB.weekday(d) > 4) d = TB.addDays(d, 1); return d <= last ? d : null;
  }
  /** Trägt einen Tag für alle Regeln eines Markts ein. */
  function add(m, epic, day, bars, base) {
    for (const r of RULES.filter(x => x.epic === epic)) {
      const x = base ? play(r, bars, base) : { why: 'luecke' }; m.days[r.id] = (m.days[r.id] || 0) + 1;
      if (x.r != null) m.rows[r.id] = [...(m.rows[r.id] || []), [day, x.dir === 'long' ? 1 : -1, x.r, x.how]].slice(-KEEP); else if (x.why === 'spread') m.spread[r.id] = (m.spread[r.id] || 0) + 1; else if (x.why === 'luecke' || (x.why === 'none' && !enough(bars, day))) m.gaps[r.id] = (m.gaps[r.id] || 0) + 1;
    }
    m.done[epic] = day;
  }
  /** Lagen die Kurse des Tages überhaupt vor? An Feiertagen fehlen sie. */
  const enough = (bars, day) => bars.filter(b => { const t = B.local(b.ts); return t.day === day && t.m >= 120 && t.m < 360; }).length >= 40;
  /** Was das Tagebuch zeigt: je Regel die Zahl der Tage und Trades, der Schnitt in R mit Spanne und ein Urteil ab NEED Trades. */
  function sum(m) {
    if (!m) return null;
    return { since: m.since, rules: RULES.map(r => { const l = (m.rows[r.id] || []).map(x => x[2]), n = l.length, avg = n ? TB.sum(l) / n : null, band = n > 1 ? Z * Math.sqrt(TB.sum(l.map(v => (v - avg) ** 2)) / (n - 1) / n) : null; return { id: r.id, days: m.days[r.id] || 0, n, sum: n ? TB.sum(l) : 0, avg, band, spread: m.spread[r.id] || 0, gaps: m.gaps[r.id] || 0, verdict: n < NEED ? null : avg - band > 0 ? 'plus' : avg + band < 0 ? 'minus' : 'offen' }; }) };
  }
  TB.mit = { RULES, EPICS, NEED, Z, play, fresh, next, add, sum };
  if (typeof module !== 'undefined') module.exports = TB.mit;
})(typeof window !== 'undefined' ? window : globalThis);
