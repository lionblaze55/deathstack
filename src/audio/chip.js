/**
 * Chip: a tiny software sound chip built on the Web Audio API, imitating an 8-bit console. It
 * makes only two kinds of sound: pulse or triangle tones, and shift-register noise. Both sound
 * effects (sfx.js) and music (music.js) are built from tone() and nz() calls, so every sound in
 * the game has the same retro character and no audio files are loaded.
 *
 * Two Chip instances exist, CHIP_SFX and CHIP_MUS, created in audio() (sfx.js). They share one
 * AudioContext but write to separate gain buses, so effects and music volumes are independent.
 *
 * All times are in seconds on the AudioContext clock (AC.currentTime). Frequencies are in hertz.
 * Volume envelopes and pitch slides are stepped 60 times a second on purpose, like the update
 * rate of an old console.
 *
 * Rules: Chip is a class declaration, which is not hoisted, but it is only used inside audio(), so
 * the load order (chip.js before sfx.js) is not critical. Keep this file free of game state.
 */

/**
 * The sound chip. Construct with an AudioContext and the node every voice should connect to.
 * Use tone() for pitched sounds and nz() for noise. Voices are one-shot: each call creates its own
 * oscillator or buffer source and lets it expire.
 */
class Chip {
  /**
   * @param {AudioContext} ctx the shared audio context
   * @param {AudioNode} out destination for all voices (a gain bus in sfx.js)
   */
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    this.waves = {};
    this.noises = {};
  }
  /**
   * Get (and cache) a pulse-wave oscillator shape with the given duty cycle, built from 39
   * harmonics of the Fourier series. 0.5 is a square wave; smaller values sound thinner and
   * nasal (the game uses 0.125, 0.25 and 0.5).
   * @param {number} duty fraction of each cycle the wave is high, 0 to 1
   * @returns {PeriodicWave} wave to pass to OscillatorNode.setPeriodicWave
   */
  pulse(duty) {
    if (this.waves[duty]) return this.waves[duty];
    const n = 40,
      re = new Float32Array(n),
      im = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      re[k] = 0;
      im[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
    }
    return (this.waves[duty] = this.ctx.createPeriodicWave(re, im));
  }
  /**
   * Get (and cache) 1.5 seconds of noise from a 15-bit linear-feedback shift register, the same
   * kind of generator an old sound chip uses. The register is clocked at about 22 kHz regardless
   * of sample rate. Short mode taps a different bit, so the sequence repeats quickly and sounds
   * metallic and pitched; long mode sounds like plain static.
   * @param {boolean} short true for the metallic short-sequence noise
   * @returns {AudioBuffer} mono noise buffer
   */
  noiseBuf(short) {
    const key = short ? 's' : 'l';
    if (this.noises[key]) return this.noises[key];
    const sr = this.ctx.sampleRate,
      len = Math.floor(sr * 1.5),
      buf = this.ctx.createBuffer(1, len, sr),
      d = buf.getChannelData(0);
    let reg = 1,
      v = 1,
      c = 0;
    const hold = Math.max(1, Math.round(sr / 22000));
    for (let i = 0; i < len; i++) {
      if (c++ % hold === 0) {
        const fb = (reg ^ (reg >> (short ? 6 : 1))) & 1;
        reg = (reg >> 1) | (fb << 14);
        v = reg & 1 ? 1 : -1;
      }
      d[i] = v;
    }
    return (this.noises[key] = buf);
  }
  /* Volume falls in 16 steps from vol to sustain over dur. */
  /**
   * Apply a volume envelope to a gain node: start at `vol`, fall in at most 15 steps to `sustain`
   * (or to silence if none) over `dur`, then cut to zero. Steps and 16-level volume rounding
   * imitate the blocky decay of a hardware envelope.
   * @param {GainNode} g the gain node to schedule
   * @param {number} t start time in seconds
   * @param {number} dur length of the note in seconds
   * @param {number} vol starting volume, 0 to 1
   * @param {number} [sustain] volume the note decays to by its end; omitted means decay to zero
   */
  env(g, t, dur, vol, sustain) {
    /* Silent until the note starts, or the first sample clicks at full volume. */
    g.gain.value = 0;
    g.gain.setValueAtTime(0, Math.max(0, t - 0.002));
    const steps = Math.max(1, Math.min(15, Math.round(dur * 60)));
    const end = sustain ? sustain / vol : 0;
    g.gain.setValueAtTime(vol, t);
    for (let i = 1; i < steps; i++) {
      const f = i / steps;
      g.gain.setValueAtTime((vol * Math.round(16 * (1 - f * (1 - end)))) / 16, t + dur * f);
    }
    g.gain.setValueAtTime(0, t + dur);
  }
  /**
   * Play one pitched note. Pitch effects are mutually exclusive and checked in this order: slide
   * (`to`), arpeggio (`arp`), vibrato (`vib`).
   * @param {number} t start time in seconds on the AudioContext clock
   * @param {object} o note options
   * @param {number} o.f start frequency in Hz
   * @param {number} [o.dur] length in seconds, default 0.1
   * @param {number} [o.duty] pulse duty cycle, default 0.5 (ignored when `tri` is set)
   * @param {boolean} [o.tri] use a triangle wave (soft, used for bass and kicks)
   * @param {number} [o.vol] starting volume, default 0.2
   * @param {number} [o.sus] volume to decay to, see env()
   * @param {number} [o.to] slide exponentially to this frequency in Hz over the note
   * @param {number[]} [o.arp] arpeggio in semitone offsets from f, stepped every 1/60 s in a loop
   * @param {number} [o.vib] vibrato depth: from frame 10 on, the pitch swings up and down by
   *   vib/10 semitones every 3 frames; only applied to notes longer than 0.2 s
   */
  tone(t, o) {
    const ctx = this.ctx,
      osc = ctx.createOscillator(),
      g = ctx.createGain();
    const dur = o.dur || 0.1,
      f0 = o.f;
    if (o.tri) osc.type = 'triangle';
    else osc.setPeriodicWave(this.pulse(o.duty || 0.5));
    osc.frequency.setValueAtTime(f0, t);
    const frames = Math.floor(dur * 60);
    if (o.to) {
      for (let i = 1; i <= frames; i++)
        osc.frequency.setValueAtTime(f0 * Math.pow(o.to / f0, i / frames), t + i / 60);
    } else if (o.arp) {
      for (let i = 1; i <= frames; i++)
        osc.frequency.setValueAtTime(f0 * Math.pow(2, o.arp[i % o.arp.length] / 12), t + i / 60);
    } else if (o.vib && dur > 0.2) {
      for (let i = 10; i <= frames; i++)
        osc.frequency.setValueAtTime(
          f0 * Math.pow(2, (i % 6 < 3 ? o.vib : -o.vib) / 120),
          t + i / 60
        );
    }
    this.env(g, t, dur, o.vol == null ? 0.2 : o.vol, o.sus);
    osc.connect(g);
    g.connect(this.out);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }
  /**
   * Play one burst of noise (drums, impacts, explosions, footsteps).
   * @param {number} t start time in seconds on the AudioContext clock
   * @param {object} o burst options
   * @param {number} [o.dur] length in seconds, default 0.08
   * @param {number} [o.rate] playback speed of the noise buffer; lower is a deeper rumble,
   *   higher is a hiss. Default 1
   * @param {number} [o.to] slide the rate to this value over the burst
   * @param {boolean} [o.short] use the metallic short-sequence noise, see noiseBuf
   * @param {number} [o.vol] starting volume, default 0.2
   * @param {number} [o.sus] volume to decay to, see env()
   */
  nz(t, o) {
    const ctx = this.ctx,
      s = ctx.createBufferSource(),
      g = ctx.createGain();
    const dur = o.dur || 0.08;
    s.buffer = this.noiseBuf(o.short);
    const r0 = o.rate || 1;
    s.playbackRate.setValueAtTime(r0, t);
    if (o.to) {
      const frames = Math.floor(dur * 60);
      for (let i = 1; i <= frames; i++)
        s.playbackRate.setValueAtTime(r0 + ((o.to - r0) * i) / frames, t + i / 60);
    }
    this.env(g, t, dur, o.vol == null ? 0.2 : o.vol, o.sus);
    s.connect(g);
    g.connect(this.out);
    s.start(t, (t * 7.13) % 1);
    s.stop(t + dur + 0.02);
  }
}
