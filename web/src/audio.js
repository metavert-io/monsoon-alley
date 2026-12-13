// The storm's sound, made in the browser (Web Audio, no recordings): rain as filtered noise (a hiss and a heavier patter,
// louder with the rain), wind as low rumbling noise that rises with its speed, thunder (a crack, then a long roll), the cables
// snapping, the sign crashing down, the tarp's water hitting the street, sparks. Starts on a click (browsers require it).
export function createAudio() {
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.connect(master);
  // noise buffers: white, and brown (integrated: deep)
  const len = ctx.sampleRate * 4, white = ctx.createBuffer(1, len, ctx.sampleRate), brown = ctx.createBuffer(1, len, ctx.sampleRate);
  { const w = white.getChannelData(0), b = brown.getChannelData(0); let last = 0; for (let i = 0; i < len; i++) { w[i] = Math.random() * 2 - 1; last = (last + 0.02 * w[i]) / 1.02; b[i] = last * 3.5; } }
  const loop = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
  const filter = (type, f, q = 0.7) => { const x = ctx.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
  const chain = (...nodes) => { for (let k = 0; k + 1 < nodes.length; k++) nodes[k].connect(nodes[k + 1]); return nodes[nodes.length - 1]; };
  // rain: a bright hiss and a heavy patter
  const hissG = ctx.createGain(), patG = ctx.createGain(); hissG.gain.value = 0; patG.gain.value = 0;
  chain(loop(white), filter('highpass', 1800), filter('lowpass', 9000), hissG, comp);
  chain(loop(white, 0.5), filter('bandpass', 700, 0.6), patG, comp);
  // wind: brown noise through a moving low-pass
  const windF = filter('lowpass', 300, 1.2), windG = ctx.createGain(); windG.gain.value = 0;
  chain(loop(brown), windF, windG, comp);
  // the neon's hum, faint
  const hum = ctx.createOscillator(), humG = ctx.createGain(); hum.type = 'sawtooth'; hum.frequency.value = 120; humG.gain.value = 0.004; chain(hum, filter('lowpass', 600), humG, comp); hum.start();
  const burst = (buf, { type = 'lowpass', f = 1000, q = 0.7, gain = 0.5, attack = 0.005, decay = 0.6, at = 0, rate = 1 } = {}) => {
    const t = ctx.currentTime + at, s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    chain(s, filter(type, f, q), g, comp); s.start(t, Math.random() * 3); s.stop(t + attack + decay + 0.05);
  };
  const ping = (freq, { gain = 0.2, decay = 0.8, at = 0 } = {}) => {
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * 0.92, t + decay);
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + decay); chain(o, g, comp); o.start(t); o.stop(t + decay + 0.05);
  };
  return {
    ctx,
    resume() { return ctx.resume(); },
    setMuted(m) { master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.05); },
    // rain (0..1+) and wind (m/s), followed smoothly
    set(rain, wind) {
      const t = ctx.currentTime;
      hissG.gain.setTargetAtTime(0.05 + 0.22 * Math.min(1.4, rain), t, 0.3);
      patG.gain.setTargetAtTime(0.03 + 0.18 * Math.min(1.4, rain), t, 0.3);
      windG.gain.setTargetAtTime(Math.min(0.5, 0.02 + wind * 0.035), t, 0.4);
      windF.frequency.setTargetAtTime(180 + wind * 55, t, 0.4);
    },
    // thunder: a crack (if close), then a long roll
    thunder(near = 0.6, delay = 1.2) {
      if (near > 0.5) burst(white, { type: 'bandpass', f: 1400, q: 0.5, gain: 0.5 * near, attack: 0.002, decay: 0.35, at: delay });
      burst(brown, { type: 'lowpass', f: 160, gain: 0.9, attack: 0.08, decay: 4.5, at: delay + 0.05, rate: 0.7 });
      burst(brown, { type: 'lowpass', f: 90, gain: 0.7, attack: 0.4, decay: 6, at: delay + 0.6, rate: 0.5 });
    },
    snap() { burst(white, { type: 'bandpass', f: 2600, q: 2, gain: 0.35, decay: 0.12 }); ping(900 + Math.random() * 400, { gain: 0.12, decay: 1.2 }); burst(white, { type: 'highpass', f: 3000, gain: 0.08, decay: 0.5, at: 0.02 }); },
    crash() {
      burst(brown, { type: 'lowpass', f: 400, gain: 1.0, attack: 0.003, decay: 0.9 });
      burst(white, { type: 'bandpass', f: 1200, q: 0.8, gain: 0.6, attack: 0.002, decay: 0.5 });
      for (let k = 0; k < 9; k++) burst(white, { type: 'highpass', f: 4000 + Math.random() * 3000, gain: 0.25 * Math.random(), attack: 0.001, decay: 0.04 + Math.random() * 0.12, at: Math.random() * 0.6 });
      ping(310, { gain: 0.22, decay: 1.6 }); ping(470, { gain: 0.14, decay: 1.2, at: 0.05 });
      burst(white, { type: 'bandpass', f: 900, q: 0.5, gain: 0.45, attack: 0.02, decay: 1.1, at: 0.03 });   // the splash
    },
    pour() { burst(white, { type: 'bandpass', f: 1100, q: 0.4, gain: 0.5, attack: 0.15, decay: 1.6 }); burst(brown, { type: 'lowpass', f: 300, gain: 0.5, attack: 0.1, decay: 1.4, at: 0.3 }); },
    sparks() { for (let k = 0; k < 14; k++) burst(white, { type: 'highpass', f: 5000, gain: 0.12 * Math.random(), attack: 0.001, decay: 0.03, at: Math.random() * 0.8 }); },
  };
}
