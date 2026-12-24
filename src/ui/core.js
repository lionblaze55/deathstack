/**
 * UI foundations: user settings (CFG), DOM and storage helpers, autosave, and the click router.
 *
 * Entry points: `CFG`/`loadCfg`/`saveCfg`/`applyCfg` (settings), `$` and `esc` (DOM helpers),
 * `store` (localStorage wrapper), `saveSoon`/`saveNow` (run autosave), and `ACT` plus the single
 * delegated click listener that turns `data-a="name:arg"` attributes into `ACT.name(arg, el, ev)`.
 *
 * Works with: `src/ui/sheets/settings.js` (edits CFG), `src/ui/saves/validate.js` (sanitizeCfg
 * checks imported settings against DEF_CFG), `src/boot.js` (calls loadCfg at startup),
 * `src/render/view.js` (reads CFG.skin/motion and the tile size V.ts).
 *
 * Rules: this file loads before every other `src/ui` file, which assign handlers onto `ACT`.
 * localStorage keys are all prefixed `deathstack.` (`cfg`, `save`, `archive`); renaming a key
 * orphans players' existing saves. Adding a CFG field needs a default in DEF_CFG; sanitizeCfg
 * only accepts keys present there and checks their type against the default.
 */
// ---- Settings ----

/** Canvas font stack used by the map renderer for glyphs and labels. */
const FONT_DATA = '"IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';

/** The game's version. build.py puts in the one from package.json. */
const VERSION = '0.0.0-dev';

/**
 * Default user settings. Persisted as JSON under `deathstack.cfg`.
 * - skin: colour scheme, a key of `SKINS` in render/view.js; set on `#app[data-skin]`.
 * - hand: 'right' or 'left'; 'left' adds the `lefty` class to mirror the control deck.
 * - dial: movement dial size, 's' (146px), 'm' (172px) or 'l' (196px).
 * - tile: map tile size in pixels, clamped 14 to 46 (pinch zoom and the settings slider write it).
 * - deck: control layout; only 'dock' exists, anything else is discarded on import.
 * - sound, music: master switches for effects and music.
 * - volume, musicVol: levels from 0 to 1.
 * - steps: play footsteps. haptics: vibrate on hits.
 * - motion: 'full' or 'low'; 'low' turns off pulses, bobbing, sparks and map smoothing.
 * - autolock: auto-target the nearest hostile when nothing is locked.
 * - hints: show one-time coach tips.
 * - updates: the Android app checks GitHub for a new version when it opens.
 * - swipeMove: dragging the map steps the player instead of panning.
 * - seen: map of hint keys already shown (see hintOnce); not imported from other devices.
 */
const DEF_CFG = {
  skin: 'neon',
  hand: 'right',
  dial: 'm',
  tile: 30,
  deck: 'dock',
  sound: true,
  volume: 0.8,
  music: true,
  musicVol: 0.55,
  steps: true,
  haptics: true,
  motion: 'full',
  autolock: true,
  hints: true,
  updates: true,
  swipeMove: false,
  seen: {},
};

/** Live settings object: DEF_CFG overlaid with whatever loadCfg found in storage. */
let CFG = Object.assign({}, DEF_CFG);

// ---- DOM and storage helpers ----

/**
 * Shorthand for getElementById.
 * @param {string} id element id
 * @returns {HTMLElement|null}
 */
const $ = id => document.getElementById(id);

/**
 * Escapes text for safe insertion into innerHTML templates. Use it on every dynamic string.
 * @param {*} s value to show; converted with String()
 * @returns {string} the text with & < > " ' replaced by entities
 */
const esc = s =>
  String(s).replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );

/**
 * localStorage wrapper that namespaces keys as `deathstack.<k>` and never throws (private mode or
 * a full disk just makes reads return null and writes return false).
 */
const store = {
  /** Returns the stored string for key k, or null if absent or storage is unavailable. */
  get(k) {
    try {
      return localStorage.getItem('deathstack.' + k);
    } catch (e) {
      return null;
    }
  },
  /** Stores string v under key k; returns false if the write failed. */
  set(k, v) {
    try {
      localStorage.setItem('deathstack.' + k, v);
      return true;
    } catch (e) {
      return false;
    }
  },
  /** Removes key k, ignoring errors. */
  del(k) {
    try {
      localStorage.removeItem('deathstack.' + k);
    } catch (e) {}
  },
};

/** Copies data stored under the game's old name, Deadstack, unless there is newer data already. */
function adoptOldStorage() {
  for (const k of ['cfg', 'save', 'slot1', 'slot2', 'slot3', 'archive']) {
    try {
      const v = localStorage.getItem('deadstack.' + k);
      if (v !== null && store.get(k) === null) store.set(k, v);
    } catch (e) {}
  }
}

/** Reads saved settings from storage over the defaults, then applies them. Called once at boot. */
function loadCfg() {
  try {
    const c = JSON.parse(store.get('cfg') || 'null');
    if (c) CFG = Object.assign({}, DEF_CFG, c);
  } catch (e) {}
  applyCfg();
}

/** Writes CFG to storage. */
function saveCfg() {
  store.set('cfg', JSON.stringify(CFG));
}

/**
 * Pushes CFG into the page: colour scheme, left-handed layout, dial size and map tile size, then
 * redraws the map if a run is active. Call after changing CFG.
 */
function applyCfg() {
  const app = $('app');
  app.dataset.skin = CFG.skin;
  app.classList.toggle('lefty', CFG.hand === 'left');
  // Phones under 360px wide in portrait get a smaller dial regardless of the setting.
  const narrow = window.innerWidth < 360 && window.innerHeight > window.innerWidth;
  document.documentElement.style.setProperty(
    '--dial',
    narrow ? '128px' : { s: '146px', m: '172px', l: '196px' }[CFG.dial]
  );
  V.ts = CFG.tile;
  if (G) requestDraw();
}

// ---- Autosave ----

/** Pending timeout id of a debounced save, or 0 when none is queued. */
let saveTimer = 0;

/** Queues saveNow in 1.5 seconds unless one is already queued, so bursts of changes save once. */
function saveSoon() {
  if (!saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = 0;
      saveNow();
    }, 1500);
}

/**
 * Writes the current run to `deathstack.save` and stamps G.savedAt. Does nothing without a run or
 * after death or the ending, so a finished run's save is not resurrected.
 */
function saveNow() {
  if (G && !G.over && !G.ending) {
    G.savedAt = Date.now();
    store.set('save', saveState());
  }
}

// Save when the tab is hidden or closed, since mobile browsers may kill the page without warning.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveNow();
});

// Also save when the page is being unloaded.
window.addEventListener('pagehide', saveNow);

// ---- Click routing ----

/**
 * Registry of click handlers. An element with `data-a="name:arg"` calls `ACT.name(arg, el, ev)`
 * where arg is everything after the first colon (so args may contain colons), el is the clicked
 * element and ev the click event. Other ui files add their handlers as `ACT.name = ...`.
 */
const ACT = {};

/**
 * ACT names that skip the generic 'ui' click sound from the router (value 1 means skip). Most of
 * them play a more specific sound of their own (hack, fab, repair, win, toggle); the target
 * cycle buttons (tprev, tnext) are quiet.
 */
const NO_CLICK = {
  chip: 1,
  tprev: 1,
  tnext: 1,
  hack: 1,
  fab: 1,
  repCore: 1,
  repPart: 1,
  scrap: 1,
  cool: 1,
  goUp: 1,
  endPick: 1,
};

// One delegated listener for every data-a button. The first click also unlocks Web Audio (audio()).
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-a]');
  if (!el || el.disabled) return;
  const [name, ...rest] = el.dataset.a.split(':');
  const fn = ACT[name];
  if (fn) {
    audio();
    if (!NO_CLICK[name]) sfx('ui');
    fn(rest.join(':'), el, ev);
  }
});
