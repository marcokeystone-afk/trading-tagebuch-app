// Nachbereitung eines einzelnen Trades: Gründe für den Ausstieg, Fakten für die KI und Prüfung ihrer Antwort. Rechnen tut das Programm.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), V = root.TB.verhalten || require('./verhalten.js');
  // Von Marco am 23.12.2026: Bei einem Ausstieg von Hand fragt das Tagebuch nach dem Grund, mehrere sind möglich
  const WHYS = ['Wenig Volumen', 'Trade lief nicht an', 'Auf Break-Even raus', 'Take-Profit erreicht', 'Stop-Loss erreicht', 'Stop auf Einstieg', 'News stehen an', 'Gewinn gesichert', 'Risiko begrenzt', 'Setup nicht mehr gültig', 'Bauchgefühl'];
  /** Ausstiege, deren Grund das Tagebuch selbst kennt. */
  const KNOWN = { stop: 'Stop-Loss erreicht', trail: 'Nachgezogener Stop erreicht', target: 'Take-Profit erreicht', closeout: 'Von Capital.com geschlossen' };
  const stopped = l => !TB.isOpen(l) && (l.exitReason === 'stop' || l.exitReason === 'trail');
  /** Lag der Stop dieser Position zuletzt am Einstieg? Der Puffer beim Break-Even gehört noch dazu. */
  const atEntry = l => { const v = TB.stopsOf(l); return TB.evened(l) && (l.exitReason === 'stop' || (l.dir === 'long' ? 1 : -1) * (v[v.length - 1].level - l.entry) <= Math.max(Math.abs(l.entry - (l.stop ?? l.entry)) * 0.25, l.entry * 0.0002)); };
  /** Gründe, die das Tagebuch auf der Frage vorauswählt, weil Capital.com sie für einzelne Positionen nennt. Er kann sie abwählen. */
  const found = t => [...new Set((t.legs || [t]).filter(l => !TB.isOpen(l)).map(l => (l.exitReason === 'target' ? KNOWN.target : !stopped(l) ? '' : atEntry(l) ? 'Stop auf Einstieg' : l.exitReason === 'stop' ? KNOWN.stop : '')).filter(Boolean))];
  /** Der erkannte Grund als Satz oder ''. Lag der Stop zuletzt am Einstieg, heißt er auch so, selbst wenn Kosten ein kleines Minus ergeben. */
  function known(t) {
    const hit = (t.legs || [t]).filter(stopped);
    return (t.exitReason === 'stop' || t.exitReason === 'trail') && hit.length && hit.every(atEntry) ? 'Stop auf Einstieg erreicht' : KNOWN[t.exitReason] || '';
  }
  const NAMES = { ein: 'Einstieg', auf: 'Aufstocken', ab: 'Reduzieren', aus: 'Ausstieg' }, MAX_PICS = 8; // Ein Bild kostet höchstens etwa 0,02 $
  /** Wie oft von Hand geschlossen wurde, auch nur ein Teil. Bei Teilen nennt Capital.com keinen Grund, sie gelten als von Hand. */
  const hands = t => TB.sum((t.legs || [t]).map(l => (TB.isOpen(l) ? (l.exits || []).length : Math.max(0, (l.exits || []).length - 1) + (KNOWN[l.exitReason] ? 0 : 1))));
  const asks = t => hands(t) > 0;
  /** Fehlt noch ein Grund? note.outs hält fest, für wie viele Ausstiege von Hand die Antwort gilt. */
  const missing = (t, n) => asks(t) && (n.exit === undefined || (n.outs ?? 0) < hands(t));

  const two = n => String(n).padStart(2, '0'), nf = (v, d = 0) => Math.abs(v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const P = v => (v == null ? 'unbekannt' : v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 2 })), R = v => `${v < 0 && Math.round(-v * 100) ? '−' : ''}${nf(v, 2)} R`;
  const clock = ts => { const p = TB.parts(ts, TB.DUBAI); return `${two(p.h)}:${two(p.m)}`; }, date = ts => TB.dayOf(ts).split('-').reverse().join('.'), way = d => ({ long: 'aufwärts', short: 'abwärts' }[d] || 'unklar'), flat = s => String(s || '').trim().replace(/\s+/g, ' ');
  const STOP = { wide: 'Der Stop wurde weiter weg gesetzt oder entfernt.', trail: 'Der Stop wurde in den Gewinn gezogen.', be: 'Der Stop wurde auf den Einstieg gezogen.', tight: 'Der Stop wurde näher herangezogen.', same: 'Der Stop blieb unverändert.', none: 'Es ist kein Stop bekannt.' };
  const ASKED = { breakout: 'Ausbruch da', trend: 'Trend passt', zone: 'Kurs in einer Zone', level: 'Kurs am Support oder an der Resistance', sweep: 'Fehlausbruch gesehen', retest: 'Level gebrochen und gehalten', neck: 'Nackenlinie gebrochen', shoulder: 'Rechte Schulter steht', confirm: 'Wende bestätigt', stop: 'Stop festgelegt' };

  /** Bilder für die KI in zeitlicher Reihenfolge, mit Uhrzeit beschriftet: [{ id, label }]. Sind es zu viele, zählen die ersten und die letzten. list: [[id, { ts, art }]] */
  function pics(list) {
    const l = [...list].sort((a, b) => a[1].ts - b[1].ts), half = MAX_PICS / 2, some = l.length > MAX_PICS ? [...l.slice(0, half), ...l.slice(-half)] : l;
    return some.map(([id, p], i) => ({ id, label: `Bild ${i + 1} von ${some.length}${NAMES[p.art] ? `, von ihm als ${NAMES[p.art]} bezeichnet` : ''}, angehängt am ${date(p.ts)} um ${clock(p.ts)} Uhr` }));
  }

  /** Daytrade, Swing oder überführt, mit Uhrzeit. */
  function heldAs(m) {
    const VS = TB.vorschlag, l = VS ? VS.turns(m.turn) : []; if (!VS || !VS.HOLD[m.hold]) return '';
    return l.length ? `Als ${VS.HOLD[l[0].from]} eröffnet, ${l.map(x => `${x.ts ? `am ${date(x.ts)} um ${clock(x.ts)} Uhr ` : ''}zum ${VS.HOLD[x.to]} überführt`).join(', ')}` : `Gedacht als ${VS.HOLD[m.hold]}`;
  }

  /** Fakten zu einem abgeschlossenen Trade: [{ id, label, text, level }]. x: { mark, note, breaks, rules, lage, exits, day (Trades desselben Tages), check (bestätigter Check davor), events (Termine) }. Was fehlt, bleibt weg. */
  function facts(t, x) {
    const out = [], put = (id, label, text, level = 'fakt') => text && out.push({ id, label, text, level }), m = x.mark || {}, n = x.note || { text: '', tags: [] }, r = x.rules, f = x.lage, legs = t.legs || [t], long = t.dir === 'long';
    put('trade', 'Trade', `${TB.market(t.idx)} ${long ? 'Long' : 'Short'} am ${date(t.entryTs)}. Einstieg ${clock(t.entryTs)} Uhr zu ${P(t.entry)}, Ausstieg ${TB.dayOf(t.exitTs) === TB.dayOf(t.entryTs) ? '' : `am ${date(t.exitTs)} `}${clock(t.exitTs)} Uhr zu ${P(t.exit)}, ${nf((t.exitTs - t.entryTs) / TB.MIN)} Minuten gehalten.${legs.length > 1 ? ` Er besteht aus ${legs.length} Positionen, die Kurse sind der Schnitt.` : ''}`);
    put('ergebnis', 'Ergebnis', [t.net == null ? 'Das Ergebnis ist nicht bekannt' : `Ergebnis ${V.usd(t.net)}`, t.risk != null ? `Risiko ${V.usd(t.risk)}` : 'Das Risiko ist nicht bekannt', TB.rOf(t) != null ? `das sind ${R(TB.rOf(t))}` : '', t.mfe != null ? `zwischendurch höchstens ${V.usd(t.mfe)} im Gewinn` : '', t.mae != null ? `zwischendurch höchstens ${V.usd(Math.abs(t.mae))} im Minus` : ''].filter(Boolean).join(', ') + '.');
    put('stop', 'Umgang mit dem Stop', `${t.stop == null ? '' : `Geplanter Stop bei ${P(t.stop)}. `}${STOP[TB.stopWay(t)]}${TB.partial(t) ? ' Ein Teil wurde vorher mit Gewinn geschlossen.' : ''}`);
    const KIND = { in: 'Einstieg', part: 'Teilausstieg', out: 'Ausstieg', stop: 'Stop', target: 'Ziel' };
    put('verlauf', 'Verlauf nach Uhrzeit', TB.steps(t).slice(0, 30).map(e => `${clock(e.ts)} ${KIND[e.kind]} ${e.level == null ? 'entfernt' : P(e.level)}`).join(', ') + '.');
    const own = (n.why || []).length || flat(n.exit), auto = known(t);
    if (!asks(t) && !own) put('ausstieg', 'Grund für den Ausstieg', `${auto}, vom Tagebuch erkannt.`);
    else put('ausstieg', 'Grund für den Ausstieg', `${auto ? `${auto}, vom Tagebuch erkannt.${asks(t) ? ' Einen Teil hat er vorher von Hand geschlossen.' : ''}` : 'Er hat von Hand geschlossen.'}${(n.why || []).length ? ` Seine Gründe: ${n.why.join(', ')}.` : ''}${flat(n.exit) ? ` Dazu schrieb er: „${flat(n.exit).slice(0, 1500)}“` : ''}${own ? '' : ' Einen Grund hat er nicht genannt.'}`, 'notiz');
    put('bewertung', 'Seine Bewertung', [{ desk: 'Am Desk gehandelt', away: 'Unterwegs gehandelt', phone: 'Am iPhone gehandelt' }[m.place], { plan: 'Nach Plan', broken: 'Regel gebrochen' }[m.plan], m.setup ? `Einstiegsart: ${TB.ENTRIES[m.setup]}${m.form && TB.lage ? `, ${TB.lage.FORMS[m.form]}` : ''}` : '', m.signal ? 'Nach einem Signal gehandelt' : '', heldAs(m)].filter(Boolean).map(s => s + '.').join(' '), 'notiz');
    put('regeln', 'Regeln', (x.breaks || []).length ? `Verletzt: ${x.breaks.map(b => TB.BREAKS[b]).join(', ')}.` : 'Alle Regeln eingehalten.');
    if (r) put('grenzen', 'Deine eingestellten Grenzen', `Höchstens ${r.maxTrades} Trades am Tag. Schluss bei ${V.usd(r.maxLoss)} Tagesverlust oder ${r.maxStops} Stop-Losses. Höchstens ${V.usd(r.maxRisk)} Risiko je Trade.`);
    const day = (x.day || []).filter(o => TB.dayOf(o.entryTs) === TB.dayOf(t.entryTs)).sort((a, b) => a.entryTs - b.entryTs), nth = day.findIndex(o => o.id === t.id), prev = day.filter(o => o.id !== t.id && o.exitTs != null && o.exitTs <= t.entryTs && o.net != null).sort((a, b) => b.exitTs - a.exitTs)[0];
    if (nth >= 0) put('tag', 'An diesem Tag', `Es war Trade ${nth + 1} des Tages.${prev ? ` Der Trade davor, ${TB.market(prev.idx)} ${prev.dir === 'long' ? 'Long' : 'Short'}, endete ${nf((t.entryTs - prev.exitTs) / TB.MIN)} Minuten vorher mit ${V.usd(prev.net)}.` : ''}`);
    if (f) {
      const zone = f.zone === undefined ? '' : f.zone ? `Einstieg an einer Zone von ${P(f.zone.lo)} bis ${P(f.zone.hi)}, ${TB.SEEN[TB.seenOf(f)].replace('Zone ', '')}.` : 'Einstieg nicht an einer Zone.', seen = [['sweep', 'Fehlausbruch'], ['retest', 'Rücktest'], ['pattern', 'Chartmuster'], ['turn', 'Wende']].filter(([k]) => f[k] && t.entryTs - f[k].ts <= 4 * 60 * TB.MIN).map(([k, l]) => `${l} ${way(f[k].dir)} um ${clock(f[k].ts)} Uhr`);
      put('lage', 'Marktlage beim Einstieg', `Trend auf 1 Stunde ${way(f.h1)}, auf 4 Stunden ${way(f.h4)}: ${TB.TREND[TB.trendOf(f, t.dir)]}. ${f.asia ? `Asia-Range ${P(f.asia.lo)} bis ${P(f.asia.hi)}, Kurs dazu: ${TB.PLACE[TB.placeOf(f)]}.` : ''} ${zone}${f.spot == null ? '' : ` In der 4-Stunden-Spanne: ${TB.SPOT[TB.spotOf(f)]}.`}${f.prev ? ` Vortag ${P(f.prev.lo)} bis ${P(f.prev.hi)}.` : ''}${seen.length ? ` Davor: ${seen.join(', ')}.` : ''}`.replace(/\s+/g, ' ').trim());
    }
    const near = (x.events || []).filter(e => !e.not.includes(t.idx) && e.ts > t.entryTs - 30 * TB.MIN && e.ts <= t.exitTs + 4 * 60 * TB.MIN);
    put('termine', 'Wirtschaftstermine', near.length ? near.map(e => `${e.title} um ${clock(e.ts)} Uhr, ${e.ts < t.entryTs ? 'kurz vor dem Einstieg' : e.ts <= t.exitTs ? 'während des Trades' : `${nf((e.ts - t.exitTs) / TB.MIN)} Minuten nach dem Ausstieg`}`).join('. ') + '.' : 'In der Terminliste stand rund um diesen Trade nichts Wichtiges.');
    const c = x.check;
    if (c) { const said = Object.keys(ASKED).filter(k => c[k] === true || c[k] === false).map(k => `${ASKED[k]}: ${c[k] ? 'ja' : 'nein'}`); put('check', 'Check vor dem Trade', `Er hat vorher den Check gemacht${c.setup ? `, geplant war ${TB.ENTRIES[c.setup]}` : ''}, mit ${V.usd(c.risk)} Risiko.${said.length ? ` ${said.join(', ')}.` : ''}${c.verdict === 'no' ? ' Der Check riet ab.' : ''}`); }
    const e = x.exits;
    if (e && e.r && e.r.own != null) put('ausstiege', 'Nachgerechnete andere Ausstiege', `${Object.entries(e.r).filter(([, v]) => v != null).map(([k, v]) => `${TB.ausstieg ? TB.ausstieg.NAMES[k] : k}: ${R(v)}`).join('. ')}. Das kennt den späteren Kurs, beim Ausstieg konnte er es nicht wissen.`);
    if (flat(n.text)) put('notiz', 'Seine Notiz', `„${flat(n.text).slice(0, 3000)}“`, 'notiz');
    if ((n.tags || []).length) put('schlagworte', 'Seine Schlagworte', `${n.tags.join(', ')}.`, 'notiz');
    return out;
  }

  /** Woran eine Nachbereitung hängt. Ändert sich etwas davon, ist sie nicht mehr auf dem neuesten Stand. */
  function key(mark, note, pics, tones) {
    const m = mark || {}, n = note || {}, s = JSON.stringify([m.place, m.plan, m.setup, m.form, m.signal, n.text || '', n.tags || [], n.why || [], n.exit || '', [...pics].sort(), [...tones].sort(), ...(m.turn ? [m.turn] : [])].map(v => v ?? null)); // Nur mit Überführung, sonst gälten alle alten Nachbereitungen als überholt
    let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36);
  }

  const DAYS = 7, QUIET = TB.MIN, AFTER = 5 * TB.MIN; // Eigene Annahmen: so alt darf ein Trade sein, und so lange wartet das Tagebuch, falls noch etwas dazukommt
  /** Worauf die Nachbereitung wartet: exit (Grund fehlt), rate (Bewertung), note (Notiz), tone (Aufnahme wird Text), old, soon oder ready. Von Hand geht sie immer. x: { mark, note, tones, changed (letzte Eingabe) } */
  function stage(t, x, now) {
    const m = x.mark || {}, n = x.note || {}, ask = asks(t), said = flat(n.text) || (n.tags || []).length || (n.why || []).length || flat(n.exit) || x.tones.length;
    if (now - t.exitTs > DAYS * TB.DAY) return 'old';
    if (missing(t, n)) return 'exit';
    if (!m.place || !m.plan) return 'rate';
    if (!ask && !said) return 'note';
    if (x.tones.some(o => o.said === undefined)) return 'tone';
    return now - (x.changed || 0) < QUIET || (KNOWN[t.exitReason] && now - t.exitTs < AFTER) ? 'soon' : 'ready';
  }

  /** Prüft die Antwort: Ein Satz mit einer Zahl, die nicht in den Fakten steht, fällt weg. Bleibt kein Inhalt, ist die Antwort ungültig (null). */
  function check(answer, list) {
    if (!answer || ['title', 'good', 'seen', 'next'].some(k => typeof answer[k] !== 'string')) return null;
    const have = new Set(list.flatMap(f => V.numbers(`${f.label} ${f.text}`))), ok = s => V.numbers(s).every(v => have.has(v));
    const clean = s => (flat(s).match(/[^.!?…]+(?:[.!?…]+(?!\s|$)[^.!?…]+)*[.!?…]*/g) || []).map(v => v.trim()).filter(v => v && ok(v)).join(' '), out = { title: ok(answer.title) ? flat(answer.title).slice(0, 120) : '', good: clean(answer.good), seen: clean(answer.seen), next: clean(answer.next) };
    if (!out.good && !out.seen) return null;
    out.title ||= 'Deine Nachbereitung'; return out;
  }

  TB.nach = { WHYS, KNOWN, known, found, MAX_PICS, pics, asks, hands, missing, facts, key, stage, check };
  if (typeof module !== 'undefined') module.exports = TB.nach;
})(typeof window !== 'undefined' ? window : globalThis);
