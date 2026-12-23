// Verhalten beim Handeln, gerechnet aus abgeschlossenen Trades. Alle Zahlen entstehen hier; die KI bekommt nur diese Zusammenfassung und darf keine eigenen Zahlen nennen.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js');
  // Eigene Annahmen: kleinste Gruppe für einen Vergleich, „kurz danach“ und „deutlich größer“
  const MIN_N = 10, SOON = 15, BIGGER = 1.25, SURE = 3, V = 2, NOTES = 30, NOTE = 300; // V steigt, wenn neue Fakten dazukommen, dann wertet der PC einmal neu aus. // SURE: Bei rund einem Dutzend Vergleichen gilt ein Unterschied erst ab drei Standardfehlern als deutlich
  const nf = (v, d = 0) => Math.abs(v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const usd = v => `${v < 0 && Math.round(-v) ? '−' : ''}${nf(Math.round(Math.abs(v)))} $`, pc = v => `${nf(v * 100)} %`, num = v => nf(v, 1);
  const median = l => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  const nets = l => l.map(t => t.net), vari = l => { const m = TB.mean(l); return TB.sum(l.map(x => (x - m) ** 2)) / (l.length - 1); };
  const group = l => `${l.length} ${l.length === 1 ? 'Trade' : 'Trades'}, im Schnitt ${usd(TB.mean(nets(l)))}, ${pc(l.filter(t => t.net > 0).length / l.length)} im Gewinn`;

  /** Unterschied der mittleren Ergebnisse zweier Gruppen mit 95-%-Spanne. */
  function compare(a, b) {
    const x = nets(a), y = nets(b), d = TB.mean(x) - TB.mean(y), va = vari(x) / x.length, vb = vari(y) / y.length, se = Math.sqrt(va + vb);
    const df = se ? (va + vb) ** 2 / (va ** 2 / (x.length - 1) + vb ** 2 / (y.length - 1)) : 1, e = TB.t95(Math.max(1, Math.floor(df))) * se;
    return { d, lo: d - e, hi: d + e, level: Math.abs(d) > Math.max(SURE * se, e) ? 'klar' : Math.abs(d) > e ? 'moeglich' : 'offen' };
  }

  /** Zu jedem Trade der, der am selben Tag direkt davor zu Ende ging, sonst null. */
  function before(trades) {
    const byDay = {}; trades.forEach(t => (byDay[TB.dayOf(t.entryTs)] ||= []).push(t));
    return new Map(trades.map(t => [t, byDay[TB.dayOf(t.entryTs)].filter(x => x !== t && x.exitTs != null && x.exitTs <= t.entryTs).sort((a, b) => b.exitTs - a.exitTs)[0] || null]));
  }
  /** Fakten über die Trades: { n, legs, from, to, facts: [{ id, label, text, level }] }. level: fakt (gezählt), notiz (Marcos Worte), klar, moeglich oder offen (Vergleich). legs zählt die einzelnen Positionen.
      rules sind die eingestellten Grenzen, breaks die Regelbrüche je Trade, marks die Bewertungen, noteOf liefert Notiz und Schlagworte eines Trades. */
  function read(trades, { rules, breaks, noteOf, marks } = {}) {
    const all = trades.filter(t => !TB.isOpen(t) && t.net != null).sort((a, b) => a.entryTs - b.entryTs), facts = [];
    if (!all.length) return { n: 0, legs: 0, from: null, to: null, facts };
    const put = (id, label, text, level = 'fakt') => facts.push({ id, label, text, level });
    const versus = (id, label, a, an, b, bn) => {
      if (a.length < MIN_N || b.length < MIN_N) return a.length && put(id, label, `${an}: ${a.length} Trades. ${bn}: ${b.length} Trades. Für einen Vergleich sind das zu wenige.`, 'offen');
      const c = compare(a, b);
      put(id, label, `${an}: ${group(a)}. ${bn}: ${group(b)}. Unterschied ${usd(c.d)} je Trade, mögliche Spanne ${usd(c.lo)} bis ${usd(c.hi)}.`, c.level);
    };
    const split = (f, l = all) => [l.filter(f), l.filter(t => !f(t))], day = t => TB.dayOf(t.entryTs), byDay = {};
    all.forEach(t => (byDay[day(t)] ||= []).push(t));
    const wins = all.filter(t => t.net > 0), losses = all.filter(t => t.net < 0), days = Object.values(byDay), dayNets = days.map(l => TB.sum(nets(l)));

    const legs = TB.sum(all.map(t => (t.legs || [t]).length));
    put('gesamt', 'Ergebnis', `${group(all)}, zusammen ${usd(TB.sum(nets(all)))}.${legs > all.length ? ` Sie bestehen aus ${legs} einzelnen Positionen.` : ''}`);
    if (rules) {
      const over = dayNets.filter(x => -x > rules.maxLoss), on = (...k) => all.filter(t => ((breaks || {})[t.id] || []).some(b => k.includes(b))), past = on('tooMany', 'afterStop', 'afterLoss'), known = all.filter(t => t.risk != null), deep = losses.filter(t => -t.net > rules.maxRisk);
      put('grenzen', 'Deine eingestellten Grenzen', `Höchstens ${rules.maxTrades} Trades am Tag. Schluss bei ${usd(rules.maxLoss)} Tagesverlust oder ${rules.maxStops} Stop-Losses. Höchstens ${usd(rules.maxRisk)} Risiko je Trade.`);
      put('grenze_tag', 'An deinen heutigen Tagesgrenzen gemessen', `An ${over.length} von ${days.length} Tagen war der Verlust größer als ${usd(rules.maxLoss)}${over.length ? `, zusammen ${usd(TB.sum(over))}` : ''}. Nach dem Erreichen einer Tagesgrenze kamen noch ${past.length} Trades${past.length ? `, sie ergaben zusammen ${usd(TB.sum(nets(past)))}` : ''}.`);
      put('grenze_trade', 'An deiner heutigen Grenze je Trade gemessen', `Geplantes Risiko über ${usd(rules.maxRisk)}: ${on('risk').length} von ${known.length} Trades mit bekanntem Risiko. Mehr als ${usd(rules.maxRisk)} verloren: ${deep.length} von ${all.length} Trades${deep.length ? `, zusammen ${usd(TB.sum(nets(deep)))}` : ''}.`);
    }
    if (wins.length && losses.length) {
      const w = TB.mean(nets(wins)), v = -TB.mean(nets(losses)), min = l => median(l.map(t => (t.exitTs - t.entryTs) / TB.MIN));
      put('groesse', 'Gewinne und Verluste', `Durchschnittlicher Gewinn ${usd(w)}, durchschnittlicher Verlust ${usd(v)}. Für eine Null bräuchte es ${pc(v / (v + w))} Gewinner, es sind ${pc(wins.length / all.length)}.`);
      put('dauer', 'Haltedauer', `Gewinner werden typisch ${nf(min(wins))} Minuten gehalten, Verlierer ${nf(min(losses))} Minuten.`);
      const five = losses.map(t => -t.net).sort((a, b) => b - a).slice(0, 5);
      if (losses.length > 10) put('ausreisser', 'Größte Verluste', `Die 5 größten Verluste machen ${pc(TB.sum(five) / TB.sum(losses.map(t => -t.net)))} aller Verluste aus, zusammen ${usd(TB.sum(five))}. Es gibt ${losses.length} Verlierer.`);
    }
    put('tage', 'Handelstage', `${days.length} Handelstage, typisch ${num(median(days.map(l => l.length)))} Trades am Tag, höchstens ${Math.max(...days.map(l => l.length))}. ${dayNets.filter(x => x > 0).length} Tage im Gewinn, ${dayNets.filter(x => x < 0).length} im Verlust. Schlechtester Tag ${usd(Math.min(...dayNets))}, bester ${usd(Math.max(...dayNets))}.`);

    const prev = before(all);
    const [after, rest] = split(t => prev.get(t) && prev.get(t).net < 0);
    versus('nachverlust', 'Nach einem Verlust am selben Tag', after, 'Direkt nach einem Verlust', rest, 'Alle anderen');
    versus('schnell', 'Schnell wieder eingestiegen', ...((a, b) => [a, `Höchstens ${SOON} Minuten nach einem Verlust`, b, 'Später nach einem Verlust'])(...split(t => t.entryTs - prev.get(t).exitTs <= SOON * TB.MIN, after)));
    const sized = after.filter(t => prev.get(t).idx === t.idx && t.size > 0 && prev.get(t).size > 0), big = sized.filter(t => t.size > BIGGER * prev.get(t).size);
    if (sized.length) put('groesser', 'Größe nach einem Verlust', `Nach ${sized.length} Verlusten ging es im selben Markt weiter, ${big.length} Mal mit einer um mehr als ein Viertel größeren Position${big.length ? `. Diese Trades ergaben zusammen ${usd(TB.sum(nets(big)))}` : ''}.`);
    const nth = t => byDay[day(t)].indexOf(t);
    versus('spaet', 'Viele Trades am Tag', ...((a, b) => [a, 'Ab dem 6. Trade des Tages', b, 'Die ersten 5'])(...split(t => nth(t) >= 5)));
    versus('richtung', 'Richtung', ...((a, b) => [a, 'Long', b, 'Short'])(...split(t => t.dir === 'long')));

    if (marks) versus('signal', 'Nach einem Signal gehandelt', ...((a, b) => [a, 'Mit Signal', b, 'Kein Signal vermerkt'])(...split(t => (marks[t.id] || {}).signal)));

    const stopped = all.filter(t => TB.stopWay(t) !== 'none'), ways = k => all.filter(t => TB.stopWay(t) === k);
    put('stop', 'Umgang mit dem Stop', `Bei ${stopped.length} von ${all.length} Trades ist ein Stop bekannt. Weiter weg gesetzt oder entfernt: ${ways('wide').length}, auf den Einstieg gezogen: ${ways('be').length}, in den Gewinn gezogen: ${ways('trail').length}.`);
    versus('ohnestop', 'Ohne bekannten Stop', ways('none'), 'Ohne bekannten Stop', stopped, 'Mit Stop');
    versus('weit', 'Stop weiter weg gesetzt', ways('wide'), 'Stop weiter weg gesetzt', stopped.filter(t => TB.stopWay(t) !== 'wide'), 'Andere mit Stop');
    const seen = wins.filter(t => t.mfe > 0), lost = losses.filter(t => t.mfe != null && t.mfe >= -t.net);
    if (seen.length >= MIN_N) put('ausstieg', 'Ausstieg', `Bei ${seen.length} Gewinnern blieben am Ende ${pc(TB.sum(nets(seen)) / TB.sum(seen.map(t => t.mfe)))} des höchsten Zwischengewinns übrig. ${lost.length} Verlierer lagen zwischendurch mindestens so weit im Gewinn, wie sie am Ende verloren haben.`);

    const idxs = [...new Set(all.map(t => t.idx))].map(i => [i, all.filter(t => t.idx === i)]).sort((a, b) => b[1].length - a[1].length);
    for (const [i, l] of idxs) if (l.length >= MIN_N && idxs.length > 1) versus(`markt_${i}`, `Markt ${TB.market(i)}`, l, TB.market(i), all.filter(t => t.idx !== i), 'Andere Märkte');
    // Tageszeit in Dubai, in vier festen Abschnitten
    for (const [k, from, to] of [['nacht', 0, 6], ['vormittag', 6, 12], ['nachmittag', 12, 18], ['abend', 18, 24]]) {
      const [a, b] = split(t => { const h = TB.parts(t.entryTs, TB.DUBAI).h; return h >= from && h < to; });
      if (a.length >= MIN_N) versus(`zeit_${k}`, `Einstieg ${from} bis ${to} Uhr Dubai`, a, `${from} bis ${to} Uhr`, b, 'Andere Zeiten');
    }
    if (noteOf) {
      const said = all.map(t => [t, noteOf(t)]), tags = [...new Set(said.flatMap(([, n]) => n.tags))];
      tags.forEach((g, i) => {
        const a = said.filter(([, n]) => n.tags.includes(g)).map(([t]) => t), b = all.filter(t => !a.includes(t)), label = `Schlagwort „${g}“`;
        if (a.length >= MIN_N && b.length >= MIN_N) versus('schlagwort_' + i, label, a, `Mit „${g}“`, b, 'Ohne'); else put('schlagwort_' + i, label, `${group(a)}. Für einen Vergleich reicht die Zahl nicht.`);
      });
      [...new Set(said.flatMap(([, n]) => n.why || []))].forEach((g, i) => {
        const a = said.filter(([, n]) => (n.why || []).includes(g)).map(([t]) => t), b = all.filter(t => !a.includes(t)), label = `Ausstieg, Grund „${g}“`;
        if (a.length >= MIN_N && b.length >= MIN_N) versus('grund_' + i, label, a, `Mit „${g}“`, b, 'Ohne'); else put('grund_' + i, label, `${group(a)}. Für einen Vergleich reicht die Zahl nicht.`);
      });
      said.filter(([, n]) => n.text.trim()).slice(-NOTES).forEach(([t, n], i) => { const s = n.text.trim().replace(/\s+/g, ' '); put('notiz_' + i, `Notiz vom ${day(t).split('-').reverse().join('.')}`, `${TB.market(t.idx)} ${t.dir === 'long' ? 'Long' : 'Short'}, Ergebnis ${usd(t.net)}: „${s.length > NOTE ? s.slice(0, NOTE) + ' …' : s}“`, 'notiz'); });
    }
    return { n: all.length, legs, from: day(all[0]), to: day(all[all.length - 1]), facts };
  }

  /** Zahlen in einem Text, einheitlich geschrieben: „1.250 $“ und „1250“ sind dieselbe. */
  const numbers = s => (String(s).match(/\d+(?:\.\d{3}(?!\d))*(?:,\d+)?/g) || []).map(x => x.replace(/\./g, '').replace(/,0+$/, ''));
  /** Prüft die Antwort der KI. Eine Aussage zählt nur, wenn sie sich auf vorhandene Fakten beruft, nicht nur auf offene, und jede genannte Zahl dort steht. */
  function check(answer, facts) {
    const list = answer && Array.isArray(answer.findings) ? answer.findings : [], ok = [], by = Object.fromEntries(facts.map(f => [f.id, f]));
    for (const f of list) {
      const ids = [...new Set(Array.isArray(f.facts) ? f.facts : [])], have = new Set(ids.flatMap(i => (by[i] ? numbers(by[i].text + ' ' + by[i].label) : []))), said = [f.title, f.text, f.tip];
      if (ids.length && ids.every(i => by[i]) && ids.some(i => !['offen', 'nach'].includes(by[i].level)) && said.every(x => typeof x === 'string' && x.trim()) && numbers(said.join(' ')).every(n => have.has(n))) ok.push({ title: f.title, text: f.text, tip: f.tip, facts: ids });
    }
    return { findings: ok, dropped: list.length - ok.length };
  }

  TB.verhalten = { read, before, usd, compare, check, numbers, MIN_N, V };
  if (typeof module !== 'undefined') module.exports = TB.verhalten;
})(typeof window !== 'undefined' ? window : globalThis);
