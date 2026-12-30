// Wache über offene Trades: wichtige Termine und ungewöhnliche Bewegungen, gerechnet ohne KI. Fakten, dazu vor einem Termin die Empfehlung nach den vier Regeln in frueher.js.
// Dieselbe Datei benutzt der Dienst im Internet (dienst/), damit beide dasselbe melden.
(function (root) {
  'use strict';
  const TB = root.TB || require('./core.js'), MIN = TB.MIN, NY = 'America/New_York', FRA = 'Europe/Berlin';

  // ── Termine ──
  // Von den Seiten der Herausgeber, gelesen am 22.12.2026: bls.gov, bea.gov, federalreserve.gov (geänderte Liste vom 12.11.2026) und ecb.europa.eu. Termine können sich noch verschieben.
  // Die Sitzung der US-Notenbank am 26. und 27. Oktober 2027 fehlt mit Absicht, dort fällt kein Zinsentscheid.
  // stars: Wichtigkeit wie in den üblichen Wirtschaftskalendern, eigene Einstufung. Drei Sterne bewegen den Markt meist am stärksten und lösen Meldungen aus. Termine mit einem Stern stehen nicht in der Liste.
  const LIST = [
    { key: 'jobs', title: 'US-Arbeitsmarktbericht', at: [8, 30, NY], days: '2027-01-08 2027-02-05 2027-03-05 2027-04-02 2027-05-07 2027-06-04 2027-07-02 2027-08-06 2027-09-03 2027-10-08 2027-11-05 2027-12-03' },
    { key: 'cpi', title: 'US-Verbraucherpreise', at: [8, 30, NY], days: '2027-01-13 2027-02-11 2027-03-10 2027-04-13 2027-05-12 2027-06-10 2027-07-14 2027-08-11 2027-09-14 2027-10-14 2027-11-10 2027-12-10' },
    { key: 'bip', title: 'US-Wirtschaftswachstum und Konsumausgaben', at: [8, 30, NY], days: '2026-12-23 2027-01-28 2027-02-25 2027-03-31 2027-04-29 2027-05-27 2027-06-25 2027-07-29 2027-08-25 2027-09-30 2027-10-28 2027-11-24 2027-12-22' },
    { key: 'fed', title: 'US-Zinsentscheid', at: [14, 0, NY], days: '2027-01-27 2027-03-17 2027-04-28 2027-06-09 2027-07-28 2027-09-15 2027-11-17' },
    // Protokoll der Sitzung, drei Wochen nach dem Zinsentscheid (Regel der Notenbank). Die Tage für 2027 sind danach gerechnet, veröffentlicht sind sie noch nicht. Ob es zur Sitzung im Oktober 2027 ohne Zinsentscheid eines gibt, ist offen
    { key: 'protokoll', title: 'Protokoll der US-Notenbank', at: [14, 0, NY], days: '2026-12-30 2027-02-17 2027-04-07 2027-05-19 2027-06-30 2027-08-18 2027-10-06 2027-12-08' },
    { key: 'ezb', title: 'EZB-Zinsentscheid', at: [14, 15, FRA], not: ['BTCUSD'], days: '2027-02-04 2027-03-18 2027-04-29 2027-06-10 2027-07-22 2027-09-09 2027-10-28 2027-12-16' },
    // Termine mit zwei Sternen stehen nur in der Tagesübersicht und lösen keine Meldung aus. Quellen: bls.gov, census.gov, ismworld.org, zew.de, ifo.de. Euroraum: Tage aus dem Kalender der EZB, 11 Uhr ist die übliche Uhrzeit von Eurostat
    { key: 'ppi', stars: 2, title: 'US-Erzeugerpreise', at: [8, 30, NY], days: '2027-01-14 2027-02-12 2027-03-12 2027-04-14 2027-05-13 2027-06-11 2027-07-15 2027-08-10 2027-09-10 2027-10-15 2027-11-12 2027-12-15' },
    { key: 'handel', stars: 2, title: 'US-Einzelhandelsumsätze', at: [8, 30, NY], days: '2027-01-15 2027-02-17 2027-03-16 2027-04-16 2027-05-14 2027-06-16 2027-07-16 2027-08-16 2027-09-16 2027-10-15 2027-11-16 2027-12-15' },
    { key: 'stellen', stars: 2, title: 'Offene Stellen in den USA', at: [10, 0, NY], days: '2027-01-05 2027-02-02 2027-03-09 2027-03-30 2027-05-04 2027-06-02 2027-06-29 2027-08-03 2027-08-31 2027-10-05 2027-11-02 2027-12-01' },
    { key: 'industrie', stars: 2, title: 'US-Einkaufsmanager der Industrie', at: [10, 0, NY], days: '2027-01-05 2027-02-01 2027-03-01 2027-04-01 2027-05-03 2027-06-01 2027-07-01 2027-08-02 2027-09-01 2027-10-01 2027-11-01 2027-12-01' },
    { key: 'dienste', stars: 2, title: 'US-Einkaufsmanager der Dienstleister', at: [10, 0, NY], days: '2027-01-07 2027-02-03 2027-03-03 2027-04-05 2027-05-05 2027-06-03 2027-07-06 2027-08-04 2027-09-03 2027-10-05 2027-11-03 2027-12-03' },
    { key: 'euro', stars: 2, title: 'Inflation im Euroraum, erste Schätzung', at: [11, 0, FRA], not: ['GOLD', 'BTCUSD'], days: '2027-01-06 2027-02-02 2027-03-02 2027-04-01 2027-05-03 2027-06-01 2027-07-01 2027-08-03 2027-09-01 2027-10-01 2027-11-04 2027-12-01' },
    // Tage aus dem Kalender des Statistischen Landesamts Hessen, das am selben Tag wie der Bund veröffentlicht. Der 5. Januar steht auch bei destatis.de, 14 Uhr ist die übliche Uhrzeit dort
    { key: 'deinfl', stars: 2, title: 'Inflation in Deutschland, erste Schätzung', at: [14, 0, FRA], not: ['GOLD', 'BTCUSD'], days: '2027-01-05 2027-01-29 2027-02-26 2027-03-31 2027-04-30 2027-05-31 2027-06-30 2027-07-30 2027-08-31 2027-09-30 2027-10-29 2027-11-30' },
    // Von ADP bestätigt ist nur der 6. Januar. Die übrigen Tage folgen der bisherigen Regel: zwei Tage vor dem Arbeitsmarktbericht, nach einem Feiertag am Montag einen Tag später
    { key: 'adp', stars: 2, title: 'ADP-Arbeitsmarktzahlen aus den USA', at: [8, 15, NY], days: '2027-01-06 2027-02-03 2027-03-03 2027-03-31 2027-05-05 2027-06-03 2027-06-30 2027-08-04 2027-09-01 2027-10-06 2027-11-03 2027-12-01' },
    { key: 'zew', stars: 2, title: 'ZEW-Konjunkturerwartungen', at: [11, 5, FRA], not: ['GOLD', 'BTCUSD'], days: '2027-01-19 2027-02-16 2027-03-16 2027-04-13 2027-05-11 2027-06-15 2027-07-20 2027-08-17 2027-09-14 2027-10-19 2027-11-16 2027-12-14' },
    { key: 'ifo', stars: 2, title: 'ifo-Geschäftsklima', at: [10, 30, FRA], not: ['GOLD', 'BTCUSD'], days: '2027-01-25 2027-02-22 2027-03-22 2027-04-26 2027-05-25 2027-06-24 2027-07-26 2027-08-25 2027-09-24 2027-10-25 2027-11-24 2027-12-20' },
  ];
  const EVENTS = LIST.flatMap(l => l.days.split(' ').map(day => ({ key: `${l.key}/${day}`, title: l.title, ts: TB.zoned(day, ...l.at), not: l.not || [], stars: l.stars || 3 }))).sort((a, b) => a.ts - b.ts);
  const END = EVENTS[EVENTS.length - 1].ts, BEFORE = [15, 5]; // so viele Minuten vorher kommt eine Meldung
  /** Termine der nächsten Stunden, die einen Markt betreffen. */
  const upcoming = (idx, now, hours = 24) => EVENTS.filter(e => e.ts > now && e.ts <= now + hours * 60 * MIN && !e.not.includes(idx));
  /** Welche Meldung zu einem Termin fällig ist: 15, 5 oder null. Wird ein Trade erst kurz vorher eröffnet, gilt gleich die nähere. */
  const due = (e, now) => { const m = (e.ts - now) / MIN; return m <= 0 ? null : BEFORE.filter(b => m <= b).pop() ?? null; };

  // ── Ungewöhnliche Bewegung ──
  // Annahmen, von Marco nicht festgelegt: gemessen wird über 15 Minuten, ungewöhnlich ist mehr als bei 499 von 500 früheren Messungen um dieselbe Uhrzeit.
  const SPAN = 15 * MIN, RARE = 0.998, LEAST = 200, STEP = 5 * MIN, PAUSE = 60 * MIN;
  const hourOf = ts => new Date(ts).getUTCHours();
  /** Größter Abstand des letzten Kurses zu den Kursen der 15 Minuten davor, mit Vorzeichen. points: [{ ts, p }], zeitlich sortiert. null bei einer Lücke in den Kursen. */
  function swing(points, i = points.length - 1) {
    const z = points[i]; if (!z) return null;
    let best = null; for (let j = i - 1; j >= 0 && z.ts - points[j].ts <= SPAN; j--) { const d = z.p - points[j].p; if (!best || Math.abs(d) > Math.abs(best.d)) best = { d, from: points[j].ts, ts: z.ts }; }
    return best;
  }
  const closes = bars => bars.map(b => ({ ts: b.ts + STEP, p: b.c }));
  /** Für jede Stunde des Tages (UTC) die Bewegung, die nur eine von 500 Messungen übertraf, die Nachbarstunden eingerechnet. null, wo zu wenige Kurse vorliegen. bars: 5-Minuten-Kerzen der letzten Wochen. */
  function norm(bars) {
    const by = Array.from({ length: 24 }, () => []), p = closes(bars);
    p.forEach((x, i) => { const s = swing(p, i); if (s) by[hourOf(x.ts)].push(Math.abs(s.d)); });
    return by.map((_, h) => { const l = [...by[(h + 23) % 24], ...by[h], ...by[(h + 1) % 24]].sort((a, b) => a - b); return l.length < LEAST ? null : l[Math.floor(RARE * l.length)]; });
  }
  /** Ist die letzte Bewegung ungewöhnlich? { d, from, ts, limit } oder null. */
  function unusual(points, limits, i) { const s = swing(points, i), limit = s && limits ? limits[hourOf(s.ts)] : null; return limit > 0 && Math.abs(s.d) > limit ? { ...s, limit } : null; }
  /** Alle ungewöhnlichen Bewegungen seit from, höchstens eine je Stunde. */
  function moves(points, limits, from) { const out = []; points.forEach((x, i) => { if (x.ts < from || (out.length && x.ts - out[out.length - 1].ts < PAUSE)) return; const m = unusual(points, limits, i); if (m) out.push(m); }); return out; }

  // ── Texte ──
  const num = (v, idx) => Math.abs(v).toLocaleString('de-DE', idx === 'GOLD' ? { minimumFractionDigits: 1, maximumFractionDigits: 1 } : { maximumFractionDigits: Math.abs(v) < 100 ? 1 : 0 });
  const clock = ts => { const p = TB.parts(ts, TB.DUBAI); return `${String(p.h).padStart(2, '0')}:${String(p.m).padStart(2, '0')}`; };
  /** Wo ein offener Trade steht. o: { idx, dir, stops: [Kurs oder null je Position], price, net } */
  function where(o) {
    const s = o.dir === 'long' ? 1 : -1, l = o.stops.filter(x => x != null), way = `${TB.market(o.idx)} ${s > 0 ? 'Long' : 'Short'}`;
    const near = l.length && o.price != null ? Math.min(...l.map(x => s * (o.price - x))) : null, some = l.length && l.length < o.stops.length ? ', nicht jede Position hat einen Stop' : '';
    return `${way}${o.net == null ? '' : `, gerade ${o.net < 0 ? '−' : '+'}${Math.abs(Math.round(o.net)).toLocaleString('de-DE')} $`}, ${!l.length ? 'ohne Stop' : near == null ? 'Stop gesetzt' : near <= 0 ? 'Stop erreicht' : `${o.stops.length > 1 && new Set(l).size > 1 ? 'nächster Stop' : 'Stop'} ${num(near, o.idx)} Punkte entfernt`}${some}.`;
  }
  // l: alle offenen Trades, die es betrifft
  // advise: Empfehlung zu einem Trade als Text oder '' (frueher.js)
  const eventText = (e, l, now, advise = () => '') => ({ title: `${e.title} in ${Math.max(1, Math.round((e.ts - now) / MIN))} Minuten`, text: [...l.map(o => advise(e, o)), `Um ${clock(e.ts)} Uhr. Offen: ${l.map(where).join(' ')}`].filter(Boolean).join(' ') });
  // Termine kommen auch ohne offenen Trade, damit er vor dem Einstieg davon weiß (Marco, 23.12.2026). Bewegungen nicht, die würden zum Hinterherlaufen einladen.
  const WATCH = ['DE40', 'GOLD', 'BTCUSD'];
  /** Kernmärkte, die ein Termin betrifft. Mit now nur die, deren Handelszeit gerade läuft. */
  const affects = (e, now) => WATCH.filter(idx => !e.not.includes(idx) && (now === undefined || TB.tradable(now, idx)));
  const freeText = (e, idx, now) => ({ title: eventText(e, [], now).title, text: `Um ${clock(e.ts)} Uhr. Betrifft ${idx.map(TB.market).join(', ')}. Dort ist gerade kein Trade offen.` });
  /** Markt und Richtung, damit eine Meldung zu ihrem Trade findet. */
  const way = o => `${o.idx}/${o.dir}`;
  /** Gilt eine Meldung noch? Zu einem Termin bis zu seiner Uhrzeit, sonst am selben Tag, und beides nur, solange ein Trade von damals offen ist. x: { ts, until, of }, l: offene Trades als { idx, dir, ts }. Ohne until und of ist es keine Meldung zu einem Trade oder Termin. */
  function current(x, l, now) {
    const open = l.some(o => (x.of || []).includes(way(o)) && o.ts <= x.ts);
    return x.until ? now < x.until && (open || !(x.of || []).length) : open && TB.dayOf(x.ts) === TB.dayOf(now);
  }
  /** Alle jetzt fälligen Meldungen zu Terminen. l: offene Trades. has und mark merken sich, was schon gemeldet ist. */
  function eventNews(l, now, has, mark, advise) {
    const out = [];
    for (const e of EVENTS) {
      const b = e.stars < 3 ? null : due(e, now); if (b === null) continue;
      const mine = l.filter(o => !e.not.includes(o.idx)), all = `${e.key}/${b}`, key = o => `${all}/${o.idx}/${o.dir}`, free = mine.length ? [] : affects(e, now);
      if (mine.length ? mine.every(o => has(key(o))) : !free.length || has(all)) continue;
      mark(all); mine.forEach(o => mark(key(o))); out.push({ e, of: mine.map(way), ...(mine.length ? eventText(e, mine, now, advise) : freeText(e, free, now)) });
    }
    return out;
  }
  // ── Termine des Tages ──
  /** Termine an einem Tag in Dubai, und der nächste danach. */
  const agenda = day => ({ today: EVENTS.filter(e => TB.dayOf(e.ts) === day), next: EVENTS.find(e => TB.dayOf(e.ts) > day) || null });
  const spoken = l => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} und ${l[l.length - 1]}`), date = ts => new Date(ts).toLocaleDateString('de-DE', { timeZone: TB.DUBAI, weekday: 'long', day: 'numeric', month: 'long' });
  /** Kurze Ansage der Termine, in ganzen Sätzen. Mit Absicht knapp: Jedes Zeichen zählt gegen das Guthaben der Stimme. */
  // say: Zusatz je Termin, etwa die Prognose (prognose.js)
  function briefing(day, now, say = () => '') {
    const { today, next } = agenda(day), at = e => { const [h, m] = clock(e.ts).split(':'); return `${+h} Uhr${m === '00' ? '' : ' ' + +m}`; }, open = today.filter(e => e.ts > now), h = TB.parts(now, TB.DUBAI).h;
    const by = [...open.reduce((m, e) => m.set(e.ts, [...(m.get(e.ts) || []), e]), new Map())].map(([, l]) => `Um ${at(l[0])}: ${spoken(l.map(e => e.title + say(e)))}${l.every(e => e.not.includes('GOLD')) ? ', wichtig für den DAX' : ''}.`);
    const later = next ? `Der nächste ist am ${date(next.ts)} um ${at(next)}: ${next.title}.` : 'Die Terminliste ist zu Ende und braucht ein Update.';
    return [h < 11 ? 'Guten Morgen.' : h < 17 ? 'Guten Tag.' : 'Guten Abend.', ...(by.length ? [`Heute ${today.length > open.length ? 'noch ' : ''}${open.length === 1 ? 'ein Termin' : open.length + ' Termine'}.`, ...by] : [today.length ? 'Die Termine für heute sind vorbei.' : 'Heute steht kein wichtiger Termin an.', later])];
  }
  const moveText = (m, l) => ({ title: `${TB.market(l[0].idx)} bewegt sich ungewöhnlich stark`, text: `In ${Math.max(1, Math.round((m.ts - m.from) / MIN))} Minuten ${num(m.d, l[0].idx)} Punkte ${m.d < 0 ? 'gefallen' : 'gestiegen'}. Um diese Uhrzeit sind schon ${num(m.limit, l[0].idx)} selten. Offen: ${l.map(where).join(' ')}` });

  // ── Teilziel: Erinnerung an den eigenen Plan ──
  // GOAL: Teilziel in Prozent des ersten Risikos, solange nichts anderes eingestellt ist (eigene Annahme wie beim Vergleich der Ausstiege). Werte unter 50 heißen aus.
  const GOAL = 100;
  /** Eine Eingabe wie „4.510,5“ als Zahl oder null. */
  function priceOf(text) { const t = String(text ?? '').trim().replace(/\s/g, ''), n = +(t.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t); return t && Number.isFinite(n) && n > 0 ? n : null; }
  /** Wo das Teilziel liegt: { level, own, pct } oder null. t braucht dir, entry und den geplanten Stop, own ist ein selbst eingetragener Kurs und geht vor. */
  function goalOf(t, pct, own) {
    const s = t.dir === 'long' ? 1 : -1, v = priceOf(own); if (v !== null) return { level: v, own: true };
    const d = t.stop == null ? 0 : s * (t.entry - t.stop); return pct >= 50 && d >= t.entry * 0.0005 ? { level: t.entry + s * d * pct / 100, own: false, pct } : null; // Ein Stop am Einstieg ist Absicherung, kein geplantes Risiko
  }
  /** Das zweite Ziel, für den Rest nach dem Teilgewinn: Ziel 2 aus dem Vorschlag (level), sonst das Doppelte des geplanten Stop-Abstands. null, wenn es nicht hinter dem ersten liegt. */
  function nextOf(t, pct, own, level) {
    const a = goalOf(t, pct, own), s = t.dir === 'long' ? 1 : -1; if (!a) return null;
    const v = priceOf(level), b = v !== null ? { level: v, own: true, second: true } : goalOf(t, 200, null); return b && s * (b.level - a.level) > 0 ? { ...b, second: true } : null;
  }
  const reached = (dir, level, price) => price != null && (dir === 'long' ? price >= level : price <= level);
  /** Kennzeichen, damit jedes Teilziel nur einmal gemeldet wird. Ein neuer eigener Kurs zählt neu. */
  const goalKey = g => (g.second ? '2:' : '') + (g.own ? String(g.level) : 'auto');
  const goalWhat = g => (g.own ? (g.second ? 'Ziel 2 aus dem Vorschlag' : 'dein eigener Kurs') : `${(g.pct / 100).toLocaleString('de-DE')}-faches Risiko`);
  // Der Plan dahinter, von Marco am 27.12.2026 bestätigt: beim ersten Ziel die Hälfte schließen und den Rest auf Break-Even, beim zweiten den Rest schließen
  const goalText = (o, g) => ({ title: `${TB.market(o.idx)} ${o.dir === 'long' ? 'Long' : 'Short'}: ${g.second ? 'Ziel 2' : 'Teilziel'} erreicht`, text: `${g.second ? 'Dein zweites Ziel' : 'Dein Teilziel'} war ${num(g.level, o.idx)}, ${goalWhat(g)}. ${where(o)} Dein Plan: ${g.second ? 'den Rest schließen' : o.stops.length > 1 ? 'die Hälfte schließen, den Rest auf Break-Even' : 'Stop auf Break-Even'}.` });
  /** Eine Position mit Ziel ist nicht mehr offen, und der Kurs war zuletzt schon nah am Ziel. */
  const shutText = o => ({ title: `${TB.market(o.idx)} ${o.dir === 'long' ? 'Long' : 'Short'}: Position geschlossen`, text: `Ihr Ziel lag bei ${num(o.goal, o.idx)}, der Kurs stand zuletzt bei ${num(o.price, o.idx)}. Das Ergebnis steht im Tagebuch.` });

  // ── Grund einer Bewegung, den die KI im Netz sucht ──
  const NAMES = { DE40: 'Deutscher Aktienindex DAX' };
  /** Was die KI erfährt: Markt, Richtung, Größe und Uhrzeit, nichts über Konto oder Trades. */
  const reasonText = ({ idx, d, price, ts }) => `Markt: ${NAMES[idx] || TB.market(idx)}. Der Kurs ist innerhalb von 15 Minuten um ${Math.abs(d / price * 100).toFixed(2)} Prozent ${d < 0 ? 'gefallen' : 'gestiegen'}. Uhrzeit: ${new Date(ts).toISOString().slice(0, 16).replace('T', ' ')} UTC.`;
  /** Nimmt nur den Text nach der letzten Suche, nur mit Quelle und nur, wenn er keinen Rat enthält. */
  function pick(content) {
    const last = content.findLastIndex(b => b.type === 'web_search_tool_result'), l = content.slice(last + 1).filter(b => b.type === 'text'), text = l.map(b => b.text).join('').replace(/\s+/g, ' ').trim();
    const urls = l.flatMap(b => b.citations || []).map(c => c.url).filter(Boolean);
    if (last < 0 || !urls.length || !text || text.length > 400 || /UNKLAR/.test(text) || /\b(du|dir|dich|dein\w*|sie sollten|man sollte|solltest|empfehl\w*|stop|stopp|gewinnmitnahme empfohlen)\b/i.test(text)) return null;
    try { return { text, source: new URL(urls[0]).hostname.replace(/^www\./, '') }; } catch { return null; }
  }
  const reasonNote = (idx, r) => ({ title: `Möglicher Grund: ${TB.market(idx)}`, text: `${r.text} Quelle: ${r.source}. Ob das der Auslöser war, ist nicht sicher.` });

  TB.wache = { EVENTS, END, BEFORE, SPAN, PAUSE, upcoming, due, swing, closes, norm, unusual, moves, where, eventText, moveText, affects, way, current, eventNews, agenda, briefing, clock, reasonText, pick, reasonNote, GOAL, priceOf, goalOf, nextOf, shutText, reached, goalKey, goalWhat, goalText };
  if (typeof module !== 'undefined') module.exports = TB.wache;
})(typeof window !== 'undefined' ? window : globalThis);
