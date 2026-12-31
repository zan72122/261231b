/**
 * 『でこぼこみちの いしなおし』(Dekoboko Michi 3D)
 * Procedural Web Audio Foley & Musical Feedback Synthesizer (Zero External Audio Files)
 */
(function (root) {
  'use strict';

  function createAudioEngine() {
    var ctx = null;
    var muted = false;

    function ensureContext() {
      if (muted) return null;
      if (!ctx) {
        var AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) {
          try {
            ctx = new AudioCtx();
          } catch (e) {
            ctx = null;
          }
        }
      }
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
      return ctx;
    }

    function playTone(freqStart, freqEnd, duration, type, peakGain, delaySec) {
      var c = ensureContext();
      if (!c) return;
      var t0 = c.currentTime + (delaySec || 0);
      var osc = c.createOscillator();
      var gain = c.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(Math.max(30, freqStart), t0);
      if (freqEnd && freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + duration);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peakGain || 0.16, t0 + Math.min(0.014, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    }

    function playNoiseBurst(duration, filterFreq, peakGain, delaySec) {
      var c = ensureContext();
      if (!c) return;
      var t0 = c.currentTime + (delaySec || 0);
      var sampleCount = Math.max(256, Math.floor(c.sampleRate * duration));
      var buf = c.createBuffer(1, sampleCount, c.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < sampleCount; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.42));
      }
      var src = c.createBufferSource();
      src.buffer = buf;
      var filter = c.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(filterFreq || 900, t0);
      filter.Q.setValueAtTime(1.8, t0);

      var gain = c.createGain();
      gain.gain.setValueAtTime(peakGain || 0.1, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(c.destination);
      src.start(t0);
    }

    return {
      unlock: function () {
        ensureContext();
      },
      setMuted: function (flag) {
        muted = !!flag;
        return muted;
      },
      isMuted: function () {
        return muted;
      },
      // 石をつかんだときの軽い接触音
      playGrab: function () {
        playTone(230, 310, 0.07, 'triangle', 0.12, 0);
      },
      // 古い石が「スポッ！」と気持ちよく抜けた音
      playPopExtract: function () {
        playTone(190, 580, 0.13, 'sine', 0.22, 0);
        playNoiseBurst(0.08, 1100, 0.09, 0.01);
        // 脇の山へコロンと積まれる音
        playTone(260, 175, 0.11, 'triangle', 0.14, 0.24);
      },
      // 引き抜き距離が足りず元の穴に戻った軽い砂音
      playSlipBack: function () {
        playTone(220, 140, 0.11, 'triangle', 0.13, 0);
        playNoiseBurst(0.07, 620, 0.07, 0);
      },
      // 新しい舗石が「カポッ」と枠に仮収まりした音
      playSnapSeat: function () {
        playTone(320, 240, 0.09, 'triangle', 0.18, 0);
        playTone(480, 540, 0.08, 'sine', 0.14, 0.045);
      },
      // 縁乗り不成立の「コツン」音
      playRimPerch: function () {
        playTone(410, 260, 0.09, 'square', 0.07, 0);
        playTone(300, 210, 0.11, 'triangle', 0.11, 0.05);
      },
      // 道外芝生へ落ちた「ぽよん・どすん」音
      playTurfDrop: function () {
        playTone(170, 98, 0.16, 'sine', 0.18, 0);
        playNoiseBurst(0.12, 480, 0.09, 0.01);
      },
      // トントンと叩いて沈める石音（残りのタップが減るほど音程が気持ちよく上がる）
      playTampStep: function (stepIndex, totalSteps) {
        var progress = stepIndex / Math.max(1, totalSteps);
        var base = 240 + progress * 170;
        playTone(base, base * 0.78, 0.095, 'triangle', 0.21, 0);
        playNoiseBurst(0.055, 1300 + progress * 400, 0.08, 0);
      },
      // 最後のひと叩きでピタッと面一にそろった和音
      playFlushLock: function () {
        playTone(330, 330, 0.11, 'triangle', 0.18, 0);
        playTone(523.25, 523.25, 0.18, 'sine', 0.16, 0.02);
        playTone(659.25, 659.25, 0.22, 'sine', 0.15, 0.06);
        playTone(783.99, 783.99, 0.28, 'sine', 0.14, 0.10);
      },
      // 第3段階：水しぶきの「ぷしゃっ！」音
      playWaterSplash: function () {
        playNoiseBurst(0.19, 1750, 0.12, 0);
        playTone(520, 880, 0.11, 'sine', 0.11, 0.02);
        playTone(690, 1060, 0.09, 'sine', 0.09, 0.07);
      },
      // 第3段階：コミカルな虫が飛び出す／ぷいんと跳ねる音
      playBugBoing: function () {
        playTone(340, 740, 0.14, 'sine', 0.15, 0);
        playTone(620, 920, 0.09, 'triangle', 0.10, 0.08);
      },
      // 区画完成 → 荷車が前進し街灯が灯る連鎖チャイム
      playSectionChainChime: function () {
        var notes = [523.25, 659.25, 783.99, 1046.5];
        for (var i = 0; i < notes.length; i++) {
          playTone(notes[i], notes[i], 0.28, 'sine', 0.14, i * 0.085);
        }
      },
      // 全14.4m開通フィナーレ祝福ファンファーレ
      playFinaleFanfare: function () {
        var seq = [523.25, 587.33, 659.25, 783.99, 1046.5, 1318.5];
        for (var i = 0; i < seq.length; i++) {
          playTone(seq[i], seq[i], 0.42, 'sine', 0.15, i * 0.11);
          playTone(seq[i] * 0.5, seq[i] * 0.5, 0.36, 'triangle', 0.08, i * 0.11);
        }
      }
    };
  }

  root.DekobokoAudio = { createAudioEngine: createAudioEngine };
})(typeof window !== 'undefined' ? window : globalThis);
