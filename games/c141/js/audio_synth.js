/**
 * audio_synth.js
 * Web Audio API による純プロシージャル工業効果音シンセサイザー（外部音声ファイル不使用）
 */
(function (root, factory) {
  root.AudioSynth = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  class IndustrialAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.noiseBuffer = null;
    }

    unlock() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this._buildNoiseBuffer();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(function () {});
      }
    }

    toggleMute() {
      this.unlock();
      this.muted = !this.muted;
      if (!this.muted) {
        this.playHornClick(true);
      }
      return this.muted;
    }

    _buildNoiseBuffer() {
      if (!this.ctx) return;
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 0.6);
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }

    _canPlay() {
      return !!(this.ctx && !this.muted && this.ctx.state === 'running');
    }

    playClampGrab(heldCount) {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const baseF = heldCount === 2 ? 195 : 250;
      osc.frequency.setValueAtTime(baseF, now);
      osc.frequency.exponentialRampToValueAtTime(baseF * 1.48, now + 0.065);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    }

    playSlotLock(stable) {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = stable ? 'sine' : 'sawtooth';
      if (stable) {
        osc.frequency.setValueAtTime(160, now);
        osc.frequency.exponentialRampToValueAtTime(320, now + 0.08);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      } else {
        // 半端に引っかかったきしみ音
        osc.frequency.setValueAtTime(135, now);
        osc.frequency.linearRampToValueAtTime(98, now + 0.16);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      }
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    }

    playPressCompress() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      // 重厚な金属プレス衝撃音＋蒸気プシュー音
      const osc = this.ctx.createOscillator();
      const gOsc = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.24);
      gOsc.gain.setValueAtTime(0.32, now);
      gOsc.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gOsc);
      gOsc.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.27);

      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filt = this.ctx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.setValueAtTime(1800, now + 0.04);
        filt.Q.value = 1.6;
        const gN = this.ctx.createGain();
        gN.gain.setValueAtTime(0.001, now);
        gN.gain.linearRampToValueAtTime(0.16, now + 0.05);
        gN.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        src.connect(filt);
        filt.connect(gN);
        gN.connect(this.ctx.destination);
        src.start(now);
        src.stop(now + 0.36);
      }
    }

    playTumbleDrop() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(185, now);
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.14);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    }

    playStageShift() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      [220, 277.18, 329.63].forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        g.gain.setValueAtTime(0.13, now + idx * 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.22);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.24);
      });
    }

    playHornClick(opened) {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(opened ? 340 : 210, now);
      g.gain.setValueAtTime(0.1, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.09);
    }
  }

  return { IndustrialAudio: IndustrialAudio };
});
