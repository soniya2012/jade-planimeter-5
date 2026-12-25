export class SoundManager {
  constructor() {
    this.context = null;
    this.masterGain = null;
    this.musicGain = null;
    this.musicOscillators = [];
    this.musicInterval = 0;
    this.musicStep = 0;
    this.enabled = false;
    this.paused = false;
    this.lastMechanismSound = 0;
  }

  async setEnabled(enabled) {
    if (!enabled) {
      this.enabled = false;
      this.stopMusic();
      if (this.masterGain && this.context) {
        this.masterGain.gain.setTargetAtTime(0, this.context.currentTime, 0.08);
      }
      return;
    }

    if (!this.context) {
      if (!window.AudioContext) {
        throw new Error('Web Audio API is unavailable');
      }
      this.context = new AudioContext();
      this.masterGain = this.context.createGain();
      this.masterGain.gain.value = 0;
      this.masterGain.connect(this.context.destination);
    }

    await this.context.resume();
    this.enabled = true;
    this.masterGain.gain.setTargetAtTime(this.paused ? 0 : 0.65, this.context.currentTime, 0.12);
    this.startMusic();
  }

  setPaused(paused) {
    this.paused = paused;
    if (this.enabled && this.masterGain && this.context) {
      this.masterGain.gain.setTargetAtTime(paused ? 0 : 0.65, this.context.currentTime, 0.12);
    }
  }

  startMusic() {
    if (this.musicOscillators.length > 0) return;

    const chords = [
      [110, 164.81, 220],
      [82.41, 123.47, 164.81],
      [98, 146.83, 196],
      [73.42, 110, 146.83],
    ];
    const now = this.context.currentTime;
    this.musicGain = this.context.createGain();
    this.musicGain.gain.value = 0.045;
    this.musicGain.connect(this.masterGain);
    this.musicOscillators = chords[0].map((frequency, index) => {
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.type = index === 1 ? 'triangle' : 'sine';
      oscillator.frequency.value = frequency;
      gain.gain.value = [0.42, 0.2, 0.12][index];
      oscillator.connect(gain);
      gain.connect(this.musicGain);
      oscillator.start(now);
      return oscillator;
    });

    this.musicStep = 0;
    this.musicInterval = window.setInterval(() => {
      if (!this.enabled || !this.context) return;
      this.musicStep = (this.musicStep + 1) % chords.length;
      const changeAt = this.context.currentTime;
      chords[this.musicStep].forEach((frequency, index) => {
        this.musicOscillators[index].frequency.setTargetAtTime(frequency, changeAt, 0.7);
      });
    }, 3200);
  }

  stopMusic() {
    if (this.musicInterval) {
      window.clearInterval(this.musicInterval);
      this.musicInterval = 0;
    }
    if (!this.context || !this.musicGain) return;

    const stopAt = this.context.currentTime + 0.25;
    this.musicGain.gain.setTargetAtTime(0, this.context.currentTime, 0.06);
    for (const oscillator of this.musicOscillators) {
      oscillator.stop(stopAt);
      oscillator.addEventListener('ended', () => oscillator.disconnect(), { once: true });
    }
    this.musicOscillators = [];
    this.musicGain = null;
  }

  playMechanism(movement, spinVelocity) {
    if (!this.canPlay() || (movement < 0.65 && Math.abs(spinVelocity) < 0.7)) return;
    const now = this.context.currentTime;
    if (now - this.lastMechanismSound < 0.13) return;
    this.lastMechanismSound = now;

    const speed = Math.min(220, movement * 5 + Math.abs(spinVelocity) * 18);
    this.playTone(72 + speed, 0.045, 'triangle', 0.055);
  }

  playStoneCrack() {
    if (!this.canPlay()) return;
    this.playNoise(0.16, 0.12, 1200);
    this.playTone(105, 0.2, 'sawtooth', 0.11, 48);
  }

  playVictory() {
    if (!this.canPlay()) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((frequency, index) => {
      window.setTimeout(() => {
        if (this.canPlay()) this.playTone(frequency, 0.32, 'sine', 0.1);
      }, index * 130);
    });
  }

  canPlay() {
    return this.enabled && !this.paused && this.context && this.context.state === 'running';
  }

  playTone(frequency, duration, type, volume, endFrequency = null) {
    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    if (endFrequency) {
      oscillator.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(gain);
    gain.connect(this.masterGain);
    oscillator.addEventListener('ended', () => {
      oscillator.disconnect();
      gain.disconnect();
    }, { once: true });
    oscillator.start(now);
    oscillator.stop(now + duration);
  }

  playNoise(duration, volume, cutoff) {
    const now = this.context.currentTime;
    const frameCount = Math.ceil(this.context.sampleRate * duration);
    const buffer = this.context.createBuffer(1, frameCount, this.context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i++) {
      samples[i] = Math.random() * 2 - 1;
    }

    const source = this.context.createBufferSource();
    const filter = this.context.createBiquadFilter();
    const gain = this.context.createGain();
    source.buffer = buffer;
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    source.addEventListener('ended', () => {
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
    }, { once: true });
    source.start(now);
    source.stop(now + duration);
  }
}
