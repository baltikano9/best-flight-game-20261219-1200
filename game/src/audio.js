/* audio.js - WebAudio engine hum and effects. Nothing starts until the first user interaction (Sfx.unlock). */
const Sfx = (function () {
  'use strict';
  const S = { muted: false };
  let ctx = null, master = null, noiseBuf = null, eng = null;

  function makeNoise() {
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < len; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = (seed / 4294967296) * 2 - 1; }
    return buf;
  }

  function buildEngine() {
    const out = ctx.createGain(); out.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 70;
    const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 105;
    const g1 = ctx.createGain(); g1.gain.value = 0.5;
    const g2 = ctx.createGain(); g2.gain.value = 0.22;
    const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.7;
    const ng = ctx.createGain(); ng.gain.value = 0.18;
    o1.connect(g1); o2.connect(g2); n.connect(bp); bp.connect(ng);
    g1.connect(lp); g2.connect(lp); ng.connect(lp); lp.connect(out); out.connect(master);
    o1.start(); o2.start(); n.start();
    eng = { out: out, lp: lp, o1: o1, o2: o2, bp: bp };
  }

  /** Call from a user gesture; creates the audio graph once and resumes it if suspended. */
  S.unlock = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = S.muted ? 0 : 0.6; master.connect(ctx.destination);
      noiseBuf = makeNoise();
      buildEngine();
    } catch (e) { ctx = null; }
  };

  S.setMuted = function (m) {
    S.muted = m;
    if (master) master.gain.setTargetAtTime(m ? 0 : 0.6, ctx.currentTime, 0.03);
  };

  /** Keep the engine pitch and loudness in step with throttle and airspeed. */
  S.engine = function (throttle, speed, on) {
    if (!eng) return;
    const t = ctx.currentTime;
    const f = 52 + throttle * 62 + speed * 0.5;
    eng.o1.frequency.setTargetAtTime(f, t, 0.08);
    eng.o2.frequency.setTargetAtTime(f * 1.51, t, 0.08);
    eng.lp.frequency.setTargetAtTime(350 + throttle * 1500 + speed * 6, t, 0.1);
    eng.bp.frequency.setTargetAtTime(600 + speed * 12, t, 0.1);
    eng.out.gain.setTargetAtTime(on ? 0.08 + throttle * 0.09 : 0, t, 0.15);
  };

  function tone(freq, type, dur, vol, slideTo, delay) {
    if (!ctx) return;
    const t0 = ctx.currentTime + (delay || 0);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + 0.05);
  }

  function burst(dur, vol, f0, f1, type) {
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const n = ctx.createBufferSource(); n.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type || 'lowpass';
    f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    n.connect(f); f.connect(g); g.connect(master); n.start(t0); n.stop(t0 + dur + 0.05);
  }

  S.click = function () { tone(660, 'square', 0.06, 0.08, 880); };
  S.chime = function () { tone(880, 'sine', 0.35, 0.2); tone(1318, 'sine', 0.5, 0.18, null, 0.09); };
  S.miss = function () { tone(220, 'triangle', 0.3, 0.16, 140); };
  S.whistle = function () { tone(2100, 'sine', 1.5, 0.1, 520); };
  S.thump = function () { burst(0.35, 0.7, 500, 80); tone(90, 'sine', 0.3, 0.4, 40); };
  S.tree = function () { burst(0.18, 0.5, 2500, 400); };
  S.warn = function () { tone(920, 'square', 0.09, 0.07); };
  S.crash = function (sea) {
    if (sea) { burst(0.9, 0.8, 1800, 200, 'bandpass'); tone(70, 'sine', 0.6, 0.3, 35); }
    else { burst(1.5, 0.9, 2400, 90); tone(60, 'sawtooth', 0.9, 0.35, 30); }
  };
  S.fanfare = function () { [523, 659, 784, 1046].forEach((f, i) => tone(f, 'triangle', 0.35, 0.16, null, i * 0.12)); };

  return S;
})();
