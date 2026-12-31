/* しびれあしで おしょうこう — WebAudio プロシージャル効果音シンセサイザー */
(function () {
  'use strict';

  const ShibireAudio = {
    ctx: null,
    muted: false,
    unlocked: false,
    lastStepTime: 0,
    lastTingleTime: 0,

    init() {
      if (this.ctx) return;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
      } catch (e) {
        this.ctx = null;
      }
    },

    unlock() {
      this.init();
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.unlocked = true;
    },

    setMuted(flag) {
      this.muted = !!flag;
      return this.muted;
    },

    toggleMute() {
      this.muted = !this.muted;
      if (!this.muted) this.unlock();
      return this.muted;
    },

    _canPlay() {
      return !this.muted && this.ctx && this.ctx.state === 'running';
    },

    // 畳の上のよちよち足音＋膝ぷるぷる木琴音
    playFootstep(wobbleLevel) {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      if (now - this.lastStepTime < 0.16) return;
      this.lastStepTime = now;

      // 畳の柔らかい擦れ音
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const baseFreq = 135 + Math.min(1, wobbleLevel) * 75;
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.085);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.095);

      // しびれ蓄積が高い時はコミカルなピコピコ倍音を添える
      if (wobbleLevel > 0.35) {
        const ting = this.ctx.createOscillator();
        const tGain = this.ctx.createGain();
        ting.type = 'sine';
        const note = 520 + Math.round(wobbleLevel * 5) * 65;
        ting.frequency.setValueAtTime(note, now);
        ting.frequency.exponentialRampToValueAtTime(note * 1.18, now + 0.07);
        tGain.gain.setValueAtTime(0.05 * wobbleLevel, now);
        tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
        ting.connect(tGain);
        tGain.connect(this.ctx.destination);
        ting.start(now);
        ting.stop(now + 0.08);
      }
    },

    // タコ踊り過負荷時のコミカルなぷるぷる音
    playTakoWobble() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      if (now - this.lastTingleTime < 0.24) return;
      this.lastTingleTime = now;

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(390, now);
      osc.frequency.linearRampToValueAtTime(570, now + 0.07);
      osc.frequency.linearRampToValueAtTime(430, now + 0.15);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    },

    // 参列者・座布団に当たった時の「ぽよん♪」音
    playPoyon(intensity) {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const amp = Math.min(0.22, 0.12 + (intensity || 0.5) * 0.1);

      osc.type = 'sine';
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.09);
      osc.frequency.exponentialRampToValueAtTime(250, now + 0.22);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(amp, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    },

    // 連鎖で湯呑みがカタカタ揺れた時の陶器音
    playTeacupClink() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      [1180, 1560].forEach((freq, idx) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const t0 = now + idx * 0.055;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.07, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.09);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.1);
      });
    },

    // 煙だまが新しくぷくっと育った時の柔らかいチェレスタ音
    playSmokeGrow(count) {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
      const freq = scale[(count - 1) % scale.length];

      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 0.92, now);
      osc.frequency.exponentialRampToValueAtTime(freq, now + 0.05);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.10, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    },

    // おりん「チーン♪」倍音共鳴シンセサイズ
    playOrinBell() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      const partials = [
        { freq: 698.46, amp: 0.18, decay: 2.6 },
        { freq: 1396.9, amp: 0.09, decay: 2.1 },
        { freq: 1975.5, amp: 0.07, decay: 1.7 },
        { freq: 2793.8, amp: 0.04, decay: 1.2 }
      ];
      partials.forEach((p) => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(p.freq, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(p.amp, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + p.decay);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + p.decay + 0.05);
      });
    },

    // 参列者のウェーブ拍手サウンド
    playWarmClap(delaySec) {
      if (!this._canPlay()) return;
      const t0 = this.ctx.currentTime + (delaySec || 0);
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.065);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        const env = Math.pow(1 - i / bufferSize, 2.2);
        data[i] = (Math.random() * 2 - 1) * env;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1150 + Math.random() * 350, t0);
      filter.Q.setValueAtTime(2.2, t0);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.075, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.065);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(t0);
    },

    // 目標不成立（へたりこみ／そっぽ空振り）時のコミカルな「ひょろろ〜ぽてっ」音
    playComicalTumble() {
      if (!this._canPlay()) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(155, now + 0.34);

      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.4);
    }
  };

  window.ShibireAudio = ShibireAudio;
})();
