// Mehrere Positionen einer Idee als ein Trade: gleicher Markt, gleiche Richtung, solange noch eine davon offen ist, egal wie viel später (Marco, 23.12.2026).
// Für Einstiege vor diesem Tag bleibt es bei höchstens 60 Minuten nach der ersten Position, damit sich Bewertungen und Statistik nicht nachträglich verschieben.
// Von Hand geht vor: marks[id].join ist die Nummer der Position, zu der sie gehört. Die eigene Nummer heißt „eigener Trade“.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), WITHIN = 60 * TB.MIN, SCALE = TB.zoned('2026-12-23', 0, 0, TB.DUBAI);
  const known = l => (l.every(v => v != null) ? TB.sum(l) : null), some = l => (l.some(v => v != null) ? TB.sum(l.map(v => v || 0)) : null);
  const cents = v => (v == null ? null : Math.round(v * 100) / 100), legsOf = t => t.legs || [t];

  function build(trades, marks) {
    const groups = [], home = {};
    for (const t of trades.map(t => TB.planned(t, (marks[t.id] || {}).fix === 'yes')).sort((a, b) => a.entryTs - b.entryTs || (a.id < b.id ? -1 : 1))) {
      const join = (marks[t.id] || {}).join, solo = join === t.id;
      let g = join && !solo ? home[join] : null;
      if (g && (g.legs[0].idx !== t.idx || g.legs[0].dir !== t.dir)) g = null;
      if (!g && !solo) g = groups.findLast(x => !x.solo && x.legs[0].idx === t.idx && x.legs[0].dir === t.dir && (t.entryTs >= SCALE || t.entryTs - x.legs[0].entryTs <= WITHIN) && x.legs.some(l => TB.isOpen(l) || l.exitTs > t.entryTs));
      if (g) g.legs.push(t); else groups.push(g = { solo, legs: [t] });
      home[t.id] = g;
    }
    return groups.map(g => (g.legs.length > 1 ? one(g.legs) : g.legs[0]));
  }

  /** Höchster Stand, der gleichzeitig lief. Er kann nur bei einem Einstieg entstehen. Wer reduziert und wieder aufstockt, hatte nie alles zugleich im Markt. */
  function peak(legs, k) {
    if (legs.some(l => l[k] == null)) return null;
    const left = (l, ts) => (l.entryTs > ts || (l.exitTs != null && l.exitTs <= ts) ? 0 : l.size > 0 ? Math.max(0, 1 - TB.sum((l.exits || []).filter(x => x.ts <= ts).map(x => x.size)) / l.size) : 1);
    return Math.max(...legs.map(e => TB.sum(legs.map(l => l[k] * left(l, e.entryTs)))));
  }
  /** Rechnet die Positionen zu einem Trade zusammen. Fehlt bei einer etwas, fehlt es auch in der Summe. */
  function one(legs) {
    const a = legs[0], open = legs.filter(TB.isOpen), size = TB.sum(legs.map(l => l.size)), mid = k => (legs.every(l => l[k] != null) ? TB.sum(legs.map(l => l[k] * l.size)) / size : null);
    const scaled = legs.some(l => l.entryTs >= SCALE), most = scaled ? +peak(legs, 'size').toFixed(6) : size, risk = scaled ? peak(legs, 'risk') : known(legs.map(l => l.risk));
    const net = open.length ? null : cents(known(legs.map(l => l.net))), last = legs.reduce((x, l) => (l.exitTs > x.exitTs ? l : x));
    // Ein Stop-Loss ist es nur, wenn eine Position in den Stop lief und der ganze Trade Verlust gemacht hat
    const why = open.length ? null : legs.some(l => l.exitReason === 'stop') && !(net >= 0 && net != null) ? 'stop' : last.exitReason === 'stop' ? 'trail' : last.exitReason;
    return { ...a, legs, size: most, entry: mid('entry'), exit: open.length ? null : mid('exit'), stop: mid('stop'), exitTs: open.length ? null : last.exitTs, exitReason: why, net,
      openNet: open.length ? TB.total({ legs }) : null, left: open.length ? TB.rest({ legs }) : null, booked: open.length ? TB.booked({ legs }) : null, risk: cents(risk),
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
  /** Zeitpunkte, zu denen ein Bild gehört: Einstieg, Aufstocken (auf), Reduzieren (ab), Ausstieg. Gleiches binnen fünf Minuten ist einer (eigene Annahme), auch Aufstocken gleich nach dem Einstieg und Reduzieren kurz vor dem Ausstieg. */
  const SOON = 5 * TB.MIN;
  function moments(t) {
    const out = [{ art: 'ein', ts: t.entryTs, last: t.entryTs }];
    for (const s of TB.steps(t)) {
      const art = { in: 'auf', part: 'ab' }[s.kind]; if (!art || (art === 'ab' && t.exitTs != null && t.exitTs - s.ts <= SOON)) continue;
      const m = out.findLast(x => x.art === art || (art === 'auf' && x.art === 'ein')); if (m && s.ts - m.last <= SOON) m.last = s.ts; else out.push({ art, ts: s.ts, last: s.ts });
    }
    if (t.exitTs != null) out.push({ art: 'aus', ts: t.exitTs, last: t.exitTs });
    return out.map(({ art, ts }) => ({ art, ts, key: t.id + art + (art === 'auf' || art === 'ab' ? ts : '') }));
  }
  /** Die Zeitpunkte, zu denen noch ein Bild fehlt. pics: [{ art, ts }]. Ein Bild gehört zum nächstgelegenen seiner Art. */
  function missing(t, pics) {
    const all = moments(t), has = new Set(pics.map(p => all.filter(m => m.art === p.art).sort((a, b) => Math.abs(a.ts - p.ts) - Math.abs(b.ts - p.ts))[0]));
    return all.filter(m => !has.has(m));
  }
  /** Trennt eine Position ab. Wurde ein Trade aus mehreren Positionen von Hand angehängt, geht er als Ganzes wieder heraus. */
  function apart(id, t, marks) {
    const join = (marks[id] || {}).join, legs = legsOf(t), more = legs.filter(l => (marks[l.id] || {}).join === join);
    const own = join && legs.some(l => l.id === join) && !more.some(l => l.id === join) ? legsOf(build(more, {}).find(x => legsOf(x).some(l => l.id === id))).map(l => l.id) : [id];
    for (const x of own) (marks[x] ||= {}).join = own[0];
  }
  /** Wohin ein Bild gehört, nachdem ein Trade getrennt oder zusammengefasst wurde: zum nächstgelegenen Zeitpunkt, Einstiege und Ausstiege je für sich.
      null heißt, es bleibt, wo es ist: Mehrere Trades kommen gleich gut in Frage, oder es entstand über eine Stunde daneben. Beides wäre geraten. */
  function place(p, trades) {
    const into = a => a === 'ein' || a === 'auf', l = trades.flatMap(t => moments(t).filter(m => !p.art || into(m.art) === into(p.art)).map(m => ({ trade: t.id, art: m.art, d: Math.abs(m.ts - p.ts) }))).sort((a, b) => a.d - b.d), [x] = l;
    return !x || x.d > 60 * TB.MIN || l.some(y => y.trade !== x.trade && y.d === x.d) ? null : { trade: x.trade, art: p.art && x.art };
  }
  TB.group = { apart, place, moments, missing, fixable, build, marksOf, noteOf, gather, before, legsOf };
  if (typeof module !== 'undefined') module.exports = TB.group;
})(typeof window !== 'undefined' ? window : globalThis);
