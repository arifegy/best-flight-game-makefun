// audio.js — fully synthesised WebAudio: engine drone that follows the
// throttle, ring chimes, warnings, weather and a slow sunset pad.
// No audio files, no network; everything is oscillators and filtered noise.

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineOsc2 = null;
  let engineGain = null;
  let engineFilter = null;
  let windSource = null;
  let windGain = null;
  let padNodes = [];
  let muted = false;
  let started = false;

  function ensureContext() {
    if (ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.85;
    master.connect(ctx.destination);
    return true;
  }

  function noiseBuffer(seconds = 2) {
    const rate = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, rate * seconds, rate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      // Pink-ish noise: white noise through a one-pole lowpass sounds
      // like wind instead of static.
      const white = Math.random() * 2 - 1;
      last = last * 0.72 + white * 0.28;
      data[i] = last * 2.4;
    }
    return buffer;
  }

  function startEngine() {
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 62;
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = 31;
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineFilter.Q.value = 2.2;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0.0;
    const g2 = ctx.createGain();
    g2.gain.value = 0.5;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(g2);
    g2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);
    engineOsc.start();
    engineOsc2.start();
  }

  function startWind() {
    windSource = ctx.createBufferSource();
    windSource.buffer = noiseBuffer(3);
    windSource.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 700;
    filter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0.02;
    windSource.connect(filter);
    filter.connect(windGain);
    windGain.connect(master);
    windSource.start();
  }

  // A slow two-chord pad (Am9 -> Fmaj7) under everything, sunset-appropriate.
  function startPad() {
    const chords = [
      [110, 164.8, 261.6, 493.9],
      [87.3, 174.6, 261.6, 329.6],
    ];
    let step = 0;
    const playChord = () => {
      if (!ctx || muted) return;
      const now = ctx.currentTime;
      for (const freq of chords[step % chords.length]) {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = freq;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, now);
        g.gain.linearRampToValueAtTime(0.028, now + 2.4);
        g.gain.linearRampToValueAtTime(0, now + 7.6);
        osc.connect(g);
        g.connect(master);
        osc.start(now);
        osc.stop(now + 7.8);
        padNodes.push(osc);
      }
      step += 1;
    };
    playChord();
    padNodes.timer = setInterval(playChord, 7600);
  }

  function tone(freq, dur, type = 'sine', gain = 0.16, when = 0, slideTo = null) {
    if (!ctx || muted) return;
    const now = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  function noiseBurst(dur, gain, filterFreq, type = 'lowpass') {
    if (!ctx || muted) return;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(Math.max(0.4, dur));
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(now);
    src.stop(now + dur + 0.05);
  }

  return {
    get muted() { return muted; },
    get started() { return started; },

    // Must be called from a user gesture at least once.
    unlock() {
      if (!ensureContext()) return false;
      if (ctx.state === 'suspended') ctx.resume();
      if (!started) {
        started = true;
        startEngine();
        startWind();
        startPad();
      }
      return true;
    },

    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.85;
      return muted;
    },

    // Continuous engine/wind bed, called every frame while flying.
    updateFlight(plane, inStorm) {
      if (!ctx || !started) return;
      const t = ctx.currentTime;
      const rpm = 46 + plane.throttle * 96 + plane.speed * 0.22;
      engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
      engineOsc2.frequency.setTargetAtTime(rpm / 2, t, 0.08);
      engineFilter.frequency.setTargetAtTime(300 + plane.throttle * 900, t, 0.1);
      engineGain.gain.setTargetAtTime(plane.crashed ? 0 : 0.045 + plane.throttle * 0.075, t, 0.12);
      const windLevel = 0.012 + plane.speed * 0.00045 + (inStorm ? 0.05 : 0);
      windGain.gain.setTargetAtTime(windLevel, t, 0.25);
    },

    ring(centre = false) {
      const base = centre ? 880 : 740;
      [0, 4, 7, 12].forEach((semi, i) => {
        tone(base * Math.pow(2, semi / 12), 0.5, 'sine', 0.14, i * 0.055);
      });
      if (centre) tone(base * 2, 0.8, 'triangle', 0.12, 0.24);
    },
    fuel() {
      tone(520, 0.18, 'triangle', 0.14);
      tone(780, 0.3, 'triangle', 0.14, 0.1);
    },
    lowPass() {
      noiseBurst(0.7, 0.22, 1600, 'bandpass');
      tone(660, 0.35, 'sine', 0.12, 0.05);
      tone(990, 0.45, 'sine', 0.12, 0.16);
    },
    cargoDrop() {
      tone(900, 0.7, 'sine', 0.07, 0, 320);
    },
    cargoHit(bullseye = false) {
      tone(392, 0.4, 'triangle', 0.16);
      tone(587, 0.5, 'triangle', 0.16, 0.12);
      if (bullseye) tone(784, 0.7, 'triangle', 0.16, 0.24);
    },
    cargoMiss() {
      noiseBurst(0.5, 0.16, 500);
      tone(220, 0.5, 'sine', 0.1, 0.05, 140);
    },
    warning() {
      tone(1180, 0.12, 'square', 0.045);
      tone(1180, 0.12, 'square', 0.045, 0.18);
    },
    clip() {
      noiseBurst(0.22, 0.2, 3200, 'highpass');
      tone(180, 0.25, 'sawtooth', 0.1, 0, 90);
    },
    splash() {
      noiseBurst(0.8, 0.24, 900);
    },
    thud() {
      noiseBurst(0.35, 0.3, 220);
      tone(64, 0.4, 'sine', 0.22, 0, 40);
    },
    crash() {
      noiseBurst(1.4, 0.4, 600);
      tone(90, 1.1, 'sawtooth', 0.16, 0, 34);
    },
    legClear() {
      [523, 659, 784].forEach((f, i) => tone(f, 0.45, 'triangle', 0.14, i * 0.11));
    },
    victory() {
      [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
        tone(f, 0.6, 'triangle', 0.15, i * 0.16));
    },
    click() {
      tone(840, 0.07, 'sine', 0.08);
    },
  };
}
