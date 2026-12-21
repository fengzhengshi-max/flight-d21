// audio.js — a radial engine, slipstream wind, and the small sounds of a
// sortie, all synthesised with WebAudio. Nothing is sampled; the engine note
// follows the RPM, the wind follows the airspeed, and M silences the lot.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.windFilter = null;
  }

  // Browsers insist on a gesture first; main calls this on the first key/click.
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;

    // engine: two detuned saws through a lowpass, pitch from RPM
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 640;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 52;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 26;
    const subGain = ctx.createGain(); subGain.gain.value = 0.5;
    this.engineOsc.connect(engineFilter);
    sub.connect(subGain).connect(engineFilter);
    engineFilter.connect(this.engineGain).connect(ctx.destination);
    this.engineOsc.start(); sub.start();
    this.subOsc = sub;
    this.engineFilter = engineFilter;

    // wind: looped noise through a bandpass that opens with speed
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02; // pinkish
      data[i] = last * 3.2;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer; noise.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 420;
    this.windFilter.Q.value = 0.55;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(this.windFilter).connect(this.windGain).connect(ctx.destination);
    noise.start();
  }

  update(plane, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const audible = flying && !this.muted;
    const rpm = plane ? plane.rpm : 0;
    this.engineOsc.frequency.setTargetAtTime(46 + rpm * 118, t, 0.08);
    this.subOsc.frequency.setTargetAtTime(23 + rpm * 59, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(420 + rpm * 1500, t, 0.1);
    this.engineGain.gain.setTargetAtTime(audible ? 0.028 + rpm * 0.075 : 0, t, 0.12);
    const speed = plane ? plane.speed : 0;
    this.windFilter.frequency.setTargetAtTime(300 + speed * 9, t, 0.15);
    this.windGain.gain.setTargetAtTime(audible ? Math.min(0.11, speed * 0.0011) : 0, t, 0.2);
  }

  blip(freqA, freqB, dur, gainValue, type = 'sine') {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqA, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(freqB, 1), t + dur);
    gain.gain.setValueAtTime(gainValue, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  }
  ringChime(combo) {
    const base = 660 + combo * 60;
    this.blip(base, base * 1.5, 0.34, 0.12, 'sine');
    setTimeout(() => this.blip(base * 1.5, base * 2, 0.3, 0.08, 'sine'), 70);
  }
  thud() { this.blip(96, 38, 0.32, 0.3, 'sine'); }
  scrape() { this.blip(320, 90, 0.22, 0.1, 'sawtooth'); }
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.blip(f, f, 0.42, 0.11, 'triangle'), i * 130));
  }
  crashBoom() {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const len = ctx.sampleRate * 0.9;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.6);
    const src = ctx.createBufferSource(); src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, t);
    filter.frequency.exponentialRampToValueAtTime(90, t + 0.85);
    const gain = ctx.createGain(); gain.gain.value = 0.5;
    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(t);
    this.blip(70, 30, 0.9, 0.4, 'sine');
  }
  toggleMute() { this.muted = !this.muted; return this.muted; }
}
