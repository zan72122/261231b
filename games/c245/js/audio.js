/**
 * audio.js
 * Web Audio API によるプロシージャル正月祭礼サウンド合成（外部音声ファイル不使用）
 * 初回タップまたはドラッグ操作で AudioContext を起動する。
 */
(function (global) {
  'use strict';

  function FestivalAudio() {
    this.ctx = null;
    this.enabled = true;
    this.lastStepTime = 0;
    this.lastShoveTime = 0;
  }

  FestivalAudio.prototype.unlock = function () {
    if (!this.enabled) return;
    if (!this.ctx) {
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
      } catch (e) {
        return;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(function () {});
    }
  };

  // 開門の大太鼓「ドォーン！ドドン！」
  FestivalAudio.prototype.playGateTaiko = function () {
    this.unlock();
    if (!this.ctx) return;
    var now = this.ctx.currentTime;
    this._strikeTaiko(now, 92, 0.72, 0.55);
    this._strikeTaiko(now + 0.22, 108, 0.45, 0.35);
    this._strikeWoodClack(now + 0.02, 0.3);
  };

  FestivalAudio.prototype._strikeTaiko = function (when, startFreq, duration, gainVal) {
    var ctx = this.ctx;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, when);
    osc.frequency.exponentialRampToValueAtTime(36, when + duration);

    gain.gain.setValueAtTime(0.001, when);
    gain.gain.linearRampToValueAtTime(gainVal, when + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, when + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(when);
    osc.stop(when + duration + 0.03);
  };

  FestivalAudio.prototype._strikeWoodClack = function (when, gainVal) {
    var ctx = this.ctx;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(760, when);
    osc.frequency.exponentialRampToValueAtTime(290, when + 0.06);
    gain.gain.setValueAtTime(gainVal, when);
    gain.gain.exponentialRampToValueAtTime(0.001, when + 0.065);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(when);
    osc.stop(when + 0.08);
  };

  // 走者を押しのけた時のコミカルな弾み音「ポヨン！／ポンッ！」
  FestivalAudio.prototype.playComicalShove = function (chainCount) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    var now = this.ctx.currentTime;
    if (now - this.lastShoveTime < 0.055) return;
    this.lastShoveTime = now;

    var pitchBoost = Math.min(12, chainCount || 0) * 22;
    var osc = this.ctx.createOscillator();
    var gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(210 + pitchBoost, now);
    osc.frequency.exponentialRampToValueAtTime(480 + pitchBoost * 1.3, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(320 + pitchBoost, now + 0.16);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  };

  // 集団がパカッと割れて前に飛び出す瞬間の「シャラン！（福鈴＋疾風）」
  FestivalAudio.prototype.playPackSplitSurge = function (fukuCount) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    var now = this.ctx.currentTime;
    var base = 880 + Math.min(10, fukuCount || 0) * 55;
    var freqs = [base, base * 1.25, base * 1.5];
    for (var i = 0; i < freqs.length; i++) {
      var osc = this.ctx.createOscillator();
      var gain = this.ctx.createGain();
      osc.type = 'sine';
      var t0 = now + i * 0.032;
      osc.frequency.setValueAtTime(freqs[i], t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.11, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.26);
    }
    this._strikeTaiko(now, 118, 0.22, 0.22);
  };

  // 石畳・石段を駆ける軽快な足音
  FestivalAudio.prototype.playFootstep = function (stageIndex) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    var now = this.ctx.currentTime;
    if (now - this.lastStepTime < 0.12) return;
    this.lastStepTime = now;

    var osc = this.ctx.createOscillator();
    var gain = this.ctx.createGain();
    osc.type = 'triangle';
    var f = stageIndex === 3 ? 215 : 165;
    osc.frequency.setValueAtTime(f + Math.random() * 35, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.04);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  };

  // 本殿の大鈴をドラッグで鳴らす祝いの鈴音
  FestivalAudio.prototype.playGreatBell = function () {
    this.unlock();
    if (!this.ctx) return;
    var now = this.ctx.currentTime;
    var partials = [1046.5, 1318.5, 1568.0, 2093.0, 2489.0];
    for (var i = 0; i < partials.length; i++) {
      var osc = this.ctx.createOscillator();
      var gain = this.ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(partials[i] * (0.995 + Math.random() * 0.01), now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.09 / (1 + i * 0.35), now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.58);
    }
  };

  // 到達状態ごとの決着サウンド
  FestivalAudio.prototype.playOutcome = function (outcomeId) {
    this.unlock();
    if (!this.ctx) return;
    var now = this.ctx.currentTime;
    if (outcomeId === 'STATE_ICHIBAN_FUKU') {
      // 一番福：大太鼓連打＋祝いの和音ファンファーレ＋福鈴
      this._strikeTaiko(now, 100, 0.5, 0.5);
      this._strikeTaiko(now + 0.16, 112, 0.45, 0.42);
      this._strikeTaiko(now + 0.34, 130, 0.7, 0.58);
      var notes = [523.25, 587.33, 659.25, 783.99, 1046.5];
      for (var i = 0; i < notes.length; i++) {
        var osc = this.ctx.createOscillator();
        var gain = this.ctx.createGain();
        osc.type = 'triangle';
        var t0 = now + 0.1 + i * 0.09;
        osc.frequency.setValueAtTime(notes[i], t0);
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.16, t0 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.55);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.58);
      }
    } else if (outcomeId === 'STATE_FUKU_RUNNER_UP') {
      // 惜しくも一番福ならず：太鼓2打＋コミカルな「ほわわ〜」音
      this._strikeTaiko(now, 95, 0.35, 0.35);
      var osc2 = this.ctx.createOscillator();
      var gain2 = this.ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(440, now + 0.12);
      osc2.frequency.linearRampToValueAtTime(330, now + 0.48);
      gain2.gain.setValueAtTime(0.16, now + 0.12);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.52);
      osc2.connect(gain2);
      gain2.connect(this.ctx.destination);
      osc2.start(now + 0.12);
      osc2.stop(now + 0.55);
    } else {
      // 閉門（空振り・取り残され）：大扉がバタン！と閉まる重厚な木戸音＋コミカルな尻もち音
      this._strikeWoodClack(now, 0.45);
      this._strikeTaiko(now + 0.02, 74, 0.45, 0.45);
      var osc3 = this.ctx.createOscillator();
      var gain3 = this.ctx.createGain();
      osc3.type = 'sine';
      osc3.frequency.setValueAtTime(310, now + 0.18);
      osc3.frequency.exponentialRampToValueAtTime(145, now + 0.52);
      gain3.gain.setValueAtTime(0.18, now + 0.18);
      gain3.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
      osc3.connect(gain3);
      gain3.connect(this.ctx.destination);
      osc3.start(now + 0.18);
      osc3.stop(now + 0.58);
    }
  };

  global.FestivalAudio = FestivalAudio;
})(typeof window !== 'undefined' ? window : globalThis);
