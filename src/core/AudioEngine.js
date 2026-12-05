/**
 * Tiny WebAudio engine — no external audio files needed, nothing autoplays.
 * The ambient pad only starts after an explicit tap on the sound button, and
 * every chime is scheduled from a user gesture.
 */
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.master = null;
    this.ambientGain = null;
    this.oscillators = [];
    this._bellTimer = null;
    this._noiseBuffer = null;
  }

  _ensureContext() {
    if (this.ctx) return true;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;

    const ctx = new Ctx();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    const reverb = ctx.createConvolver();
    reverb.buffer = this._impulse(3.4, 2.8);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.62;
    reverb.connect(this.wet);
    this.wet.connect(this.master);

    this.dry = ctx.createGain();
    this.dry.gain.value = 0.55;
    this.dry.connect(this.master);

    this.reverb = reverb;
    return true;
  }

  _impulse(duration, decay) {
    const ctx = this.ctx;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < length; i++) {
        const t = i / length;
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
      }
    }
    return buffer;
  }

  _noise(seconds = 1) {
    if (this._noiseBuffer) return this._noiseBuffer;
    const ctx = this.ctx;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    this._noiseBuffer = buffer;
    return buffer;
  }

  _voice({ freq = 440, type = 'sine', when = 0, attack = 0.01, decay = 1.4, gain = 0.12 }) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);

    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, start + attack + decay);

    osc.connect(env);
    env.connect(this.dry);
    env.connect(this.reverb);
    osc.start(start);
    osc.stop(start + attack + decay + 0.1);
  }

  async enable() {
    if (!this._ensureContext()) return false;
    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.enabled = true;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.linearRampToValueAtTime(0.85, this.ctx.currentTime + 1.6);
    if (!this.ambientGain) this._startAmbient();
    return true;
  }

  disable() {
    this.enabled = false;
    if (!this.ctx) return false;
    this.master.gain.cancelScheduledValues(this.ctx.currentTime);
    this.master.gain.linearRampToValueAtTime(0.0001, this.ctx.currentTime + 0.8);
    return false;
  }

  async toggle() {
    return this.enabled ? this.disable() : this.enable();
  }

  _startAmbient() {
    const ctx = this.ctx;
    const ambient = ctx.createGain();
    ambient.gain.value = 0;
    ambient.connect(this.master);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 760;
    filter.Q.value = 0.7;
    filter.connect(ambient);

    const notes = [110, 164.81, 220, 277.18, 329.63];
    notes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      osc.type = index % 2 ? 'sine' : 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = (Math.random() - 0.5) * 9;
      const gain = ctx.createGain();
      gain.gain.value = 0.05 / (1 + index * 0.45);
      osc.connect(gain);
      gain.connect(filter);
      osc.start();
      this.oscillators.push(osc);
    });

    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.037;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 240;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();
    this.oscillators.push(lfo);

    ambient.gain.linearRampToValueAtTime(0.62, ctx.currentTime + 4);
    this.ambientGain = ambient;

    this._scheduleBells();
  }

  _scheduleBells() {
    const scale = [659.25, 783.99, 880, 987.77, 1174.66];
    const tick = () => {
      if (!this.enabled) return;
      const freq = scale[(Math.random() * scale.length) | 0];
      this._voice({ freq, type: 'sine', when: 0.02, attack: 0.02, decay: 3.4, gain: 0.045 });
      this._voice({ freq: freq * 2, type: 'sine', when: 0.02, attack: 0.02, decay: 2.2, gain: 0.015 });
      this._bellTimer = setTimeout(tick, 5200 + Math.random() * 5200);
    };
    this._bellTimer = setTimeout(tick, 2400);
  }

  open() {
    if (!this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // shimmering rise
    [523.25, 659.25, 880].forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 0.5, now + index * 0.06);
      osc.frequency.exponentialRampToValueAtTime(freq, now + 0.9 + index * 0.06);
      gain.gain.setValueAtTime(0.0001, now + index * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.05, now + 0.25 + index * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
      osc.connect(gain);
      gain.connect(this.dry);
      gain.connect(this.reverb);
      osc.start(now + index * 0.06);
      osc.stop(now + 1.8);
    });

    // crystal crackle
    const noise = ctx.createBufferSource();
    noise.buffer = this._noise(1.2);
    const bandpass = ctx.createBiquadFilter();
    bandpass.type = 'bandpass';
    bandpass.frequency.setValueAtTime(4200, now);
    bandpass.frequency.exponentialRampToValueAtTime(900, now + 1.1);
    bandpass.Q.value = 0.8;
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.0001, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.06, now + 0.2);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
    noise.connect(bandpass);
    bandpass.connect(noiseGain);
    noiseGain.connect(this.reverb);
    noise.start(now);
    noise.stop(now + 1.3);
  }

  burst() {
    if (!this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this._noise(2);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(260, now);
    filter.frequency.exponentialRampToValueAtTime(5200, now + 0.35);
    filter.frequency.exponentialRampToValueAtTime(600, now + 1.8);
    filter.Q.value = 0.6;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.13, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.9);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.dry);
    gain.connect(this.reverb);
    noise.start(now);
    noise.stop(now + 2);

    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(120, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.9);
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.exponentialRampToValueAtTime(0.14, now + 0.05);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);
    sub.connect(subGain);
    subGain.connect(this.dry);
    sub.start(now);
    sub.stop(now + 1.3);
  }

  star(amount = 1) {
    if (!this.enabled) return;
    [1318.51, 1975.53, 2637.02].forEach((freq, index) => {
      this._voice({
        freq,
        type: 'sine',
        when: index * 0.07,
        attack: 0.015,
        decay: 2.8 - index * 0.4,
        gain: 0.05 * amount,
      });
    });
    this._voice({ freq: 659.25, type: 'triangle', when: 0, attack: 0.05, decay: 2.2, gain: 0.04 * amount });
  }

  dispose() {
    if (this._bellTimer) clearTimeout(this._bellTimer);
    this.oscillators.forEach((osc) => {
      try {
        osc.stop();
      } catch {
        /* already stopped */
      }
    });
    this.oscillators.length = 0;
    this.ctx?.close();
    this.ctx = null;
  }
}
