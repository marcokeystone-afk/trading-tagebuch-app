// Abgleich zwischen PC und iPhone. Jedes Gerät schreibt nur seine eigene Datei und übernimmt aus der anderen, was neuer ist.
(function (root) {
  'use strict';
  const FORMAT = 'tagebuch333.sealed', enc = new TextEncoder();

  // ── Eingaben als einzelne Einträge mit Zeitpunkt: { Pfad: [Zeit, Wert] }, Wert null bedeutet gelöscht ──
  const PATH = /^(mark\/[\w-]{1,60}\/(place|plan|setup|form|signal|join|fix|goal|hold|rat|turn)|note\/[\w-]{1,60}\/(text|tags|why|exit|outs)|check\/[\w-]{1,60}|(bild|ton)\/[0-9a-f]{16}|nach\/[\w-]{1,60}|bot\/stand|idee\/[\w-]{1,60}|rule\/(maxTrades|maxLoss|maxStops|maxRisk|staleMin|goal))$/;
  function flatten(user) {
    const out = {};
    for (const id in user.marks) for (const k in user.marks[id]) out[`mark/${id}/${k}`] = user.marks[id][k];
    for (const id in user.notes) for (const k in user.notes[id]) out[`note/${id}/${k}`] = user.notes[id][k];
    for (const c of user.checks) out['check/' + c.id] = c;
    for (const id in user.pics) out['bild/' + id] = user.pics[id];
    for (const id in user.tones) out['ton/' + id] = user.tones[id];
    for (const id in user.reviews) out['nach/' + id] = user.reviews[id];
    for (const id in user.ideas) out['idee/' + id] = user.ideas[id];
    for (const k in user.rules) out['rule/' + k] = user.rules[k];
    if (user.bot) out['bot/stand'] = user.bot; // Der Gold-Bot läuft im Dienst. Das iPhone gibt seinen letzten Stand an den PC weiter
    return out;
  }
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  /** Vermerkt, was sich seit dem letzten Mal geändert hat. */
  function track(entries, user, now) {
    const flat = flatten(user), out = { ...entries };
    for (const p of new Set([...Object.keys(flat), ...Object.keys(entries)])) {
      const old = entries[p];
      if (!PATH.test(p) || same(old && old[1], flat[p])) continue;
      out[p] = [Math.max(now, old ? old[0] + 1 : 0), flat[p] ?? null];
    }
    return out;
  }
  /** Marcos Regel vom 22.12.2026: zwei Stop-Losses statt einem. Eine früher gespeicherte Eins gilt nicht mehr, eine später gewählte bleibt. */
  const TWO_STOPS = Date.UTC(2026, 11, 22, 11, 49), oldStop = e => !e || (e[1] === 1 && e[0] < TWO_STOPS);
  function newRules(user, entries) {
    const old = user.rules.maxStops === 1 && oldStop(entries['rule/maxStops']);
    if (old) delete user.rules.maxStops;
    delete user.rules.reentryMin;
    return old;
  }
  /** „iPhone“ war in 0.23.0 ein Schlagwort und ist seitdem ein Ort. Wo schon ein Ort steht, bleibt beides, wie es ist. */
  function phoneIsPlace(user) {
    let moved = false;
    for (const [id, n] of Object.entries(user.notes)) {
      if (!(n.tags || []).includes('iPhone') || (user.marks[id] || {}).place) continue;
      (user.marks[id] ||= {}).place = 'phone'; n.tags = n.tags.filter(x => x !== 'iPhone'); moved = true;
    }
    return moved;
  }
  /** Der neuere Eintrag gewinnt. Bei gleicher Zeit entscheidet der Inhalt, damit beide Geräte gleich ausgehen. */
  function merge(a, b) {
    const out = { ...a };
    for (const p of Object.keys(b || {})) {
      const n = b[p], o = out[p];
      if (!PATH.test(p) || !Array.isArray(n) || !Number.isFinite(n[0])) continue;
      if (!o || n[0] > o[0] || (n[0] === o[0] && JSON.stringify(n[1]) > JSON.stringify(o[1]))) out[p] = [n[0], n[1] ?? null];
    }
    return out;
  }
  /** Baut aus den Einträgen wieder die Eingaben. Was nicht passt, wird ausgelassen. */
  function expand(entries, scene) {
    const user = { marks: {}, notes: {}, checks: [], rules: {}, pics: {}, tones: {}, reviews: {}, ideas: {}, scene };
    for (const p of Object.keys(entries)) {
      const v = entries[p][1], [kind, id, k] = p.split('/');
      if (v === null || !PATH.test(p) || id === '__proto__') continue;
      if (kind === 'mark' && typeof v === 'string') (user.marks[id] ||= {})[k] = v;
      if (kind === 'note' && (k === 'text' || k === 'exit' ? typeof v === 'string' : k === 'outs' ? Number.isInteger(v) : Array.isArray(v))) (user.notes[id] ||= { text: '', tags: [] })[k] = Array.isArray(v) ? v.map(String) : v;
      if (kind === 'check' && typeof v === 'object' && v.id === id) user.checks.push(v);
      if (kind === 'bild' && typeof v === 'object' && /^[\w-]{1,60}$/.test(v.trade) && Number.isFinite(v.ts)) user.pics[id] = { trade: v.trade, ts: v.ts, ...(['ein', 'auf', 'ab', 'aus'].includes(v.art) ? { art: v.art } : {}), ...(/^[A-Z][A-Z0-9.:!_]{1,24}$/.test(v.sym) ? { sym: v.sym } : {}) };
      if (kind === 'ton' && typeof v === 'object' && /^[\w-]{1,60}$/.test(v.trade) && Number.isFinite(v.ts)) user.tones[id] = { trade: v.trade, ts: v.ts, sec: Number.isFinite(v.sec) ? v.sec : 0, ...(v.art === 'aus' ? { art: v.art } : {}), ...(typeof v.said === 'string' ? { said: v.said } : {}), ...(v.used === true ? { used: true } : {}) };
      if (kind === 'nach' && typeof v === 'object' && Number.isFinite(v.at) && ['title', 'good', 'seen', 'next', 'key'].every(k => typeof v[k] === 'string')) user.reviews[id] = { title: v.title, good: v.good, seen: v.seen, next: v.next, at: v.at, key: v.key, pics: Number.isInteger(v.pics) ? v.pics : 0 };
      if (kind === 'bot' && typeof v === 'object' && Number.isFinite(v.at) && Array.isArray(v.trades)) user.bot = { ...v, trades: v.trades.filter(t => t && Number.isFinite(t.ts) && ['long', 'short'].includes(t.dir)) };
      if (kind === 'idee' && v === 'on') user.ideas[id] = v;
      if (kind === 'rule' && Number.isInteger(v) && v >= 1 && !(id === 'maxStops' && oldStop(entries[p]))) user.rules[id] = v;
    }
    user.checks.sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
    return user;
  }

  // ── Verschlüsselung, passend zu Sealed.cs im Windows-Programm (AES-256-GCM, Zweck mitgeschützt) ──
  const b64 = b => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const url64 = b => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unurl64 = s => un64(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4));
  const keyId = async raw => [...new Uint8Array(await crypto.subtle.digest('SHA-256', raw))].slice(0, 4).map(x => x.toString(16).padStart(2, '0')).join('');
  const aes = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function seal(text, raw, purpose) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(purpose) }, await aes(raw), enc.encode(text)));
    return JSON.stringify({ format: FORMAT, v: 1, purpose, kid: await keyId(raw), iv: b64(iv), data: b64(data) });
  }
  async function open(sealed, raw, purpose) {
    const f = JSON.parse(sealed);
    if (f.format !== FORMAT || f.v !== 1 || f.purpose !== purpose) throw new Error('Unbekannte Datei im Tagebuch-Ordner.');
    if (f.kid !== await keyId(raw)) throw Object.assign(new Error('Der PC wurde neu gekoppelt. Bitte koppel das iPhone noch einmal.'), { code: 'key' });
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(f.iv), additionalData: enc.encode(purpose) }, await aes(raw), un64(f.data)));
  }

  /** Liest den Inhalt des QR-Codes. Akzeptiert den ganzen Link oder nur den Teil hinter „koppeln=“. */
  function parsePairing(text) {
    try {
      const s = String(text).replace(/[\s\u200b-\u200d\ufeff]+/g, ''), m = /koppeln=([\w-]{40,})/.exec(s) || /^["„“]?([\w-]{40,})["“”]?$/.exec(s), p = JSON.parse(new TextDecoder().decode(unurl64(m[1])));
      return p.v === 1 && /^[0-9a-f]{16}$/.test(p.id) && unurl64(p.key).length === 32 && /^[0-9a-f-]{36}$/i.test(p.client) ? { id: p.id, key: p.key, client: p.client } : null;
    } catch { return null; }
  }

  // ── iPhone: Anmeldung bei Microsoft (ohne Passwort in der App) und Zugriff auf den eigenen Ordner ──
  const LOGIN = 'https://login.microsoftonline.com/common/oauth2/v2.0', SCOPE = 'Files.ReadWrite offline_access', GRAPH = 'https://graph.microsoft.com/v1.0/me/drive', FOLDER = 'Trading-Tagebuch Abgleich';
  const PAIR = 'tagebuch333.kopplung', AUTH = 'tagebuch333.anmeldung', PKCE = 'tagebuch333.pkce', KONTO = 'tagebuch333.konto', DAY = 864e5;
  const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set = (k, v) => (v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)));
  const home = () => location.origin + location.pathname.replace(/[^/]*$/, ''), signInAgain = () => Object.assign(new Error('Bitte melde dich wieder bei Microsoft an.'), { code: 'login' });
  /** Leitet zu Microsoft. Mit silent zeigt Microsoft nie etwas an, sondern leitet sofort zurück, mit Anmeldung oder mit Fehler. */
  async function signIn(silent) {
    const rand = n => url64(crypto.getRandomValues(new Uint8Array(n))), verifier = rand(48), state = rand(16);
    const who = (get(KONTO) || {}).name;
    set(PKCE, { verifier, state, ...(silent ? { back: location.hash } : {}) });
    const challenge = url64(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(verifier))));
    location.assign(`${LOGIN}/authorize?${new URLSearchParams({ client_id: get(PAIR).client, response_type: 'code', redirect_uri: home(), scope: SCOPE + ' openid profile', response_mode: 'query', state, code_challenge: challenge, code_challenge_method: 'S256', ...(silent ? { prompt: 'none' } : {}), ...(who ? { login_hint: who } : {}) })}`);
  }
  /** Microsoft lässt die Anmeldung von Web-Apps nach 24 Stunden ablaufen, auch wenn sie ständig benutzt wird. Solange das iPhone bei Microsoft
      noch angemeldet ist, holt ein kurzer Umweg über die Anmeldeseite ohne Eingabe eine neue. Gibt true zurück, wenn der Umweg beginnt. */
  async function renew(idle) {
    const k = get(KONTO), t = get(AUTH), now = Date.now();
    if (!get(PAIR) || !k || k.ask || now - (k.tried || 0) < 5 * 60000 || (t && now - k.since < DAY * 5 / 6)) return false;
    try { await load('https://login.microsoftonline.com/common/v2.0/.well-known/openid-configuration', { mode: 'no-cors', cache: 'no-store' }); } catch { return false; } // Ohne Internet nie die App verlassen
    if (!idle()) return false;
    set(KONTO, { ...k, tried: now }); await signIn(true); return true;
  }
  // Das iPhone friert Seiten im Hintergrund ein. Ohne Frist bliebe ein unterbrochener Abruf für immer hängen.
  const load = (url, o) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 30000); return fetch(url, { ...o, signal: c.signal }).catch(e => { throw e.name === 'AbortError' ? new Error('OneDrive hat zu lange nicht geantwortet. Das Tagebuch versucht es gleich wieder.') : e; }).finally(() => clearTimeout(t)); };
  async function token(extra) {
    const r = await load(LOGIN + '/token', { method: 'POST', body: new URLSearchParams({ client_id: get(PAIR).client, scope: SCOPE, ...extra }) }), j = await r.json().catch(() => ({}));
    if (!r.ok) { if (['invalid_grant', 'interaction_required', 'login_required', 'consent_required'].includes(j.error)) { set(AUTH, null); throw signInAgain(); } throw new Error('Die Anmeldung bei Microsoft hat nicht geklappt' + (j.error ? ` (${j.error}).` : '.')); }
    const t = { access: j.access_token, refresh: j.refresh_token || extra.refresh_token, until: Date.now() + (j.expires_in - 120) * 1000 };
    set(AUTH, t);
    if (extra.code) { let name; try { const c = JSON.parse(new TextDecoder().decode(unurl64(j.id_token.split('.')[1]))); name = c.preferred_username || c.email; } catch { /* Ohne Namen geht es auch, solange nur ein Konto angemeldet ist */ } set(KONTO, { name, since: Date.now() }); }
    return t.access;
  }
  /** Schließt die Anmeldung ab, wenn Microsoft zur App zurückleitet. */
  async function returned() {
    const q = new URLSearchParams(location.search);
    if (!q.has('state') || !(q.has('code') || q.has('error'))) return;
    const p = get(PKCE), quiet = p && p.back !== undefined && p.state === q.get('state'); set(PKCE, null);
    history.replaceState(null, '', home() + (quiet ? p.back : '#mehr'));
    if (quiet && q.has('error')) { if (/_required$|select/.test(q.get('error'))) set(KONTO, { ...get(KONTO), ask: true }); return; } // Erst nach einer Anmeldung von Hand wieder versuchen
    if (q.has('error')) throw new Error('Die Anmeldung bei Microsoft wurde abgebrochen.');
    if (!p || p.state !== q.get('state') || !get(PAIR)) throw new Error('Die Anmeldung gehörte nicht zu dieser App. Bitte versuche es noch einmal.');
    await token({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: home(), code_verifier: p.verifier });
  }
  async function bearer() {
    const t = get(AUTH);
    if (!t) throw signInAgain();
    return t.until > Date.now() ? t.access : token({ grant_type: 'refresh_token', refresh_token: t.refresh });
  }
  async function graph(method, path, body) {
    const r = await load(GRAPH + path, { method, body, cache: 'no-store', headers: { Authorization: 'Bearer ' + await bearer(), ...(body ? { 'Content-Type': 'application/json' } : {}) } });
    if (r.status === 404) return null;
    if (r.status === 401) { const t = get(AUTH); if (t) set(AUTH, { ...t, until: 0 }); }
    if (!r.ok) { let code = ''; try { code = (await r.json()).error.code; } catch { /* ohne Angabe */ } throw new Error(`OneDrive antwortet nicht wie erwartet (${[r.status, code].filter(Boolean).join(', ')}).`); }
    return r;
  }
  const item = name => '/root:/' + [FOLDER, get(PAIR).id, name].map(encodeURIComponent).join('/');
  /** Liest eine Datei aus dem gekoppelten Ordner, oder null, wenn es sie nicht gibt. */
  async function fetchFile(name) {
    const meta = await graph('GET', item(name)); if (!meta) return null;
    const link = (await meta.json())['@microsoft.graph.downloadUrl'], file = link ? await load(link, { cache: 'no-store' }) : await graph('GET', item(name) + ':/content');
    if (!file || !file.ok) throw new Error('Die Datei vom PC ließ sich nicht laden.');
    return file.text();
  }
  // kind: bild oder ton (Sprachnotiz)
  const putPic = async (id, data, kind = 'bild') => { await graph('PUT', item(`${kind}-${id}.json`) + ':/content', await seal(data, unurl64(get(PAIR).key), `${kind}:${id}`)); };
  const getPic = async (id, kind = 'bild') => { const f = await fetchFile(`${kind}-${id}.json`); return f && open(f, unurl64(get(PAIR).key), `${kind}:${id}`); };
  /** Legt den eigenen Stand ab und liefert den des PCs, oder null, wenn der PC noch nichts abgelegt hat. */
  async function exchange(mine) {
    const p = get(PAIR), raw = unurl64(p.key), file = await fetchFile('pc.json');
    if (file === null) throw Object.assign(new Error('Vom PC liegt noch nichts in OneDrive. Ist es dasselbe Microsoft-Konto, und ist das Tagebuch auf dem PC geöffnet?'), { code: 'empty' });
    const theirs = JSON.parse(await open(file, raw, 'pc'));
    await graph('PUT', item('phone.json') + ':/content', await seal(mine(theirs), raw, 'phone'));
    return theirs;
  }
  /** Zugänge, die der PC auf Klick übergibt, oder null, wenn keine bereitliegen. drop löscht sie nach der Übernahme aus OneDrive. */
  const access = { get: async () => { const f = await fetchFile('zugang.json'); return f && JSON.parse(await open(f, unurl64(get(PAIR).key), 'zugang')); }, drop: () => graph('DELETE', item('zugang.json')) };
  const phone = { access, pairing: () => get(PAIR), signedIn: () => !!get(AUTH), signIn, returned, exchange, putPic, getPic, renew, pair: p => { set(PAIR, p); set(AUTH, null); }, unpair: () => { set(PAIR, null); set(AUTH, null); set(KONTO, null); }, code: () => url64(enc.encode(JSON.stringify({ v: 1, ...get(PAIR) }))) };

  root.TB = root.TB || {};
  root.TB.sync = { newRules, phoneIsPlace, track, merge, expand, flatten, seal, open, parsePairing, unurl64, phone };
  if (typeof module !== 'undefined') module.exports = root.TB.sync;
})(typeof window !== 'undefined' ? window : globalThis);
