/**
 * Background music: original chiptune tracks written as text, and the scheduler that plays them.
 * Everything is generated from the TRACKS table through the Chip voices in chip.js; there are no
 * audio files. A track is a 4-bar chord/lead loop with a bass line, an arpeggio and a drum
 * pattern. musicStep() turns one 16th-note step of a track into notes, and Music.tick() schedules
 * steps slightly ahead of the audio clock.
 *
 * ---- How to write a track ----
 * Add an entry to TRACKS (see its comment for every field). The notation, in short:
 * - Time: a step is a 16th note. A bar is 16 steps, so every pattern string has 16 characters
 *   (one per step, left to right). Sections A and B are 4 bars each: ch and le have 4 entries.
 * - Pitch is by scale degree, not by absolute note name. The track picks a MIDI `root` (the
 *   tonic) and a `scale` from SCALES, so the same text can be transposed or put in a new mode by
 *   changing those two fields. A-G (a-g) mean degrees 1-7 of the scale; for the 'aeolian' scale
 *   rooted on A they are the notes A B C D E F G, which is why the letters look like A minor.
 * - Lead line `le`: letters A-G are notes one octave above the lowercase a-g (lowercase is the
 *   lower octave; the tracks currently use only uppercase). '-' holds the previous note for
 *   another step, '.' is a rest. Example: 'A---C---E-----D-' plays A for 4 steps, C for 4, E for 6
 *   and D for 2.
 * - Chords `ch`: four numbers 1-7, the scale degree (1 = tonic) that is the chord root for each
 *   of the four bars. The bass and arpeggio follow it, the lead does not.
 * - Bass `ba`: 'x' root note one octave below the chord root, 'o' the chord root itself, 'f' a
 *   fifth (4 degrees up) one octave below, '.' sustain/rest. A bass note rings through the
 *   following '.' steps up to the next note (at most 0.7 s).
 * - Arpeggio `ar`: a digit plays a quick note on that step: 0 chord root, 1 the third, 2 the
 *   fifth (all one octave up), 3 the root two octaves up. '.' is silent.
 * - Drums `k` kick, `s` snare, `h` hi-hat: 'x' hits on that step, anything else is silent.
 *   An empty string means no drums of that kind. Kick and snare only sound in "full" mode (see
 *   below); the hi-hat always plays.
 * The ba, ar, k, s and h patterns repeat unchanged every bar; only ch and le change per bar.
 *
 * ---- Playback ----
 * Music.want() picks the track: 'title' on the title screen, 'l0'..'l7' for tower level
 * (G.depth), 'boss' while the Landlord or another awake boss is alive, 'end' in the ending, and
 * nothing at game over. A change of track happens only on a bar line. When enemies are alerted
 * nearby (or Exposure is 75 or more), "intense" mode makes the lead and hats louder and brings in
 * the kick and snare.
 *
 * Works closely with: chip.js (Chip), sfx.js (AC, CHIP_MUS, midi, setVolumes) and
 * ui/sheets/settings.js
 * (shows Music.now() and the volume sliders handled at the bottom of this file).
 *
 * Rules: this file registers document-level listeners when it loads. TRACKS ids 'l0' to 'l7' must
 * exist for every level in STRATA (data/levels.js). If want() returned an id with no track, tick()
 * would throw on every 60 ms wake-up (only the call to musicStep is wrapped in try/catch).
 */

// ---- Scales and tracks ----

/**
 * Scales as semitone offsets from the tonic, one per scale degree. Tracks refer to them by name
 * in their `scale` field: aeolian (natural minor), phrygian (dark, flat second), dorian (minor
 * with a bright sixth) and harmonic (harmonic minor, raised seventh).
 * @type {Object<string, number[]>}
 */
const SCALES = {
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  harmonic: [0, 2, 3, 5, 7, 8, 11],
};

/**
 * All music, keyed by track id: title, l0 to l7 (one per tower level, indexed by G.depth), boss
 * and end. Fields of a track:
 * - name: title shown in the settings sheet.
 * - bpm: tempo in beats per minute; a step is a quarter of a beat.
 * - root: MIDI note number of the tonic (45 is A2, 57 is A3). The lead is written 12 (lowercase)
 *   or 24 (uppercase) semitones above it, plus the scale offset.
 * - scale: key of SCALES.
 * - form: order of sections as letters, e.g. 'AABA'. Each letter plays that section for 4 bars,
 *   then the form repeats. A track has only the sections its form names (A, B).
 * - always: 1 to play kick and snare even when nothing is threatening (calm tracks omit it, so
 *   their drums enter only in intense mode).
 * - echo: 1 to add a quiet repeat of each lead note 3 steps later (a dotted-eighth echo).
 * - A, B: sections: { ch: [4 chord roots, degrees 1-7], le: [4 lead strings of 16 steps] }.
 * - ba, ar, k, s, h: 16-step bass, arpeggio, kick, snare and hi-hat patterns, repeated every
 *   bar. The notation is described in the file header.
 */
const TRACKS = {
  title: {
    name: 'Neon Rain',
    bpm: 100,
    root: 57,
    scale: 'aeolian',
    form: 'AABA',
    always: 1,
    echo: 1,
    A: {
      ch: [1, 6, 3, 7],
      le: ['A---C---E-----D-', 'C-------F---E-C-', 'E---G---C-----D-', 'D-------B---G---'],
    },
    B: {
      ch: [4, 1, 5, 7],
      le: ['F---A---D---C-A-', 'C---E---A-------', 'G---B---E---D-C-', 'D---G---B---D---'],
    },
    ba: 'x..x..x.x..x.o..',
    ar: '0.1.2.1.0.1.2.3.',
    k: 'x...x...x...x...',
    s: '....x.......x...',
    h: '..x...x...x...x.',
  },
  l0: {
    name: 'Runoff',
    bpm: 84,
    root: 52,
    scale: 'phrygian',
    form: 'AB',
    echo: 1,
    A: {
      ch: [1, 1, 2, 1],
      le: ['A-------C---B---', '........E---C-A-', 'B-------D---F-D-', 'C---B---A-------'],
    },
    B: {
      ch: [6, 4, 2, 1],
      le: ['F---E---C-------', 'D-------A---F---', 'B---D---F---E-D-', 'E-------A-------'],
    },
    ba: 'x.......x..x....',
    ar: '0...1...2...1...',
    k: 'x.......x.......',
    s: '............x...',
    h: '....x.......x...',
  },
  l1: {
    name: 'Hot Soup',
    bpm: 120,
    root: 50,
    scale: 'dorian',
    form: 'AABB',
    A: {
      ch: [1, 4, 1, 5],
      le: ['A-C-E-C-A---G-E-', 'F-A-D-A-F---E-D-', 'E-A-C-E-A---C-B-', 'G---B---E---D-C-'],
    },
    B: {
      ch: [3, 7, 4, 5],
      le: ['E-G-C-E-G---E-C-', 'D-G-B-D-G---D-B-', 'A---F---D---F-A-', 'B-G-E-G-B---A-G-'],
    },
    ba: 'x.x.o.x.x.x.o.x.',
    ar: '0.2.1.2.0.2.3.2.',
    k: 'x.....x.x.....x.',
    s: '....x.......x.x.',
    h: 'x.x.x.x.x.x.x.x.',
  },
  l2: {
    name: 'Press Line',
    bpm: 134,
    root: 55,
    scale: 'aeolian',
    form: 'AB',
    A: {
      ch: [1, 1, 6, 7],
      le: ['A.A.A...C.C.E...', 'A.A.A...E.C.A...', 'F.F.F...A.A.C...', 'G.G.D...B.D.G...'],
    },
    B: {
      ch: [3, 7, 6, 5],
      le: ['E---G---C.E.G...', 'D---G---B.D.G...', 'C---F---A.C.F...', 'B---G---E---G-B-'],
    },
    ba: 'xx.xx.x.xx.xo.x.',
    ar: '0.0.2.0.3.0.2.0.',
    k: 'x..x..x.x..x..x.',
    s: '....x.......x..x',
    h: 'x.xxx.xxx.xxx.xx',
  },
  l3: {
    name: 'Flood Line',
    bpm: 72,
    root: 48,
    scale: 'harmonic',
    form: 'AB',
    echo: 1,
    A: {
      ch: [1, 4, 1, 5],
      le: ['E-------........', 'F-------A---....', 'E---C---A-------', 'G-------B---....'],
    },
    B: {
      ch: [6, 4, 5, 1],
      le: ['C-------F---....', 'A---F---D-------', 'B---G---E-------', 'A-------........'],
    },
    ba: 'x.......f.......',
    ar: '0.1.2.3.2.1.0.1.',
    k: 'x...............',
    s: '................',
    h: '........x.......',
  },
  l4: {
    name: 'Table Nine',
    bpm: 124,
    root: 54,
    scale: 'aeolian',
    form: 'AABA',
    A: {
      ch: [1, 3, 7, 6],
      le: ['A...C...E...C...', 'G...E...C...E...', 'G...B...D...B...', 'F...A...C...A...'],
    },
    B: {
      ch: [4, 6, 5, 5],
      le: ['D.F.A.F.D.F.A.C.', 'F.A.C.A.F.A.C.E.', 'E.G.B.G.E.G.B.D.', 'B---G---E-------'],
    },
    ba: 'x.x.x.x.x.x.x.x.',
    ar: '0120312001203120',
    k: 'x...x...x...x...',
    s: '....x.......x...',
    h: 'xxxxxxxxxxxxxxxx',
  },
  l5: {
    name: 'Keep It Warm',
    bpm: 88,
    root: 47,
    scale: 'dorian',
    form: 'AB',
    echo: 1,
    A: {
      ch: [1, 4, 7, 1],
      le: ['E-----C-A-------', 'F-----A-D-------', 'D-----B-G---B-D-', 'C---B---A-------'],
    },
    B: {
      ch: [3, 7, 4, 5],
      le: ['G-----E-C-------', 'B-----G-D-------', 'A-----F-D---E-F-', 'G---B---E-------'],
    },
    ba: 'x.......f.......',
    ar: '0..1..2.3..2..1.',
    k: 'x.......x.......',
    s: '................',
    h: '....x.......x...',
  },
  l6: {
    name: 'Final Notice',
    bpm: 144,
    root: 45,
    scale: 'phrygian',
    form: 'AABB',
    A: {
      ch: [1, 2, 1, 7],
      le: ['A.AC.AE.A.AC.BA.', 'B.BD.BF.B.BD.CB.', 'A.AC.AE.G.EC.BA.', 'G.GB.GD.G---B-D-'],
    },
    B: {
      ch: [6, 2, 4, 5],
      le: ['F-A-C-F-E-C-A-C-', 'F-D-B-D-F-D-B-A-', 'D-F-A-D-C-A-F-A-', 'E-G-B-E-G---B---'],
    },
    ba: 'x.xx.xx.x.xx.xo.',
    ar: '0.1.2.1.3.2.1.2.',
    k: 'x.x.x.x.x.x.x.xx',
    s: '....x.......x..x',
    h: 'xxxxxxxxxxxxxxxx',
  },
  l7: {
    name: '212 Million Ports',
    bpm: 104,
    root: 50,
    scale: 'harmonic',
    form: 'AB',
    echo: 1,
    A: {
      ch: [1, 1, 6, 5],
      le: ['A-------........', 'E---C---A-------', 'F---A---C-------', 'G-------E---B---'],
    },
    B: {
      ch: [4, 1, 2, 5],
      le: ['D---F---A-------', 'E---C---A-------', 'B---D---F-------', 'G---E---B-------'],
    },
    ba: 'x...x...x...x...',
    ar: '0.....1.....2...',
    k: 'x.......x.......',
    s: '............x...',
    h: '..x...x...x...x.',
  },
  boss: {
    name: 'Eviction',
    bpm: 160,
    root: 45,
    scale: 'harmonic',
    form: 'AB',
    always: 1,
    A: {
      ch: [1, 6, 4, 5],
      le: ['A.CE.AC.E.AC.EA.', 'F.AC.FA.C.FA.CF.', 'D.FA.DF.A.DF.AD.', 'E.GB.EG.B.EG.BE.'],
    },
    B: {
      ch: [1, 2, 1, 5],
      le: ['A-C-E-A-C-E-A-C-', 'B-D-F-B-D-F-B-D-', 'A-G-E-C-A-C-E-G-', 'G-B-E-G-B---E---'],
    },
    ba: 'xxo.xxo.xxo.xxo.',
    ar: '0123012301230123',
    k: 'x.x.x.x.x.x.x.x.',
    s: '....x.......x.xx',
    h: 'xxxxxxxxxxxxxxxx',
  },
  end: {
    name: 'Open Source',
    bpm: 78,
    root: 57,
    scale: 'dorian',
    form: 'AB',
    echo: 1,
    A: {
      ch: [1, 4, 7, 1],
      le: ['A---C---E-------', 'F---A---D---C-A-', 'G---B---D-------', 'E---C---A-------'],
    },
    B: {
      ch: [3, 4, 5, 1],
      le: ['G---E---C-------', 'A---F---D-------', 'G---B---E-------', 'A-------........'],
    },
    ba: 'x.......x.......',
    ar: '0.1.2.3.2.1.0.1.',
    k: '',
    s: '',
    h: '',
  },
};

// ---- Turning notation into notes ----

/**
 * Convert a scale degree to a MIDI note number in a track's key.
 * @param {object} tr the track (uses root and scale)
 * @param {number} d 0-based scale degree; may be negative or past 6, which wraps into other
 *   octaves (degree 7 is the tonic one octave up)
 * @param {number} [oct] extra octaves to add or subtract
 * @returns {number} MIDI note number
 */
function deg(tr, d, oct) {
  /* d is a 0-based scale degree, and may run past the octave. */
  const sc = SCALES[tr.scale],
    n = sc.length;
  return tr.root + sc[((d % n) + n) % n] + 12 * (Math.floor(d / n) + (oct || 0));
}

/**
 * Convert a lead-line letter to a MIDI note number. 'a' to 'g' are degrees 1 to 7 and uppercase is
 * one octave above lowercase. Even the lowercase notes sit 12 semitones above the tonic.
 * @param {object} tr the track
 * @param {string} ch one letter from a lead string (not '.' or '-')
 * @returns {number} MIDI note number
 */
function leadNote(tr, ch) {
  const low = ch.toLowerCase();
  const d = 'abcdefg'.indexOf(low);
  return deg(tr, d, ch === low ? 0 : 1) + 12;
}

/**
 * Play everything that starts on one 16th-note step: lead, echo, arpeggio, bass and drums.
 * Called by Music.tick once per step with a start time slightly in the future.
 * @param {Chip} chip the music chip (CHIP_MUS)
 * @param {object} tr the track to play
 * @param {number} step steps since the track started; step % 16 is the position in the bar, and
 *   the bar number picks the section (4 bars each, following tr.form) and the row within it
 * @param {number} t start time in seconds on the AudioContext clock
 * @param {boolean} intense true when a fight is on: louder lead and hats, drums enabled
 */
function musicStep(chip, tr, step, t, intense) {
  // sd is the length of one step in seconds; s is the position in the bar, bar the bar number.
  const sd = 60 / tr.bpm / 4,
    s = step % 16,
    bar = Math.floor(step / 16);
  // Pick the section letter for this bar (4 bars per section, form loops), then chord and lead row.
  const sec = tr[tr.form[Math.floor(bar / 4) % tr.form.length]];
  const bi = bar % 4,
    root = sec.ch[bi] - 1;
  const lead = sec.le[bi];
  const c = lead[s];
  // Lead volume: a little louder in the fight mix.
  const lv = intense ? 0.16 : 0.13;
  // Lead: a new note starts on a letter; following '-' steps lengthen it (capped at 1.4 s).
  if (c && c !== '.' && c !== '-') {
    let hold = 1;
    while (s + hold < 16 && lead[s + hold] === '-') hold++;
    const f = midi(leadNote(tr, c)),
      dur = Math.min(sd * hold * 0.96, 1.4);
    chip.tone(t, { f, dur, duty: 0.25, vol: lv, sus: 0.06, vib: 3 });
    // Echo: the same note, three steps later, at 30% volume.
    if (tr.echo)
      chip.tone(t + sd * 3, {
        f,
        dur: Math.min(dur, sd * 2),
        duty: 0.25,
        vol: lv * 0.3,
        sus: 0.02,
      });
  }
  // Arpeggio: tones 0-2 stack in thirds (2 scale degrees apart); 3 is the root two octaves up.
  const a = tr.ar[s];
  if (a && a !== '.') {
    const i = +a;
    const n = i === 3 ? deg(tr, root, 2) : deg(tr, root + i * 2, 1);
    chip.tone(t, { f: midi(n), dur: sd * 0.8, duty: 0.125, vol: intense ? 0.085 : 0.07 });
  }
  // Bass: triangle wave, lengthened over following rests.
  const b = tr.ba[s];
  if (b && b !== '.') {
    const n = b === 'o' ? deg(tr, root, 0) : b === 'f' ? deg(tr, root + 4, -1) : deg(tr, root, -1);
    let hold = 1;
    while (s + hold < 16 && tr.ba[s + hold] === '.') hold++;
    chip.tone(t, {
      f: midi(n),
      dur: Math.min(sd * hold * 0.9, 0.7),
      tri: true,
      vol: 0.34,
      sus: 0.14,
    });
  }
  // Drums. Kick and snare need the full mix; the hat plays always, alternating between noise
  // types on odd steps for variety.
  const full = intense || tr.always;
  if (full && tr.k[s] === 'x') {
    chip.tone(t, { f: 150, to: 45, dur: 0.09, tri: true, vol: 0.4 });
    chip.nz(t, { dur: 0.015, rate: 0.5, vol: 0.09 });
  }
  if (full && tr.s[s] === 'x') chip.nz(t, { dur: 0.11, rate: 0.45, vol: 0.19 });
  if (tr.h[s] === 'x')
    chip.nz(t, { dur: 0.018, rate: 1, short: !!(step % 2), vol: intense ? 0.06 : 0.04 });
}

// ---- Scheduler ----

/**
 * Music player state and scheduler. Fields: timer is the setInterval id (0 until start()), id the
 * key of the track now playing (null for silence), step the 16th-note position within that
 * track, next the AudioContext time at which the next step should start, and intense whether
 * the fight mix is on. It is a lookahead scheduler: tick() runs every 60 ms and queues every
 * step due within the next 0.25 s, so timing stays steady even if the page stutters.
 */
const Music = {
  timer: 0,
  id: null,
  step: 0,
  next: 0,
  intense: false,
  /**
   * Decide which track should play now.
   * @returns {string|null} a key of TRACKS, or null for silence (game over)
   */
  want() {
    const scr = $('screen');
    if (scr && scr.querySelector('.title-wrap')) return 'title';
    if (!G) return 'title';
    if (G.ending) return 'end';
    if (G.over) return null;
    if (G.bots.some(b => b.boss && !b.dormant && !b.dead)) return 'boss';
    return 'l' + G.depth;
  },
  /**
   * True when the fight mix should be on: Exposure (G.scrutiny) is 75 or more (KILL ORDER), or an
   * alerted hostile robot is in view within 14 tiles of the player.
   * @returns {boolean}
   */
  fighting() {
    if (!G || G.over || !G.bots) return false;
    if (G.scrutiny >= 75) return true;
    const p = player();
    return G.bots.some(
      b =>
        !b.isP &&
        b.aware > 0 &&
        Game.hostile(b, p) &&
        cheb(b.x, b.y, p.x, p.y) <= 14 &&
        VIS[idx(b.x, b.y)]
    );
  },
  /**
   * Start the scheduler timer if it is not running and audio exists. Called from audio() in
   * sfx.js each time audio is unlocked; safe to call repeatedly.
   */
  start() {
    if (!this.timer && AC) {
      this.next = 0;
      this.timer = setInterval(() => this.tick(), 60);
    }
  },
  /**
   * Name of the track now playing, for the settings sheet.
   * @returns {string|null} the track name, or null if nothing is playing
   */
  now() {
    return this.id && TRACKS[this.id] ? TRACKS[this.id].name : null;
  },
  /**
   * One scheduler wake-up (every 60 ms). Does nothing while audio is suspended or music is off
   * (and forgets the current track if music is off, so it restarts from the top later).
   * Otherwise it queues steps until 0.25 s ahead of the audio clock, at most 16 per wake-up.
   */
  tick() {
    if (!AC || !CFG.music || AC.state !== 'running') {
      this.id = CFG.music ? this.id : null;
      return;
    }
    const now = AC.currentTime;
    // If we fell behind (tab was throttled), restart the clock instead of playing a burst.
    if (this.next < now) this.next = now + 0.05;
    let guard = 0;
    while (this.next < now + 0.25 && guard++ < 16) {
      // Only change track on a bar line (or when nothing is playing yet).
      const beat = this.step % 16 === 0 || !this.id;
      if (beat) {
        const w = this.want();
        if (w !== this.id) {
          this.id = w;
          this.step = 0;
        }
      }
      if (!this.id) {
        this.next = now + 0.25;
        return;
      }
      // Re-check the fight state once per beat.
      if (this.step % 4 === 0) this.intense = this.fighting();
      const tr = TRACKS[this.id];
      try {
        musicStep(CHIP_MUS, tr, this.step, this.next, this.intense);
      } catch (e) {}
      this.next += 60 / tr.bpm / 4;
      this.step++;
    }
  },
};

// ---- Page and settings listeners ----

/** Suspend audio when the page is hidden (phone locked, tab switched); resume on return. */
document.addEventListener('visibilitychange', () => {
  if (!AC) return;
  try {
    if (document.visibilityState === 'hidden') AC.suspend();
    else if (CFG.sound || CFG.music) AC.resume();
  } catch (e) {}
});

/**
 * Settings sliders (#sfxVol and #musicVol, 0 to 100 in ui/sheets/settings.js): update the volume,
 * the label text above the slider, the buses and the saved config as the thumb moves.
 */
document.addEventListener('input', ev => {
  const id = ev.target.id;
  if (id === 'sfxVol') {
    CFG.volume = +ev.target.value / 100;
    ev.target.previousElementSibling.textContent = 'Effects volume: ' + ev.target.value + '%';
    setVolumes();
    saveCfg();
  }
  if (id === 'musicVol') {
    CFG.musicVol = +ev.target.value / 100;
    ev.target.previousElementSibling.textContent = 'Music volume: ' + ev.target.value + '%';
    setVolumes();
    saveCfg();
  }
});

/** Releasing the effects slider plays a sample sound so the new level can be judged. */
document.addEventListener('change', ev => {
  if (ev.target.id === 'sfxVol') sfx('pickup');
});
