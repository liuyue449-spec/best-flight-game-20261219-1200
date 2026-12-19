// All sound is synthesised: a puttering radial engine, slipstream wind, ring chimes and a
// small post-horn fanfare. Nothing loads, so the game stays silent until the first gesture.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(ctx.destination);
    // Engine: two detuned saws through a lowpass, putter from a slow amplitude wobble.
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0.0;
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 620;
    this.osc1 = ctx.createOscillator(); this.osc1.type = 'sawtooth';
    this.osc2 = ctx.createOscillator(); this.osc2.type = 'square';
    const putter = ctx.createOscillator(); putter.frequency.value = 13;
    const putterGain = ctx.createGain(); putterGain.gain.value = 0.35;
    putter.connect(putterGain); putterGain.connect(this.engineGain.gain);
    this.osc1.connect(filter); this.osc2.connect(filter);
    filter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.osc1.start(); this.osc2.start(); putter.start();
    // Wind: looped noise, bandpass that opens with airspeed.
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noise.connect(this.windFilter); this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master); noise.start();
  }
  update(throttle, speed, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 42 + throttle * 58 : 0;
    this.osc1.frequency.setTargetAtTime(rpm, t, 0.1);
    this.osc2.frequency.setTargetAtTime(rpm * 1.5 + 2, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying && !this.muted ? 0.055 + throttle * 0.05 : 0, t, 0.15);
    this.windGain.gain.setTargetAtTime(flying && !this.muted ? Math.min(0.16, speed / 900) : 0, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(450 + speed * 7, t, 0.2);
  }
  tone(freq, at, dur, type = 'sine', gain = 0.16) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.value = freq;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    osc.connect(g); g.connect(this.master); osc.start(at); osc.stop(at + dur + 0.05);
  }
  chime(centre) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(880, t, 0.5); this.tone(1318, t + 0.09, 0.6);
    if (centre) { this.tone(1760, t + 0.18, 0.8); this.tone(2349, t + 0.27, 0.9, 'sine', 0.1); }
  }
  thud() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tone(72, t, 0.45, 'sine', 0.4); this.tone(49, t + 0.03, 0.6, 'triangle', 0.3);
  }
  fanfare() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, t + i * 0.16, 0.9, 'triangle', 0.2));
    this.tone(1318, t + 0.68, 1.4, 'triangle', 0.18);
  }
  toggleMute() { this.muted = !this.muted; return this.muted; }
}
