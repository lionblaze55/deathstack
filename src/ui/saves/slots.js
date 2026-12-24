/**
 * Save-slot constants and small helpers shared by the whole saves feature.
 *
 * Holds the version numbers that decide whether a save is accepted, the list of slot names,
 * raw reads from browser storage, and the text summaries shown on slot cards and import previews.
 *
 * Works closely with validate.js (uses STATE_VERSION, HEX, MAX_IMPORT, summarize), files.js
 * (builds the export files from SAVE_FORMAT*), screen.js (draws slots) and core.js (`store`,
 * `saveNow`, which writes the autosave to the storage key `save`).
 *
 * Rules before editing:
 * - STATE_VERSION must equal the `v` written by `newGame` in src/engine/setup.js. Change both
 *   together, and add a step to migrate.js so older saves still load.
 * - Slot names are persisted: the autosave lives in storage key `save` (not `autosave`), and
 *   slots live in `slot1`..`slot3`. See docs/Save-format.md.
 */

/**
 * Value of the `format` field in every export file. Files without it are rejected, apart from a
 * bare game state (see parseImport).
 * @type {string}
 */
const SAVE_FORMAT = 'deathstack-save',
  /**
   * Version of the export-file wrapper (not of the game state inside). A file with a higher
   * number is refused as coming from a newer game.
   * @type {number}
   */
  SAVE_FORMAT_VERSION = 1,
  /**
   * Version of the run state `G` (its `v` field). Older saves are brought up to date by
   * migrate.js; newer ones are refused. Raise it whenever the shape of `G` changes.
   * @type {number}
   */
  STATE_VERSION = 5,
  /**
   * Largest import accepted, in characters of text (or bytes for a picked file): 8 MiB.
   * A real save is far smaller; this stops a huge file from freezing the page while it parses.
   * @type {number}
   */
  MAX_IMPORT = 8 * 1024 * 1024;

/**
 * The three player-managed save slots. The automatic save is handled separately under the
 * name `autosave` (see slotStoreKey).
 * @type {string[]}
 */
const SLOT_KEYS = ['slot1', 'slot2', 'slot3'];

/**
 * Matches a CSS color of exactly the form #rrggbb. Colors from saves end up in style
 * attributes and canvas fills, so nothing looser is allowed.
 * @type {RegExp}
 */
const HEX = /^#[0-9a-fA-F]{6}$/;

// ---- Storage access ----

/**
 * Reads and parses one saved run from browser storage, without checking it.
 * @param {string} key storage key without the `deathstack.` prefix, e.g. `save` or `slot2`
 * @returns {?Object} the parsed JSON, or null when the key is empty or the text is not JSON
 */
function readRaw(key) {
  const s = store.get(key);
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch (e) {
    return null;
  }
}

/**
 * Maps a slot name used by the UI to the browser storage key it is kept under.
 * The autosave is stored as `save` for compatibility with the earliest versions.
 * @param {string} k `autosave`, `slot1`, `slot2` or `slot3`
 * @returns {string} the storage key
 */
const slotStoreKey = k => (k === 'autosave' ? 'save' : k);

/**
 * Player-facing name of a slot.
 * @param {string} k `autosave`, `slot1`, `slot2` or `slot3`
 * @returns {string} `Autosave` or `Slot N`
 */
function slotName(k) {
  return k === 'autosave' ? 'Autosave' : 'Slot ' + k.slice(4);
}

// ---- Summaries ----

/**
 * Builds the short description of a run shown on slot cards and import previews.
 * It reads fields directly, so call it only on a state that passed checkState, or inside a
 * try/catch (slotRow does the latter to detect damaged saves).
 * @param {GameState} s the run state
 * @returns {{name: string, frame: string, level: string, turns: number, core: number,
 *   coreMax: number, parts: number, shards: number, difficulty: string, seed: string,
 *   savedAt: ?number}} display values; `frame` is the starting body's name, `level` is the
 *   tower level code and name, `core` is the player's current Core integrity (floored at 0),
 *   `shards` counts collected data shards (`docs`)
 */
function summarize(s) {
  const p = s.bots[0];
  const th = STRATA[s.depth];
  return {
    name: String(s.name),
    frame: CHASSIS[s.chassis].name,
    level: th.code + ' ' + th.name,
    turns: s.turns,
    core: Math.max(0, Math.round(p.core)),
    coreMax: p.coreMax,
    parts: p.parts.length,
    shards: s.docs.length,
    difficulty: DIFFICULTY[s.difficulty].name,
    seed: String(s.seed),
    savedAt: s.savedAt || null,
  };
}

/**
 * First line of a run description: frame, level and turn count.
 * @param {ReturnType<typeof summarize>} m a summary from summarize
 * @returns {string} plain text; escape it before putting it in HTML
 */
function summaryLine(m) {
  return `${m.frame} · ${m.level} · Turn ${m.turns}`;
}

/**
 * Second line of a run description: Core, part and shard counts, difficulty and save date.
 * @param {ReturnType<typeof summarize>} m a summary from summarize
 * @returns {string} plain text; escape it before putting it in HTML
 */
function summaryLine2(m) {
  return `Core ${m.core}/${m.coreMax} · ${m.parts} part${m.parts === 1 ? '' : 's'} · ${m.shards} shard${m.shards === 1 ? '' : 's'} · ${m.difficulty}${m.savedAt ? ' · ' + fmtDate(m.savedAt) : ''}`;
}

/**
 * Formats a timestamp for the current locale, e.g. "Nov 4, 3:07 PM".
 * @param {number|string} t epoch milliseconds or an ISO date string
 * @returns {string} the formatted date, or an empty string if `t` is not a valid date
 */
function fmtDate(t) {
  try {
    const d = new Date(t);
    return isNaN(d)
      ? ''
      : d.toLocaleString([], {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
        });
  } catch (e) {
    return '';
  }
}
