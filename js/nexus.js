// Ordnet einem Trade zu, was NEXUS bei der Order abgelegt hat: Signal, Plan und Notiz. Rechnet nichts um und ändert nichts am Trade.
(function (root) {
  'use strict';
  const NEAR = 90000, WAIT = 45 * 864e5, RULES = { 'asia-breakout': 'Ausbruch aus der Asia-Range', 'asia-trend': 'Asia-Ausbruch mit dem Trend', 'week-break': 'Bruch von Vorwochenhoch oder -tief' };
  const num = v => typeof v === 'number' && Number.isFinite(v), opt = v => v == null || num(v), same = (a, b) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b)), legsOf = t => t.legs || [t];
  /** Nur vollständige Einträge. Unlesbares zählt nicht. */
  const valid = o => !!o && typeof o.id === 'string' && num(o.ts) && typeof o.epic === 'string' && typeof o.long === 'boolean' && num(o.size) && num(o.entry) && num(o.stop) && opt(o.target) && opt(o.second) && opt(o.target2) && ['market', 'level'].includes(o.kind) && Array.isArray(o.ids)
    && (o.signal == null || (['A', 'B'].includes(o.signal.stage) && num(o.signal.ts) && num(o.signal.price) && typeof o.signal.rule === 'string' && typeof (o.signal.note ?? '') === 'string'));
  /** Bestand der Order: ganz oder in zwei Teilen. */
  const sizes = o => (o.second ? [o.size - o.second, o.second] : [o.size]);
  /** Passt die Position ohne gemeinsame Kennung? Marktorder: höchstens 90 Sekunden auseinander. Wartende Order: danach und nahe am geplanten Kurs. */
  const fits = (o, l) => l.idx === o.epic && (l.dir === 'long') === o.long && sizes(o).some(s => same(l.size, s)) && (o.kind === 'market' ? Math.abs(l.entryTs - o.ts) <= NEAR : l.entryTs >= o.ts - 5000 && l.entryTs <= o.ts + WAIT && Math.abs(l.entry - o.entry) <= o.entry * 0.001);
  /** Die Orders aus NEXUS zu diesem Trade, jede einmal. all: alle Trades, damit eine schon zugeordnete Order nicht noch einmal auftaucht. */
  function of(t, orders, all) {
    const list = (orders || []).filter(valid); if (!list.length) return [];
    const every = (all || []).flatMap(legsOf), known = new Set(every.map(l => l.id)), out = [];
    for (const l of legsOf(t)) {
      const o = list.find(x => x.ids.includes(l.id)) || list.filter(x => !x.ids.some(id => known.has(id)) && fits(x, l)).sort((a, b) => Math.abs(l.entryTs - a.ts) - Math.abs(l.entryTs - b.ts))[0];
      if (o && !out.includes(o)) out.push(o);
    }
    return out;
  }
  root.TB = root.TB || {}; root.TB.nexus = { of, valid, RULES };
  if (typeof module !== 'undefined') module.exports = root.TB.nexus;
})(typeof window !== 'undefined' ? window : globalThis);
