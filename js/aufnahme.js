// Aufnahme über das Mikrofon, umgerechnet auf das, was die Spracherkennung auf dem PC braucht: ein Kanal, 16.000 Töne je Sekunde, 16 Bit.
(function (root) {
  'use strict';
  const TB = root.TB, RATE = 16000, MAX = 60, NOTE = 120; // Sekunden: Frage und Sprachnotiz, wie in Hearing.cs
  /** Beginnt eine Aufnahme. Ergebnis: { stop() } liefert den Ton als Base64, { drop() } verwirft ihn. full wird nach max Sekunden gerufen. */
  async function start(full, max = MAX) {
    const mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } }), rec = new MediaRecorder(mic), parts = [];
    rec.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    const over = new Promise(r => { rec.onstop = r; }), timer = setTimeout(full, max * 1000), end = async () => { clearTimeout(timer); if (rec.state !== 'inactive') rec.stop(); /* Manche iPhones melden das Ende nie */ await Promise.race([over, new Promise(r => setTimeout(r, 4000))]); mic.getTracks().forEach(t => t.stop()); };
    rec.start();
    return { drop: end, stop: async () => { await end(); if (!parts.length) throw new Error('Keine Aufnahme'); return pcm(await new Blob(parts, { type: rec.mimeType }).arrayBuffer(), max); } };
  }
  async function pcm(data, max) {
    const off = n => new OfflineAudioContext(1, n, RATE), raw = await off(1).decodeAudioData(data), ctx = off(Math.max(1, Math.min(Math.ceil(raw.duration * RATE), max * RATE))), src = ctx.createBufferSource();
    src.buffer = raw; src.connect(ctx.destination); src.start();
    const l = (await ctx.startRendering()).getChannelData(0), out = new Uint8Array(l.length * 2), v = new DataView(out.buffer);
    l.forEach((x, i) => v.setInt16(i * 2, Math.max(-1, Math.min(1, x)) * 32767, true));
    return b64(out);
  }
  const b64 = out => { let s = ''; for (let i = 0; i < out.length; i += 32768) s += String.fromCharCode(...out.subarray(i, i + 32768)); return btoa(s); };
  /** Macht aus dem Ton eine WAV-Datei, die PC und iPhone abspielen: { data: Base64, sec }. */
  function wav(tone) {
    const raw = Uint8Array.from(atob(tone), c => c.charCodeAt(0)), out = new Uint8Array(44 + raw.length), v = new DataView(out.buffer), text = (at, s) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i); };
    text(0, 'RIFF'); v.setUint32(4, 36 + raw.length, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, raw.length, true);
    out.set(raw, 44); return { data: b64(out), sec: Math.max(1, Math.round(raw.length / 2 / RATE)) };
  }
  TB.aufnahme = { start, wav, NOTE };
})(window);
