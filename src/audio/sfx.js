/**
 * Sound effects and the audio graph. Defines the SFX recipe table, creates the shared
 * AudioContext on first use, plays named effects with sfx(), and maps render effects to sounds
 * with soundFor().
 *
 * ---- Audio graph ----
 * CHIP_SFX -> BUS_SFX \
 *                       >-> compressor -> speakers
 * CHIP_MUS -> BUS_MUS /
 * Each Chip (chip.js) writes to its own gain bus so sound and music volumes are separate
 * (setVolumes). A compressor on the output keeps layered noise from clipping.
 *
 * Entry points: sfx(name) from the UI and engine hooks, audio() to unlock and start audio (it must
 * run inside a user gesture on phones), setVolumes() after a volume or on/off change, and
 * soundFor(effect), which render/effects.js calls once when a queued effect first plays.
 * The engine never plays sounds directly: it pushes {k: 'sfx', s: name} effects with fx(), and
 * drawFx calls soundFor when the effect's turn comes, so sounds line up with the animation.
 *
 * Works closely with: chip.js (Chip), music.js (Music, started from audio()), render/effects.js,
 * ui/sheets/settings.js and ui/core.js (CFG.sound, CFG.music, CFG.volume, CFG.musicVol).
 *
 * Rules: load order is chip.js, sfx.js, music.js. audio() calls Music.start(), but only at run
 * time, so music.js may load after this file. Browsers refuse to start audio before a user
 * gesture, so audio() is wrapped in try/catch and may return an unstarted context.
 */

// ---- Effect recipes ----

/**
 * Convert a MIDI note number to a frequency in Hz (equal temperament, note 69 is A4 = 440 Hz).
 * Used by SFX recipes and by music.js to write melodies as note numbers.
 * @param {number} n MIDI note number; 60 is middle C, +12 is one octave up
 * @returns {number} frequency in Hz
 */
const midi = n => 440 * Math.pow(2, (n - 69) / 12);

/**
 * Sound effect recipes, keyed by effect name. Each entry is a function (c, t) that schedules a few
 * Chip.tone / Chip.nz calls: c is the Chip to play on and t the start time in seconds. Offsets like
 * `t + 0.05` sequence the notes of one effect. For the options of tone and nz (f, to, dur, duty,
 * tri, vol, arp, rate, short) see chip.js. Volumes are 0 to 1 and kept low so effects can layer.
 *
 * Groups: UI (ui, toggle, lock, deny); steps (step, stepTreads, stepHover: picked by the player's
 * drive type); weapons by damage type (KI kinetic, TH thermal, EM electromagnetic, EX explosive,
 * plus melee, miss); damage taken (hit, hitme, hitcore, shield, sever, partlost, kill, blast);
 * pickups and building (pickup, scrap, attach, repair, fab, vent); alerts (notice,
 * report, alarm, hunters, brownout, overheat, lowcore); hacking (hackKey, hackOk, hackNo,
 * hackLock); and story beats (ascend, boss, death, win).
 *
 * To add an effect, add a recipe here and trigger it with sfx('name') in UI code or
 * fx({k: 'sfx', s: 'name'}) in engine code. Names are not checked: an unknown name is silent.
 * @type {Object<string, function(Chip, number): void>}
 */
const SFX = {
  ui: (c, t) => c.tone(t, { f: 1320, dur: 0.03, duty: 0.25, vol: 0.09 }),
  toggle: (c, t) => {
    c.tone(t, { f: 660, dur: 0.03, duty: 0.25, vol: 0.12 });
    c.tone(t + 0.03, { f: 990, dur: 0.03, duty: 0.25, vol: 0.12 });
  },
  lock: (c, t) => {
    c.tone(t, { f: 880, dur: 0.04, duty: 0.125, vol: 0.14 });
    c.tone(t + 0.05, { f: 1320, dur: 0.06, duty: 0.125, vol: 0.14 });
  },
  step: (c, t) => c.nz(t, { dur: 0.025, rate: 0.35, vol: 0.05, short: true }),
  stepTreads: (c, t) => c.nz(t, { dur: 0.05, rate: 0.14, vol: 0.09 }),
  stepHover: (c, t) => c.tone(t, { f: 150, to: 190, dur: 0.05, tri: true, vol: 0.09 }),
  KI: (c, t) => {
    c.nz(t, { dur: 0.09, rate: 0.9, to: 0.18, vol: 0.28 });
    c.tone(t, { f: 420, to: 90, dur: 0.05, duty: 0.5, vol: 0.14 });
  },
  TH: (c, t) => c.tone(t, { f: 1500, to: 240, dur: 0.14, duty: 0.25, vol: 0.2 }),
  EM: (c, t) => c.tone(t, { f: 880, arp: [0, 7, 12, 19], dur: 0.15, duty: 0.125, vol: 0.18 }),
  EX: (c, t) => {
    c.tone(t, { f: 110, to: 340, dur: 0.14, duty: 0.5, vol: 0.18 });
    c.nz(t, { dur: 0.14, rate: 0.25, to: 0.6, vol: 0.14 });
  },
  miss: (c, t) => c.tone(t, { f: 1900, to: 1100, dur: 0.05, duty: 0.125, vol: 0.05 }),
  melee: (c, t) => {
    c.nz(t, { dur: 0.1, rate: 0.5, to: 0.1, vol: 0.28 });
    c.tone(t, { f: 180, to: 60, dur: 0.09, duty: 0.5, vol: 0.18 });
  },
  hit: (c, t) => c.nz(t, { dur: 0.035, rate: 0.7, short: true, vol: 0.13 }),
  hitme: (c, t) => {
    c.nz(t, { dur: 0.06, rate: 0.4, short: true, vol: 0.2 });
    c.tone(t, { f: 220, to: 110, dur: 0.06, duty: 0.5, vol: 0.13 });
  },
  hitcore: (c, t) => {
    c.tone(t, { f: 140, to: 55, dur: 0.17, duty: 0.5, vol: 0.28 });
    c.nz(t, { dur: 0.1, rate: 0.3, vol: 0.2 });
  },
  shield: (c, t) => c.tone(t, { f: 700, to: 1400, dur: 0.07, duty: 0.25, vol: 0.1 }),
  sever: (c, t) => {
    c.tone(t, { f: 1760, to: 300, dur: 0.1, duty: 0.125, vol: 0.14 });
    c.nz(t + 0.03, { dur: 0.05, rate: 0.8, short: true, vol: 0.13 });
  },
  partlost: (c, t) => {
    [76, 72, 67, 60].forEach((n, i) =>
      c.tone(t + i * 0.045, { f: midi(n), dur: 0.05, duty: 0.25, vol: 0.2 })
    );
    c.nz(t, { dur: 0.16, rate: 0.3, vol: 0.18 });
  },
  kill: (c, t) => {
    c.nz(t, { dur: 0.22, rate: 0.5, to: 0.07, vol: 0.28 });
    [72, 67, 60, 55, 48].forEach((n, i) =>
      c.tone(t + i * 0.03, { f: midi(n), dur: 0.035, duty: 0.5, vol: 0.13 })
    );
  },
  blast: (c, t) => {
    c.nz(t, { dur: 0.42, rate: 0.28, to: 0.04, vol: 0.42 });
    c.tone(t, { f: 95, to: 32, dur: 0.32, tri: true, vol: 0.4 });
  },
  pickup: (c, t) => {
    c.tone(t, { f: midi(76), dur: 0.05, duty: 0.25, vol: 0.14 });
    c.tone(t + 0.05, { f: midi(83), dur: 0.08, duty: 0.25, vol: 0.14 });
  },
  scrap: (c, t) => {
    c.tone(t, { f: midi(84), dur: 0.035, duty: 0.5, vol: 0.09 });
    c.tone(t + 0.035, { f: midi(88), dur: 0.05, duty: 0.5, vol: 0.09 });
  },
  attach: (c, t) => {
    [55, 62, 67].forEach((n, i) =>
      c.tone(t + i * 0.055, { f: midi(n), dur: 0.05, duty: 0.5, vol: 0.14 })
    );
    c.nz(t + 0.13, { dur: 0.03, rate: 0.6, short: true, vol: 0.12 });
  },
  notice: (c, t) => {
    c.tone(t, { f: 988, dur: 0.05, duty: 0.25, vol: 0.14 });
    c.tone(t + 0.07, { f: 988, dur: 0.05, duty: 0.25, vol: 0.14 });
  },
  report: (c, t) => {
    [84, 79, 84, 79].forEach((n, i) =>
      c.tone(t + i * 0.07, { f: midi(n), dur: 0.06, duty: 0.125, vol: 0.14 })
    );
  },
  alarm: (c, t) => {
    for (let i = 0; i < 3; i++)
      c.tone(t + i * 0.16, { f: 620, to: 930, dur: 0.14, duty: 0.25, vol: 0.18 });
  },
  hunters: (c, t) => {
    c.tone(t, { f: midi(52), to: midi(64), dur: 0.2, duty: 0.5, vol: 0.2 });
    c.tone(t + 0.22, { f: midi(52), to: midi(64), dur: 0.2, duty: 0.5, vol: 0.2 });
  },
  brownout: (c, t) => c.tone(t, { f: 440, to: 55, dur: 0.4, duty: 0.5, vol: 0.2 }),
  overheat: (c, t) => {
    for (let i = 0; i < 4; i++)
      c.tone(t + i * 0.09, { f: 1200 - i * 150, dur: 0.05, duty: 0.125, vol: 0.12 });
  },
  lowcore: (c, t) => {
    c.tone(t, { f: midi(69), dur: 0.1, duty: 0.5, vol: 0.18 });
    c.tone(t + 0.14, { f: midi(65), dur: 0.16, duty: 0.5, vol: 0.18 });
  },
  hackKey: (c, t) => {
    for (let i = 0; i < 5; i++)
      c.tone(t + i * 0.035, { f: 700 + ((i * 317) % 900), dur: 0.02, duty: 0.25, vol: 0.08 });
  },
  hackOk: (c, t) => {
    [72, 76, 79, 84].forEach((n, i) =>
      c.tone(t + 0.16 + i * 0.05, { f: midi(n), dur: 0.06, duty: 0.25, vol: 0.14 })
    );
  },
  hackNo: (c, t) => {
    c.tone(t + 0.16, { f: 196, dur: 0.1, duty: 0.5, vol: 0.2 });
    c.tone(t + 0.28, { f: 147, dur: 0.18, duty: 0.5, vol: 0.2 });
  },
  hackLock: (c, t) => {
    for (let i = 0; i < 5; i++)
      c.tone(t + i * 0.1, { f: i % 2 ? 330 : 494, dur: 0.08, duty: 0.5, vol: 0.2 });
  },
  repair: (c, t) => {
    [60, 64, 67].forEach((n, i) =>
      c.tone(t + i * 0.06, { f: midi(n), dur: 0.06, tri: true, vol: 0.3 })
    );
  },
  vent: (c, t) => c.nz(t, { dur: 0.42, rate: 0.9, to: 0.25, vol: 0.2 }),
  fab: (c, t) => {
    for (let i = 0; i < 4; i++)
      c.nz(t + i * 0.07, { dur: 0.04, rate: 0.5, short: true, vol: 0.14 });
    c.tone(t + 0.3, { f: midi(79), dur: 0.1, duty: 0.25, vol: 0.14 });
  },
  deny: (c, t) => c.tone(t, { f: 180, dur: 0.09, duty: 0.5, vol: 0.14 }),
  ascend: (c, t) => {
    [57, 60, 64, 69, 72, 76, 81].forEach((n, i) =>
      c.tone(t + i * 0.08, { f: midi(n), dur: 0.1, duty: 0.25, vol: 0.18 })
    );
    c.tone(t + 0.56, { f: midi(45), dur: 0.5, tri: true, vol: 0.3 });
  },
  boss: (c, t) => {
    [45, 46, 45, 46].forEach((n, i) =>
      c.tone(t + i * 0.22, { f: midi(n), dur: 0.2, duty: 0.5, vol: 0.28 })
    );
    c.nz(t + 0.88, { dur: 0.4, rate: 0.2, vol: 0.3 });
  },
  death: (c, t) => {
    [69, 68, 67, 66, 65, 64, 62, 57, 45].forEach((n, i) =>
      c.tone(t + i * 0.12, { f: midi(n), dur: 0.12, duty: 0.5, vol: 0.2 })
    );
    c.nz(t + 1, { dur: 0.7, rate: 0.14, to: 0.03, vol: 0.32 });
  },
  win: (c, t) => {
    [69, 72, 76, 81, 79, 76, 81, 84, 88].forEach((n, i) =>
      c.tone(t + i * 0.13, { f: midi(n), dur: 0.15, duty: 0.25, vol: 0.18 })
    );
  },
};

// ---- Audio graph ----

/**
 * Audio graph globals, all null until audio() first runs: AC the AudioContext, CHIP_SFX and
 * CHIP_MUS the two Chip instances, BUS_SFX and BUS_MUS their gain buses. music.js reads AC and
 * CHIP_MUS.
 * @type {AudioContext|null}
 */
let AC = null,
  CHIP_SFX = null,
  CHIP_MUS = null,
  BUS_SFX = null,
  BUS_MUS = null;

/**
 * Create the audio graph on first call and resume it if the browser suspended it, then make sure
 * the music scheduler is running. Does nothing if both sound and music are switched off in the
 * settings. Never throws: if audio is unavailable it just returns what it has.
 * @returns {AudioContext|null} the context, or null if it could not be created or is disabled
 */
function audio() {
  if (!CFG.sound && !CFG.music) return AC;
  try {
    if (!AC) {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      // Limiter-like compressor on the master output: squashes peaks above -12 dB at 6:1.
      const comp = AC.createDynamicsCompressor();
      comp.threshold.value = -12;
      comp.ratio.value = 6;
      comp.attack.value = 0.002;
      comp.release.value = 0.12;
      comp.connect(AC.destination);
      BUS_SFX = AC.createGain();
      BUS_MUS = AC.createGain();
      BUS_SFX.connect(comp);
      BUS_MUS.connect(comp);
      CHIP_SFX = new Chip(AC, BUS_SFX);
      CHIP_MUS = new Chip(AC, BUS_MUS);
      setVolumes();
    }
    if (AC.state === 'suspended' && document.visibilityState !== 'hidden') AC.resume();
    Music.start();
  } catch (e) {}
  return AC;
}

/**
 * Apply the volume settings to the two buses. Music is scaled by 0.75 to sit under the effects.
 * Call it after any change to CFG.sound, CFG.music, CFG.volume or CFG.musicVol.
 */
function setVolumes() {
  if (!AC) return;
  BUS_SFX.gain.value = CFG.sound ? CFG.volume : 0;
  BUS_MUS.gain.value = CFG.music ? CFG.musicVol * 0.75 : 0;
}

// ---- Playing effects ----

/**
 * Time (AudioContext seconds) each effect last played, by name. sfx() uses it to drop repeats
 * within 45 ms, so a volley of many shots does not stack into one loud burst.
 * @type {Object<string, number>}
 */
const lastSfx = {};

/**
 * Play a named sound effect now. Silent if sound is off, the name is not in SFX, or the audio
 * context is not available. Errors inside a recipe are swallowed so audio can never break play.
 * @param {string} name key of SFX
 */
function sfx(name) {
  if (!CFG.sound || !SFX[name] || !audio() || !CHIP_SFX) return;
  const now = AC.currentTime;
  // Drop a repeat of the same effect within 45 ms.
  if (now - (lastSfx[name] || -1) < 0.045) return;
  lastSfx[name] = now;
  try {
    // Start 4 ms ahead so the notes are scheduled before the audio clock reaches them.
    SFX[name](CHIP_SFX, now + 0.004);
  } catch (e) {}
}

/**
 * Choose the sound for a queued render effect when it starts to play (called once per effect by
 * drawFx). Effects out of the player's sight are silent so off-screen fights do not leak sound.
 * Mapping: tracer plays the sound named by its damage type (or 'miss'); a blast plays 'blast'
 * (radius 1 or more, with a 24 ms haptic buzz) or 'kill' (small); a ring plays 'shield'; a
 * floating '!' number plays 'notice'; a {k: 'sfx'} effect plays its own name, and is heard
 * everywhere unless it carries x and y.
 * @param {{k: string, x?: number, y?: number, x0?: number, y0?: number, x1?: number, y1?: number,
 *   w?: string, r?: number, s?: string, txt?: string, miss?: number}} e the effect, as pushed by
 *   fx() in engine/core.js
 */
function soundFor(e) {
  const seen = (x, y) => inb(x, y) && VIS[idx(x, y)];
  if (e.k === 'tracer') {
    if (!seen(e.x0, e.y0) && !seen(e.x1, e.y1)) return;
    sfx(e.miss ? 'miss' : e.w);
  } else if (e.k === 'blast') {
    if (!seen(e.x, e.y)) return;
    sfx(e.r >= 1 ? 'blast' : 'kill');
    if (e.r >= 1) haptic(24);
  } else if (e.k === 'ring') {
    if (seen(e.x, e.y)) sfx('shield');
  } else if (e.k === 'num' && e.txt === '!') {
    if (seen(e.x, e.y)) sfx('notice');
  } else if (e.k === 'sfx') {
    if (e.x != null && !seen(e.x, e.y)) return;
    sfx(e.s);
  }
}
