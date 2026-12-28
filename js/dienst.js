// Meldungen bei geschlossener App: verbindet das iPhone mit dem eigenen Dienst im Internet (dienst/). Hier liegen nur seine Adresse und das selbst gewählte Kennwort, kein Schlüssel von Capital.com.
(function (root) {
  'use strict';
  const TB = root.TB, KEY = 'tagebuch333.dienst';
  const get = () => { try { return JSON.parse(root.localStorage.getItem(KEY)); } catch { return null; } }, set = v => (v ? root.localStorage.setItem(KEY, JSON.stringify(v)) : root.localStorage.removeItem(KEY));
  /** Adresse, wie Cloudflare sie zeigt, mit oder ohne https. null, wenn es keine ist. */
  function address(text) { try { const u = new URL(/^https?:/i.test(text.trim()) ? text.trim() : 'https://' + text.trim()); return u.protocol === 'https:' && u.hostname.endsWith('.workers.dev') ? u.origin : null; } catch { return null; } }
  async function call(d, method, path, body, wait = 20000) {
    let r; try { r = await root.fetch(d.url + path, { method, headers: { Authorization: 'Bearer ' + d.pass, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body), cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: AbortSignal.timeout(wait) }); }
    catch { throw new Error('Der Dienst ist nicht erreichbar. Stimmt die Adresse, und bist du im Internet?'); }
    const j = await r.json().catch(() => ({})); if (!r.ok || j.v !== 1) throw new Error(j.error || `Der Dienst antwortet nicht wie erwartet (${r.status}).`); return j;
  }
  const able = () => 'serviceWorker' in navigator && 'PushManager' in root && 'Notification' in root;
  const same = (sub, pub) => { const k = sub.options && sub.options.applicationServerKey, b = k && new Uint8Array(k), p = TB.sync.unurl64(pub); return !!b && b.length === p.length && b.every((x, i) => x === p[i]); };
  /** Speichert die Verbindung nur, wenn der Dienst das Kennwort annimmt. */
  async function connect(url, pass) { const a = address(url); if (!a) throw new Error('Das ist nicht die Adresse des Dienstes. Sie endet auf „workers.dev“.'); if (!pass) throw new Error('Das Kennwort fehlt.'); const d = { url: a, pass }, s = await call(d, 'GET', '/stand'); set(d); return s; }
  /** Verbindet ohne Kennwort: Das iPhone weist sich mit dem Zugang zu demselben Capital.com-Konto aus und bekommt dafür ein eigenes Kennwort. */
  async function join(url, login) {
    const a = address(url || ''); if (!a) throw new Error('Die Adresse des Dienstes fehlt.'); if (!login) throw new Error('Dafür muss Capital.com auf diesem iPhone verbunden sein.');
    const { pass } = await call({ url: a, pass: '' }, 'POST', '/anmelden', login, 40000); if (!pass) throw new Error('Der Dienst antwortet nicht wie erwartet.'); return connect(a, pass);
  }
  /** Schaltet Meldungen ein. Das iPhone verlangt dafür einen Tipp, und das Tagebuch muss vom Home-Bildschirm geöffnet sein. */
  async function on(state) {
    if (!able()) throw new Error('Meldungen gehen nur in AXIOM vom Home-Bildschirm.');
    if (await Notification.requestPermission() !== 'granted') throw new Error('Meldungen sind nicht erlaubt. Schalte sie in den iPhone-Einstellungen unter „Mitteilungen“ für AXIOM ein (bei einem älteren Symbol heißt es dort „Tagebuch“).');
    const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
    if (sub && !same(sub, state.pub)) { await sub.unsubscribe(); sub = null; }
    sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: TB.sync.unurl64(state.pub) });
    return call(get(), 'POST', '/meldungen', sub.toJSON());
  }
  /** Fragt den Stand ab. Hat das iPhone seine Anmeldung zu Meldungen erneuert, bekommt der Dienst die neue. here sagt, ob Meldungen auf diesem Gerät ankommen. */
  async function look() {
    const d = get(); let s = await call(d, 'GET', '/stand'), sub = null;
    if (able() && Notification.permission === 'granted') { const reg = await navigator.serviceWorker.getRegistration(); sub = reg && await reg.pushManager.getSubscription(); }
    if (sub && same(sub, s.pub) && s.on !== sub.endpoint) s = await call(d, 'POST', '/meldungen', sub.toJSON());
    return { ...s, here: !!sub && s.on === sub.endpoint };
  }
  /** Gibt dem Dienst die Teilziele der offenen Trades, siehe dienst/ziel.mjs. */
  const plan = p => call(get(), 'POST', '/plan', p);
  const probe = () => call(get(), 'POST', '/probe');
  /** Ein bestätigter Knopf am offenen Trade, siehe dienst/lenken.mjs. Ohne steps nur die offenen Positionen von eben. */
  const steer = (demo, steps) => call(get(), 'POST', '/lenken', { demo, steps }, 60000);
  /** Gold-Bot im Demokonto: { on } schaltet ihn, { risk } ändert sein Risiko je Trade, siehe dienst/bot.mjs. */
  const bot = q => call(get(), 'POST', '/bot', q, 60000);
  /** Verlustbremse { on, stop, all }, Tagesbremse { day } und Teilgewinn im Demokonto { auto }, im echten Konto { real, realAll, aim, put }, immer mit den Grenzen aus den Einstellungen (rules), siehe dienst/bremse.mjs. */
  const brake = q => call(get(), 'POST', '/bremse', q, 60000);
  /** Kurse eines Tages zu einem Trade des Bots, für den Chart. */
  const botBars = day => call(get(), 'POST', '/bot/kurse', { day }, 40000).then(r => r.bars);
  async function off() { const d = get(); set(null); if (d) await call(d, 'DELETE', '/meldungen').catch(() => {}); if (able()) { const reg = await navigator.serviceWorker.getRegistration(), sub = reg && await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } }

  TB.dienst = { address, linked: () => !!get(), connect, join, on, look, plan, probe, steer, bot, brake, botBars, off };
  if (typeof module !== 'undefined') module.exports = TB.dienst;
})(typeof window !== 'undefined' ? window : globalThis);
