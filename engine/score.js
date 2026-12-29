// The music follows the chase. All loops of a track last whole bars of one tempo and one key, run together from the same moment and are only faded, always on a beat, so no change of mood can fall out of step.
// Another track: cut it with tools/music_pack.py and change the line below. Nothing else knows which song is playing
const KEY = /[#&]m=([\w-]{43})/.exec(location.hash)?.[1];
const TRACK = async () => {
  if (KEY && globalThis.crypto?.subtle) try { const raw = Uint8Array.from(atob(KEY.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)), b = new Uint8Array(await (await fetch(new URL('../music/private.bin', import.meta.url))).arrayBuffer()), k = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']); return { default: JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, k, b.slice(12)))) }; } catch { console.info('private music not opened, own music instead'); }
  return import('../music/original.js');
};
// one line per star: loop, loudness, how far the tone is open (Hz), extra presence (dB above 2.5 kHz)
const MOOD = [['calm', 1.80, 4600, 0], ['chase', 1.05, 1900, 0], ['chase', 1.16, 4200, 0], ['peak', 1.26, 7500, 0], ['peak', 1.38, 12000, 1.5], ['peak', 1.52, 20000, 3]];
export class Score {
  constructor(c, out) {
    this.c = c; this.level = -1; this.alt = -1; this.L = {}; this.ready = false; const F = (type, f) => { const q = c.createBiquadFilter(); q.type = type; q.frequency.value = f; return q; };
    this.mix = c.createGain(); this.mix.gain.value = 0.0001; this.tone = F('lowpass', 4200); this.tone.Q.value = 0.4; this.air = F('highshelf', 2500); this.muff = F('lowpass', 20000); this.muff.Q.value = 0.3; this.duck = c.createGain(); this.mix.connect(this.tone).connect(this.air).connect(this.muff).connect(this.duck).connect(out);
  }
  async load(track = TRACK) {
    try {
      const T = this.T = (await track()).default, B = {}; for (const q of T.loops) { const s = atob(q.data), u = new Uint8Array(s.length); for (let i = 0; i < u.length; i++) u[i] = s.charCodeAt(i); B[q.role] = await new Promise((ok, no) => { const p = this.c.decodeAudioData(u.buffer, ok, no); p?.catch?.(() => { }); }); }
      const t0 = this.t0 = this.c.currentTime + 0.12; for (const q of T.loops) { const s = this.c.createBufferSource(), g = this.c.createGain(); s.buffer = B[q.role]; s.loop = true; s.loopStart = T.pad; s.loopEnd = T.pad + q.bars * T.bar; g.gain.value = 0; s.connect(g).connect(this.mix); s.start(t0, T.pad); this.L[q.role] = { g: g.gain, len: q.bars * T.bar, on: 0 }; } this.ready = true; this.level = -1;
    } catch (e) { console.warn('music not loaded', e?.message || e); }
  }
  // the next beat, never closer than 30 ms
  beat() { const b = this.T.bar / 4, t = this.c.currentTime + 0.03; return Math.max(t, this.t0 + Math.ceil((t - this.t0) / b) * b); }
  play(role, t, tau) { for (const k in this.L) { const q = this.L[k], on = k === role ? 1 : 0; if (q.on !== on) { q.on = on; q.g.setTargetAtTime(on, t, on ? tau : tau * 1.15); } } }
  // called every frame; does something only when the stars change or the two calm parts take turns
  set(stars) {
    if (!this.ready) return; const up = stars > this.level, M = MOOD[stars], T = this.T, two = this.L.calm2; let role = M[0], swap = false; if (!stars && two) { const k = Math.floor((this.c.currentTime - this.t0 + 0.05) / two.len) % 2; swap = k !== this.alt; this.alt = k; if (k) role = 'calm2'; } if (stars === this.level && !swap) return;
    const t = this.beat(), first = this.level < 0, tau = first ? 0.8 : !stars && !swap ? 1.7 : swap && stars === this.level ? 1.1 : up ? 0.38 : 0.9; this.level = stars; this.role = role; this.play(role, t, tau); this.mix.gain.setTargetAtTime(M[1], t, tau); this.tone.frequency.setTargetAtTime(M[2], t, tau); this.air.gain.setTargetAtTime(M[3], t, tau);
  }
  // an impact, k = 0..1: down within about 30 ms, dull for a moment, then swelling back in one to one and a half seconds
  hit(k) { const t = this.c.currentTime, g = this.duck.gain, f = this.muff.frequency, back = t + 0.10 + 0.12 * k, tau = 0.30 + 0.20 * k; g.cancelScheduledValues(t); f.cancelScheduledValues(t); g.setTargetAtTime(0.55 - 0.40 * k, t, 0.012); f.setTargetAtTime(2600 - 1900 * k, t, 0.012); g.setTargetAtTime(1, back, tau); f.setTargetAtTime(20000, back, tau * 1.3); this.ducks = (this.ducks || 0) + 1; }
}
