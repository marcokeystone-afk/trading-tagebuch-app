// Natürliche Stimme von ElevenLabs. Am PC holt das Programm den Ton (Speaker.cs), das iPhone fragt mit eigenem Schlüssel direkt. Abgespielt und aufgehoben wird hier.
(function (root) {
  'use strict';
  const HOST = 'https://api.elevenlabs.io/v1', MODEL = 'eleven_v4', KEY = 'tagebuch333.stimme.schluessel', COUNT = 'tagebuch333.stimme.zeichen';
  // Im Abo „Starter“ stecken 75.000 Zeichen im Monat. Fest geteilt: 25.000 hier, 50.000 auf dem PC (Speaker.cs)
  const LIMIT = 25000, MAX = 4800, KEEP = 40, STORE = 'tagebuch333stimme'; // Ohne Bindestrich, damit sw.js ihn beim Aufräumen nicht anfasst

  const get = k => { try { return JSON.parse(root.localStorage.getItem(k)); } catch { return null; } }, set = (k, v) => (v == null ? root.localStorage.removeItem(k) : root.localStorage.setItem(k, JSON.stringify(v)));
  const month = () => new Date().toISOString().slice(0, 7), book = () => get(COUNT) || {}, add = (m, n) => { const b = book(); b[m] = (b[m] || 0) + n; set(COUNT, b); };
  const status = () => ({ login: !!get(KEY), used: book()[month()] || 0, limit: LIMIT }), fail = (t, free) => Object.assign(new Error(t), { free });

  /** Was ElevenLabs zu einem Fehler sagt, in einfachen Worten. Dieselben Fälle wie in Speaker.cs. */
  function why(status, said) {
    if (/insufficient_credits|quota_exceeded/.test(said)) return 'Dein Guthaben bei ElevenLabs ist für diesen Monat aufgebraucht.';
    if (/subscription_required|paid_plan_required|feature_not_available/.test(said)) return 'Diese Stimme braucht bei ElevenLabs das Abo „Starter“.';
    if (/insufficient_permissions|missing_permissions/.test(said)) return 'Dem Schlüssel fehlt eine Berechtigung. Er braucht bei ElevenLabs „Text to Speech“ und „Voices“ zum Lesen.';
    if (status === 401 || status === 403) return 'ElevenLabs nimmt diesen Schlüssel nicht an. Prüfe, ob er vollständig ist und noch gilt.';
    if (status === 404) return 'Diese Stimme gibt es bei ElevenLabs nicht mehr. Wähle in den Einstellungen eine andere.';
    if (status === 429) return 'ElevenLabs bremst gerade. Versuche es gleich noch einmal.';
    return `ElevenLabs meldet einen Fehler (${status}). Versuche es später noch einmal.`;
  }
  async function call(key, path, body) {
    let r;
    try { r = await root.fetch(HOST + path, { method: body ? 'POST' : 'GET', headers: { 'xi-api-key': key, ...(body ? { 'content-type': 'application/json' } : {}) }, body, signal: AbortSignal.timeout(90000), redirect: 'error', referrerPolicy: 'no-referrer' }); if (r.ok) return body ? await r.blob() : await r.json(); }
    catch { throw fail('Die Verbindung zu ElevenLabs hat nicht geklappt. Bist du im Internet?'); }
    throw fail(why(r.status, await r.text().catch(() => '')), true);
  }
  /** Die Stimmen aus dem Konto: zuerst eine, die „Tagebuch“ im Namen trägt, dann deutsche. Selbst entworfene haben oft keine Angabe zur Sprache. */
  function sort(all) {
    const ours = v => /tagebuch/i.test(v.name || ''), de = v => ours(v) || /^(de|ger)/i.test((v.labels || {}).language || '') || (v.verified_languages || []).some(l => /^de/i.test(l.language || ''));
    return all.filter(v => v && /^[A-Za-z0-9]{8,64}$/.test(v.voice_id)).sort((a, b) => ours(b) - ours(a)).map(v => ({ id: v.voice_id, name: String(v.name || 'Ohne Namen').slice(0, 60), de: de(v), own: v.category !== 'premade' })).sort((a, b) => b.de - a.de || b.own - a.own).slice(0, 30);
  }

  // ── iPhone: direkt zu ElevenLabs ──
  async function connect(key) {
    key = (key || get(KEY) || '').trim(); if (!/^[!-~]{20,200}$/.test(key)) throw fail(key ? 'Das sieht nicht nach einem Schlüssel von ElevenLabs aus.' : 'Das Feld ist leer.');
    const list = sort((await call(key, '/voices')).voices || []); set(KEY, key); return list;
  }
  async function speak(voice, text) {
    const key = get(KEY), m = month(); if (!key) throw fail('Es ist kein Schlüssel hinterlegt.');
    if ((book()[m] || 0) + text.length > LIMIT) throw fail('Das Vorlesen auf dem iPhone ist für diesen Monat aufgebraucht. Am PC geht es weiter.');
    add(m, text.length);
    try { return await call(key, `/text-to-speech/${voice}?output_format=mp3_44100_128`, JSON.stringify({ text, model_id: MODEL })); } catch (e) { if (e.free) add(m, -text.length); throw e; }
  }

  // ── Aufheben: Was schon einmal vorgelesen wurde, kostet kein zweites Mal ──
  const nameOf = async (voice, text) => './stimme/' + [...new Uint8Array(await root.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${MODEL} ${voice} ${text}`)))].map(x => x.toString(16).padStart(2, '0')).join('');
  async function kept(name) { try { const r = await (await root.caches.open(STORE)).match(name); return r ? await r.blob() : null; } catch { return null; } }
  async function keep(name, blob) { try { const c = await root.caches.open(STORE); await c.put(name, new Response(blob, { headers: { 'content-type': 'audio/mpeg' } })); for (const k of (await c.keys()).slice(0, -KEEP)) await c.delete(k); } catch { /* Kein Platz: dann wird es beim nächsten Mal neu geholt */ } }

  // ── Abspielen ──
  let el = null, turn = 0, url = null;
  const QUIET = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==';
  /** Muss direkt beim Antippen laufen: Das iPhone spielt später nur ab, was schon dabei einmal lief. */
  function unlock() { el ||= new root.Audio(); el.onended = el.onerror = null; el.src = QUIET; const p = el.play(); if (p) p.catch(() => {}); }
  function stop() { turn++; if (el) { el.onended = el.onerror = null; el.pause(); } if (url) { URL.revokeObjectURL(url); url = null; } }
  /** Holt den Ton und spielt ihn. fetchTone(voice, text) liefert einen Blob, started meldet den Beginn. Endet mit true, bei Abbruch mit false. */
  async function play(voice, text, fetchTone, started) {
    stop(); const mine = turn; unlock();
    if (text.length > MAX) text = text.slice(0, text.lastIndexOf('. ', MAX - 1) + 1) || text.slice(0, MAX);
    const name = await nameOf(voice, text); let tone = await kept(name);
    if (!tone) { tone = await fetchTone(voice, text); keep(name, tone); }
    if (turn !== mine) return false;
    return new Promise((ok, no) => {
      const bad = () => { if (turn === mine) no(fail('Der Ton ließ sich nicht abspielen. Tippe noch einmal auf „Anhören“.')); else ok(false); };
      url = URL.createObjectURL(tone); el.src = url; el.onended = () => ok(true); el.onerror = bad; el.play().then(() => turn === mine && started(), bad);
    });
  }

  root.TB.stimme = { status, connect, speak, why, sort, play, stop, unlock, off: () => set(KEY, null), LIMIT, MODEL };
  if (typeof module !== 'undefined') module.exports = root.TB.stimme;
})(typeof window !== 'undefined' ? window : globalThis);
