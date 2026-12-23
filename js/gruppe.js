// Mehrere Positionen einer Idee als ein Trade: gleicher Markt, gleiche Richtung, höchstens 60 Minuten nach der ersten Position (Marco, 22.12.2026) und solange noch eine davon offen ist.
// Von Hand geht vor: marks[id].join ist die Nummer der Position, zu der sie gehört. Die eigene Nummer heißt „eigener Trade“.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), WITHIN = 60 * TB.MIN;
  const known = l => (l.every(v => v != null) ? TB.sum(l) : null), some = l => (l.some(v => v != null) ? TB.sum(l.map(v => v || 0)) : null);
  const cents = v => (v == null ? null : Math.round(v * 100) / 100), legsOf = t => t.legs || [t];

  function build(trades, marks) {
    const groups = [], home = {};
    for (const t of trades.map(t => TB.planned(t, (marks[t.id] || {}).fix === 'yes')).sort((a, b) => a.entryTs - b.entryTs || (a.id < b.id ? -1 : 1))) {
      const join = (marks[t.id] || {}).join, solo = join === t.id;
      let g = join && !solo ? home[join] : null;
      if (g && (g.legs[0].idx !== t.idx || g.legs[0].dir !== t.dir)) g = null;
      if (!g && !solo) g = groups.findLast(x => !x.solo && x.legs[0].idx === t.idx && x.legs[0].dir === t.dir && t.entryTs - x.legs[0].entryTs <= WITHIN && x.legs.some(l => TB.isOpen(l) || l.exitTs > t.entryTs));
      if (g) g.legs.push(t); else groups.push(g = { solo, legs: [t] });
      home[t.id] = g;
    }
    return groups.map(g => (g.legs.length > 1 ? one(g.legs) : g.legs[0]));
  }

  /** Rechnet die Positionen zu einem Trade zusammen. Fehlt bei einer etwas, fehlt es auch in der Summe. */
  function one(legs) {
    const a = legs[0], open = legs.filter(TB.isOpen), size = TB.sum(legs.map(l => l.size)), mid = k => (legs.every(l => l[k] != null) ? TB.sum(legs.map(l => l[k] * l.size)) / size : null);
    const net = open.length ? null : cents(known(legs.map(l => l.net))), last = legs.reduce((x, l) => (l.exitTs > x.exitTs ? l : x));
    // Ein Stop-Loss ist es nur, wenn eine Position in den Stop lief und der ganze Trade Verlust gemacht hat
    const why = open.length ? null : legs.some(l => l.exitReason === 'stop') && !(net >= 0 && net != null) ? 'stop' : last.exitReason === 'stop' ? 'trail' : last.exitReason;
    return { ...a, legs, size, entry: mid('entry'), exit: open.length ? null : mid('exit'), stop: mid('stop'), exitTs: open.length ? null : last.exitTs, exitReason: why, net,
      openNet: open.length ? TB.total({ legs }) : null, left: open.length ? TB.rest({ legs }) : null, booked: open.length ? TB.booked({ legs }) : null, risk: cents(known(legs.map(l => l.risk))),
      mfe: cents(known(legs.map(l => l.mfe))), mae: cents(known(legs.map(l => l.mae))), financing: cents(some(legs.map(l => l.financing))), spreadCost: cents(known(legs.map(l => l.spreadCost))) };
  }

  /** Legt Angaben, die an einzelnen Positionen stehen, unter dem ganzen Trade zusammen. Bei Widerspruch gilt die frühere Position. */
  function marksOf(trades, marks) {
    const out = {};
    for (const t of trades) {
      const m = {};
      for (const l of legsOf(t)) for (const [k, v] of Object.entries(marks[l.id] || {})) if (k !== 'join' && m[k] == null) m[k] = v;
      if (m.setup && m.setup !== 'pattern' && m.form) delete m.form;
      if (Object.keys(m).length) out[t.id] = m;
    }
    return out;
  }
  function noteOf(t, notes) {
    const l = legsOf(t).map(x => notes[x.id]).filter(Boolean);
    return { text: [...new Set(l.map(n => (n.text || '').trim() ? n.text : '').filter(Boolean))].join('\n\n'), tags: [...new Set(l.flatMap(n => n.tags || []))], ...(l.some(n => n.why) ? { why: [...new Set(l.flatMap(n => n.why || []))] } : {}), ...(l.some(n => n.exit !== undefined) ? { exit: [...new Set(l.map(n => (n.exit || '').trim()).filter(Boolean))].join('\n\n') } : {}), ...(l.some(n => n.outs) ? { outs: Math.max(...l.map(n => n.outs || 0)) } : {}) };
  }
  /** Vor einer Eingabe: Alles, was an den Positionen steht, zieht zum ganzen Trade um. So geht nichts verloren und nichts taucht doppelt auf. */
  function gather(t, user) {
    if (!t.legs) return;
    const m = marksOf([t], user.marks)[t.id], n = noteOf(t, user.notes), had = t.legs.some(l => user.notes[l.id]);
    for (const l of t.legs) { const { join, fix } = user.marks[l.id] || {}; delete user.marks[l.id]; if (join || fix) user.marks[l.id] = { ...(join ? { join } : {}), ...(fix ? { fix } : {}) }; delete user.notes[l.id]; }
    if (m) user.marks[t.id] = { ...user.marks[t.id], ...m };
    if (had) user.notes[t.id] = n;
  }
  /** Der Trade davor am selben Tag, mit dem sich dieser von Hand zusammenfassen lässt. */
  const before = (t, trades) => trades.filter(x => x !== t && x.idx === t.idx && x.dir === t.dir && x.entryTs <= t.entryTs && TB.dayOf(x.entryTs) === TB.dayOf(t.entryTs)).pop() || null;

  /** Lässt sich der erste Stop von Hand als Versehen markieren? Nur, wenn dann ein anderer zählt als ohne Markierung. */
  const fixable = t => legsOf(t).some(l => TB.planned(l, true).planTs !== l.planTs);
  TB.group = { fixable, build, marksOf, noteOf, gather, before, legsOf };
  if (typeof module !== 'undefined') module.exports = TB.group;
})(typeof window !== 'undefined' ? window : globalThis);
