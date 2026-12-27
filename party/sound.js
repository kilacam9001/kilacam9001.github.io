// Every sound on the TV, made on the spot with WebAudio. Card and chip sounds are the same everywhere;
// anything musical is played on the room's own instrument.
let ctx, out, wet, noise, room = 'saloon', tense = null;
let muted = false;
try { muted = localStorage.rhMute === '1'; } catch {}
const listeners = new Set();

function boot() {
  if (ctx) return;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.connect(ctx.destination);
  out = ctx.createGain(); out.gain.value = muted ? 0 : .8; out.connect(comp);
  const n = ctx.sampleRate * 2;
  noise = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  // a small room, so nothing sounds like a bare oscillator
  const len = ctx.sampleRate * 1.3 | 0, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const a = ir.getChannelData(c); for (let i = 0; i < len; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.4); }
  const conv = ctx.createConvolver(); conv.buffer = ir;
  wet = ctx.createGain(); wet.gain.value = .22; wet.connect(conv).connect(out);
}
const rnd = (a, b) => a + Math.random() * (b - a);

function env(t, vol, attack, dur, pan = 0, send = 1) {
  const g = ctx.createGain(), p = ctx.createStereoPanner(); p.pan.value = pan;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + attack + dur);
  g.connect(p); p.connect(out); if (send) p.connect(wet);
  return g;
}
function tone(f, t, { vol = .1, dur = .3, type = 'sine', to, attack = .003, pan, detune = 0, cut, send } = {}) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = detune;
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  let node = o;
  if (cut) { const l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.setValueAtTime(cut, t); l.frequency.exponentialRampToValueAtTime(Math.max(200, cut * .25), t + dur); node = o.connect(l); }
  node.connect(env(t, vol, attack, dur, pan, send)); o.start(t); o.stop(t + attack + dur + .05);
}
function hiss(t, { vol = .1, dur = .1, f = 3000, to, q = .8, type = 'bandpass', attack = .004, pan, send } = {}) {
  const s = ctx.createBufferSource(); s.buffer = noise;
  const b = ctx.createBiquadFilter(); b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (to) b.frequency.exponentialRampToValueAtTime(to, t + dur);
  s.connect(b).connect(env(t, vol, attack, dur, pan, send)); s.start(t, Math.random()); s.stop(t + attack + dur + .05);
}

// the house instrument of each room
const hz = m => 440 * 2 ** ((m - 69) / 12);
const instrument = {
  skyline(m, t, v = 1, d = 1.4) {           // vibraphone
    tone(hz(m), t, { vol: .13 * v, dur: d }); tone(hz(m) * 4, t, { vol: .025 * v, dur: d * .25 }); tone(hz(m) * 1.003, t, { vol: .04 * v, dur: d });
  },
  riviera(m, t, v = 1, d = .7) {            // plucked mandolin, struck twice
    for (const k of [0, .055]) { tone(hz(m), t + k, { type: 'triangle', vol: .11 * v, dur: d, cut: 5200, detune: k ? 6 : -5 }); hiss(t + k, { vol: .012 * v, dur: .02, f: 4200 }); }
  },
  saloon(m, t, v = 1, d = .8) {             // a bar piano nobody has tuned
    for (const c of [-11, 9]) tone(hz(m), t, { type: 'sawtooth', vol: .045 * v, dur: d, cut: 3000, detune: c });
    tone(hz(m) * 2, t, { vol: .03 * v, dur: d * .5, detune: 7 }); hiss(t, { vol: .02 * v, dur: .025, f: 1500 });
  },
  nightclub(m, t, v = 1, d = .4) {          // soft synth stab with an echo
    for (const [k, g] of [[0, 1], [.19, .35], [.38, .14]]) for (const c of [-9, 0, 9]) tone(hz(m), t + k, { type: 'sawtooth', vol: .035 * v * g, dur: d, cut: 2600, detune: c, pan: k ? (k > .2 ? .5 : -.5) : 0 });
  },
};
const key = { skyline: 58, riviera: 62, saloon: 60, nightclub: 57 };
const play = (steps, gap, v = 1, d) => { const t = ctx.currentTime; steps.forEach((s, i) => [s].flat().forEach(n => instrument[room](key[room] + n, t + i * gap, v, d))); };

function chip(t, v = 1, pan = 0) {
  const f = rnd(2700, 3500);
  for (const [k, g] of [[1, 1], [1.51, .6], [2.24, .35]]) tone(f * k, t, { vol: .035 * v * g, dur: rnd(.03, .06), attack: .001, pan });
  hiss(t, { vol: .05 * v, dur: .018, f: 5200, attack: .001, pan });
}
function chips(n, v = 1, over = .32, pan = 0) { const t = ctx.currentTime; for (let i = 0; i < n; i++) chip(t + (i / n) ** .8 * over + rnd(0, .02), v * rnd(.6, 1), pan + rnd(-.15, .15)); }

const sounds = {
  join({ seat = 0 } = {}) { const t = ctx.currentTime; tone(260, t, { vol: .16, dur: .09, to: 720 }); instrument[room](key[room] + [0, 4, 7, 12, 14, 16, 19, 24][seat % 8], t + .07, 1); },
  leave() { play([7, 0], .13, .5); },
  slide({ pan = 0, v = 1 } = {}) { hiss(ctx.currentTime, { vol: .15 * v, dur: .13, f: 1500, to: 4600, q: .6, attack: .03, pan }); },
  flip({ pan = 0, v = 1 } = {}) { const t = ctx.currentTime; hiss(t, { vol: .13 * v, dur: .07, f: 2600, to: 6000, attack: .02, pan }); hiss(t + .1, { vol: .24 * v, dur: .035, f: 1500, attack: .001, pan }); tone(150, t + .1, { vol: .09 * v, dur: .05, to: 80, pan }); },
  chips({ amount = 1, pan = 0 } = {}) { chips(Math.min(9, 2 + amount), 1, .28, pan); },
  sweep() { chips(12, .6, .55); hiss(ctx.currentTime, { vol: .05, dur: .5, f: 900, to: 2200, attack: .1 }); },
  knock({ pan = 0 } = {}) { const t = ctx.currentTime; for (const k of [0, .15]) { tone(190, t + k, { vol: .3, dur: .08, to: 85, attack: .001, pan }); hiss(t + k, { vol: .13, dur: .03, f: 700, q: 1, attack: .001, pan }); } },
  fold({ pan = 0 } = {}) { hiss(ctx.currentTime, { vol: .12, dur: .2, f: 2600, to: 900, q: .6, attack: .03, pan }); },
  turn() { play([12, 19], .1, .75); },
  tick({ last } = {}) { const t = ctx.currentTime; tone(last ? 1150 : 860, t, { vol: .13, dur: .05, attack: .001 }); hiss(t, { vol: .05, dur: .015, f: 2600, attack: .001 }); tone(last ? 575 : 430, t, { vol: .08, dur: .07, attack: .001 }); },
  allin() { const t = ctx.currentTime; tone(95, t, { vol: .5, dur: .9, to: 34 }); hiss(t, { vol: .16, dur: .5, f: 300, to: 90, type: 'lowpass' }); chips(16, 1, .7); instrument[room](key[room] - 12, t + .04, 1.3, 1.6); instrument[room](key[room] - 5, t + .04, 1, 1.6); },
  blinds() { play([0, 5, 12], .16, .9); },
  react() { const t = ctx.currentTime; tone(420, t, { vol: .1, dur: .07, to: 900 }); },
  // someone said something: a soft tap and one quiet note
  chat() { const t = ctx.currentTime; tone(330, t, { vol: .05, dur: .06, to: 520 }); instrument[room](key[room] + 19, t + .04, .28, .5); },
  // last hand: two slow bell strokes, an octave apart
  last() { play([[0, 7], [12, 19]], .34, 1, 1.5); },
  // one player's chips being counted out, a step higher each time
  tally({ secs = 1, step = 0, last } = {}) {
    const t = ctx.currentTime, n = Math.round(secs * (last ? 16 : 12)); for (let i = 0; i < n; i++) chip(t + (i / n) ** .8 * secs, last ? .9 : .7, rnd(-.2, .2));
    if (!last) instrument[room](key[room] + [0, 2, 4, 5, 7, 9, 11, 12][step % 8], t + secs, .75, .7);
  },
  win({ big } = {}) { play(big ? [0, 4, 7, 12, [7, 16], [12, 19, 24]] : [[0, 7], [4, 12]], big ? .115 : .14, 1.05, big ? 1.6 : 1); if (big) setTimeout(() => ctx && chips(18, .8, 1.1), 1100); },
  out() { play([7, 6, 5, [0, -12]], .22, .9, .9); },
  podium() { play([[0, 7], [0, 7], [0, 7], [5, 12], [7, 14], [12, 16, 19, 24]], .19, 1.1, 1.4); },
  start() { play([0, 7, 12, 16], .1, 1); hiss(ctx.currentTime + .1, { vol: .08, dur: .5, f: 1200, to: 5000, attack: .2 }); },
  // a heartbeat that quickens over a low hum, and stops dead as the card turns over
  tension({ secs = 2.4, level = 1 } = {}) {
    sounds.calm();
    const t = ctx.currentTime, bus = ctx.createGain(); bus.gain.value = 1; bus.connect(out);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(140, t); f.frequency.exponentialRampToValueAtTime(700 + 500 * level, t + secs); f.Q.value = 4;
    const g = ctx.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.05 + .025 * level, t + secs);
    const os = [0, 7, 12].map((s, i) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz(key[room] - 24 + s); o.detune.value = [-6, 5, 9][i]; o.connect(f); o.start(t); o.stop(t + secs + .1); return o; });
    f.connect(g).connect(bus);
    for (let x = .05, gap = .62; x < secs - .1; x += gap, gap *= .9) for (const [k, v] of [[0, 1], [.13, .6]]) {
      const o = ctx.createOscillator(), e = ctx.createGain(); o.frequency.setValueAtTime(74, t + x + k); o.frequency.exponentialRampToValueAtTime(38, t + x + k + .12);
      e.gain.setValueAtTime(0, t + x + k); e.gain.linearRampToValueAtTime(.42 * v, t + x + k + .008); e.gain.exponentialRampToValueAtTime(.0001, t + x + k + .16);
      o.connect(e).connect(bus); o.start(t + x + k); o.stop(t + x + k + .2); os.push(o);
    }
    tense = { bus, os };
  },
  calm() { if (!tense) return; tense.bus.gain.setTargetAtTime(0, ctx.currentTime, .015); const { os } = tense; tense = null; setTimeout(() => os.forEach(o => { try { o.stop(); } catch {} }), 150); },
};

export const sound = {
  unlock() { boot(); return ctx?.resume(); },
  get ready() { return ctx?.state === 'running'; },
  get muted() { return muted; },
  world(id) { if (instrument[id]) room = id; },
  play(name, o) { if (ctx?.state === 'running') try { sounds[name](o); } catch (e) { console.warn('sound', name, e.message); } },
  mute(on = !muted) { muted = on; try { localStorage.rhMute = on ? '1' : '0'; } catch {} if (ctx) out.gain.setTargetAtTime(on ? 0 : .8, ctx.currentTime, .02); listeners.forEach(f => f(on)); },
  onMute(f) { listeners.add(f); f(muted); },
};
