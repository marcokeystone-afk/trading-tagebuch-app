// Prognose, Vorwert und Ergebnis zu den Terminen. Die Werte kommen von Eulerpool (eulerpool.js), die Ergebnisse der US-Termine schneller von biquote (schnell.js). Das Programm ordnet sie nur ein, einen Rat gibt es nicht.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), W = TB.wache || require('./wache.js'), F = TB.frueher || require('./frueher.js');
  // Je Terminart die Werte, auf die der Markt schaut. Der erste entscheidet, ob ein Termin über oder unter der Prognose lag. Kennungen: Land und Name bei Eulerpool. Den Euroraum führt Eulerpool nicht, dort bleibt es leer
  const WERTE = {
    jobs: [['us/Non Farm Payrolls', 'Neue Stellen', 'tsd'], ['us/Unemployment Rate', 'Arbeitslosenquote', '%']],
    cpi: [['us/Core Inflation Rate MoM', 'Kernpreise zum Vormonat', '%'], ['us/Inflation Rate YoY', 'Preise zum Vorjahr', '%']],
    bip: [['us/Core PCE Price Index MoM', 'Kernpreise der Konsumausgaben', '%'], ['us/GDP Growth Rate QoQ', 'Wirtschaftswachstum', '%']],
    fed: [['us/Fed Interest Rate Decision', 'Leitzins', '%']],
    protokoll: [], // Ein Text ohne Zahlen
    ezb: [],
    ppi: [['us/PPI MoM', 'Erzeugerpreise zum Vormonat', '%']],
    handel: [['us/Retail Sales MoM', 'Umsätze zum Vormonat', '%']],
    stellen: [['us/JOLTs Job Openings', 'Offene Stellen', 'mio']],
    industrie: [['us/ISM Manufacturing PMI', 'Index', '']],
    dienste: [['us/ISM Services PMI', 'Index', '']],
    euro: [],
    deinfl: [['de/Inflation Rate YoY', 'Preise zum Vorjahr', '%']],
    adp: [['us/ADP Employment Change', 'Neue Stellen', 'tsd']],
    zew: [['de/ZEW Economic Sentiment Index', 'Index', '']],
    ifo: [['de/Ifo Business Climate', 'Index', '']],
  };
  const UNITS = Object.fromEntries(Object.values(WERTE).flat().map(w => [w[0], w[2]])), NEAR = 90 * TB.MIN, WIDE = 2 * TB.DAY, LEAST = 5, kind = key => key.split('/')[0];
  /** Der Wert zu einem Termin. Manche stehen doppelt da, dann zählt der Eintrag mit mehr Angaben. Künftige stehen bei Eulerpool manchmal einen Tag daneben, dafür gibt es wide. */
  function near(list, ts, most = NEAR) { let best = null; for (const r of list || []) { const d = Math.abs(r[1] * 1000 - ts), full = (r[2] != null) * 2 + (r[3] != null); if (d <= most && (!best || full > best.full || (full === best.full && d < best.d))) best = { d, full, r }; } return best && best.r; }
  const side = (a, f) => (a == null || f == null ? null : Math.sign(Math.round((a - f) * 1e6)));

  /** Verdichtet die Zeilen zu dem, was die Oberfläche und das iPhone brauchen: sides sagt je Terminart und Zeitpunkt, ob das Ergebnis über (1), unter (−1) oder auf der Prognose (0) lag. days enthält die Werte der Termine von vorgestern bis in 30 Tagen, je [Ergebnis, Prognose, Vorwert] oder null. */
  function build(rows, now) {
    const by = {}; for (const r of rows) (by[r[0]] = by[r[0]] || []).push(r); const T = F.times(now), sides = {}, days = {};
    for (const [k, l] of Object.entries(WERTE)) { const s = {}; if (l.length) for (const ts of T[k] || []) { const r = near(by[l[0][0]], ts), x = r && side(r[2], r[3]); if (r && x !== null) s[ts] = x; } sides[k] = s; }
    for (const e of W.EVENTS) if (e.ts > now - 2 * TB.DAY && e.ts < now + 30 * TB.DAY) { const v = WERTE[kind(e.key)].map(w => { const r = near(by[w[0]], e.ts, WIDE); return r && r.slice(2, 5).some(x => x != null) ? r.slice(2, 5) : null; }); if (v.some(Boolean)) days[e.key] = v; }
    return { sides, days };
  }
  /** Was zu einem Termin fehlt, damit nie eine Lücke wie ein Wert aussieht. '' ohne Quelle oder wenn alles da ist. */
  function missing(data, key, now) {
    if (!data || kind(key) === 'protokoll') return ''; const l = WERTE[kind(key)]; if (!l.length) return 'Prognose und Ergebnis: fehlt'; const v = (data.days[key] || [])[0] || [], over = W.EVENTS.some(e => e.key === key && e.ts <= now);
    return over && v[0] == null ? (v[1] == null ? 'Prognose und Ergebnis: fehlt noch' : 'Ergebnis: fehlt noch') : v[1] == null ? 'Prognose: fehlt noch' : '';
  }
  /** Zeitpunkt des letzten Termins innerhalb von late, dessen Ergebnis noch fehlt, sonst 0. land grenzt auf Kennungen ein, etwa 'us/'. */
  const pending = (rows, now, late, land = '') => Math.max(0, ...W.EVENTS.filter(e => e.ts <= now && e.ts > now - late && WERTE[kind(e.key)].length && WERTE[kind(e.key)][0][0].startsWith(land)).filter(e => { const [code] = WERTE[kind(e.key)][0], r = near(rows.filter(x => x[0] === code), e.ts, WIDE); return !r || r[2] == null; }).map(e => e.ts));
  const NAMES = { 1: 'über der Prognose', '-1': 'unter der Prognose', 0: 'wie erwartet' };
  const show = (v, unit) => { const n = (Math.abs(v) < 0.0000005 ? 0 : v).toLocaleString('de-DE', { maximumFractionDigits: 2 }).replace('-', '−'); return n + ({ '%': ' %', tsd: ' Tsd.', mio: ' Mio.' }[unit] || ''); };
  /** Je Wert eine Zeile, etwa „Neue Stellen: Prognose 60 Tsd., vorher 64 Tsd., Ergebnis 70 Tsd. (über der Prognose)“. */
  const lines = (data, key) => ((data && data.days[key]) || []).map((v, i) => { if (!v) return null; const [, name, unit] = WERTE[kind(key)][i], [a, f, p] = v, l = [f == null ? '' : `Prognose ${show(f, unit)}`, p == null ? '' : `vorher ${show(p, unit)}`, a == null ? '' : `Ergebnis ${show(a, unit)}${f == null ? '' : ` (${NAMES[side(a, f)]})`}`].filter(Boolean); return l.length ? `${name}: ${l.join(', ')}` : null; }).filter(Boolean);
  /** Wie es ausging: 1, 0, −1 oder null, solange das Ergebnis fehlt. */
  const outcome = (data, key) => { const v = data && data.days[key] && data.days[key][0]; return v ? side(v[0], v[1]) : null; };
  /** Zählung nur der Termine, die so ausgingen. */
  const stats = (data, found, idx, key, price, s) => { const of = (data && data.sides[kind(key)]) || {}; return F.stats(found, idx, key, price, { test: ts => of[ts] === s, least: LEAST }); };
  /** Getrennt nach Ausgang. Steht das Ergebnis fest, nur noch der passende. price: Markt zu Kurs. */
  function split(data, found, e, price) {
    if (!data || !WERTE[kind(e.key)].length) return []; const now = outcome(data, e.key), name = WERTE[kind(e.key)][0][1];
    return (now === null ? [1, 0, -1] : [now]).map(s => { const l = W.affects(e).map(idx => { const x = stats(data, found, idx, e.key, price(idx), s); return x && `${TB.market(idx)} ${F.share(x)}`; }).filter(Boolean); return l.length ? `${name} ${NAMES[s]}: ${l.join(', ')}.` : null; }).filter(Boolean);
  }
  /** Tabelle für „Heute“: je Markt, wie oft er höher stand, alle Termine und getrennt nach Ausgang, dazu die Weite. null ohne Zählung. */
  function table(data, found, e, price) {
    const all = W.affects(e).map(idx => [idx, F.stats(found, idx, e.key, price(idx))]).filter(x => x[1]); if (!all.length) return null;
    const share = x => (x ? `${Math.round(x.up / x.n * 100)} % (${x.n})` : '–'), now = outcome(data, e.key), of = (now === null ? [1, 0, -1] : [now]).map(s => [NAMES[s], all.map(([idx]) => share(stats(data, found, idx, e.key, price(idx), s)))]).filter(r => r[1].some(c => c !== '–'));
    return { head: all.map(x => TB.market(x[0])), rows: [['Höher, alle Fälle', all.map(x => share(x[1]))], ...of, ['Typische Weite', all.map(x => F.num(x[1].usual))], ['Jeder zehnte Fall über', all.map(x => F.num(x[1].rare))]] };
  }
  /** Je Ausgang und Markt die Zählung, für die Pfeile auf „Heute“: { known, rows: [{ s, name, cells: [Zählung oder null] }] }. null ohne Werte. idx: die gezeigten Märkte. */
  function cases(data, found, e, price, idx) {
    if (!data || !WERTE[kind(e.key)].length) return null; const now = outcome(data, e.key), [, , unit] = WERTE[kind(e.key)][0], v = (data.days[e.key] || [])[0], f = v && v[1] != null ? show(v[1], unit) : null;
    const rows = (now === null ? [-1, 0, 1] : [now]).map(s => ({ s, name: f === null ? NAMES[s] : `${{ '-1': 'unter', 0: 'genau', 1: 'über' }[s]} ${f}`, cells: idx.map(i => stats(data, found, i, e.key, price(i), s)) }));
    return rows.some(r => r.cells.some(Boolean)) ? { known: now !== null, rows } : null;
  }
  /** Fakten für den Assistenten: die Werte der nächsten Termine und die Trennung nach Ausgang. */
  function facts(data, found, now, price) {
    if (!data) return []; const out = [], T = Object.keys(F.PAST);
    for (const e of W.EVENTS.filter(e => e.ts > now - TB.DAY && e.ts < now + 14 * TB.DAY)) { const l = lines(data, e.key); if (l.length) out.push({ id: `werte_${e.key.replace('/', '_')}`, label: `Werte zum Termin „${e.title}“`, level: 'fakt', text: `${TB.dayOf(e.ts).split('-').reverse().join('.')}: ${l.join('. ')}.` }); }
    for (const k of T) { const e = W.EVENTS.find(x => kind(x.key) === k), l = split(data, found, { ...e, key: `${k}/alle` }, price); if (l.length) out.push({ id: `termin_${k}_ausgang`, label: `Früher nach dem Termin „${e.title}“, getrennt nach Ergebnis`, level: 'fakt', text: `In der Stunde danach. ${l.join(' ')}` }); }
    return out;
  }
  /** Zusatz für die Ansage, mit Absicht kurz. */
  const said = (data, key) => { const v = data && data.days[key] && data.days[key][0]; return v && v[0] == null && v[1] != null ? `, Prognose ${show(v[1], WERTE[kind(key)][0][2]).replace('%', 'Prozent').replace('Tsd.', 'Tausend').replace('Mio.', 'Millionen').replace('−', 'minus ')}` : ''; };

  TB.prognose = { WERTE, UNITS, near, build, pending, missing, lines, outcome, split, table, cases, facts, said };
  if (typeof module !== 'undefined') module.exports = TB.prognose;
})(typeof window !== 'undefined' ? window : globalThis);
