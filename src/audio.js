// Procedural Web Audio: Forest Wind Ambience + Psychological SFX (zero external files)

class ForestAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.windStarted = false;
    this.windGain = null;
    this.lastHeartbeat = 0;
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    if (this.ctx && !this.windStarted) {
      this.startWind();
    }
  }

  startWind() {
    if (!this.ctx || this.windStarted) return;
    this.windStarted = true;

    // Soft filtered noise for eerie forest wind
    const bufferSize = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.02 * white) / 1.02;
      lastOut = data[i];
      data[i] *= 2.8;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = this.muted ? 0 : 0.14;

    noise.connect(filter);
    filter.connect(this.windGain);
    this.windGain.connect(this.ctx.destination);
    noise.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.windGain && this.ctx) {
      this.windGain.gain.setTargetAtTime(this.muted ? 0 : 0.14, this.ctx.currentTime, 0.1);
    }
    return this.muted;
  }

  playTone(freq, endFreq, duration, type = 'sine', gainVal = 0.1) {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  step() {
    this.playTone(75 + Math.random() * 15, 38, 0.06, 'sine', 0.055);
    this.leafCrunch();
    if (Math.random() < 0.25) {
      this.twigSnap();
    }
  }

  leafCrunch() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.16);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      // Crunchy irregular dry-leaf bursts
      const env = Math.sin((i / len) * Math.PI);
      const crackle = Math.random() < 0.18 ? 1.8 : 0.7;
      data[i] = (Math.random() * 2 - 1) * env * crackle;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2200 + Math.random() * 1100;
    filter.Q.value = 0.9;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.004, now + 0.16);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
  }

  twigSnap() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    this.playTone(620 + Math.random() * 280, 140, 0.04, 'square', 0.045);
  }

  jump() {
    this.playTone(130, 220, 0.12, 'triangle', 0.06);
  }

  wallKick() {
    this.playTone(180, 320, 0.13, 'triangle', 0.075);
  }

  land() {
    this.playTone(85, 34, 0.11, 'sine', 0.12);
  }

  slide() {
    this.playTone(120, 55, 0.22, 'sawtooth', 0.03);
  }

  memory() {
    // Haunting two-note piano/bell resonance
    this.playTone(392, 390, 1.4, 'sine', 0.055);
    setTimeout(() => this.playTone(466.16, 464, 1.6, 'sine', 0.045), 180);
  }

  heartbeat(nowMs) {
    if (nowMs - this.lastHeartbeat < 950) return;
    this.lastHeartbeat = nowMs;
    this.playTone(58, 34, 0.14, 'sine', 0.13);
    setTimeout(() => this.playTone(52, 32, 0.16, 'sine', 0.09), 190);
  }

  fall() {
    this.playTone(160, 40, 0.38, 'sawtooth', 0.08);
  }

  impact() {
    this.playTone(95, 28, 0.18, 'sawtooth', 0.16);
    this.playTone(62, 24, 0.22, 'sine', 0.18);
  }

  breath(nowMs) {
    if (nowMs - (this.lastBreath || 0) < 1100) return;
    this.lastBreath = nowMs;
    this.playTone(210, 140, 0.28, 'sine', 0.035);
  }

  blink() {
    // Subtle soft eyelid/air brush sound
    this.playTone(140, 65, 0.055, 'sine', 0.025);
  }

  batScreech() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    this.playTone(3200 + Math.random() * 800, 1750, 0.14, 'sawtooth', 0.075);
    setTimeout(() => this.playTone(3600, 2100, 0.11, 'sawtooth', 0.06), 90);
  }

  batFlutter(nowMs) {
    if (nowMs - (this.lastFlutter || 0) < 220) return;
    this.lastFlutter = nowMs;
    this.playTone(190, 95, 0.07, 'triangle', 0.045);
  }

  batBlock() {
    this.playTone(150, 70, 0.08, 'sine', 0.11);
  }

  wakeGasp() {
    this.playTone(120, 230, 0.25, 'sine', 0.06);
  }

  caveDrip() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const f = 900 + Math.random() * 550;
    this.playTone(f, f * 1.45, 0.075, 'sine', 0.03);
    setTimeout(() => this.playTone(f * 1.02, f * 1.42, 0.09, 'sine', 0.012), 180);
  }

  forestCreak() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    this.playTone(135 + Math.random() * 35, 95, 0.45, 'sawtooth', 0.018);
  }

  splash() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.22);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 950 + Math.random() * 400;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.004, now + 0.22);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
  }

  woodCreak() {
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;
    this.playTone(210 + Math.random() * 50, 145, 0.26, 'sawtooth', 0.05);
  }

  stalkerStep(nowMs) {
    if (nowMs - (this.lastStalker || 0) < 520) return;
    this.lastStalker = nowMs;
    this.playTone(54, 28, 0.12, 'sine', 0.14);
  }

  burn(nowMs) {
    if (nowMs - (this.lastBurn || 0) < 380) return;
    this.lastBurn = nowMs;
    if (this.muted) return;
    this.init();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.22);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2600;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.002, now + 0.22);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
  }

  ending() {
    const notes = [293.66, 349.23, 440, 523.25];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, n, 2.2, 'sine', 0.06), i * 240);
    });
  }
}

export const sfx = new ForestAudio();
