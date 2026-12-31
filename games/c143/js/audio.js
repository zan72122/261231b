(function (global) {
  'use strict';

  /**
   * 外部音声ファイル不使用のプロシージャル WebAudio コミカル効果音シンセサイザー
   * 最初のポインタ操作で自動アンロックされ、5歳児が音と手触りだけで状態を直感できる。
   */
  function createSoundEngine() {
    var ctx = null;
    var unlocked = false;

    function ensureContext() {
      if (!ctx) {
        var AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        ctx = new AudioCtx();
      }
      if (ctx.state === 'suspended') {
        ctx.resume().catch(function () {});
      }
      unlocked = true;
      return ctx;
    }

    function playTone(freqStart, freqEnd, duration, type, gainPeak, delaySec) {
      var ac = ensureContext();
      if (!ac) return;
      var t0 = ac.currentTime + (delaySec || 0);
      var osc = ac.createOscillator();
      var gain = ac.createGain();
      osc.type = type || 'triangle';
      osc.frequency.setValueAtTime(Math.max(40, freqStart), t0);
      if (freqEnd && freqEnd !== freqStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + duration);
      }
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(gainPeak || 0.14, t0 + Math.min(0.02, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    }

    function playNoiseWhoosh(duration, filterFreqStart, filterFreqEnd, gainPeak) {
      var ac = ensureContext();
      if (!ac) return;
      var sampleCount = Math.max(1024, Math.floor(ac.sampleRate * duration));
      var buf = ac.createBuffer(1, sampleCount, ac.sampleRate);
      var ch = buf.getChannelData(0);
      for (var i = 0; i < sampleCount; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / sampleCount, 0.7);
      }
      var src = ac.createBufferSource();
      src.buffer = buf;

      var filter = ac.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.6;
      var t0 = ac.currentTime;
      filter.frequency.setValueAtTime(filterFreqStart, t0);
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, filterFreqEnd), t0 + duration);

      var gain = ac.createGain();
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(gainPeak || 0.16, t0 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ac.destination);
      src.start(t0);
    }

    return {
      unlock: ensureContext,

      playSlideLaunch: function (power) {
        var p = power || 0.5;
        playNoiseWhoosh(0.32 + p * 0.25, 420 + p * 350, 180, 0.16);
        playTone(220, 340 + p * 180, 0.16, 'sine', 0.10, 0);
      },

      playBrakeSqueak: function () {
        playTone(980, 620, 0.14, 'sawtooth', 0.06, 0);
        playTone(1150, 740, 0.11, 'sine', 0.08, 0.05);
        playNoiseWhoosh(0.18, 1200, 400, 0.10);
      },

      playWaxBoost: function () {
        var notes = [523.25, 659.25, 783.99, 1046.5];
        for (var i = 0; i < notes.length; i++) {
          playTone(notes[i], notes[i] * 1.04, 0.11, 'sine', 0.09, i * 0.035);
        }
      },

      playWallBounce: function () {
        playTone(190, 360, 0.13, 'triangle', 0.14, 0);
      },

      playTeacherStartled: function () {
        playTone(380, 880, 0.14, 'triangle', 0.10, 0);
      },

      playSuresureSuccess: function (streak) {
        var base = (streak >= 3) ? [587.33, 739.99, 880.0, 1174.66] : [523.25, 659.25, 783.99, 1046.5];
        for (var i = 0; i < base.length; i++) {
          playTone(base[i], base[i], 0.20, 'triangle', 0.13, i * 0.055);
        }
      },

      playTwoGateChain: function () {
        var arp = [523.25, 659.25, 783.99, 1046.5, 1318.5];
        for (var i = 0; i < arp.length; i++) {
          playTone(arp[i], arp[i] * 1.02, 0.24, 'triangle', 0.15, i * 0.06);
        }
      },

      playNormalPass: function () {
        playTone(523.25, 523.25, 0.14, 'sine', 0.11, 0);
        playTone(659.25, 659.25, 0.18, 'sine', 0.11, 0.07);
      },

      playOverrunDoorSlam: function () {
        // パタン！という木の戸の音 + コミカルなずっこけ音
        playNoiseWhoosh(0.11, 320, 110, 0.20);
        playTone(260, 165, 0.24, 'triangle', 0.13, 0.06);
      },

      playDustPat: function () {
        playNoiseWhoosh(0.10, 600, 260, 0.12);
      },

      playFireworkBurst: function () {
        playNoiseWhoosh(0.28, 900, 220, 0.16);
        playTone(660, 1240, 0.18, 'sine', 0.10, 0);
      },

      playEndingFanfare: function (endingType) {
        if (endingType === 'ENDING_TRIUMPH') {
          var notes = [523.25, 659.25, 783.99, 1046.5, 987.77, 1046.5];
          var times = [0, 0.09, 0.18, 0.28, 0.44, 0.56];
          for (var i = 0; i < notes.length; i++) {
            playTone(notes[i], notes[i], 0.28, 'triangle', 0.15, times[i]);
          }
        } else if (endingType === 'ENDING_WIN') {
          var wNotes = [440, 554.37, 659.25, 880];
          for (var j = 0; j < wNotes.length; j++) {
            playTone(wNotes[j], wNotes[j], 0.22, 'triangle', 0.13, j * 0.09);
          }
        } else {
          // ふかふかマットにズボッ！
          playNoiseWhoosh(0.25, 280, 90, 0.18);
          playTone(290, 195, 0.22, 'sine', 0.13, 0.05);
          playTone(240, 155, 0.28, 'sine', 0.13, 0.24);
        }
      }
    };
  }

  global.SuresureAudio = {
    createSoundEngine: createSoundEngine
  };
})(typeof window !== 'undefined' ? window : globalThis);
