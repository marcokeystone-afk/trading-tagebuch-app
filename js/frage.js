// Fragen an den Assistenten: Fakten über alle Zeiträume und die letzten Trades. Rechnen tut das Programm, die KI wählt aus und formuliert.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), V = root.TB.verhalten || require('./verhalten.js');
  const LAST = 40, TALK = 3; // So viele Trades einzeln und so viele frühere Fragen gehen mit
  const STOP = { wide: 'Stop weiter weg gesetzt oder entfernt', trail: 'Stop in den Gewinn gezogen', be: 'Stop auf den Einstieg gezogen', tight: 'Stop näher herangezogen', same: 'Stop unverändert', none: 'kein Stop bekannt' };
  const two = n => String(n).padStart(2, '0'), date = d => d.split('-').reverse().join('.');

  /** x: { rules, breaks, noteOf } wie in verhalten.js, dazu marks mit dem Ort, rule: die Regel dieser Woche in Worten oder null, events: Fakten zu früheren Terminen (frueher.js). */
  function facts(trades, now, x) {
    const done = trades.filter(t => !TB.isOpen(t) && t.net != null).sort((a, b) => a.entryTs - b.entryTs), out = [], day = t => TB.dayOf(t.entryTs), today = TB.dayOf(now), week = TB.monday(today), before = TB.addDays(week, -7);
    out.push({ id: 'jetzt', label: 'Heute', text: `Heute ist der ${date(today)}. Die Woche begann am ${date(week)}. Uhrzeiten gelten für Dubai.`, level: 'fakt' });
    const span = (k, name, l) => { for (const f of V.read(l, k === 'alle' ? x : { rules: x.rules, breaks: x.breaks }).facts) if (k === 'alle' ? f.level !== 'notiz' : f.id !== 'grenzen' && f.level === 'fakt') out.push({ ...f, id: `${k}_${f.id}`, label: `${name}: ${f.label}` }); };
    span('alle', 'Alle Trades', done);
    span('heute', 'Heute', done.filter(t => day(t) === today));
    span('woche', 'Diese Woche', done.filter(t => day(t) >= week));
    span('vorwoche', 'Letzte Woche', done.filter(t => day(t) >= before && day(t) < week));
    if (x.rule) out.push({ id: 'regel', label: 'Seine Regel diese Woche', text: x.rule, level: 'fakt' });
    out.push(...(x.events || []));
    done.slice(-LAST).forEach((t, i) => {
      const p = TB.parts(t.entryTs, TB.DUBAI), n = x.noteOf ? x.noteOf(t) : { text: '', tags: [] }, b = (x.breaks[t.id] || []).map(k => TB.BREAKS[k]), said = n.text.trim().replace(/\s+/g, ' ').slice(0, 300);
      out.push({ id: `trade_${i + 1}`, label: `Trade vom ${date(day(t))}`, level: 'fakt', text: [`${TB.market(t.idx)} ${t.dir === 'long' ? 'Long' : 'Short'}, Einstieg ${two(p.h)}:${two(p.m)} Uhr, ${Math.round((t.exitTs - t.entryTs) / TB.MIN)} Minuten gehalten, Ergebnis ${V.usd(t.net)}`, t.risk != null ? `Risiko ${V.usd(t.risk)}` : '', STOP[TB.stopWay(t)], { desk: 'Am Desk gehandelt', away: 'Unterwegs gehandelt', phone: 'Am iPhone gehandelt' }[((x.marks || {})[t.id] || {}).place] || '', ((x.marks || {})[t.id] || {}).signal ? 'Nach einem Signal gehandelt' : '', TB.vorschlag ? TB.vorschlag.KINDS[TB.vorschlag.kindOf((x.marks || {})[t.id])] || '' : '', b.length ? `Regelbrüche: ${b.join(', ')}` : '', n.tags.length ? `Schlagworte: ${n.tags.join(', ')}` : '', (n.why || []).length || (n.exit || '').trim() ? `Grund für den Ausstieg: ${[...(n.why || []), (n.exit || '').trim().replace(/\s+/g, ' ').slice(0, 300)].filter(Boolean).join(', ')}` : '', said ? `Notiz: „${said}“` : ''].filter(Boolean).join('. ') + '.' });
    });
    return out;
  }

  /** Was an die KI geht. talk: frühere Fragen mit Antwort, die neueste zuletzt. */
  const ask = (q, talk, list) => ({ frage: q, verlauf: talk.slice(-TALK).map(t => ({ frage: t.q, antwort: t.a })), fakten: list });

  /** Prüft die Antwort: Jede Zahl muss in einem Fakt oder in der Frage stehen. Fehlt ein Beleg in der Liste der KI, kommt er dazu. Sonst null. */
  function check(answer, list, q) {
    if (!answer || typeof answer.answer !== 'string' || !answer.answer.trim() || !Array.isArray(answer.facts)) return null;
    const by = Object.fromEntries(list.map(f => [f.id, f])), ids = [...new Set(answer.facts)].filter(i => by[i]), nums = f => V.numbers(f.text + ' ' + f.label), have = new Set([...V.numbers(q), ...ids.flatMap(i => nums(by[i]))]);
    for (const n of V.numbers(answer.answer)) if (!have.has(n)) { const f = list.find(x => nums(x).includes(n)); if (!f) return null; ids.push(f.id); nums(f).forEach(x => have.add(x)); }
    return { a: answer.answer.trim(), facts: ids.map(i => by[i]) };
  }

  TB.frage = { facts, ask, check, LAST };
  if (typeof module !== 'undefined') module.exports = TB.frage;
})(typeof window !== 'undefined' ? window : globalThis);
