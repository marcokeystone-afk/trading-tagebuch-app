// Warnungen beim Handeln, gerechnet ohne KI aus den Trades des Tages. Sie beschreiben nur, was schon geschehen ist, und halten nichts auf.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), legsOf = t => t.legs || [t];
  // Eigene Annahmen, von Marco nicht festgelegt: ab wann eine Grenze nah ist, eine Position deutlich größer und eine Folge von Trades schnell
  const NEAR = 0.75, BIGGER = 1.25, FAST = { n: 3, within: 60 * TB.MIN }, ONE = 2 * TB.MIN;
  const usd = v => `${Math.round(v).toLocaleString('de-DE')} $`, lots = v => (+v.toFixed(2)).toLocaleString('de-DE'), name = t => `${TB.market(t.idx)} ${t.dir === 'long' ? 'Long' : 'Short'}`;

  /** Alle Schritte, bei denen der Stop weiter vom Einstieg weg gesetzt oder entfernt wurde. Dieselbe Regel wie stopWay in core.js; gleiche Schritte mehrerer Positionen binnen zwei Minuten sind einer. */
  function widened(t) {
    const out = [];
    for (const l of legsOf(t)) {
      const s = l.dir === 'long' ? 1 : -1, v = TB.stopsOf(l), d = v.map(x => (x.level == null ? -Infinity : s * (x.level - l.entry)));
      if (!v.length) continue;
      const tol = Math.abs(l.entry - (l.stop ?? v[0].level ?? l.entry)) * 0.1;
      d.forEach((x, i) => { if (i && x < Math.min(...d.slice(0, i)) - tol) out.push({ ts: v[i].ts, gone: v[i].level == null }); });
    }
    return out.sort((a, b) => a.ts - b.ts).filter((x, i, l) => !i || x.ts - l[i - 1].ts > ONE);
  }

  /** Warnungen eines Tages, neueste zuerst: { key, kind, ts, title, text, trade? }. trades sind die zusammengefassten Trades, breaks kommt aus findBreaks. */
  function find(trades, day, rules, breaks, now) {
    const out = [], put = (kind, ts, title, text, t, more) => out.push({ key: [kind, t ? t.id : day, more].filter(x => x != null).join('/'), kind, ts, title, text, trade: t ? t.id : null });
    const list = trades.filter(t => TB.dayOf(t.entryTs) === day).sort((a, b) => a.entryTs - b.entryTs), last = list[list.length - 1];

    // Tagesgrenzen: Zahl der Trades, Stop-Losses, Verlust
    if (list.length >= rules.maxTrades) { const t = list[rules.maxTrades - 1]; put('limit', t.entryTs, 'Tagesgrenze erreicht', `Das war Trade ${rules.maxTrades} von ${rules.maxTrades}. Für heute ist Schluss.`, null, 'count'); }
    else if (list.length > 1 && list.length === rules.maxTrades - 1) put('near', last.entryTs, 'Tagesgrenze ist nah', `Heute ist noch 1 Trade frei, ${list.length} von ${rules.maxTrades} sind gemacht.`, null, 'count');
    const stops = list.filter(t => !TB.isOpen(t) && t.exitReason === 'stop').sort((a, b) => a.exitTs - b.exitTs);
    if (stops.length >= rules.maxStops) put('limit', stops[rules.maxStops - 1].exitTs, 'Tagesgrenze erreicht', `${stops.length === 1 ? 'Der erste Stop-Loss' : `${stops.length} Stop-Losses`} heute. Für heute ist Schluss.`, null, 'stop');
    else if (stops.length && stops.length === rules.maxStops - 1) put('near', stops[stops.length - 1].exitTs, 'Tagesgrenze ist nah', `Beim nächsten Stop-Loss ist für heute Schluss, ${stops.length} von ${rules.maxStops}.`, null, 'stop');
    const all = trades.flatMap(legsOf).filter(l => TB.dayOf(l.entryTs) === day), done = all.flatMap(l => (!TB.isOpen(l) ? (l.net == null ? [] : [l]) : l.booked == null ? [] : [{ net: l.booked, exitTs: l.exits ? l.exits[l.exits.length - 1].ts : now }])).sort((a, b) => a.exitTs - b.exitTs), open = TB.sum(all.filter(TB.isOpen).map(l => l.openNet || 0));
    let net = 0, hit = null; for (const l of done) { net += l.net; if (!hit && -net >= rules.maxLoss) hit = l; }
    if (hit) put('limit', hit.exitTs, 'Tagesgrenze erreicht', `Der Tagesverlust liegt bei ${usd(rules.maxLoss)} oder mehr. Für heute ist Schluss.`, null, 'loss');
    else if (-(net + Math.min(0, open)) >= rules.maxLoss * NEAR) put('near', open < 0 ? now : done[done.length - 1].exitTs, 'Tagesgrenze ist nah', `Heute ${usd(-(net + Math.min(0, open)))} im Minus${open < 0 ? ', offene Positionen eingerechnet' : ''}. Bei ${usd(rules.maxLoss)} ist Schluss.`, null, 'loss');
    for (const t of list) if ((breaks[t.id] || []).some(b => ['tooMany', 'afterStop', 'afterLoss'].includes(b))) put('over', t.entryTs, 'Trade nach der Tagesgrenze', `${name(t)} wurde eröffnet, obwohl für heute Schluss war.`, t);

    // Größer nach einem Verlust: verglichen mit dem letzten Trade, der vor dem Einstieg geschlossen war. Verschiedene Märkte haben verschiedene Kontrakte, dort zählt das Risiko
    for (const t of list) {
      const p = list.filter(x => x !== t && !TB.isOpen(x) && x.exitTs <= t.entryTs).sort((a, b) => b.exitTs - a.exitTs)[0];
      if (!p || !(p.net < 0)) continue;
      if (p.idx === t.idx ? t.size > p.size * BIGGER : p.risk > 0 && t.risk > p.risk * BIGGER) put('bigger', t.entryTs, 'Größer nach einem Verlust', p.idx === t.idx ? `${name(t)} mit ${lots(t.size)} Kontrakten, der Verlust-Trade davor hatte ${lots(p.size)}.` : `${name(t)} riskiert ${usd(t.risk)}, der Verlust-Trade davor ${usd(p.risk)}.`, t);
    }

    // Auch ein Trade von gestern kann heute noch offen sein
    for (const t of trades) for (const w of widened(t)) if (TB.dayOf(w.ts) === day) put('stop', w.ts, w.gone ? 'Stop entfernt' : 'Stop weiter weg gesetzt', w.gone ? `${name(t)} läuft ohne Stop.` : `Bei ${name(t)} ist das Risiko jetzt größer als vorher.`, t, w.ts);

    // Viele Trades in kurzer Zeit: einmal melden, erst nach einer ruhigeren Phase wieder
    for (let i = FAST.n - 1, quiet = -1; i < list.length; i++) {
      if (list[i].entryTs - list[i - FAST.n + 1].entryTs > FAST.within) { quiet = -1; continue; }
      if (quiet < 0) put('fast', list[i].entryTs, 'Viele Trades in kurzer Zeit', `${FAST.n} Trades in ${Math.max(1, Math.round((list[i].entryTs - list[i - FAST.n + 1].entryTs) / TB.MIN))} Minuten.`, list[i]);
      quiet = i;
    }
    return out.sort((a, b) => b.ts - a.ts);
  }

  TB.warn = { find, widened, NEAR, BIGGER, FAST };
  if (typeof module !== 'undefined') module.exports = TB.warn;
})(typeof window !== 'undefined' ? window : globalThis);
