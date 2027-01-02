/**
 * audio.js
 * Web Audio API によるおもちゃ楽器・コミカル効果音シンセサイザー（外部音声ファイル不使用）
 */
(function (global) {
  'use strict';

  class ToyAudioEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.lastStretchTick = 0;
    }

    unlock() {
      if (this.muted) return;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      if (!this.muted) {
        this.unlock();
        this.playPop(660, 0.09);
      }
      return this.muted;
    }

    _canPlay() {
      return !this.muted && this.ctx && this.ctx.state === 'running';
    }

    playPop(freq, dur) {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.45, now + dur);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    playStretchTick(pullRatio) {
      if (!this._canPlay()) return;
      const nowMs = performance.now();
      if (nowMs - this.lastStretchTick < 75) return;
      this.lastStretchTick = nowMs;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const baseFreq = 220 + Math.max(0, Math.min(1, pullRatio)) * 340;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.12, now + 0.055);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    }

    playPartSnap(isAttach, slotIndex) {
      if (!this._canPlay()) return;
      const notes = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
      const base = notes[slotIndex % notes.length];
      const now = this.ctx.currentTime;
      const seq = isAttach ? [base, base * 1.25] : [base * 1.1, base * 0.75];
      seq.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        const t = now + idx * 0.065;
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.19, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.16);
      });
    }

    playLaunch(powerRatio) {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      const startF = 180 + powerRatio * 90;
      const endF = 520 + powerRatio * 360;
      osc.frequency.setValueAtTime(startF, now);
      osc.frequency.exponentialRampToValueAtTime(endF, now + 0.34);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1200, now);

      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    }

    playFizzlePoot() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      [0, 0.16].forEach((offset, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        const t = now + offset;
        osc.frequency.setValueAtTime(i === 0 ? 310 : 250, t);
        osc.frequency.exponentialRampToValueAtTime(135, t + 0.14);
        gain.gain.setValueAtTime(0.18, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.16);
      });
    }

    playMidairBoost() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(840, now + 0.18);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);
    }

    playWindRingChime(ringIdx) {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      const chords = [
        [587.33, 739.99, 880.0],
        [659.25, 830.61, 987.77],
        [783.99, 987.77, 1174.66]
      ];
      const notes = chords[ringIdx % chords.length];
      notes.forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        const t = now + i * 0.055;
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.15, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    }

    playBoing(pitchScale) {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      const s = pitchScale || 1.0;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150 * s, now);
      osc.frequency.exponentialRampToValueAtTime(380 * s, now + 0.11);
      osc.frequency.exponentialRampToValueAtTime(220 * s, now + 0.24);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.28);
    }

    playWaterSplashAndQuack() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      // 泡ぶくぶく音
      [340, 480, 620, 540].forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        const t = now + idx * 0.045;
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 1.35, t + 0.05);
        gain.gain.setValueAtTime(0.14, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.08);
      });
      // アヒルのコミカルなグワッ♪
      const qOsc = this.ctx.createOscillator();
      const qFilter = this.ctx.createBiquadFilter();
      const qGain = this.ctx.createGain();
      qOsc.type = 'sawtooth';
      const qt = now + 0.22;
      qOsc.frequency.setValueAtTime(330, qt);
      qOsc.frequency.linearRampToValueAtTime(260, qt + 0.14);
      qFilter.type = 'bandpass';
      qFilter.frequency.setValueAtTime(950, qt);
      qFilter.Q.setValueAtTime(3.5, qt);
      qGain.gain.setValueAtTime(0.16, qt);
      qGain.gain.exponentialRampToValueAtTime(0.001, qt + 0.16);
      qOsc.connect(qFilter);
      qFilter.connect(qGain);
      qGain.connect(this.ctx.destination);
      qOsc.start(qt);
      qOsc.stop(qt + 0.18);
    }

    playHonk() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      [0, 0.14].forEach((off) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'square';
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1100, now + off);
        osc.frequency.setValueAtTime(440, now + off);
        osc.frequency.setValueAtTime(466, now + off + 0.05);
        gain.gain.setValueAtTime(0.13, now + off);
        gain.gain.exponentialRampToValueAtTime(0.001, now + off + 0.11);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + off);
        osc.stop(now + off + 0.12);
      });
    }

    playFlagPlant(isRecordCrown) {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      const seq = isRecordCrown
        ? [523.25, 659.25, 783.99, 1046.5]
        : [523.25, 659.25, 783.99];
      seq.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        const t = now + idx * 0.08;
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(isRecordCrown ? 0.2 : 0.15, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    }

    playStageUpgrade() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      const notes = [392.0, 493.88, 587.33, 783.99, 987.77, 1174.66];
      notes.forEach((f, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        const t = now + idx * 0.075;
        osc.frequency.setValueAtTime(f, t);
        gain.gain.setValueAtTime(0.19, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.35);
      });
    }
  }

  global.ToyAudioEngine = ToyAudioEngine;
})(window);
