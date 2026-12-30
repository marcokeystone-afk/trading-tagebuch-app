// Prognose (Markterwartung), Vorwert und Ergebnis der Termine von Eulerpool, kostenlos mit eigenem Schlüssel. Am PC fragt das Programm (Forecasts.cs), das iPhone direkt. Aufgehoben wird nur, was prognose.js braucht.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), P = TB.prognose || require('./prognose.js'), HOST = 'https://api.eulerpool.com/api/1/macro/calendar', KEY = 'tagebuch333.eulerpool.schluessel';
  // Kostenlos sind 100 Abfragen am Tag und 1.000 im Monat. PC und iPhone teilen sie sich, deshalb höchstens 45 am Tag je Gerät. Der Kalender beginnt am 1. August 2024
  const START = '2024-08-01', MOST = 45, AHEAD = 30, YEAR = 365, LATE = 3 * 60 * TB.MIN;
  const get = () => { try { return root.localStorage.getItem(KEY); } catch { return null; } }, day = ts => new Date(ts).toISOString().slice(0, 10), plus = (d, n) => day(Date.parse(d) + n * TB.DAY);
  const empty = () => ({ rows: [], upto: null, at: 0, wait: 0, day: '', n: 0 });

  /** Antwort von Eulerpool wird zu [Kennung, Sekunden, Ergebnis, Prognose, Vorwert]. Ein Wert in unerwarteter Einheit fällt weg. */
  function rows(text) {
    const all = JSON.parse(text); if (!Array.isArray(all)) throw new Error('Unlesbar'); const size = { tsd: 1000, mio: 1e6 }, out = [];
    for (const r of all) {
      const code = `${r.country_code}/${r.name}`.replace(/^(us\/GDP Growth Rate QoQ) (Adv|2nd Est|Final)$/, '$1').replace(/^(de\/Inflation Rate YoY) Prel$/, '$1'), unit = P.UNITS[code], ts = +r.timestamp; if (unit === undefined || !ts) continue;
      const v = k => (typeof r[`${k}_value`] === 'number' && +r[`${k}_multiplier`] === (size[unit] || 1) ? r[`${k}_value`] : null); out.push([code, ts / 1000, v('actual'), v('consensus'), v('previous')]);
    }
    return out;
  }
  /** Welcher Zeitraum als Nächstes zu holen ist, als [von, bis], oder null. Erst der Rückblick, dann alle sechs Stunden die nächsten Wochen und nach einem Termin öfter, bis das Ergebnis da ist. */
  function plan(s, now) {
    const today = day(now); if (now < s.wait || (s.day === today && s.n >= MOST)) return null;
    const from = s.upto && s.upto < plus(today, -3) ? s.upto : s.upto ? plus(today, -3) : START, to = [plus(from, YEAR), plus(today, AHEAD)].sort()[0], age = now - s.at;
    const open = P.pending(s.rows, now, LATE); // Zeitpunkt des Termins, dessen Ergebnis noch fehlt
    return !s.upto || s.upto < plus(today, -3) || age > 6 * 60 * TB.MIN || (open && age > (now - open < 30 * TB.MIN ? 3 : 10) * TB.MIN) ? [from, to] : null;
  }
  const count = (s, now) => { const today = day(now); return { ...s, n: s.day === today ? s.n + 1 : 1, day: today }; };
  /** Neuer Stand nach einer Antwort. Was im Zeitraum lag, wird ersetzt, denn Termine verschieben sich. */
  function merge(s, [from, to], fresh, now) {
    const a = Date.parse(from) / 1000, b = Date.parse(to) / 1000, seen = new Map(); for (const r of [...s.rows.filter(r => r[1] < a || r[1] >= b), ...fresh]) seen.set(r[0] + r[1], r);
    return { ...s, rows: [...seen.values()].sort((x, y) => x[1] - y[1]), upto: to < day(now) ? to : day(now), at: now, wait: 0 };
  }
  /** Nach einem Fehler erst später wieder, damit nichts im Kreis läuft. */
  const later = (s, now) => ({ ...s, wait: now + 15 * TB.MIN });

  /** Was Eulerpool zu einem Fehler sagt. Dieselben Fälle wie in Forecasts.cs. */
  const why = status => (status === 401 || status === 403 ? 'Eulerpool nimmt diesen Schlüssel nicht an. Prüfe, ob er vollständig ist und noch gilt.' : status === 429 ? 'Die kostenlosen Abfragen bei Eulerpool sind für heute oder diesen Monat aufgebraucht.' : `Eulerpool meldet einen Fehler (${status}). Das Tagebuch versucht es später noch einmal.`);
  // ── iPhone: direkt zu Eulerpool ──
  async function fetchText([from, to], typed) {
    const key = (typed || get() || '').trim(); if (!/^[!-~]{8,300}$/.test(key)) throw new Error(key ? 'Das sieht nicht nach einem Schlüssel von Eulerpool aus.' : 'Das Feld ist leer.');
    let r, text; try { r = await root.fetch(`${HOST}?start=${from}&end=${to}&countries=us,de`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(60000), redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store' }); if (r.ok) text = await r.text(); } catch { throw new Error('Die Verbindung zu Eulerpool hat nicht geklappt. Bist du im Internet?'); }
    if (!r.ok) throw new Error(why(r.status)); if (typed) root.localStorage.setItem(KEY, key); return text;
  }

  TB.eulerpool = { empty, rows, plan, count, merge, later, why, fetchText, linked: () => !!get(), off: () => root.localStorage.removeItem(KEY), MOST };
  if (typeof module !== 'undefined') module.exports = TB.eulerpool;
})(typeof window !== 'undefined' ? window : globalThis);
