// Unterwegs: Das iPhone holt neue Trades selbst bei Capital.com, wenn der PC aus ist. Es ergänzt damit nur den letzten Stand vom PC.
// Der PC holt später alles selbst nach. Seine Trades tragen dieselben Nummern, deshalb erscheint keiner doppelt und das Ergänzte fällt weg.
(function (root) {
  'use strict';
  const TB = root.TB, HOST = 'https://api-capital.backend-capital.com', API = '/api/v1/', KEY = 'tagebuch333.capital.zugang', DATA = 'tagebuch333.unterwegs';
  const HOUR = 60 * TB.MIN, OVERLAP = HOUR, MOST = 60 * TB.DAY, FINE = 14, BARS = 25 * TB.DAY, STEP = 5 * TB.MIN;

  // ── Sperre ──
  // Capital.com bietet keine reinen Lese-Schlüssel an. Durch kommt nur das Lesen dieser Adressen und als einzige Ausnahme die Anmeldung,
  // wie bei CapitalLock in Capital.cs. Alles andere bricht ab, bevor es das iPhone verlässt.
  const READ = /^\/api\/v1\/(accounts|positions|history\/activity|history\/transactions|prices\/[A-Za-z0-9_.-]{1,40})(\?[A-Za-z0-9_=&:.-]*)?$/;
  function allowed(method, url) {
    if (typeof url !== 'string' || !url.startsWith(HOST + API) || /\s/.test(url)) return false;
    const path = url.slice(HOST.length); return method === 'GET' ? READ.test(path) && new URL(url).href === url : method === 'POST' && path === API + 'session';
  }
  /** Die einzige Stelle, an der etwas zu Capital.com hinausgeht. */
  function send(method, path, headers, body) {
    const url = HOST + API + path; if (!allowed(method, url)) throw new Error('Gesperrt: Das Tagebuch darf bei Capital.com nur lesen.');
    return root.fetch(url, { method, headers, body, credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30000) });
  }

  // ── Anmeldung und Abruf ──
  const get = k => { try { return JSON.parse(root.localStorage.getItem(k)); } catch { return null; } }, set = (k, v) => (v == null ? root.localStorage.removeItem(k) : root.localStorage.setItem(k, JSON.stringify(v)));
  const fail = (t, code) => Object.assign(new Error(t), { code }), BUSY = 'error.too-many.requests'; let pace = 350, session = null, next = 0, nextLogin = 0;
  const sleep = ms => new Promise(f => setTimeout(f, ms)), turn = async () => { const t = Date.now(), w = Math.min(Math.max(0, next - t), pace); next = t + w + pace; if (w) await sleep(w); }; // Gedeckelt, falls die Uhr des iPhones verstellt wird
  async function reach(...a) { try { return await send(...a); } catch (e) { throw e.name === 'TimeoutError' ? fail('Capital.com hat zu lange nicht geantwortet.', 'net') : e instanceof TypeError ? fail('Capital.com ist gerade nicht erreichbar. Bist du im Internet?', 'net') : e; } }
  async function why(r) {
    let code = ''; try { code = (await r.json()).errorCode || ''; } catch { /* ohne Angabe */ }
    return fail(code === 'error.invalid.api.key' || code === 'error.null.api.key' ? 'Capital.com kennt diesen API-Schlüssel nicht. Prüfe, ob er vollständig kopiert, aktiv und nicht abgelaufen ist.'
      : code === 'error.invalid.details' ? 'Capital.com lehnt die Anmeldung ab. Gebraucht werden die E-Mail-Adresse deines Kontos und das eigene Kennwort des API-Schlüssels, nicht dein normales Kennwort.'
        : code === BUSY || r.status === 429 ? 'Capital.com bremst gerade die Abrufe. Das Tagebuch macht gleich dort weiter, wo es aufgehört hat.' : `Capital.com antwortet nicht wie erwartet (${[r.status, code].filter(Boolean).join(', ')}).`, r.status === 429 ? BUSY : code || String(r.status));
  }
  async function signIn(l) {
    const w = Math.min(nextLogin - Date.now(), pace * 6); if (w > 0) await sleep(w); nextLogin = Date.now() + pace * 6;
    const r = await reach('POST', 'session', { 'X-CAP-API-KEY': l.apiKey, 'Content-Type': 'application/json' }, JSON.stringify({ identifier: l.user, password: l.password, encryptedPassword: false }));
    if (!r.ok) throw await why(r);
    const cst = r.headers.get('CST'), token = r.headers.get('X-SECURITY-TOKEN'), account = (await r.json()).currentAccountId;
    if (!cst || !token || !account) throw fail('Capital.com hat die Anmeldung nicht vollständig beantwortet.', 'session');
    return { cst, token, account: String(account) };
  }
  let entering = null; // Zwei Abrufe zugleich melden sich nur einmal an
  const enter = () => (entering ||= (async () => { const l = get(KEY); if (!l) throw fail('Es ist kein Zugang hinterlegt.', 'none'); const s = await signIn(l); if (!get(KEY)) throw fail('Es ist kein Zugang hinterlegt.', 'none'); return (session = s); })().finally(() => { entering = null; }));
  async function read(path, name) {
    for (let n = 0, fresh = false; ; ) {
      if (!session) { await enter(); fresh = true; }
      const s = session; await turn(); const r = await reach('GET', path, { CST: s.cst, 'X-SECURITY-TOKEN': s.token });
      if (r.ok) { const j = await r.json(); if (!Array.isArray(j[name])) throw fail(`In der Antwort von Capital.com fehlt „${name}“.`, 'field'); return j[name]; }
      if (r.status === 401 && !fresh) { if (session === s) session = null; continue; } // Sitzung abgelaufen: einmal neu anmelden
      const e = await why(r); if (e.code !== BUSY || n >= 4) throw e; await sleep(pace * 9 * 2 ** n++);
    }
  }
  const status = () => ({ login: !!get(KEY) }), login = () => get(KEY); // login: nur für die Anmeldung beim eigenen Dienst (dienst.js)
  /** Prüft den Zugang und speichert ihn nur, wenn Capital.com ihn annimmt. */
  async function connect(login) {
    const l = { apiKey: login.apiKey.trim(), user: login.user.trim(), password: login.password }; if (!l.apiKey || !l.user || !l.password) throw fail('Bitte fülle alle drei Felder aus.');
    if (!/^[!-~]+$/.test(l.apiKey)) throw fail('Der API-Schlüssel enthält Zeichen, die dort nicht vorkommen. Kopiere ihn noch einmal.');
    session = await signIn(l); set(KEY, l);
  }
  const off = () => { session = null; memory = null; set(KEY, null); set(DATA, null); };

  // ── Abholen ──
  const num = v => (v === null || v === '' || typeof v === 'boolean' || !Number.isFinite(+v) ? null : +v), cents = v => Math.round(v * 100) / 100;
  const time = s => { if (typeof s !== 'string') return null; const t = Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : s + 'Z'); return Number.isFinite(t) ? t : null; }, stamp = ts => new Date(ts).toISOString().slice(0, 19);
  const pick = (o, keys) => Object.fromEntries(keys.filter(k => o && o[k] != null).map(k => [k, o[k]]));
  const act = a => ({ ...pick(a, ['dateUTC', 'epic', 'dealId', 'source', 'type', 'status']), details: pick(a.details, ['size', 'direction', 'level', 'openPrice', 'stopLevel', 'profitLevel', 'marketName', 'swap']) }), tx = t => pick(t, ['dateUtc', 'dateUTC', 'transactionType', 'dealId', 'instrumentName', 'size', 'reference', 'status']);
  /** Fügt Einträge ohne Wiederholung hinzu. Zwei völlig gleiche in einer Antwort sind zwei Buchungen. */
  function add(list, items) {
    const count = l => { const m = new Map(); for (const x of l) { const k = JSON.stringify(x[1]); m.set(k, (m.get(k) || 0) + 1); } return m; }, had = count(list), seen = new Map();
    for (const i of items) { const ts = time(i.dateUTC || i.dateUtc), k = JSON.stringify(i), n = (seen.get(k) || 0) + 1; if (ts === null) throw fail('In einem Eintrag von Capital.com fehlt die Uhrzeit.', 'field'); seen.set(k, n); if (n > (had.get(k) || 0)) list.push([ts, i]); }
  }
  let memory = null; // Gilt, wenn der Speicher voll ist, bis zum Schließen
  const stored = () => (memory ||= get(DATA)), keep = d => { memory = d; try { set(DATA, d); } catch { try { set(DATA, { ...d, bars: {} }); } catch { /* Kein Platz: gilt bis zum Schließen */ } } };
  const usable = (d, base) => !!d && d.v === 1 && base.synced < (d.at || d.start);
  const fineFrom = now => TB.zoned(TB.addDays(TB.dayOf(now), -FINE), 0, 0, TB.DUBAI);

  /** Holt alles seit dem letzten Stand vom PC. Bricht das iPhone ab, geht es beim nächsten Mal dort weiter. progress bekommt einen Text. */
  async function refresh(base, progress = () => {}) {
    const now = Date.now(), old = stored(); let d = usable(old, base) ? { ...old, acts: [...old.acts], txs: [...old.txs] } : null;
    if (!session) await enter();
    if (d && d.account !== session.account) d = null;
    if (!d) { // Offene Trades brauchen ihren ganzen Verlauf, damit Teilausstiege und Kosten stimmen
      const from = Math.max(Math.min(base.synced - OVERLAP, ...base.trades.filter(t => t.exitTs == null).map(t => t.entryTs - TB.MIN)), now - MOST);
      d = { v: 1, account: session.account, start: now, at: 0, from, upto: from, acts: [], txs: [], pos: [], seen: {}, cash: null, currency: null, bars: {} };
    }
    const pos = await read('positions', 'positions'), acc = (await read('accounts', 'accounts')).find(a => String(a.accountId) === d.account), b = (acc && acc.balance) || {}, seenAt = Date.now();
    let from = Math.max(d.from, d.upto - (d.upto > d.from ? OVERLAP : 0));
    while (from < now) {
      const to = Math.min(from + TB.DAY - 1000, now); if (now - from > 2 * TB.DAY) progress(`Verlauf bis ${stamp(to).slice(8, 10)}.${stamp(to).slice(5, 7)}.`);
      const q = `from=${stamp(from)}&to=${stamp(to)}`; add(d.acts, (await read(`history/activity?${q}&detailed=true`, 'activities')).map(act)); add(d.txs, (await read(`history/transactions?${q}`, 'transactions')).map(tx));
      d.upto = to; if (to === now) break; keep({ ...d }); from = to;
    }
    d.pos = pos.map(p => ({ position: pick(p.position, ['dealId', 'createdDateUTC', 'direction', 'size', 'level', 'upl', 'stopLevel', 'profitLevel']), market: pick(p.market, ['epic', 'instrumentName', 'bid', 'offer']) })).filter(p => p.position.dealId);
    d.seen = { ...d.seen };
    for (const { position: p } of d.pos) { const l = d.seen[p.dealId] || [], x = [seenAt, num(p.stopLevel ?? null), num(p.profitLevel ?? null)], z = l[l.length - 1]; if (!z || z[1] !== x[1] || z[2] !== x[2]) d.seen[p.dealId] = [...l, x]; }
    // „balance“ enthält das schwebende Ergebnis offener Positionen. Der Kontostand hier zählt nur Abgeschlossenes.
    d.currency = (acc && acc.currency) || null; d.cash = num(b.deposit ?? null) ?? (num(b.balance ?? null) === null || num(b.profitLoss ?? null) === null ? null : b.balance - b.profitLoss); d.at = now; keep({ ...d });
    progress('Kurse'); await prices(d, base, now); progress('');
  }
  /** Nur die offenen Positionen, wie Capital.com sie in diesem Moment zeigt. Ein einziger Abruf, deshalb alle paar Sekunden möglich. */
  async function live() {
    const l = await read('positions', 'positions');
    return { at: Date.now(), raw: l, pos: new Map(l.map(p => p.position).filter(p => p && p.dealId).map(p => [p.dealId, { net: num(p.upl ?? null), size: num(p.size ?? null), stop: num(p.stopLevel ?? null) }])) };
  }
  /** Setzt die Werte von eben in die Trades ein. book: Dazu oder weg kam etwas, oder eine Größe ist anders. Dann reicht der eine Abruf nicht. stops: Ein Stop ist anders. */
  function current(trades, l) {
    const same = t => { const p = l.pos.get(t.id); return !!p && p.size !== null && Math.abs(p.size - TB.rest(t)) <= p.size * 0.001; }, open = trades.filter(TB.isOpen), ids = new Set(open.map(t => t.id));
    return { trades: trades.map(t => (TB.isOpen(t) && same(t) ? { ...t, openNet: l.pos.get(t.id).net } : t)), book: !open.every(same) || [...l.pos.keys()].some(id => !ids.has(id)), stops: open.some(t => same(t) && TB.stopOf(t) !== l.pos.get(t.id).stop) };
  }
  /** Fünf-Minuten-Kerzen seit dem letzten Stand, für Marktlage und Kurschart. Eine Ablehnung hält die Trades nicht auf. */
  async function prices(d, base, now) {
    const first = {}; for (const [ts, a] of d.acts) if (a.epic && a.type === 'POSITION') first[a.epic] = Math.min(first[a.epic] || ts, ts);
    d.bars = { ...d.bars };
    for (const epic of new Set([...TB.konto.MARKETS, ...Object.keys(first)])) {
      const mine = d.bars[epic] || [], had = (base.bars || {})[epic] || [], last = mine.length ? mine[mine.length - 1][0] : had.length ? had[had.length - 1][0] : (first[epic] || now) - 14 * HOUR, got = [];
      let from = Math.max(last - 2 * STEP, now - BARS);
      try {
        for (; from < now; from += 999 * STEP) got.push(...(await read(`prices/${epic}?resolution=MINUTE_5&max=1000&from=${stamp(from)}&to=${stamp(Math.min(from + 999 * STEP, now))}`, 'prices').catch(e => { if (e.code === 'error.prices.not-found' || e.code === '404') return []; throw e; })));
      } catch (e) { if (e.code === 'net' || e.code === BUSY || !e.code) throw e; }
      const all = new Map(mine.map(b => [b[0], b]));
      for (const p of got) { const v = k => num((p[k] || {}).bid ?? null), b = [time(p.snapshotTimeUTC), v('openPrice'), v('highPrice'), v('lowPrice'), v('closePrice'), num(p.lastTradedVolume ?? null) ?? 0]; if (!b.includes(null)) all.set(b[0], b); }
      d.bars[epic] = thin([...all.values()].sort((a, b) => a[0] - b[0]), fineFrom(now));
    }
    keep({ ...d });
  }
  const thin = (l, fine) => TB.konto.thin(l.map(([ts, o, h, l2, c, v]) => ({ ts, o, h, l: l2, c, v })), fine).map(b => [b.ts, b.o, b.h, b.l, b.c, b.v]);

  // ── Trades ableiten, mit denselben Regeln wie Ledger.cs auf dem PC ──
  /** Verteilt Finanzierung und Dividenden, die Capital.com nur je Markt bucht, auf die Positionen vom selben Zeitpunkt. Was nicht eindeutig ist, bleibt offen. */
  function shares(acts, txs) {
    const by = {}, parts = [];
    const give = (kind, mine, value) => {
      const marks = acts.filter(([, e]) => e.dealId != null && mine(e)), used = new Set();
      for (const [ts, t] of txs) {
        const amount = num(t.size ?? null); if (t.transactionType !== kind || amount === null) continue;
        const near = marks.filter(m => !used.has(m) && Math.abs(m[0] - ts) <= 2 * HOUR && t.instrumentName && (t.instrumentName === m[1].epic || t.instrumentName === m[1].details.marketName)), of = k => near.map(m => num(m[1].details[k] ?? null));
        // Gewichte sind die einzelnen Beträge. Fehlen sie, zählt die Größe, aber nur bei gleicher Richtung.
        let w = value ? of(value) : []; if (!w.length || w.some(x => x === null || x * amount < 0) || !TB.sum(w)) w = new Set(near.map(m => m[1].details.direction)).size === 1 ? of('size') : [];
        if (!near.length || !w.length || w.includes(null) || !TB.sum(w)) { parts.push([ts, null, amount]); continue; }
        near.forEach((m, i) => { used.add(m); const p = amount * w[i] / TB.sum(w); by[m[1].dealId] = (by[m[1].dealId] || 0) + p; parts.push([ts, m[1].dealId, p]); });
      }
    };
    give('SWAP', e => e.type === 'SWAP', 'swap'); give('CORPORATE_ACTION', e => e.type === 'POSITION' && e.source === 'SYSTEM', null);
    return { by, parts };
  }
  /** Verlauf eines Levels. Entfernt gilt es nur, wenn ein Abruf die Position ohne Level zeigt.
      edits: Zeitpunkte von Änderungen, bei denen der Verlauf das Level nicht nennt. Zeigt der nächste Abruf ein neues, stammt es von der letzten davor. */
  function steps(booked, seen, from, to, edits = []) {
    let was; const dated = [...booked.filter(x => x.level > 0).map(x => ({ ...x, own: true })), ...seen].filter(x => x.ts >= from).sort((a, b) => a.ts - b.ts).map(({ own, ...x }) => {
      const e = own || !was || x.level === was.level ? null : edits.filter(ts => ts > was.ts && ts <= x.ts).pop(); was = x; return e ? { ...x, ts: e } : x;
    });
    const l = []; for (const x of dated.filter(x => x.ts >= from && x.ts <= to).sort((a, b) => a.ts - b.ts)) if (l.length ? x.level !== l[l.length - 1].level : x.level !== null) l.push(x);
    return l.length ? l : null;
  }
  /** Gebuchtes Ergebnis: über die Positionsnummer, sonst über Markt und Uhrzeit, aber nur, wenn es eindeutig ist. */
  function booked(txs, id, epic, name, exits) {
    const trades = txs.filter(([, t]) => t.transactionType === 'TRADE'), own = trades.filter(([, t]) => t.dealId === id).map(([, t]) => num(t.size ?? null)); if (own.length) return own.includes(null) ? null : TB.sum(own);
    const used = new Set(); let sum = 0;
    for (const f of exits) { const hit = trades.filter(([ts, t]) => t.dealId == null && Math.abs(ts - f.ts) <= 3000 && t.instrumentName && (t.instrumentName === epic || t.instrumentName === name)), v = hit.length === 1 && !used.has(hit[0]) ? num(hit[0][1].size ?? null) : null; if (v === null) return null; used.add(hit[0]); sum += v; }
    return exits.length ? sum : null;
  }
  const REFUSED = ['REJECTED', 'MODIFY_REJECT', 'CANCEL_REJECT'], sane = f => (f > 0.05 && f < 20 ? f : null);
  /** Neue und seit dem Stand vom PC veränderte Trades. Was dort schon abgeschlossen ist, bleibt, wie der PC es gerechnet hat. */
  function derive(d, base) {
    const acts = [...d.acts].sort((a, b) => a[0] - b[0]), txs = [...d.txs].sort((a, b) => a[0] - b[0]), before = new Map(base.trades.map(t => [t.id, t])), open0 = new Map(d.pos.map(p => [p.position.dealId, p])), notes = [];
    const { by, parts } = shares(acts, txs), deals = new Map(), out = []; let odd = 0;
    for (const a of acts) if (a[1].dealId != null) deals.set(a[1].dealId, [...(deals.get(a[1].dealId) || []), a]);
    for (const id of [...open0.keys(), ...base.trades.filter(t => t.exitTs == null).map(t => t.id)]) if (!deals.has(id)) deals.set(id, []);
    for (const [id, list] of deals) {
      const was = before.get(id), p = open0.get(id); if (was && was.exitTs != null) continue;
      // Abschlüsse nennen auch den Einstiegskurs. Was Capital.com selbst bucht und nicht abschließt, etwa bei einer Dividende, ist weder Kauf noch Verkauf.
      const fills = list.filter(([, e]) => e.type === 'POSITION' && ['ACCEPTED', 'EXECUTED'].includes(e.status) && ['BUY', 'SELL'].includes(e.details.direction) && num(e.details.size ?? null) > 0 && num(e.details.level ?? null) !== null)
        .map(([ts, e]) => ({ ts, source: e.source || '', dir: e.details.direction, size: num(e.details.size), level: num(e.details.level), close: num(e.details.openPrice ?? null) !== null })).filter(f => f.source !== 'SYSTEM' || f.close);
      const q = p && p.position, m = p && p.market, epic = (list.find(x => x[1].epic) || [])[1]?.epic || (m && m.epic) || (was && was.idx), name = (list.find(x => x[1].details.marketName) || [])[1]?.details.marketName || (m && m.instrumentName);
      let open = fills.find(f => !f.close), cut = false;
      if (!open && was) { open = { ts: was.entryTs, dir: was.dir === 'long' ? 'BUY' : 'SELL', size: was.size, level: was.entry }; cut = was.entryTs < d.from; }
      if (!open && q && time(q.createdDateUTC) !== null && q.direction && num(q.size ?? null) !== null && num(q.level ?? null) !== null) open = { ts: time(q.createdDateUTC), dir: q.direction, size: num(q.size), level: num(q.level) };
      if (!open || !epic) { if (fills.length) odd++; continue; }
      const early = cut ? (was.exits || []).filter(x => x.ts < d.from).map(x => ({ ts: x.ts, level: x.level, size: x.size, source: '' })) : [], exits = [...early, ...fills.filter(f => f.close && f.ts >= open.ts)], shut = TB.sum(exits.map(f => f.size));
      if (!p && shut < open.size * 0.999) { odd++; continue; }
      const s = open.dir === 'BUY' ? 1 : -1, end = p ? Infinity : exits[exits.length - 1].ts, valid = list.filter(([, e]) => !REFUSED.includes(e.status)), watch = d.seen[id] || [];
      const course = (k, i, old) => steps(valid.map(([ts, e]) => ({ ts, level: num(e.details[k] ?? null) })), [...(old || []), ...watch.map(w => ({ ts: w[0], level: w[i] }))], open.ts, end, valid.filter(([, e]) => e.type === 'EDIT_STOP_AND_LIMIT' && !(num(e.details[k] ?? null) > 0)).map(([ts]) => ts));
      let stop = (was && was.stop) ?? valid.map(([, e]) => num(e.details.stopLevel ?? null)).find(v => v > 0) ?? watch.map(w => w[1]).find(v => v !== null) ?? null; if (stop !== null && s * (open.level - stop) <= 0) stop = null; // Stop im Gewinn ist kein geplantes Risiko
      const exit = p ? null : TB.sum(exits.map(f => f.size * f.level)) / shut, fin = id in by ? -cents(by[id]) : was && cut ? was.financing : null; let net = p || cut ? null : booked(txs, id, epic, name, exits), factor = null; const openNet = p ? num(q.upl ?? null) : null;
      const left = p ? num(q.size ?? null) ?? Math.max(0, open.size - shut) : null, taken = !p ? null : cut ? was.booked ?? null : booked(txs, id, epic, name, exits);
      if (net !== null) net = cents(net - (fin || 0));
      // Umrechnung Kurspunkte in Kontowährung aus dem gebuchten Ergebnis, nicht aus einem angenommenen Wechselkurs
      const mark = p ? num((s > 0 ? m.bid : m.offer) ?? null) : exit, gain = p ? openNet : net === null ? null : net + (fin || 0); if (gain !== null && mark !== null && Math.abs(mark - open.level) > open.level * 0.0003) factor = sane(gain / (s * (mark - open.level) * (p ? left : open.size))); // „upl“ gilt nur für den Rest
      const lastSource = exits.length ? exits[exits.length - 1].source : '';
      out.push({ factor, t: { id, idx: epic, dir: s > 0 ? 'long' : 'short', entryTs: open.ts, exitTs: p ? null : end, entry: open.level, exit, stop, size: open.size, risk: was ? was.risk : null, net, openNet, left, booked: taken, mfe: null, mae: null, financing: fin, spreadCost: was ? was.spreadCost : null,
        exitReason: p ? null : { SL: net !== null && net >= 0 ? 'trail' : 'stop', TP: 'target', CLOSE_OUT: 'closeout' }[lastSource] || 'manual', exits: exits.length > (p ? 0 : 1) ? exits.map(f => ({ ts: f.ts, level: f.level, size: f.size })) : null, stops: course('stopLevel', 1, was && was.stops), targets: course('profitLevel', 2, was && was.targets) } });
    }
    const known = [...out.map(x => ({ ...x, idx: x.t.idx, ts: x.t.entryTs })), ...base.trades.filter(t => t.exitTs != null && t.net != null && Math.abs(t.exit - t.entry) > t.entry * 0.0003).map(t => ({ idx: t.idx, ts: t.entryTs, factor: sane((t.net + (t.financing || 0)) / ((t.dir === 'long' ? 1 : -1) * (t.exit - t.entry) * t.size)) }))].filter(x => x.factor !== null);
    for (const { t, factor } of out) if (t.risk == null && t.stop !== null) { const k = factor ?? (known.filter(x => x.idx === t.idx).sort((a, b) => Math.abs(a.ts - t.entryTs) - Math.abs(b.ts - t.entryTs))[0] || {}).factor; if (k) t.risk = cents(Math.abs(t.entry - t.stop) * t.size * k); }
    if (odd) notes.push(`${odd} Positionen, die das iPhone nicht vollständig sieht. Der PC trägt sie nach`);
    return { trades: out.map(x => x.t), parts, txs, notes };
  }

  /** Der Stand vom PC, ergänzt um das, was das iPhone seither geholt hat. Ist der PC neuer, gilt nur er. */
  function overlay(base) {
    const d = stored(); if (!d || !d.at || !usable(d, base)) return base;
    const { trades, parts, txs, notes } = derive(d, base), mine = new Map(trades.map(t => [t.id, t]));
    const all = [...base.trades.filter(t => t.exitTs != null && !mine.has(t.id)), ...trades].sort((a, b) => a.entryTs - b.entryTs), ids = new Set(all.map(t => t.id)), early = l => (l || []).filter(x => (x.ts ?? x[0]) < d.from), amount = t => num(t.size ?? null) ?? 0;
    const rest = [...early((base.control || {}).rest), ...txs.filter(([, t]) => t.transactionType === 'TRADE' && t.dealId != null && !ids.has(t.dealId)).map(([ts, t]) => [ts, 0, amount(t)]), ...parts.filter(([, id]) => id === null || !ids.has(id)).map(([ts, , v]) => [ts, 1, v])];
    const flows = [...early(base.flows), ...txs.filter(([, t]) => ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER', 'ADJUSTMENT', 'BONUS'].includes(t.transactionType)).map(([ts, t]) => ({ ts, amount: amount(t) }))];
    // Probe: alter Kontostand plus alle Buchungen seither muss den neuen ergeben
    const was = (base.account || {}).cash, gap = d.cash === null || was == null ? 0 : d.cash - was - TB.sum(txs.filter(([ts]) => ts > base.synced).map(([, t]) => amount(t)));
    if (Math.abs(gap) >= 1) notes.push('Der Kontostand passt noch nicht zu den Buchungen seit dem letzten Stand vom PC. Womöglich fehlt etwas, oder der Zugang gehört zu einem anderen Konto');
    const bars = { ...base.bars }; for (const [k, l] of Object.entries(d.bars)) if (l.length) bars[k] = [...(bars[k] || []).filter(b => b[0] < l[0][0]), ...l];
    return { ...base, trades: all, synced: d.at, unterwegs: true, account: { ...base.account, ...(d.cash === null ? {} : { cash: d.cash }), ...(d.currency ? { currency: d.currency } : {}) }, notes: [...(base.notes || []), ...notes], flows, control: { ...base.control, rest }, bars, fine: Math.max(base.fine || 0, Math.min(d.at, fineFrom(d.at))) };
  }

  TB.unterwegs = { login, allowed, status, connect, off, refresh, live, current, overlay, shares, forget: () => { memory = null; set(DATA, null); }, news: base => { const d = stored(); return d && d.at && usable(d, base) ? d.at : 0; }, set pace(v) { pace = v; } };
  if (typeof module !== 'undefined') module.exports = TB.unterwegs;
})(typeof window !== 'undefined' ? window : globalThis);
