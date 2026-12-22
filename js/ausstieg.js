// Vier Ausstiege je Trade im Vergleich: wie wirklich gehandelt, volle Größe bis zum Ziel, Teilgewinn ohne und mit Stop auf Einstand.
// Reine Auswertung neuer Trades. Einstieg, erster Stop und erstes Ziel sind in allen Fällen dieselben, nur der Ausstieg folgt einer festen Regel.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js');
  // Eigene Annahmen: Die Hälfte geht bei 1 R hinaus, bei einem näheren Ziel auf halbem Weg. Ohne eigenes Ziel gelten 2 R. Stop und Ziel zählen, wenn sie in der ersten Viertelstunde standen. Nach fünf Tagen ist Schluss.
  // Wer nach und nach einsteigt, wird ab der letzten Position nachgerechnet, wenn bis dahin nichts verkauft war und sie höchstens eine Stunde nach der ersten kam, wie in gruppe.js.
  const RULE = { half: 0.5, at: 1, target: 2, soon: 15 * TB.MIN, build: 60 * TB.MIN, days: 5 }, KINDS = ['own', 'full', 'part', 'be'], V = 1;
  const NAMES = { own: 'Wie gehandelt', full: 'Volle Größe bis zum Ziel', part: 'Teilgewinn, Stop bleibt', be: 'Teilgewinn, Stop auf Einstand' };
  const MIN_N = 30, SURE = 3, round = v => +v.toFixed(4);

  /** Womit gerechnet wird, alles in R ab dem durchschnittlichen Einstieg, oder { why }, wenn sich der Trade nicht vergleichen lässt.
      why: stop (kein Stop von Anfang an bekannt), staffel (Positionen zu weit auseinander), teil (vor der letzten Position schon verkauft), menge (Größe unklar). */
  function plan(t) {
    if (TB.isOpen(t) || t.entryTs < TB.FRESH) return null;
    const legs = t.legs || [t], s = t.dir === 'long' ? 1 : -1, size = TB.sum(legs.map(l => l.size || 0)), last = Math.max(...legs.map(l => l.entryTs));
    const outs = l => l.exits || [{ ts: l.exitTs, level: l.exit, size: l.size }];
    if (legs.some(l => l.stop == null || (l.stops && l.stops.length && l.stops[0].ts > l.entryTs + RULE.soon))) return { why: 'stop' };
    if (last - Math.min(...legs.map(l => l.entryTs)) > RULE.build) return { why: 'staffel' };
    if (legs.some(l => outs(l).some(x => x.ts < last))) return { why: 'teil' };
    if (legs.some(l => !(l.size > 0) || outs(l).some(x => x.level == null || !(x.size > 0)) || Math.abs(TB.sum(outs(l).map(x => x.size)) - l.size) > l.size * 0.001)) return { why: 'menge' };
    const mid = k => TB.sum(legs.map(l => l[k] * l.size)) / size, entry = mid('entry'), stop = mid('stop'), dist = s * (entry - stop);
    if (!(dist > 0)) return { why: 'stop' };
    const aims = legs.map(l => (l.targets || []).find(x => x.level != null && x.ts <= l.entryTs + RULE.soon)).filter(Boolean).map(x => s * (x.level - entry) / dist).filter(r => r > 0);
    const target = aims.length ? Math.max(...aims) : RULE.target, own = TB.sum(legs.flatMap(l => outs(l).map(x => s * (x.level - l.entry) * x.size))) / (dist * size);
    return { s, entry, dist, target, assumed: !aims.length, at: target > RULE.at ? RULE.at : target / 2, own, start: last, end: last + RULE.days * TB.DAY, key: [V, legs.length, size, entry, stop, target, own].map(x => +x.toFixed(6)).join() };
  }

  /** Minutenkerzen, ergänzt um 5-Minuten-Kerzen, wo die Minuten auch nach zwei Stunden fehlen. sp ist der Spread der Kerze. */
  function merge(minutes, five, spread, now) {
    const have = new Set(minutes.map(b => Math.floor(b.ts / (5 * TB.MIN))));
    const rest = five.filter(b => !have.has(Math.floor(b.ts / (5 * TB.MIN))) && now - b.ts > 120 * TB.MIN).map(b => ({ ...b, sp: spread || 0, coarse: true }));
    return [...minutes, ...rest].sort((a, b) => a.ts - b.ts);
  }

  /** Spielt einen Ausstieg durch. Kerzen in R; part ist der Anteil, der bei at hinausgeht, be zieht den Stop danach auf den Einstieg.
      Zeigt eine Kerze nicht, was zuerst kam, nimmt kind = false den schlechteren und kind = true den besseren Fall.
      Öffnet eine Kerze schon jenseits einer Marke, gilt ihr Eröffnungskurs. */
  function play(bars, { target, at }, part, be, kind) {
    let got = 0, rest = 1, stop = -1, wait = part > 0;
    const out = (r, ts) => ({ r: got + rest * r, ts, done: true }), take = r => { got += part * r; rest -= part; wait = false; if (be) stop = 0; };
    for (const { ts, o, h, l, c } of bars) {
      if (o <= stop) return out(o, ts);
      if (wait && o >= at) take(o);
      if (o >= target) return out(o, ts);
      if (!wait) {
        const up = h >= target, down = l <= stop;
        if (up && (kind || !down)) return out(target, ts);
        if (down) return out(stop, ts);
        continue;
      }
      const down = l <= stop, first = h >= at;
      if (down && !(first && kind)) return out(stop, ts);
      if (!first) continue;
      take(at);
      if (h >= target && (kind || l > stop)) return out(target, ts);
      if (c <= stop || down || (l <= stop && !kind)) return out(stop, ts); // Schließt die Kerze am Stop oder darunter, wurde er nach dem Teilgewinn sicher erreicht
    }
    return { r: null, last: bars.length ? got + rest * bars[bars.length - 1].c : null, done: false };
  }

  /** Vergleich für einen Trade: { state: 'fertig' | 'laeuft' | 'kurse', r, best, unclear, ... }. r ist der vorsichtige Wert, best der günstigste, unclear nennt die Fälle, in denen beide auseinanderliegen. */
  function compare(p, list, now) {
    const s = p.s, R = v => (v - p.entry) * s / p.dist;
    const bars = list.filter(b => b.ts >= p.start && b.ts < p.end).map(b => { const x = s > 0 ? 0 : b.sp || 0, a = R(b.h + x), z = R(b.l + x); return { ts: b.ts, o: R(b.o + x), h: Math.max(a, z), l: Math.min(a, z), c: R(b.c + x), coarse: b.coarse }; }); // Verkauft wird zum Geldkurs, eingedeckt zum Briefkurs
    const base = { v: V, key: p.key, target: round(p.target), at: round(p.at), assumed: p.assumed };
    if (!bars.length || bars[0].ts - p.start > 6 * TB.MIN) return { ...base, state: 'kurse' };
    const over = now >= p.end + 60 * TB.MIN, r = { own: round(p.own) }, best = { ...r }, unclear = []; let until = p.start, open = false, timed = false;
    for (const [k, part, be] of [['full', 0, false], ['part', RULE.half, false], ['be', RULE.half, true]]) {
      const [low, high] = [false, true].map(kind => { const x = play(bars, p, part, be, kind); if (x.done) { until = Math.max(until, x.ts); return x.r; } if (!over) { open = true; return null; } timed = true; until = bars[bars.length - 1].ts; return x.last; });
      if (low == null || high == null) continue;
      r[k] = round(Math.min(low, high)); best[k] = round(Math.max(low, high)); if (best[k] - r[k] > 1e-3) unclear.push(k);
    }
    return { ...base, state: open ? 'laeuft' : 'fertig', r, best, unclear, until, timed, coarse: bars.some(b => b.coarse && b.ts <= until) };
  }

  const level = (d, se, e) => (Math.abs(d) > Math.max(SURE * se, e) ? 2 : Math.abs(d) > e ? 1 : 0);
  /** Zusammenfassung über fertige Vergleiche: { n, unclear, assumed, coarse, rows: [{ k, mean, best, d, lo, hi, level }] }. d ist der Unterschied zum eigenen Ausstieg je Trade in R, lo und hi seine 95-%-Spanne im vorsichtigen Fall.
      level: wenig (unter 30 Trades), offen, moeglich oder klar; ein Urteil gilt nur, wenn auch der günstigste Fall dieselbe Richtung zeigt. */
  function summary(all) {
    const l = all.filter(x => x && x.state === 'fertig'), n = l.length;
    const diff = (k, from) => { const d = l.map(x => x[from][k] - x.r.own), m = TB.mean(d), se = n > 1 ? Math.sqrt(TB.sum(d.map(x => (x - m) ** 2)) / (n - 1) / n) : 0; return { d: m, se, e: n > 1 ? TB.t95(n - 1) * se : 0 }; };
    return { n, unclear: l.filter(x => x.unclear.length).length, assumed: l.filter(x => x.assumed).length, coarse: l.filter(x => x.coarse).length, timed: l.filter(x => x.timed).length,
      rows: !n ? [] : KINDS.map(k => {
        const mean = TB.mean(l.map(x => x.r[k])), best = TB.mean(l.map(x => x.best[k])); if (k === 'own') return { k, mean, best, d: null, lo: null, hi: null, level: null };
        const a = diff(k, 'r'), b = diff(k, 'best'), sure = Math.sign(a.d) === Math.sign(b.d) ? Math.min(level(a.d, a.se, a.e), level(b.d, b.se, b.e)) : 0;
        return { k, mean, best, d: a.d, lo: a.d - a.e, hi: a.d + a.e, level: n < MIN_N ? 'wenig' : ['offen', 'moeglich', 'klar'][sure] };
      }) };
  }

  TB.ausstieg = { RULE, KINDS, NAMES, MIN_N, plan, merge, play, compare, summary };
  if (typeof module !== 'undefined') module.exports = TB.ausstieg;
})(typeof window !== 'undefined' ? window : globalThis);
