// Oberfläche des Trading-Tagebuchs. Alle Zahlen kommen aus core.js.
(function () {
  'use strict';
  const TB = window.TB, S = TB.sample, C = TB.charts, $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ── Speicher: eigene Namen, damit sich die App nicht mit MM Racing auf derselben Adresse stört ──
  const KEY = 'tagebuch333.beispiel.v1', ENTRIES = 'tagebuch333.abgleich.v1', LOOK = 'tagebuch333.ansicht', NAVY = 'tagebuch333.ansicht.nexus';
  // Im Windows-Programm liegt der Stand in der Datenbank auf dem PC, sonst im Speicher des Browsers.
  const host = window.TB_HOST && window.chrome && window.chrome.webview, tell = m => host && host.postMessage(m);
  const load = (k, d) => { if (host) return window.TB_HOST.state[k] ?? d; try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const store = (k, v) => { if (host) { tell({ type: 'save', key: k, value: v }); return; } try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* Speicher gesperrt: gilt dann nur bis zum Schließen */ } };
  const blank = () => ({ marks: {}, notes: {}, checks: [], rules: {}, pics: {}, tones: {}, reviews: {}, ideas: {}, bot: null, scene: 'normal' });
  let user = Object.assign(blank(), load(KEY, {})), look = load(LOOK, 'auto');
  const Y = TB.sync, hosted = !host && /(^localhost$|github\.io$)/.test(location.hostname);
  const known = load(ENTRIES, {}), renewed = [Y.newRules(user, known), Y.phoneIsPlace(user)].some(Boolean);
  let entries = Y.track(known, user, Date.now()), link = { busy: false, error: '', last: null, qr: '', done: '', ...(host ? window.TB_HOST.sync : {}) };
  const save = () => { store(KEY, user); entries = Y.track(entries, user, Date.now()); store(ENTRIES, entries); soon(); };
  if (renewed) { store(KEY, user); store(ENTRIES, entries); }

  // ── Ansicht hell, dunkel, automatisch ──
  // Marco, 28.12.2026: Das iPhone soll aussehen wie NEXUS, und das gibt es nur dunkel. Deshalb stellt es sich einmal um, danach gilt wieder seine Wahl.
  if (hosted && innerWidth <= 820 && !load(NAVY, false)) { look = 'dark'; store(LOOK, look); store(NAVY, true); }
  const root = document.documentElement, media = matchMedia('(prefers-color-scheme: dark)');
  function applyLook() {
    const host = root.dataset.theme, dark = look === 'dark' || (look === 'auto' && (host ? host === 'dark' : media.matches)), v = dark ? 'dark' : 'light';
    if (root.dataset.look === v) return;
    root.dataset.look = v;
    tell({ type: 'look', dark });
    let m = $('meta[name=theme-color]'); if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.append(m); }
    m.content = innerWidth <= 820 ? '#0B1220' : dark ? '#0A1218' : '#F4F6F9';
    if (data) draw();
  }
  media.addEventListener('change', applyLook);
  new MutationObserver(applyLook).observe(root, { attributeFilter: ['data-theme'] });

  // ── Daten ──
  // Solange kein Konto verbunden ist, zeigt das Tagebuch erfundene Beispieldaten. K ist der Stand des echten Kontos.
  const base = S.build(), IDXS = TB.konto.MARKETS, SNAP = 'tagebuch333.stand';
  let data = null, K = null, today = S.TODAY, acct = (host && window.TB_HOST.konto) || {};
  const REAL = 'tagebuch333.echt', pending = () => !K && (host ? !!acct.login : hosted && !!Y.phone.pairing() && localStorage.getItem(REAL) === '1');
  let flaw = ''; // Warum gerade keine Kontodaten übernommen wurden
  let pcStand = null; // Nur am iPhone: der letzte Stand vom PC, ohne das selbst Geholte
  const withTrip = s => { if (!hosted || !TB.konto.valid(s)) return s; pcStand = s; return TB.unterwegs.overlay(s); };
  let live = null; // Nur am iPhone: die offenen Positionen, eben bei Capital.com nachgesehen. Gilt, solange kein neuerer Stand da ist
  const lively = () => !!live && !!K && (live.at > K.synced || Date.now() - live.at < 30000); // Die Uhr am PC kann etwas vorgehen
  function takeSnapshot(s) { if (!s) return false; if (!TB.konto.valid(s)) { flaw = `Die Kontodaten sind angekommen, aber unlesbar. Betroffen: ${TB.konto.flaw(s)}.`; return false; } flaw = ''; const first = !K; K ||= TB.konto.create(); K.take(s); if (first) for (const k in lageCache) delete lageCache[k]; return true; }
  function refresh() {
    if (K) return refreshReal();
    const t = S.today(user.scene), rules = { ...TB.DEFAULT_RULES, ...user.rules }, trades = [...base.trades, ...t.trades].sort((a, b) => a.entryTs - b.entryTs);
    const marks = { ...base.marks, h1: { place: 'desk', plan: 'plan', setup: 'break' } };
    for (const id in user.marks) marks[id] = { ...marks[id], ...user.marks[id] };
    const checks = user.checks.filter(c => c.scene === user.scene), opened = checks.filter(c => c.result === 'opened');
    data = { salts: t.salts, trades, marks, rules, now: t.now, synced: t.syncedTs, breaks: TB.findBreaks(trades, rules, marks), checks, opened, state: TB.dayState(trades, today, rules, opened) };
  }
  function refreshReal() {
    const now = Date.now(), day = TB.dayOf(now), rules = { ...TB.DEFAULT_RULES, ...user.rules }, quick = lively() ? TB.unterwegs.current(K.trades, live) : null, trades = TB.group.build(quick ? quick.trades : K.trades, user.marks);
    K.show(trades);
    if (day !== today) { today = day; resetPeriods(); }
    const all = user.checks.filter(c => c.scene === 'real'), opened = all.filter(c => c.result === 'opened'), hit = TB.konto.match(opened, K.trades), said = {};
    for (const c of opened) if (hit[c.id]) said[hit[c.id].id] = { place: c.place, setup: c.setup, form: c.form, hold: c.hold };         // Was beim Check gesagt wurde, muss nicht noch einmal eingegeben werden
    const marks = TB.group.marksOf(trades, said), own = TB.group.marksOf(trades, user.marks);
    for (const id in own) marks[id] = { ...marks[id], ...own[id] };
    const checks = all.filter(c => TB.dayOf(c.ts) === today), waiting = opened.filter(c => !hit[c.id] && TB.dayOf(c.ts) === today);
    data = { trades, marks, rules, now, synced: K.synced, valued: quick && !quick.book ? live.at : K.synced, breaks: TB.findBreaks(trades, rules, marks), checks, opened: waiting, state: TB.dayState(trades, today, rules, waiting) };
  }
  // ── Marktlage beim Einstieg: Der PC hält sie für jeden neuen Trade fest, das iPhone bekommt sie mit dem Stand ──
  const FACTS = 'tagebuch333.lage'; let facts = host ? load(FACTS, {}) : {};
  const factsOf = t => (host ? facts : K ? K.facts : {})[t.id] || null;
  /** Kamen zu einem frischen Trade Kerzen nach, die beim Festhalten fehlten? Dann stimmt die festgehaltene Lage nicht. */
  const grown = t => { if (data.now - t.entryTs > 5 * TB.DAY) return false; const b = barsTo(t.idx, t.entryTs); return !!b && b.list.length > (facts[t.id].n || 0); };
  function record() {
    if (!host || !K) return;
    let n = 0;
    for (const t of data.trades) {
      if (t.entryTs < TB.FRESH || (facts[t.id] && facts[t.id].v >= 4 && !grown(t)) || !K.past(t.idx, t.entryTs)) continue; // Einträge aus der älteren Rechnung werden neu gerechnet, solange die Kurse da sind
      const f = situation(t.idx, t.entryTs);
      if (f && t.entryTs - f.at < 15 * TB.MIN) { facts = { ...facts, [t.id]: f.z ? { ...f, ...TB.zonen.entry(f.z, t.dir, TB.group.legsOf(t)[0].entry) } : f }; n++; } // Bei einer Lücke in den Kursen lieber nichts als eine alte Lage
    }
    if (n) store(FACTS, facts);
  }
  // ── Vorschlag für Stop und Ziele (vorschlag.js): Marco sagt Daytrade oder Swing, das Programm rechnet. Der erste Vorschlag bleibt am Trade stehen ──
  const VS = TB.vorschlag;
  /** Rechnet mit den Kursen bis zum Einstieg. null, solange sie fehlen. */
  function suggest(idx, dir, entry, ts, hold, salt) {
    const b = barsTo(idx, ts, salt), last = b && b.list[b.list.length - 1]; if (!last || ts - last.ts > 65 * TB.MIN) return null;
    return VS.suggest({ idx, dir, entry, ts, bars: b.list, m: lage(idx, ts, salt), spread: spreadOf(idx), hold });
  }
  /** Der gespeicherte Vorschlag eines Trades, wenn er zur Wahl passt. */
  const adviceOf = t => { const m = data.marks[t.id] || {}, v = m.hold ? VS.read(m.rat) : null; return v && v.hold === m.hold ? v : null; };
  /** Einstieg, von dem der Vorschlag ausgeht. In der Rückschau der erste: Den Schnitt aus späteren Einstiegen kannte beim Eröffnen niemand. */
  const entryOf = t => (TB.isOpen(t) ? TB.openEntry(t) ?? t.entry : TB.group.legsOf(t)[0].entry);
  /** Hält fehlende Vorschläge fest, sobald die Kurse da sind. Bei offenen Trades wird Ziel 1 zum Teilziel, außer Marco hat selbst eins eingetragen. */
  function settle() {
    let n = 0;
    for (const t of data.trades) {
      const m = data.marks[t.id] || {}; if (!VS.HOLD[m.hold] || adviceOf(t) || (!TB.isOpen(t) && data.now - t.entryTs > 25 * TB.DAY)) continue;
      const v = suggest(t.idx, t.dir, entryOf(t), t.entryTs, m.hold, t.salt); if (!v) continue;
      const from = VS.read((VS.turns(m.turn).find(x => x.rat) || {}).rat); if (from) v.stop = from.stop; // Marcos Regel vom 26.12.2026: Beim Überführen bleibt der Stop, nur die Ziele wechseln
      const old = VS.read(m.rat); gather(t.id); const u = user.marks[t.id] ||= {}; u.hold = m.hold; u.rat = VS.write(v); n++;
      if (K && TB.isOpen(t) && (!m.goal || (old && m.goal === String(old.goals[0].level)))) u.goal = String(v.goals[0].level);
    }
    if (n) { save(); refresh(); }
  }
  // ── Vier Ausstiege im Vergleich: Der PC rechnet jeden abgeschlossenen neuen Trade nach, das iPhone bekommt das Ergebnis ──
  const EXITS = 'tagebuch333.ausstieg', X = TB.ausstieg, tried = new Map(); let exits = host ? load(EXITS, {}) : {}, turn = null;
  /** Ergebnis eines Trades: { why } ohne Vergleich, { state: 'wartet' } vor der Rechnung oder das Ergebnis aus ausstieg.js. */
  function exitOf(t) {
    const p = X.plan(t); if (!p || p.why) return p;
    const e = (host ? exits : K ? K.exits : {})[t.id]; return e && e.key === p.key ? e : { state: 'wartet' };
  }
  /** Fragt der Reihe nach die Minutenkurse der Trades ab, deren Vergleich noch offen ist, jeden höchstens alle zehn Minuten. */
  function replay() {
    if (!host || !K || (turn && Date.now() - turn.ts < TB.MIN)) return;
    turn = null;
    for (const t of data.trades) {
      const e = exitOf(t); if (!e || e.why || e.state === 'fertig' || Date.now() - (tried.get(t.id) || 0) < 10 * TB.MIN) continue;
      const p = X.plan(t); tried.set(t.id, Date.now()); turn = { id: t.id, ts: Date.now() };
      tell({ type: 'minuten', id: t.id, epic: t.idx, from: p.start, to: p.end }); return;
    }
  }
  function gotMinutes(m) {
    if (!turn || turn.id !== m.id) return;
    turn = null;
    const t = data.trades.find(x => x.id === m.id), p = t && X.plan(t);
    if (p && !p.why) {
      const now = Date.now(), one = JSON.parse(m.minuten).bars.map(([ts, o, h, l, c, sp]) => ({ ts, o, h, l, c, sp }));
      const e = X.compare(p, X.merge(one, K.candles(t.idx, p.start, p.end, true) || [], K.spread[t.idx], now), now);
      if (JSON.stringify(e) !== JSON.stringify(exits[t.id])) { exits = { ...exits, [t.id]: e }; store(EXITS, exits); redraw(); soon(); }
    }
    replay();
  }
  /** Für das iPhone: ältere Einträge nur mit dem, was die Auswertung braucht. */
  const slimFacts = now => Object.fromEntries(Object.entries(facts).map(([id, f]) => [id, now - f.at < 30 * TB.DAY ? f : { v: f.v, at: f.at, price: f.price, h1: f.h1, h4: f.h4, asia: f.asia, zone: f.zone, spot: f.spot }]));
  /** Marktlage zum Zeitpunkt ts, klein genug zum Speichern: Handelszeiten und Ereignisse, dazu Zonen, Trend und Level je Zeiteinheit unter z. */
  function situation(idx, ts) {
    const m = lage(idx, ts), f = m && m.m5 && TB.lage.facts(m); if (!f) return null;
    const n = barsTo(idx, ts).list.length, z = zones(idx, ts), { buy, sell, atr, pattern, early, ...rest } = f;
    return z ? { ...rest, v: 4, n, h1: z.bias.h1, h4: z.bias.h4, m5: z.bias.m5, z } : { ...f, v: 4, n };
  }
  /** Kerzen für einen Trade: fertig, unterwegs vom Programm oder auf diesem Gerät nicht vorhanden. */
  const asked = new Set();
  function candles(idx, from, to, fine) {
    const l = K.candles(idx, from, to, fine); if (l || !host) return l;
    const key = [idx, from, to].join(); if (!asked.has(key)) { asked.add(key); tell({ type: 'bars', epic: idx, from, to }); }
    return null;
  }
  /** Marktlage eines Markts, gerechnet aus den Kerzen bis zum Zeitpunkt ts. */
  const lageCache = {}, zoneCache = {};
  function lage(idx, ts, salt) {
    const b = barsTo(idx, ts, salt);
    return !b ? K.savedLage(idx, ts) : (lageCache[b.key] ||= TB.lage.read(b.list));
  }
  /** Zonen, Trend und Level zum selben Zeitpunkt. Ohne durchgehend feine Kurse, also auf dem iPhone, gibt es sie nur am Trade gespeichert. */
  function zones(idx, ts, salt) {
    const b = barsTo(idx, ts, salt); if (!b || (K && !host)) return null;
    if (!(b.key in zoneCache)) zoneCache[b.key] = TB.zonen.read({ bars: b.list, ...(K ? K.wide(idx) : {}) }, b.list[b.list.length - 1].ts + TB.konto.STEP);
    return zoneCache[b.key];
  }
  /** Fertige Kerzen bis zum Zeitpunkt ts mit einem Schlüssel für die Zwischenspeicher, null ohne Kurse. */
  function barsTo(idx, ts, salt) {
    if (K) {
      const from = K.lageFrom(ts), l = K.candles(idx, from, ts, false) || candles(idx, from, ts + TB.DAY, false), list = l && l.filter(x => x.ts + TB.konto.STEP <= ts);
      return list && list.length ? { list, key: [idx, list.length, list[list.length - 1].ts, K.wide(idx).d ? 1 : 0].join() } : null;
    }
    const day = TB.dayOf(ts), key = [idx, ts, salt].join(), bars = []; let d = TB.addDays(day, -24);
    for (; d < day; d = TB.addDays(d, 1)) if (TB.weekday(d) < 5) bars.push(...S.bars(d, idx));
    if (TB.weekday(day) < 5) bars.push(...S.bars(day, idx, salt).filter(b => b.ts + S.STEP <= ts));
    return { list: bars, key };
  }
  /** Was der Kurschart zeigt: die festgehaltenen Zonen des Trades oder die gerade gerechneten. */
  function chartLage(t) {
    const m = lage(t.idx, t.entryTs, t.salt), f = factsOf(t), z = (f && f.z) || (m && m.last && zones(t.idx, t.entryTs, t.salt)); if (!z) return m;
    const near = dir => [dir === 'long' ? z.buy.box : z.sell.box, z.blocks.m5[dir][0]].filter(Boolean).map(b => ({ dir, lo: b.lo, hi: b.hi, ts: b.ts || 0 }));
    return { ...m, bands: [...near('long'), ...near('short')] };
  }
  /** Nur was der Kurschart eines Trades von der Marktlage zeigt, klein genug für den Abgleich. */
  const slimLage = t => { const m = K.candles(t.idx, K.lageFrom(t.entryTs), t.entryTs, false) && chartLage(t); return m && m.last ? { last: { c: m.last.c }, prev: m.prev, bands: m.bands, h1: { zones: ['long', 'short'].map(d => TB.lage.nearest(m, d)).filter(Boolean) } } : null; };
  const nowArgs = idx => { const ts = Math.min(data.now, data.synced); return [idx, ts, !K && TB.dayOf(ts) === today ? data.salts[idx] : '']; }, lageNow = idx => lage(...nowArgs(idx));
  const closed = () => data.trades.filter(t => !TB.isOpen(t)), byId = id => data.trades.find(t => t.id === id) || data.trades.find(t => t.legs && t.legs.some(l => l.id === id)), good = t => !data.breaks[t.id].length;
  const since = p => TB.periodFrom(p, data.now), within = p => { const s = since(p); return t => (p === 'fresh' ? t.entryTs >= s : t.exitTs > s); }, inPeriod = p => closed().filter(within(p));
  const flowsIn = p => { const s = since(p); return K ? K.flows.filter(f => f.ts > s) : []; }, restIn = p => { const s = since(p); return K ? K.rest.filter(x => x.ts > s) : []; }, net0 = l => TB.sum(l.map(t => t.net || 0));
  const balanceBefore = p => { const s = since(p), b = K ? K.start : S.START_BALANCE; return b == null ? null : b + net0(closed().filter(t => !within(p)(t))) + (K ? TB.sum([...K.flows, ...K.rest].filter(f => f.ts <= s).map(f => f.amount)) : 0); };
  const spreadOf = idx => (K ? K.spread[idx] : S.IDX[idx].spread);

  // ── Abgleich zwischen PC und iPhone ──
  const ready = () => (host ? link.account && link.paired : hosted && Y.phone.pairing() && Y.phone.signedIn()), mine = () => JSON.stringify({ v: 1, sent: Date.now(), entries, app: TB.VERSION, ...(host ? { gave: load(GAVE, null) } : { lacks: lacking() }), ...(host ? { login: !!acct.login || !!K } : {}), ...(host && K ? { konto: { ...K.pack(Date.now(), slimLage), test, insight, reports, wissen: know, facts: slimFacts(Date.now()), exits, earlier: earlier && earlier.found, calendar: values } } : {}) });
  function take(theirs) {
    const all = Y.merge(entries, theirs.entries), changed = JSON.stringify(Y.flatten(Y.expand(all, ''))) !== JSON.stringify(Y.flatten(Y.expand(entries, '')));
    entries = all; store(ENTRIES, entries);
    if (changed) { user = Y.expand(entries, user.scene); store(KEY, user); refresh(); }
    link.app = theirs.app || 'älter'; if (host) link.lacks = Array.isArray(theirs.lacks) ? theirs.lacks.map(String) : null; else link.gave = theirs.gave || null;
    if (hosted && (theirs.login || theirs.konto)) localStorage.setItem(REAL, '1');
    if (hosted && !theirs.konto) flaw = 'Der PC hat beim letzten Abgleich keine Kontodaten mitgeschickt.' + (theirs.login ? ' Er lädt sie vermutlich noch.' : ' Prüf dort unter Einstellungen, ob Capital.com verbunden ist.');
    if (hosted && theirs.konto && takeSnapshot(withTrip(theirs.konto))) { try { localStorage.setItem(SNAP, JSON.stringify(theirs.konto)); } catch { /* Kein Platz: gilt dann bis zum Schließen */ } refresh(); }
    link.last = theirs.sent;
  }
  /** Neu zeichnen, ohne eine laufende Eingabe zu stören. */
  const redraw = () => { if (ck) return; if (/TEXTAREA|INPUT/.test(document.activeElement.tagName)) parts(); else draw(); };
  /** Während der Eingabe: nur Nachbereitung und Sprachnotizen neu zeichnen, das Feld bleibt unberührt. */
  function parts() {
    for (const e of $$('#view [data-tones]')) { const t = byId(e.dataset.id); if (t) e.innerHTML = tonesIn(t, e.dataset.tones); }
    const e = $('#nach'), t = e && byId(e.dataset.id); if (t) e.outerHTML = vReview(t);
  }
  let timer = 0, again2 = false;
  const soon = () => { if (!ready()) return; clearTimeout(timer); timer = setTimeout(sync, 4000); };
  async function sync() {
    if (!ready()) return;
    if (link.busy) { again2 = true; return; }
    link.busy = true;
    if (host) return tell({ type: 'sync', text: mine() });
    try { await sendPics(); await Y.phone.exchange(t => { take(t); return mine(); }); link.error = ''; takeAccess(); } catch (e) { link.error = navigator.onLine === false || e instanceof TypeError ? 'Gerade kein Internet. Der Abgleich läuft weiter, sobald es wieder da ist.' : e.message; }
    finished();
  }
  // ── Zugänge: Der PC übergibt sie auf Klick, das iPhone übernimmt, was ihm fehlt, und löscht die Übergabe ──
  const GAVE = 'tagebuch333.uebergabe'; let carry = { busy: false, tried: null, errors: [], said: '' };
  const lacking = () => [['Capital.com', trip.login], ['KI-Assistent', ki.login], ['Natürliche Stimme', vox.login], ['Prognosewerte', fore.login], ['Meldungen unterwegs', guard.linked]].filter(x => !x[1]).map(x => x[0]);
  async function takeAccess(again) {
    const gave = link.gave; if (!hosted || carry.busy || !gave || gave === load(GAVE, null) || (!again && carry.tried === gave)) return;
    carry = { busy: true, tried: gave, errors: [], said: '' }; const got = [], none = [], show = () => { if (route()[0] === 'mehr') redraw(); }; show();
    /** Jeder Zugang wird geprüft wie von Hand eingegeben. Was schon verbunden ist, bleibt, wie es ist. */
    const step = async (name, has, value, connect) => { if (has) return; if (!value) { none.push(name); return; } try { await connect(value); got.push(name); } catch (e) { carry.errors.push(`${name}: ${e.message}`); } show(); };
    try {
      const a = await Y.phone.access.get();
      if (a) {
        await step('Capital.com', trip.login, a.capital, async l => { await TB.unterwegs.connect(l); Object.assign(trip, TB.unterwegs.status(), { typed: null, formError: '', error: '', halted: false }); });
        await step('KI-Assistent', ki.login, a.ki, async k => { await TB.direkt.connect(k); Object.assign(ki, TB.direkt.status(), { formError: '' }); });
        await step('Natürliche Stimme', vox.login, a.stimme, async k => { const l = await TB.stimme.connect(k); Object.assign(vox, TB.stimme.status()); gotVoices(l); });
        await step('Prognosewerte', fore.login, a.werte, async k => { const d = Date.now(); await EP.fetchText([d, d + TB.DAY].map(t => new Date(t).toISOString().slice(0, 10)), k); Object.assign(fore, { login: true, formError: '', error: '' }); askValues(); });
        if (trip.login || !a.capital) await step('Meldungen unterwegs', guard.linked, trip.login && a.dienst, async u => { await TB.dienst.join(u, TB.unterwegs.login()); Object.assign(guard, { linked: true, typed: null, formError: '' }); });
      }
      if (!carry.errors.length) { if (a) await Y.phone.access.drop(); store(GAVE, gave); }
      if (got.length) carry.said = `Vom PC übernommen: ${got.join(', ')}.`; if (none.length) carry.errors.push(`Auf dem PC nicht hinterlegt: ${none.join(', ')}.`);
    } catch (e) { carry.errors.push(e instanceof TypeError ? 'Gerade kein Internet.' : e.message); }
    carry.busy = false; if (got.length) { soon(); watchNow(); travel(); } show();
  }
  function vAccess() {
    const p = t => `<p class="soft">${t}</p>`;
    if (host) return !link.paired || link.qr ? '' : `<h2 style="margin-top:20px">Zugänge fürs iPhone</h2>${p(link.lacks && !link.lacks.length ? 'Auf dem iPhone sind alle Zugänge eingerichtet.' : `${link.lacks ? `Auf dem iPhone fehlen: ${link.lacks.map(esc).join(', ')}. ` : ''}Der PC gibt seine Zugänge verschlüsselt ans iPhone. Danach nutzen beide Geräte dieselben Schlüssel.`)}${link.handed ? p('Übergeben. Öffne jetzt AXIOM am iPhone und warte kurz.') : ''}${link.lacks && !link.lacks.length ? '' : `<div class="chips"><button type="button" class="btn" data-act="handover" ${link.busy ? 'disabled' : ''}>Zugänge ans iPhone übergeben</button></div>`}`;
    if (!Y.phone.signedIn()) return ''; const l = lacking(), wait = link.gave && link.gave !== load(GAVE, null);
    return `${carry.busy ? p('Übernimmt die Zugänge vom PC … Lass AXIOM so lange offen.') : l.length ? p(`Hier fehlen noch: ${l.map(esc).join(', ')}.${wait ? '' : ' Klicke am PC in den Einstellungen auf „Zugänge ans iPhone übergeben“.'}`) : ''}${carry.said ? `<p class="soft" role="status">${esc(carry.said)}</p>` : ''}${carry.errors.map(e => `<p class="neg" role="alert">${esc(e)}</p>`).join('')}${wait && carry.errors.length && !carry.busy ? '<div class="chips"><button type="button" class="btn second" data-act="moveagain">Noch einmal übernehmen</button></div>' : ''}`;
  }
  // ── Regeltest: läuft auf dem PC, das iPhone zeigt das letzte Ergebnis ──
  const TEST = 'tagebuch333.regeltest', test0 = host ? load(TEST, null) : null;
  let test = test0, run = null; // run: laufende Rechnung { w, queue, idx, error }
  function startTest() {
    const w = new Worker('js/regeltest.js'), queue = [...IDXS], next = from => tell({ type: 'testbars', epic: run.idx, from });
    run = { w, queue, idx: queue.shift(), next, after: null };
    w.onmessage = e => {
      if (e.data.result) { test = e.data.result; store(TEST, test); w.terminate(); run = null; soon(); return redraw(); }
      if (run.after != null) return next(run.after);
      if (run.queue.length) { run.idx = run.queue.shift(); redraw(); return next(0); }
      w.postMessage({ end: true });
    };
    w.onerror = () => { w.terminate(); run = { error: 'Der Test ist abgebrochen. Starte ihn noch einmal.' }; redraw(); };
    next(0);
  }
  function testBars(m) { if (!run || !run.w || m.idx !== run.idx) return; run.after = m.next; run.w.postMessage({ idx: m.idx, bars: m.bars }); }

  // ── Bilder zu Trades ──
  const PEND = 'tagebuch333.bilder', shown = new Map(), pend = f => { try { localStorage.setItem(PEND, JSON.stringify(f(JSON.parse(localStorage.getItem(PEND)) || []))); } catch { /* Speicher gesperrt */ } };
  const waiting = () => { try { return JSON.parse(localStorage.getItem(PEND)) || []; } catch { return []; } };
  const isTone = k => k.startsWith('ton/'), goneTones = () => Object.keys(entries).filter(p => p.startsWith('ton/') && entries[p][1] === null).map(p => p.slice(4)); // Sprachnotizen warten in derselben Liste, mit „ton/“ davor
  let picError = ''; const cleared = new Set();
  const gonePics = () => Object.keys(entries).filter(p => p.startsWith('bild/') && entries[p][1] === null).map(p => p.slice(5));
  /** Legt neue Bilder vom iPhone ab, bevor der Stand hinausgeht. Klappt eins nicht, kommt es beim nächsten Mal dran. */
  async function sendPics() {
    const gone = gonePics();
    for (const id of gone) if (!cleared.has(id)) { cleared.add(id); shown.delete(id); await TB.bilder.box.del(id).catch(() => {}); }
    for (const id of waiting().filter(x => !isTone(x))) try { const d = gone.includes(id) ? null : await TB.bilder.box.get(id); if (d) await Y.phone.putPic(id, d); pend(l => l.filter(x => x !== id)); } catch { return; }
    for (const id of goneTones()) if (!cleared.has(id)) { cleared.add(id); tones2.delete(id); await TB.bilder.box.del(id).catch(() => {}); }
    for (const k of waiting().filter(isTone)) try { const id = k.slice(4), d = goneTones().includes(id) ? null : await TB.bilder.box.get(id); if (d) await Y.phone.putPic(id, d, 'ton'); pend(l => l.filter(x => x !== k)); } catch { return; }
  }
  /** Hängt Bilder an einen Trade. */
  async function addPics(files, trade, art, keys, sym) {
    picError = '';
    for (const f of files) try {
      const ts = Date.now(), d = await TB.bilder.prepare(f), id = TB.bilder.newId();
      if (host) tell({ type: 'picsave', id, data: d }); else { await TB.bilder.box.put(id, d); if (hosted) pend(l => [...l, id]); }
      shown.set(id, d); user.pics[id] = { trade, ts, ...(art ? { art } : {}), ...(sym ? { sym } : {}) }; save();
      fresh = { id, keys, ok: !host, said: null }; if (host) setTimeout(() => announce(true), 20000);
    } catch (e) { picError = e.message; if (keys) failed(); }
    redraw(); announce();
  }
  const asked2 = new Set();
  /** Holt ein Bild von diesem Gerät, am iPhone sonst aus OneDrive. */
  async function wantPic(id) {
    if (asked2.has(id)) return; asked2.add(id);
    if (host) return tell({ type: 'pic', id });
    let d = await TB.bilder.box.get(id).catch(() => null);
    if (!d && ready()) { d = await Y.phone.getPic(id).catch(() => null); if (d) await TB.bilder.box.put(id, d).catch(() => {}); }
    if (d) gotPic(id, d); else setTimeout(() => asked2.delete(id), 20000);
  }
  function gotPic(id, d) { shown.set(id, d); const b = $(`.shots [data-v="${id}"]`); if (b) b.innerHTML = picImg(id); }
  const picImg = id => shown.has(id) ? `<img src="data:image/jpeg;base64,${shown.get(id)}" alt="">` : '<span class="soft small">wird geladen</span>';
  const picsOf = trade => Object.entries(user.pics).filter(([, p]) => { const t = byId(trade); return p.trade === trade || (t && TB.group.legsOf(t).some(l => l.id === p.trade)); }).sort((a, b) => a[1].ts - b[1].ts);
  // Bilder aus TradingView: Marco kopiert sie dort selbst, das Tagebuch erinnert daran und ordnet sie zu
  const ART = { ein: 'Einstieg', auf: 'Aufstocken', ab: 'Reduzieren', aus: 'Ausstieg' }, LOOSE = 'offen', NEAR = 10 * TB.MIN, HOUR = 60 * TB.MIN, told = new Set(), noPic = new Set();
  /** Einstiege, Ausstiege und alles dazwischen (Marco, 23.12.2026: auch beim Aufstocken und Reduzieren), zu denen noch ein Bild fehlt. */
  const slots = near => (K ? data.trades : []).flatMap(t => TB.group.missing(t, picsOf(t.id).map(([, p]) => p)).filter(m => near(m.ts) && !noPic.has(m.key)).map(m => ({ t, ...m })));
  const loosePics = () => Object.entries(user.pics).filter(([, p]) => p.trade === LOOSE).sort((a, b) => a[1].ts - b[1].ts);
  /** Ordnet ein Bild erst zu, wenn die Positionen neuer sind als das Bild und nur ein Trade in Frage kommt. Sonst fragt das Tagebuch. */
  function placePics() {
    if (!host || !K) return;
    let any = false;
    for (const [, p] of loosePics()) {
      if (K.synced <= p.ts) continue;
      const l = slots(ts => Math.abs(ts - p.ts) <= NEAR).filter(x => !other(p, x.t)).sort((a, b) => Math.abs(a.ts - p.ts) - Math.abs(b.ts - p.ts));
      if (l.length && l.every(x => x.t === l[0].t)) { p.trade = l[0].t.id; p.art = l[0].art; any = true; }
    }
    if (any) save();
  }
  // Kürzel aus dem Fenstertitel, bei TradingView je nach Anbieter verschieden
  const SYMS = { DE40: /^(DE|GER)[34]0|^F?DAX|^GDAXI/, GOLD: /^GOLD|^XAU|^GC\d?!?$/, BTCUSD: /^BTC|^XBT/, FR40: /^FRA?40|^CAC|^PX1/, EU50: /^EU50|STOXX50|^SX5E|^ESTX/ };
  /** Nennt der Titel einen anderen Markt als den des Trades? Ohne Kürzel ist das unbekannt, also nein. */
  function other(p, t) { if (!p.sym) return false; const s = p.sym.split(':').pop(), m = Object.keys(SYMS).find(k => SYMS[k].test(s)); return m ? m !== t.idx : !!SYMS[t.idx]; }
  const symNote = (p, t) => (other(p, t) ? `<p class="note">Im Fenster stand ${esc(p.sym)}, der Trade ist ${esc(TB.market(t.idx))}. Prüfe bitte, ob das Bild stimmt.</p>` : '');
  // Das zuletzt eingefügte Bild: erst gespeichert, dann gemeldet, mit dem Trade, bei dem es liegt
  let fresh = null, moving = null;
  const failed = () => tell({ type: 'remind', title: 'Bild nicht gespeichert', text: picError });
  const dayAt = ts => `${TB.dayOf(ts) === today ? '' : short(TB.dayOf(ts)) + ' '}${hm(ts)} Uhr`;
  const whereIs = p => { const t = byId(p.trade); return t ? `${name(t)}, ${dayAt(t.entryTs)}${p.art ? `, ${ART[p.art]}` : ''}` : ''; };
  /** Meldet das Bild erst, wenn es sicher abgelegt ist und feststeht, ob ein Trade dazu passt. */
  function announce(late) {
    const p = fresh && user.pics[fresh.id];
    if (p && fresh.ok && fresh.said !== p.trade && (p.trade !== LOOSE || late || K.synced > p.ts)) {
      fresh.said = p.trade;
      if (fresh.keys) tell({ type: 'remind', title: p.trade === LOOSE ? 'Bild gespeichert, der Trade fehlt noch' : 'Bild gespeichert', text: p.trade === LOOSE ? `${p.sym ? `Im Fenster stand ${p.sym}. ` : ''}Klicke hier und wähle in AXIOM den Trade dazu.` : whereIs(p) });
    }
    showNew();
  }
  /** Steht auf jeder Seite oben: wohin ein neues Bild gehört oder wo es gelandet ist. */
  function vNew() {
    if (!K) return '';
    const id = moving && user.pics[moving] ? moving : (loosePics()[0] || [])[0], p = user.pics[id || (fresh || {}).id];
    if (!p) return '';
    if (id) {
      const l = data.trades.filter(t => t.entryTs <= p.ts + NEAR).slice(-6).reverse();
      return `<section class="card shotcard"><h2>Zu welchem Trade gehört das Bild?</h2><p class="soft small">${p.sym ? `${esc(p.sym)}, aufgenommen` : 'Eingefügt'} ${when(p.ts)}</p><div class="shots">${picButton(id, p)}</div><div class="chips" style="margin-top:12px">${l.map(t => `<button type="button" class="pick" data-act="picto" data-id="${esc(t.id)}" data-v="${id}">${name(t)}, ${dayAt(t.entryTs)}</button>`).join('') || '<span class="soft small">Es gibt noch keinen passenden Trade.</span>'}${id === moving ? '<button type="button" class="btn second" data-act="picstay">Abbrechen</button>' : ''}</div></section>`;
    }
    const t = byId(p.trade), [r, on] = route();
    if (!t || !fresh.ok || (r === 'trade' && byId(on) === t)) return '';
    return `<section class="card shotcard"><h2>Bild gespeichert</h2><p class="soft small">${whereIs(p)}</p><div class="shots">${picButton(fresh.id, p)}</div>${symNote(p, t)}<div class="chips" style="margin-top:12px"><a class="btn" href="#trade-${esc(t.id)}">Trade öffnen</a><button type="button" class="btn second" data-act="picmove" data-v="${fresh.id}">Anderem Trade zuordnen</button><button type="button" class="btn second" data-act="picdone">Fertig</button></div></section>`;
  }
  /** Setzt nur diese Karte neu, damit angefangene Notizen stehen bleiben. */
  function showNew() {
    const h = vNew(), body = $('#view .body'); let b = $('#new');
    if (!b) { if (!h || !body) return; b = document.createElement('div'); b.id = 'new'; body.prepend(b); }
    b.hidden = !h; b.innerHTML = h;
    for (const x of $$('#new [data-act=pic]')) if (!shown.has(x.dataset.v)) wantPic(x.dataset.v);
  }
  /** Warnungen des Tages. In den Beispieldaten gibt es keine. */
  const warnings = () => (K ? TB.warn.find(data.trades, today, data.rules, data.breaks, data.now) : []);
  /** Meldet neue Warnungen über Windows, zusammen in einer Meldung. Was länger als zehn Minuten her ist, etwa weil der PC aus war, steht nur noch auf „Heute“. */
  function remindWarn() {
    if (!host || !K) return false;
    const l = warnings().filter(w => data.now - w.ts < NEAR && !told.has(w.key)); if (!l.length) return false;
    for (const w of l) told.add(w.key);
    tell({ type: 'remind', title: l.length > 1 ? `${l.length} Warnungen` : l[0].title, text: l.map(w => (l.length > 1 ? `${w.title}: ` : '') + w.text).join('\n') });
    return true;
  }
  function vWarn() {
    const l = warnings(); if (!l.length) return '';
    const line = w => `<span><b>${esc(w.title)}</b><br><span class="soft small">${esc(w.text)}</span></span><span class="soft small num">${hm(w.ts)}</span>`;
    return `<section class="card" id="warn"><h2>Warnungen heute</h2><div class="rows">${l.map(w => (w.trade ? `<a href="#trade-${esc(w.trade)}">${line(w)}</a>` : `<div>${line(w)}</div>`)).join('')}</div></section>`;
  }
  // ── Wache über offene Trades (wache.js): Termine und ungewöhnliche Bewegungen ──
  const W = TB.wache, limits = {};
  /** Was eine ungewöhnliche Bewegung ist, je Markt einmal am Tag gerechnet. */
  function limitsOf(idx) { const l = K.candles(idx, data.now - 25 * TB.DAY, data.now, false); if (!l || !l.length) return null; const k = `${today}/${l.length > 2000}`; if (!limits[idx] || limits[idx].k !== k) limits[idx] = { k, v: W.norm(l) }; return limits[idx].v; }
  let quotes = { at: 0, by: {} }; // Kurse der offenen Positionen, eben von Capital.com
  const quote = raw => { quotes = { at: Date.now(), by: Object.fromEntries(TB.lenken.positions(raw).filter(p => p.price !== null).map(p => [`${p.idx}/${p.dir}`, p.price])) }; };
  /** Offene Trades mit ihren letzten Stops. price ist der letzte bekannte Kurs. */
  const openNow = () => data.trades.filter(TB.isOpen).map(t => {
    const legs = TB.group.legsOf(t).filter(TB.isOpen), l = K.candles(t.idx, data.now - 6 * 60 * TB.MIN, data.now, false), last = l && l[l.length - 1];
    return { t, idx: t.idx, dir: t.dir, entry: TB.openEntry(t) ?? t.entry, stops: legs.map(x => (x.stops && x.stops.length ? x.stops[x.stops.length - 1].level : x.stop) ?? null), net: TB.floating(t), price: (Date.now() - quotes.at < TB.MIN && quotes.by[`${t.idx}/${t.dir}`]) || (last && data.now - last.ts < 15 * TB.MIN ? last.c + (t.dir === 'short' ? K.spread[t.idx] || 0 : 0) : null) };
  });
  /** Bewegungen der letzten 24 Stunden, seit der Trade offen ist. Nur fertige Kerzen zählen. */
  const strong = l => [...new Set(l.map(o => o.idx))].flatMap(idx => {
    const mine = l.filter(o => o.idx === idx), from = Math.max(data.now - TB.DAY, Math.min(...mine.map(o => o.t.entryTs))), b = K.candles(idx, from - W.SPAN, data.now, false), lim = b && b.length ? limitsOf(idx) : null;
    return lim ? W.moves(W.closes(b.filter(x => x.ts + 5 * TB.MIN <= data.now)), lim, from).map(m => ({ m, l: mine })) : [];
  });
  const advise = (e, o) => { const a = TB.frueher.advice(earlierFound(), e.key, o); return a ? TB.frueher.adviceText(a, o) : ''; };
  /** Meldet am PC über Windows, was gerade ansteht oder geschieht. */
  function remindWatch() {
    if (!host || !K) return false;
    const l = openNow(), news = W.eventNews(l, data.now, k => told.has(k), k => told.add(k), advise); news.push(...goalNews(l));
    for (const x of strong(l)) { const k = `bewegung/${x.l[0].idx}`; if (data.now - x.m.ts < NEAR && !(data.now - (movedAt[k] || 0) < W.PAUSE)) { movedAt[k] = x.m.ts; news.push(W.moveText(x.m, x.l)); if (ki.login) { const o = x.l[0], id = `${o.idx}/${x.m.ts}`; reasons.set(id, null); tell({ type: 'grund', id, text: W.reasonText({ idx: o.idx, d: x.m.d, price: K.candles(o.idx, data.now - TB.DAY, data.now, false).at(-1).c, ts: x.m.ts }) }); } } }
    if (news.length) tellNews(news);
    return news.length > 0;
  }
  const tellNews = news => tell({ type: 'remind', ...(news.length === 1 && news[0].to ? { to: news[0].to } : {}), title: news.length > 1 ? `${news.length} Hinweise` : news[0].title, text: news.map(n => (news.length > 1 ? n.title + '. ' : '') + n.text).join('\n') });
  // ── Teilziel (wache.js): Erinnerung an den eigenen Plan. Die Regel goal steht in Prozent des ersten Risikos, 1 heißt aus; ein eigener Kurs steht am Trade ──
  const GOALS = 'tagebuch333.teilziele'; let goalsTold = load(GOALS, []);
  const goalPct = () => data.rules.goal ?? W.GOAL, ownGoal = t => (data.marks[t.id] || {}).goal, goalOf = t => W.goalOf(t, goalPct(), ownGoal(t));
  /** Zweites Ziel. Kommt das erste aus dem Vorschlag, ist es dessen Ziel 2, sonst das Doppelte des Stop-Abstands. */
  const nextOf = t => { const v = adviceOf(t); return W.nextOf(t, goalPct(), ownGoal(t), v && ownGoal(t) === String(v.goals[0].level) ? v.goals[1].level : null); };
  /** Am PC zählen auch Spitzen der letzten zehn Minuten, seit der Trade offen ist. */
  function goalNews(l) {
    const out = [];
    for (const o of l) {
      const key = g => `${o.t.id}/${W.goalKey(g)}`, first = goalOf(o.t), next = nextOf(o.t); if (!first) continue;
      const b = (K.candles(o.idx, Math.max(o.t.entryTs, data.now - 10 * TB.MIN), data.now, false) || []), add = o.dir === 'short' ? K.spread[o.idx] || 0 : 0;
      const hit = g => !!g && [o.price, ...b.map(x => (o.dir === 'long' ? x.h : x.l + add))].some(p => W.reached(o.dir, g.level, p)), g = hit(next) ? next : hit(first) ? first : null;
      if (!g || goalsTold.includes(key(g)) || (!g.second && !g.own && TB.partial(o.t))) continue;
      goalsTold = [...new Set([...goalsTold, key(first), key(g)])].slice(-100); store(GOALS, goalsTold); out.push({ ...W.goalText(o, g), to: 'trade-' + o.t.id }); // Wer beim zweiten Ziel ist, braucht keine Erinnerung ans erste mehr
    }
    // Von Capital.com am Ziel geschlossen
    for (const t of data.trades) for (const x of TB.group.legsOf(t)) { const k = `zu/${x.id}`; if (TB.isOpen(x) || x.exitReason !== 'target' || data.now - x.exitTs > NEAR || goalsTold.includes(k)) continue; goalsTold = [...goalsTold, k].slice(-100); store(GOALS, goalsTold); out.push({ title: `${TB.market(t.idx)} ${t.dir === 'long' ? 'Long' : 'Short'}: am Ziel geschlossen`, text: `${TB.lenken.lot(x.size)} bei ${px(x.exit)}${x.net == null ? '' : `, Ergebnis ${sign(x.net, 0)}${nf(x.net, 0)} $`}.`, to: 'trade-' + t.id }); }
    return out;
  }
  /** Was der Dienst unterwegs für die offenen Trades wissen muss: Teilziele und, für die Empfehlung vor Terminen, die früheren Weiten. */
  const goalPlan = () => ({ pct: goalPct(), rules: brakeRules(), widths: TB.frueher.slim(earlierFound()), deals: Object.fromEntries(data.trades.filter(TB.isOpen).flatMap(t => TB.group.legsOf(t).filter(TB.isOpen).map(l => [l.id, { stop: l.stop ?? null, own: W.priceOf(ownGoal(t)), next: (nextOf(t) || {}).level ?? null, done: TB.partial(t), ...((data.marks[t.id] || {}).hold === 'swing' ? { hold: 'swing' } : {}) }]))) });
  let goalsSent = '', goalsBusy = false;
  async function sendGoals() {
    if (!hosted || !K || !guard.linked || goalsBusy) return; const p = goalPlan(), j = JSON.stringify(p); if (j === goalsSent) return;
    goalsBusy = true; try { const s = await TB.dienst.plan(p); goalsSent = j; if (guard.state && s.bremse) { guard.state = { ...guard.state, bremse: s.bremse }; if (route()[0] === 'mehr') redraw(); } } catch { /* Ohne Netz oder mit älterem Dienst: beim nächsten Stand noch einmal */ } goalsBusy = false;
  }
  const goalLine = (o, g) => { const s = o.dir === 'long' ? 1 : -1, d = o.price == null ? null : s * (g.level - o.price); return `${px(g.level)}${goalsTold.includes(`${o.t.id}/${W.goalKey(g)}`) || (d != null && d <= 0) ? ', erreicht' : d == null ? '' : `, noch ${nf(d, 1)} Punkte`}`; };
  /** Karte am offenen Trade. */
  function vGoal(t) {
    if (!K || !TB.isOpen(t)) return '';
    const o = openNow().find(x => x.t === t), g = goalOf(t), g2 = nextOf(t), own = g && g.own;
    return `<section class="card" id="goal"><h2>Teilziel</h2>${g ? `<div class="rows"><div><span>${own ? 'Dein eigener Kurs' : W.goalWhat(g)}</span><b class="num">${goalLine(o, g)}</b></div>${g2 ? `<div><span>Danach, für den Rest<br><span class="soft small">${W.goalWhat(g2)}</span></span><b class="num">${goalLine(o, g2)}</b></div>` : ''}</div>` : `<p class="soft">${goalPct() < 50 ? 'Die Erinnerung ist ausgeschaltet. Mit einem eigenen Kurs gilt sie nur für diesen Trade.' : 'Ohne geplanten Stop lässt sich keins berechnen. Trag einen eigenen Kurs ein.'}</p>`}
      <div class="chips" style="margin-top:12px"><input type="text" inputmode="decimal" id="goalpx" aria-label="Eigener Kurs" placeholder="Eigener Kurs" autocomplete="off"><button type="button" class="btn" data-act="goalset" data-id="${esc(t.id)}">Speichern</button>${own ? `<button type="button" class="btn second" data-act="goaloff" data-id="${esc(t.id)}">Eigenen Kurs löschen</button>` : ''}</div>${ui.goalError ? `<p class="neg" role="alert">${esc(ui.goalError)}</p>` : ''}</section>`;
  }
  // ── Trade managen (lenken.js): Jeder Knopf zeigt zuerst, was genau passiert. Erst „Jetzt ausführen“ schickt es ab ──
  const L = TB.lenken; let mg = null, steerNo = 0, demo = { busy: false, error: '', list: null }; const asked3 = new Map(), gone = new Set(); // gone: eben geschlossen, bis der neue Stand da ist
  /** Führt Schritte aus oder liest nur den Stand: am PC das Programm, am iPhone der eigene Dienst. */
  const steer = (isDemo, steps) => (host ? new Promise((ok, no) => { const nr = ++steerNo; asked3.set(nr, m => (m.error ? no(new Error(m.error)) : ok(m))); tell({ type: 'lenken', nr, demo: isDemo, steps }); }) : TB.dienst.steer(isDemo, steps));
  function steered(m) { const f = asked3.get(m.nr); asked3.delete(m.nr); if (f) f(m); }
  const mgOf = t => (mg && mg.ids.some(id => idsOf(t).includes(id)) ? mg : null), idsOf = t => t.ids || TB.group.legsOf(t).filter(TB.isOpen).map(l => l.id);
  const mgDraw = () => { if (['trade', 'mehr'].includes(route()[0]) && !ck) draw(); };
  /** Schritt eins: die Positionen von eben holen und daraus den Plan zeigen. */
  async function mgAsk(t, kind, id) {
    if (mg && mg.busy) return; const typed = (mgOf(t) || {}).typed || {}, value = W.priceOf(typed[kind]), next = t.demo ? W.goalOf(t, 200, null) : nextOf(t);
    const me = mg = { ids: idsOf(t), demo: !!t.demo, kind, typed, busy: true, plan: null, results: null, error: '' };
    try {
      const l = L.positions((await steer(me.demo, [])).positions).filter(p => me.ids.includes(p.id)), aim = next && roundPx(next.level);
      me.plan = L.plan(kind, l, { next: aim, value, id, costs: t.demo ? {} : Object.fromEntries(TB.group.legsOf(t).map(x => [x.id, x.financing])) }); me.error = me.plan.error; me.at = Date.now();
    } catch (e) { me.error = e.message; }
    me.busy = false; if (mg === me) mgDraw();
  }
  const roundPx = v => { const u = 10 ** Math.max(0, 5 - Math.ceil(Math.log10(v))); return Math.round(v * u) / u; };
  /** Schritt zwei: genau das ausführen, was gezeigt wurde. */
  async function mgGo() {
    const me = mg; if (!me || me.busy || !me.plan || !me.plan.steps.length) return; me.busy = true; me.sent = true;
    try { const r = await steer(me.demo, me.plan.steps); me.results = r.results; for (const x of r.results) if (x.ok && x.do === 'close') gone.add(x.id); me.typed = {}; if (me.demo) demo.list = r.positions ? L.trades(L.positions(r.positions)) : demo.list; }
    catch (e) { me.error = `${e.message} Ob etwas ausgeführt wurde, ist nicht sicher. Sieh bei Capital.com nach.`; }
    me.busy = false; me.plan = null; if (mg === me) mgDraw(); if (hosted && !me.demo) peek(true);
  }
  function vManage(t) {
    if (!t.demo && (!K || !TB.isOpen(t))) return '';
    const id = esc(t.id), m = mgOf(t), box = x => `<section class="card" ${t.demo ? '' : 'id="lenken"'}><h2>${t.demo ? `${name(t)}, Demokonto` : 'Trade managen'}</h2>${x}</section>`, b = (kind, l, second, leg) => `<button type="button" class="btn${second ? ' second' : ''}" data-act="mg" data-id="${id}" data-v="${kind}"${leg ? ` data-leg="${esc(leg)}"` : ''} ${mg && mg.busy ? 'disabled' : ''}>${l}</button>`;
    if (!host && !(hosted && TB.dienst.linked())) return hosted ? box('<p class="soft">Am iPhone laufen die Knöpfe über deinen Internetdienst. Er ist hier noch nicht verbunden.</p><div class="chips" style="margin-top:12px"><a class="btn link" href="#mehr">Zu den Einstellungen</a></div>') : '';
    if (m && m.busy) return box(`<p class="soft" role="status">${m.sent ? 'Wird ausgeführt und geprüft …' : 'Holt den Stand von eben …'}</p>`);
    if (m && m.plan && m.plan.steps.length) return box(`<p style="margin-top:6px"><b>${m.demo ? 'Demokonto' : 'Echtes Konto'}.</b> Das passiert jetzt:</p><ul class="todo">${m.plan.lines.map(x => `<li>${esc(x)}</li>`).join('')}</ul><div class="chips" style="margin-top:12px"><button type="button" class="btn" data-act="mggo">Jetzt ausführen</button><button type="button" class="btn second" data-act="mgno">Abbrechen</button></div>`);
    const said = m && m.results ? (() => { const bad = m.results.filter(r => !r.ok); return `<p class="note" role="status">${bad.length ? `<b>${m.results.length - bad.length} von ${m.results.length} Schritten ausgeführt.</b> ${[...new Set(bad.map(r => esc(r.error)))].join(' ')}` : '<b>Ausgeführt</b> und bei Capital.com geprüft.'}</p>`; })() : '';
    const legs = t.demo ? t.open : TB.group.legsOf(t).filter(l => TB.isOpen(l) && !gone.has(l.id)).map(l => ({ id: l.id, size: TB.rest(l), entry: l.entry, upl: l.openNet })), took = !t.demo && (TB.partial(t) || idsOf(t).some(x => gone.has(x))), many = legs.length > 1, f = (kind, l, ph) => `<div class="chips mgline"><input type="text" inputmode="decimal" data-mg="${kind}" data-id="${id}" aria-label="${ph}" placeholder="${ph}" autocomplete="off" value="${esc(((m || {}).typed || {})[kind])}">${b(kind, l, true)}</div>`;
    return box(`${said}${m && m.error ? `<p class="neg" role="alert">${esc(m.error)}</p>` : ''}<div class="chips" style="margin-top:12px">${many && !took ? b('half', 'Hälfte schließen, Rest auf Break-Even') : ''}${legs.length ? b('be', 'Break-Even', many && !took) : ''}</div>
      ${f('stop', 'Stop nachziehen', 'Neuer Stop')}${f('goal', 'Ziel setzen', 'Neues Ziel')}
      <div class="rows" style="margin-top:6px">${legs.map(l => `<div><span>${L.lot(l.size)} ab ${px(l.entry)}${l.upl == null ? '' : `<br><span class="small num">${usds(l.upl)}</span>`}</span>${b('close', 'Schließen', true, l.id)}</div>`).join('')}</div>${many ? `<div class="chips" style="margin-top:12px">${b('all', 'Alles schließen', true)}</div>` : ''}
      <p class="soft small" style="margin-top:10px">Du siehst immer erst, was passiert, und bestätigst es dann. Der Stop rückt nur näher.</p>`);
  }
  /** In den Einstellungen: dieselben Knöpfe an offenen Positionen im Demokonto. */
  function vDemo() {
    if (host ? !acct.login : !(hosted && TB.dienst.linked())) return '';
    return `<section class="card abgleich" id="demo"><h2>Knöpfe im Demokonto ausprobieren</h2><p class="soft">Eröffne bei Capital.com im Demokonto zwei kleine Positionen und hole sie hierher. Im Tagebuch wird davon nichts gespeichert.</p><div class="chips"><button type="button" class="btn second" data-act="demo" ${demo.busy ? 'disabled' : ''}>${demo.busy ? 'Holt …' : 'Demo-Positionen holen'}</button></div>${demo.error ? `<p class="neg" role="alert">${esc(demo.error)}</p>` : demo.list && !demo.list.length ? '<p class="soft">Im Demokonto ist gerade nichts offen.</p>' : ''}</section>${(demo.list || []).map(vManage).join('')}`;
  }
  async function askDemo() { if (demo.busy) return; demo = { ...demo, busy: true, error: '' }; try { demo.list = L.trades(L.positions((await steer(true, [])).positions)); } catch (e) { demo.error = e.message; } demo.busy = false; mgDraw(); }
  /** „Daytrade“ und „Swing“ zum Antippen, an drei Stellen am Trade (at). Ist schon eins gewählt, fragt das andere nach: überführt oder nur berichtigt. */
  function holdPick(t, at) {
    const m = data.marks[t.id] || {}, l = VS.turns(m.turn), q = ui.turn && ui.turn.id === t.id && ui.turn.at === at && ui.turn.v !== m.hold ? ui.turn.v : null, b = (how, text) => `<button type="button" class="btn second" data-act="turn" data-id="${esc(t.id)}" data-v="${q}" data-how="${how}">${text}</button>`;
    const pair = `<div class="pair">${Object.entries(VS.HOLD).map(([k, n]) => `<button type="button" class="pick" data-act="hold" data-id="${esc(t.id)}" data-at="${at}" data-v="${k}" aria-pressed="${m.hold === k}">${n}</button>`).join('')}</div>`;
    if (q) return `${pair}<div class="turn"><p class="small">Aus dem ${VS.HOLD[m.hold]} wird ein ${VS.HOLD[q]}?</p><div class="chips">${b('turn', TB.isOpen(t) ? `Jetzt zum ${VS.HOLD[q]} überführen` : `Wurde zum ${VS.HOLD[q]} überführt`)}${b('fix', `War von Anfang an ein ${VS.HOLD[q]}`)}<button type="button" class="link" data-act="turnoff">Abbrechen</button></div></div>`;
    if (at === 'advise' && overnight(t)) return `${pair}<div class="turn"><p class="small">Der Trade läuft über den Tag hinaus. Dein Stop bleibt beim Überführen, wie er ist.</p><div class="chips"><button type="button" class="btn second" data-act="turn" data-id="${esc(t.id)}" data-v="swing" data-how="turn">Zum Swing überführen</button></div></div>`;
    return pair + (l.length && at !== 'note' ? `<p class="soft small turned">${turnText(t, l)} <button type="button" class="link" data-act="turnback" data-id="${esc(t.id)}">Zurücknehmen</button></p>` : '');
  }
  /** Marcos Einteilung vom 26.12.2026: Ein Daytrade wird am selben Tag geschlossen, sonst ist es ein Swing. */
  const overnight = t => TB.isOpen(t) && (data.marks[t.id] || {}).hold === 'day' && TB.dayOf(t.entryTs) !== today;
  const turnText = (t, l) => `Als ${VS.HOLD[l[0].from]} eröffnet, ${l.map(x => `${x.ts ? `${TB.dayOf(x.ts) === TB.dayOf(t.entryTs) ? '' : `am ${short(TB.dayOf(x.ts))} `}um ${hm(x.ts)} Uhr ` : ''}zum ${VS.HOLD[x.to]} überführt`).join(', ')}.`;
  /** Karte „Stop und Ziele“: am offenen Trade der Vorschlag, am abgeschlossenen, was aus ihm geworden wäre. */
  function vAdvise(t) {
    const m = data.marks[t.id] || {}, op = TB.isOpen(t), v = adviceOf(t), safe = op && TB.secured(t); if (!op && (t.entryTs < TB.FRESH || !K)) return '';
    const picks = holdPick(t, 'advise'), turned = VS.kindOf(m).includes('>'), card = x => `<section class="card" id="advise"><h2>Stop und Ziele</h2>${picks}${x}</section>`;
    if (!m.hold) return card(`<p class="soft small" style="margin-top:10px">${op ? 'Wie ist der Trade gedacht? Dann rechnet das Tagebuch einen Stop und zwei Ziele aus.' : 'Wähle, wie der Trade gedacht war. Dann siehst du, ob der Vorschlag gehalten hätte.'}</p>`);
    if (!v) return card('<p class="soft small" style="margin-top:10px">Die Kurse bis zum Einstieg fehlen hier noch. Der Vorschlag kommt, sobald sie da sind.</p>');
    const s = t.dir === 'long' ? 1 : -1, entry = entryOf(t), d = x => p0(Math.abs(x - entry), t.idx), line = (l, b, sub) => `<div><span>${l}${sub ? `<br><span class="soft small">${sub}</span>` : ''}</span><b class="num">${b}</b></div>`;
    const place = (x, w) => `${d(x.level)} Punkte${x.at ? `, ${w} dem ${esc(x.at.replace(/^letztes /, 'letzten '))}` : ''}`, hit = turned || safe ? null : VS.chance(t.idx, v.hold, t.entryTs); // Ausgezählt ab dem Einstieg, für einen überführten Trade gilt die Zahl nicht
    let risk = '', state = '', after = null, kept = null;
    if (op && (turned || safe)) {
      const l = TB.group.legsOf(t).filter(TB.isOpen).map(TB.stopOf), bare = l.filter(x => x == null).length, same = !bare && l.every(x => Math.abs(x - l[0]) < 1e-6);
      kept = line('Stop', bare === l.length ? 'keiner' : same ? px(l[0]) : `${l.length} verschiedene`, bare ? `${bare === l.length ? '' : `Bei ${bare} von ${l.length} Positionen fehlt er. `}Ohne Stop ist der Trade nicht abgesichert` : 'bleibt, wie er bei Capital.com steht');
      if (safe) {
        const f = VS.factor(t, data.trades), won = f && TB.sum(TB.group.legsOf(t).filter(TB.isOpen).map(x => s * (TB.stopOf(x) - x.entry) * TB.rest(x))) * f;
        risk = line('Risiko jetzt', TB.riskLeft(t) == null ? none : usd(TB.riskLeft(t)), `Abgesichert, dein Stop liegt am Einstieg oder im Gewinn${won > 0.5 ? `. Dort bleiben etwa ${usds(won)}, vor Kosten` : ''}`);
      }
    } else if (op) {
      const f = VS.factor(t, data.trades), n = TB.rest(t), r = f && n > 0 ? Math.max(0, s * (entry - v.stop.level)) * n * f : null, mine = TB.dayOf(t.entryTs) === today ? Math.max(TB.riskLeft(t) || 0, t.size > 0 ? (t.risk || 0) * n / t.size : 0) : null, cap = Math.min(data.rules.maxRisk, mine == null ? Infinity : data.state.budget + mine);
      risk = line('Risiko damit', r == null ? none : usd(r), r == null ? 'Der Wert je Punkt ist noch nicht bekannt' : r > cap + 0.5 ? `<span class="neg">Zu groß: ${cap > 0 && most(cap / r * n) ? `Für ${usd(cap)} dürfen es höchstens ${size(most(cap / r * n))} statt ${size(n)} Kontrakte sein` : 'Für heute ist kein Risiko mehr frei'}</span>` : `mit ${size(n)} ${n === 1 ? 'Kontrakt' : 'Kontrakten'}`);
      const l = TB.group.legsOf(t).filter(TB.isOpen).map(TB.stopOf), gap = Math.abs(entry - v.stop.level), off = l.filter(x => x != null).map(x => s * (x - v.stop.level)), bare = l.filter(x => x == null).length, now = K && (openNow().find(o => o.t === t) || {}).price;
      state = now != null && s * (now - v.stop.level) <= 0 ? 'Der Kurs ist schon hinter diesem Stop, der Vorschlag gilt nicht mehr.'
        : bare ? `${bare === l.length ? 'Bei Capital.com ist noch kein Stop bekannt' : `Bei ${bare} von ${l.length} Positionen ist noch kein Stop bekannt`}. Bis er dort steht, ist der Trade nicht abgesichert.`
          : off.every(x => Math.abs(x) <= gap * 0.1) ? 'Dein Stop bei Capital.com passt zum Vorschlag.' : off.some(x => x < -gap * 0.1) ? 'Dein Stop bei Capital.com liegt weiter weg als der Vorschlag.'
            : 'Dein Stop bei Capital.com liegt näher am Einstieg als der Vorschlag.';
    } else {
      const end = VS.until(t.idx, v.hold, t.entryTs), b = candles(t.idx, t.entryTs - TB.konto.STEP, end, true); after = b && VS.outcome(v, t, b, spreadOf(t.idx), data.now);
    }
    const at = ts => `${TB.dayOf(ts) === TB.dayOf(t.entryTs) ? '' : `${short(TB.dayOf(ts))} `}${hm(ts)} Uhr`, was = (ts, late) => (!after ? '' : `<br>${ts == null ? `${after.done ? 'nicht' : 'bisher nicht'} erreicht` : `erreicht um ${at(ts)}${late ? ', aber erst nach dem Stop' : ''}`}`);
    return card(`<div class="rows" style="margin-top:6px">${kept || line('Stop', px(v.stop.level), place(v.stop, 'mit Abstand hinter') + was(after && after.stop))}${risk}${v.goals.map((g, i) => line(`Ziel ${i + 1}`, px(g.level), `${place(g, 'vor')}${op && hit ? `<br>früher bei ${hit[i]} von 100 Einstiegen vor dem Stop erreicht` : ''}${after ? was(after.goals[i].ts, after.goals[i].late) : ''}`)).join('')}</div>
      ${state ? `<p class="note" style="margin-top:12px">${state}</p>` : ''}<p class="soft small" style="margin-top:10px">${kept ? 'Die Ziele setzt du oben unter „Trade managen“ oder bei Capital.com. ' : op ? 'Setzen kannst du beides oben unter „Trade managen“ oder bei Capital.com. ' : after ? '' : 'Für den Vergleich fehlen hier die Kurse nach dem Einstieg. '}Grundlage ist die Tagesspanne der letzten 14 Handelstage, im Schnitt ${p0(v.atr, t.idx)} Punkte.</p>`);
  }
  /** Größe abgerundet, damit das Risiko nie über der Grenze liegt. */
  const most = v => { const k = v >= 10 ? 1 : v >= 1 ? 10 : 100; return Math.floor(v * k + 1e-9) / k; };
  const movedAt = {}, reasons = new Map();
  /** Antwort der KI auf die Suche nach dem Grund. Gilt nur mit Quelle und ohne Rat. */
  function gotReason(m) {
    Object.assign(ki, m.ki); let r = null; try { r = m.result && W.pick(JSON.parse(m.result)); } catch { /* unlesbar: ohne Grund */ }
    if (!r || !reasons.has(m.id)) return; const n = W.reasonNote(m.id.split('/')[0], r); reasons.set(m.id, n); tell({ type: 'remind', ...n }); if (route()[0] === 'heute') redraw();
  }
  const starsOf = n => `<span class="stars" role="img" aria-label="Wichtigkeit ${n} von 3">${'★'.repeat(n)}<i>${'★'.repeat(3 - n)}</i></span> `;
  const watchRow = (a, b, c, stars) => `<div><span><b>${esc(a)}</b><br><span class="soft small">${stars ? starsOf(stars) : ''}${esc(b)}</span></span><span class="soft small num">${c}</span></div>`;
  // Bewegungen nach früheren gleichen Terminen (frueher.js): Der PC zählt sie einmal am Tag aus seinen Kursen aus, das iPhone bekommt das Ergebnis mit dem Abgleich
  const EARLIER = 'tagebuch333.frueher'; let earlier = host ? load(EARLIER, null) : null, earlierAsked = '';
  function askEarlier() {
    if (!host || !K) return; const key = `${TB.VERSION}/${today}/${IDXS.map(i => (K.history[i] ? K.history[i].from : 0)).join('/')}`;
    if (earlierAsked === key || (earlier && earlier.key === key)) return;
    earlierAsked = key; tell({ type: 'frueher', times: [...new Set(Object.values(TB.frueher.times(Date.now())).flat())] });
  }
  function gotEarlier(m) {
    let found; try { found = TB.frueher.collect(JSON.parse(m.text), Date.now()); } catch { return; } // Unlesbar: der alte Stand bleibt, morgen neu
    earlier = { key: earlierAsked, found }; store(EARLIER, earlier); soon(); if (route()[0] === 'heute') redraw();
  }
  // Prognose, Vorwert und Ergebnis (prognose.js, eulerpool.js): PC und iPhone fragen je mit eigenem Schlüssel. Ohne Schlüssel zeigt das iPhone, was der PC zuletzt mitgegeben hat
  const EP = TB.eulerpool, VALUES = 'tagebuch333.werte'; let pool = { ...EP.empty(), ...load(VALUES, {}) }, values = null;
  // Ergebnisse der US-Termine kommen schneller von biquote (schnell.js)
  const QR = TB.schnell, RESULTS = 'tagebuch333.ergebnisse'; let quick = { ...QR.empty(), ...load(RESULTS, {}) }, quickBusy = false; const filled = () => QR.fill(pool.rows, quick.rows);
  const fore = { login: host ? !!(window.TB_HOST.werte || {}).login : hosted && EP.linked(), wait: false, busy: null, error: '', formError: '' }, buildValues = () => { values = fore.login && pool.rows.length ? TB.prognose.build(filled(), Date.now()) : null; }, valuesNow = () => values || (!host && K && K.calendar) || null; buildValues();
  /** Holt den nächsten Zeitraum, wenn einer ansteht. key: gerade eingegebener Schlüssel, er gilt erst, wenn Eulerpool ihn annimmt. */
  function askValues(key) {
    if (fore.busy || (!host && !hosted) || (!key && !fore.login)) return; const span = EP.plan(key ? { ...pool, at: 0, wait: 0, day: '' } : { ...pool, rows: filled() }, Date.now()); if (!span) return;
    fore.busy = span; pool = EP.count(pool, Date.now()); store(VALUES, pool);
    if (host) return tell({ type: 'werte', key: key || '', from: span[0], to: span[1] }); EP.fetchText(span, key).then(text => gotValues({ text, login: true }), e => gotValues({ error: e.message, login: EP.linked() }));
  }
  function gotValues(m) {
    const span = fore.busy, typed = fore.wait; fore.busy = null; fore.wait = false; fore.login = !!m.login; if (!span) return; let error = m.error || '';
    if (!error) try { pool = EP.merge(pool, span, EP.rows(m.text), Date.now()); } catch { error = 'Die Antwort von Eulerpool ist nicht lesbar. Das Tagebuch versucht es später noch einmal.'; }
    if (error) pool = EP.later(pool, Date.now()); fore[typed && !fore.login ? 'formError' : 'error'] = error; store(VALUES, pool); buildValues(); soon(); if (typed) draw(); else if (['heute', 'mehr'].includes(route()[0])) redraw();
    if (!error) { askValues(); askQuick(); } // Der Rückblick kommt in mehreren Schritten
  }
  /** Fragt ab der Uhrzeit eines US-Termins alle paar Sekunden, bis das Ergebnis da ist. */
  function askQuick() {
    if (quickBusy || !fore.login || !pool.rows.length) return; const span = QR.plan(quick, filled(), Date.now()); if (!span) return; quickBusy = true;
    if (host) return tell({ type: 'ergebnis', from: span[0], to: span[1] }); QR.fetchText(span).then(text => gotQuick({ text }), () => gotQuick({}));
  }
  function gotQuick(m) {
    const before = JSON.stringify(quick.rows); quickBusy = false; try { quick = QR.merge(quick, QR.rows(m.text, Date.now()), Date.now()); } catch { quick = QR.later(quick, Date.now()); return; } // Ohne Antwort bleibt „fehlt noch“ stehen, gleich noch einmal
    store(RESULTS, quick); if (JSON.stringify(quick.rows) === before) return; buildValues(); soon(); if (K) refresh(); if (route()[0] === 'heute') redraw();
  }
  function dropValues() { if (host) tell({ type: 'werteOff' }); else EP.off(); pool = EP.empty(); store(VALUES, pool); Object.assign(fore, { login: false, busy: null, error: '', formError: '' }); buildValues(); soon(); }
  /** Zugang zu den Prognosewerten, am PC und am iPhone mit demselben kostenlosen Konto. */
  function vValues() {
    if (host ? !window.TB_HOST.werte : !hosted) return ''; const p = t => `<p class="soft">${t}</p>`, bad = t => (t ? `<p class="neg" role="alert">${esc(t)}</p>` : ''), head = '<section class="card abgleich" id="werte"><h2>Prognosewerte</h2>';
    if (!fore.login) return `${head}${p('Prognose, Vorwert und Ergebnis zu den Terminen kommen kostenlos von Eulerpool, für die USA und Deutschland. Nimm deinen Schlüssel von dort oder leg dir einen an.')}<p><a href="https://eulerpool.com/developers" target="_blank" rel="noopener">Zu Eulerpool</a></p><input type="password" id="poolkey" aria-label="Schlüssel von Eulerpool" placeholder="Schlüssel von Eulerpool" autocomplete="off" spellcheck="false"><div class="chips"><button type="button" class="btn" data-act="pool" ${fore.wait ? 'disabled' : ''}>${fore.wait ? 'Prüft den Schlüssel …' : 'Verbinden'}</button></div>${p(`Er liegt nur auf diesem ${host ? 'PC' : 'iPhone'}. Eulerpool erfährt nichts über dich und deine Trades, nur welche Tage gefragt sind.`)}${bad(fore.formError)}</section>`;
    return `${head}${p(pool.at ? `Verbunden. Zuletzt geholt: ${when(pool.at)}.` : 'Verbunden. Die ersten Werte werden geladen …')}${p('Die Ergebnisse der US-Termine kommen von biquote, meist kurz nach der Veröffentlichung. Den Euroraum führt Eulerpool nicht. Bei EZB und Euro-Inflation steht deshalb „fehlt“.')}<div class="chips"><button type="button" class="btn second" data-act="pooloff">${ui.surePool ? 'Schlüssel wirklich löschen?' : 'Schlüssel löschen'}</button></div>${bad(fore.error)}</section>`;
  }
  const earlierFound = () => (host ? earlier && earlier.found : K.earlier), lastPrice = idx => { const l = K.candles(idx, data.now - 4 * TB.DAY, data.now, false); return l && l.length ? l[l.length - 1].c : null; };
  // ── Karte „Termine heute“: Countdown, Empfehlung zum offenen Trade, Pfeile und Weiten je Markt ──
  const arrow = (up, size, hollow) => `<svg class="arrow ${up ? 'up' : 'dn'}${hollow ? ' hollow' : ''}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.5 22 12.5H16V22.5H8V12.5H2Z"${up ? '' : ' transform="rotate(180 12 12)"'}/></svg>`;
  const level = '<svg class="arrow even" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/></svg>', share = (a, n) => Math.round(a / n * 100);
  /** Ein Markt: Anteile Short und Long als Pfeile, darunter wie weit es ging. open: offene Trades in diesem Markt. */
  function vReach(idx, s, open) {
    const F = TB.frueher, way = F.lean(s), dn = share(s.down, s.n), up = share(s.up, s.n), size = v => Math.round(12 + v * 0.4), MAX = 1.32, at = v => 50 + v / (s.rare * MAX) * 50, bar = (c, a, b) => `<i class="${c}" style="left:${at(a)}%;right:${100 - at(b)}%"></i>`, mark = (v, c = '') => `<span${c} style="left:${at(v)}%">${v < 0 ? '−' : '+'}${F.num(v)}</span>`;
    // Liegt ein Stop außerhalb des Bildes, steht der Strich am Rand
    const stops = [...new Set(open.flatMap(o => (o.price == null ? [] : o.stops.filter(x => x != null).map(x => Math.max(-1.25 * s.rare, Math.min(1.25 * s.rare, x - o.price))))))];
    const close = (s.rare - s.usual) / s.rare < 0.24; // Liegen beide Weiten dicht zusammen, stünden die Zahlen übereinander
    return `<div class="reach"><div class="line between"><b>${TB.market(idx)} <span class="soft small">in ${idx === 'DE40' ? 'Punkten' : '$'}</span></b><span class="verdict ${way > 0 ? 'up' : way < 0 ? 'dn' : ''}">${way > 0 ? 'Eher Long' : way < 0 ? 'Eher Short' : 'Ausgeglichen'}</span></div>
      <div class="sides"><span>${arrow(false, size(dn))}<span><b>${dn} %</b><small>Short</small></span></span><span><span><b>${up} %</b><small>Long</small></span>${arrow(true, size(up))}</span></div>
      <div class="track" role="img" aria-label="Jedes zweite Mal höchstens ${F.num(s.usual)}, in 9 von 10 Fällen höchstens ${F.num(s.rare)} vom Kurs entfernt">${bar('dn2', -s.rare, 0)}${bar('up2', 0, s.rare)}${bar('dn', -s.usual, 0)}${bar('up', 0, s.usual)}${stops.map(v => `<i class="stop" style="left:${at(v)}%"></i>`).join('')}</div>
      <div class="scale small">${mark(-s.rare)}${close ? '' : mark(-s.usual, ' class="near"') + mark(s.usual, ' class="near"')}${mark(s.rare)}</div></div>`;
  }
  const vRec = (head, word, why, act, side) => `<div class="rec${act ? ' act' : ''}"><div class="line between soft small"><span>${esc(head)}</span><span>${esc(side)}</span></div><b>${esc(word)}</b><p>${esc(why)}</p></div>`;
  /** Empfehlung je offenem Trade, den der Termin betrifft, und die Regeln dahinter. */
  function vAdvice(e, open) {
    const F = TB.frueher, found = earlierFound(); if (e.ts <= data.now || !open.length || !found) return '';
    const l = open.map(o => { const a = F.advice(found, e.key, o), n = `${TB.market(o.idx)} ${o.dir === 'long' ? 'Long' : 'Short'}, offen`; return a ? vRec(n, a.word, a.why, a.act, 'Empfehlung') : o.price == null ? `<p class="soft">${esc(n)}: keine Empfehlung, der Kurs ist nicht aktuell.</p>` : ''; }).filter(Boolean); if (!l.length) return '';
    return `${l.join('')}<details class="metric"><summary><span>So entsteht die Empfehlung</span></summary><p>Von oben nach unten, die erste passende Regel gilt.</p>${Object.values(F.RULES).map((r, i) => vRec(r.when, r.word, r.why, r.act, `Regel ${i + 1}`)).join('')}</details>`;
  }
  /** Zahlen, Empfehlung, Pfeile und Weiten zu einem Termin. */
  function vEarlier(e, open) {
    const F = TB.frueher, P = TB.prognose, found = earlierFound(), v = valuesNow(), numbers = [...P.lines(v, e.key), P.missing(v, e.key, data.now)].filter(Boolean), t = P.table(v, found, e, lastPrice), mine = open.filter(o => !e.not.includes(o.idx)), rec = vAdvice(e, mine);
    const bell = e.stars > 2 && e.ts > data.now && (host || (guard.linked && guard.state && guard.state.here)) ? W.BEFORE.map(m => e.ts - m * TB.MIN).filter(x => x > data.now) : [], all = W.affects(e).map(idx => [idx, F.stats(found, idx, e.key, lastPrice(idx))]).filter(x => x[1]), c = all.length ? P.cases(v, found, e, lastPrice, all.map(x => x[0])) : null;
    if (!all.length && !numbers.length && !rec && !bell.length) return '';
    const cell = s => { if (!s) return '<span>zu wenige</span>'; const top = Math.max(s.up, s.down), up = s.up > s.down, even = top / s.n <= 0.6 || s.up === s.down; return `<span>${even ? level : arrow(up, 24, !F.lean(s))}${top} von ${s.n}<span class="sr"> ${even ? 'ausgeglichen' : up ? 'höher' : 'tiefer'}</span></span>`; };
    return `<div class="earlier">${numbers.map(x => `<p class="soft small">${esc(x)}</p>`).join('')}${bell.length ? `<p class="soft small bell">${IC.bell}Erinnerung um ${bell.map(hm).join(' und ')}</p>` : ''}${rec}${all.length ? `<h3>Wohin und wie weit in der Stunde danach</h3>
      <div class="key soft small"><span><i class="dn"></i><i class="up"></i>jedes 2. Mal nur bis hier</span><span><i class="dn2"></i><i class="up2"></i>9 von 10 Mal nur bis hier</span>${e.ts > data.now && mine.some(o => o.price != null && o.stops.some(x => x != null)) ? '<span><i class="stop"></i>dein Stop</span>' : ''}</div>
      <div class="line between soft small ends"><span>← tiefer</span><span>Kurs um ${hm(e.ts)}</span><span>höher →</span></div>${all.map(([idx, s]) => vReach(idx, s, e.ts > data.now ? mine.filter(o => o.idx === idx) : [])).join('')}` : ''}
      ${c ? `<h3>${c.known ? 'Früher bei diesem Ergebnis' : `Je nach Ergebnis um ${hm(e.ts)}`}</h3><div class="cases soft small" style="grid-template-columns:1.25fr repeat(${all.length},1fr)"><span></span>${all.map(x => `<span>${TB.market(x[0])}</span>`).join('')}${c.rows.map(r => `<span class="head">${esc(r.name)}</span>${r.cells.map(cell).join('')}`).join('')}</div>${c.rows.some(r => r.cells.some(s => s && !F.lean(s) && Math.max(s.up, s.down) / s.n > 0.6)) ? '<p class="soft small">Hohler Pfeil: nur eine Tendenz, noch kein Urteil.</p>' : ''}` : ''}
      ${t ? `<details class="metric"><summary><span>Genaue Zahlen</span></summary><table class="small"><caption>Die Stunde nach früheren Terminen, in Klammern die Zahl der Fälle</caption><tr><td></td>${t.head.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr>${t.rows.map(([n, l]) => `<tr><th scope="row">${esc(n)}</th>${l.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</table></details>` : ''}</div>`;
  }
  /** Zeit bis zum Termin, etwa „1:48:20“ oder „4:41“. */
  const leftOf = ms => { const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), z = n => String(n).padStart(2, '0'); return h ? `${h}:${z(Math.floor(s / 60) % 60)}:${z(s % 60)}` : `${Math.floor(s / 60)}:${z(s % 60)}`; }, unitOf = ms => (ms > 3599000 ? 'Std.' : 'Min.');
  /** Zählt jede Sekunde herunter, ohne die Seite neu zu zeichnen. */
  function tickDown() { if (document.visibilityState !== 'visible') return; for (const x of $$('#termine [data-until]')) { const ms = +x.dataset.until - Date.now(); x.firstElementChild.textContent = leftOf(ms); x.querySelector('i').textContent = unitOf(ms); } }
  setInterval(tickDown, 1000);
  /** Termine des Tages, jeden Morgen neu, auch zum Anhören. */
  function vDay() {
    if (!K) return '';
    const { today: l, next } = W.agenda(today), open = openNow(), names = e => (e.not.includes('GOLD') ? 'DAX' : W.affects(e).map(TB.market).join(', '));
    const clock = e => { const ms = e.ts - Date.now(); return e.ts > data.now && ms > 0 ? `<span class="until num" data-until="${e.ts}"><b>${leftOf(ms)}</b><small><i>${unitOf(ms)}</i> bis ${hm(e.ts)}</small></span>` : `<span class="until num"><b>${hm(e.ts)}</b><small>vorbei</small></span>`; };
    return `<section class="card" id="termine"><h2>Termine heute</h2>${l.length ? `<div class="rows">${l.map(e => `<div class="event"><span><b>${esc(e.title)}</b><br><span class="soft small">${starsOf(e.stars)}${esc(names(e))}</span></span>${clock(e)}</div>${vEarlier(e, open)}`).join('')}</div>` : `<p class="soft">${next ? `Heute steht kein wichtiger Termin an. Der nächste ist am ${full(TB.dayOf(next.ts))} um ${hm(next.ts)} Uhr: ${esc(next.title)}.` : 'Die Terminliste ist abgelaufen und braucht ein Update.'}</p>`}<div class="chips" style="margin-top:12px">${ear('termine', 'Anhören')}</div>${valuesNow() && l.length ? '<p class="soft small" style="margin-top:12px">Prognosewerte: <a href="https://eulerpool.com" target="_blank" rel="noopener">Data by Eulerpool</a>. US-Ergebnisse: <a href="https://biquote.io" target="_blank" rel="noopener">Market data by biquote</a></p>' : ''}${speaking || !speakError ? '' : earError()}</section>`;
  }
  /** Rückblick am Trade: was die Regeln fünf Minuten vor einem Termin empfohlen haben und wie weit der Kurs danach lief. Wird aus Stops und Kursen nachgerechnet, deshalb zählt auch, was bei ausgeschaltetem Gerät geschah. */
  function vAdviceBack(t) {
    const F = TB.frueher, found = K && earlierFound(); if (!found) return ''; const s = t.dir === 'long' ? 1 : -1, add = t.dir === 'short' ? K.spread[t.idx] || 0 : 0;
    const rows = W.EVENTS.filter(e => !e.not.includes(t.idx) && e.ts - 5 * TB.MIN > t.entryTs && e.ts < (t.exitTs || data.now) && e.ts <= data.now).map(e => {
      const at = e.ts - 5 * TB.MIN, legs = TB.group.legsOf(t).filter(x => x.entryTs <= at && (x.exitTs == null || x.exitTs > at)), b = K.candles(t.idx, at - 15 * TB.MIN, e.ts + F.SPAN, true), last = b && b.filter(x => x.ts + 5 * TB.MIN <= at).pop(), after = b ? b.filter(x => x.ts >= e.ts) : []; if (!legs.length || !last || !after.length) return '';
      const level = x => { const l = (x.stops || []).filter(y => y.ts <= at).pop(); return (l ? l.level : x.stops && x.stops.length ? null : x.stop) ?? null; }, size = TB.sum(legs.map(x => x.size)), entry = size > 0 ? TB.sum(legs.map(x => x.entry * x.size)) / size : t.entry;
      const past = { [t.idx]: Object.fromEntries(Object.entries(found[t.idx] || {}).map(([k, l]) => [k, l.filter(x => x[0] < e.ts)])) }, a = F.advice(past, e.key, { idx: t.idx, dir: t.dir, entry, stops: legs.map(level), price: last.c + add }); if (!a) return '';
      const p = after[0].o, hi = Math.max(...after.map(x => x.h)) - p, lo = p - Math.min(...after.map(x => x.l)), [good, bad] = s > 0 ? [hi, lo] : [lo, hi];
      return `<div><span><b>${esc(a.word)}</b><br><span class="soft small">${esc(e.title)}, ${short(TB.dayOf(e.ts))}, ${hm(e.ts)} Uhr. ${esc(a.why)} ${data.now < e.ts + F.SPAN ? 'Seitdem' : 'In der Stunde danach'} lief der Kurs bis ${nf(good, 1)} Punkte für dich und bis ${nf(bad, 1)} gegen dich.</span></span></div>`;
    }).filter(Boolean);
    return rows.length ? `<section class="card" id="empfehlung"><h2>Empfehlung vor Terminen</h2><div class="rows">${rows.join('')}</div></section>` : '';
  }
  /** Nur, was noch gilt. Ist nichts aktuell, gibt es die Karte nicht. */
  function vWatch() {
    if (!K) return '';
    const l = openNow(), open = l.map(o => ({ idx: o.idx, dir: o.dir, ts: o.t.entryTs })), sent = ((guard.state || {}).log || []).filter(x => W.current(x, open, Date.now())), moves = sent.length ? [] : strong(l).filter(x => TB.dayOf(x.m.ts) === today).reverse().map(x => { const t = W.moveText(x.m, x.l), r = reasons.get(`${x.l[0].idx}/${x.m.ts}`); return watchRow(t.title, t.text.split(' Offen:')[0], hm(x.m.ts)) + (r ? watchRow(r.title, r.text, hm(x.m.ts)) : ''); });
    const aims = l.map(o => [o, goalOf(o.t)]).filter(x => x[1]).map(([o, g]) => `<a href="#trade-${esc(o.t.id)}"><span><b>${name(o.t)}</b><br><span class="soft small">Teilziel, ${W.goalWhat(g)}</span></span><span class="soft small num">${goalLine(o, g)}</span></a>`);
    if (!sent.length && !moves.length && !aims.length) return '';
    return `<section class="card" id="wache"><h2>${l.length ? 'Zu deinen offenen Trades' : 'Letzte Meldungen'}</h2><div class="rows">${aims.join('')}${sent.map(x => watchRow(x.title, x.text, hm(x.ts))).join('')}${moves.join('')}</div></section>`;
  }
  // ── KI-Assistent: Das Programm rechnet, die KI liest nur die Zusammenfassung. Er läuft auf dem PC, das iPhone zeigt das Ergebnis und stellt nur eigene Fragen (direkt.js) ──
  const KI = 'tagebuch333.ki.verhalten'; let ki = { ...(host ? window.TB_HOST.ki || {} : hosted ? TB.direkt.status() : {}) }, insight = host ? load(KI, null) : null, kiNext = 0;
  const REPORTS = 'tagebuch333.ki.berichte'; let reports = host ? load(REPORTS, {}) : {}; const reportsNow = () => (host ? reports : (K && K.reports) || {}), tries = {};
  /** Trades vor dem 22.12.2026: Sie zählen nicht für Einstiegsarten, zeigen aber, wie gehandelt wurde. */
  const noteOf = t => TB.group.noteOf(t, user.notes), oldFacts = () => TB.verhalten.read(data.trades.filter(t => t.entryTs < TB.FRESH), { rules: data.rules, breaks: data.breaks, noteOf });
  function askKi() {
    const f = oldFacts(); if (!host || !ki.login || ki.busy || f.n < 30) return;
    ki.busy = true; ki.error = ''; ki.asked = f; tell({ type: 'kiFrage', art: 'verhalten', facts: f });
  }
  // ── Neues vom Assistenten: Karte auf „Heute“, Seite #assistent und Vorlesen mit einer Stimme auf dem Gerät ──
  const SEEN = 'tagebuch333.ki.gelesen'; let seenKi = load(SEEN, 0), speaking = null, speakError = '', speakLines = [];
  /** Das Neueste vom Assistenten: { at, week, r } oder null. week fehlt bei der Auswertung alter Trades. */
  function newest() {
    const r = K && (host ? insight : K.insight), rs = K ? reportsNow() : {}, w = Object.keys(rs).sort().pop(), l = [...(r && r.findings.length ? [{ at: r.at, r }] : []), ...(w ? [{ at: rs[w].at, week: w, r: rs[w] }] : [])];
    return l.sort((a, b) => b.at - a.at)[0] || null;
  }
  const readKi = () => { const n = newest(); if (n && n.at > seenKi) store(SEEN, seenKi = n.at); };
  function linesOf(key) {
    const r = host ? insight : K && K.insight, [k, i] = key.split(':');
    if (k === 'probe') return ['Hallo. So klinge ich, wenn ich dir deine Auswertung vorlese. Die Zahlen rechnet das Tagebuch, ich lese sie nur vor.'];
    if (k === 'termine') return TB.vorlesen.answer(W.briefing(today, data.now, e => TB.prognose.said(valuesNow(), e.key)).join(' '));
    if (k === 'nach') return TB.vorlesen.review(reviewOf(byId(i)));
    if (k === 'antwort') return TB.vorlesen.answer(talk[i].a);
    if (k === 'woche') { const x = reportsNow()[i], R = TB.bericht.RULES; return TB.vorlesen.week(x, R[x.rule].text, x.kept && R[x.kept.rule] ? `${R[x.kept.rule].text} ${TB.bericht.said(x.kept)}` : null); }
    return k === 'punkt' ? TB.vorlesen.finding(r.findings[i]) : TB.vorlesen[k === 'kurz' ? 'brief' : 'insight'](r);
  }
  const synth = window.speechSynthesis;
  // Mit einem Schlüssel für ElevenLabs liest eine natürliche Stimme vor, sonst die des Geräts
  const VOICE = 'tagebuch333.stimme.wahl'; let vox = { ...(host ? window.TB_HOST.stimme || {} : hosted ? TB.stimme.status() : {}), ...load(VOICE, {}) }, fetching = false, toneNo = 0; const tones = {};
  const natural = () => !!(vox.login && vox.id), canSpeak = () => !!synth || natural();
  /** Am PC holt das Programm den Ton, am iPhone die App selbst. */
  function fetchTone(voice, text) {
    if (!host) return TB.stimme.speak(voice, text).finally(() => Object.assign(vox, TB.stimme.status()));
    return new Promise((ok, no) => { const nr = ++toneNo; tones[nr] = { ok, no }; tell({ type: 'ton', nr, voice, text }); });
  }
  function gotTone(m) {
    const t = tones[m.nr]; delete tones[m.nr]; Object.assign(vox, m.stimme); if (!t) return;
    if (m.error) t.no(new Error(m.error)); else t.ok(new Blob([Uint8Array.from(atob(m.data), c => c.charCodeAt(0))], { type: 'audio/mpeg' }));
  }
  function gotVoices(list, error) {
    Object.assign(vox, { wait: false, formError: error || '' });
    if (list) { vox.list = list; if (!list.some(v => v.id === vox.id)) vox.id = (list.find(v => v.de) || (list.length === 1 && list[0]) || {}).id || null; keepVoice(); }
    draw();
  }
  function askVoices(key) {
    Object.assign(vox, { wait: true, formError: '' }); if (host) { tell({ type: 'stimme', key }); return; }
    TB.stimme.connect(key).then(l => { Object.assign(vox, TB.stimme.status()); gotVoices(l); }, e => gotVoices(null, e.message));
  }
  const keepVoice = () => store(VOICE, { id: vox.id || null, list: vox.list || [] });
  function hush() { muteNote(); speaking = null; fetching = false; speakLines = []; if (synth) synth.cancel(); TB.stimme.stop(); }
  function speak(key) {
    const same = speaking === key; hush(); speakError = ''; if (same) return;
    if (natural()) {
      speaking = key; fetching = true; const end = e => { if (speaking !== key) return; if (e) speakError = e.message; hush(); redraw(); };
      TB.stimme.play(vox.id, linesOf(key).join(' '), fetchTone, () => { fetching = false; redraw(); }).then(done => done && end(), end); return;
    }
    const all = synth.getVoices(), v = TB.vorlesen.voice(all);
    if (!v && (host || all.length)) { speakError = host ? 'Auf diesem PC fehlt eine deutsche Stimme. Du bekommst sie in den Windows-Einstellungen unter „Zeit und Sprache“, „Spracherkennung“, „Stimmen hinzufügen“. Danach das Tagebuch neu starten.' : 'Auf diesem Gerät fehlt eine deutsche Stimme.'; return; }
    speaking = key;
    const lines = speakLines = linesOf(key).map(s => { const u = new SpeechSynthesisUtterance(s); u.lang = 'de-DE'; if (v) u.voice = v; return u; }); // Die Liste hält die Sätze fest, sonst räumt der Browser sie weg und meldet das Ende nicht
    const done = e => { if (speakLines !== lines) return; if (e.type === 'error') speakError = 'Das Vorlesen hat nicht geklappt.'; hush(); redraw(); };
    lines.forEach(u => { u.onerror = done; }); lines[lines.length - 1].onend = done; lines.forEach(u => synth.speak(u));
  }
  const ear = (key, label, second = true) => (canSpeak() ? `<button type="button" class="btn${second ? ' second' : ''}" data-act="say" data-v="${key}">${speaking === key ? (fetching ? 'Stimme wird geholt …' : 'Stopp') : label}</button>` : '');
  const earError = () => (speakError ? `<p class="note" role="alert">${esc(speakError)}</p>` : '');
  /** Karte auf „Heute“. Neu steht sie oben, gelesen ganz unten. */
  function vNews(fresh) {
    const n = newest(); if (!n || (n.at > seenKi) !== fresh) return '';
    const more = !n.week && n.r.findings.length > 1 ? `, dazu ${pl(n.r.findings.length - 1, 'weiterer Punkt', 'weitere Punkte')}` : '';
    return `<section class="card finding shotcard" id="neues"><h2>${fresh ? (n.week ? 'Neuer Wochenbericht' : 'Neu von deinem Assistenten') : 'Dein Assistent'}</h2><p>${esc(n.week ? n.r.title : n.r.findings[0].title)}${more}</p><p class="soft small">${n.week ? 'Wochenbericht' : 'Auswertung'} vom ${short(TB.dayOf(n.at))}</p><div class="chips" style="margin-top:12px"><a class="btn${fresh ? '' : ' second'}" href="#assistent">${fresh ? 'Ansehen' : 'Ansehen oder fragen'}</a>${ear(n.week ? `woche:${n.week}` : 'kurz', 'Kurz anhören')}</div>${earError()}</section>`;
  }
  // ── Fragen an den Assistenten: tippen oder sprechen, die Antwort steht da und wird auf Wunsch vorgelesen ──
  const CHAT = 'tagebuch333.ki.gespraech'; let talk = load(CHAT, []), chat = { state: '', draft: '', error: '', ear: !!(host && window.TB_HOST.ohr), load: 0 }, rec = null;
  function sendAsk(q, loud) {
    q = q.trim(); if (!q || ki.busy || !ki.login) return;
    const rule = TB.bericht.ruleFor(reportsNow(), TB.bericht.weekOf(data.now)), list = TB.frage.facts(data.trades, data.now, { rules: data.rules, breaks: data.breaks, noteOf, marks: data.marks, rule: rule && TB.bericht.RULES[rule].text, events: K ? [...WI.facts(knowNow(), user.ideas, counted), ...TB.frueher.facts(earlierFound(), data.now, lastPrice), ...TB.prognose.facts(valuesNow(), earlierFound(), data.now, lastPrice)] : [] });
    Object.assign(chat, { state: 'think', draft: '', error: '', q, list, loud }); ki.busy = true; hush();
    const facts = TB.frage.ask(q, talk, list); if (host) { tell({ type: 'kiFrage', art: 'frage', facts }); return; }
    if (loud && natural()) TB.stimme.unlock(); else if (loud && synth) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); } // Das iPhone spricht später nur, wenn schon das Antippen etwas gesprochen hat
    TB.direkt.ask(facts).then(result => ({ result }), e => ({ error: e.message })).then(m => { Object.assign(ki, TB.direkt.status(), { busy: false }); gotAnswer(m); });
  }
  function gotAnswer(m) {
    const r = m.result && chat.list && TB.frage.check(JSON.parse(m.result), chat.list, chat.q); chat.state = '';
    if (r) { talk = [...talk, { q: chat.q, ...r, at: Date.now() }].slice(-20); store(CHAT, talk); if (chat.loud) speak(`antwort:${talk.length - 1}`); }
    else { chat.error = m.error || 'Die Antwort nannte Zahlen, die nicht in deinen Daten stehen, und wurde verworfen. Frag es bitte etwas anders.'; chat.draft = chat.q; }
    chat.list = null; draw();
  }
  const DENIED = 'Das Tagebuch darf das Mikrofon nicht benutzen. Erlaube es in den Windows-Einstellungen unter „Datenschutz und Sicherheit“, „Mikrofon“, auch für Desktop-Apps.';
  /** Sprechen: erster Klick nimmt auf, zweiter Klick beendet. Danach wird die Frage gleich gestellt. */
  async function mic() {
    chat.error = '';
    if (!chat.ear) { chat.state = 'load'; chat.load = 0; tell({ type: 'hoer', data: null }); return; }
    if (chat.state === 'rec') { const r = rec; rec = null; chat.state = 'hear'; draw(); try { tell({ type: 'hoer', data: await r.stop() }); } catch { chat.state = ''; chat.error = 'Die Aufnahme hat nicht geklappt.'; draw(); } return; }
    hush(); chat.state = 'open';
    try { rec = await TB.aufnahme.start(() => chat.state === 'rec' && mic()); chat.state = 'rec'; } catch (e) { chat.state = ''; chat.error = e.name === 'NotFoundError' ? 'An diesem PC ist kein Mikrofon angeschlossen.' : DENIED; }
    draw();
  }
  function heard(m) {
    const was = chat.state; chat.state = ''; chat.ear = m.ohr; chat.error = m.error || '';
    if (m.text) { chat.draft = m.text; if (was === 'hear') sendAsk(m.text, true); }
    draw();
  }
  function vAsk() {
    if (!host && !hosted) return '';
    if (!ki.login) return host ? '' : '<section class="card finding" id="fragen"><h2>Frag deinen Assistenten</h2><p class="soft">Dafür braucht das iPhone einmal deinen Schlüssel von Anthropic.</p><div class="chips" style="margin-top:12px"><a class="btn" href="#mehr">Schlüssel eingeben</a></div></section>';
    const s = chat.state, wait = s === 'think' || s === 'hear' || s === 'load' || s === 'open', say = { think: 'Die KI denkt über deine Frage nach. Das dauert meist unter einer Minute.' + (host ? '' : ' Lass das Tagebuch so lange offen.'), hear: 'Deine Aufnahme wird auf diesem PC zu Text.', load: `Die Spracherkennung wird einmal geladen: ${chat.load} %`, rec: 'Ich höre zu. Klicke auf „Fertig“, wenn du deine Frage gestellt hast.' }[s];
    const l = talk.map((t, i) => [t, i]).slice(-5).reverse();
    return `<section class="card finding" id="fragen"><h2>Frag deinen Assistenten</h2>${s === 'think' ? `<p><b>${esc(chat.q)}</b></p>` : `<textarea id="frage" rows="2" maxlength="500" aria-label="Deine Frage" placeholder="Was war diese Woche mein teuerster Fehler?" ${wait || s === 'rec' ? 'disabled' : ''}>${esc(chat.draft)}</textarea>`}
      <div class="chips" style="margin-top:12px">${s === 'rec' ? '<button type="button" class="btn" data-act="mic">Fertig</button><button type="button" class="btn second" data-act="micoff">Verwerfen</button>' : `<button type="button" class="btn" data-act="ask" ${wait || ki.busy ? 'disabled' : ''}>Fragen</button>${host ? `<button type="button" class="btn second" data-act="mic" ${wait || ki.busy ? 'disabled' : ''}>${chat.ear ? 'Sprechen' : 'Sprechen einrichten'}</button>` : canSpeak() ? `<button type="button" class="btn second" data-act="askloud" ${wait || ki.busy ? 'disabled' : ''}>Fragen und anhören</button>` : ''}`}</div>
      ${say ? `<p class="note" role="status">${say}</p>` : ''}${chat.error ? `<p class="neg" role="alert">${esc(chat.error)}</p>` : ''}${!host ? '<p class="soft small">Zum Sprechen tippe in das Feld und dann auf das Mikrofon der Tastatur.</p>' : chat.ear || s === 'load' ? '' : '<p class="soft small">Zum Sprechen lädt das Tagebuch einmal eine Datei mit etwa 190 MB. Danach wird deine Stimme nur auf diesem PC zu Text.</p>'}</section>
      ${l.map(([t, i]) => `<section class="card finding"><p class="soft small">${short(TB.dayOf(t.at))}, ${hm(t.at)} Uhr</p><h2>${esc(t.q)}</h2><p>${esc(t.a)}</p><div class="chips" style="margin-top:12px">${ear(`antwort:${i}`, 'Anhören')}</div>${t.facts.length ? `<details class="metric"><summary><span>Worauf sich das stützt</span><b class="num">${t.facts.length}</b></summary><div class="rows proof">${t.facts.map(fact).join('')}</div></details>` : '<p class="soft small">Allgemeines Wissen der KI, nicht aus deinen Trades.</p>'}</section>`).join('')}`;
  }
  // ── Videos: Die KI urteilt je Video, was für ihn brauchbar ist (wissen.js). Die Texte liegen nur auf dem PC, das iPhone bekommt die Urteile ──
  const WI = TB.wissen, KNOW = 'tagebuch333.wissen', textKey = id => `${KNOW}.text.${id}`, texts = {}, textOf = id => texts[id] ?? load(textKey(id), null);
  let know = host ? load(KNOW, null) || { v: 2, items: [], told: {} } : null, draft = { title: '', link: '', text: '', error: '' }, film = null;
  for (const m of host ? know.items : []) if (m.state === 'liest') Object.assign(m, { state: 'fehler', error: 'Das Auswerten wurde unterbrochen.' }); // Nicht von selbst wiederholen, der erste Versuch kann schon Geld gekostet haben
  if (host && know.v !== 2) { // Bis 0.36.0 gab es lose Ideen ohne Urteil. Jedes Video wird dafür einmal neu gelesen.
    know = { v: 2, told: {}, items: know.items.map(({ dropped, ...m }) => ({ ...m, points: [], sum: '', auto: /^(Schermopname|Screen|Bildschirm|Video vom)/i.test(m.title), ...(textOf(m.id) ? { state: 'neu', error: '' } : { state: 'fehler', error: 'Der Text zu diesem Video fehlt.' }) })) }; store(KNOW, know);
  }
  const knowNow = () => { const k = (host ? know : K && K.wissen) || { items: [] }; return k.v === DX.V ? k : { ...k, items: k.items.map(m => ({ ...m, points: [], state: 'neu' })) }; }, keepKnow = () => { store(KNOW, know); soon(); }, reading = () => host && know.items.find(m => m.state === 'liest');
  const adopted = () => WI.active(knowNow(), user.ideas), countArgs = () => ({ marks: data.marks, factsOf, exits: Object.fromEntries(freshTrades().map(t => [t.id, exitOf(t)])) }), counted = p => WI.count(p, data.trades, countArgs());
  const aboutHim = () => WI.about({ ...countArgs(), rules: data.rules, trades: data.trades, test, active: adopted() });
  function addKnow(title, address, raw, file) {
    const l = WI.parse(raw), yt = WI.video(address), bad = WI.flaw(l); draft.error = bad || (address.trim() && !yt ? 'Das ist kein Link zu einem YouTube-Video. Lass das Feld sonst leer.' : ''); if (draft.error) return false;
    const id = 'v' + Date.now().toString(36), end = l[l.length - 1].t; texts[id] = WI.written(l); store(textKey(id), texts[id]);
    know.items.push({ id, title: (title.trim() || file || '').slice(0, 120) || `Video vom ${short(today)}`, auto: !title.trim(), yt, at: Date.now(), end, state: 'neu', error: '', points: [], sum: '' }); draft = { title: '', link: '', text: '', error: '' };
    ui.vid = id; ui.addVid = false; keepKnow(); askKnow(); return true;
  }
  function dropKnow(id) { texts[id] = null; store(textKey(id), null); know.items = know.items.filter(m => m.id !== id); ui.vid = null; keepKnow(); }
  /** Lässt die KI das nächste wartende Video lesen, immer nur eines. */
  function askKnow() {
    if (!host || !K || !ki.login || ki.busy) return; const m = know.items.find(x => x.state === 'neu'); if (!m) return;
    const l = WI.parse(textOf(m.id) || ''); if (WI.flaw(l)) { Object.assign(m, { state: 'fehler', error: 'Der Text zu diesem Video fehlt.' }); return keepKnow(); }
    m.state = 'liest'; ki.busy = true; keepKnow(); ki.about = aboutHim(); tell({ type: 'kiFrage', art: 'wissen', facts: WI.ask(m.title, l, ki.about) });
  }
  function gotKnow(m) {
    Object.assign(ki, m.ki); const x = reading();
    if (x) {
      if (m.result) {
        const { title, ...r } = WI.judge(JSON.parse(m.result), x.id, WI.parse(textOf(x.id)), ki.about || [], x.points.filter(p => p.do === 'satz' && user.ideas[p.id] === 'on'), Date.now()), n = r.points.filter(p => p.group === 'lohnt').length;
        Object.assign(x, r, { state: 'fertig', error: '' }, x.auto && title ? { title } : {});
        tell({ type: 'remind', to: 'wissen', title: n ? `${pl(n, 'Vorschlag', 'Vorschläge')} aus einem Video` : 'Video ausgewertet', text: n ? `„${x.title}“ ist ausgewertet.` : `In „${x.title}“ war nichts Neues für dich.` });
      } else Object.assign(x, { state: 'fehler', error: m.error || 'Das hat nicht geklappt.' });
      keepKnow();
    }
    askKnow(); redraw();
  }
  /** Meldet einmal, wenn seine Trades deutlich für oder gegen einen Punkt sprechen, der mitgezählt wird oder übernommen ist. */
  function remindKnow() {
    if (!host) return false;
    for (const { p, m } of WI.pointsOf(know)) {
      if (p.check === 'keine' || (p.group !== 'offen' && user.ideas[WI.key(p)] !== 'on')) continue;
      const c = counted(p); if ((c.state !== 'dafuer' && c.state !== 'dagegen') || know.told[p.id] === c.state) continue;
      know.told[p.id] = c.state; keepKnow(); tell({ type: 'remind', to: 'wissen', title: WI.SAY[c.state], text: `${p.title}, aus „${m.title}“.` }); return true;
    }
    return false;
  }
  function gotFilm(m) { film = null; chat.ear = m.ohr; if (m.error) draft.error = m.error; else if (m.text) { const was = draft; if (addKnow(was.title, was.link, m.text, m.name)) Object.assign(draft, { text: was.text }); else Object.assign(draft, { title: was.title, text: m.text }); } draw(); }
  const TONE = { dafuer: 'ok', eher: 'ok', dagegen: 'no', kaum: 'no' };
  function vPoint(p, m) {
    const c = p.check === 'keine' ? null : counted(p), k = WI.key(p), on = k && user.ideas[k] === 'on', can = k && (p.group === 'lohnt' || on || (c && c.state === 'dafuer')), at = p.t == null ? '' : WI.at(p.t), told = c && (p.group === 'offen' || on || TONE[c.state]);
    return `<div class="point"><div><h3>${esc(p.title)}</h3><p class="soft">${esc(p.claim)}</p><p>${esc(p.reason)}</p>${p.loose ? '<p class="soft small">Eine Zahl darin konnte das Tagebuch nicht belegen.</p>' : ''}${can ? `<p><b>Vorschlag:</b> ${esc(WI.offer(p))}</p>` : ''}${told ? `<div class="count ${TONE[c.state] || ''}"><b>${WI.SAY[c.state]}</b><span>${esc(c.text)}</span></div>` : ''}
      <details class="metric"><summary><span>Im Video${at ? ` bei ${at}` : ''}</span></summary><div class="quote"><p lang="en">„${esc(p.q)}“</p>${m.yt ? `<p><a class="where" href="${WI.link(m.yt, p.t)}" target="_blank" rel="noopener">Stelle ansehen</a></p>` : ''}</div></details></div>${can ? `<button type="button" class="btn${on ? ' second' : ''}" data-act="adopt" data-v="${esc(k)}" aria-pressed="${!!on}">${on ? '✓ Übernommen' : 'Übernehmen'}</button>` : ''}</div>`;
  }
  function vVideo(m) {
    const card = (h, x) => `<section class="card"><h2>${h}</h2>${x}</section>`, l = g => m.points.filter(p => p.group === g), n = m.points.length, wait = { neu: !host ? 'Der PC wertet dieses Video noch aus.' : ki.login ? 'Dieses Video ist als Nächstes dran.' : 'Dafür fehlt noch dein Schlüssel von Anthropic. <a class="where" href="#mehr">Zu den Einstellungen</a>', liest: 'Die KI liest das Video. Das dauert meist ein bis drei Minuten.' }[m.state];
    const info = [m.end ? `${WI.at(m.end)} lang` : '', m.state === 'fertig' ? pl(n, 'Punkt', 'Punkte') : '', m.dropped ? `${m.dropped} ohne Beleg im Text weggelassen` : ''].filter(Boolean).join(', ');
    const does = !host || m.state === 'liest' ? '' : `<div class="chips">${m.state === 'neu' ? '' : `<button type="button" class="btn second" data-act="knowagain" data-v="${m.id}">${m.state === 'fehler' ? 'Noch einmal versuchen' : 'Neu auswerten'}</button>`}<button type="button" class="btn second" data-act="knowgone" data-v="${m.id}">${ui.sureKnow === m.id ? 'Wirklich löschen?' : 'Video löschen'}</button></div>`;
    return `<section class="card"><h2>Was dir dieses Video bringt</h2>${wait ? `<p role="status">${wait}</p>` : m.error ? `<p class="neg" role="alert">${esc(m.error)}</p>` : `<p class="sum">${esc(m.sum) || (n ? 'Die Punkte stehen unten.' : 'Darin war nichts, was sich als Regel eignet.')}</p>`}<p class="soft small">${info}</p></section>
      ${Object.entries(WI.GROUPS).map(([g, h]) => (l(g).length ? card(h, l(g).map(p => vPoint(p, m)).join('')) : '')).join('')}${n ? '<p class="soft small" style="padding:0 4px">Die Urteile stammen von der KI und sind eine Einschätzung. Was im Video gesagt wird, ist eine Behauptung. Zitate hat das Programm im Text gesucht, gezählt hat es selbst.</p>' : ''}${does}`;
  }
  function vAddVideo() {
    const FILM = { wahl: 'Wähle das Video im geöffneten Fenster.', stopp: 'Wird abgebrochen …', laden: `Die Spracherkennung wird einmal geladen: ${(film || {}).prozent} %`, ton: 'Der Ton wird aus dem Video geholt.', text: `Der Ton wird auf diesem PC zu Text: ${(film || {}).prozent} %. Das kann so lange dauern wie das Video. Du kannst das Tagebuch weiter benutzen.` };
    const input = (k, l) => `<input type="text" data-know="${k}" aria-label="${l}" placeholder="${l}" autocomplete="off" spellcheck="false" maxlength="300" value="${esc(draft[k])}">`;
    return `<section class="card abgleich" id="neuesvideo"><h2>Video hinzufügen</h2>${film ? `<p class="note" role="status">${FILM[film.teil]}</p>${['laden', 'ton', 'text'].includes(film.teil) ? '<div class="chips"><button type="button" class="btn second" data-act="filmstop">Abbrechen</button></div>' : ''}` : `${input('title', 'Titel, wenn du einen eigenen willst')}${input('link', 'Link zu YouTube, wenn es einen gibt')}<textarea data-know="text" rows="6" aria-label="Transkript" placeholder="Transkript hier einfügen" spellcheck="false">${esc(draft.text)}</textarea>
      <div class="chips"><button type="button" class="btn" data-act="knowadd">Auswerten</button><button type="button" class="btn second" data-act="film">Videodatei wählen</button></div>${draft.error ? `<p class="neg" role="alert">${esc(draft.error)}</p>` : ''}
      <p class="soft small"><b>YouTube:</b> Klappe unter dem Video die Beschreibung auf und klicke auf „Transkript anzeigen“. Markiere den Text von der ersten bis zur letzten Zeile, kopiere ihn und füge ihn hier ein.<br><b>Discord:</b> Lade das Video herunter und wähle die Datei. Sie bleibt auf diesem PC, nur der Text geht an die KI.</p>`}${ki.login ? '' : '<p class="note">Dafür fehlt noch dein Schlüssel von Anthropic. <a class="where" href="#mehr">Zu den Einstellungen</a></p>'}</section>`;
  }
  /** Am PC stehen Liste und Video nebeneinander, am iPhone nacheinander. */
  function vKnow(parts) {
    const { items } = knowNow(), top = (h, x, back = '') => `<div class="top"><div>${back || '<h1>Videos</h1>'}<div class="huge name">${h}</div><div class="soft">${x}</div></div>${back ? '' : parts}</div>`;
    if (!K) return `${top('Noch nicht bereit', 'Er braucht dein echtes Konto.')}<div class="body"><section class="card"><p class="soft">Videos werden für deinen echten Handel beurteilt. Mit den Beispieldaten geht das nicht.</p></section></div>`;
    const thin = phone(), add = host && (ui.addVid || film || !items.length), m = add ? null : items.find(x => x.id === ui.vid) || (thin ? null : items[items.length - 1]), on = adopted();
    const STATE = { neu: 'wartet', liest: 'wird gelesen', fehler: 'nicht geklappt' }, line = x => { const n = x.points.filter(p => p.group === 'lohnt').length; return STATE[x.state] || (n ? pl(n, 'Vorschlag', 'Vorschläge') : 'nichts Neues für dich'); };
    const list = `<div class="col">${items.length ? `<section class="card videos">${[...items].reverse().map(x => `<button type="button" data-act="vid" data-v="${x.id}" aria-pressed="${x === m}"><b>${esc(x.title)}</b><span class="soft small">${short(TB.dayOf(x.at))}, ${line(x)}</span></button>`).join('')}</section>` : ''}
      ${host ? (add && !thin ? '' : '<button type="button" class="btn second" data-act="vidadd">Video hinzufügen</button>') : `<p class="soft small" style="padding:0 4px">${items.length ? '' : 'Noch keine Videos. '}Neue Videos gibst du am PC hinein.</p>`}
      ${on.length ? `<section class="card" id="aktiv"><h2>Im Check aktiv</h2>${on.map(a => `<div class="live"><span>${esc(WI.offer({ ...a, id: a.key }))}</span><button type="button" class="link" data-act="adopt" data-v="${esc(a.key)}">Aus</button></div>`).join('')}</section>` : ''}</div>`;
    const back = thin && (m || add) && items.length ? '<button type="button" class="back" data-act="vid" data-v="">‹ Videos</button>' : '';
    return `${top(add ? 'Neues Video' : m ? esc(m.title) : pl(items.length, 'Video', 'Videos'), add ? 'Die KI liest es und sagt dir, was davon für dich brauchbar ist.' : m ? `Vom ${short(TB.dayOf(m.at))}` : 'Was davon für dich brauchbar ist', back)}<div class="body"><div class="${thin ? 'col' : 'know'}">${thin && (m || add) ? '' : list}${add || m ? `<div class="col">${add ? vAddVideo() : vVideo(m)}</div>` : ''}</div></div>`;
  }
  // ── Sprachnotizen am Trade: Die Aufnahme bleibt erhalten, der PC macht daraus Text ──
  const N = TB.nach, tones2 = new Map(), noTone = new Set(); // noTone: Aufnahmen, die gerade nicht zu Text werden können
  let note = null, noteRec = null, noteError = '', noteAt = '', hearing = null, playing = null, toneEl = null; // note: laufende Aufnahme { trade, art, state, ts }
  const tonesOf = (t, art) => Object.entries(user.tones).filter(([, o]) => TB.group.legsOf(t).some(l => l.id === o.trade) && (art === undefined || (o.art || '') === art)).sort((a, b) => a[1].ts - b[1].ts);
  const noteTime = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  /** Erster Tipp nimmt auf, zweiter beendet. Nach zwei Minuten und beim Verlassen der Seite endet die Aufnahme von selbst und bleibt erhalten. */
  async function noteTap(trade, art) {
    if (note) { if (note.state === 'rec') stopNote(); return; }
    if (rec || chat.state === 'open') return;
    hush(); noteError = ''; noteAt = trade + art; note = { trade, art, state: 'open' }; const mine = note;
    try { const r = await TB.aufnahme.start(() => stopNote(), TB.aufnahme.NOTE); noteRec = r; if (note !== mine) { noteRec = null; await r.drop(); return; } Object.assign(note, { state: 'rec', ts: Date.now() }); }
    catch (e) { if (note === mine) note = null; noteError = e.name === 'NotFoundError' ? 'Hier ist kein Mikrofon angeschlossen.' : host ? DENIED : 'Das iPhone gibt das Mikrofon gerade nicht frei. Erlaube es, wenn es fragt, oder tippe in das Feld und dann auf das Mikrofon der Tastatur.'; }
    draw();
  }
  async function stopNote() {
    const n = note, r = noteRec; if (!n) return; if (n.state === 'open') { note = null; return; } if (n.state !== 'rec') return; n.state = 'save'; noteRec = null; draw();
    try {
      const { data: d, sec } = TB.aufnahme.wav(await r.stop()), id = TB.bilder.newId();
      if (host) tell({ type: 'tonsave', id, data: d }); else { await TB.bilder.box.put(id, d); if (hosted) pend(l => [...l, 'ton/' + id]); }
      tones2.set(id, d); user.tones[id] = { trade: n.trade, ts: n.ts, sec, ...(n.art === 'aus' ? { art: 'aus' } : {}) }; save();
    } catch { noteError = `Die Aufnahme hat nicht geklappt.${host ? ' Versuche es noch einmal.' : ' Tippe in das Feld und dann auf das Mikrofon der Tastatur.'}`; }
    note = null; hearNotes(); draw();
  }
  setInterval(() => { const e = $('#notetime'); if (e && note && note.state === 'rec') e.textContent = noteTime((Date.now() - note.ts) / 1000); }, 500);
  function dropNote(id) { if (playing === id) muteNote(); delete user.tones[id]; tones2.delete(id); if (host) tell({ type: 'tongone', id }); else TB.bilder.box.del(id).catch(() => {}); save(); }
  /** Holt eine Aufnahme von diesem Gerät, am iPhone sonst aus OneDrive. */
  async function wantNote(id) {
    if (asked2.has(id)) return; asked2.add(id);
    if (host) return tell({ type: 'tonread', id });
    let d = await TB.bilder.box.get(id).catch(() => null);
    if (!d && ready()) { d = await Y.phone.getPic(id, 'ton').catch(() => null); if (d) await TB.bilder.box.put(id, d).catch(() => {}); }
    if (d) gotTone2(id, d); else setTimeout(() => asked2.delete(id), 20000);
  }
  function gotTone2(id, d) { tones2.set(id, d); for (const b of $$(`[data-act=toneplay][data-v="${id}"]`)) b.disabled = false; }
  function muteNote() { playing = null; if (toneEl) { toneEl.onended = toneEl.onerror = null; toneEl.pause(); } }
  function playNote(id) {
    const same = playing === id; hush(); if (same || !tones2.has(id)) return;
    playing = id; toneEl ||= new Audio(); const end = () => { if (playing === id) { muteNote(); redraw(); } };
    toneEl.src = 'data:audio/wav;base64,' + tones2.get(id); toneEl.onended = toneEl.onerror = end; toneEl.play().catch(end);
  }
  /** Der PC macht aus Aufnahmen Text, auch aus denen vom iPhone, eine nach der anderen. */
  function hearNotes() {
    if (!host || hearing) return; const x = Object.entries(user.tones).find(([id, o]) => o.said === undefined && !noTone.has(id)); if (!x) return;
    hearing = x[0]; tell({ type: 'tontext', id: x[0] });
  }
  const glue = (...l) => l.map(s => (s || '').trim()).filter(Boolean).join('\n');
  function gotNoteText(m) {
    const o = user.tones[m.id], t = o && byId(o.trade); hearing = null; chat.ear = m.ohr;
    if (o && m.text == null) { noTone.add(m.id); if (m.error) { noteError = m.error; noteAt = o.trade + (o.art || ''); } setTimeout(() => { noTone.delete(m.id); hearNotes(); }, 10 * TB.MIN); }
    else if (o) {
      o.said = m.text; const id = (t || { id: o.trade }).id;
      if (o.art !== 'aus') { gather(id); const n = user.notes[id] ||= { text: '', tags: [] }; n.text = glue(n.text, m.text); o.used = true; fill('#note', id, n.text); }
      else if (t && TB.group.noteOf(t, user.notes).exit !== undefined && !whys[id]) { gather(id); user.notes[id].exit = glue(user.notes[id].exit, m.text); o.used = true; } // Schon gespeichert, etwa am iPhone
      else if (whys[id]) { whys[id].text = glue(whys[id].text, m.text); o.used = true; fill('#whytext', id, whys[id].text); }
      save(); refresh();
    }
    hearNotes(); redraw();
  }
  /** Schreibt in ein Feld, das gerade offen ist, sonst ginge der neue Text beim nächsten Tastendruck verloren. */
  const fill = (q, id, text) => { const e = $(q); if (e && e.dataset.id === id) e.value = text; };
  /** Aufnahmen und Knopf zum Sprechen. art: leer für die Notiz, „aus“ für den Ausstieg. */
  const vTones = (t, art = '') => (K && (host || hosted) ? `<div data-tones="${art}" data-id="${esc(t.id)}">${tonesIn(t, art)}</div>` : '');
  function tonesIn(t, art) {
    const here = note && note.trade === t.id && note.art === art ? note.state : '', bars = id => Array.from({ length: 36 }, (_, i) => `<i style="height:${25 + (parseInt(id[i % 16], 16) * 7 + i * 13) % 70}%"></i>`).join(''), busy = !!note || chat.state === 'rec';
    const row = ([id, o]) => `<div class="voice"><button type="button" class="go" data-act="toneplay" data-v="${id}" aria-label="${playing === id ? 'Anhalten' : 'Sprachnotiz anhören'}" ${tones2.has(id) ? '' : 'disabled'}>${playing === id ? VOICE_STOP : VOICE_PLAY}</button><span class="wave" aria-hidden="true">${bars(id)}</span><span class="small num">${noteTime(o.sec)}</span><button type="button" class="link small" data-act="tonegone" data-v="${id}">${ui.sureTone === id ? 'Wirklich?' : 'Löschen'}</button></div>${o.said === undefined ? `<p class="soft small">${!host ? 'Der Text kommt, sobald der PC läuft.' : noTone.has(id) ? 'Der Text folgt später.' : hearing === id && !chat.ear ? `Die Spracherkennung wird einmal geladen: ${chat.load} %` : 'Wird auf diesem PC zu Text.'}</p>` : o.said === '' ? '<p class="soft small">Darin war nichts zu verstehen.</p>' : ''}`;
    const go = here === 'rec' ? `<button type="button" class="voice rec" data-act="tone" data-id="${esc(t.id)}" data-v="${art}"><span class="go">${VOICE_STOP}</span><span>Aufnahme läuft, tippe zum Beenden</span><span class="small num" id="notetime">${noteTime((Date.now() - note.ts) / 1000)}</span></button>` : `<button type="button" class="btn second speak" data-act="tone" data-id="${esc(t.id)}" data-v="${art}" ${busy ? 'disabled' : ''}>${VOICE_MIC}${here === 'save' ? 'Wird gespeichert …' : here ? 'Mikrofon öffnet …' : tonesOf(t, art).length ? 'Weitere Sprachnotiz' : 'Sprechen'}</button>`;
    return `${tonesOf(t, art).map(row).join('')}${go}${noteError && noteAt === t.id + art ? `<p class="neg small" role="alert">${esc(noteError)}</p>` : ''}`;
  }
  const VOICE_PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>', VOICE_STOP = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/></svg>', VOICE_MIC = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/></svg>';

  // ── Warum raus? Gefragt wird nur bei einem Ausstieg von Hand. Stop und Ziel erkennt das Tagebuch selbst, ein Grund lässt sich am Trade trotzdem anklicken (Marco, 27.12.2026) ──
  const whys = {}, whySkip = new Set(); // whys: angefangene Antworten je Trade, gelten erst mit „Speichern“
  const canWhy = t => !!K && t.entryTs >= TB.FRESH && (N.asks(t) || !TB.isOpen(t)), asksWhy = t => canWhy(t) && !whySkip.has(t.id + N.hands(t)) && N.missing(t, noteOf(t));
  /** Die angefangene Antwort, sonst das Gespeicherte samt Aufnahmen, die noch nicht im Text stehen. Bis er antwortet, sind erkannte Gründe vorausgewählt. */
  const whyNow = t => { const n = noteOf(t); return whys[t.id] || { why: [...new Set([...(n.why || []), ...(n.exit === undefined || N.missing(t, n) ? N.found(t) : [])])], text: glue(n.exit, ...tonesOf(t, 'aus').filter(([, o]) => !o.used).map(([, o]) => o.said)), error: '' }; };
  const whyDraft = t => whys[t.id] ||= { ...whyNow(t) };
  function saveWhy(t) {
    const w = whyDraft(t), l = tonesOf(t, 'aus'); if (!w.why.length && !w.text.trim() && !l.length) { w.error = 'Wähle einen Grund, oder schreib oder sprich einen Satz.'; return; }
    gather(t.id); Object.assign(user.notes[t.id] ||= { text: '', tags: [] }, { why: w.why, exit: w.text.trim(), outs: N.hands(t) }); for (const [, o] of l) if (o.said !== undefined) o.used = true;
    delete whys[t.id]; save();
  }
  function whyForm(t, skip) {
    const w = whyNow(t), more = N.missing(t, noteOf(t)), before = noteOf(t).exit !== undefined, saved = !more && before && !whys[t.id], auto = !N.asks(t) && N.known(t);
    return `<h2>${auto ? 'Grund für den Ausstieg' : TB.isOpen(t) ? 'Warum bist du mit einem Teil raus?' : more && before ? 'Warum bist du mit dem Rest raus?' : 'Warum bist du raus?'}</h2>${more && before ? '<p class="soft small" style="margin:0 0 10px">Deine Angaben zum Teil davor stehen schon da. Ergänze, was dazukam, und speichere.</p>' : ''}${auto ? `<p class="soft small" style="margin:0 0 10px">${auto}, vom Tagebuch erkannt. Wenn du magst, ergänze etwas dazu.</p>` : ''}<div class="chips">${[...new Set([...N.WHYS, ...w.why])].map(x => `<button type="button" class="pick" data-act="why" data-id="${esc(t.id)}" data-v="${esc(x)}" aria-pressed="${w.why.includes(x)}">${esc(x)}</button>`).join('')}</div><textarea id="whytext" data-id="${esc(t.id)}" aria-label="Warum bist du raus?" placeholder="Eigener Grund oder mehr dazu">${esc(w.text)}</textarea>${vTones(t, 'aus')}
      <div class="chips"><button type="button" class="btn${saved ? ' second' : ''}" data-act="whysave" data-id="${esc(t.id)}">${saved ? '✓ Gespeichert' : 'Speichern'}</button>${skip ? `<button type="button" class="btn second" data-act="whyskip" data-v="${esc(t.id)}">Später</button>` : ''}</div>${w.error ? `<p class="neg small" role="alert">${esc(w.error)}</p>` : ''}`;
  }
  const vWhy = t => `<section class="card why">${whyForm(t)}</section>`;

  // ── Nachbereitung je Trade (nach.js) ──
  let review = null, reviewNext = 0; const reviewTries = {}, reviewErrors = {}; // review: läuft gerade { id, key, facts }
  const reviewOf = t => { const l = TB.group.legsOf(t).find(x => user.reviews[x.id]); return l ? user.reviews[l.id] : null; };
  const reviewKey = t => N.key(data.marks[t.id], noteOf(t), picsOf(t.id).map(x => x[0]), tonesOf(t).map(x => x[0]));
  /** Wann zuletzt etwas zu diesem Trade eingegeben wurde. */
  const changedAt = t => { const ids = TB.group.legsOf(t).map(l => l.id), l = [...ids.flatMap(i => ['mark/', 'note/'].map(k => k + i + '/')), ...[...picsOf(t.id).map(([i]) => 'bild/' + i), ...tonesOf(t).map(([i]) => 'ton/' + i)]]; return Math.max(0, ...Object.keys(entries).filter(p => l.some(x => p.startsWith(x))).map(p => entries[p][0])); };
  const stageOf = t => (whys[t.id] ? 'exit' : note && note.trade === t.id ? 'tone' : N.stage(t, { mark: data.marks[t.id], note: noteOf(t), tones: tonesOf(t).map(x => x[1]), changed: changedAt(t) }, Date.now()));
  function reviewFacts(t) {
    const l = user.checks.filter(c => c.scene === 'real' && c.result === 'opened'), hit = TB.konto.match(l, K.trades), ids = TB.group.legsOf(t).map(x => x.id);
    return N.facts(t, { mark: data.marks[t.id], note: noteOf(t), breaks: data.breaks[t.id], rules: data.rules, lage: factsOf(t), exits: exitOf(t), day: data.trades, check: l.find(c => hit[c.id] && ids.includes(hit[c.id].id)), events: W.EVENTS });
  }
  /** Ohne Angabe von selbst: der älteste Trade, bei dem alles da ist. Mit Trade per Knopf, auch am iPhone mit eigenem Schlüssel. */
  async function askReview(t) {
    const auto = !t; if (!K || !ki.login || ki.busy) return;
    if (auto) { if (!kiFree() || Date.now() < reviewNext) return; t = data.trades.find(x => !TB.isOpen(x) && x.entryTs >= TB.FRESH && !reviewOf(x) && (reviewTries[x.id] || 0) < 2 && stageOf(x) === 'ready'); if (!t) return; reviewTries[t.id] = (reviewTries[t.id] || 0) + 1; }
    const pics = N.pics(picsOf(t.id)), list = reviewFacts(t), facts = { fakten: list }; review = { id: t.id, key: reviewKey(t), facts: list }; ki.busy = true; delete reviewErrors[t.id];
    if (host) { tell({ type: 'kiFrage', art: 'nach', facts, bilder: pics }); return auto && redraw(); }
    const sent = []; for (const p of pics) { const d = shown.get(p.id) || await TB.bilder.box.get(p.id).catch(() => null) || (ready() ? await Y.phone.getPic(p.id).catch(() => null) : null); if (d) sent.push({ label: p.label, data: d }); }
    TB.direkt.review(facts, sent).then(result => ({ result, bilder: sent.length }), e => ({ error: e.message })).then(m => { Object.assign(ki, TB.direkt.status()); gotReview(m); });
  }
  function gotReview(m) {
    const x = review; review = null; ki.busy = false; if (!x) return; let r = null; try { r = m.result && N.check(JSON.parse(m.result), x.facts); } catch { /* unlesbar */ }
    const t = byId(x.id);
    if (r && t) { for (const l of TB.group.legsOf(t)) delete user.reviews[l.id]; user.reviews[t.id] = { ...r, at: Date.now(), key: x.key, pics: m.bilder || 0 }; save(); if (host) tell({ type: 'remind', to: 'trade-' + t.id, title: `Nachbereitung ${TB.market(t.idx)} ${t.dir === 'long' ? 'Long' : 'Short'}`, text: `${r.title}. Klicke hier zum Lesen oder Anhören.` }); }
    else { reviewErrors[x.id] = m.error || 'Die Antwort passte nicht zu deinen Zahlen und wurde verworfen.'; reviewNext = Date.now() + HOUR / 2; }
    redraw(); if (host) askKnow();
  }
  function vReview(t) {
    if (!K || TB.isOpen(t)) return '';
    const r = reviewOf(t), busy = review && review.id === t.id, err = reviewErrors[t.id], st = stageOf(t), card = x => `<section class="card review" id="nach" data-id="${esc(t.id)}"><h2>Nachbereitung</h2>${x}</section>`;
    const button = (l, second) => (ki.login ? `<button type="button" class="btn${second ? ' second' : ''}" data-act="review" data-v="${esc(t.id)}" ${ki.busy ? 'disabled' : ''}>${busy ? 'Wird geschrieben …' : l}</button>` : ''), wait = busy ? `<p class="note" role="status">Die KI liest deine Angaben und Bilder. Das dauert meist unter einer Minute.${host ? '' : ' Lass das Tagebuch so lange offen.'}</p>` : '', bad = err ? `<p class="neg" role="alert">${esc(err)}</p>` : '';
    if (r) {
      const part = (h, x) => (x ? `<div><h3>${h}</h3><p>${esc(x)}</p></div>` : ''), n = noteOf(t);
      const read = ['Kurse', factsOf(t) ? 'Trend und Zonen' : '', 'Stop', 'Bewertung', 'Regeln', 'Termine', n.text.trim() || n.exit || (n.why || []).length ? 'deine Notizen' : '', r.pics ? pl(r.pics, 'Bild', 'Bilder') : ''].filter(Boolean).join(', ');
      return card(`<p class="lead">${esc(r.title)}</p><div class="cols">${part('Das lief nach Plan', r.good)}${part('Das fiel auf', r.seen)}</div>${r.next ? `<div class="next"><h3>Fürs nächste Mal</h3><p>${esc(r.next)}</p></div>` : ''}${wait}${bad}${!busy && r.key !== reviewKey(t) ? '<p class="soft small">Du hast danach noch etwas geändert. Mit „Neu erstellen“ wird es berücksichtigt.</p>' : ''}<div class="chips">${ear(`nach:${t.id}`, 'Anhören', false)}${button('Neu erstellen', true)}</div>${earError()}<p class="soft small">Gelesen: ${read}. Der Text ist eine Einschätzung der KI zu einem einzelnen Trade.</p>`);
    }
    const say = { exit: 'Sie startet von selbst, sobald du gespeichert hast, warum du raus bist.', rate: 'Sie startet von selbst, sobald du den Trade bewertet hast: wo du warst und ob es nach Plan lief.', note: 'Sie startet von selbst, sobald du einen Grund angeklickt oder eine Notiz geschrieben oder gesprochen hast.', tone: 'Sie startet von selbst, sobald deine Sprachnotiz Text ist.', soon: 'Sie startet gleich von selbst. Bis dahin kannst du noch etwas ergänzen.', ready: 'Sie startet gleich von selbst.', old: 'Bei älteren Trades startet sie nur per Knopf.' }[st];
    return card(`${wait || `<p class="soft">${host ? (ki.login ? say : 'Dafür fehlt noch dein Schlüssel von Anthropic. <a class="where" href="#mehr">Zu den Einstellungen</a>') : st === 'ready' || st === 'soon' ? `Dein PC erstellt sie, sobald er läuft.${ki.login ? ' Du kannst sie auch gleich hier erstellen.' : ''}` : say}</p>`}${bad}${ki.login ? `<div class="chips">${button(host ? 'Jetzt erstellen' : 'Jetzt am iPhone erstellen', true)}</div>` : ''}`);
  }
  if (host) setInterval(() => { hearNotes(); askReview(); }, 20000);
  const freshTrades = () => data.trades.filter(t => t.entryTs >= TB.FRESH);
  /** Wochenbericht: ab Montag für die Woche davor. War der PC aus, kommt er beim nächsten Start in derselben Woche. */
  function askReport(byHand) {
    const l = freshTrades(), w = TB.bericht.due(l, data.now, reports); if (!w || (!byHand && (tries[w] || 0) >= 3)) return;
    tries[w] = (tries[w] || 0) + 1; ki.busy = true; ki.error = ''; ki.asked = TB.bericht.read(l, w, data.breaks, data.marks, TB.bericht.ruleFor(reports, w), Object.fromEntries(l.map(t => [t.id, exitOf(t)])), { rules: data.rules, noteOf, reviewOf }); tell({ type: 'kiFrage', art: 'woche', facts: { facts: ki.asked.facts } });
  }
  /** Fragt von selbst, erst wenn der Verlauf vollständig geladen ist. Nach einem Fehler wartet er zwölf Stunden, von Hand geht es sofort. */
  const kiFree = () => host && K && ki.login && !ki.busy && !acct.busy && !acct.progress && !acct.error;
  function autoKi() { if (!kiFree() || Date.now() < kiNext) return; askReview(); if (!ki.busy && (!insight || insight.v !== TB.verhalten.V)) askKi(); if (!ki.busy) askReport(); if (!ki.busy) askKnow(); }
  function gotInsight(m) {
    if (m.art === 'frage') { Object.assign(ki, m.ki); gotAnswer(m); return askKnow(); }
    if (m.art === 'wissen') return gotKnow(m);
    if (m.art === 'nach') { Object.assign(ki, m.ki); return gotReview(m); }
    const f = ki.asked; Object.assign(ki, m.ki, { error: m.error || '', asked: null });
    if (m.art === 'woche') {
      const r = m.result && f && TB.bericht.check(JSON.parse(m.result), f.facts);
      if (r) { reports = Object.fromEntries(Object.entries({ ...reports, [f.week]: { ...r, at: Date.now(), n: f.n, kept: f.kept, facts: f.facts.filter(x => r.facts.includes(x.id)) } }).sort().slice(-26)); store(REPORTS, reports); soon(); tell({ type: 'remind', to: 'assistent', title: 'Dein Wochenbericht ist da', text: `Deine Regel für diese Woche: ${TB.bericht.RULES[r.rule].text}` }); }
      else { ki.error ||= 'Der Wochenbericht passte nicht zu deinen Zahlen und wurde verworfen. Der Assistent versucht es später noch einmal.'; kiNext = Date.now() + 12 * HOUR; }
      return redraw();
    }
    if (m.error) kiNext = Date.now() + 12 * HOUR;
    if (m.result && f) { insight = { at: Date.now(), v: TB.verhalten.V, ...f, ...TB.verhalten.check(JSON.parse(m.result), f.facts) }; store(KI, insight); soon(); if (insight.findings.length) tell({ type: 'remind', to: 'assistent', title: 'Dein Assistent hat etwas gefunden', text: `${insight.findings[0].title}. Klicke hier zum Ansehen oder Anhören.` }); }
    redraw();
  }
  function remindPics() {
    if (!host || !K) return;
    for (const x of slots(ts => Date.now() - ts < NEAR)) {
      if (told.has(x.key)) continue; told.add(x.key);
      tell({ type: 'remind', title: `${ART[x.art]} ${TB.market(x.t.idx)} ${x.t.dir === 'long' ? 'Long' : 'Short'}: Bild machen?`, text: (['ab', 'aus'].includes(x.art) && asksWhy(x.t) ? 'Und halte im Tagebuch kurz fest, warum du raus bist. ' : '') + (window.TB_HOST.keys ? 'Klicke in den Chart und drücke Strg+Alt+B.' : `In TradingView auf die Kamera und „Bild kopieren“, dann im Tagebuch auf „${ART[x.art]} einfügen“.`), ...(['ab', 'aus'].includes(x.art) ? { to: 'trade-' + x.t.id } : {}) });
    }
  }
  /** Bild aus der Zwischenablage, vom Programm geholt. */
  async function gotClip(m) {
    if (m.error) { picError = m.error; return redraw(); }
    if (!K) { picError = 'Verbinde zuerst dein Konto bei Capital.com in den Einstellungen.'; if (!m.trade) failed(); return redraw(); }
    await addPics([new File([Uint8Array.from(atob(m.data), c => c.charCodeAt(0))], 'tradingview.png', { type: 'image/png' })], m.trade || LOOSE, m.art, !m.trade, m.symbol);
  }
  const canPaste = !!host || !!(navigator.clipboard && navigator.clipboard.read);
  const pasteButton = (id, art) => `<button type="button" class="btn" data-act="picclip" data-id="${esc(id)}" data-v="${art}">${ART[art]} einfügen</button>`;
  /** Ohne Angabe: erst das Bild vom Einstieg, bei geschlossenen Trades danach das vom Ausstieg. */
  const guessArt = id => { const has = a => picsOf(id).some(([, p]) => p.art === a); return !has('ein') ? 'ein' : !TB.isOpen(byId(id)) && !has('aus') ? 'aus' : (slots(ts => Date.now() - ts < HOUR).filter(x => x.t === byId(id)).pop() || {}).art; };
  /** Am iPhone fragt Safari kurz nach und gibt das kopierte Bild dann direkt her. */
  async function pastePic(trade, art) {
    picError = '';
    if (host) return tell({ type: 'clip', trade, art });
    try {
      let file = null;
      for (const i of await navigator.clipboard.read()) { const t = i.types.find(x => x.startsWith('image/')); if (t) { file = await i.getType(t); break; } }
      if (file) return addPics([file], trade, art);
      picError = 'In der Zwischenablage liegt kein Bild. Kopiere zuerst den Screenshot.';
    } catch { picError = 'Das iPhone hat das Bild nicht freigegeben. Tippe noch einmal und dann auf „Einsetzen“.'; }
    redraw();
  }
  const picButton = (k, p) => `<button type="button" data-act="pic" data-v="${k}" aria-label="Bild vom ${when(p.ts)} öffnen">${picImg(k)}</button>`;
  /** Auf „Heute“: Trades der letzten Stunde ohne Bild. */
  function vPicBox() {
    if (!K) return '';
    const miss = host && !loosePics().length ? slots(ts => Date.now() - ts < HOUR).sort((a, b) => b.ts - a.ts)[0] : null;
    if (!miss) return '';
    return `<section class="card shotcard"><h2>Bild vom ${ART[miss.art]}?</h2><p class="soft small">${name(miss.t)}, ${hm(miss.ts)} Uhr. ${window.TB_HOST.keys ? 'Klicke in TradingView in den Chart und drücke Strg+Alt+B. Oder kopiere dort das Bild und füge es hier ein.' : 'In TradingView auf die Kamera und „Bild kopieren“, dann hier einfügen.'}</p><div class="chips" style="margin-top:12px">${pasteButton(miss.t.id, miss.art)}<button type="button" class="btn second" data-act="picskip" data-v="${esc(miss.key)}">Ohne Bild</button></div>${picError ? `<p class="note">${esc(picError)}</p>` : ''}</section>`;
  }
  const vPics = id => `<section class="card shotcard"><h2>Bilder</h2><div class="shots">${picsOf(id).map(([k, p]) => `<figure>${picButton(k, p)}<button type="button" class="art" data-act="picart" data-v="${k}" aria-label="Bezeichnung ändern">${ART[p.art] || 'Bild'}, ${hm(p.ts)}</button><button type="button" class="art" data-act="picmove" data-v="${k}">Anderer Trade</button></figure>`).join('')}</div><div class="chips" style="margin-top:12px">${canPaste ? [...new Set(TB.group.moments(byId(id)).map(m => m.art))].map(k => pasteButton(id, k)).join('') : ''}<label class="btn second">Datei wählen<input type="file" id="picfile" data-id="${id}" accept="image/*" multiple></label></div>${picError ? `<p class="note">${esc(picError)}</p>` : `<p class="soft small">${canPaste ? `Screenshot kopieren und hier einfügen${host ? ', auch mit Strg+V' : ''}. Speichern ist nicht nötig. ${host && window.TB_HOST.keys ? 'Strg+Alt+B nimmt den Chart auf, den du gerade vor dir hast. ' : ''}` : ''}${picsOf(id).length ? 'Unter dem Bild änderst du die Bezeichnung.' : ''}</p>`}</section>`;
  function finished() { link.busy = false; redraw(); if (again2) { again2 = false; soon(); } }
  if (host) host.addEventListener('message', e => {
    const m = e.data;
    if (m.konto) acct = { ...acct, ...m.konto };
    if (m.step === 'kerzen') { K && K.addBars(JSON.parse(m.kerzen)); return redraw(); }
    if (m.step === 'minuten') return gotMinutes(m);
    if (m.step === 'konto') return tookKonto(m);
    if (m.step === 'lenken') return steered(m);
    if (m.step === 'kurse') { quote(m.positions); if (K) { data.now = Date.now(); const n = goalNews(openNow()); if (n.length) tellNews(n); } return; }
    if (m.step === 'regeltest') return testBars(JSON.parse(m.text));
    if (m.step === 'klemme') return gotClip(m);
    if (m.step === 'bild') { const mine = fresh && fresh.id === m.id; if (m.data) { gotPic(m.id, m.data); if (mine && !fresh.ok) { fresh.ok = true; announce(); } return; } if (!m.error) { setTimeout(() => asked2.delete(m.id), 5000); return; } shown.delete(m.id); delete user.pics[m.id]; save(); picError = m.error; if (mine) { if (fresh.keys) failed(); fresh = null; } return redraw(); }
    if (m.step === 'bilder') { if (m.error) link.error = m.error; if (m.result) { asked2.clear(); noTone.clear(); hearNotes(); redraw(); } return; }
    if (m.step === 'aufnahme') { if (m.data) gotTone2(m.id, m.data); else setTimeout(() => asked2.delete(m.id), 5000); return; }
    if (m.step === 'notiztext') return gotNoteText(m);
    if (m.step === 'hin') { if (route()[0] === m.to) { readKi(); draw(true); } else location.hash = m.to; return; }
    if (m.step === 'ohrladen') { chat.load = m.prozent; return redraw(); }
    if (m.step === 'gehoert') return heard(m);
    if (m.step === 'videoteil') { film = { ...film, teil: m.teil, prozent: m.prozent }; return redraw(); }
    if (m.step === 'video') return gotFilm(m);
    if (m.step === 'ki') { Object.assign(ki, m.ki); return redraw(); }
    if (m.step === 'grund') return gotReason(m);
    if (m.step === 'frueher') return gotEarlier(m);
    if (m.step === 'werte') return gotValues(m);
    if (m.step === 'ergebnis') return gotQuick(m);
    if (m.step === 'kiantwort') return gotInsight(m);
    if (m.step === 'ton') return gotTone(m);
    if (m.step === 'stimme') { Object.assign(vox, m.stimme); return draw(); }
    if (m.step === 'stimmen') { Object.assign(vox, m.stimme); return gotVoices(m.result ? TB.stimme.sort(JSON.parse(m.result)) : null, m.error); }
    if (m.step === 'kizugang') { Object.assign(ki, m.ki, { wait: false, formError: m.error || '' }); if (!m.error) { kiNext = 0; autoKi(); } return draw(); }
    if (m.step === 'zugang') { acct.wait = false; acct.formError = m.error || ''; return draw(); }
    Object.assign(link, m.sync); link.error = m.error || '';
    if (m.step === 'zugaenge' && !m.error) { const at = Date.now(); store(GAVE, at); window.TB_HOST.state[GAVE] = at; link.handed = true; again2 = true; }
    if (m.step === 'koppeln' && m.result) { link.qr = m.result; link.handed = false; link.lacks = null; }
    if (m.step === 'abgleich' && !m.error) { const wasLast = link.last; if (m.result) take(JSON.parse(m.result)); if (m.result && !wasLast) link.qr = ''; tell({ type: 'pics', keep: Object.keys(user.pics), gone: gonePics(), tones: Object.keys(user.tones), tonesGone: goneTones() }); }
    if (m.step === 'entkoppeln' || m.step === 'trennen') { link.qr = ''; link.last = null; }
    finished();
  });
  /** Beim Öffnen: erst abgleichen, dann bei Bedarf die Anmeldung erneuern. Nie, während gerade etwas eingegeben wird. */
  async function opened() {
    peek(true);
    const at = Date.now(), idle = () => document.visibilityState === 'visible' && Date.now() - at < 15000 && !ck && !$('.scan') && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    await sync(); if (hosted && !link.busy && await Y.phone.renew(idle)) return;
    travel(); watchNow(); askValues(); askQuick();
  }
  // ── Unterwegs: Meldet sich der PC nicht, holt das iPhone neue Trades selbst (unterwegs.js) ──
  const PC_AWAY = 6 * TB.MIN; let trip = { ...(hosted ? TB.unterwegs.status() : {}), busy: false, error: '', progress: '', halted: false };
  async function travel(byHand) {
    if (!hosted || !trip.login || trip.busy || !pcStand || (!byHand && (trip.halted || Date.now() - pcStand.synced < PC_AWAY || Date.now() - TB.unterwegs.news(pcStand) < 100000))) return;
    trip.busy = true; trip.halted = false; trip.error = ''; if (route()[0] === 'mehr') redraw();
    try { await TB.unterwegs.refresh(pcStand, t => { trip.progress = t; if (route()[0] === 'mehr') redraw(); }); }
    catch (e) { trip.error = e.message; trip.halted = /^error\.(invalid|null)/.test(e.code || ''); } // Einen abgelehnten Zugang nicht ständig wieder probieren
    trip.busy = false; trip.progress = ''; if (!pcStand) return;
    const r = route(), one = () => r[0] === 'trade' && JSON.stringify([byId(r[1]), data.marks[(byId(r[1]) || {}).id]]), before = one();
    takeSnapshot(TB.unterwegs.overlay(pcStand)); refresh(); settle(); if (r[0] !== 'trade' || before !== one()) redraw(); else stamp();
  }
  /** Schaut nur nach den offenen Positionen, damit ihre Werte mit Capital.com mitlaufen, auch wenn der PC an ist. Kam etwas dazu oder weg, holt travel den Rest. */
  let peeking = false, peekAt = 0, handled = '', peekError = '';
  async function peek(soon) {
    if (!hosted || !trip.login || trip.halted || trip.busy || peeking || !pcStand || !K || document.visibilityState !== 'visible' || (!soon && Date.now() < peekAt)) return;
    peeking = true;
    try { const l = await TB.unterwegs.live(); if (trip.login) { live = l; quote(l.raw); } peekError = ''; peekAt = Date.now() + (l.pos.size ? 10000 : 30000); }
    catch (e) { peekError = e.message; peekAt = Date.now() + 60000; if (/^error\.(invalid|null)/.test(e.code || '')) { trip.halted = true; trip.error = e.message; } }
    peeking = false; if (!K || !pcStand || !trip.login) return;
    refresh(); renew();
    if (peekError || link.busy || !lively()) return;
    const now = TB.unterwegs.current(K.trades, live), seen = JSON.stringify([...live.pos].map(([id, p]) => [id, p.size]).sort());
    if (now.book && handled !== seen) { await travel(true); if (!trip.error) handled = seen; } // Einmal je Änderung, sonst liefe es im Kreis
    else if (now.stops && Date.now() - TB.unterwegs.news(pcStand) >= 100000) await travel(true);
  }
  // ── Meldungen bei geschlossener App (dienst.js) ──
  let guard = { linked: hosted && TB.dienst.linked(), state: null, busy: false, error: '', formError: '', said: '' };
  /** Führt einen Schritt mit dem Dienst aus und zeigt danach seinen Stand. */
  async function guarded(step, field = 'error') {
    if (guard.busy) return; guard.busy = true; guard[field] = ''; guard.said = ''; if (['mehr', 'bot'].includes(route()[0])) redraw();
    try { await step(); guard.linked = TB.dienst.linked(); guard.state = guard.linked ? await TB.dienst.look() : null; guard.error = ''; keepBot(); sendGoals(); } catch (e) { guard[field] = e.message; guard.linked = TB.dienst.linked(); }
    guard.busy = false; if (['mehr', 'heute', 'bot'].includes(route()[0])) redraw();
  }
  // ── Gold-Bot im Demokonto (bot.js, dienst/bot.mjs) ──
  /** Das iPhone fragt den Dienst, der PC zeigt den Stand, den das iPhone beim Abgleich mitgibt. */
  const BOT = TB.bot, botNow = () => (guard.state && guard.state.bot) || user.bot;
  function keepBot() {
    const b = guard.state && guard.state.bot; if (!b || (!user.bot && !b.on && !b.trades.length)) return;
    const { upl, seen, ...t } = b.trade || {}, now = { on: b.on, risk: b.risk, today: b.today, trade: b.trade && t, trades: b.trades, ...(b.mit ? { mit: b.mit } : {}), ...(b.account ? { account: { name: b.account.name, currency: b.account.currency } } : {}) }, { at, ...was } = user.bot || {};
    if (JSON.stringify(now) !== JSON.stringify(was)) { user.bot = { at: Date.now(), ...now }; save(); }
  }
  const botWay = t => `Gold ${t.dir === 'long' ? 'Long' : 'Short'}`, HOW = { stop: 'am Stop', ziel: 'am Ziel', zeit: 'zum Tagesschluss', aus: 'beim Ausschalten', hand: 'von Hand geschlossen' };
  const SKIP = { spaet: 'Der Ausbruch war schon vorbei, als der Bot dazukam.', belegt: 'Im Demokonto war schon eine Gold-Position offen.', zu: 'Gold war gerade nicht handelbar.', spread: 'Der Spread war zu groß.', klein: 'Das Risiko reicht nicht für die kleinste Größe.', nein: 'Capital.com hat den Einstieg abgelehnt.', offen: 'Der Einstieg kam nicht zustande.' };
  /** Ein Satz dazu, was der Bot heute tut. */
  function botToday(b) {
    const now = Date.now(), { day, m } = BOT.local(now), d = b.today && b.today.day === day ? b.today : { state: 'wait' }, at = min => hm(TB.zoned(day, 0, min, TB.AMS));
    if (b.trade) return `${botWay(b.trade)} offen${b.trade.upl == null || host ? '' : `, gerade ${usds(b.trade.upl)}`}.`; if (!b.on) return 'Ausgeschaltet.'; if (TB.weekday(day) > 4) return 'Am Wochenende ruht Gold.';
    if (d.state === 'against') return `Um ${hm(d.ts)} Uhr brach Gold nach ${d.dir === 'long' ? 'oben' : 'unten'} aus, gegen den Trend. Heute kein Trade.`;
    if (d.state === 'skip') return `Heute kein Trade. ${SKIP[d.why] || ''}`; if (d.state === 'order') return 'Der Bot eröffnet gerade einen Trade.'; if (d.state === 'trade') return 'Der Trade von heute ist abgeschlossen.';
    if (d.state === 'none' || m >= BOT.LAST + 10) return 'Heute kein Ausbruch, kein Trade.'; if (m < BOT.OPEN) return `Wartet. Ab ${at(BOT.OPEN)} Uhr achtet der Bot auf den Ausbruch.`;
    return d.state === 'thin' ? 'Es fehlen noch Kurse aus der Asia-Range.' : `Noch kein Ausbruch. Der Bot wartet bis ${at(BOT.LAST)} Uhr.`;
  }
  function vBot() {
    const b = botNow(), able = hosted && guard.linked, s = BOT.stats(b ? b.trades : []), clock = h => `${hm(TB.zoned(BOT.local(Date.now()).day, h, 0, TB.AMS))} Uhr`, p = t => `<p class="soft">${t}</p>`, off = guard.busy ? 'disabled' : '';
    const top = `<div class="top"><div><h1>Gold-Bot im Demokonto</h1><div class="huge ${s.n ? 'num' : 'name'}">${s.n ? rr(s.sum) : 'Noch kein Trade'}</div><div class="soft">${s.n} von ${BOT.NEED} Trades bis zum Urteil</div></div></div>`;
    const why = guard.error ? `<p class="neg" role="alert">${esc(guard.error)}</p>` : able && b && b.error ? `<p class="note">${esc(b.error)}${b.ok ? ` Zuletzt erreicht: ${when(b.ok)}.` : ''}</p>` : '';
    const ctl = host ? p('Ein- und ausschalten kannst du den Bot am iPhone.') : !hosted ? '' : !guard.linked ? `${p('Der Bot läuft in deinem Internetdienst. Er ist hier noch nicht verbunden.')}<div class="chips" style="margin-top:12px"><a class="btn link" href="#mehr">Zu den Einstellungen</a></div>` : guard.state && !guard.state.bot ? p('Dein Internetdienst kennt den Bot noch nicht. Er aktualisiert sich gerade.')
      : !guard.state ? (guard.busy ? p('Fragt den Dienst …') : '<div class="chips" style="margin-top:12px"><button type="button" class="btn second" data-act="glook">Neu prüfen</button></div>')
        : `<div class="chips" style="margin-top:12px"><button type="button" class="btn${b.on ? ' second' : ''}" data-act="${b.on ? 'botoff' : 'boton'}" ${off}>${guard.busy ? 'Einen Moment …' : b.on ? (ui.sureBot ? 'Offenen Trade schließen und ausschalten?' : 'Ausschalten') : 'Einschalten'}</button></div>`;
    const t = b && b.trade, open = t ? `<div class="rows" style="margin-top:8px"><div><span>Einstieg</span><b class="num">${px(t.entry)}</b></div><div><span>Stop</span><b class="num">${px(t.stop)}</b></div><div><span>Ziel</span><b class="num">${px(t.goal)}</b></div><div><span>Risiko</span><b class="num">${usd(t.risk)}</b></div><a href="#bot-${esc(t.id)}"><span class="ask">Chart ansehen</span><span aria-hidden="true">›</span></a></div>` : '';
    const acc = b && b.account, cash = !acc ? '' : acc.currency ? `<div class="rows" style="margin-top:8px"><div><span>Demokonto</span><b>${esc(acc.name) || none}</b></div>${acc.balance == null ? '' : `<div><span>Kontostand<br><span class="soft small">${when(acc.at)}, mit offenen Trades</span></span><b class="num">${acc.balance < 0 ? '−' : ''}${nf(acc.balance, 2)} ${esc(acc.currency)}</b></div>`}<div><span>Währung</span><b>${esc(acc.currency)}</b></div></div>${acc.currency === 'USD' ? '' : `<p class="note" style="margin-top:12px">Dieses Konto läuft in ${esc(acc.currency)}. Ergebnisse in $ sind hier eigentlich ${esc(acc.currency)}.</p>`}` : '<p class="note" style="margin-top:12px">Welches Demokonto aktiv ist, nennt Capital.com gerade nicht eindeutig.</p>';
    const verdict = { plus: 'Im Plus, durch Zufall kaum zu erklären.', minus: 'Im Minus, durch Zufall kaum zu erklären. Diese Regel gehört abgeschaltet.', offen: 'Nicht von Zufall zu unterscheiden.' }[s.verdict] || `Vor ${BOT.NEED} Trades sagt das Ergebnis noch nichts Sicheres.`;
    const sum = s.n ? `<section class="card"><h2>Ergebnis</h2><dl class="kpis"><div><dt>Pro Trade</dt><dd class="num">${rr(s.avg, 2)}</dd>${s.band == null ? '' : `<span class="small">± ${n1(s.band)}</span>`}</div><div><dt>Gewonnen</dt><dd class="num">${pc(s.wins)}</dd></div><div><dt>Im Demokonto</dt><dd class="num">${usds(s.net)}</dd></div></dl><p class="soft small" style="margin-top:12px">${verdict} 1 R ist das Risiko eines Trades.${s.missing ? ` Bei ${pl(s.missing, 'Trade', 'Trades')} fehlt das Ergebnis, sie zählen nicht mit.` : ''}</p></section>` : '';
    const list = b && b.trades.length ? `<section class="card"><h2>Trades</h2><div class="rows">${b.trades.slice(-ui.shown).reverse().map(x => `<a href="#bot-${esc(x.id)}"><span><b>${botWay(x)}</b><br><span class="soft small">${short(TB.dayOf(x.ts))}, ${hm(x.ts)} Uhr${HOW[x.how] ? `, ${HOW[x.how]}` : ''}</span></span><span class="r"><b class="num">${x.net == null ? none : usds(x.net)}</b><br><span class="soft small num">${x.r == null ? '' : rr(x.r, 2)}</span></span></a>`).join('')}</div></section>` : '';
    const also = !b || !b.mit ? '' : `<section class="card" id="mit"><h2>Rechnet nur mit</h2><p class="soft small">Seit ${short(b.mit.since)}, ohne Auftrag und mit echtem Spread gerechnet. Neue Werte kommen nach Handelsschluss.</p><div class="rows" style="margin-top:8px">${TB.mit.RULES.map(r => { const x = b.mit.rules.find(v => v.id === r.id) || { n: 0, days: 0 }, says = { plus: 'Im Plus, durch Zufall kaum zu erklären', minus: 'Im Minus, durch Zufall kaum zu erklären', offen: 'Nicht von Zufall zu unterscheiden' }[x.verdict];
      return `<div><span><b>${r.name}</b><br><span class="soft small">${x.days ? `${pl(x.n, 'Trade', 'Trades')} an ${pl(x.days, 'Tag', 'Tagen')}${x.spread ? `, ${x.spread}-mal Spread zu groß` : ''}${x.gaps ? `, ${x.gaps}-mal ohne Kurse` : ''}${says ? `<br>${says}` : ''}` : 'Noch kein Tag ausgewertet'}</span></span><span class="r"><b class="num">${x.n ? rr(x.avg, 2) : ''}</b>${x.band == null ? '' : `<br><span class="soft small num">± ${n1(x.band)}</span>`}</span></div>`; }).join('')}</div><p class="soft small" style="margin-top:12px">Schnitt pro Trade. Ein Urteil gibt es ab ${TB.mit.NEED} Trades je Regel. Umgestellt wird nichts von selbst.</p></section>`;
    const risk = able && b && guard.state && guard.state.bot ? `<h2 style="margin-top:20px">Risiko pro Trade in $</h2><div class="seg wide" role="group">${BOT.RISKS.map(v => `<button type="button" data-act="botrisk" data-v="${v}" aria-pressed="${v === b.risk}" ${off}>${nf(v, 0)}</button>`).join('')}</div>` : '';
    return `${top}<div class="body"><div class="two"><div class="col"><section class="card" id="bot"><h2>Heute</h2><p>${b ? botToday(b) : 'Ausgeschaltet.'}</p>${open}${host && user.bot ? `<p class="soft small" style="margin-top:8px">Stand vom iPhone: ${when(user.bot.at)}.</p>` : ''}${cash}${ctl}${why}</section>${sum}${also}</div><div class="col">
      <section class="card"><h2>So handelt der Bot</h2><ul class="todo"><li>Nur Gold, höchstens ein Trade am Tag, nur im Demokonto.</li><li>Einstieg, sobald ab ${clock(9)} eine 5-Minuten-Kerze außerhalb der Asia-Range schließt und die Richtung zum Trend der letzten 50 Tage passt.</li><li>Stop bei einem Viertel der üblichen Tagesspanne, Ziel doppelt so weit. Sonst schließt er um ${clock(22)}.</li></ul><p class="soft small" style="margin-top:12px">Test an alten Kursen: 2024 bis 2026 im Schnitt +0,24 R, 2010 bis 2023 −0,03 R. Ob die Regel trägt, zeigt erst das Demokonto.</p>${risk}</section>${list}</div></div></div>`;
  }
  // ── Ein Trade des Bots mit Chart. Das iPhone holt die Kurse über den Dienst aus dem Demokonto, der PC nimmt seine eigenen ──
  let botLive = false; // zeigt die Ansicht gerade einen offenen Trade?
  const botBars = {}, botTrade = id => { const b = botNow(); return b ? [...b.trades, ...(b.trade ? [b.trade] : [])].find(t => t.id === id) : null; };
  function vBotTrade(id) {
    const t = botTrade(id); if (!t) return `<div class="top"><h1>Diesen Trade gibt es hier nicht.</h1></div><div class="body"><a class="back" href="#bot">Zum Gold-Bot</a></div>`;
    const live = !!(botNow().trade && botNow().trade.id === id); botLive = live; const net = live ? t.upl : t.net, row = (l, v) => `<div><span>${l}</span><b class="num">${v}</b></div>`;
    return `<div class="top trade"><div><a class="back" href="#bot">‹ Gold-Bot</a><div class="huge name">${botWay(t)}</div><div class="soft">Demokonto, ${short(TB.dayOf(t.ts))}, ${hm(t.ts)} ${live ? 'Uhr, noch offen' : t.end ? `bis ${hm(t.end)} Uhr` : 'Uhr'}</div></div>${net == null ? '' : `<div class="huge num">${hero(net, true)}</div>`}</div>
    <div class="body"><section class="card"><div class="price" id="price"></div><p class="soft small" style="margin-top:10px">Die Fläche ist die Asia-Range. Gestrichelt: Einstieg, Stop und Ziel. Die Pfeile und Punkte zeigen Ein- und Ausstieg.</p></section>
    <section class="card"><div class="rows">${row('Einstieg', px(t.entry))}${live ? '' : row(`Ausstieg${HOW[t.how] ? `, ${HOW[t.how]}` : ''}`, px(t.exit))}${row('Stop', px(t.stop))}${row('Ziel', px(t.goal))}${row('Risiko', usd(t.risk))}${live ? '' : row('Ergebnis in R', rr(t.r, 2))}</div></section></div>`;
  }
  function botChart(id) {
    const el = $('#price'), t = botTrade(id), now = Date.now(), asia = { start: TB.zoned(t.day, 2, 0, TB.AMS), end: TB.zoned(t.day, 6, 0, TB.AMS) }, live = !t.end, to = Math.min(now, (t.end || now) + 90 * TB.MIN), c = botBars[t.day], wait = x => { el.classList.add('wait'); el.innerHTML = `<p class="soft">${esc(x)}</p>`; };
    let l = null;
    if (host) { l = K && (K.candles(BOT.EPIC, asia.start, to, true) || candles(BOT.EPIC, asia.start, asia.start + 22 * 60 * TB.MIN, true)); if (!l) return wait('Kurse werden geladen …'); }
    else {
      const old = c && !c.busy && (c.error ? now - c.at > 30000 : now - c.at > 5 * TB.MIN && c.at < (t.end || now) + 90 * TB.MIN);
      if ((!c || old) && hosted && guard.linked) {
        botBars[t.day] = { busy: true, bars: c && c.bars }; const done = x => { botBars[t.day] = { at: Date.now(), ...x }; const r = route(); if (r[0] === 'bot' && r[1] === id) redraw(); };
        TB.dienst.botBars(t.day).then(b => done({ bars: b.map(([ts, o, h, lo, k]) => ({ ts, o, h, l: lo, c: k })) }), e => done({ error: e.message }));
      }
      const n = botBars[t.day]; l = n && n.bars; if (!l) return wait(n && n.error ? n.error : 'Kurse werden geladen …');
    }
    const b = l.filter(x => x.ts >= asia.start && x.ts < to), a = b.filter(x => x.ts < asia.end); if (!b.length) return wait('Für diesen Trade liegen keine Kurse vor.');
    C.price(el, b, a.length ? { hi: Math.max(...a.map(x => x.h)), lo: Math.min(...a.map(x => x.l)), ...asia } : null, { idx: BOT.EPIC, dir: t.dir, entry: t.entry, stop: t.stop, aim: t.goal, entryTs: t.ts, exitTs: t.end || null }, null);
  }
  /** Eine Zeile auf „Heute“, nur solange der Bot läuft. */
  function vBotLine() { const b = botNow(); return b && (b.on || b.trade) ? `<a class="card botline" href="#bot"><span><b>Gold-Bot, Demokonto</b><br><span class="soft small">${botToday(b)}</span></span><span aria-hidden="true">›</span></a>` : ''; }
  // ── DAX-Signal beim Ausbruch aus der Asia-Range (dax.js, dienst/dax.mjs) ──
  const DX = TB.dax; let daxOwn = null;
  /** Trend, Asia-Range und Signal von heute: vom Dienst, sonst aus den eigenen Kursen. null, wenn beides fehlt. */
  function daxNow() {
    const now = data.now, { day, m } = DX.local(now), d = guard.state && guard.state.dax; if (TB.weekday(day) > 4 || m >= 1320) return null;
    if (d && d.v === DX.V && d.base && d.base.day === day && (now - d.ok < 15 * TB.MIN || m >= DX.LAST)) return { day, m, base: d.base, today: d.today, p: d.list.find(p => DX.local(p.ts).day === day) };
    const l = K && K.candles(DX.EPIC, now - 90 * TB.DAY, now, false); if (!l || !l.length) return null; const last = l[l.length - 1].ts, k = `${day}/${last}/${l.length}`; // Die letzte Kerze kann noch laufen, sie zählt erst, wenn die nächste da ist
    if (!daxOwn || daxOwn.k !== k) { const base = DX.base(l, day), today = base && DX.look(l, day, last), p = today && today.dir === base.trend ? DX.plan(today, base.range) : null, f = p && DX.follow(p, l, last); daxOwn = { k, base, today, p: p && { ...p, ...f } }; }
    if (!daxOwn.base || (m >= DX.OPEN + 15 && m < DX.CLOSE && now - last > 15 * TB.MIN)) return null; // Mit alten Kursen lieber nichts sagen
    return { day, m, ...daxOwn };
  }
  function vDax() {
    const x = daxNow(); if (!x) return ''; const { m, p, today: t } = x, clock = v => hm(DX.at(x.day, v)), row = (l, v) => `<div><span>${l}</span><b class="num">${v}</b></div>`, s = DX.stats(((guard.state || {}).dax || {}).v === DX.V ? guard.state.dax.list : []), way = x.base.trend === 'long' ? 'nach oben' : 'nach unten', done = p && p.r != null;
    const sig = p ? `<h3>${p.dir === 'long' ? 'Long' : 'Short'} um ${hm(p.ts)} Uhr</h3><div class="rows">${row('Einstieg', px(p.entry))}${row('Stop', px(p.half ? p.entry : p.stop))}${row(p.half ? 'Teilgewinn, erreicht' : 'Teilgewinn, halbe Position', px(p.part))}${done ? row('Ergebnis', rr(p.r, 2)) : ''}</div>` : '';
    const say = p ? (done || m >= DX.CLOSE ? 'Für heute vorbei.' : p.half ? `Teilgewinn erreicht. Stop auf Einstieg, Rest spätestens um ${clock(DX.CLOSE)} Uhr raus.` : `Beim Teilgewinn halbe Position raus und Stop auf Einstieg, Rest spätestens um ${clock(DX.CLOSE)} Uhr raus.`) : t && t.dir ? `Heute Finger weg. Der Ausbruch um ${hm(t.ts)} Uhr lief gegen den Trend.` : m < DX.OPEN + 5 ? `Trend ${way}. Ab ${clock(DX.OPEN)} Uhr achtet AXIOM auf den Ausbruch aus der Asia-Range.` : m >= DX.LAST + 5 ? 'Heute kein Signal.' : `Noch kein Signal, Finger weg. Trend ${way}: Ein Einstieg lohnt erst, wenn eine 5-Minuten-Kerze ${x.base.trend === 'long' ? 'über' : 'unter'} der Asia-Range schließt.`;
    const sum = s.n ? `<p class="soft small" style="margin-top:12px">Bisher ${pl(s.n, 'Signal', 'Signale')}, im Schnitt ${rr(s.avg, 2)}. ${{ plus: 'Durch Zufall kaum zu erklären.', minus: 'Klar im Minus, nicht mehr handeln.', offen: 'Nicht von Zufall zu unterscheiden.' }[s.verdict] || `Ein Urteil gibt es ab ${DX.NEED}.`}</p>` : '';
    return `<section class="card" id="dax"><h2>DAX-Signal, Probe</h2><p>${say}</p>${sig}${t ? `<div class="rows" style="margin-top:8px">${row('Asia-Hoch', px(t.hi))}${row('Asia-Tief', px(t.lo))}</div>` : ''}<p class="soft small" style="margin-top:12px">${DX.PAST}</p>${sum}</section>`;
  }
  const watchNow = () => { if (hosted && guard.linked) return guarded(async () => {}); };
  /** Neuer Stand vom Konto. Einen offenen Kurschart nur neu zeichnen, wenn sich dieser Trade geändert hat. */
  function tookKonto(m) {
    const was = data, had = !!K, r = route(), one = () => r[0] === 'trade' && JSON.stringify([byId(r[1]), data.marks[(byId(r[1]) || {}).id]]), before = one();
    if (m.snapshot) { takeSnapshot(JSON.parse(m.snapshot)); refresh(); record(); settle(); replay(); placePics(); if (!remindWarn() && !remindWatch() && !remindKnow()) remindPics(); soon(); } // Eine Meldung nach der anderen, die Erinnerung ans Bild kommt sonst mit dem nächsten Stand
    autoKi(); askEarlier(); askValues(); askQuick(); sendGoals();
    if (!had && K) { resetPeriods(); refresh(); return ck ? closeSheet() || draw() : draw(); }
    if ((r[0] !== 'trade' && !(r[0] === 'bot' && r[1])) || before !== one() || $('#price.wait')) redraw(); else stamp();
    announce();
  }
  setInterval(() => { if (K && document.visibilityState === 'visible') { refresh(); const r = route(); if (r[0] !== 'trade' && !(r[0] === 'bot' && r[1] && !botLive)) redraw(); else stamp(); } }, 60000);
  setInterval(() => { if (document.visibilityState === 'visible' || host) askValues(); }, 60000);
  setInterval(() => { if (document.visibilityState === 'visible' || host) askQuick(); }, 5000);
  if (hosted) setInterval(() => { peek(); }, 5000);
  setInterval(() => { if (document.visibilityState === 'visible' || host) sync().then(() => travel()); }, 120000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') opened(); });
  addEventListener('online', () => sync().then(() => travel())); addEventListener('pageshow', e => { if (e.persisted) opened(); });
  const when = ts => { const p = TB.parts(ts, TB.DUBAI); return `${TB.dayOf(Date.now()) === p.day ? 'heute' : short(p.day)}, ${hm(ts)} Uhr`; };
  /** Übernimmt gescannten oder eingefügten Text. Gibt zurück, was daran nicht stimmt. */
  function pairWith(text) {
    const p = Y.parsePairing(text), t = text.trim();
    if (p) { Y.phone.pair(p); link.error = ''; return ''; }
    if (!t) return 'Das Feld ist leer. Am einfachsten geht es mit „Code scannen“.';
    if (/^https?:/i.test(t) && !t.includes('koppeln=')) return 'Das ist nur eine Adresse, der Schlüssel fehlt. Nimm den Code, den das Tagebuch auf dem PC zeigt.';
    if (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(t)) return 'Das ist die Anwendungs-ID von Microsoft. Sie gehört auf den PC. Hier brauchst du den Code, den das Tagebuch auf dem PC nach „iPhone koppeln“ zeigt.';
    return 'Das ist nicht der Code vom PC, oder er ist unvollständig. Am einfachsten geht es mit „Code scannen“.';
  }
  function vLink() {
    if (!host && !hosted) return '';
    const btn = (a, l, second, off) => `<button type="button" class="btn ${second ? 'second' : ''}" data-act="${a}" ${off || link.busy ? 'disabled' : ''}>${l}</button>`, p = t => `<p class="soft">${t}</p>`;
    const code = ((host ? link.paired && link.device : (Y.phone.pairing() || {}).id) || '').slice(0, 4).toUpperCase();
    let body;
    if (host) {
      if (!link.account) body = `${p('Der Abgleich läuft verschlüsselt über dein OneDrive. Dafür braucht das Tagebuch einmalig eine Anwendungs-ID von Microsoft.')}<input type="text" id="client" aria-label="Anwendungs-ID" placeholder="Anwendungs-ID" autocomplete="off" spellcheck="false" value="${esc(link.typed ?? link.client)}"><div class="chips">${btn('connect', link.busy ? 'Warte auf die Anmeldung im Browser …' : 'OneDrive verbinden')}</div>`;
      else if (!link.paired || link.qr) body = `${p(`OneDrive ist verbunden: ${esc(link.account)}`)}${link.qr ? `<img id="qr" src="${link.qr}" alt="QR-Code zum Koppeln">${p('Öffne am iPhone AXIOM vom Home-Bildschirm, geh auf Einstellungen und tippe auf „Code scannen“. Ist es dort noch nicht installiert, richte die Kamera auf den Code und tippe auf den Link. Zeig den Code niemandem, er enthält den Schlüssel.')}` : ''}<div class="chips">${link.qr ? btn('qrdone', 'Fertig', true) + btn('syncnow', 'Jetzt abgleichen', true) : btn('pair', 'iPhone koppeln')}${btn('disconnect', 'OneDrive trennen', true)}</div>`;
      else body = `${p(link.last ? `Letzter Stand vom iPhone: ${when(link.last)}` : 'Gekoppelt. Vom iPhone ist noch nichts angekommen.')}<div class="chips">${btn('syncnow', link.busy ? 'Gleicht ab …' : 'Jetzt abgleichen')}${btn('pair', 'Neu koppeln', true)}${btn('unpair', 'iPhone trennen', true)}</div>`;
    } else if (!Y.phone.pairing()) body = `${p('Öffne auf dem PC in AXIOM die Einstellungen und klicke auf „iPhone koppeln“. Dann tippe hier auf „Code scannen“ und halte das iPhone vor den Code.')}<div class="chips">${btn('scan', 'Code scannen')}</div>${p('Oder füge eine kopierte Kopplung ein:')}<input type="text" id="paircode" aria-label="Kopplung" placeholder="Kopplung hier einfügen" autocomplete="off" autocapitalize="off" spellcheck="false"><div class="chips">${btn('phonepair', 'Koppeln', true)}</div>`;
    else if (!(navigator.standalone || matchMedia('(display-mode: standalone)').matches) && link.done) body = `${p('<b>Gekoppelt, aber noch nicht fertig.</b> Bleib auf dieser Seite:')}<ol class="soft"><li>Lass den Code auf dem PC geöffnet.</li><li>Tippe hier in Safari auf Teilen und dann auf „Zum Home-Bildschirm“. Ein altes Symbol („Tagebuch“ oder „AXIOM“) löschst du vorher.</li><li>Öffne AXIOM vom Home-Bildschirm. Steht dort „Noch nicht mit dem PC verbunden“, tippe auf „Verbinden“ und dann auf „Code scannen“.</li><li>Melde dich dort bei Microsoft an.</li></ol><div class="chips">${btn('copypair', link.done, true)}${btn('phonesign', 'Hier im Browser bleiben', true)}</div>`;
    else if (!Y.phone.signedIn()) body = `${p('Gekoppelt. Melde dich mit demselben Microsoft-Konto an wie auf dem PC. Bejahe dort „Angemeldet bleiben“, dann erneuert das Tagebuch die Anmeldung beim Öffnen meist selbst.')}<div class="chips">${btn('phonesign', 'Mit Microsoft anmelden')}${btn('phoneunpair', 'Kopplung löschen', true)}</div>`;
    else body = `${p(link.last ? `Letzter Stand vom PC: ${when(link.last)}` : 'Verbunden.')}<div class="chips">${btn('syncnow', link.busy ? 'Gleicht ab …' : 'Jetzt abgleichen')}${btn('phoneunpair', 'Kopplung löschen', true)}</div>`;
    const other = link.app && link.app !== TB.VERSION ? `<p class="note">Hier läuft Version ${TB.VERSION}, auf dem ${host ? 'iPhone' : 'PC'} ${link.app === 'älter' ? 'eine ältere' : `Version ${esc(link.app)}`}. ${host ? 'Schließ das Tagebuch auf dem iPhone ganz und öffne es neu.' : 'Installiere auf dem PC die neueste Version, sonst fehlen hier womöglich Daten.'}</p>` : '';
    return `<section class="card abgleich"><h2>PC und iPhone verbinden</h2>${body}${vAccess()}${hosted && flaw && link.last ? `<p class="note">${esc(flaw)}</p>` : ''}${other}${link.error ? `<p class="neg" role="alert">${esc(link.error)}</p>` : ''}${code ? `<p class="soft small">Kennung der Kopplung: ${esc(code)}. Sie muss auf PC und iPhone gleich sein.</p>` : ''}</section>`;
  }
  /** Hinweis auf jeder Seite, solange der Abgleich nicht läuft. Sonst merkt man es erst in den Einstellungen. */
  function trouble() {
    const box = (t, b) => `<div class="note sync" role="status"><span>${t}</span>${b}</div>`, go = l => `<a class="btn" href="#mehr">${l}</a>`;
    if (hosted && !Y.phone.pairing()) return box('<b>Noch nicht mit dem PC verbunden.</b> Eingaben bleiben bisher nur auf diesem Gerät.', go('Verbinden'));
    { const s = hosted && guard.linked && guard.state, late = s && s.ok && Date.now() - s.ok > 10 * TB.MIN; if (s && !s.missing.length && (!s.here || s.error || late)) return box(`<b>Meldungen unterwegs stehen.</b> ${esc(!s.here ? 'Sie kommen auf diesem iPhone nicht an.' : s.error || `Zuletzt geprüft: ${when(s.ok)}.`)}`, go('Ansehen')); }
    if (hosted && !Y.phone.signedIn()) return box('<b>Der Abgleich wartet.</b> Dafür fehlt noch die Anmeldung bei Microsoft.', '<button type="button" class="btn" data-act="phonesign">Anmelden</button>');
    if (hosted && carry.errors.length && !carry.busy) return box('<b>Nicht alle Zugänge kamen vom PC an.</b>', go('Ansehen'));
    if (link.error && ready()) return box(`<b>Der Abgleich klappt gerade nicht.</b> ${esc(link.error)}`, '<button type="button" class="btn second" data-act="syncnow">Noch einmal</button>');
    return '';
  }
  const hostStep = m => { link.busy = true; link.error = ''; tell(m); };

  // ── Darstellung von Zahlen ──
  const nf = (v, d) => Math.abs(v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const sign = (v, d) => (+v.toFixed(d) > 0 ? '+' : +v.toFixed(d) < 0 ? '−' : '');
  const none = '<span class="soft">fehlt</span>';
  const usd = v => v == null ? none : `${v < 0 ? '−' : ''}${nf(v, 0)} $`, neg = v => (v == null ? null : -v), tone = v => (Math.round(v) > 0 ? 'pos' : Math.round(v) < 0 ? 'neg' : ''), usds = v => v == null ? none : `<span class="${tone(v)}">${sign(v, 0)}${nf(v, 0)} $</span>`;
  const pill = v => `<span class="pill num ${tone(v)}">${sign(v, 0)}${nf(v, 0)} $</span>`, hero = (v, s, u = '$', d = 0) => v == null ? '–' : `${s ? sign(v, d) : v < 0 ? '−' : ''}${nf(v, d)}<i>${u}</i>`;
  const rr = (v, d = 1) => v == null ? none : `${sign(v, d)}${nf(v, d)} R`, pc = (v, d = 0) => v == null ? none : `${nf(v * 100, d)} %`, pcs = (v, d = 1) => v == null ? none : `${sign(v * 100, d)}${nf(v * 100, d)} %`;
  const n1 = (v, d = 2) => v == null ? none : nf(v, d);
  const hm = ts => { const p = TB.parts(ts, TB.DUBAI); return `${String(p.h).padStart(2, '0')}:${String(p.m).padStart(2, '0')}`; };
  const dfmt = (day, o) => new Date(day + 'T12:00:00Z').toLocaleDateString('de-DE', { timeZone: 'UTC', ...o });
  const short = day => dfmt(day, { day: 'numeric', month: 'short' }), full = day => dfmt(day, { weekday: 'long', day: 'numeric', month: 'long' });
  const phone = () => innerWidth <= 820;
  const dur = m => m == null ? none : m < 60 ? `${Math.round(m)} Min.` : `${Math.floor(m / 60)} Std. ${Math.round(m % 60)} Min.`;
  const px = v => v == null ? none : v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
  const name = t => `${esc(TB.market(t.idx))} ${t.dir === 'long' ? 'Long' : 'Short'}`;
  // Kontrakte wie bei Capital.com: „10 Kontrakte“, bei mehreren Positionen dazu „2 × 5“ oder „5 + 3“
  const size = v => v.toLocaleString('de-DE', { maximumFractionDigits: 3 }), lots = t => (t.size > 0 ? `${size(t.size)} ${t.size === 1 ? 'Kontrakt' : 'Kontrakte'}` : 'Größe fehlt');
  /** Bei offenen Trades, was davon noch läuft: „1 von 2 Kontrakten offen“. */
  const lotsNow = t => { const r = TB.isOpen(t) ? TB.rest(t) : t.size; return r < t.size * 0.999 ? `${size(r)} von ${size(t.size)} ${t.size === 1 ? 'Kontrakt' : 'Kontrakten'} offen` : lots(t); };
  const lotsOf = t => { const l = TB.group.legsOf(t).map(x => x.size); return l.length < 2 ? '' : l.every(v => v === l[0]) ? `${l.length} × ${size(l[0])}` : l.map(size).join(' + '); };
  const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const seg = (id, items, cur, wide) => `<div class="seg${wide ? ' wide' : ''}" role="group">${items.map(([k, l]) => `<button type="button" data-act="${id}" data-v="${k}" aria-pressed="${k === cur}">${l}</button>`).join('')}</div>`;

  // ── Navigation ──
  const NAV = [['heute', 'Heute'], ['uebersicht', 'Übersicht'], ['trades', 'Trades'], ['auswertung', 'Auswertung'], ['assistent', '<i>KI-</i>Assistent'], ['wissen', 'Videos'], ['bot', 'Gold-Bot'], ['mehr', 'Einstellungen']];
  /** Wort-Bild-Marke auf dunklem Grund wie in der Vorlage, in Hell und Dunkel gleich: Das silberne Logo braucht ihn. cls narrow: nur am iPhone. */
  const LOGO = cls => `<div class="logo ${cls}"><img src="icons/axiom-quer.svg" alt="AXIOM – Trading Journal"></div>`;
  const ic = d => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const IC = { bot: ic('<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 8V4.5M9.5 13v1M14.5 13v1M2.8 12.5v3M21.2 12.5v3"/>'), bell: ic('<path d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7M10 20h4"/>'), heute: ic('<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'), uebersicht: ic('<path d="M3.5 16.5l5-5.5 4 3.5 7.5-8.5"/><path d="M15.5 6H20v4.5"/>'), trades: ic('<path d="M8 4v3M8 15v4M16 5v4M16 17v3"/><rect x="5.5" y="7" width="5" height="8" rx="1.5"/><rect x="13.5" y="9" width="5" height="8" rx="1.5"/>'), auswertung: ic('<path d="M5 19v-6M12 19V5M19 19v-9"/>'), assistent: ic('<path d="M12 4l1.9 5.1L19 11l-5.1 1.9L12 18l-1.9-5.1L5 11l5.1-1.9z"/><path d="M19 16.5v4M17 18.5h4"/>'), wissen: ic('<rect x="3.5" y="5.5" width="17" height="13" rx="3"/><path d="M10.3 9.3v5.4l4.4-2.7z"/>'), mehr: ic('<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.6"/><circle cx="8" cy="16" r="2.6"/>'), check: ic('<path d="M5 12.5l4.5 4.5L19 7.5"/>'), x: ic('<path d="M6 6l12 12M18 6L6 18"/>') };
  const months = () => ({ month: today.slice(0, 7), week: TB.addDays(TB.monday(today), -7) });
  const ui = { period: 'd30', filter: 'all', part: 'zahlen', dim: 'setup', ap: 'all', lage: 'DE40', levels: true, ...months(), shown: 40 };
  function resetPeriods() { Object.assign(ui, months(), { day: null }); }
  const route = () => { const h = decodeURIComponent(location.hash.slice(1)) || 'heute'; if (h.startsWith('koppeln=')) return ['mehr']; if (h.startsWith('bot-')) return ['bot', h.slice(4)]; return h.startsWith('trade-') ? ['trade', h.slice(6)] : [NAV.some(n => n[0] === h) ? h : 'heute']; };
  const stand = () => { const d = TB.dayOf(data.synced); return `Stand ${K && (host || K.unterwegs) ? 'vom Konto' : 'vom PC'}: ${d === today ? 'heute' : short(d)}, ${hm(data.synced)} Uhr`; };

  /** Bei offenen Trades steht groß nur das Schwebende, dieselbe Zahl wie bei Capital.com (Marco, 24.12.2026). Schon Gebuchtes und der ganze Trade stehen klein darunter. LIVE: Zahlen, die ohne neues Zeichnen der Seite mitlaufen. */
  const nowNet = t => (TB.isOpen(t) ? TB.floating(t) : t.net), LIVE = { total: t => usds(TB.total(t)), hero: t => hero(nowNet(t), true), now: t => usds(nowNet(t)) }, liveTag = (t, k) => (TB.isOpen(t) ? ` data-live="${k}" data-t="${esc(t.id)}"` : '');
  const valued = () => { const at = data.valued ?? data.synced, d = TB.dayOf(at); return `${esc(peekError)}${peekError ? ' ' : ''}Werte von ${d === today ? '' : `${short(d)}, `}${hm(at)}${at === data.synced ? '' : `:${String(new Date(at).getSeconds()).padStart(2, '0')}`} Uhr`; };
  function renew() {
    for (const e of $$('#view [data-live]')) { const t = byId(e.dataset.t); if (t) e.innerHTML = LIVE[e.dataset.live](t); }
    const v = $('#valued'); if (v) v.innerHTML = valued();
    const w = $('#wallet'); if (w) w.innerHTML = wallet();
  }

  // ── Marktlage ──
  const WAY = { long: 'aufwärts', short: 'abwärts' };
  const stars = z => `<span aria-label="${pl(z.stars, 'Stern', 'Sterne')}">${'★'.repeat(z.stars)}</span>`, p0 = (v, idx) => nf(v, idx === 'GOLD' ? 1 : 0);
  /** Kommen seit über einer Stunde keine Kurse mehr, ist der Markt zu, etwa Gold am Wochenende. */
  const shut = m => !!K && !!m && Math.min(data.now, data.synced) - m.now > 90 * TB.MIN;
  /** Handelszeit eines Markts in Worten, Uhrzeiten in Dubai. */
  function sessionLine(now, idx) {
    const h = TB.hours(now, idx); if (h === undefined) return ['Offen', 'rund um die Uhr'];
    if (TB.tradable(now, idx)) return ['Offen', `noch ${dur((h.end - now) / TB.MIN)}, bis ${hm(h.end)} Uhr`];
    let n = h; for (let d = now; !n || n.start <= now; d += TB.DAY) n = TB.hours(d, idx);
    return ['Pause', `${TB.dayOf(n.start) === TB.dayOf(now) ? '' : `${dfmt(TB.dayOf(n.start), { weekday: 'long' })} `}ab ${hm(n.start)} Uhr`];
  }
  function trendLine(m) { const a = m.h1.trend, b = m.h4.trend; return !a || !b ? ['Noch unklar', 'zu wenige Kurse'] : a === b ? [a === 'long' ? 'Aufwärts' : 'Abwärts', 'auf 1 und 4 Stunden'] : ['Uneinig', `1 Std. ${WAY[a]}, 4 Std. ${WAY[b]}`]; }
  /** Trend der fünf Zeiteinheiten als Pfeile, vom Tag bis zu 5 Minuten. */
  const bias = z => ['d', 'h4', 'h1', 'm15', 'm5'].map(k => { const d = z.bias[k]; return `<span class="${d === 'long' ? 'pos' : d ? 'neg' : 'soft'}" aria-label="${d ? WAY[d] : 'unklar'}">${d === 'long' ? '▲' : d ? '▼' : '–'}</span>`; }).join(' ');
  const REASON = { choch: '1H CHoCH', bos: '1H BOS', h1: '1H OB', h4: '4H OB', d: 'D OB' }, whyText = (b, dir) => b.why.map(w => REASON[w] || { strong: dir === 'long' ? '1H Strong Low' : '1H Strong High', prev: dir === 'long' ? 'PDL' : 'PDH', asia: dir === 'long' ? 'Asia Low' : 'Asia High', half: dir === 'long' ? '4H Discount' : '4H Premium' }[w]).join(' · ');
  const zoneText = (z, idx) => z ? `${p0(z.lo, idx)} bis ${p0(z.hi, idx)}, ${z.away ? `${p0(z.away, idx)} Punkte entfernt` : 'Kurs ist drin'}` : 'keine starke Zone in Sicht';
  function vLage() {
    const m = lageNow(ui.lage), pickIdx = `<div class="bar-top" style="margin-bottom:6px"><h2>Wo steht der Markt?</h2>${seg('lage', IDXS.map(i => [i, TB.market(i)]), ui.lage)}</div>`;
    if (!m) return `<section class="card">${pickIdx}<p class="note">Für ${TB.market(ui.lage)} liegen noch keine Kurse vor.</p></section>`;
    const a = m.asia, old = data.now - data.synced > data.rules.staleMin * TB.MIN, tr = trendLine(m), se = shut(m) ? ['Markt zu', `letzter Kurs ${short(TB.dayOf(m.now))} ${hm(m.now)} Uhr`] : sessionLine(data.now, ui.lage), P = v => p0(v, ui.lage), line = (l, sub, v) => `<div><span>${l}<br><span class="soft small">${sub}</span></span><b class="num">${v}</b></div>`;
    const z = zones(...nowArgs(ui.lage)), away = b => b && { ...b, away: Math.max(0, b.lo - m.last.c, m.last.c - b.hi) }, up = z ? away(z.sell.box) : TB.lage.nearest(m, 'short'), dn = z ? away(z.buy.box) : TB.lage.nearest(m, 'long'), out = a && a.out, past = TB.parts(data.now, TB.AMS).h >= 6;
    const asia = !a ? 'fehlt' : !past ? 'läuft noch' : out ? `Schluss ${out === 'long' ? 'darüber' : 'darunter'}` : 'kein Ausbruch';
    return `<section class="card">${pickIdx}${old ? `<p class="note">Kurse vom letzten Stand, ${hm(data.synced)} Uhr.</p>` : ''}<div class="rows">
      ${z ? line('Trend', 'Tag, 4 Std., 1 Std., 15 Min., 5 Min.', bias(z)) : line('Trend', tr[1], tr[0])}${line('Handelszeit', se[1], se[0])}
      ${line('Asia-Range', a ? `${P(a.lo)} bis ${P(a.hi)}${past ? `, Hoch ${a.hiTaken ? 'geholt' : 'offen'}, Tief ${a.loTaken ? 'geholt' : 'offen'}` : ''}` : 'noch keine Kurse', asia)}
      ${line('Verkaufszone darüber', zoneText(up, ui.lage), up ? stars(up) : '–')}${line('Kaufzone darunter', zoneText(dn, ui.lage), dn ? stars(dn) : '–')}
      ${line('Vortag', 'Tief und Hoch', m.prev ? `${P(m.prev.lo)} bis ${P(m.prev.hi)}` : 'fehlt')}</div></section>`;
  }

  /** Das Konto ist verbunden, seine Daten sind aber noch nicht hier. Dann nie erfundene Zahlen zeigen. */
  const vPending = () => `<div class="top"><div><h1>${host ? 'Capital.com' : 'Dein Konto'}</h1><div class="huge name">Deine Trades werden geladen</div></div></div><div class="body"><p class="note">${host ? esc(flaw || acct.error || acct.progress || 'Das Tagebuch holt gerade die ersten Daten.') : (flaw ? esc(flaw) : 'Das Tagebuch auf dem PC hat die Trades noch nicht abgelegt.') + ' Lass es dort geöffnet, bis der Import fertig ist, und tippe dann in den Einstellungen auf „Jetzt abgleichen“.'}</p></div>`;

  // ── Heute ──
  const LIMIT = { stop: 'Schluss für heute: Stop-Grenze erreicht', loss: 'Schluss für heute: Verlustlimit erreicht', count: 'Schluss für heute: Höchstzahl erreicht' };
  function vToday() {
    const st = data.state, list = data.trades.filter(t => TB.dayOf(t.entryTs) === today), done = list.filter(t => !TB.isOpen(t)), open = data.trades.filter(TB.isOpen), max = data.rules.maxTrades;
    const stale = data.now - data.synced > data.rules.staleMin * TB.MIN;
    // Immer nur einen Trade zum Bewerten zeigen, danach rückt der nächste nach. Alle anderen stehen als Zeile darunter.
    const unrated = [...open.filter(asksWhy), ...done.filter(t => { const m = data.marks[t.id] || {}; return !m.place || !m.plan || asksWhy(t); })], rate = unrated.slice(0, 1), others = done.filter(t => !rate.includes(t));
    const skipped = data.checks.filter(c => c.result === 'skipped').length;
    const line = st.stopReason ? LIMIT[st.stopReason] : `${st.count ? pl(st.count, 'Trade', 'Trades') + ' heute, noch' : 'Noch kein Trade heute,'} ${st.left} im Limit`;
    // Auch Positionen von früheren Tagen, solange sie offen sind. Für die Tagesgrenzen zählen weiter nur Trades von heute.
    // Am PC stehen offene Trades links unter dem Markt. Am iPhone bleibt die Reihenfolge über styles.css wie gehabt.
    const held = `${open.length ? `<section class="card"><h2>Offen</h2>${K && !host ? `<p class="soft small" id="valued">${valued()}</p>` : ''}<div class="rows">${open.map(t => `<a href="#trade-${t.id}"><span><b>${name(t)}</b><br><span class="soft small">${lotsNow(t)} seit ${TB.dayOf(t.entryTs) === today ? '' : `${short(TB.dayOf(t.entryTs))}, `}${hm(t.entryTs)} Uhr, <span style="white-space:nowrap">${TB.riskLeft(t) == null && t.risk != null ? 'ohne Stop' : `Risiko ${usd(TB.riskLeft(t))}`}</span>${TB.booked(t) == null ? '' : `<br>${usds(TB.booked(t))} schon gebucht<br>Trade gesamt <span${liveTag(t, 'total')}>${usds(TB.total(t))}</span>`}${overnight(t) ? '<br><span class="ask">Läuft über Nacht: zum Swing überführen ›</span>' : adviceOf(t) ? '' : '<br><span class="ask">Stop und Ziele vorschlagen ›</span>'}</span></span><b class="num"${liveTag(t, 'now')}>${usds(nowNet(t))}</b></a>`).join('')}</div></section>` : ''}${data.opened.length ? `<section class="card"><h2>Von dir bestätigt</h2><div class="rows">${data.opened.map(c => `<div><span><b>${esc(TB.market(c.idx))} ${c.dir === 'long' ? 'Long' : 'Short'}</b><br><span class="soft small">Risiko ${usd(c.risk)}, wartet auf ${trip.login ? 'Capital.com' : 'den PC'}</span></span><button class="link" data-act="undo" data-v="${esc(c.id)}">Entfernen</button></div>`).join('')}</div></section>` : ''}`;
    const rest = `${others.length ? `<section class="card"><h2>${rate.length ? 'Weitere Trades heute' : 'Trades heute'}</h2><div class="rows">${others.map(row).join('')}</div></section>` : ''}${vNews(false)}`;
    const meter = max <= 12 ? `<div class="meter" aria-hidden="true">${Array.from({ length: max }, (_, i) => `<i class="${i < st.count ? 'on' : st.stopReason ? 'off' : ''}"></i>`).join('')}</div>` : '';
    return `<div class="top"><div><h1>${full(today)}</h1><div class="huge num">${hero(st.net, true)}</div><div class="soft small"><span class="broad">${stand()}${K ? '' : ', '}</span>${K ? '' : 'Beispieldaten'}</div></div></div>
    <div class="body">
      ${stale ? `<p class="note">${K ? `Dieser Stand ist alt. ${host ? 'Neuere Trades vom Konto fehlen.' : trip.busy ? 'Das iPhone holt gerade neue Trades bei Capital.com.' : trip.login ? `Neuere Trades fehlen, außer du hast sie hier bestätigt.${trip.error ? ' ' + esc(trip.error) : ''}` : 'Ist das Tagebuch auf dem PC geöffnet? Neuere Trades fehlen, außer du hast sie hier bestätigt. Ist der PC aus, kann das iPhone sie selbst holen: Einstellungen, „Unterwegs ohne PC“.'}` : 'Der PC hat sich seit gestern nicht gemeldet. Gezählt sind nur Trades, die du hier bestätigt hast.'}</p>` : ''}
      ${st.unknown ? '<p class="note">Bei einem heutigen Trade fehlt der Stop oder das Ergebnis. Das Limit ist deshalb nicht sicher geprüft.</p>' : ''}
      <div class="two today"><div class="col">
        <section class="card"><h2 style="margin:0">${line}</h2>${meter}<div class="facts"><span class="soft small"><b class="num" style="color:var(--ink)">${usd(st.stopReason ? 0 : st.budget)}</b>noch riskierbar</span><span class="soft small"><b class="num" style="color:var(--ink)">${st.stops} von ${data.rules.maxStops}</b>Stop-Losses</span><span class="soft small"><b class="num" style="color:var(--ink)">${skipped}</b>heute ausgelassen</span></div></section>
        <section class="card"><svg id="day" class="g" role="img" aria-label="Tagesverlauf mit Asia-Range und Ergebnissen"></svg></section>
        <div class="late">${vLage()}</div>
        ${held ? `<div class="col held">${held}</div>` : ''}
      </div><div class="col">
        ${vDay()}${vWarn()}${vWatch()}${vDax()}${vNews(true)}${vRule()}${vPicBox()}${rate.map(t => `<section class="card"><div class="bar-top" style="margin-bottom:2px"><h2 style="margin:0">${TB.isOpen(t) ? 'Teilausstieg' : 'Wie lief dieser Trade?'}</h2>${unrated.length > 1 ? `<span class="soft small">danach noch ${unrated.length - 1}</span>` : ''}</div><div class="bar-top"><a class="soft" href="#trade-${t.id}">${name(t)}, ${hm(t.entryTs)} Uhr, ${lots(t)}</a><b class="num"${liveTag(t, 'now')}>${usds(nowNet(t))}</b></div>${TB.isOpen(t) ? '' : rating(t)}${asksWhy(t) ? `<div class="why">${whyForm(t, true)}</div>` : ''}</section>`).join('')}
        ${rest ? `<div class="col rest">${rest}</div>` : ''}${vBotLine()}
      </div></div>
    </div>`;
  }
  const rating = t => { const m = data.marks[t.id] || {}, b = (k, v, l) => `<button type="button" class="pick" data-act="mark" data-id="${t.id}" data-k="${k}" data-v="${v}" aria-pressed="${m[k] === v}">${l}</button>`; return `<div class="pair rate">${Object.entries(TB.WHERE).map(([k, l]) => b('place', k, l)).join('')}${b('plan', 'plan', 'Nach Plan')}${b('plan', 'broken', 'Regel gebrochen')}</div>${holdPick(t, 'rate')}`; };
  const FORMS_OF = { long: ['bottom', 'inverse', 'inverseEarly'], short: ['top', 'shoulders', 'shouldersEarly'] };
  const kinds = (items, attr, cur) => `<div class="kinds">${items.map(([k, l]) => `<button type="button" class="pick" ${attr} data-v="${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}</div>`;
  const formsOf = dir => FORMS_OF[dir].map(k => [k, TB.lage.FORMS[k].replace('Schulter-Kopf-Schulter', 'SKS')]);
  const setupPick = t => {
    const m = data.marks[t.id] || {}, at = k => `data-act="mark" data-id="${t.id}" data-k="${k}"`;
    return kinds(TB.entries(m.setup), at('setup'), m.setup) + (m.setup === 'pattern' ? `<p class="soft small" style="margin-top:12px">Welches Chartmuster?</p>${kinds(formsOf(t.dir), at('form'), m.form)}` : '');
  };
  /** Regelbruch in Worten. „Zu viel Risiko“ meint den Einstieg: Ist der offene Trade inzwischen abgesichert, steht das dabei. */
  const breakTag = (t, x) => (x === 'risk' && TB.secured(t) ? '<span class="tag ok">Jetzt abgesichert, beim Einstieg zu viel Risiko</span>' : `<span class="tag">${TB.BREAKS[x]}</span>`);
  function row(t) {
    const b = data.breaks[t.id], m = data.marks[t.id] || {};
    const sub = b.length ? b.filter(x => x !== 'manual' || b.length === 1).slice(0, 2).map(x => breakTag(t, x)).join('') : `<span class="soft small">${m.place && m.plan ? `${TB.WHERE[m.place]}, nach Plan` : 'Noch nicht bewertet'}</span>`, pics = picsOf(t.id).length;
    return `<a href="#trade-${t.id}"><span><b>${name(t)}</b> <span class="soft">${hm(t.entryTs)}, ${lotsNow(t)}${t.legs ? ` (${lotsOf(t)})` : ''}</span><br>${sub}${pics ? `<span class="soft small">${b.length ? ' ' : ', '}${pl(pics, 'Bild', 'Bilder')}</span>` : ''}${reviewOf(t) ? `<span class="soft small">${b.length && !pics ? ' ' : ', '}Nachbereitung</span>` : ''}</span><span class="r"><b class="num"${liveTag(t, 'now')}>${usds(nowNet(t))}</b><br><span class="soft small num">${TB.isOpen(t) ? 'offen' : t.risk ? rr(TB.rOf(t)) : t.stop != null ? 'Risiko fehlt' : 'Stop fehlt'}</span></span></a>`;
  }

  // ── Übersicht ──
  const PERIODS = () => (phone() ? [['d1', '24 Std.'], ['d7', '7 T.'], ['d30', '30 T.'], ['d90', '90 T.'], ['ytd', 'YTD'], ['all', 'Alle']] : [['d1', '24 Stunden'], ['d7', '7 Tage'], ['d30', '30 Tage'], ['d90', '90 Tage'], ['ytd', 'Year to Date'], ['all', 'Alle']]);
  const PNAME = { d1: 'letzte 24 Stunden', d7: 'letzte 7 Tage', d30: 'letzte 30 Tage', d90: 'letzte 90 Tage', ytd: 'seit Jahresbeginn', all: 'insgesamt' };
  /** Kontostand wie bei Capital.com: Gebuchtes plus das Schwebende offener Trades (Marco, 30.12.2026, wie in NEXUS). Läuft über renew mit. */
  function wallet() {
    if (!K) return `<div class="huge num">${hero(S.START_BALANCE + TB.sum(closed().map(t => t.net)))}</div>`;
    const cash = K.account.cash ?? null, now = data.trades.filter(TB.isOpen).map(TB.floating), known = !now.includes(null), up = TB.sum(now);
    const sub = !now.length || cash === null ? '' : known ? `Davon offen ${usds(up)}, gebucht ${usd(cash)}<br>` : 'Nur Gebuchtes, das Ergebnis eines offenen Trades fehlt gerade<br>';
    return `<div class="huge num">${hero(cash === null ? null : known ? cash + up : cash)}</div><div class="soft small" style="margin-bottom:8px">${sub}${valued()}</div>`;
  }
  function vOverview() {
    const list = inPeriod(ui.period), s = TB.stats(list, balanceBefore(ui.period), flowsIn(ui.period), restIn(ui.period));
    const costs = (s.financing || 0) - TB.sum(restIn(ui.period).filter(x => x.cost).map(x => x.amount)); // Kosten zählen hier positiv
    const sorted = list.filter(t => t.net != null).sort((a, b) => b.net - a.net), best = sorted.filter(t => t.net > 0).slice(0, 3), worst = sorted.filter(t => t.net < 0).reverse().slice(0, 3);
    const li = t => `<a href="#trade-${t.id}"><span>${name(t)}, ${short(TB.dayOf(t.entryTs))}</span><b class="num">${usds(t.net)}</b></a>`;
    return `<div class="top"><div><h1>Kontostand</h1><div id="wallet">${wallet()}</div><div class="line">${pill(s.net)}<span class="soft">${PNAME[ui.period]}, ${pl(s.n, 'Trade', 'Trades')}</span></div>${Math.round(s.loose) ? `<div class="soft small">Darin ${usds(s.loose)} ohne zugeordneten Trade${s.looseTrades ? `, davon ${pl(s.looseTrades, 'Abschluss', 'Abschlüsse')}` : ''}</div>` : ''}${K && Math.round(costs) ? `<div class="soft small">Ohne Finanzierung und Dividenden ${usds(s.net + costs)}${ui.period === 'd7' ? '. Capital.com zählt bei 7 Tagen einen Tag mehr' : ', wie bei Capital.com'}</div>` : ''}</div>${seg('period', PERIODS(), ui.period)}</div>
    <div class="body"><section class="card">${list.length && balanceBefore(ui.period) != null ? `<svg id="eq" class="g" role="img" aria-label="Verlauf des Kontostands"></svg>` : '<p class="note">In diesem Zeitraum gibt es noch keine Trades.</p>'}</section>
      <dl class="kpis card">
        <div><dt>Rendite (ROI)</dt><dd class="num">${pcs(s.roi)}</dd></div>
        <div><dt>Ergebnis in R</dt><dd class="num">${rr(s.sumR)}</dd></div>
        <div><dt>Trefferquote</dt><dd class="num">${pc(s.winRate)}</dd></div>
        <div><dt>Größter Rückgang</dt><dd class="num">${s.n ? usd(neg(s.ddAbs)) : none}</dd></div>
      </dl>
      <div class="three"><section class="card">${calendar()}</section>
      <section class="card"><h2>Beste Trades</h2><div class="rows">${best.map(li).join('') || '<p class="soft">Noch keine</p>'}</div><h2 style="margin-top:18px">Schlechteste Trades</h2><div class="rows">${worst.map(li).join('') || '<p class="soft">Noch keine</p>'}</div></section>
      ${discipline(list)}</div>
    </div>`;
  }
  function discipline(list) {
    const a = list.filter(good), b = list.filter(t => !good(t));
    return `<section class="card panel"><h2>Was Disziplin bringt</h2><div><div class="n num">${usds(net0(a))}</div><div class="soft">${pl(a.length, 'Trade', 'Trades')} nach deinen Regeln</div></div><div><div class="n num">${usds(net0(b))}</div><div class="soft">${pl(b.length, 'Trade', 'Trades')} gegen deine Regeln</div></div></section>`;
  }
  function calendar() {
    const m = ui.month, days = TB.groupBy(closed(), t => TB.dayOf(t.exitTs)), first = m + '-01', all = Object.keys(days).some(x => TB.weekday(x) > 4); // Wochenende nur zeigen, wenn dort je gehandelt wurde
    let cells = '', d = TB.monday(!all && TB.weekday(first) > 4 ? TB.addDays(first, 7 - TB.weekday(first)) : first);
    for (; d.slice(0, 7) <= m; d = TB.addDays(d, 1)) {
      if (!all && TB.weekday(d) > 4) continue;
      if (d.slice(0, 7) < m) { cells += '<i></i>'; continue; }
      const l = days[d], v = l && net0(l), now = d === today ? ' now' : '';
      cells += l ? `<button type="button" class="${v > 0 ? 'g' : v < 0 ? 'l' : ''}${now}" data-act="calday" data-v="${d}" aria-label="${short(d)}: ${sign(v, 0)}${nf(v, 0)} Dollar">${+d.slice(8)}<b class="num">${sign(v, 0)}${nf(v, 0)}</b></button>` : `<div class="${now}">${+d.slice(8)}</div>`;
    }
    const prev = new Date(Date.parse(first) - TB.DAY).toISOString().slice(0, 7), next = TB.addDays(first, 32).slice(0, 7), min = (data.trades[0] ? TB.dayOf(data.trades[0].entryTs) : today).slice(0, 7);
    return `<div class="calhead"><button type="button" data-act="month" data-v="${prev}" aria-label="Voriger Monat" ${prev < min ? 'disabled' : ''}>‹</button><h2>${dfmt(first, { month: 'long', year: 'numeric' })}</h2><button type="button" data-act="month" data-v="${next}" aria-label="Nächster Monat" ${next > today.slice(0, 7) ? 'disabled' : ''}>›</button></div><div class="cal${all ? ' week' : ''}"><span>Mo</span><span>Di</span><span>Mi</span><span>Do</span><span>Fr</span>${all ? '<span>Sa</span><span>So</span>' : ''}${cells}</div>`;
  }

  // ── Trades ──
  function vTrades() {
    const l = data.trades.filter(t => ui.day ? TB.dayOf(t.entryTs) === ui.day : ui.filter === 'all' || (ui.filter === 'good') === good(t)).reverse(), g = {};
    l.slice(0, ui.shown).forEach(t => (g[TB.dayOf(t.entryTs)] ||= []).push(t));
    const net = net0(l);
    return `<div class="top"><div><h1>${ui.day ? full(ui.day) : { all: 'Alle Trades', good: 'Nach deinen Regeln', bad: 'Gegen deine Regeln' }[ui.filter]}</h1><div class="huge num">${hero(net, true)}</div><div class="soft">${pl(l.length, 'Trade', 'Trades')}</div></div>${ui.day ? '<button class="btn second" data-act="allDays">Alle Tage zeigen</button>' : seg('filter', [['all', 'Alle'], ['good', 'Nach Regeln'], ['bad', 'Gegen Regeln']], ui.filter)}</div>
    <div class="body">${Object.entries(g).map(([d, ts]) => `<div><div class="day"><span>${dfmt(d, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</span><span class="num">${usds(TB.sum(ts.map(t => t.net ?? 0)))}</span></div><div class="card group"><div class="rows">${ts.map(row).join('')}</div></div></div>`).join('') || '<p class="note">Hier gibt es noch keine Trades.</p>'}${l.length > ui.shown ? '<button class="btn second" data-act="more">Ältere Trades zeigen</button>' : ''}</div>`;
  }

  /** Nach dem Trennen oder Zusammenfassen ziehen die Bilder mit. */
  function movePics(pics, trades) {
    let any = false; for (const [, p] of pics) { const x = TB.group.place(p, trades); if (!x || (x.trade === p.trade && x.art === p.art)) continue; p.trade = x.trade; if (x.art) p.art = x.art; any = true; }
    if (any) save();
  }
  const gather = id => { const t = byId(id); if (t) TB.group.gather(t, user); };
  /** Die einzelnen Positionen eines Trades und die Wahl, sie zusammenzufassen oder zu trennen. */
  function vLegs(t) {
    const legs = TB.group.legsOf(t), prev = TB.group.before(t, data.trades), many = legs.length > 1, parts = l => (l.exits || []).map(x => `<br>${hm(x.ts)} Uhr: ${lots(x)} zu ${px(x.level)} geschlossen`).join('');
    if (!many && !prev && !parts(t)) return '';
    const leg = (l, i) => `<div><span><b>${lotsNow(l)}</b>${TB.isOpen(l) && TB.rest(l) < l.size * 0.999 ? ', eröffnet' : ''} um ${hm(l.entryTs)} Uhr zu ${px(l.entry)}<br><span class="soft small">${TB.isOpen(l) ? 'noch offen' : `Ausstieg ${hm(l.exitTs)} Uhr zu ${px(l.exit)}`}, ${TB.isOpen(l) && TB.stopOf(l) !== l.stop ? `Stop jetzt ${TB.stopOf(l) == null ? 'entfernt' : px(TB.stopOf(l))}, geplant ${px(l.stop)}` : `Stop ${px(l.stop)}`}${parts(l)}</span></span><span class="r"><b class="num">${usds(nowNet(l))}</b>${i ? `<br><button type="button" class="link" data-act="split" data-v="${esc(l.id)}">Abtrennen</button>` : ''}</span></div>`;
    return `<section class="card"><h2>${many ? `Ein Trade aus ${legs.length} Positionen` : 'Position'}</h2><div class="rows">${legs.map(leg).join('')}</div>${prev ? `<div class="chips" style="margin-top:12px"><button type="button" class="btn second" data-act="join" data-id="${esc(t.id)}" data-v="${esc(prev.id)}">Mit dem Trade von ${hm(prev.entryTs)} Uhr zusammenfassen</button></div>` : ''}</section>`;
  }
  /** Der Stop, der jetzt gilt, wenn er vom geplanten abweicht. */
  function stopNow(t) {
    const l = TB.group.legsOf(t).filter(TB.isOpen), v = l.map(x => (x.stops && x.stops.length ? x.stops[x.stops.length - 1].level : x.stop)); if (!l.length || (l.every((x, i) => x.stop === v[i]) && !t.legs)) return '';
    const n = v.includes(null) || v.includes(undefined) ? null : TB.sum(l.map((x, i) => v[i] * TB.rest(x))) / TB.sum(l.map(TB.rest)); if (n !== null && t.stop != null && Math.abs(n - t.stop) < 1e-6) return '';
    return `<div><span>Stop jetzt${l.length > 1 ? ' im Schnitt' : ''}</span><b class="num">${n === null ? 'nicht überall gesetzt' : px(n)}</b></div>`;
  }
  /** Rückfall, wenn die Korrekturfrist nicht greift, etwa weil der neue Stop erst später gesehen wurde. */
  function stopFix(t) {
    const on = !!(data.marks[t.id] || {}).fix; if (!on && !TB.group.fixable(t)) return '';
    return `<div class="chips" style="margin-top:12px"><button type="button" class="pick" data-act="stopfix" data-id="${esc(t.id)}" aria-pressed="${on}">Erster Stop war ein Versehen</button></div><p class="soft small" style="margin-top:8px">${on ? 'Risiko und Regeln rechnen mit dem korrigierten Stop.' : `Tippe darauf, wenn du ihn nur falsch eingegeben hattest. Dann zählt ${t.legs ? 'der Stop, bei dem du danach geblieben bist' : `${px(TB.planned(t, true).stop)}, der Stop, bei dem du danach geblieben bist`}.`}</p>`;
  }
  /** Was während des Trades geschah: Einstiege, Stop, Ziel, Teilausstiege. */
  function vCourse(t) {
    const day = TB.dayOf(t.entryTs), l = [...TB.steps(t), ...VS.turns((data.marks[t.id] || {}).turn).filter(x => x.ts).map(x => ({ ...x, kind: 'turn' }))].sort((a, b) => a.ts - b.ts), at = ts => `${TB.dayOf(ts) === day ? '' : `${short(TB.dayOf(ts))} `}${hm(ts)}`, s = t.dir === 'long' ? 1 : -1, tol = t.stop == null ? 0 : Math.abs(t.entry - t.stop) * 0.1;
    const spot = v => { const d = s * (v - t.entry); return t.stop == null ? '' : Math.abs(d) <= tol ? ', Break-Even' : d > 0 ? ', im Gewinn' : ''; };
    const text = e => ({ turn: () => `Vom ${VS.HOLD[e.from]} zum ${VS.HOLD[e.to]} überführt`, in: () => `Einstieg, ${lots(e)}`, part: () => `Teilausstieg, ${lots(e)}`, out: () => `Ausstieg, ${lots(e)}`, target: () => (e.level == null ? 'Ziel entfernt' : e.was === undefined ? 'Ziel gesetzt' : 'Ziel geändert'),
      stop: () => (e.level == null ? 'Stop entfernt' : (e.was === undefined ? 'Stop gesetzt' : e.fixed ? 'Stop korrigiert, zählt als geplant' : 'Stop geändert') + spot(e.level)) }[e.kind]());
    return `<section class="card" id="course"><h2>Verlauf</h2><div class="rows">${l.map(e => `<div><span><span class="soft num">${at(e.ts)}</span> ${text(e)}</span><b class="num">${e.kind === 'turn' ? '' : e.level == null ? '–' : px(e.level)}</b></div>`).join('')}</div>${l.some(e => e.kind === 'stop') ? '' : '<p class="soft small">Einen Stop nennt Capital.com für diesen Trade nicht.</p>'}</section>`;
  }
  /** Marktlage beim Einstieg nach eigener Rechnung, zum Vergleich mit den angehängten Bildern. */
  /** Was NEXUS zur Order festgehalten hat (nexus.js). Nur Anzeige: Risiko und Regeln rechnen weiter mit den Angaben von Capital.com. */
  function vNexus(t) {
    const list = TB.nexus.of(t, K.nexus, K.trades); if (!list.length) return '';
    const row = (l, v, sub) => `<div><span>${l}${sub ? `<br><span class="soft small">${sub}</span>` : ''}</span><b class="num">${v}</b></div>`, day = TB.dayOf(t.entryTs), at = ts => `${TB.dayOf(ts) === day ? '' : `${short(TB.dayOf(ts))} `}${hm(ts)} Uhr`;
    const one = o => { const s = o.signal; return `<div class="rows">${s ? row(`Signal ${s.stage}, ${s.stage === 'B' ? 'bestätigt' : 'Frühwarnung'}`, px(s.price), [TB.nexus.RULES[s.rule] || esc(s.rule), at(s.ts)].filter(Boolean).join(', ')) : row('Signal', 'keins', 'ohne Signal aus NEXUS eröffnet')}${row(o.kind === 'level' ? 'Geplanter Einstieg' : 'Kurs beim Planen', px(o.entry), `${o.kind === 'level' ? 'wartende Order' : 'zum Marktpreis'}, ${at(o.ts)}`)}${row('Geplanter Stop', px(o.stop))}${row(o.second ? 'Geplante Ziele, zwei Teile' : 'Geplantes Ziel', o.second ? `${px(o.target)} und ${px(o.target2)}` : o.target == null ? 'keins' : px(o.target))}</div>${s && s.note ? `<p style="margin-top:10px;overflow-wrap:anywhere">${esc(s.note)}</p>` : ''}`; };
    return `<section class="card" id="nexus"><h2>Aus NEXUS</h2>${list.map(one).join('<hr style="border:0;border-top:1px solid var(--line);margin:14px 0">')}</section>`;
  }
  function vFacts(t) {
    const f = factsOf(t), card = x => `<section class="card" id="facts"><h2>Marktlage beim Einstieg</h2>${x}</section>`;
    if (!f) return t.entryTs < TB.FRESH ? '' : card(`<p class="soft">${host ? 'Wird festgehalten, sobald die Kurse bis zum Einstieg geladen sind.' : 'Kommt vom PC, sobald er sie festgehalten hat.'}</p>`);
    const P = v => p0(v, t.idx), line = (l, v, sub) => `<div><span>${l}${sub ? `<br><span class="soft small">${sub}</span>` : ''}</span><b class="num">${v}</b></div>`, box = r => `${P(r.lo)} bis ${P(r.hi)}`;
    const zone = (l, z) => (z && z[0] ? line(l, box(z[0]), stars(z[0])) : line(l, 'keine')), way = d => (d ? WAY[d] : 'unklar');
    const last = [['sweep', 'Fehlausbruch'], ['retest', 'Rücktest'], ['pattern', ''], ['early', ''], ['turn', 'Wende']].filter(([k]) => f[k] && t.entryTs - f[k].ts <= 4 * 3600000).sort((a, b) => f[b[0]].ts - f[a[0]].ts).map(([k, l]) => line(l || TB.lage.FORMS[f[k].form], hm(f[k].ts), [way(f[k].dir), f[k].name, f[k].v == null ? '' : `bei ${P(f[k].v)}`].filter(Boolean).join(', ')));
    if (f.z) return card(zoneFacts(t, f, { P, line, box, way, last }));
    return card(`<div class="rows">${line('Trend', TB.TREND[TB.trendOf(f, t.dir)], `1 Std. ${way(f.h1)}, 4 Std. ${way(f.h4)}`)}${line('Asia-Range', f.asia ? box(f.asia) : 'noch nicht fertig', f.asia ? TB.PLACE[TB.placeOf(f)] : '')}${f.sell ? zone('Verkaufszone', f.sell) + zone('Kaufzone', f.buy) : ''}${f.prev ? line('Vortag', box(f.prev)) : ''}${last.join('')}</div><p class="soft small" style="margin-top:10px">Eigene Rechnung, Stand ${hm(f.at)} Uhr. Zonen im TradingView-Bild können anders liegen.</p>`);
  }
  const exitRule = 'Einstieg, erster Stop und erstes Ziel sind immer deine. Beim Teilgewinn geht die Hälfte bei 1 R hinaus, bei einem Ziel unter 1 R auf halbem Weg. Nach fünf Tagen zählt der letzte Kurs. Finanzierung und Rutschen beim Stop sind nicht eingerechnet.';
  /** Was bei anderem Ausstieg herausgekommen wäre. */
  function vExits(t) {
    const e = exitOf(t), card = x => `<section class="card" id="exits"><h2>Vier Ausstiege im Vergleich</h2>${x}</section>`; if (!e) return '';
    if (e.why) return card(`<p class="soft">${{ stop: 'Ohne einen Stop von Anfang an lässt sich dieser Trade nicht vergleichen.', staffel: 'Die Positionen liegen zeitlich zu weit auseinander, um sie als einen Einstieg nachzurechnen.', teil: 'Ein Teil war schon verkauft, bevor die letzte Position dazukam. So ein Trade lässt sich nicht als ein Einstieg nachrechnen.', menge: 'Die Größe der Ausstiege ist nicht vollständig bekannt.' }[e.why]}</p>`);
    if (!e.r) return card(`<p class="soft">${host ? 'Wird gerechnet, sobald die Kurse dafür geladen sind.' : 'Kommt vom PC, sobald er ihn gerechnet hat.'}</p>`);
    const row = k => { const v = e.r[k]; return `<div><span>${X.NAMES[k]}${e.unclear.includes(k) ? `<br><span class="soft small">Reihenfolge unklar, im besten Fall ${rr(e.best[k], 2)}</span>` : ''}</span><b class="num">${v == null ? '<span class="soft">läuft noch</span>' : `${rr(v, 2)}${t.risk ? `<br><span class="soft small">${usds(v * t.risk)}</span>` : ''}`}</b></div>`; };
    return card(`<div class="rows">${X.KINDS.map(row).join('')}</div><p class="soft small" style="margin-top:10px">${e.assumed ? 'Du hattest kein Ziel gesetzt, gerechnet ist mit 2 R. ' : ''}${e.unclear.length ? 'Unklar heißt: In derselben Kerze wurden zwei Marken erreicht, etwa Stop und Ziel. Dann zählt der schlechtere Fall. ' : ''}${e.coarse ? 'Für einen Teil gab es nur 5-Minuten-Kurse. ' : ''}${exitRule}</p>`);
  }
  /** Derselbe Vergleich über alle neuen Trades des Zeitraums. */
  function vExitSum(list) {
    const own = list.filter(t => t.entryTs >= TB.FRESH); if (!K || !own.length) return '';
    const all = own.map(exitOf), s = X.summary(all), n = f => all.filter(f).length, why = [[n(e => e.why === 'stop'), 'ohne Stop von Anfang an'], [n(e => e.why && e.why !== 'stop'), 'nicht als ein Einstieg nachrechenbar'], [n(e => !e.why && e.state !== 'fertig'), 'noch nicht fertig gerechnet']].filter(x => x[0]).map(([k, x]) => `${k} ${x}`).join(', ');
    const say = r => `${rr(r.d, 2)} gegenüber deinem${r.level === 'wenig' ? '' : `, Spanne ${rr(r.lo, 2)} bis ${rr(r.hi, 2)}, ${{ offen: 'kann Zufall sein', moeglich: 'Hinweis, noch nicht sicher', klar: 'deutlich' }[r.level]}`}`;
    return `<section class="card" id="exitsum"><h2>Vier Ausstiege im Vergleich</h2><p class="soft small">Beruht auf ${s.n} von ${own.length} ${own.length === 1 ? 'neuen Trade' : 'neuen Trades'}${why ? `, ${why}` : ''}.${s.n ? ` Reihenfolge von Stop, Teilgewinn und Ziel unklar: ${s.unclear}${s.unclear ? ', dort zählt der schlechtere Fall' : ''}.` : ''}${s.assumed ? ` Ohne eigenes Ziel, gerechnet mit 2 R: ${s.assumed}.` : ''}</p>
      ${s.n ? `<div class="rows">${s.rows.map(r => `<div><span>${X.NAMES[r.k]}${r.d == null ? '' : `<br><span class="soft small">${say(r)}</span>`}${r.best - r.mean > .005 ? `<br><span class="soft small">im besten Fall ${rr(r.best, 2)}</span>` : ''}</span><b class="num">${rr(r.mean, 2)}</b></div>`).join('')}</div>` : ''}
      <p class="soft small" style="margin-top:10px">Schnitt je Trade. ${s.n < X.MIN_N ? `Unter ${X.MIN_N} Trades sagt der Unterschied noch nichts aus. ` : ''}${exitRule}</p></section>`;
  }
  /** Dieselben Angaben und Begriffe wie im Indikator auf dem Chart, damit sich beides nebeneinander vergleichen lässt. */
  function zoneFacts(t, f, { P, line, box, way, last }) {
    const z = f.z, zone = (name, s, dir) => (s.box ? line(name + (s.box.next ? ' (next)' : ''), `${box(s.box)}<br>${stars(s.box)}`, whyText(s.box, dir)) : line(name, 'keine')) + (s.gone ? line(`${name}, gebrochen`, box(s.gone)) : '');
    const obs = (k, n) => ['short', 'long'].flatMap(dir => z.blocks[k][dir].slice(0, n).map(b => line(`${TFN[k]} ${dir === 'long' ? 'Bull' : 'Bear'} OB`, `${box(b)}<br>${stars(b)}`, b.stop == null ? '' : `Stop ${P(b.stop)}`))).join('');
    const forms = z.patterns.map(p => line(TB.lage.FORMS[p.form], `Ziel ${P(p.target)}`, `Nackenlinie ${P(p.neck)}, ${p.broke ? `gebrochen um ${hm(p.broke)} Uhr` : 'noch nicht gebrochen'}`)).join('');
    const near = z.levels.flatMap(l => [['High', l.hi], ['50 %', l.mid], ['Low', l.lo]].map(([s, v]) => ({ name: `${l.tf.replace(/^([WM])$/, '1$1')} ${s}`, v }))).sort((a, b) => Math.abs(a.v - z.price) - Math.abs(b.v - z.price)), taken = (ts, l) => `${l} ${ts ? `geholt ${hm(ts)}` : 'offen'}`;
    const sess = Object.entries(z.sessions).map(([k, s]) => line({ asia: 'Asia', london: 'London', us: 'US' }[k], box(s), `${taken(s.hiTaken, 'Hoch')}, ${taken(s.loTaken, 'Tief')}`)).join('');
    const breaks = ['h1', 'm15'].flatMap(k => z.open[k].map(b => line(`${TFN[k]} BOS ${b.dir === 'long' ? '▲' : '▼'}`, P(b.v), 'noch nicht wieder berührt'))).join(''), flat = ['h1', 'h4'].flatMap(k => z.flat[k].map(b => line(`${TFN[k]} flat`, P(b.v), b.side === 'hi' ? 'oben' : 'unten'))).join('');
    const where = f.zone === undefined ? '' : (f.zone ? line('Zone beim Einstieg', f.zone.seen ? `${f.zone.seen}-mal getestet` : 'noch nicht getestet', `${f.zone.tf === 'auto' ? (t.dir === 'long' ? 'Buy Zone' : 'Sell Zone') : `${TFN[f.zone.tf]} ${t.dir === 'long' ? 'Bull' : 'Bear'} OB`}, ${box(f.zone)}`) : line('Zone beim Einstieg', 'keine')) + (f.spot == null ? '' : line('Lage in der 4H-Spanne', `${TB.SPOT[TB.spotOf(f)]}, ${Math.round(f.spot * 100)} %`, `0 % ist das Tief, 100 % das Hoch: ${box(z.range.h4)}`));
    const more = (name, x) => (x ? `<details class="metric"><summary><span>${name}</span></summary><div class="rows">${x}</div></details>` : '');
    return `<div class="rows">${line('Trend', bias(z), `D, 4H, 1H, 15m, 5m${z.lost ? `. Zuletzt verloren: ${z.lost.dir === 'long' ? 'Käufer' : 'Verkäufer'}` : ''}`)}${where}${zone('Sell Zone', z.sell, 'short')}${zone('Buy Zone', z.buy, 'long')}${obs('m5', 1)}${forms}${z.strong.filter(s => Math.min(Math.abs(s.lo - z.price), Math.abs(s.hi - z.price)) <= 3 * z.atr.h1).map(s => line('Strong Zone', s.lo === s.hi ? P(s.lo) : box(s))).join('')}${last.filter(Boolean).join('')}</div>
      ${more('Order Blocks', obs('m5', 5) + ['m15', 'h1', 'h4', 'd'].map(k => obs(k, 3)).join(''))}${more('Vorperioden', near.map(l => line(l.name, P(l.v))).join(''))}${more('Sitzungen', sess)}${more('Ranges', ['h4', 'h1', 'm15'].filter(k => z.range[k]).map(k => line(TFN[k], box(z.range[k]))).join(''))}${more('Offene Brüche und Kerzen ohne Docht', breaks + flat)}
      <p class="soft small" style="margin-top:10px">Eigene Rechnung, Stand ${hm(f.at)} Uhr, aus den Kursen von Capital.com. Einzelne Zonen können vom TradingView-Bild abweichen. Liquidität mit Punkten lässt sich nicht nachrechnen, dafür ist das Bild da.</p>`;
  }
  const TFN = { m5: '5m', m15: '15m', h1: '1H', h4: '4H', d: 'D' };
  /** Knöpfe der Notiz. Nichts, was das Tagebuch selbst erkennt, und keine Gründe für den Ausstieg (nach.js). */
  const TAGS = { Einstieg: ['Ausbruch sauber', 'Geduldig gewartet', 'Zu früh rein', 'Zu spät rein', 'Re-Entry'], Gefühl: ['Ruhig', 'Unsicher', 'Ungeduld', 'Frust', 'Müde'], Markt: ['Nachrichten', 'Seitwärtsmarkt'] };
  const tagPick = (id, tags) => {
    const own = tags.filter(x => !Object.values(TAGS).flat().includes(x)), tag = x => `<button type="button" class="pick" data-act="tag" data-id="${id}" data-v="${esc(x)}" aria-pressed="${tags.includes(x)}">${esc(x)}</button>`;
    const signal = `<button type="button" class="pick" data-act="mark" data-id="${id}" data-k="signal" data-v="yes" aria-pressed="${!!(data.marks[id] || {}).signal}">Signal</button>`;
    return Object.entries({ ...TAGS, ...(own.length ? { Weitere: own } : {}) }).map(([h, l]) => `<p class="soft small" style="margin-top:12px">${h}</p><div class="chips" role="group" aria-label="${h}" style="margin-top:6px">${h === 'Einstieg' ? signal : ''}${l.map(tag).join('')}</div>`).join('');
  };
  /** Warum fehlt, wie weit ein Trade zwischendurch im Plus und im Minus war? */
  const gap = t => (TB.isOpen(t) ? '' : K && K.unterwegs && pcStand && t.exitTs > pcStand.synced ? 'Trägt der PC nach' : Date.now() - t.exitTs < 10 * TB.MIN ? 'Kurse kommen gleich' : 'Minutenkurse fehlen');
  function vTrade(id) {
    const t = byId(id); if (!t) return `<div class="top"><h1>${K ? 'Diesen Trade gibt es hier nicht.' : 'Diesen Trade gibt es in der gewählten Beispielsituation nicht.'}</h1></div><div class="body"><a class="back" href="#trades">Zu den Trades</a></div>`;
    id = t.id;
    const day = TB.dayOf(t.entryTs), b = data.breaks[id], n = TB.group.noteOf(t, user.notes), op = TB.isOpen(t), kind = VS.kindOf(data.marks[id]), cell = (l, v, s) => `<div><dt>${l}</dt><dd class="num">${v}</dd>${s ? `<div class="small">${s}</div>` : ''}</div>`;
    return `<div class="top trade"><div><a class="back" href="#trades">‹ Trades</a><div class="huge name">${name(t)}</div><div class="soft">${phone() ? dfmt(day, { weekday: 'short', day: 'numeric', month: 'short' }) : full(day)}, ${hm(t.entryTs)} ${op ? 'Uhr, noch offen' : `bis ${hm(t.exitTs)} Uhr`}${VS.KINDS[kind] ? `<br>${VS.KINDS[kind]}` : ''}</div></div><div class="huge num"${liveTag(t, 'hero')}>${hero(nowNet(t), true)}</div></div>
    <div class="body">${op ? vManage(t) + vAdvise(t) : ''}<section class="card"><div class="price" id="price"></div><div class="chips" style="margin-top:12px"><button type="button" class="pick" data-act="levels" aria-pressed="${ui.levels}">Zonen und Vortag</button></div></section>${op ? '' : vAdvise(t)}
      <dl class="kpis card">${cell('Ergebnis in R', op ? 'offen' : rr(TB.rOf(t)), t.risk || op ? '' : t.stop != null ? 'Das Risiko ließ sich nicht berechnen' : 'Capital.com nennt keinen Stop')}${op && TB.rest(t) < t.size * 0.999 ? cell('Noch offen', `${size(TB.rest(t))} von ${size(t.size)}`, `Kontrakte${t.legs ? `, eröffnet ${lotsOf(t)}` : ''}`) : cell(t.legs && t.size < TB.sum(t.legs.map(l => l.size)) * 0.999 ? 'Größe, höchstens zugleich' : 'Größe', lots(t), lotsOf(t))}${op && (TB.booked(t) != null || TB.rest(t) < t.size * 0.999) ? cell('Schon gebucht', usds(TB.booked(t)), TB.booked(t) == null ? 'Die Buchung fehlt noch' : `Trade gesamt <span${liveTag(t, 'total')}>${usds(TB.total(t))}</span>`) : ''}${cell('Risiko', usd(t.risk), op && t.risk != null && (TB.riskLeft(t) == null || Math.round(TB.riskLeft(t)) !== Math.round(t.risk)) ? (TB.riskLeft(t) == null ? 'jetzt ohne Stop' : `jetzt ${usd(TB.riskLeft(t))}`) : '')}${cell('Zwischendurch im Plus', op ? 'offen' : usds(t.mfe), t.mfe == null ? gap(t) : t.legs ? 'höchstens, Positionen addiert' : '')}${cell('Zwischendurch im Minus', op ? 'offen' : usd(neg(t.mae)), t.mae == null ? gap(t) : t.legs ? 'höchstens, Positionen addiert' : '')}${cell('Dauer', op ? 'offen' : dur((t.exitTs - t.entryTs) / TB.MIN))}</dl>
      ${asksWhy(t) ? vWhy(t) : ''}${vReview(t)}${K ? vPics(id) : ''}
      <div class="three"><section class="card"><h2>Bewertung</h2>${rating(t)}<p class="soft small" style="margin-top:12px">Welcher Einstieg war es?</p>${setupPick(t)}<div style="margin-top:12px">${b.length ? b.map(x => breakTag(t, x)).join('') : '<span class="tag ok">Alle Regeln eingehalten</span>'}</div></section>
      <section class="card"><h2>Kurse</h2><div class="rows"><div><span>Einstieg${t.legs ? ' im Schnitt' : ''}</span><b class="num">${px(t.entry)}</b></div>${op && t.legs && Math.abs(TB.openEntry(t) - t.entry) > 1e-6 ? `<div><span>Einstieg der offenen Position</span><b class="num">${px(TB.openEntry(t))}</b></div>` : ''}<div><span>Stop${t.legs ? ' im Schnitt' : ''}</span><b class="num">${px(t.stop)}</b></div>${stopNow(t)}<div><span>Ausstieg${t.legs ? ' im Schnitt' : ''}</span><b class="num">${op ? 'offen' : px(t.exit)}</b></div>${!op && N.known(t) ? `<div><span>Grund</span><b>${N.known(t)}</b></div>` : ''}<div><span>Spread, geschätzt</span><b class="num">${usd(neg(t.spreadCost))}</b></div></div>${stopFix(t)}</section>${vGoal(t)}
      <section class="card"><h2>Notiz</h2><p class="soft small">Freiwillig. Oft reicht ein Knopf.</p>${tagPick(id, n.tags)}<textarea id="note" style="margin-top:12px" data-id="${id}" aria-label="Notiz" placeholder="Was hast du gesehen, was hast du gefühlt?">${esc(n.text)}</textarea>${vTones(t)}${holdPick(t, 'note')}</section></div>${!asksWhy(t) && canWhy(t) ? vWhy(t) : ''}
      ${K ? `<div class="two">${vCourse(t)}${vFacts(t)}</div>${vNexus(t)}${vAdviceBack(t)}${vExits(t)}${vLegs(t)}` : ''}
    </div>`;
  }

  // ── Auswertung ──
  /** Am iPhone hat die Leiste unten nur Platz für den Assistenten, dort führt ein Umschalter zu den Videos. */
  const kiParts = cur => `<div class="narrow">${seg('kipart', [['assistent', 'Assistent'], ['wissen', 'Videos']], cur)}</div>`;
  function vAnalysis() {
    const parts = seg('part', [['zahlen', 'Kennzahlen'], ['muster', 'Muster'], ['woche', 'Woche']], ui.part);
    if (ui.part === 'woche') return week(parts);
    const list = inPeriod(ui.ap), s = TB.stats(list, balanceBefore(ui.ap), flowsIn(ui.ap), restIn(ui.ap)), per = seg('ap', [['fresh', phone() ? 'Neu' : 'Neu ab 22. Dez.'], ...PERIODS()], ui.ap);
    return ui.part === 'zahlen' ? numbers(list, s, parts, per) : patterns(list, parts, per);
  }
  /** Ein Wochenbericht: was auffiel, die Regel danach und ob die vorige gehalten hat. */
  function vReport(w, r) {
    const R = TB.bericht.RULES, k = r.kept;
    return `<section class="card finding" id="bericht"><h2>${esc(r.title)}</h2><p class="soft small">Bericht für ${short(w)} bis ${short(TB.addDays(w, 6))}, ${pl(r.n, 'Trade', 'Trades')}</p><p>${esc(r.text)}</p><div class="chips" style="margin-top:12px">${ear(`woche:${w}`, 'Anhören')}</div><div class="rows proof">${r.facts.map(fact).join('')}</div></section>
      <section class="card panel"><h2>Deine Regel für die Woche danach</h2><p class="rule">${esc(R[r.rule].text)}</p><p class="soft small">${esc(r.why)}</p></section>
      ${k && R[k.rule] ? `<section class="card"><h2>Hat die vorige Regel gehalten?</h2><p>${esc(R[k.rule].text)}</p><p class="soft">${esc(TB.bericht.said(k))}</p></section>` : ''}`;
  }
  /** Auf „Heute“: die Regel, die gerade gilt, mit dem Stand dieser Woche. */
  function vRule() {
    if (!K) return '';
    const w = TB.bericht.weekOf(data.now), k = TB.bericht.ruleFor(reportsNow(), w); if (!k) return '';
    const c = TB.bericht.count(k, freshTrades().filter(t => TB.bericht.weekOf(t.entryTs) === w), data.breaks, data.marks);
    return `<section class="card" id="regel"><h2>Deine Regel diese Woche</h2><p>${esc(TB.bericht.RULES[k].text)}</p><p class="soft small">${c.broken ? `Bisher ${c.broken} Mal nicht eingehalten.` : c.chance ? 'Bisher eingehalten.' : 'Bisher kam sie noch nicht zum Tragen.'}</p></section>`;
  }
  const LEVEL = { fakt: ['ok', 'gezählt'], notiz: ['ok', 'deine Notiz'], quelle: ['', 'aus einem Video, nicht belegt'], nach: ['', 'Nachbereitung der KI'], klar: ['ok', 'deutlich'], moeglich: ['', 'Hinweis, nicht sicher'], offen: ['', 'offen'] };
  const fact = f => `<div><span>${esc(f.label)}<br><span class="soft small">${esc(f.text)}</span></span><span class="tag ${LEVEL[f.level][0]}">${LEVEL[f.level][1]}</span></div>`;
  function vInsight(parts) {
    const r = host ? insight : K && K.insight, top = (h, x) => `<div class="top"><div><h1>Dein Assistent</h1><div class="huge name">${h}</div><div class="soft">${x}</div></div>${parts}</div>`, card = x => `<section class="card">${x}</section>`;
    const state = `${reading() ? '<p class="note" role="status">Die KI liest gerade ein Video. Danach kannst du wieder fragen.</p>' : ki.busy && !chat.state ? '<p class="note" role="status">Die KI liest gerade deine Zusammenfassung. Das dauert meist ein bis drei Minuten.</p>' : ''}${ki.error ? `<p class="neg" role="alert">${esc(ki.error)}</p>` : ''}`;
    if (!K) return `${top('Noch nicht bereit', 'Er braucht dein echtes Konto.')}<div class="body">${card('<p class="soft">Mit den Beispieldaten arbeitet der Assistent nicht.</p>')}</div>`;
    const rs = reportsNow(), w = Object.keys(rs).sort().pop(), open = host && ki.login && !ki.busy && TB.bericht.due(freshTrades(), data.now, reports);
    const weekly = `${w ? vReport(w, rs[w]) : ''}${open ? `<section class="card"><h2>Wochenbericht fehlt noch</h2><p class="soft">Er kommt von selbst. Du kannst ihn auch gleich anfordern.</p><div class="chips"><button type="button" class="btn second" data-act="kiweek">Jetzt schreiben</button></div></section>` : ''}${w && r ? '<h2 style="padding:0 4px">Aus deinen alten Trades</h2>' : ''}`;
    const again = l => (host && ki.login && !ki.busy ? `<div class="chips"><button type="button" class="btn${r ? ' second' : ''}" data-act="kirun">${l}</button></div>` : '');
    if (!r) {
      const f = oldFacts(), why = !host ? 'Er läuft auf dem PC. Das Ergebnis erscheint danach auch hier.' : !ki.login ? 'Hinterlege zuerst deinen Schlüssel von Anthropic in den Einstellungen.' : f.n < 30 ? 'Für eine Auswertung braucht er mindestens 30 abgeschlossene Trades vor dem 22. Dezember.' : 'Er beginnt von selbst, sobald dein Verlauf vollständig geladen ist.';
      return `${w ? top('Wochenbericht', 'Jeden Montag für die Woche davor') : top('Noch keine Auswertung', why)}<div class="body">${vAsk()}${weekly}${state || ki.login || !host ? state && card(state) : card('<a class="btn" href="#mehr">Zu den Einstellungen</a>')}${ki.error ? again('Noch einmal versuchen') : ''}</div>`;
    }
    const by = Object.fromEntries(r.facts.map(f => [f.id, f]));
    return `${top(r.findings.length ? pl(r.findings.length, 'Auffälligkeit', 'Auffälligkeiten') : 'Nichts Auffälliges', `${pl(r.n, 'Trade', 'Trades')}${r.legs > r.n ? ` aus ${r.legs} Positionen` : ''} vom ${short(r.from)} bis ${short(r.to)}, gelesen am ${short(TB.dayOf(r.at))}`)}<div class="body">${vAsk()}${state && !chat.state ? card(state) : ''}${earError()}${weekly}
      ${r.findings.length > 1 ? `<div class="chips">${ear('alles', 'Alle Punkte anhören', false)}</div>` : ''}${r.findings.map((x, i) => `<section class="card finding"><h2>${esc(x.title)}</h2><p>${esc(x.text)}</p><p class="note"><b>Zum Ausprobieren:</b> ${esc(x.tip)}</p><div class="chips" style="margin-top:12px">${ear(`punkt:${i}`, 'Anhören')}</div><div class="rows proof">${x.facts.map(k => fact(by[k])).join('')}</div></section>`).join('')}
      <p class="soft small" style="padding:0 4px">Die Zahlen hat das Programm gerechnet. Text und Vorschläge stammen von der KI und sind eine Einschätzung. Ein Unterschied zeigt nicht, woran er liegt. „Hinweis, nicht sicher“ heißt: Der Unterschied fällt auf. Das Programm vergleicht aber vieles zugleich, und dabei sieht leicht auch ein Zufall so aus.${r.dropped ? ` ${r.dropped === 1 ? 'Eine Aussage wurde' : `${r.dropped} Aussagen wurden`} weggelassen, weil sie nicht zu den Zahlen passt${r.dropped === 1 ? 'e' : 'en'}.` : ''}</p>
      <details class="card metric"><summary><span>Alles, was die KI bekommen hat</span><b class="num">${r.facts.length}</b></summary><div class="rows proof">${r.facts.map(fact).join('')}</div></details>${again('Neu auswerten')}</div>`;
  }
  function numbers(list, s, parts, per) {
    const conf = TB.confidence(s), span = s.ci ? `zwischen ${rr(s.ci[0], 2)} und ${rr(s.ci[1], 2)}` : '';
    const say = { few: `Erst ${s.rCount} Trades mit Stop. Unter 30 ist fast alles noch Zufall.`, open: `Der wahre Wert liegt wahrscheinlich ${span}. Es kann also noch Zufall sein.`, clear: `Der wahre Wert liegt wahrscheinlich ${span}. Das spricht gegen reinen Zufall, gilt aber nur, solange sich Markt und Vorgehen nicht ändern.` }[conf];
    const g = list.filter(good).length, miss = s.n - s.rCount, gone = list.length - s.n, bad = TB.stats(list.filter(t => !good(t)), 1e5);
    const m = (l, v, e) => `<details class="metric"><summary><span>${l}</span><b class="num">${v}</b></summary><p>${e}</p></details>`, sec = (h, x) => `<section class="card"><h2>${h}</h2>${x.join('')}</section>`;
    return `<div class="top"><div><h1>Im Schnitt pro Trade</h1><div class="huge num">${hero(s.avgR, true, 'R', 2)}</div></div>${parts}</div>
    <div class="body">${per}<p class="note"><b>${{ few: 'Zu wenige Trades', open: 'Noch nicht belegt', clear: 'Wahrscheinlich echt' }[conf]}.</b> ${say} ${miss ? `Bei ${pl(miss, 'Trade', 'Trades')} fehlt der Stop, dort gibt es kein R.` : ''}${gone ? ` ${pl(gone, 'Trade zählt', 'Trades zählen')} nicht mit, weil das Ergebnis fehlt.` : ''}</p>
      <section class="card"><h2 style="margin-bottom:2px">So verteilen sich deine Trades</h2><p class="soft small">1 R ist der Betrag, den du beim Trade riskiert hast. +2 R heißt: doppelt so viel gewonnen wie riskiert.</p><svg id="hist" class="g" role="img" aria-label="Verteilung der Ergebnisse in R" style="margin-top:16px"></svg></section>
      ${vExitSum(list)}
      <div class="three">
      ${sec('Ertrag', [
        m('Rendite (ROI)', pcs(s.roi), 'Zuwachs deines Kontos in Prozent. Ein- und Auszahlungen werden herausgerechnet, sonst würde eine Einzahlung wie Gewinn aussehen.'),
        m('Ergebnis', usds(s.net), `Summe aller abgeschlossenen Trades nach Spread und Finanzierung.${Math.round(s.loose) ? ` Darin ${usds(s.loose)} aus Buchungen ohne zugeordneten Trade.` : ''}`),
        m('Ergebnis in R', rr(s.sumR), 'Summe aller Ergebnisse, gemessen am jeweiligen Risiko. Damit sind große und kleine Positionen vergleichbar.'),
        m('Pro Trade im Schnitt', usds(s.perTrade), 'Was ein durchschnittlicher Trade einbringt.'),
        m('Gewinnfaktor', n1(s.profitFactor), 'So viel Dollar gewinnst du für jeden verlorenen Dollar. Über 1 verdienst du, unter 1 verlierst du.')])}
      ${sec('Treffer', [
        m('Trefferquote', pc(s.winRate), 'Anteil der Trades mit Gewinn. Allein sagt sie wenig: Wichtig ist sie nur zusammen mit der nötigen Quote.'),
        m('Nötige Trefferquote', pc(s.breakEven), 'Ab dieser Quote verdienst du mit deinen jetzigen Durchschnittsgewinnen und -verlusten Geld.'),
        m('Gewinn im Schnitt', usds(s.avgWin), 'Mittelwert aller Gewinntrades.'),
        m('Verlust im Schnitt', usd(s.avgLoss == null ? null : -s.avgLoss), 'Mittelwert aller Verlusttrades.'),
        m('Gewinn zu Verlust', n1(s.payoff), 'Wie viel größer dein Durchschnittsgewinn als dein Durchschnittsverlust ist.')])}
      ${sec('Risiko', [
        m('Größter Rückgang', s.n ? `${usd(neg(s.ddAbs))}` : none, `Der tiefste Fall vom höchsten Kontostand, hier ${s.ddPct == null ? 'in Dollar' : `höchstens ${pc(s.ddPct, 1)}`}. Gerechnet auf abgeschlossene Trades.`),
        m('Längste Verlustserie', pl(s.lossStreak, 'Trade', 'Trades'), 'So viele Verluste kamen hintereinander. Auch gute Strategien haben Serien.'),
        m('Risiko im Schnitt', usd(s.avgRisk), 'Durchschnittlicher Betrag zwischen Einstieg und Stop.'),
        m('Höchstes Risiko', usd(s.maxRisk), `Dein Limit liegt bei ${usd(data.rules.maxRisk)}.`)])}
      ${sec('Ausführung', [
        m('Zwischendurch im Plus', rr(s.mfeR, 2), 'Wie weit ein Trade im Schnitt höchstens für dich lief. Bei mehreren Positionen sind deren Höchststände addiert, der echte Wert kann etwas kleiner sein.'),
        m('Zwischendurch im Minus', rr(s.maeR == null ? null : -s.maeR, 2), 'Wie weit ein Trade im Schnitt höchstens gegen dich lief. Nahe −1 heißt: oft kurz vor dem Stop.'),
        m('Mitgenommener Gewinn', pc(s.capture), 'Welchen Teil der möglichen Bewegung du bei Gewinntrades behalten hast.'),
        m('Dauer bei Gewinn', dur(s.durWin), 'Wie lange du Gewinner hältst.'),
        m('Dauer bei Verlust', dur(s.durLoss), 'Wie lange du Verlierer hältst. Ist sie deutlich länger als bei Gewinnern, hoffst du zu lange.')])}
      ${sec('Disziplin', [
        m('Regeln eingehalten', pc(list.length ? g / list.length : null), `${g} von ${pl(list.length, 'Trade', 'Trades')} ohne Regelbruch.`),
        m('Summe der Brüche', usds(bad.net), 'Summe aller Trades gegen deine Regeln.'),
        m('Pro Bruch in R', rr(bad.avgR, 2), 'Was ein Trade gegen deine Regeln im Schnitt einbringt.')])}
      ${sec('Kosten', [
        m('Spread, geschätzt', usd(neg(s.spread)), 'Der Unterschied zwischen Kauf- und Verkaufskurs. Er steckt im Ergebnis und wird hier geschätzt.'),
        m('Finanzierung', usd(neg(s.financing)), 'Kosten für Positionen über Nacht. ' + (K ? 'Dividenden, die Capital.com auf Indizes bucht, sind mitgezählt. Steht hier „fehlt“, gab es keine zugeordnete Buchung.' : 'In den Beispieldaten gibt es keine.'))])}
      </div></div>`;
  }
  const DIMS = {
    setup: ['Einstieg', t => { const m = data.marks[t.id] || {}; return m.setup !== 'pattern' ? m.setup || 'x' : !m.form ? 'pattern' : TB.early(m.form) ? 'pattern-early' : 'pattern-neck'; }, k => ({ 'pattern-early': 'Schulter-Kopf-Schulter, früh', 'pattern-neck': 'Chartmuster nach Nackenlinie' }[k]) || TB.ENTRIES[k] || 'Nicht zugeordnet'],
    hour: ['Uhrzeit', t => TB.parts(t.entryTs, TB.DUBAI).h, k => `${k}–${+k + 1} Uhr`],
    weekday: ['Wochentag', t => TB.weekday(TB.dayOf(t.entryTs)), k => ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'][k]],
    idx: ['Markt', t => t.idx, k => esc(TB.market(k))], dir: ['Richtung', t => t.dir, k => (k === 'long' ? 'Long' : 'Short')],
    place: ['Ort', t => (data.marks[t.id] || {}).place || 'x', k => TB.WHERE[k] || 'Unbewertet'],
    hold: ['Daytrade oder Swing', t => VS.kindOf(data.marks[t.id]), k => VS.KINDS[k] || 'Nicht festgelegt'],
    signal: ['Signal', t => ((data.marks[t.id] || {}).signal ? 'a' : 'b'), k => (k === 'a' ? 'Mit Signal' : 'Kein Signal vermerkt')],
    stop: ['Stop', t => TB.stopWay(t), k => TB.STOPS[k]], parts: ['Teilgewinne', t => (TB.partial(t) ? 'a' : 'b'), k => (k === 'a' ? 'Mit Teilgewinn' : 'Ohne Teilgewinn')],
    trend: ['Trend', t => { const f = factsOf(t); return f ? TB.trendOf(f, t.dir) : 'x'; }, k => TB.TREND[k] || 'Nicht festgehalten'], range: ['Asia-Range', t => { const f = factsOf(t); return f ? TB.placeOf(f) : 'x'; }, k => TB.PLACE[k] || 'Nicht festgehalten'],
    zone: ['Zone', t => TB.seenOf(factsOf(t)), k => TB.SEEN[k]], spot: ['4H-Spanne', t => { const k = TB.spotOf(factsOf(t)); return k === 'x' || k === 'mid' ? k : (k === 'low') === (t.dir === 'long') ? 'a' : 'z'; }, k => ({ a: 'Long unten, Short oben', mid: 'In der Mitte', z: 'Long oben, Short unten' })[k] || 'Nicht festgehalten'],
    open: ['Handelszeit', t => (TB.tradable(t.entryTs, t.idx) ? 'a' : 'b'), k => (k === 'a' ? 'In der Handelszeit' : 'Außerhalb')],
    rule: ['Regeln', t => (good(t) ? 'a' : 'b'), k => (k === 'a' ? 'Eingehalten' : 'Gebrochen')],
  };
  /** Ein Trade nach dem anderen, ein Tipp je Trade. */
  function assign(list) {
    const open = list.filter(t => (!K || t.entryTs >= TB.FRESH) && !(data.marks[t.id] || {}).setup).sort((a, b) => b.entryTs - a.entryTs), t = open[0], last = ui.assigned && byId(ui.assigned), kind = last && (data.marks[last.id] || {}).setup;
    const done = kind ? `<p class="soft small" style="margin-top:12px">Zuletzt: ${name(last)}, ${short(TB.dayOf(last.entryTs))}, ${TB.ENTRIES[kind]}. <a href="#trade-${last.id}">Ändern</a></p>${kind === 'pattern' ? kinds(formsOf(last.dir), `data-act="mark" data-id="${last.id}" data-k="form"`, (data.marks[last.id] || {}).form) : ''}` : '';
    if (!t) return done && `<section class="card"><h2>Alle Trades sind zugeordnet</h2>${done}</section>`;
    return `<section class="card" id="assign"><h2>Welcher Einstieg war es?</h2><p class="soft small">Noch ${pl(open.length, 'Trade', 'Trades')} ohne Einstiegsart in diesem Zeitraum.</p><div class="bar-top" style="margin-top:8px"><a href="#trade-${t.id}"><b>${name(t)}</b>, ${short(TB.dayOf(t.entryTs))} ${hm(t.entryTs)} Uhr</a><b class="num">${usds(t.net)}</b></div>${kinds(TB.entries(), `data-act="assign" data-id="${t.id}"`, null)}${done}</section>`;
  }
  function patterns(list, parts, per) {
    const [, key, lab] = DIMS[ui.dim], g = TB.groupBy(list, key), rows = Object.keys(g).sort((a, b) => a - b || (a < b ? -1 : 1)).map(k => ({ l: lab(k), n: g[k].length, v: net0(g[k]), r: TB.mean(g[k].map(TB.rOf).filter(x => x != null)) }));
    const lo = Math.min(0, ...rows.map(r => r.v)), hi = Math.max(0, ...rows.map(r => r.v)), w = hi - lo || 1, zero = -lo / w * 100;
    const enough = rows.filter(r => r.n >= 10).sort((a, b) => b.r - a.r), top = enough[0], low = enough[enough.length - 1];
    return `<div class="top"><div><h1>Wo du Geld verdienst</h1><div class="huge name">${top && top.r > 0 ? esc(top.l) : 'Noch offen'}</div><div class="soft">${top && top.r > 0 ? `${rr(top.r, 2)} pro Trade bei ${top.n} Trades` : 'Keine Gruppe hat genug Trades mit Gewinn'}</div></div>${parts}</div>
    <div class="body"><div class="bar-top">${per}<div class="chips">${Object.entries(DIMS).map(([k, d]) => `<button type="button" class="pick" data-act="dim" data-v="${k}" aria-pressed="${k === ui.dim}">${d[0]}</button>`).join('')}</div></div>
      ${ui.dim === 'setup' ? assign(list) : ''}
      <section class="card"><div class="bars">${rows.map(r => `<div class="bar"><span>${esc(r.l)}<br><span class="soft small">${pl(r.n, 'Trade', 'Trades')}</span></span><div class="track" style="--zero:${zero}%"><i class="${r.v < 0 ? 'l' : ''}" style="left:${r.v < 0 ? zero + r.v / w * 100 : zero}%;width:${Math.abs(r.v) / w * 100}%"></i></div><span class="r"><b class="num">${usds(r.v)}</b><br><span class="soft small num">${rr(r.r, 2)}</span></span></div>`).join('') || '<p class="note">Keine Trades in diesem Zeitraum.</p>'}</div></section>
      <p class="soft small" style="padding:0 4px">Balken: Summe in Dollar. Darunter: Durchschnitt pro Trade in R. Uhrzeiten gelten für Dubai. ${low && top !== low && low.r < 0 ? `Am schwächsten: ${esc(low.l)} mit ${rr(low.r, 2)}.` : ''} Gruppen unter 10 Trades sagen noch nichts aus.${ui.dim === 'stop' || ui.dim === 'parts' ? ' Wer den Stop nachzieht oder Teilgewinne mitnimmt, war vorher schon im Plus. Der Unterschied zeigt also nicht, dass es daran lag.' : ''}</p>${vTest()}</div>`;
  }
  const KIND = { ...TB.ENTRIES, break: 'Range-Ausbruch, Stop gegenüber', 'break-mid': 'Range-Ausbruch, Stop Mitte', pattern: 'Chartmuster nach Nackenlinie', early: 'Schulter-Kopf-Schulter, früh' };
  const FOUND = {
    few: ['', 'zu wenige Trades'], lost: ['', 'im ersten Zeitraum Verlust'], other: ['', 'der andere Stop war besser'], short: ['', 'zweiter Zeitraum zu kurz'],
    failed: ['', 'im zweiten Zeitraum durchgefallen'], open: ['', 'kann noch Zufall sein'], held: ['ok', 'hat sich gehalten'],
  };
  function vTest() {
    if (!K) return '';
    const r = host ? test : K.test, h = K.history, my = ts => dfmt(TB.dayOf(ts), { month: 'short', year: 'numeric' }), split = my(TB.regeltest.SPLIT), ready = IDXS.every(i => h[i] && h[i].done), card = x => `<section class="card" id="regeltest"><h2>Regeltest mit alten Kursen</h2>${x}</section>`;
    const go = l => `<button class="btn${r ? ' second' : ''}" data-act="regeltest" style="margin-top:12px">${l}</button>`;
    if (!host && !r) return card('<p class="soft small">Der Test läuft auf dem PC, unter Auswertung, Muster. Das Ergebnis erscheint danach auch hier.</p>');
    const state = !host ? '' : run && run.w ? `<p class="note" role="status">Der Test rechnet gerade: ${esc(TB.market(run.idx))}. Du kannst das Tagebuch weiter benutzen.</p>`
      : `${run && run.error ? `<p class="note">${run.error}</p>` : ''}${ready ? go(r ? 'Neu rechnen' : 'Test starten') : `<p class="note">Der Test startet, sobald alle alten Kurse geladen sind. Bisher: ${IDXS.map(i => `${esc(TB.market(i))} ${h[i] ? `ab ${my(h[i].from)}${h[i].done ? ', fertig' : ''}` : 'noch nichts'}`).join('; ')}.</p>`}`;
    if (!r) return card(`<p class="soft small">Prüft jede Einstiegsart mit festen Regeln an bis zu drei Jahren Kursen, samt Spread. Kurse bis ${split} wählen aus, die Zeit danach prüft nach.</p>${state}`);
    const held = r.rows.filter(x => x.state === 'held'), num = p => `${rr(p.avg, 2)} bei ${pl(p.n, 'Trade', 'Trades')}, ${nf(p.win * 100, 0)} % Treffer`;
    const line = x => `<div><span>${esc(KIND[x.kind] || x.kind)}<br><span class="soft small">Bis ${split}: ${x.first.n ? num(x.first) : 'keine Trades'}${x.second && x.second.n ? `<br>Danach: ${num(x.second)}, wahrer Wert etwa ${rr(x.second.lo, 2)} bis ${rr(x.second.hi, 2)}` : ''}</span></span><span class="tag ${FOUND[x.state][0]}">${FOUND[x.state][1]}</span></div>`;
    return card(`<p class="note"><b>${held.length ? `${pl(held.length, 'Einstieg hat', 'Einstiege haben')} sich gehalten.` : 'Kein Einstieg ist belegt.'}</b> ${held.length ? 'Der nächste Schritt ist das Demokonto, denn ein alter Vorteil muss nicht bleiben.' : 'Kein Ergebnis im zweiten Zeitraum ist klar besser als Zufall.'}</p>
      ${IDXS.filter(i => r.markets[i]).map(i => { const q = r.markets[i]; return `<h3 style="margin-top:18px">${esc(TB.market(i))}</h3><p class="soft small">${q.from ? `${my(q.from)} bis ${my(q.to)}, ${pl(q.days, 'Tag', 'Tage')} mit Kursen${q.gaps ? `, ${pl(q.gaps, 'Lücke', 'Lücken')} über vier Tage` : ''}` : 'Keine Kurse'}</p><div class="rows">${r.rows.filter(x => x.idx === i).map(line).join('')}</div>`; }).join('')}
      <p class="soft small" style="margin-top:12px">Durchschnitt pro Trade in R nach Spread, höchstens ein Trade pro Tag und Einstiegsart, Ziel doppelt so weit wie der Stop. Nur was bis ${split} Gewinn brachte, wurde danach geprüft: ${r.tests} von ${r.rows.length}. Zone, Fehlausbruch und Rücktest zählen nur in der Handelszeit des Markts, offene Trades enden spätestens um ${hm(TB.zoned(today, TB.lage.RULE.closeHour, 0, TB.AMS))} Uhr in Dubai. Dein Tageslimit und Verzögerungen bei der Ausführung sind nicht eingerechnet. Gerechnet am ${short(TB.dayOf(r.at))}</p>${state}`);
  }
  const NEXT = {
    afterStop: 'Ist meine Grenze an Stop-Losses erreicht, schließe ich die Handelsplattform bis zum nächsten Tag.',
    tooMany: 'Nach dem letzten erlaubten Trade ist der Handelstag beendet.', afterLoss: 'Ist das Verlustlimit erreicht, ist der Tag vorbei.', risk: 'Ich lege das Risiko vor dem Einstieg fest und bleibe unter meinem Limit.', manual: 'Vor jedem Trade mache ich den Check und halte mich an das Ergebnis.',
  };
  function week(parts) {
    const from = ui.week, to = TB.addDays(from, 6), l = closed().filter(t => { const d = TB.dayOf(t.entryTs); return d >= from && d <= to; }), a = l.filter(good), b = l.filter(t => !good(t)), cost = {};
    b.forEach(t => data.breaks[t.id].filter(x => x !== 'manual' || data.breaks[t.id].length === 1).forEach(x => { cost[x] = (cost[x] || 0) + (t.net || 0); }));
    const worst = Object.keys(cost).sort((x, y) => cost[x] - cost[y])[0], s = TB.stats(l, 1e5), sk = K ? user.checks.filter(c => c.scene === 'real' && c.result === 'skipped' && TB.dayOf(c.ts) >= from && TB.dayOf(c.ts) <= to).length : base.skipped.filter(x => x.day >= from && x.day <= to).length + (from === TB.monday(today) ? user.checks.filter(c => c.result === 'skipped' && c.scene === user.scene).length : 0);
    const rule = worst && cost[worst] < 0 ? NEXT[worst] : b.length ? NEXT.manual : 'Weiter so: erst der Check, dann der Trade.', best = [...a].sort((x, y) => y.net - x.net)[0];
    const rep = reportsNow()[from], min = TB.monday(data.trades[0] ? TB.dayOf(data.trades[0].entryTs) : today), prev = TB.addDays(from, -7), next = TB.addDays(from, 7);
    return `<div class="top"><div><h1>${short(from)} bis ${short(TB.addDays(from, 4))}</h1><div class="huge num">${hero(s.net, true)}</div><div class="soft">${pl(s.n, 'Trade', 'Trades')}${s.sumR != null ? `, ${rr(s.sumR)}` : ''}</div></div>${parts}</div>
    <div class="body"><div class="calhead" style="margin:0 -8px"><button type="button" data-act="week" data-v="${prev}" aria-label="Vorige Woche" ${prev < min ? 'disabled' : ''}>‹</button><h2>Wochenrückblick</h2><button type="button" data-act="week" data-v="${next}" aria-label="Nächste Woche" ${next > today ? 'disabled' : ''}>›</button></div>
      <div class="three"><section class="card"><h2>Was lief gut</h2><div class="rows"><div><span>Nach deinen Regeln<br><span class="soft small">${pl(a.length, 'Trade', 'Trades')}</span></span><b class="num">${usds(net0(a))}</b></div>${best && best.net > 0 ? `<a href="#trade-${best.id}"><span>Bester davon<br><span class="soft small">${name(best)}, ${short(TB.dayOf(best.entryTs))}</span></span><b class="num">${usds(best.net)}</b></a>` : ''}<div><span>Bewusst ausgelassen</span><b class="num">${sk}</b></div></div></section>
      <section class="card"><h2>Was hat Geld gekostet</h2><div class="rows">${Object.keys(cost).sort((x, y) => cost[x] - cost[y]).map(k => `<div><span>${TB.BREAKS[k]}</span><b class="num">${usds(cost[k])}</b></div>`).join('') || '<p class="soft">Kein Regelbruch in dieser Woche.</p>'}</div>${Object.keys(cost).length > 1 ? '<p class="soft small">Ein Trade kann mehrere Regeln brechen und zählt dann mehrfach.</p>' : ''}</section>
      ${rep ? '' : `<section class="card panel"><h2>Deine Regel für die nächste Woche</h2><p class="rule">${rule}</p></section>`}</div>${rep ? vReport(from, rep) : ''}</div>`;
  }

  // ── Einstellungen ──
  /** Gebuchte Abschlüsse gegen die Trades im Tagebuch, zum Vergleich mit Capital.com. Je Monat, weil sich so eine Abweichung finden lässt. */
  function control() {
    const c = K && K.control; if (!c) return '';
    const d = v => `<span class="${v < 0 ? 'neg' : v > 0 ? 'pos' : ''}">${sign(v, 2)}${nf(v, 2)} $</span>`;
    const bad = c.gap == null || Math.abs(c.gap) >= 1, all = c.bookings || [], months = {};
    const part = f => { const l = all.filter(b => f(b[0])), t = l.filter(b => !b[1]); return { n: `${closed().filter(x => f(x.exitTs)).length} (${t.length})`, sum: TB.sum(t.map(b => b[2])), full: TB.sum(l.map(b => b[2])) }; }, line = (l, p) => `<tr><th>${l}</th><td>${p.n}</td><td>${d(p.sum)}</td><td>${d(p.full)}</td></tr>`;
    for (const b of all) months[TB.dayOf(b[0]).slice(0, 7)] = 1;
    const roll = [['24 Stunden', 'd1'], ['7 Tage', 'd7'], ['30 Tage', 'd30'], ['90 Tage', 'd90'], ['Year to Date', 'ytd'], ['Alle', 'all']].map(([l, k]) => line(l, part(ts => ts > since(k))));
    const now = TB.dayOf(data.now), days = Array.from({ length: 10 }, (_, i) => TB.addDays(now, -i)).map(day => { const from = TB.zoned(day, 0, 0, TB.DUBAI); return line(`ab ${short(day)}`, part(ts => ts >= from)); });
    const table = r => `<table class="num"><thead><tr><th>Zeitraum</th><th>Trades (Abschlüsse)</th><th>Ergebnis</th><th>mit Kosten</th></tr></thead><tbody>${r.join('')}</tbody></table>`;
    return `<details class="metric control"><summary><span>Kontrolle mit Capital.com</span><b class="num">${bad ? 'Rest offen' : 'stimmt'}</b></summary><p>Dieselben Zeiträume wie bei Capital.com. „Mit Kosten“ enthält zusätzlich Finanzierung und Dividenden. In Klammern steht die Zahl der Abschlüsse, dort zählen Teilschließungen einzeln.</p>${table(roll)}${c.lost ? `<p>Ohne Trade im Tagebuch: ${pl(c.lost, 'Abschluss', 'Abschlüsse')}, ${d(c.lostSum)}. Der Betrag zählt in der Übersicht mit.</p>` : ''}${Math.abs(c.costLost) >= 0.01 ? `<p>Kosten ohne eindeutigen Trade: ${d(c.costLost)}. Auch sie zählen mit.</p>` : ''}${bad && c.gap != null ? `<p>Noch nicht erklärt: ${d(c.gap)}</p>` : ''}<p>Alles ab dem Beginn eines Tages bis jetzt. So siehst du, wo ein Zeitraum bei Capital.com wirklich anfängt:</p>${table(days)}<p>Nach Kalendermonat, Dubai-Zeit:</p>${table(Object.keys(months).sort().reverse().map(m => line(dfmt(m + '-01', { month: 'short', year: 'numeric' }), part(ts => TB.dayOf(ts).slice(0, 7) === m))))}</details>`;
  }
  /** Zugang zum Konto am iPhone, damit neue Trades auch ohne PC ankommen. */
  function vTrip() {
    if (!hosted || !Y.phone.pairing()) return '';
    const p = t => `<p class="soft">${t}</p>`, bad = t => (t ? `<p class="neg" role="alert">${esc(t)}</p>` : ''), head = '<section class="card abgleich" id="unterwegs"><h2>Unterwegs ohne PC</h2>', f = (id, l, type) => `<input type="${type}" id="${id}" aria-label="${l}" placeholder="${l}" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc((trip.typed || {})[id])}">`;
    if (!trip.login) return `${head}${p('Ist der PC aus, holt das iPhone neue Trades selbst bei Capital.com. Dafür braucht es einen eigenen API-Schlüssel:')}<ol class="soft"><li>Öffne capital.com in Safari und melde dich an. Klappt es dort nicht, geht es auch am PC.</li><li>Geh dort auf Einstellungen, dann „API integrations“, und erstelle einen neuen Schlüssel mit dem Namen „AXIOM iPhone“.</li><li>Vergib ein eigenes Kennwort. Kopiere den Schlüssel sofort, er wird nur einmal angezeigt.</li></ol>${f('capkey', 'API-Schlüssel', 'password')}${f('capuser', 'E-Mail-Adresse bei Capital.com', 'text')}${f('cappass', 'Kennwort des API-Schlüssels', 'password')}<div class="chips"><button type="button" class="btn" data-act="trip" ${trip.wait ? 'disabled' : ''}>${trip.wait ? 'Prüft den Zugang …' : 'Verbinden'}</button></div>${bad(trip.formError)}${p('Der Zugang bleibt auf diesem iPhone und wird nicht abgeglichen. Das Tagebuch liest nur, Aufträge sind gesperrt. Mit dem Schlüssel selbst könnte man aber handeln: Verlierst du das iPhone, lösch ihn bei Capital.com.')}</section>`;
    const at = pcStand && TB.unterwegs.news(pcStand);
    return `${head}${p(trip.busy ? `Holt neue Trades bei Capital.com${trip.progress ? `: ${esc(trip.progress)}` : ''} … Lass das Tagebuch so lange offen.` : at ? `Zuletzt selbst geholt: ${when(at)}.` : pcStand ? 'Bereit. Der Stand vom PC ist der neueste. Bleibt der PC aus, holt das iPhone neue Trades beim Öffnen selbst.' : 'Verbunden. Gleich das iPhone zuerst einmal mit dem PC ab, darauf baut es auf.')}${at && K && K.notes.length ? `<details class="metric"><summary><span>Was fehlt</span><b class="num">${K.notes.length}</b></summary><p>${K.notes.map(esc).join('<br>')}</p></details>` : ''}<div class="chips"><button type="button" class="btn" data-act="tripnow" ${trip.busy || !pcStand ? 'disabled' : ''}>Jetzt holen</button><button type="button" class="btn second" data-act="tripoff">${ui.sureTrip ? 'Zugang wirklich löschen?' : 'Zugang löschen'}</button></div>${bad(trip.error)}</section>`;
  }
  /** Meldungen bei geschlossener App, über den eigenen Dienst bei Cloudflare. */
  function vGuard() {
    if (!hosted || !Y.phone.pairing()) return '';
    const p = t => `<p class="soft">${t}</p>`, bad = t => (t ? `<p class="neg" role="alert">${esc(t)}</p>` : ''), btn = (a, l, second) => `<button type="button" class="btn ${second ? 'second' : ''}" data-act="${a}" ${guard.busy ? 'disabled' : ''}>${l}</button>`, s = guard.state, typed = guard.typed || {}, head = '<section class="card abgleich" id="dienst"><h2>Meldungen unterwegs</h2>';
    if (!guard.linked) return `${head}${p('Dein eigener Dienst im Internet prüft jede Minute deine offenen Trades. Er meldet dazu ungewöhnliche Bewegungen und vor großen Terminen auch ohne offenen Trade, selbst wenn das Tagebuch geschlossen und der PC aus ist. Auch die Knöpfe unter „Trade managen“ laufen am iPhone über ihn.')}<input type="text" id="gurl" aria-label="Adresse des Dienstes" placeholder="Adresse des Dienstes" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(typed.gurl)}"><input type="password" id="gpass" aria-label="Kennwort des Dienstes" placeholder="Kennwort des Dienstes" autocomplete="off" value="${esc(typed.gpass)}"><div class="chips">${btn('glink', guard.busy ? 'Verbindet …' : 'Verbinden')}</div>${bad(guard.formError)}</section>`;
    const lost = s && !s.here, old = s && s.ok && Date.now() - s.ok > 10 * TB.MIN;
    return `${head}${!s ? p(guard.busy ? 'Fragt den Dienst …' : 'Verbunden.') : s.missing.length ? `<p class="note">Bei Cloudflare fehlt noch: ${s.missing.map(esc).join(', ')}.</p>` : lost ? '<p class="note">Meldungen kommen auf diesem iPhone noch nicht an. Schalte sie ein.</p>' : s.error ? `<p class="note">${esc(s.error)}${s.ok ? ` Zuletzt geprüft: ${when(s.ok)}.` : ''}</p>` : old ? `<p class="note">Der Dienst hat seit ${when(s.ok)} nichts mehr geprüft.</p>` : p(s.ok ? `Läuft. Zuletzt geprüft: ${when(s.ok)}, ${pl(s.open.length, 'offener Trade', 'offene Trades')}.` : 'Eingeschaltet. Die erste Prüfung kommt in der nächsten Minute.')}
      ${s && !s.missing.length ? p(s.ki ? `Den Grund einer Bewegung sucht die KI. Diesen Monat verbraucht: ${n1(s.spent)} $ von ${nf(s.limit, 0)} $.` : 'Den Grund einer Bewegung sucht die KI erst, wenn du bei Cloudflare KI_SCHLUESSEL einträgst.') : ''}
      <div class="chips">${s && lost ? btn('gon', 'Meldungen einschalten') : s ? btn('gprobe', 'Probe schicken') : ''}${btn('glook', 'Neu prüfen', true)}${btn('goff', ui.sureGuard ? 'Wirklich trennen?' : 'Trennen', true)}</div>${guard.said ? `<p class="soft" role="status">${esc(guard.said)}</p>` : ''}${bad(guard.error)}</section>`;
  }
  // ── Verlustbremse, Tagesbremse und Teilgewinn im Dienst (dienst/bremse.mjs). Geschaltet wird am iPhone, die Grenzen kommen aus „Deine Regeln“ ──
  const brakeRules = () => { const { maxRisk, maxLoss, maxStops, maxTrades } = data.rules; return { maxRisk, maxLoss, maxStops, maxTrades }; };
  function vBrake() {
    const p = t => `<p class="soft">${t}</p>`, head = '<section class="card abgleich" id="bremse"><h2>Verluste begrenzen</h2>';
    if (host) return K ? `${head}${p('Verlustbremse und Tagesbremse schaltest du am iPhone. Änderst du hier eine Grenze, gilt sie für die Bremsen, sobald du das Tagebuch am iPhone geöffnet hast.')}</section>` : '';
    if (!hosted || !guard.linked || !K) return '';
    const s = guard.state, b = s && s.bremse, r = data.rules; if (!b) return `${head}${p(!s ? (guard.busy ? 'Fragt den Dienst …' : 'Der Dienst ist gerade nicht erreichbar.') : 'Dein Internetdienst kennt die Bremsen noch nicht. Er aktualisiert sich gerade.')}</section>`;
    const off = guard.busy ? 'disabled' : '', x = b.rules, sw = (k, l, v) => `<h3>${l}</h3><div class="seg wide" role="group" aria-label="${l}">${[['on', 'Ein'], ['off', 'Aus']].map(([o, n]) => `<button type="button" data-act="brake" data-k="${k}" data-v="${o}" aria-pressed="${(o === 'on') === v}" ${off}>${n}</button>`).join('')}</div>`;
    const old = x && ['maxRisk', 'maxLoss', 'maxStops'].some(k => x[k] !== r[k]) && (b.on || b.day), bad = t => (t ? `<p class="note">${esc(t)}</p>` : ''), ask = (sure, text, yes) => (ui.sureBrake === sure ? `<div class="turn"><p class="small">${text}</p><div class="chips"><button type="button" class="btn" data-act="brake" data-k="${sure.split('/')[0]}" data-v="${sure.split('/')[1]}" ${off}>${yes}</button><button type="button" class="link" data-act="brakeno">Abbrechen</button></div></div>` : '');
    const free = b.on && b.free.length ? `<p class="note">Ohne Bremse, weil vorher eröffnet: ${b.free.map(o => `${TB.market(o.idx)} ${o.dir === 'long' ? 'Long' : 'Short'}`).join(', ')}.</p>${ui.sureBrake === 'all/on' ? '' : `<div class="chips"><button type="button" class="btn second" data-act="brake" data-k="all" data-v="on" ${off}>Auch dafür einschalten</button></div>`}${ask('all/on', `Steht ein Trade schon ${usd(r.maxRisk)} im Minus, wird er sofort geschlossen.`, 'Einschalten')}` : '';
    return `${head}${s.on ? '' : '<p class="note">Meldungen kommen auf diesem iPhone nicht an. Die Bremse arbeitet trotzdem.</p>'}
      ${sw('on', 'Verlustbremse, echtes Konto', b.on)}${ask('on/on', `Ab jetzt schließt der Dienst jeden neuen Trade in deinem echten Konto, der ${usd(r.maxRisk)} im Minus steht, ohne noch einmal zu fragen.`, 'Einschalten')}${p(`Bei ${usd(r.maxRisk)} Verlust wird der Trade geschlossen. Geprüft wird alle 15 Sekunden, bei schnellen Sprüngen kann es mehr werden.`)}
      ${b.on ? `<h3>Wenn ein Stop fehlt</h3><div class="seg wide" role="group" aria-label="Wenn ein Stop fehlt">${[['on', 'Setzen'], ['off', 'Nur melden']].map(([o, n]) => `<button type="button" data-act="brake" data-k="stop" data-v="${o}" aria-pressed="${(o === 'on') === b.stop}" ${off}>${n}</button>`).join('')}</div>${p(`Zwei Minuten nach dem Einstieg. Gesetzt wird er dort, wo der Trade ${usd(r.maxRisk)} verliert.`)}` : ''}${free}${bad(b.error)}
      ${sw('day', 'Tagesbremse, echtes Konto', b.day)}${p(`Nur eine Meldung: bei ${pl(r.maxStops, 'Stop-Loss', 'Stop-Losses')} oder ${usd(r.maxLoss)} Tagesverlust, und bei jedem Trade danach.`)}${bad(b.dayError)}
      ${b.real ? `<h3>Am Teilziel, echtes Konto</h3><div class="seg wide" role="group" aria-label="Am Teilziel, echtes Konto">${[['off', 'Aus'], ['be', 'Break-Even'], ['half', 'Hälfte + BE']].map(([o, n]) => `<button type="button" data-act="brake" data-k="real" data-v="${o}" aria-pressed="${b.real === o}" ${off}>${n}</button>`).join('')}</div>${ask('real/be', 'Ab jetzt setzt der Dienst bei neuen Trades in deinem echten Konto am Teilziel den Stop auf den Einstieg, ohne noch einmal zu fragen.', 'Einschalten')}${ask('real/half', 'Ab jetzt schließt der Dienst bei neuen Trades in deinem echten Konto am Teilziel die Hälfte und setzt den Rest auf Break-Even, ohne noch einmal zu fragen.', 'Einschalten')}${p(`„Break-Even“ zieht nur den Stop nach, „Hälfte + BE“ schließt vorher die Hälfte. Der Stop liegt dann so weit im Gewinn, dass am ganzen Trade etwa ${L.PAD} $ und die Nachtkosten gedeckt sind. Es gilt das Teilziel am Trade${goalPct() < 50 ? ', ohne eigenen Kurs beim 1-fachen Risiko' : ''}.`)}${b.real !== 'off' && b.realFree.length ? `<p class="note">Nicht dabei, weil vorher eröffnet: ${b.realFree.map(o => `${TB.market(o.idx)} ${o.dir === 'long' ? 'Long' : 'Short'}`).join(', ')}.</p>${ui.sureBrake === 'realAll/on' ? '' : `<div class="chips"><button type="button" class="btn second" data-act="brake" data-k="realAll" data-v="on" ${off}>Auch dafür einschalten</button></div>`}${ask('realAll/on', 'Ist ein Trade schon an seinem Teilziel, passiert es sofort.', 'Einschalten')}` : ''}${bad(b.realError)}` : ''}
      ${b.put === undefined ? '' : `${sw('put', 'Stop aus dem Vorschlag, echtes Konto', b.put)}${ask('put/on', 'Ab jetzt setzt der Dienst bei neuen Trades in deinem echten Konto einen fehlenden Stop, ohne noch einmal zu fragen.', 'Einschalten')}${p(`Fehlt zwei Minuten nach dem Einstieg der Stop, kommt er an die Stelle aus dem Vorschlag, mit höchstens ${usd(r.maxRisk)} Risiko. Gerechnet wird als Daytrade. Für einen Swing tippst du am Trade in den ersten zwei Minuten auf „Swing“. Eigene Stops bleiben.`)}${bad(b.putError)}`}
      ${b.aim === undefined ? '' : `${sw('aim', 'Ziel setzen, echtes Konto', b.aim)}${ask('aim/on', 'Ab jetzt setzt der Dienst bei neuen Trades in deinem echten Konto ein fehlendes Ziel, ohne noch einmal zu fragen.', 'Einschalten')}${p(`Fehlt zwei Minuten nach dem Einstieg das Ziel, kommt es zum 2-fachen Risiko. Dafür braucht der Trade einen Stop. Eigene Ziele bleiben.${goalPct() >= 200 ? ' Dein Teilziel liegt an derselben Stelle: Dort schließt dann der ganze Trade.' : ''}`)}${b.aim && b.split !== undefined && goalPct() < 200 ? `<h3>Ziele bei mehreren Positionen</h3><div class="seg wide" role="group" aria-label="Ziele bei mehreren Positionen">${[['on', 'Gestaffelt'], ['off', 'Alle gleich']].map(([o, n]) => `<button type="button" data-act="brake" data-k="split" data-v="${o}" aria-pressed="${(o === 'on') === b.split}" ${off}>${n}</button>`).join('')}</div>${p(b.split ? `Die erste Position schließt am Teilziel${goalPct() < 50 || goalPct() === 100 ? ', dem 1-fachen Risiko' : ''}, die zweite beim 2-fachen, die dritte beim 3-fachen. Kommt vorher eine Position dazu, werden die Ziele neu verteilt. Nach dem ersten Ziel kommt der Stop vom Rest auf Break-Even, mit Puffer und Nachtkosten.${b.real === 'half' ? ' „Hälfte + BE“ schließt bei diesen Trades nichts zusätzlich.' : ''}` : 'Alle Ziele liegen beim 2-fachen Risiko.')}` : ''}${bad(b.aimError)}`}
      ${sw('auto', 'Teilgewinn, nur Demokonto', b.auto)}${p('Am Teilziel wird die Hälfte geschlossen und der Rest auf Break-Even gesetzt. Gilt für Trades, die du im Demokonto selbst eröffnest, nicht für den Gold-Bot. Bei nur einer Position wird nur der Stop nachgezogen.')}${bad(b.demoError)}
      ${old ? `<p class="note">Der Dienst rechnet noch mit ${usd(x.maxRisk)} pro Trade, ${usd(x.maxLoss)} am Tag und ${pl(x.maxStops, 'Stop-Loss', 'Stop-Losses')}. Die neuen Grenzen gehen gleich hinüber.</p>` : ''}
      ${b.log.length ? `<details class="metric"><summary><span>Was die Bremsen getan haben</span><b class="num">${b.log.length}</b></summary>${b.log.map(m => `<p><b>${esc(m.title)}</b><br>${when(m.ts)}. ${esc(m.text)}</p>`).join('')}</details>` : ''}${guard.error ? `<p class="neg" role="alert">${esc(guard.error)}</p>` : ''}</section>`;
  }
  /** Zugang zum Konto, nur im Windows-Programm. Die Eingaben gehen direkt an das Programm und werden hier nirgends gespeichert. */
  function vKonto() {
    if (!host) return '';
    const p = t => `<p class="soft">${t}</p>`, bad = t => (t ? `<p class="neg" role="alert">${esc(t)}</p>` : ''), f = (id, l, type) => `<input type="${type}" id="${id}" aria-label="${l}" placeholder="${l}" autocomplete="off" spellcheck="false">`;
    if (!acct.login) return `<section class="card abgleich"><h2>Capital.com</h2>${p('Hier hinterlegst du den API-Schlüssel deines Kontos. Er liegt nur in der Windows-Anmeldeinformationsverwaltung auf diesem PC. Das Tagebuch liest und führt an offenen Trades nur aus, was du bestätigst. Trades eröffnen ist im Programm gesperrt.')}${f('capkey', 'API-Schlüssel', 'password')}${f('capuser', 'E-Mail-Adresse bei Capital.com', 'text')}${f('cappass', 'Kennwort des API-Schlüssels', 'password')}<div class="chips"><button type="button" class="btn" data-act="capital" ${acct.wait ? 'disabled' : ''}>${acct.wait ? 'Prüft den Zugang …' : 'Verbinden'}</button></div>${bad(acct.formError)}</section>`;
    const n = K ? data.trades.length : 0, off = K && K.account.currency && K.account.currency !== 'USD';
    return `<section class="card abgleich"><h2>Capital.com</h2>${p(acct.progress ? `Lädt noch: ${esc(acct.progress)}` : K ? `Verbunden. ${pl(n, 'Trade', 'Trades')} ${K.control && K.control.from ? `seit ${dfmt(TB.dayOf(K.control.from), { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}, ${stand()}.` : 'Verbunden. Die ersten Daten werden geladen …')}${off ? `<p class="note">Dieses Konto läuft in ${esc(K.account.currency)}. Beträge tragen trotzdem ein $, deine Limits passen dann nicht.</p>` : ''}${control()}${K && K.notes.length ? `<details class="metric"><summary><span>Was fehlt</span><b class="num">${K.notes.length}</b></summary><p>${K.notes.map(esc).join('<br>')}</p></details>` : ''}<div class="chips">${acct.error ? '<button type="button" class="btn" data-act="capitalretry">Noch einmal</button>' : ''}${K ? '<button type="button" class="btn second" data-act="report">Prüfbericht speichern</button><button type="button" class="btn second" data-act="prices">Kurse zum Vergleich speichern</button>' : ''}<button type="button" class="btn second" data-act="capitaloff">${ui.sureOff ? 'Zugang wirklich löschen?' : 'Zugang löschen'}</button></div>${bad(acct.error)}</section>`;
  }
  /** Zugang zur KI. Am PC geht der Schlüssel direkt an das Programm und wird hier nirgends gespeichert, das iPhone hat einen eigenen. */
  function vKi() {
    if (ki.limit == null) return '';
    const p = t => `<p class="soft">${t}</p>`, bad = t => (t ? `<p class="neg" role="alert">${esc(t)}</p>` : ''), cash = `Diesen Monat ${host ? 'am PC' : 'am iPhone'} verbraucht: ${n1(ki.spent)} $ von ${nf(ki.limit, 0)} $.`, split = ' Deine 50 $ im Monat sind geteilt: 35 $ für den PC, 10 $ für das iPhone, 5 $ für die Meldungen unterwegs.';
    if (!ki.login) return `<section class="card abgleich" id="ki"><h2>KI-Assistent</h2>${p('Hier hinterlegst du deinen Schlüssel von Anthropic. ' + (host ? 'Er liegt nur in der Windows-Anmeldeinformationsverwaltung auf diesem PC.' : 'Leg dafür am besten einen eigenen an, dann kannst du ihn einzeln sperren, falls du das iPhone verlierst. Er liegt nur auf diesem iPhone und wird nicht abgeglichen.') + ' Die KI bekommt eine Zusammenfassung deiner Trades in Zahlen, deine Grenzen, Notizen und Schlagworte, nie deine Zugänge oder deinen Kontostand. Handeln kann sie nicht.')}<input type="password" id="kikey" aria-label="Schlüssel von Anthropic" placeholder="Schlüssel von Anthropic" autocomplete="off" spellcheck="false"><div class="chips"><button type="button" class="btn" data-act="ki" ${ki.wait ? 'disabled' : ''}>${ki.wait ? 'Prüft den Schlüssel …' : 'Verbinden'}</button></div>${p(`Bei ${nf(ki.limit, 0)} $ im Monat ist Schluss, das prüft das Tagebuch vor jeder Anfrage.${split}`)}${bad(ki.formError)}</section>`;
    return `<section class="card abgleich" id="ki"><h2>KI-Assistent</h2>${p(`Verbunden. ${cash}`)}${p('Gezählt wird, was dieses Tagebuch verbraucht. Den genauen Betrag zeigt dir Anthropic.' + split)}<div class="chips"><button type="button" class="btn second" data-act="kioff">${ui.sureKi ? 'Schlüssel wirklich löschen?' : 'Schlüssel löschen'}</button></div>${bad(ki.error)}</section>`;
  }
  /** Natürliche Stimme zum Vorlesen, am PC und am iPhone mit je einem eigenen Schlüssel. */
  function vVoice() {
    if (vox.limit == null) return '';
    const p = t => `<p class="soft">${t}</p>`, bad = t => (t ? `<p class="neg" role="alert">${esc(t)}</p>` : ''), head = '<section class="card abgleich" id="stimme"><h2>Natürliche Stimme</h2>', l = vox.list || [];
    if (!vox.login) return `${head}${p(`Zum Vorlesen mit einer natürlichen Stimme brauchst du ein Konto bei ElevenLabs und einen Schlüssel mit den Rechten „Text to Speech“ und „Voices“ zum Lesen. Er liegt nur auf diesem ${host ? 'PC' : 'iPhone'}. ElevenLabs bekommt den Text, der vorgelesen wird, also auch Beträge und Aussagen über deine Trades, sonst nichts. Ohne Schlüssel liest die einfache Stimme des Geräts.`)}<input type="password" id="voicekey" aria-label="Schlüssel von ElevenLabs" placeholder="Schlüssel von ElevenLabs" autocomplete="off" spellcheck="false"><div class="chips"><button type="button" class="btn" data-act="voice" ${vox.wait ? 'disabled' : ''}>${vox.wait ? 'Prüft den Schlüssel …' : 'Verbinden'}</button></div>${bad(vox.formError)}</section>`;
    const n = Math.ceil(vox.used / 1000);
    return `${head}${l.length ? `<div class="chips">${l.map(v => `<button type="button" class="pick" data-act="voicepick" data-v="${esc(v.id)}" aria-pressed="${v.id === vox.id}">${esc(v.name)}</button>`).join('')}</div>` : ''}${l.some(v => v.de) ? '' : `<p class="note">In deinem Konto ist noch keine deutsche Stimme${l.length ? ' erkennbar' : ''}. Entwirf bei ElevenLabs eine oder füge eine hinzu und lade hier neu.${l.length ? ' Du kannst auch eine der Stimmen oben wählen.' : ''}</p>`}
      <div class="chips" style="margin-top:12px">${natural() ? ear('probe', 'Probe hören', false) : ''}<button type="button" class="btn second" data-act="voicelist" ${vox.wait ? 'disabled' : ''}>${vox.wait ? 'Lädt …' : 'Stimmen neu laden'}</button><button type="button" class="btn second" data-act="voiceoff">${ui.sureVoice ? 'Schlüssel wirklich löschen?' : 'Schlüssel löschen'}</button></div>${p(`Diesen Monat hier ${vox.used ? `etwa ${pl(n, 'Minute', 'Minuten')}` : 'noch nichts'} vorgelesen, bei ${Math.round(vox.limit / 1000)} Minuten ist Schluss. Dein Guthaben bei ElevenLabs kann früher leer sein. Was du noch einmal anhörst, kostet nichts.`)}${bad(vox.formError)}${earError()}</section>`;
  }
  /** Start mit Windows. Nur im Windows-Programm, das den Schalter kennt. */
  function vBack() {
    if (!host || window.TB_HOST.autostart == null) return '';
    return `<section class="card"><h2>Im Hintergrund</h2>${seg('autostart', [['on', 'Mit Windows starten'], ['off', 'Nur von Hand']], window.TB_HOST.autostart ? 'on' : 'off', true)}<p class="soft small" style="margin-top:10px">Schließt du das Fenster, läuft das Tagebuch weiter und warnt dich. Ganz beenden kannst du es unten rechts neben der Uhr: Rechtsklick auf das Symbol, dann „Beenden“. Im Ruhezustand des PCs kommen keine Warnungen.</p></section>`;
  }
  function vMore() {
    const r = data.rules, f = (k, l, h) => `<label class="f"><span>${l}<br><span class="soft small">${h}</span></span><input type="number" inputmode="numeric" min="1" id="r-${k}" data-rule="${k}" value="${r[k]}"></label>`;
    return `<div class="top"><div class="huge name" style="margin:0">Einstellungen</div></div><div class="body"><div class="two"><div class="col">
      <section class="card"><h2>Ansicht</h2>${seg('look', [['light', 'Hell'], ['dark', 'Dunkel'], ['auto', 'Automatisch']], look, true)}<p class="soft small" style="margin-top:10px">PC und iPhone merken sich ihre Wahl getrennt.</p></section>
      ${vBack()}${vKonto()}${host ? vKi() + vValues() + vVoice() : ''}${K || pending() ? '' : `<section class="card"><h2>Beispielsituation</h2><div class="chips">${Object.entries(S.SCENES).map(([k, v]) => `<button type="button" class="pick" data-act="scene" data-v="${k}" aria-pressed="${k === user.scene}">${v.label}</button>`).join('')}</div><p class="soft small" style="margin-top:10px">Zum Ausprobieren: So reagieren „Heute“ und der Check in jeder Lage. Alle Kurse und Trades sind erfunden.</p></section>`}${vLink()}${vTrip()}${vGuard()}${vBrake()}${host ? '' : '<section class="card abgleich"><h2>Gold-Bot</h2><p class="soft">Handelt eine feste Regel von selbst, nur im Demokonto.</p><div class="chips"><a class="btn second link" href="#bot">Zum Bot</a></div></section>'}${vDemo()}${!host && K ? vKi() + vValues() + vVoice() : ''}</div>
      <section class="card"><h2>Deine Regeln</h2><div class="rows">${f('maxTrades', 'Trades pro Tag', 'höchstens')}${f('maxLoss', 'Tagesverlust in $', 'danach ist Schluss')}${f('maxStops', 'Stop-Losses pro Tag', 'danach ist Schluss')}${f('maxRisk', 'Risiko pro Trade in $', 'höchstens')}</div><h2 style="margin-top:20px">Erinnerung am Teilziel</h2>${seg('goal', [[1, 'Aus'], [100, '1-fach'], [150, '1,5-fach'], [200, '2-fach']], goalPct(), true)}<p class="soft small" style="margin-top:10px">Du bekommst eine Meldung, sobald der Gewinn so viel mal so groß ist wie dein erstes Risiko, und bei 1-fach und 1,5-fach noch eine beim Doppelten. Am offenen Trade kannst du stattdessen einen eigenen Kurs eintragen.</p></section></div>
      <div class="chips">${host ? '<button class="btn second" data-act="csv">Trades als CSV speichern</button><button class="btn second" data-act="backups">Sicherungen öffnen</button>' : ''}<button class="btn second" data-act="reset">${ui.sure ? (ready() ? 'Wirklich auf PC und iPhone zurücksetzen?' : 'Wirklich alles zurücksetzen?') : 'Meine Eingaben zurücksetzen'}</button></div>${LOGO('narrow')}<p class="soft small" style="padding:0 4px">AXIOM, Version ${TB.VERSION}</p></div>`;
  }

  // ── Check vor dem Trade ──
  let ck = null, opener = null;
  const unanswered = () => ({ breakout: null, trend: null, zone: null, level: null, sweep: null, retest: null, neck: null, shoulder: null, confirm: null, stop: null, form: null });
  const AT = { support: 'am Support', resistance: 'an der Resistance' };
  const WHY = {
    range: () => `Die Asia-Range läuft noch bis ${hm(TB.asiaRange(today).end)} Uhr.`, breakout: () => 'Der Ausbruch ist noch nicht da.', stop: () => 'Der Stop steht noch nicht.', session: () => `Außerhalb der Handelszeit, ${sessionLine(data.now, ck.idx)[1]}.`,
    level: () => `Der Kurs ist nicht ${AT[ck.setup]}.`, sweep: () => 'Es gab keinen Fehlausbruch.', retest: () => 'Das Level hat noch nicht gehalten.', shoulder: () => 'Die rechte Schulter steht noch nicht.', neck: () => 'Die Nackenlinie ist noch nicht gebrochen.',
    trend: () => 'Der Trend passt nicht zu deiner Richtung.', zone: () => 'Der Kurs ist nicht in einer Zone.', confirm: () => 'Die Bestätigung fehlt noch.', risk: () => `Mehr als ${usd(data.rules.maxRisk)} Risiko.`,
    budget: () => `Heute sind nur noch ${usd(data.state.budget)} Risiko frei.`, 'limit-stop': () => `Du hattest heute schon ${pl(data.state.stops, 'Stop-Loss', 'Stop-Losses')}.`, 'limit-loss': () => 'Dein Verlustlimit ist erreicht.', 'limit-count': () => `Du hattest heute schon ${data.state.count} Trades.`,
  };
  /** Hinweise aus Videos, die er übernommen hat. Ohne feine Kurse, also meist am iPhone, wird aus dem Hinweis eine Frage. */
  function sheetHints() {
    const list = adopted(); if (!list.length) return [];
    const [idx, ts, salt] = nowArgs(ck.idx), m = lageNow(idx), z = m && m.last && zones(idx, ts, salt), e = z ? TB.zonen.entry(z, ck.dir, m.last.c) : {};
    return WI.hints(list, idx, { dir: ck.dir, now: data.now, stops: data.state.stops, trend: m && m.h1 && m.h4 ? { h1: m.h1.trend, h4: m.h4.trend } : null, zone: e.zone, spot: e.spot });
  }
  function sheet() {
    const el = $('#sheet'), top = el.scrollTop, st = data.state, rg = TB.asiaRange(today), res = TB.check(ck, { now: data.now, day: today, rules: data.rules, state: st, syncedTs: data.synced });
    const kind = ck.setup, early = kind === 'pattern' && TB.early(ck.form), long = ck.dir === 'long', timed = TB.TIMED.includes(kind), m = timed || kind === 'pattern' ? lageNow(ck.idx) : null, L = f => (m ? old + f() : 'keine Kurse vorhanden'), sp = spreadOf(ck.idx), old = res.stale ? 'Alter Stand: ' : '';
    const pick = (k, v, l) => `<button type="button" class="pick" data-act="ck" data-k="${k}" data-v="${v}" aria-pressed="${String(ck[k]) === String(v)}">${l}</button>`;
    const mark = s => `<span class="dot ${s}" role="img" aria-label="${{ ok: 'erfüllt', no: 'nicht erfüllt', open: 'offen', warn: 'ungeprüft', off: 'trifft nicht zu' }[s]}">${{ ok: IC.check, no: IC.x, open: '', warn: '?', off: '–' }[s]}</span>`, stat = k => res.no.includes(k) ? 'no' : res.hints.includes(k) ? 'off' : res.open.includes(k) || res.todo.includes(k) ? 'open' : 'ok';
    const lim = st.stopReason ? 'no' : res.stale || st.unknown ? 'warn' : 'ok', rk = res.no.some(x => x === 'risk' || x === 'budget') ? 'no' : stat('risk');
    const V = { no: ['no', 'Nicht handeln'], open: ['', `Noch ${pl(res.open.length, 'Antwort', 'Antworten')} offen`], unchecked: ['', 'Limit nicht geprüft'], ok: ['ok', 'Limit ist frei'] }[res.verdict];
    const why = res.verdict === 'no' ? res.no.map(k => WHY[k]()).join(' ') : res.verdict === 'unchecked' ? !res.stale ? 'Bei einem heutigen Trade fehlt der Stop oder das Ergebnis. Prüfe dein Limit selbst, bevor du handelst.' : `Der letzte Stand ist von ${TB.dayOf(data.synced) === today ? 'heute' : K ? short(TB.dayOf(data.synced)) : 'gestern'}, ${hm(data.synced)} Uhr. Zähl deine heutigen Trades selbst nach, bevor du handelst.` : res.verdict === 'ok' ? `Trade ${st.count + 1} von ${data.rules.maxTrades}, Risiko ${usd(ck.risk)}.` : `Es ${res.open.length > 1 ? 'fehlen' : 'fehlt'} noch: ${res.open.map(k => ({ risk: 'dein Risiko', place: 'wo du bist' }[k])).join(' und ')}.`;
    const seenToo = res.hints.length ? `<div class="w">Zum Einstieg notiert: ${res.hints.map(k => WHY[k]()).join(' ')}</div>` : '';
    const q = (st, t, sub, right) => `<div class="q">${mark(st)}<div class="t">${t}<span class="soft">${sub}</span></div>${right || ''}</div>`, two = (k, ...l) => `<div class="yes">${l.map(([v, t]) => pick(k, v, t)).join('')}</div>`, yn = k => two(k, [true, 'Ja'], [false, 'Nein']);
    const when = ts => `${TB.dayOf(ts) === today ? 'heute' : short(TB.dayOf(ts))} ${hm(ts)} Uhr`, ask = (k, t, sub) => q(stat(k), t, sub, yn(k));
    const seen = (e, none) => L(() => (e() && e().dir === ck.dir ? `Zuletzt ${e().name || TB.lage.FORMS[e().form]} bei ${p0(e().v ?? e().line, ck.idx)}, ${when(e().ts)}` : none));
    const far = sp ? `Mindestens ${p0(sp / TB.lage.RULE.maxCost, ck.idx)} Punkte weg, Ziel doppelt so weit` : 'Ziel doppelt so weit';
    const Q = {
      breakout: () => ask('breakout', 'Ausbruch da?', `5-Minuten-Kerze schließt ${long ? 'über dem Hoch' : 'unter dem Tief'} der Range`),
      trend: () => ask('trend', `Trend ${WAY[ck.dir]}?`, L(() => trendLine(m).join(', '))),
      zone: () => ask('zone', `Kurs in der ${TB.ENTRIES[kind]}?`, L(() => zoneText(TB.lage.nearest(m, kind === 'buyzone' ? 'long' : 'short'), ck.idx))),
      level: () => ask('level', `Kurs ${AT[kind]}?`, 'Ein Bereich, an dem der Kurs schon gedreht hat'),
      sweep: () => ask('sweep', `${long ? 'Tief' : 'Hoch'} kurz durchstochen?`, seen(() => m.sweep, 'Asia, London oder Vortag. Schlusskurs wieder davor')),
      retest: () => ask('retest', 'Level gebrochen und gehalten?', seen(() => m.retest, 'Durchbruch mit Schlusskurs, dann zurück ans Level')),
      form: () => `<div class="q"><span></span><div class="t" style="grid-column:2/4">Welches Muster?${kinds(formsOf(ck.dir), 'data-act="ck" data-k="form"', ck.form)}</div></div>`,
      neck: () => ask('neck', 'Nackenlinie gebrochen?', seen(() => m.pattern, `5-Minuten-Kerze schließt ${long ? 'darüber' : 'darunter'}`)),
      shoulder: () => ask('shoulder', 'Rechte Schulter steht?', seen(() => m.early, `Sie liegt ${long ? 'höher' : 'tiefer'} als der Kopf`)),
      confirm: () => ask('confirm', early ? `Dreht ${WAY[ck.dir]}?` : kind === 'retest' ? `Dreht wieder ${WAY[ck.dir]}?` : 'Wende bestätigt?', early ? `5-Minuten-Kerze schließt ${long ? 'über' : 'unter'} allen Kursen seit der Schulter` : kind === 'retest' ? `5-Minuten-Kerze schließt ${long ? 'über dem letzten Hoch' : 'unter dem letzten Tief'}` : `Schlusskurs auf 5 Minuten. ${L(() => (m.turn ? `Letzte Wende ${WAY[m.turn.dir]}, ${when(m.turn.ts)}` : 'Noch keine Wende'))}`),
      stop: () => ask('stop', { buyzone: 'Stop hinter der Zone?', sellzone: 'Stop hinter der Zone?', support: 'Stop hinter dem Support?', resistance: 'Stop hinter der Resistance?', sweep: 'Stop hinter der Spitze?', retest: 'Stop hinter dem Level?', pattern: `Stop ${long ? 'unter dem letzten Tief' : 'über dem letzten Hoch'}?` }[kind] || 'Stop festgelegt?', kind === 'break' ? 'Vor dem Einstieg' : far),
    };
    // Weite und Größe schon vor dem Einstieg: Danach steht die Größe fest und der passende Stop kostet womöglich zu viel
    const mk = ck.hold ? lageNow(ck.idx) : null, v = mk && mk.last ? suggest(ck.idx, ck.dir, mk.last.c + (long ? sp || 0 : 0), nowArgs(ck.idx)[1], ck.hold, nowArgs(ck.idx)[2]) : null, far2 = v && Math.abs(v.stop.level - mk.last.c - (long ? sp || 0 : 0)), fk = v && VS.factor({ idx: ck.idx, legs: [] }, data.trades);
    const width = !ck.hold ? 'Dann siehst du Stop-Abstand und passende Größe' : !v ? 'Dafür fehlen gerade die Kurse' : `${old}Stop etwa ${p0(far2, ck.idx)} Punkte weg, Ziele ${v.goals.map(g => p0(Math.abs(g.level - mk.last.c), ck.idx)).join(' und ')}. ${!fk ? '' : ck.risk > 0 ? `Bei ${usd(ck.risk)} Risiko höchstens ${size(most(ck.risk / far2 / fk))} Kontrakte` : 'Mit deinem Risiko unten kommt die Größe dazu'}`;
    const tips = sheetHints().map(h => `<div class="tip"><b>${esc(h.text)}</b><span class="soft small">${h.open ? 'Hier fehlen gerade die Kurse dafür, schau selbst nach.' : old}${h.from ? ` Aus „${esc(h.from)}“.` : ''}</span></div>`).join('');
    el.innerHTML = `<div class="in" role="dialog" aria-modal="true" aria-labelledby="ckh"><div class="head"><h1 id="ckh">Check vor dem Trade</h1><button class="x" data-act="close" aria-label="Schließen">${IC.x}</button></div>
      <div class="sel">${seg('ckidx', IDXS.map(i => [i, TB.market(i)]), ck.idx, true)}${seg('ckdir', [['long', 'Long'], ['short', 'Short']], ck.dir, true)}</div>
      <p class="soft small" style="margin:0 0 8px">Einstiegsart und Fragen dazu sind freiwillig. Sie werden für die spätere Auswertung gespeichert.</p>${kinds(TB.entries(), 'data-act="cksetup"', kind)}
      ${timed ? q(stat('session'), 'Handelszeit', shut(m) ? 'Dieser Markt ist gerade zu' : sessionLine(data.now, ck.idx).join(', ')) : kind !== 'break' ? '' : q(stat('range'), 'Range abgeschlossen', `${hm(rg.start)} bis ${hm(rg.end)} Uhr in Dubai`)}
      ${q(lim, 'Tageslimit frei', st.stopReason ? LIMIT[st.stopReason] : `${st.count} von ${data.rules.maxTrades} Trades, noch ${usd(st.budget)} riskierbar`)}
      ${kind === 'pattern' ? Q.form() : ''}${TB.asks(kind, ck.form).map(k => Q[k]()).join('')}${tips}
      ${q(ck.hold ? 'ok' : 'off', 'Wie ist er gedacht?', width, two('hold', ['day', 'Daytrade'], ['swing', 'Swing']))}
      ${q(stat('place'), 'Wo bist du?', 'Wird nur vermerkt', two('place', ['desk', 'Desk'], ['away', 'Unterwegs'], ['phone', 'iPhone']))}
      <div class="q" style="border:0">${mark(rk)}<div class="t" style="grid-column:2/4">Wie viel riskierst du?</div><div class="wide">${[500, 1000, 1500, 2000].map(v => pick('risk', v, nf(v, 0))).join('')}<input type="number" inputmode="numeric" min="1" id="ckrisk" aria-label="Eigener Betrag in Dollar" placeholder="Betrag" value="${[500, 1000, 1500, 2000].includes(ck.risk) ? '' : ck.risk || ''}"></div></div>
      <div class="foot ${V[0]}"><div role="status"><div class="v">${V[1]}</div><div class="w">${why}</div>${seenToo}</div><div class="pair"><button class="btn ${res.verdict === 'ok' ? 'second' : ''}" data-act="done" data-v="skipped">Ausgelassen</button><button class="btn ${res.verdict === 'ok' ? '' : 'second'}" data-act="done" data-v="opened" ${ck.risk > 0 ? '' : 'disabled'}>${res.verdict === 'ok' ? 'Trade eröffnet' : 'Trotzdem eröffnet'}</button></div></div></div>`;
    el.hidden = false; el.scrollTop = top; $('#app').inert = true; ck.verdict = res.verdict; ck.why = res.no; ck.hints = res.hints;
  }
  function closeSheet() { $('#sheet').hidden = true; $('#app').inert = false; ck = null; const b = $('.fab'); if (opener && b) b.focus(); }

  // ── Zeichnen ──
  function draw(focus) {
    C.dropPrice(); C.hideTip();
    const [r, id] = route(), cur = r === 'trade' ? 'trades' : r;
    $('#strip').innerHTML = `<img src="icons/axiom-kopf.svg" alt="AXIOM"><div class="linkline">${headline()}</div>`;
    $('#nav').innerHTML = `<div class="logo brand"><picture><source srcset="icons/axiom-quer.svg" media="(max-height:699px)"><img src="icons/axiom-hoch.svg" alt="AXIOM – Trading Journal"></picture></div><button class="fab" data-act="check" ${pending() ? 'disabled' : ''}>${IC.check}<span>Check vor dem Trade</span></button><div class="tabs">${NAV.map(([k, l]) => `<a href="#${k}" ${k === cur ? 'aria-current="page"' : ''}${k === 'assistent' && cur === 'wissen' ? 'class="near"' : ''}>${IC[k]}<span>${l}</span></a>`).join('')}</div><div class="state">${pending() ? 'Dein Konto bei Capital.com<br><span id="stamp">wird geladen</span>' : `${K ? 'Dein Konto bei Capital.com' : 'Beispieldaten, frei erfunden'}<br><span id="stamp">${stand()}</span>`}</div>`;
    const unfolded = focus ? [] : $$('#view details[open] summary span').map(x => x.textContent); // Aufgeklapptes bleibt beim Auffrischen offen
    const v = $('#view'); v.className = focus ? 'enter' : '';
    v.innerHTML = pending() && r !== 'mehr' ? vPending() : { heute: vToday, uebersicht: vOverview, trades: vTrades, trade: vTrade, auswertung: vAnalysis, assistent: () => vInsight(kiParts(r)), wissen: () => vKnow(kiParts(r)), bot: x => (x ? vBotTrade(x) : vBot()), mehr: vMore }[r](id);
    for (const d of $$('#view details')) if (unfolded.includes(d.querySelector('summary span').textContent)) d.open = true;
    if (r !== 'mehr' && r !== 'trade') v.querySelector('.top').insertAdjacentHTML('beforeend', `<a class="gear" href="#mehr" aria-label="Einstellungen">${IC.mehr}</a>`);
    for (const b of $$('#view [data-act=toneplay]')) if (!tones2.has(b.dataset.v)) wantNote(b.dataset.v);
    if (r !== 'mehr') { const t = trouble(); if (t) v.querySelector('.body')?.insertAdjacentHTML('afterbegin', t); }
    showNew(); graphs(r, id);
    if (focus) { scrollTo(0, 0); v.focus({ preventScroll: true }); }
  }
  /** Rechts in der Kopfzeile am iPhone: von wann der Stand ist, wie in NEXUS. Grün heißt frisch, rot veraltet. Ein Tipp führt zur Verbindung. */
  function headline() {
    const off = hosted && (!Y.phone.pairing() || !Y.phone.signedIn()), wait = pending(), old = data.now - data.synced > data.rules.staleMin * TB.MIN, d = TB.dayOf(data.synced);
    const t = off ? 'Mit dem PC verbinden' : wait ? 'Warte auf den PC' : `Stand ${K && (host || K.unterwegs) ? 'vom Konto' : 'vom PC'}: ${d === today ? '' : `${short(d)}, `}${hm(data.synced)}${old ? ', veraltet' : ''}`;
    return `<a href="#mehr" class="${off || wait ? '' : old ? 'old' : 'good'}">${t}</a>`;
  }
  const stamp = () => { const s = $('#stamp'), l = $('#strip .linkline'), h = l && headline(); if (s && !pending()) s.textContent = stand(); if (l && l.innerHTML !== h) l.innerHTML = h; };
  function graphs(r, id) {
    if ($('#day')) C.dayChart($('#day'), today, data.now, data.trades.filter(t => TB.dayOf(t.entryTs) === today && t.net != null).map(t => ({ ts: t.entryTs, v: t.net, label: sign(t.net, 0) + nf(t.net, 0) })));
    if ($('#eq')) {
      // Kurze Zeiträume Trade für Trade, längere Tag für Tag
      const p = ui.period, fine = p === 'd1' || p === 'd7', items = [...inPeriod(p).map(t => ({ ts: t.exitTs, v: t.net || 0 })), ...[...flowsIn(p), ...restIn(p)].map(f => ({ ts: f.ts, v: f.amount }))].sort((a, b) => a.ts - b.ts);
      const label = ts => (p === 'd1' ? `${hm(ts)} Uhr` : short(TB.dayOf(ts))); let b = balanceBefore(p), last = null; const pts = [{ y: b, label: label(p === 'all' ? items[0].ts : since(p)) }];
      for (const x of items) { b += x.v; const d = TB.dayOf(x.ts); if (fine || d !== last) pts.push({ y: b, label: label(x.ts) }); else pts[pts.length - 1].y = b; last = d; }
      C.equity($('#eq'), pts, v => (Math.round(v) < 0 ? '−' : '') + nf(v, 0));
    }
    if ($('#hist')) C.histogram($('#hist'), TB.stats(inPeriod(ui.ap), 1e5).rs);
    for (const b of document.querySelectorAll('.shots [data-act=pic]')) if (!shown.has(b.dataset.v)) wantPic(b.dataset.v);
    if ($('#price') && r === 'bot') return botChart(id);
    if ($('#price') && K) return priceReal(byId(id));
    if ($('#price')) { const t = byId(id), day = TB.dayOf(t.entryTs), all = S.bars(day, t.idx, t.salt), rg = S.rangeOf(day, all); C.price($('#price'), all.filter(b => b.ts < data.now && b.ts < (t.exitTs || data.now) + 90 * TB.MIN), { ...rg, end: TB.asiaRange(day).end }, t, ui.levels ? chartLage(t) : null); }
  }

  function priceReal(t) {
    const el = $('#price'), { asia, from, to } = K.window(t, data.now);
    // Der Bedarf für Trend und Zonen schließt den Tag des Trades mit ein, so genügt eine Anfrage an das Programm.
    const l = K.candles(t.idx, from, to, true) || (host ? candles(t.idx, K.lageFrom(t.entryTs), t.entryTs + 6 * TB.DAY, true) : null), b = l && l.filter(x => x.ts >= from && x.ts < to);
    if (!b || !b.length) { el.classList.add('wait'); el.innerHTML = `<p class="soft">${!host ? 'Kurse zu älteren Trades zeigt das Tagebuch auf dem PC.' : l ? 'Für diesen Trade liegen keine Kurse vor.' : 'Kurse werden geladen …'}</p>`; return; }
    const a = b.filter(x => x.ts >= asia.start && x.ts < asia.end), rg = a.length ? { hi: Math.max(...a.map(x => x.h)), lo: Math.min(...a.map(x => x.l)), start: asia.start, end: asia.end } : null;
    C.price(el, b, rg, t, ui.levels ? chartLage(t) : null);
  }

  // ── Bedienung ──
  const t0 = id => (demo.list || []).find(t => t.id === id) || byId(id);
  const ACT = {
    period: v => { ui.period = v; }, ap: v => { ui.ap = v; }, part: v => { ui.part = v; hush(); speakError = ''; }, kipart: v => { location.hash = v; }, say: v => speak(v), ask: () => sendAsk($('#frage').value, false), askloud: () => sendAsk($('#frage').value, true), mic: () => mic(), micoff: () => { const r = rec; rec = null; chat.state = ''; if (r) r.drop(); }, dim: v => { ui.dim = v; }, month: v => { ui.month = v; }, lage: v => { ui.lage = v; }, levels: () => { ui.levels = !ui.levels; }, week: v => { ui.week = v; },
    filter: v => { ui.filter = v; ui.shown = 40; }, more: () => { ui.shown += 60; }, allDays: () => { ui.day = null; },
    calday: v => { ui.day = v; location.hash = 'trades'; }, look: v => { look = v; store(LOOK, v); applyLook(); }, scene: v => { user.scene = v; save(); },
    mark: (v, d) => { const cur = (data.marks[d.id] || {})[d.k]; gather(d.id); const m = user.marks[d.id] ||= {}; m[d.k] = cur === v ? null : v; if (d.k === 'setup' && (data.marks[d.id] || {}).form) m.form = null; save(); },
    hold: (v, d) => {
      const m = data.marks[d.id] || {}, cur = m.hold; if (cur && cur !== v) { ui.turn = { id: d.id, v, at: d.at }; return; }
      if (ui.turn) { ui.turn = null; return; } if (cur && VS.turns(m.turn).length) return; // Eine Überführung nimmt nur „Zurücknehmen“ weg
      gather(d.id); (user.marks[d.id] ||= {}).hold = cur === v ? null : v; if (cur === v) { const u = user.marks[d.id], was = VS.read(u.rat); if (was && u.goal === String(was.goals[0].level)) u.goal = null; u.rat = null; } save(); refresh(); settle(); sendGoals();
    },
    turnoff: () => { ui.turn = null; },
    turn: (v, d) => {
      const t = byId(d.id), m = data.marks[d.id] || {}, l = VS.turns(m.turn); ui.turn = null; if (!t || !VS.HOLD[m.hold] || m.hold === v) return;
      gather(d.id); const u = user.marks[d.id] ||= {}; u.hold = v; u.turn = d.how === 'turn' ? VS.writeTurns([...l, { from: m.hold, to: v, ts: TB.isOpen(t) ? Date.now() : 0, rat: m.rat || '' }]) : null; save(); refresh(); settle(); sendGoals();
    },
    turnback: (v, d) => {
      const m = data.marks[d.id] || {}, l = VS.turns(m.turn), x = l.pop(), now = VS.read(m.rat), was = x && VS.read(x.rat); if (!x) return;
      gather(d.id); const u = user.marks[d.id] ||= {}; u.hold = x.from; u.turn = VS.writeTurns(l); u.rat = x.rat || null; if (now && was && u.goal === String(now.goals[0].level)) u.goal = String(was.goals[0].level); save(); refresh(); settle(); sendGoals();
    },
    regeltest: () => startTest(),
    autostart: v => { window.TB_HOST.autostart = v === 'on'; tell({ type: 'autostart', on: v === 'on' }); },
    picclip: (v, d) => { pastePic(d.id, v); }, picskip: v => { noPic.add(v); picError = ''; },
    picto: (v, d) => { const t = byId(d.id), p = user.pics[v]; if (!t || !p) return; p.trade = t.id; p.art = TB.group.moments(t).sort((a, b) => Math.abs(a.ts - p.ts) - Math.abs(b.ts - p.ts))[0].art; moving = null; fresh = { id: v, ok: true, said: t.id }; save(); },
    picmove: v => { moving = v; setTimeout(() => scrollTo({ top: 0, behavior: 'smooth' })); }, picstay: () => { moving = null; }, picdone: () => { fresh = null; },
    picart: v => { const p = user.pics[v]; if (!p) return; const t = byId(p.trade), l = ['ein', ...(t ? ['auf', 'ab'].filter(k => TB.group.moments(t).some(m => m.art === k)) : []), 'aus'], next = l[l.indexOf(p.art) + 1]; if (next) p.art = next; else delete p.art; save(); },
    // Von Hand zusammenfassen gilt für jede Position des späteren Trades, trennen nur für die eine
    join: (v, d) => { for (const l of TB.group.legsOf(byId(d.id))) (user.marks[l.id] ||= {}).join = v; const pics = picsOf(d.id); save(); refresh(); movePics([...pics, ...picsOf(v)], [byId(v)]); location.replace('#trade-' + byId(v).id); },
    stopfix: (v, d) => { const t = byId(d.id), on = !!(data.marks[d.id] || {}).fix; for (const l of TB.group.legsOf(t)) (user.marks[l.id] ||= {}).fix = on ? null : 'yes'; save(); },
    goal: v => { user.rules.goal = +v; save(); refresh(); sendGoals(); },
    goalset: (v, d) => {
      const t = byId(d.id), n = W.priceOf($('#goalpx').value), s = t.dir === 'long' ? 1 : -1; ui.goalError = n === null ? 'Das ist kein Kurs.' : s * (n - t.entry) <= 0 ? `Das Teilziel muss ${s > 0 ? 'über' : 'unter'} dem Einstieg liegen.` : '';
      if (ui.goalError) return; gather(d.id); (user.marks[d.id] ||= {}).goal = String(n); save(); refresh(); sendGoals();
    },
    mg: (v, d) => { const t = t0(d.id); if (t) mgAsk(t, v, d.leg); }, mggo: () => { mgGo(); }, mgno: () => { mg = null; }, demo: () => { askDemo(); },
    goaloff: (v, d) => { gather(d.id); (user.marks[d.id] ||= {}).goal = null; save(); refresh(); sendGoals(); },
    split: v => { const t = byId(v), pics = picsOf(t.id); TB.group.apart(v, t, user.marks); save(); refresh(); movePics(pics, [byId(t.id), byId(v)]); },
    assign: (v, d) => { gather(d.id); (user.marks[d.id] ||= {}).setup = v; ui.assigned = d.id; save(); },
    tag: (v, d) => { gather(d.id); const n = user.notes[d.id] ||= { text: '', tags: [] }; n.tags = n.tags.includes(v) ? n.tags.filter(x => x !== v) : [...n.tags, v]; save(); },
    tone: (v, d) => { noteTap(d.id, v); }, toneplay: v => playNote(v),
    tonegone: v => { if (ui.sureTone !== v) { ui.sureTone = v; return; } ui.sureTone = null; dropNote(v); },
    why: (v, d) => { const w = whyDraft(byId(d.id)); w.why = w.why.includes(v) ? w.why.filter(x => x !== v) : [...w.why, v]; w.error = ''; },
    whysave: (v, d) => saveWhy(byId(d.id)), whyskip: v => { whySkip.add(v + N.hands(byId(v))); }, review: v => askReview(byId(v)),
    undo: v => { user.checks = user.checks.filter(c => c.id !== v); save(); },
    csv: () => tell({ type: 'csv', text: TB.csv(data.trades, data.breaks, data.marks, Object.fromEntries(data.trades.map(t => [t.id, TB.group.noteOf(t, user.notes)])), Object.fromEntries(data.trades.map(t => [t.id, factsOf(t)])), Object.fromEntries(data.trades.map(t => [t.id, exitOf(t)]))) }), backups: () => tell({ type: 'backups' }),
    connect: () => { link.typed = $('#client').value; hostStep({ type: 'connect', client: link.typed }); }, disconnect: () => hostStep({ type: 'disconnect' }), pair: () => hostStep({ type: 'pair', text: mine() }), unpair: () => hostStep({ type: 'unpair' }),
    handover: () => { hostStep({ type: 'zugaenge' }); }, moveagain: () => { takeAccess(true); },
    qrdone: () => { link.qr = ''; }, syncnow: () => { sync(); }, phonesign: () => { Y.phone.signIn(); }, phoneunpair: () => { Y.phone.unpair(); localStorage.removeItem(SNAP); localStorage.removeItem(REAL); TB.unterwegs.forget(); pcStand = null; live = null; K = null; today = S.TODAY; resetPeriods(); Object.assign(link, { last: null, error: '', done: '' }); },
    phonepair: () => { link.error = pairWith($('#paircode').value); },
    scan: () => { link.error = ''; setTimeout(() => TB.scan(t => { const bad = pairWith(t); if (!bad) { refresh(); draw(); } return bad; })); },
    copypair: () => { navigator.clipboard.writeText(Y.phone.code()).then(() => { link.done = 'Kopiert'; draw(); }, () => { link.error = 'Kopieren ging nicht. Bitte erlaube es in Safari.'; draw(); }); },
    ki: () => { ki.wait = true; ki.formError = ''; const key = $('#kikey').value; if (host) { tell({ type: 'ki', key }); return; } TB.direkt.connect(key).then(() => '', e => e.message).then(formError => { Object.assign(ki, TB.direkt.status(), { wait: false, formError }); draw(); }); }, voice: () => askVoices($('#voicekey').value), voicelist: () => askVoices(''), voicepick: v => { hush(); vox.id = v; keepVoice(); }, voiceoff: () => { if (!ui.sureVoice) { ui.sureVoice = true; return; } ui.sureVoice = false; hush(); Object.assign(vox, { id: null, list: [], formError: '' }); keepVoice(); if (host) tell({ type: 'stimmeOff' }); else { TB.stimme.off(); Object.assign(vox, TB.stimme.status()); } },
    kirun: () => askKi(), knowadd: () => addKnow(draft.title, draft.link, draft.text), film: () => { film = { teil: 'wahl' }; draft.error = ''; tell({ type: 'video' }); }, filmstop: () => { film = { teil: 'stopp' }; tell({ type: 'videoStopp' }); },
    knowagain: v => { const m = know.items.find(x => x.id === v); if (m) { Object.assign(m, { state: 'neu', error: '' }); keepKnow(); askKnow(); } }, knowgone: v => { if (ui.sureKnow !== v) { ui.sureKnow = v; return; } ui.sureKnow = null; dropKnow(v); },
    adopt: v => { user.ideas[v] = user.ideas[v] === 'on' ? null : 'on'; save(); }, vid: v => { ui.vid = v || null; ui.addVid = false; scrollTo(0, 0); }, vidadd: () => { ui.addVid = true; scrollTo(0, 0); }, kiweek: () => askReport(true), kioff: () => { if (!ui.sureKi) { ui.sureKi = true; return; } ui.sureKi = false; ki.error = ''; if (host) tell({ type: 'kiOff' }); else { TB.direkt.off(); Object.assign(ki, TB.direkt.status()); } },
    trip: () => {
      const v = id => $(id).value, login = { apiKey: v('#capkey'), user: v('#capuser'), password: v('#cappass') }; trip.wait = true; trip.formError = '';
      TB.unterwegs.connect(login).then(() => '', e => e.message).then(formError => { if (!formError) trip.typed = null; Object.assign(trip, TB.unterwegs.status(), { wait: false, formError, halted: false, error: '' }); draw(); travel(); });
    },
    tripnow: () => { travel(true); }, tripoff: () => { if (!ui.sureTrip) { ui.sureTrip = true; return; } ui.sureTrip = false; TB.unterwegs.off(); live = null; peekError = ''; Object.assign(trip, TB.unterwegs.status(), { error: '', formError: '' }); if (pcStand) takeSnapshot(pcStand); },
    pool: () => { fore.wait = true; fore.formError = ''; const key = $('#poolkey').value.trim(); draw(); if (key) askValues(key); if (!fore.busy) { fore.wait = false; if (!key) fore.formError = 'Das Feld ist leer.'; draw(); } },
    pooloff: () => { if (!ui.surePool) { ui.surePool = true; return; } ui.surePool = false; dropValues(); },
    brake: (v, d) => {
      const k = d.k, on = v === 'on', sure = `${k}/${v}`; if ((['all', 'realAll'].includes(k) || (['on', 'aim', 'put'].includes(k) && on) || (k === 'real' && v !== 'off' && ((guard.state || {}).bremse || {}).real === 'off')) && ui.sureBrake !== sure) { ui.sureBrake = sure; return; }
      ui.sureBrake = null; guarded(() => TB.dienst.brake({ [k]: k === 'real' ? v : on, rules: brakeRules() }));
    }, brakeno: () => { ui.sureBrake = null; },
    boton: () => { guarded(() => TB.dienst.bot({ on: true })); }, botrisk: v => { guarded(() => TB.dienst.bot({ risk: +v })); },
    botoff: () => { if (!ui.sureBot && (botNow() || {}).trade) { ui.sureBot = true; return; } ui.sureBot = false; guarded(() => TB.dienst.bot({ on: false })); },
    glink: () => { const url = $('#gurl').value, pass = $('#gpass').value; guarded(async () => { await TB.dienst.connect(url, pass); guard.typed = null; }, 'formError'); },
    gon: () => { const s = guard.state; guarded(() => TB.dienst.on(s)); }, glook: () => { watchNow(); },
    gprobe: () => { guarded(async () => { const r = await TB.dienst.probe(); if (r.sent !== 'ok') throw new Error('Die Probe kam nicht durch. Schalte die Meldungen neu ein.'); }).then(() => { if (!guard.error) { guard.said = 'Die Probe ist unterwegs und sollte gleich erscheinen.'; redraw(); } }); },
    goff: () => { if (!ui.sureGuard) { ui.sureGuard = true; return; } ui.sureGuard = false; guarded(() => TB.dienst.off()); },
    capital: () => { const v = id => $(id).value, login = { apiKey: v('#capkey'), user: v('#capuser'), password: v('#cappass') }; acct.wait = true; acct.formError = ''; tell({ type: 'capital', login }); },
    capitaloff: () => { if (!ui.sureOff) { ui.sureOff = true; return; } ui.sureOff = false; tell({ type: 'capitalOff' }); }, capitalretry: () => { acct.error = ''; tell({ type: 'capitalRetry' }); }, report: () => tell({ type: 'report' }), prices: () => tell({ type: 'prices' }),
    reset: () => { if (!ui.sure) { ui.sure = true; return; } ui.sure = false; user = { ...blank(), pics: user.pics, tones: user.tones, bot: user.bot }; save(); },
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
    const { act, v } = b.dataset;
    if (act === 'pic') { if (shown.has(v)) TB.bilder.view(`data:image/jpeg;base64,${shown.get(v)}`, () => { delete user.pics[v]; shown.delete(v); if (!host) { TB.bilder.box.del(v).catch(() => {}); } else tell({ type: 'picgone', id: v }); save(); draw(); }); return; }
    if (act === 'check') { opener = b; ck = { setup: null, idx: 'DE40', dir: 'long', ...unanswered(), risk: null, place: null, hold: null }; const sh = $('#sheet'); sh.classList.add('open'); setTimeout(() => sh.classList.remove('open'), 400); sheet(); sh.scrollTop = 0; $('#sheet [data-act=close]').focus(); return; }
    if (act === 'close') return closeSheet();
    if (act === 'ckidx') { ck.idx = v; Object.assign(ck, unanswered()); return again(b); }
    if (act === 'cksetup') { ck.setup = v; Object.assign(ck, unanswered()); return again(b); }
    if (act === 'ckdir') { ck.dir = v; Object.assign(ck, unanswered()); return again(b); }
    if (act === 'ck') { const k = b.dataset.k; ck[k] = k === 'risk' ? +v : v === 'true' ? true : v === 'false' ? false : v; return again(b); }
    if (act === 'done') { user.checks.push({ ...ck, id: 'c' + Date.now() + Math.random().toString(36).slice(2, 6), scene: K ? 'real' : user.scene, result: v, ts: data.now }); save(); closeSheet(); refresh(); draw(); return; }
    if (act !== 'reset') ui.sure = false;
    if (act !== 'capitaloff') ui.sureOff = false; if (act !== 'tripoff') ui.sureTrip = false; if (act !== 'goff') ui.sureGuard = false; if (act !== 'botoff') ui.sureBot = false; if (act !== 'brake') ui.sureBrake = null; if (act !== 'kioff') ui.sureKi = false; if (act !== 'pooloff') ui.surePool = false; if (act !== 'knowgone') ui.sureKnow = null; if (act !== 'voiceoff') ui.sureVoice = false; if (act !== 'tonegone') ui.sureTone = null;
    ACT[act](v, b.dataset); refresh();
    if ((act !== 'calday' && act !== 'kipart') || route()[0] === 'trades') { draw(); refocus(b); }
  });
  const sel = b => Object.entries(b.dataset).map(([k, v]) => `[data-${k}="${CSS.escape(v)}"]`).join('');
  const refocus = b => { const n = $(sel(b)); if (n) n.focus({ preventScroll: true }); }, again = b => { sheet(); refocus(b); };
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'picfile') { const l = [...t.files], id = t.dataset.id; t.value = ''; t.blur(); addPics(l, id); return; }
    if (t.id === 'ckrisk' && ck) { ck.risk = +t.value > 0 ? +t.value : null; setTimeout(() => ck && sheet()); }
    if (t.dataset.rule) { const n = Math.floor(+t.value); if (n >= 1) { user.rules[t.dataset.rule] = n; save(); refresh(); sendGoals(); } t.value = data.rules[t.dataset.rule]; }
  });
  document.addEventListener('input', e => { if (e.target.closest('#dienst')) (guard.typed ||= {})[e.target.id] = e.target.value; if (e.target.closest('#unterwegs')) (trip.typed ||= {})[e.target.id] = e.target.value; /* Den Schlüssel holt man aus Safari, dazwischen zeichnet sich die Seite neu */ if (e.target.dataset.mg) { const t = t0(e.target.dataset.id); if (t) { if (!mgOf(t)) mg = { ids: idsOf(t), demo: !!t.demo, typed: {}, error: '' }; mg.typed[e.target.dataset.mg] = e.target.value; } } if (e.target.id === 'frage') chat.draft = e.target.value; if (e.target.dataset.know) draft[e.target.dataset.know] = e.target.value; if (e.target.id === 'note') { gather(e.target.dataset.id); (user.notes[e.target.dataset.id] ||= { text: '', tags: [] }).text = e.target.value; save(); } if (e.target.id === 'whytext') whyDraft(byId(e.target.dataset.id)).text = e.target.value; });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && ck) closeSheet(); });
  document.addEventListener('paste', e => { const r = route(), l = [...(e.clipboardData ? e.clipboardData.files : [])].filter(f => f.type.startsWith('image/')); if (!K || ck || !l.length) return; if (r[0] === 'trade' && byId(r[1])) { e.preventDefault(); const id = byId(r[1]).id; addPics(l, id, guessArt(id)); } else if (host) { e.preventDefault(); addPics(l, LOOSE).then(() => tell({ type: 'fresh' })); } });
  document.addEventListener('visibilitychange', () => { if (host && document.visibilityState !== 'visible' && speaking) { hush(); redraw(); } }); if (synth) synth.getVoices(); // Der erste Aufruf lädt die Stimmen
  addEventListener('hashchange', () => { if (note) stopNote(); hush(); speakError = ''; ui.goalError = ''; if (mg && !mg.busy) mg = null; if (route()[0] === 'assistent') readKi(); ui.vid = null; ui.addVid = false; if (ck) closeSheet(); if (route()[0] !== 'trades' && route()[0] !== 'trade') ui.day = null; draw(true); });
  let w = innerWidth; addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; if (!/TEXTAREA|INPUT/.test(document.activeElement.tagName)) draw(); } });

  // Link aus dem QR-Code: Der Schlüssel steht hinter dem # und verlässt das iPhone nicht.
  if (hosted && location.hash.startsWith('#koppeln=')) {
    const p = Y.parsePairing(location.hash), old = Y.phone.pairing(), app = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    if (!p) link.error = 'Der Code ist unvollständig. Bitte scanne ihn noch einmal.';
    else if (!old || old.id !== p.id) Y.phone.pair(p);                      // Vom Home-Bildschirm kommt der Link bei jedem Start wieder
    if (p && !app) { link.done = 'Kopplung kopieren'; $('link[rel=manifest]')?.remove(); } // Ohne Manifest merkt sich das Symbol diese Adresse samt Kopplung
    else history.replaceState(null, '', p && old ? '#heute' : '#mehr');
  }
  if (host) takeSnapshot(window.TB_HOST.snapshot); else if (hosted && Y.phone.pairing()) { try { takeSnapshot(withTrip(JSON.parse(localStorage.getItem(SNAP)))); } catch { /* Unlesbar: kommt mit dem nächsten Abgleich neu */ } }
  refresh(); record(); settle(); applyLook();
  if (hosted) Y.phone.returned().catch(e => { link.error = e.message; draw(); }).then(opened); else sync();
  // Das iPhone hält die App oft tagelang im Speicher. Deshalb beim Öffnen nach einer neuen Fassung sehen und sie laden, sobald nichts eingegeben wird.
  if ('serviceWorker' in navigator && /(^localhost$|github\.io$)/.test(location.hostname)) {
    const sw = navigator.serviceWorker, had = !!sw.controller; let fresh = false;
    const reload = () => { if (fresh && !ck && !$('.scan') && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { fresh = false; location.reload(); } };
    sw.addEventListener('controllerchange', () => { fresh = had; reload(); });
    sw.register('sw.js').then(reg => { const look = () => { reload(); if (document.visibilityState === 'visible') reg.update().catch(() => {}); }; document.addEventListener('visibilitychange', look); setInterval(look, 10 * 60000); }, () => {});
  }
})();
