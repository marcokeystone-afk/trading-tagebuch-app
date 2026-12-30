// Ergebnisse der US-Termine von biquote, kostenlos und ohne Schlüssel. Eulerpool liefert die Prognosen, die Ergebnisse dort kommen aber viel zu spät. Am PC fragt das Programm (Forecasts.cs), das iPhone direkt.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), P = TB.prognose || require('./prognose.js'), HOST = 'https://biquote.io/api/calendar', SEC = 1000, LATE = 3 * 60 * TB.MIN, BACK = 10;
  // Name bei biquote zur Kennung in prognose.js. Nur USA: Die Euro-Inflation war dort schon falsch, ZEW und ifo fehlen meist
  const NAMES = {
    'Nonfarm Payrolls': 'us/Non Farm Payrolls', 'Unemployment Rate': 'us/Unemployment Rate', 'Core CPI m/m': 'us/Core Inflation Rate MoM', 'CPI y/y': 'us/Inflation Rate YoY',
    'Core PCE Price Index m/m': 'us/Core PCE Price Index MoM', 'GDP q/q': 'us/GDP Growth Rate QoQ', 'Fed Interest Rate Decision': 'us/Fed Interest Rate Decision', 'PPI m/m': 'us/PPI MoM',
    'ADP Nonfarm Employment Change': 'us/ADP Employment Change', 'Retail Sales m/m': 'us/Retail Sales MoM', 'JOLTS Job Openings': 'us/JOLTs Job Openings', 'ISM Manufacturing PMI': 'us/ISM Manufacturing PMI', 'ISM Non-Manufacturing PMI': 'us/ISM Services PMI',
  };
  const SIZE = { tsd: 'thousands', mio: 'millions' }, day = ts => new Date(ts).toISOString().slice(0, 10), empty = () => ({ rows: [], at: 0, wait: 0 });

  /** Die Antwort wird zu [Kennung, Sekunden, Ergebnis]. Fremdes Land, unerwartete Einheit und alles vor seiner Zeit fällt weg. */
  function rows(text, now) {
    const all = JSON.parse(text); if (!Array.isArray(all)) throw new Error('Unlesbar');
    return all.flatMap(r => { const code = r.countryCode === 'US' && Object.hasOwn(NAMES, r.name) ? NAMES[r.name] : null, ts = Date.parse(r.time); return code && ts <= now && Number.isFinite(r.actual) && r.multiplier === (SIZE[P.UNITS[code]] || 'none') ? [[code, ts / 1000, r.actual]] : []; });
  }
  /** Ergänzt fehlende Ergebnisse in den Zeilen von Eulerpool. Was dort schon steht, bleibt. */
  function fill(list, fresh) {
    const out = list.map(r => [...r]);
    for (const [code, s, v] of fresh) { const r = P.near(out.filter(x => x[0] === code), s * 1000); if (!r) out.push([code, s, v, null, null]); else if (r[2] == null) r[2] = v; }
    return out;
  }
  /** Welche Tage zu holen sind, als [von, bis], oder null. Ab der Uhrzeit eines Termins alle fünf Sekunden, bis das Ergebnis da ist, sonst alle sechs Stunden die letzten Tage. list: Zeilen nach fill */
  function plan(s, list, now) {
    if (now < s.wait) return null; const open = P.pending(list, now, LATE, 'us/'), age = now - s.at, gap = now - open < 10 * TB.MIN ? 5 * SEC : now - open < 30 * TB.MIN ? 30 * SEC : 5 * TB.MIN;
    return age >= 6 * 60 * TB.MIN || age < 0 ? [day(now - BACK * TB.DAY), day(now + TB.DAY)] : open && age >= gap ? [day(open), day(now + TB.DAY)] : null;
  }
  const merge = (s, fresh, now) => ({ rows: [...new Map([...s.rows, ...fresh].filter(r => r[1] * 1000 > now - 400 * TB.DAY).map(r => [r[0] + r[1], r])).values()], at: now, wait: 0 });
  /** Nach einem Fehler etwas später wieder. */
  const later = (s, now) => ({ ...s, wait: now + 20 * SEC });

  // ── iPhone: direkt zu biquote ──
  async function fetchText([from, to]) {
    const r = await root.fetch(`${HOST}?countries=US&importance=high&from=${from}&to=${to}`, { signal: AbortSignal.timeout(10000), credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (!r.ok) throw new Error(`biquote meldet einen Fehler (${r.status}).`); return r.text();
  }

  TB.schnell = { NAMES, empty, rows, fill, plan, merge, later, fetchText };
  if (typeof module !== 'undefined') module.exports = TB.schnell;
})(typeof window !== 'undefined' ? window : globalThis);
