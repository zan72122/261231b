/* global window */
(function () {
  'use strict';

  /**
   * WebAudio によるプロシージャル効果音シンセサイザ
   * 外部音声ファイルを一切使わず、全ての遊びの連鎖（進入・トンネル内等速進行・光予告・吸着・瓶蓄積・周回・段階変化）を音でも明示する。
   */
  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.unlocked = false;
      this.masterGain = null;
    }

    unlock() {
      if (this.muted) return;
      try {
        if (!this.ctx) {
          const AudioCtx = window.AudioContext || window.webkitAudioContext;
          if (!AudioCtx) return;
          this.ctx = new AudioCtx();
          this.masterGain = this.ctx.createGain();
          this.masterGain.gain.value = 0.42;
          this.masterGain.connect(this.ctx.destination);
        }
        if (this.ctx.state === 'suspended') {
          this.ctx.resume();
        }
        this.unlocked = true;
      } catch (_e) {
        // Audio blocked or unavailable
      }
    }

    toggleMute() {
      this.muted = !this.muted;
      if (!this.muted) {
        this.unlock();
        if (this.masterGain && this.ctx) {
          this.masterGain.gain.setTargetAtTime(0.42, this.ctx.currentTime, 0.03);
        }
        this.playRingSnap();
      } else if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.03);
      }
      return this.muted;
    }

    _tone(freq, endFreq, duration, type, peakGain, delaySec) {
      if (this.muted || !this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime + (delaySec || 0);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(Math.max(40, freq), now);
      if (endFreq && endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + Math.min(0.018, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playRingPickup() {
      this._tone(440, 620, 0.11, 'sine', 0.22, 0);
      this._tone(880, 1120, 0.09, 'triangle', 0.1, 0.02);
    }

    playRingSnap() {
      this._tone(587.33, 783.99, 0.13, 'triangle', 0.28, 0);
      this._tone(1174.66, 1567.98, 0.16, 'sine', 0.16, 0.03);
    }

    playStarEnterTunnel(speedRatio) {
      const base = 520 + Math.min(260, speedRatio * 180);
      this._tone(base * 1.25, base * 0.72, 0.18, 'sine', 0.22, 0);
      this._tone(base * 0.85, base * 0.55, 0.15, 'triangle', 0.12, 0.03);
    }

    playTunnelTick(stepIndex) {
      // 見えないトンネルの中を一定速度で進んでいる気配を伝える優しい木琴コッコッ音
      const notes = [392.0, 440.0, 493.88, 523.25];
      const f = notes[stepIndex % notes.length];
      this._tone(f, f * 0.96, 0.065, 'triangle', 0.11, 0);
    }

    playExitPremonition() {
      // 出口の光の予告：キラキラした優しいベル和音
      this._tone(783.99, 880.0, 0.22, 'sine', 0.18, 0);
      this._tone(1046.5, 1174.66, 0.24, 'triangle', 0.14, 0.04);
      this._tone(1567.98, 1760.0, 0.22, 'sine', 0.1, 0.08);
    }

    playRingCatch(catchCount) {
      // 輪への吸着：ぷるんと吸い付く黄金のチャイム
      const semitoneBoost = Math.min(12, catchCount) * 0.035;
      const mult = Math.pow(2, semitoneBoost);
      this._tone(523.25 * mult, 659.25 * mult, 0.18, 'triangle', 0.3, 0);
      this._tone(659.25 * mult, 783.99 * mult, 0.22, 'sine', 0.28, 0.05);
      this._tone(1046.5 * mult, 1318.5 * mult, 0.32, 'sine', 0.24, 0.1);
    }

    playJarDeposit(jarCount) {
      // ガラス瓶に星がたまり、次の星が速くなる合図のキラリン音
      const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
      const f = scale[jarCount % scale.length];
      this._tone(f * 1.5, f * 1.52, 0.24, 'sine', 0.22, 0);
      this._tone(f * 2.0, f * 2.4, 0.28, 'triangle', 0.16, 0.06);
    }

    playMissBoing() {
      // 外しても怖くないコミカルな「ポヨ〜ン♪」周回音
      this._tone(310, 490, 0.16, 'sine', 0.24, 0);
      this._tone(490, 290, 0.22, 'triangle', 0.2, 0.12);
    }

    playStageEvolution() {
      // トンネルが次の段階へむくむく変化する祝祭ファンファーレ
      const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
      chord.forEach((f, idx) => {
        this._tone(f, f * 1.02, 0.38, idx % 2 === 0 ? 'triangle' : 'sine', 0.22, idx * 0.07);
      });
    }
  }

  window.TunnelAudio = {
    SoundEngine
  };
})();
