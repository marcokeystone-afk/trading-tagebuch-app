// Rechenkern des Trading-Tagebuchs. Reine Funktionen ohne Oberfläche, damit PC, iPhone und Tests dieselben Zahlen liefern.
(function (root) {
  'use strict';
  const NAMES = { GOLD: 'Gold', BTCUSD: 'Bitcoin' }, market = idx => NAMES[idx] || idx; // Anzeigename zum Kürzel von Capital.com
  const DUBAI = 'Asia/Dubai', AMS = 'Europe/Amsterdam', MIN = 60000, DAY = 86400000;

  const DEFAULT_RULES = {
    maxTrades: 5,        // höchste Zahl an Trades pro Tag
    maxLoss: 2000,       // Tagesverlust in USD, ab dem Schluss ist
    maxStops: 2,         // Zahl der Stop-Losses, nach der Schluss ist
    maxRisk: 2000,       // höchstes Risiko pro Trade in USD
    staleMin: 15,        // älterer Stand vom PC: Limit gilt als nicht geprüft
  };

  // ── Zeit ──
  const fmts = {};
  function parts(ts, tz) {
    const f = fmts[tz] || (fmts[tz] = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }));
    const o = {};
    for (const p of f.formatToParts(ts)) o[p.type] = p.value;
    return { day: `${o.year}-${o.month}-${o.day}`, h: +o.hour, m: +o.minute };
  }
  const dayOf = ts => parts(ts, DUBAI).day;
  /** Ortszeit in einer Zeitzone als Zeitpunkt, Sommer- und Winterzeit inklusive. */
  function zoned(day, h, m, tz) {
    const want = Date.parse(`${day}T00:00:00Z`) + (h * 60 + m) * MIN;
    let ts = want;
    for (let i = 0; i < 3; i++) {
      const p = parts(ts, tz);
      const diff = want - (Date.parse(`${p.day}T00:00:00Z`) + (p.h * 60 + p.m) * MIN);
      if (!diff) break;
      ts += diff;
    }
    return ts;
  }
  /** Asia-Range eines Tages: 02:00 bis 06:00 Uhr Amsterdam. */
  const asiaRange = day => ({ start: zoned(day, 2, 0, AMS), end: zoned(day, 6, 0, AMS) });
  // Abschnitte des Tages in Amsterdamer Zeit, für die Hochs und Tiefs in der Marktlage
  const TIMES = { asia: [2, 6], london: [8, 11], us: [13, 16] };
  const session = ts => { const h = parts(ts, AMS).h; return Object.keys(TIMES).find(k => h >= TIMES[k][0] && h < TIMES[k][1]) || null; };
  // Handelszeit je Markt nach den echten Öffnungszeiten der Börsen, jeweils Ortszeit, von Marco am 22.12.2026.
  // DE40: Xetra. Gold: von der Eröffnung in London bis zum Schluss in New York. Was hier fehlt, etwa Bitcoin, hat keine Zeitgrenze.
  const HOURS = { DE40: [[9, 0, 'Europe/Berlin'], [17, 30, 'Europe/Berlin']], GOLD: [[8, 0, 'Europe/London'], [16, 0, 'America/New_York']] };
  /** Handelszeit eines Markts an dem Tag von ts als Zeitpunkte, null am Wochenende. undefined: ohne Zeitgrenze. */
  function hours(ts, idx) {
    if (!HOURS[idx]) return undefined;
    const [open, close] = HOURS[idx], { day } = parts(ts, open[2]);
    return weekday(day) > 4 ? null : { start: zoned(day, ...open), end: zoned(day, ...close) };
  }
  const tradable = (ts, idx) => { const h = hours(ts, idx); return h === undefined || !!h && ts >= h.start && ts < h.end; };
  const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
  const weekday = day => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7; // 0 = Montag
  const monday = day => addDays(day, -weekday(day));

  /** Marco, 22.12.2026: Ab hier werden Daten gesammelt, aus denen später ein eigenes Regelwerk entsteht. Ältere Trades wurden nicht so eröffnet und zählen dafür nicht. */
  const FRESH = zoned('2026-12-22', 0, 0, DUBAI);

  // ── Einstiegsarten, von Marco am 22.12.2026 bestätigt. Sie beschreiben einen Trade, sie erlauben oder verbieten ihn nicht. ──
  const WHERE = { desk: 'Am Desk', away: 'Unterwegs', phone: 'iPhone' };
  const ENTRIES = { break: 'Range-Ausbruch', buyzone: 'Buy Zone', sellzone: 'Sell Zone', support: 'Support', resistance: 'Resistance', sweep: 'Fehlausbruch', retest: 'Rücktest', pattern: 'Chartmuster', none: 'Keine davon', zone: 'Zone' };
  /** Zur Auswahl. „Zone“ ist seit dem 28.12.2026 durch Buy Zone und Sell Zone ersetzt und bleibt nur an Trades stehen, die es schon tragen. */
  const entries = cur => Object.entries(ENTRIES).filter(([k]) => k !== 'zone' || cur === 'zone');
  /** Was der Check je Einstiegsart fragt. */
  const ASK = { break: ['breakout', 'stop'], buyzone: ['trend', 'zone', 'confirm', 'stop'], sellzone: ['trend', 'zone', 'confirm', 'stop'], support: ['level', 'confirm', 'stop'], resistance: ['level', 'confirm', 'stop'], sweep: ['sweep', 'confirm', 'stop'], retest: ['retest', 'confirm', 'stop'], pattern: ['neck', 'stop'], none: [] };
  const early = form => /Early$/.test(form || ''); // Schulter-Kopf-Schulter schon an der rechten Schulter, von Marco am 22.12.2026 erlaubt
  const asks = (setup, form) => (setup === 'pattern' && early(form) ? ['shoulder', 'confirm', 'stop'] : ASK[setup] || []);
  const TIMED = ['buyzone', 'sellzone', 'support', 'resistance', 'sweep', 'retest']; // hier zählt die Handelszeit des Markts

  // ── Einzelner Trade ──
  const isOpen = t => t.exitTs == null;
  /** Ergebnis im Verhältnis zum geplanten Risiko. Ohne Stop gibt es kein R. */
  const rOf = t => (t.risk > 0 && t.net != null ? t.net / t.risk : null);

  /** Die einzelnen Positionen eines Trades, siehe gruppe.js. */
  const legs = t => t.legs || [t];
  /** Größe, die noch offen ist. Nach einem Teilausstieg weniger als beim Einstieg. */
  const rest = t => sum(legs(t).map(l => (isOpen(l) ? l.left ?? Math.max(0, l.size - sum((l.exits || []).map(x => x.size))) : 0)));
  /** Durchschnittlicher Einstieg der Größe, die noch offen ist. */
  const openEntry = t => { const n = rest(t); return n > 0 ? sum(legs(t).filter(isOpen).map(l => l.entry * rest(l))) / n : null; };
  /** Ergebnis bis jetzt: schon Gebuchtes und Schwebendes zusammen. Fehlt das Schwebende, fehlt es ganz. */
  const total = t => { const l = legs(t).map(x => (!isOpen(x) ? x.net : x.openNet == null ? null : x.openNet + (x.booked || 0))); return l.some(v => v == null) ? null : Math.round(sum(l) * 100) / 100; };
  /** Nur das Schwebende der offenen Positionen, ohne schon Gebuchtes. So zählt auch Capital.com bei offenen Positionen. */
  const floating = t => { const l = legs(t).filter(isOpen).map(x => x.openNet); return !l.length || l.some(v => v == null) ? null : Math.round(sum(l) * 100) / 100; };
  /** Was bei einem offenen Trade für geschlossene Teile schon gebucht ist. Null, wenn noch alles offen ist oder eine Buchung fehlt. */
  function booked(t) {
    const l = legs(t).filter(x => !isOpen(x) || x.booked != null || rest(x) < x.size * 0.999).map(x => (isOpen(x) ? x.booked : x.net));
    return !l.length || l.some(v => v == null) ? null : Math.round(sum(l) * 100) / 100;
  }
  /** Der Stop, der jetzt gilt. Null, wenn keiner gesetzt ist. */
  const stopOf = l => (l.stops && l.stops.length ? l.stops[l.stops.length - 1].level : l.stop) ?? null;
  const share = l => (l.risk == null ? null : l.size > 0 ? l.risk * Math.min(1, rest(l) / l.size) : l.risk);
  /** Risiko einer offenen Position bis zum jetzigen Stop, für die Größe, die noch läuft. Im Gewinn abgesichert ist es null Dollar, ohne Stop unbekannt. */
  function legRisk(l) {
    const s = l.dir === 'long' ? 1 : -1, first = l.stop == null ? 0 : s * (l.entry - l.stop), now = stopOf(l), part = share(l);
    if (now != null && s * (now - l.entry) >= 0) return 0; // Auch wenn der erste Stop oder das geplante Risiko nicht bekannt ist
    return part == null || now == null || !(first > 0) ? null : part * Math.max(0, s * (l.entry - now)) / first;
  }
  /** Risiko, das jetzt noch läuft. Fehlt es bei einer Position, fehlt es ganz. */
  /** Liegt dieser Stop am Einstieg oder im Gewinn? Knapp davor zählt mit: ein Zehntel des ersten Abstands oder 0,02 % des Kurses. */
  const atEntry = (l, level) => level != null && (l.dir === 'long' ? 1 : -1) * (level - l.entry) >= -Math.max(Math.abs(l.entry - (l.stop ?? l.entry)) * 0.1, l.entry * 0.0002);
  /** Ist alles, was noch offen ist, mit einem Stop am Einstieg oder im Gewinn abgesichert? Marco am 30.12.2026: Dann warnt das Tagebuch nicht mehr vor zu großem Risiko. */
  const secured = t => { const l = legs(t).filter(isOpen); return l.length > 0 && l.every(x => atEntry(x, stopOf(x))); };
  const riskLeft = t => { const l = legs(t).filter(isOpen).map(legRisk); return l.some(v => v == null) ? null : sum(l); };

  // ── Regelbrüche ──
  const BREAKS = {
    tooMany: 'Zu viele Trades am Tag',
    afterStop: 'Weiter trotz Stop-Grenze',
    afterLoss: 'Weiter nach dem Verlustlimit',
    risk: 'Zu viel Risiko',
    manual: 'Von dir als Regelbruch markiert',
  };
  /** Liefert je Trade-ID die Liste der Brüche. marks: { id: { place, plan } }. Einstiegsart, Handelszeit und der Ort sind seit dem 22.12.2026 keine Regeln mehr, sondern Beschreibung. */
  function findBreaks(trades, rules, marks) {
    const out = {}, byDay = {};
    for (const t of trades) (byDay[dayOf(t.entryTs)] ||= []).push(t);
    for (const day in byDay) {
      const list = byDay[day].sort((a, b) => a.entryTs - b.entryTs);
      list.forEach((t, i) => {
        const b = [], m = (marks && marks[t.id]) || {};
        const closed = list.filter(x => x !== t && x.exitTs != null && x.exitTs <= t.entryTs);
        if (i >= rules.maxTrades) b.push('tooMany');
        if (closed.filter(lossStop).length >= rules.maxStops) b.push('afterStop');
        if (-list.filter(x => x !== t).flatMap(legs).reduce((s, x) => s + (x.exitTs != null && x.exitTs <= t.entryTs ? x.net || 0 : 0), 0) >= rules.maxLoss) b.push('afterLoss');
        if (t.risk != null && t.risk > rules.maxRisk + 0.5) b.push('risk');
        if (m.plan === 'broken') b.push('manual');
        out[t.id] = b;
      });
    }
    return out;
  }

  // ── Verlauf eines Trades ──
  /** Was während des Trades geschah, nach Uhrzeit: { ts, kind: 'in' | 'stop' | 'target' | 'part' | 'out', ... }. Gleiche Schritte mehrerer Positionen binnen zwei Minuten sind einer.
      stop und target nennen das Level (null: entfernt) und, wie viele Positionen es betraf. */
  function steps(t) {
    const all = [], put = (ts, kind, x) => {
      const o = all.findLast(e => e.kind === kind && ts - e.ts <= 2 * MIN && (kind === 'in' || kind === 'out' || e.level === x.level));
      if (!o) all.push({ ts, kind, n: 1, ...x }); else { o.n++; if (x.size) { o.level = (o.level * o.size + x.level * x.size) / (o.size + x.size); o.size += x.size; } }
    }, raw = [];
    for (const l of legs(t)) {
      raw.push([l.entryTs, 'in', { level: l.entry, size: l.size }]);
      for (const [k, list] of [['stop', l.stops], ['target', l.targets]]) (list || []).forEach((x, i) => raw.push([x.ts, k, { level: x.level, was: i ? list[i - 1].level : undefined, fixed: k === 'stop' && !!l.planTs && i > 0 && x.ts === l.planTs }]));
      for (const x of l.exits || (l.exitTs == null ? [] : [{ ts: l.exitTs, level: l.exit, size: l.size }])) raw.push([x.ts, 'out', { level: x.level, size: x.size }]);
    }
    const rank = { in: 0, stop: 1, target: 2, out: 3 };
    for (const [ts, k, x] of raw.sort((a, b) => a[0] - b[0] || rank[a[1]] - rank[b[1]])) put(ts, k, x);
    const outs = all.filter(e => e.kind === 'out'); outs.slice(0, isOpen(t) ? undefined : -1).forEach(e => { e.kind = 'part'; });
    return all;
  }
  /** Korrekturfrist (Marco, 23.12.2026): Beim Einstellen geht der Stop am iPhone oft mehrmals hin und her. Es zählt der, der nach den ersten 10 Minuten gilt (erst 5, am selben Tag auf Marcos Wunsch 10), wenn er näher liegt als der erste.
      Das Risiko schrumpft im selben Verhältnis. Liegt er dann weiter weg, bleibt der erste der geplante. Ein entfernter Stop beendet die Frist.
      Ein Stop fast am Einstieg ist keine Korrektur, sondern Absicherung (eigene Annahme: unter 0,05 % des Kurses).
      mistake: Marco hat den ersten Stop von Hand als Versehen markiert. Dann zählt der Stop, bei dem Marco danach blieb: Änderungen im Abstand von höchstens 5 Minuten gehören zusammen.
      stops bleibt vollständig, planTs nennt den Zeitpunkt der Korrektur, raw den ersten Stop und sein Risiko. */
  const FIX = 10 * MIN, FIX_GAP = 5 * MIN, FIX_NEAR = 0.0005;
  function planned(x, mistake) {
    const t = x.raw ? { ...x, ...x.raw, planTs: undefined, raw: undefined } : x, l = t.stops || []; if (t.stop == null || l.length < 2) return t;
    const s = t.dir === 'long' ? 1 : -1, first = s * (t.entry - t.stop), gap = v => s * (t.entry - v.level), near = t.entry * FIX_NEAR; let hit = null, until = t.entryTs + FIX;
    if (mistake === true) {
      let i = l.findIndex(v => v.level != null && gap(v) < first && gap(v) >= near);
      if (i >= 0) { while (l[i + 1] && l[i + 1].ts - l[i].ts <= FIX_GAP) i++; until = Math.max(until, l[i].ts); }
    }
    for (const v of l) {
      if (v.ts > until || v.level == null) break;
      const d = gap(v); if (d >= first) hit = null; else if (d >= near) hit = v;
    }
    return hit ? { ...t, stop: hit.level, risk: t.risk == null ? t.risk : Math.round(t.risk * gap(hit) / first * 100) / 100, planTs: hit.ts, raw: { stop: t.stop, risk: t.risk } } : t;
  }
  /** Der Verlauf des Stops ab dem geplanten Stop, ohne den korrigierten Irrtum davor. */
  const stopsOf = l => (l.stops || []).filter(x => !l.planTs || x.ts >= l.planTs);
  /** Lag der Stop zuletzt am Einstieg oder schon im Gewinn? Dann war kein Risiko mehr im Trade, auch wenn Kosten oder ein Kurssprung ein Minus ergeben. */
  function evened(l) {
    const v = stopsOf(l); return atEntry(l, v.length ? v[v.length - 1].level : null);
  }
  /** Zählt der Trade als Stop-Loss des Tages? Marco am 27.12.2026: Ein Stop auf Einstieg zählt nicht, auch nicht mit knappem Minus. Der Tagesverlust zählt den Betrag trotzdem. */
  const lossStop = t => t.exitReason === 'stop' && (!legs(t).some(l => l.exitReason === 'stop') || legs(t).some(l => l.exitReason === 'stop' && !evened(l)));
  /** Umgang mit dem Stop. be: Einstieg erreicht, trail: in den Gewinn gezogen, wide: vom Einstieg weiter weg gesetzt, tight: näher heran, same: unverändert, none: nie einer bekannt.
      Bei mehreren Positionen zählt der Schritt, der am weitesten ging. Weiter weg geht vor, weil es das Risiko erhöht hat. */
  function stopWay(t) {
    const way = legs(t).map(l => {
      const s = l.dir === 'long' ? 1 : -1, v = stopsOf(l).map(x => x.level);
      if (!v.length) return l.stop == null ? 'none' : 'same';
      const d = v.map(x => (x == null ? -Infinity : s * (x - l.entry))), first = Math.abs(l.entry - (l.stop ?? v[0])), tol = first * 0.1, best = Math.max(...d);
      if (d.some((x, i) => i && x < Math.min(...d.slice(0, i)) - tol)) return 'wide';
      return d.length < 2 && d[0] < -tol ? 'same' : best > first * 0.25 ? 'trail' : best >= -tol ? 'be' : best > d[0] + tol ? 'tight' : 'same';
    });
    return ['wide', 'trail', 'be', 'tight', 'same'].find(k => way.includes(k)) || 'none';
  }
  /** Wurde ein Teil mit Gewinn geschlossen, während der Rest weiterlief? */
  const partial = t => steps(t).some(e => e.kind === 'part' && (t.dir === 'long' ? e.level > t.entry : e.level < t.entry));

  // ── Kennzahlen ──
  const sum = a => a.reduce((s, x) => s + x, 0);
  const mean = a => (a.length ? sum(a) / a.length : null);
  // Zweiseitige 95-%-Werte der t-Verteilung; für kleine Mengen deutlich breiter als 1,96.
  function t95(df) {
    const T = [12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042];
    return df < 1 ? null : df <= 30 ? T[df - 1] : 1.96 + 2.5 / df;
  }

  /** Größter Rückgang vom höchsten Stand, gerechnet auf abgeschlossene Trades. */
  function drawdown(trades, startBalance, flows) {
    let bal = startBalance, peak = startBalance, max = 0, pct = 0;
    const cash = [...(flows || [])].sort((a, b) => (a.day < b.day ? -1 : 1));
    for (const t of trades) {
      for (const d = cash.length ? dayOf(t.exitTs) : ''; cash.length && cash[0].day <= d;) { const f = cash.shift(); bal += f.amount; peak += f.amount; } // Einzahlungen sind kein Gewinn, Auszahlungen kein Rückgang
      bal += t.net;
      if (bal > peak) peak = bal;
      if (peak - bal > max) max = peak - bal;
      if (peak > 0 && (peak - bal) / peak > pct) pct = (peak - bal) / peak;
    }
    return { abs: max, pct };
  }

  /** Rendite aus aneinandergehängten Tagesrenditen: Ein- und Auszahlungen verfälschen sie nicht. */
  function roi(trades, startBalance, flows) {
    const days = {};
    for (const t of trades) { const d = dayOf(t.exitTs); (days[d] ||= { net: 0, flow: 0 }).net += t.net; }
    for (const f of flows || []) (days[f.day] ||= { net: 0, flow: 0 }).flow += f.amount;
    let bal = startBalance, k = 1;
    for (const d of Object.keys(days).sort()) {
      bal += days[d].flow;               // Buchung zählt ab Tagesbeginn
      if (days[d].net && !(bal > 0)) return null; // Kontostand unbekannt oder null: keine Rendite statt einer falschen
      if (bal > 0) k *= 1 + days[d].net / bal;
      bal += days[d].net;
    }
    return k - 1;
  }

  /** Alle Kennzahlen für abgeschlossene Trades. Was nicht berechenbar ist, bleibt null und wird als fehlend gezeigt. */
  function stats(all, startBalance, flows, rest) {
    const trades = all.filter(t => !isOpen(t) && t.net != null).sort((a, b) => a.exitTs - b.exitTs);
    const wins = trades.filter(t => t.net > 0), losses = trades.filter(t => t.net < 0);
    const rs = trades.map(rOf).filter(r => r != null);
    const gw = sum(wins.map(t => t.net)), gl = -sum(losses.map(t => t.net));
    const avgWin = mean(wins.map(t => t.net)), avgLoss = losses.length ? gl / losses.length : null;
    let streak = 0, worst = 0;
    for (const t of trades) { streak = t.net < 0 ? streak + 1 : 0; worst = Math.max(worst, streak); }
    // Buchungen ohne Trade gehören zum Ergebnis des Kontos, aber nicht zu Trefferquote, R und Durchschnitten
    const loose = rest || [], money = loose.length ? [...trades, ...loose.map(x => ({ exitTs: x.ts, net: x.amount }))].sort((a, b) => a.exitTs - b.exitTs) : trades;
    const dd = drawdown(money, startBalance ?? 0, flows);
    const avgR = mean(rs);
    let ci = null;
    if (rs.length > 1) {
      const sd = Math.sqrt(sum(rs.map(r => (r - avgR) ** 2)) / (rs.length - 1)), e = t95(rs.length - 1) * sd / Math.sqrt(rs.length);
      ci = [avgR - e, avgR + e];
    }
    const ex = trades.filter(t => t.risk > 0 && t.mfe != null && t.mae != null);
    const exWins = ex.filter(t => t.net > 0 && t.mfe > 0);
    const dur = a => mean(a.map(t => (t.exitTs - t.entryTs) / MIN));
    const known = k => { const l = trades.filter(t => t[k] != null); return l.length ? sum(l.map(t => t[k])) : null; }, financing = known('financing'), spread = known('spreadCost');
    return {
      n: trades.length, wins: wins.length, losses: losses.length,
      net: sum(money.map(t => t.net)), loose: sum(loose.map(x => x.amount)), looseTrades: loose.filter(x => !x.cost).length, roi: trades.length && startBalance != null ? roi(money, startBalance, flows) : null,
      winRate: trades.length ? wins.length / trades.length : null,
      avgWin, avgLoss, payoff: avgWin != null && avgLoss ? avgWin / avgLoss : null,
      breakEven: avgWin != null && avgLoss != null ? avgLoss / (avgWin + avgLoss) : null,
      profitFactor: gl > 0 ? gw / gl : null,
      perTrade: mean(trades.map(t => t.net)),
      rCount: rs.length, sumR: rs.length ? sum(rs) : null, avgR, rs, ci,
      ddAbs: dd.abs, ddPct: startBalance > 0 || (flows || []).length ? dd.pct : null, lossStreak: worst,
      avgRisk: mean(trades.filter(t => t.risk > 0).map(t => t.risk)),
      maxRisk: trades.reduce((m, t) => Math.max(m, t.risk || 0), 0) || null,
      mfeR: mean(ex.map(t => t.mfe / t.risk)), maeR: mean(ex.map(t => t.mae / t.risk)),
      capture: exWins.length ? sum(exWins.map(t => t.net)) / sum(exWins.map(t => t.mfe)) : null,
      durWin: dur(wins), durLoss: dur(losses), financing, spread,
    };
  }
  /** Aussagekraft: „wenig“ unter 30 Trades mit R, „offen“ wenn die Spanne die Null enthält, sonst „klar“. */
  function confidence(s) {
    if (!s.ci || s.rCount < 30) return 'few';
    return s.ci[0] > 0 || s.ci[1] < 0 ? 'clear' : 'open';
  }

  function groupBy(trades, key) {
    const g = {};
    for (const t of trades) { if (isOpen(t)) continue; const k = key(t); if (k != null) (g[k] ||= []).push(t); }
    return g;
  }

  // ── Zeiträume ──
  /** Beginn eines Zeitraums als Zeitpunkt. Dieselben Zeiträume wie in der Auswertung von Capital.com: Sie zählen vom jetzigen Moment zurück. */
  function periodFrom(period, now) {
    const days = { d1: 1, d7: 7, d30: 30, d90: 90 }[period];
    if (period === 'fresh') return FRESH;
    return days ? now - days * DAY : period === 'ytd' ? zoned(dayOf(now).slice(0, 5) + '01-01', 0, 0, DUBAI) : -Infinity;
  }

  // ── Tagesstand und Check vor dem Trade ──
  /** counted: am iPhone als „eröffnet“ bestätigte Trades, die der PC noch nicht kennt: [{ risk }] */
  function dayState(trades, day, rules, counted) {
    const list = trades.filter(t => dayOf(t.entryTs) === day), closed = list.filter(t => !isOpen(t)), extra = counted || [];
    // Ein späterer Einstieg gehört zum laufenden Trade, sein Ergebnis und Risiko zählen aber an dem Tag, an dem er gemacht wurde.
    const mine = trades.flatMap(legs).filter(l => dayOf(l.entryTs) === day), net = sum(mine.map(t => ((isOpen(t) ? t.booked : t.net) || 0))), stops = closed.filter(lossStop).length;
    // Für die Tagesgrenze zählt das größere von geplantem und jetzigem Risiko: Ein nur näher gezogener Stop gibt nichts frei, ein weiter weg gesetzter kostet. Frei wird es erst mit einem Stop am Einstieg oder im Gewinn.
    const openRisk = sum(mine.filter(isOpen).map(t => (secured(t) ? legRisk(t) || 0 : Math.max(share(t) || 0, legRisk(t) || 0)))) + sum(extra.map(c => c.risk || 0));
    const count = list.length + extra.length;
    let stopReason = null;
    if (stops >= rules.maxStops) stopReason = 'stop';
    else if (-net >= rules.maxLoss) stopReason = 'loss';
    else if (count >= rules.maxTrades) stopReason = 'count';
    const unknown = trades.filter(t => legs(t).some(l => dayOf(l.entryTs) === day && (isOpen(l) ? l.risk == null && !secured(l) : l.net == null))).length; // Risiko oder Ergebnis fehlt: Das Limit lässt sich nicht sicher prüfen
    return { count, net, stops, openRisk, unknown, left: stopReason ? 0 : rules.maxTrades - count, stopReason,
      budget: Math.max(0, rules.maxLoss + Math.min(0, net) - openRisk) };
  }

  /** Prüft die Tagesgrenzen, das Risiko und den Ort. Einstiegsart, Handelszeit und Fragen dazu beschreiben den Trade nur: Was nicht passt oder fehlt, steht in hints und todo und hält nichts auf. */
  function check(input, ctx) {
    const { now, day, rules, state, syncedTs } = ctx, no = [], open = [], hints = [], todo = [], kind = input.setup;
    if (!ASK[kind]) todo.push('setup');
    if (kind === 'break' && now < asiaRange(day).end) hints.push('range');
    if (TIMED.includes(kind) && !tradable(now, input.idx)) hints.push('session');
    if (state.stopReason) no.push('limit-' + state.stopReason);
    for (const k of asks(kind, input.form)) if (input[k] === false) hints.push(k); else if (input[k] == null) todo.push(k);
    if (!(input.risk > 0)) open.push('risk');
    else if (input.risk > rules.maxRisk) no.push('risk');
    else if (!state.stopReason && input.risk > state.budget) no.push('budget');
    if (input.place == null) open.push('place');
    const stale = now - syncedTs > rules.staleMin * MIN;
    const verdict = no.length ? 'no' : open.length ? 'open' : stale || state.unknown ? 'unchecked' : 'ok';
    return { verdict, no, open, hints, todo, stale };
  }

  // ── Marktlage beim Einstieg, festgehalten von lage.js (facts) ──
  const STOPS = { wide: 'Weiter weg oder entfernt', trail: 'In den Gewinn gezogen', be: 'Auf Break-Even gezogen', tight: 'Näher herangezogen', same: 'Unverändert', none: 'Kein Stop bekannt' };
  const TREND = { with: 'Mit dem Trend', against: 'Gegen den Trend', mixed: 'Trend uneinig' }, PLACE = { above: 'Über der Asia-Range', inside: 'In der Asia-Range', below: 'Unter der Asia-Range', none: 'Asia-Range noch nicht fertig' };
  const trendOf = (f, dir) => (!f.h1 || f.h1 !== f.h4 ? 'mixed' : f.h1 === dir ? 'with' : 'against');
  const placeOf = f => (!f.asia ? 'none' : f.price > f.asia.hi ? 'above' : f.price < f.asia.lo ? 'below' : 'inside');
  // Zone und Spanne beim Einstieg, festgehalten von zonen.js (entry). Nur Beschreibung. Ältere Einträge kennen beides nicht
  const SEEN = { a: 'Zone noch nicht getestet', b: 'Zone einmal getestet', c: 'Zone zweimal oder öfter getestet', none: 'Nicht an einer Zone', x: 'Nicht festgehalten' }, SPOT = { low: 'Unten', mid: 'Mitte', high: 'Oben' };
  const seenOf = f => (!f || f.zone === undefined ? 'x' : !f.zone ? 'none' : 'abc'[Math.min(2, f.zone.seen)]);
  const spotOf = f => (!f || f.spot == null ? 'x' : f.spot < 1 / 3 ? 'low' : f.spot > 2 / 3 ? 'high' : 'mid');

  // ── Export ──
  /** CSV für Excel in deutscher Schreibweise. Texte, die Excel als Formel lesen würde, bekommen ein Hochkomma. */
  function csv(trades, breaks, marks, notes, lage, exits) {
    const num = (v, d = 2) => (v == null ? '' : v.toFixed(d).replace('.', ',')), two = n => String(n).padStart(2, '0'), kurs = v => num(v, v == null || Math.abs(v * 10 - Math.round(v * 10)) < 1e-6 ? 1 : 2);
    const time = ts => { if (ts == null) return ''; const p = parts(ts, DUBAI); return `${p.day} ${two(p.h)}:${two(p.m)}`; };
    const text = v => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`; };
    const head = ['Markt', 'Richtung', 'Einstieg (Dubai)', 'Ausstieg (Dubai)', 'Kontrakte', 'Positionen', 'Einstiegskurs', 'Stop', 'Ausstiegskurs', 'Ergebnis USD', 'Risiko USD', 'Ergebnis in R', 'Ort', 'Einstiegsart', 'Signal', 'Daytrade oder Swing', 'Stop-Verlauf', 'Teilgewinne', 'Höchster Gewinn USD', 'Höchster Verlust USD', 'Trend beim Einstieg', 'Lage zur Asia-Range', 'Frühere Tests der Zone', 'Lage in der 4-Stunden-Spanne', 'R bei voller Größe', 'R mit Teilgewinn', 'R mit Teilgewinn und Einstand', 'Regelbrüche', 'Schlagwörter', 'Grund für den Ausstieg', 'Notiz'];
    const rows = [...trades].sort((a, b) => a.entryTs - b.entryTs).map(t => {
      const m = (marks || {})[t.id] || {}, n = (notes || {})[t.id] || {}, f = (lage || {})[t.id];
      return [text(market(t.idx)), t.dir === 'long' ? 'Long' : 'Short', time(t.entryTs), time(t.exitTs), t.size == null ? '' : String(+t.size.toFixed(4)).replace('.', ','), legs(t).length, kurs(t.entry), kurs(t.stop), kurs(t.exit), num(t.net), num(t.risk), num(rOf(t)),
        WHERE[m.place] || '', ENTRIES[m.setup] || '', m.signal ? 'Ja' : '', (root.TB.vorschlag && root.TB.vorschlag.KINDS[root.TB.vorschlag.kindOf(m)]) || '', STOPS[stopWay(t)], partial(t) ? 'Ja' : 'Nein', num(t.mfe), num(t.mae), f ? TREND[trendOf(f, t.dir)] : '', f ? PLACE[placeOf(f)] : '', { x: '', none: 'Keine Zone' }[seenOf(f)] ?? f.zone.seen, SPOT[spotOf(f)] || '', ...['full', 'part', 'be'].map(k => num(((exits || {})[t.id] || {}).r?.[k])), text((breaks[t.id] || []).map(b => BREAKS[b]).join(', ')), text((n.tags || []).join(', ')), text([...(n.why || []), n.exit].filter(Boolean).join(', ')), text(n.text)].join(';');
    });
    return [head.join(';'), ...rows].join('\r\n') + '\r\n';
  }

  const VERSION = '0.73.0'; // Gleich in Directory.Build.props und sw.js, ein Test prüft das
  root.TB = root.TB || {};
  Object.assign(root.TB, { VERSION, market, DUBAI, AMS, MIN, DAY, DEFAULT_RULES, BREAKS, WHERE, ENTRIES, entries, ASK, early, asks, TIMED, FRESH, rest, total, floating, booked, riskLeft, secured, stopOf, openEntry, steps, planned, stopsOf, stopWay, evened, lossStop, partial, STOPS, TREND, PLACE, SEEN, SPOT, trendOf, placeOf, seenOf, spotOf, TIMES, HOURS, hours, session, tradable, parts, dayOf, zoned, asiaRange, addDays, weekday, monday, isOpen, rOf, findBreaks, stats, t95, drawdown, roi, confidence, groupBy, periodFrom, dayState, check, csv, sum, mean });
  if (typeof module !== 'undefined') module.exports = root.TB;
})(typeof window !== 'undefined' ? window : globalThis);
