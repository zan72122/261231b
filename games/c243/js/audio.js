(function (global) {
  'use strict';

  class BanquetAudio {
    constructor() {
      this.ctx = null;
      this.unlocked = false;
      this.lastSnapAt = 0;
      this.lastWarnAt = 0;
    }

    unlock() {
      try {
        if (!this.ctx) {
          const AC = global.AudioContext || global.webkitAudioContext;
          if (!AC) return;
          this.ctx = new AC();
        }
        if (this.ctx && this.ctx.state === 'suspended') {
          this.ctx.resume();
        }
        this.unlocked = true;
      } catch (_e) {
        this.unlocked = false;
      }
    }

    _tone(freq, endFreq, startTime, duration, type, gainPeak) {
      if (!this.ctx) return;
      try {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(Math.max(30, freq), startTime);
        if (endFreq && endFreq !== freq) {
          osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), startTime + duration);
        }
        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.linearRampToValueAtTime(gainPeak, startTime + Math.min(0.018, duration * 0.25));
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.02);
      } catch (_e) {}
    }

    _noiseBurst(startTime, duration, filterFreq, gainPeak) {
      if (!this.ctx) return;
      try {
        const sampleCount = Math.max(128, Math.floor(this.ctx.sampleRate * duration));
        const buffer = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < sampleCount; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.45));
        }
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(filterFreq, startTime);
        filter.Q.setValueAtTime(2.2, startTime);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(gainPeak, startTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        src.start(startTime);
      } catch (_e) {}
    }

    playMagnetSnap(isCrownReady) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      if (now - this.lastSnapAt < 0.07) return;
      this.lastSnapAt = now;
      this._tone(520, 780, now, 0.09, 'triangle', 0.11);
      if (isCrownReady) {
        this._tone(1046.5, 1318.5, now + 0.04, 0.14, 'sine', 0.12);
      }
    }

    playDangerPulse() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      if (now - this.lastWarnAt < 0.34) return;
      this.lastWarnAt = now;
      this._tone(330, 311, now, 0.08, 'square', 0.045);
      this._tone(440, 415, now + 0.08, 0.08, 'square', 0.04);
    }

    playLockRattle() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      if (now - this.lastWarnAt < 0.36) return;
      this.lastWarnAt = now;
      this._noiseBurst(now, 0.06, 950, 0.07);
      this._tone(190, 155, now, 0.08, 'triangle', 0.07);
    }

    playBallDischarge() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      this._noiseBurst(now, 0.08, 680, 0.12);
      this._tone(320, 180, now, 0.11, 'triangle', 0.14);
      this._tone(660, 880, now + 0.09, 0.13, 'sine', 0.12);
    }

    playGroupReach(standingGroups, totalGroups) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const semitoneLift = Math.min(10, (standingGroups - 1) * 2);
      const root = 440 * Math.pow(2, semitoneLift / 12);
      this._tone(root, root * 1.01, now, 0.13, 'triangle', 0.14);
      this._tone(root * 1.25, root * 1.26, now + 0.07, 0.14, 'triangle', 0.14);
      this._tone(root * 1.5, root * 1.52, now + 0.14, 0.22, 'sine', 0.16);
      if (standingGroups >= totalGroups) {
        this._tone(880, 1174.6, now + 0.24, 0.28, 'sine', 0.16);
        this._tone(1318.5, 1760, now + 0.32, 0.32, 'triangle', 0.14);
      }
    }

    playJackpotWin(prizeCount) {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      for (let i = 0; i < notes.length; i++) {
        this._tone(notes[i], notes[i] * 1.01, now + i * 0.075, 0.32, 'triangle', 0.15);
      }
      // Comical crowd pratfall slide-whistle ("zukoh!")
      this._tone(980, 195, now + 0.32, 0.44, 'sine', 0.16);
      this._noiseBurst(now + 0.72, 0.16, 260, 0.18);
      // Popping cascade as prizes stack onto the mountain
      const pops = Math.min(12, prizeCount);
      for (let p = 0; p < pops; p++) {
        const t = now + 0.55 + p * 0.075;
        this._tone(580 + p * 55, 760 + p * 60, t, 0.08, 'sine', 0.09);
      }
    }

    playFailSteal() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      this._tone(659.25, 783.99, now, 0.12, 'triangle', 0.11);
      this._tone(370, 349.2, now + 0.2, 0.24, 'sawtooth', 0.08);
      this._tone(329.6, 233.1, now + 0.45, 0.42, 'sawtooth', 0.09);
    }

    playFailEarly() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      this._noiseBurst(now, 0.11, 820, 0.15);
      this._tone(240, 150, now + 0.04, 0.22, 'triangle', 0.15);
      this._tone(180, 120, now + 0.26, 0.28, 'triangle', 0.14);
    }

    playStageCurtain() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      this._noiseBurst(now, 0.14, 1200, 0.07);
      this._tone(392, 587.3, now, 0.18, 'sine', 0.11);
      this._tone(587.3, 783.99, now + 0.1, 0.22, 'sine', 0.11);
    }
  }

  global.BanquetAudio = BanquetAudio;
})(window);
