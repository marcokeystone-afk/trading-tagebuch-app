// Wache über offene Trades: wichtige Termine und ungewöhnliche Bewegungen, gerechnet ohne KI. Nur Fakten, nie ein Rat zu schließen oder den Stop zu ändern.
// Dieselbe Datei benutzt der Dienst im Internet (dienst/), damit beide dasselbe melden.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), MIN = TB.MIN, NY = 'America/New_York', FRA = 'Europe/Berlin';

  // ── Termine ──
  // Von den Seiten der Herausgeber, gelesen am 22.12.2026: bls.gov, bea.gov, federalreserve.gov (geänderte Liste vom 12.11.2026) und ecb.europa.eu. Termine können sich noch verschieben.
  // Die Sitzung der US-Notenbank am 26. und 27. Oktober 2027 fehlt mit Absicht, dort fällt kein Zinsentscheid.
  const LIST = [
    { key: 'jobs', title: 'US-Arbeitsmarktbericht', at: [8, 30, NY], days: '2027-01-08 2027-02-05 2027-03-05 2027-04-02 2027-05-07 2027-06-04 2027-07-02 2027-08-06 2027-09-03 2027-10-08 2027-11-05 2027-12-03' },
    { key: 'cpi', title: 'US-Verbraucherpreise', at: [8, 30, NY], days: '2027-01-13 2027-02-11 2027-03-10 2027-04-13 2027-05-12 2027-06-10 2027-07-14 2027-08-11 2027-09-14 2027-10-14 2027-11-10 2027-12-10' },
    { key: 'bip', title: 'US-Wirtschaftswachstum und Konsumausgaben', at: [8, 30, NY], days: '2026-12-23 2027-01-28 2027-02-25 2027-03-31 2027-04-29 2027-05-27 2027-06-25 2027-07-29 2027-08-25 2027-09-30 2027-10-28 2027-11-24 2027-12-22' },
    { key: 'fed', title: 'US-Zinsentscheid', at: [14, 0, NY], days: '2027-01-27 2027-03-17 2027-04-28 2027-06-09 2027-07-28 2027-09-15 2027-11-17' },
    { key: 'ezb', title: 'EZB-Zinsentscheid', at: [14, 15, FRA], not: ['BTCUSD'], days: '2027-02-04 2027-03-18 2027-04-29 2027-06-10 2027-07-22 2027-09-09 2027-10-28 2027-12-16' },
  ];
  const EVENTS = LIST.flatMap(l => l.days.split(' ').map(day => ({ key: `${l.key}/${day}`, title: l.title, ts: TB.zoned(day, ...l.at), not: l.not || [] }))).sort((a, b) => a.ts - b.ts);
  const END = EVENTS[EVENTS.length - 1].ts, BEFORE = [60, 15]; // so viele Minuten vorher kommt eine Meldung
  /** Termine der nächsten Stunden, die einen Markt betreffen. */
  const upcoming = (idx, now, hours = 24) => EVENTS.filter(e => e.ts > now && e.ts <= now + hours * 60 * MIN && !e.not.includes(idx));
  /** Welche Meldung zu einem Termin fällig ist: 60, 15 oder null. Wird ein Trade erst kurz vorher eröffnet, gilt gleich die nähere. */
  const due = (e, now) => { const m = (e.ts - now) / MIN; return m <= 0 ? null : BEFORE.filter(b => m <= b).pop() ?? null; };

  // ── Ungewöhnliche Bewegung ──
  // Annahmen, von Marco nicht festgelegt: gemessen wird über 15 Minuten, ungewöhnlich ist mehr als bei 499 von 500 früheren Messungen um dieselbe Uhrzeit.
  const SPAN = 15 * MIN, RARE = 0.998, LEAST = 200, STEP = 5 * MIN, PAUSE = 60 * MIN;
  const hourOf = ts => new Date(ts).getUTCHours();
  /** Größter Abstand des letzten Kurses zu den Kursen der 15 Minuten davor, mit Vorzeichen. points: [{ ts, p }], zeitlich sortiert. null bei einer Lücke in den Kursen. */
  function swing(points, i = points.length - 1) {
    const z = points[i]; if (!z) return null;
    let best = null; for (let j = i - 1; j >= 0 && z.ts - points[j].ts <= SPAN; j--) { const d = z.p - points[j].p; if (!best || Math.abs(d) > Math.abs(best.d)) best = { d, from: points[j].ts, ts: z.ts }; }
    return best;
  }
  const closes = bars => bars.map(b => ({ ts: b.ts + STEP, p: b.c }));
  /** Für jede Stunde des Tages (UTC) die Bewegung, die nur eine von 500 Messungen übertraf, die Nachbarstunden eingerechnet. null, wo zu wenige Kurse vorliegen. bars: 5-Minuten-Kerzen der letzten Wochen. */
  function norm(bars) {
    const by = Array.from({ length: 24 }, () => []), p = closes(bars);
    p.forEach((x, i) => { const s = swing(p, i); if (s) by[hourOf(x.ts)].push(Math.abs(s.d)); });
    return by.map((_, h) => { const l = [...by[(h + 23) % 24], ...by[h], ...by[(h + 1) % 24]].sort((a, b) => a - b); return l.length < LEAST ? null : l[Math.floor(RARE * l.length)]; });
  }
  /** Ist die letzte Bewegung ungewöhnlich? { d, from, ts, limit } oder null. */
  function unusual(points, limits, i) { const s = swing(points, i), limit = s && limits ? limits[hourOf(s.ts)] : null; return limit > 0 && Math.abs(s.d) > limit ? { ...s, limit } : null; }
  /** Alle ungewöhnlichen Bewegungen seit from, höchstens eine je Stunde. */
  function moves(points, limits, from) { const out = []; points.forEach((x, i) => { if (x.ts < from || (out.length && x.ts - out[out.length - 1].ts < PAUSE)) return; const m = unusual(points, limits, i); if (m) out.push(m); }); return out; }

  // ── Texte ──
  const num = (v, idx) => Math.abs(v).toLocaleString('de-DE', idx === 'GOLD' ? { minimumFractionDigits: 1, maximumFractionDigits: 1 } : { maximumFractionDigits: Math.abs(v) < 100 ? 1 : 0 });
  const clock = ts => { const p = TB.parts(ts, TB.DUBAI); return `${String(p.h).padStart(2, '0')}:${String(p.m).padStart(2, '0')}`; };
  /** Wo ein offener Trade steht. o: { idx, dir, stops: [Kurs oder null je Position], price, net } */
  function where(o) {
    const s = o.dir === 'long' ? 1 : -1, l = o.stops.filter(x => x != null), way = `${TB.market(o.idx)} ${s > 0 ? 'Long' : 'Short'}`;
    const near = l.length && o.price != null ? Math.min(...l.map(x => s * (o.price - x))) : null, some = l.length && l.length < o.stops.length ? ', nicht jede Position hat einen Stop' : '';
    return `${way}${o.net == null ? '' : `, gerade ${o.net < 0 ? '−' : '+'}${Math.abs(Math.round(o.net)).toLocaleString('de-DE')} $`}, ${!l.length ? 'ohne Stop' : near == null ? 'Stop gesetzt' : near <= 0 ? 'Stop erreicht' : `${o.stops.length > 1 && new Set(l).size > 1 ? 'nächster Stop' : 'Stop'} ${num(near, o.idx)} Punkte entfernt`}${some}.`;
  }
  // l: alle offenen Trades, die es betrifft
  const eventText = (e, l, now) => ({ title: `${e.title} in ${Math.max(1, Math.round((e.ts - now) / MIN))} Minuten`, text: `Um ${clock(e.ts)} Uhr. Offen: ${l.map(where).join(' ')}` });
  const moveText = (m, l) => ({ title: `${TB.market(l[0].idx)} bewegt sich ungewöhnlich stark`, text: `In ${Math.max(1, Math.round((m.ts - m.from) / MIN))} Minuten ${num(m.d, l[0].idx)} Punkte ${m.d < 0 ? 'gefallen' : 'gestiegen'}. Um diese Uhrzeit sind schon ${num(m.limit, l[0].idx)} selten. Offen: ${l.map(where).join(' ')}` });

  TB.wache = { EVENTS, END, BEFORE, SPAN, PAUSE, upcoming, due, swing, closes, norm, unusual, moves, where, eventText, moveText, clock };
  if (typeof module !== 'undefined') module.exports = TB.wache;
})(typeof window !== 'undefined' ? window : globalThis);
