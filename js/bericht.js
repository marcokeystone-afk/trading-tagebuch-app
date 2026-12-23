// Wochenbericht: Fakten einer Kalenderwoche und Regeln, deren Einhaltung sich nachzählen lässt. Die KI wählt eine Regel aus dieser Liste, zählen tut das Programm.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), V = root.TB.verhalten || require('./verhalten.js');
  const MIN_N = 5, PAUSE = 15, BIGGER = 1.25; // Eigene Annahmen. Unter fünf Trades in der Woche lohnt keine Frage an die KI
  const loss = (t, c) => { const p = c.prev.get(t); return p && p.net < 0 ? p : null; }, has = (t, c, ...k) => (c.breaks[t.id] || []).some(b => k.includes(b));
  /** text: die Regel in Worten. chance: Trades, bei denen sie eine Rolle spielt. broken: nicht eingehalten. */
  const RULES = {
    pause: { text: `Nach einem Verlust warte ich mindestens ${PAUSE} Minuten, bevor ich wieder einsteige.`, chance: (t, c) => !!loss(t, c), broken: (t, c) => t.entryTs - loss(t, c).exitTs < PAUSE * TB.MIN },
    groesse: { text: 'Nach einem Verlust handle ich im selben Markt höchstens ein Viertel größer als davor.', chance: (t, c) => { const p = loss(t, c); return !!p && p.idx === t.idx && p.size > 0 && t.size > 0; }, broken: (t, c) => t.size > BIGGER * loss(t, c).size },
    stopfest: { text: 'Ich setze den Stop nie weiter weg und entferne ihn nicht.', chance: t => TB.stopWay(t) !== 'none', broken: t => TB.stopWay(t) === 'wide' },
    stopimmer: { text: 'Jeder Trade hat einen Stop.', chance: () => true, broken: t => TB.stopWay(t) === 'none' },
    anzahl: { text: 'Nach dem letzten erlaubten Trade ist der Handelstag beendet.', chance: () => true, broken: (t, c) => has(t, c, 'tooMany') },
    schluss: { text: 'Ist eine Tagesgrenze bei Stops oder Verlust erreicht, handle ich an dem Tag nicht mehr.', chance: () => true, broken: (t, c) => has(t, c, 'afterStop', 'afterLoss') },
  };
  const weekOf = ts => TB.monday(TB.dayOf(ts)), of = (trades, w) => trades.filter(t => weekOf(t.entryTs) === w);

  /** Zählt eine Regel nach: { chance, broken, net }. net ist das Ergebnis der Trades, bei denen sie nicht eingehalten wurde. */
  function count(key, trades, breaks, marks) {
    const r = RULES[key]; if (!r) return null;
    const c = { prev: V.before(trades), breaks, marks }, l = trades.filter(t => r.chance(t, c)), b = l.filter(t => r.broken(t, c));
    return { chance: l.length, broken: b.length, net: TB.sum(b.filter(t => !TB.isOpen(t)).map(t => t.net || 0)) };
  }
  const said = r => (!r.chance ? 'Spielte in dieser Woche keine Rolle.' : !r.broken ? `Bei ${r.chance} Trades immer eingehalten.` : `Bei ${r.chance} Trades ${r.broken} Mal nicht eingehalten, diese Trades ergaben zusammen ${V.usd(r.net)}.`);

  const R = v => `${v < 0 && Math.round(-v * 100) ? '−' : ''}${Math.abs(v).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} R`;
  /** Fakten für den Bericht über die Woche ab Montag w. all sind die Trades seit dem 22.12.2026, last die Regel, die in dieser Woche galt, exits die Vergleiche der Ausstiege je Trade, rules die Grenzen, noteOf Notiz und Schlagworte, reviewOf die Nachbereitung eines Trades. */
  function read(all, w, breaks, marks, last, exits, { rules, noteOf, reviewOf } = {}) {
    const x = { rules, breaks, noteOf, marks }, week = V.read(of(all, w), x), total = V.read(all.filter(t => weekOf(t.entryTs) <= w), x), list = of(all, w), facts = [];
    const add = (f, id, label) => facts.push({ ...f, id, label });
    for (const f of week.facts) if (f.level === 'fakt' || f.level === 'notiz') add(f, 'woche_' + f.id, `Diese Woche: ${f.label}`); // Vergleiche innerhalb einer Woche wären fast immer Zufall
    for (const f of total.facts) if (f.id !== 'grenzen' && f.level !== 'notiz') add(f, 'gesamt_' + f.id, `Seit 22. Dezember: ${f.label}`);
    const A = TB.ausstieg, s = A && exits ? A.summary(all.filter(t => weekOf(t.entryTs) <= w).map(t => exits[t.id])) : { rows: [] };
    for (const x of s.rows) if (x.k !== 'own') facts.push({ id: 'ausstieg_' + x.k, label: `Seit 22. Dezember: Ausstieg „${A.NAMES[x.k]}“`, level: x.level === 'wenig' ? 'offen' : x.level,
      text: `Nachgerechnet an ${s.n} Trades${x.level === 'wenig' ? ', für ein Urteil zu wenige' : ''}: im Schnitt ${R(x.mean)} je Trade, wie gehandelt ${R(s.rows[0].mean)}. Unterschied ${R(x.d)}, mögliche Spanne ${R(x.lo)} bis ${R(x.hi)}. 1 R ist das Risiko bis zum ersten Stop.` });
    for (const k in RULES) facts.push({ id: 'regel_' + k, label: 'Regel', text: `${RULES[k].text} ${said(count(k, list, breaks, marks))}`, level: 'fakt' });
    if (reviewOf) list.map(t => [t, reviewOf(t)]).filter(x => x[1]).slice(-30).forEach(([t, r], i) => facts.push({ id: `nach_${i}`, label: `Nachbereitung vom ${TB.dayOf(t.entryTs).split('-').reverse().join('.')}`, level: 'nach', text: `${TB.market(t.idx)} ${t.dir === 'long' ? 'Long' : 'Short'}, Ergebnis ${t.net == null ? 'unbekannt' : V.usd(t.net)}: ${[r.title + '.', r.seen, r.next].filter(Boolean).join(' ')}` }));
    const kept = last && RULES[last] ? { rule: last, ...count(last, list, breaks, marks) } : null;
    if (kept) facts.push({ id: 'letzteregel', label: 'Regel dieser Woche', text: `${RULES[last].text} ${said(kept)}`, level: 'fakt' });
    return { week: w, n: week.n, facts, kept };
  }

  /** Welche Woche ist dran? Die letzte abgeschlossene mit genug Trades und ohne Bericht. Ältere werden übersprungen, sie würden nichts mehr ändern. */
  function due(all, now, reports) {
    const w = TB.addDays(weekOf(now), -7);
    return reports[w] || of(all, w).filter(t => !TB.isOpen(t) && t.net != null).length < MIN_N ? null : w;
  }
  /** Die zuletzt vergebene Regel vor oder in der Woche w und ab wann sie gilt: ab dem Montag nach ihrem Bericht, bis ein neuer kommt. */
  function ruleFor(reports, w) { const k = Object.keys(reports).filter(x => x < w && reports[x].rule).sort().pop(); return k ? reports[k].rule : null; }

  /** Prüft die Antwort der KI: Regel aus der Liste, Aussage und Begründung nur mit belegten Zahlen. Sonst null. */
  function check(answer, facts) {
    if (!answer || !RULES[answer.rule]) return null;
    const { findings } = V.check({ findings: [{ title: answer.title, text: answer.text, tip: answer.why, facts: answer.facts }] }, facts);
    return findings.length ? { title: answer.title, text: answer.text, why: answer.why, facts: findings[0].facts, rule: answer.rule } : null;
  }

  TB.bericht = { RULES, MIN_N, count, said, read, due, ruleFor, check, weekOf };
  if (typeof module !== 'undefined') module.exports = TB.bericht;
})(typeof window !== 'undefined' ? window : globalThis);
