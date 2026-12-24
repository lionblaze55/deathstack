/**
 * Building and delivering export files: a single-run file, a full backup, and the file name and
 * download/copy fallbacks used to hand them to the player.
 *
 * Entry points: `makeRunFile`, `makeBackupFile`, `runFileName`, `offerFile`. Called from the
 * ACT.export* and ACT.copy* handlers in screen.js. The formats written here are read back by
 * `parseImport` in validate.js, so a change to either side must be mirrored in the other.
 *
 * Rules before editing: exported files are a public format that players keep for months.
 * Changing field names or meaning needs a SAVE_FORMAT_VERSION bump (slots.js) and a migration
 * or refusal in parseImport. See docs/Save-format.md.
 */

// ---- File contents ----

/**
 * Builds the text of a single-run export file: a wrapper (format, version, summary, export time)
 * around the full run state, as pretty-printed JSON.
 * @param {GameState} s the run to export
 * @returns {string} JSON text
 */
function makeRunFile(s) {
  return JSON.stringify(
    {
      format: SAVE_FORMAT,
      formatVersion: SAVE_FORMAT_VERSION,
      kind: 'run',
      game: 'Deathstack',
      exportedAt: new Date().toISOString(),
      summary: summarize(s),
      state: s,
    },
    null,
    1
  );
}

/**
 * Builds the text of a full backup: every stored run (autosave and slots that exist), the
 * current settings, and the list of past runs. Reads storage directly, so callers should call
 * `saveNow()` first to make the autosave current (ACT.exportAll does).
 * @returns {string} JSON text
 */
function makeBackupFile() {
  const runs = {};
  for (const k of ['autosave', ...SLOT_KEYS]) {
    const s = readRaw(slotStoreKey(k));
    if (s) runs[k] = s;
  }
  let archive = [];
  try {
    archive = JSON.parse(store.get('archive') || '[]');
  } catch (e) {}
  return JSON.stringify(
    {
      format: SAVE_FORMAT,
      formatVersion: SAVE_FORMAT_VERSION,
      kind: 'backup',
      game: 'Deathstack',
      exportedAt: new Date().toISOString(),
      runs,
      settings: CFG,
      archive,
    },
    null,
    1
  );
}

// ---- File names ----

/**
 * Local date and time as YYYY-MM-DD-HHMM, used to make export file names unique.
 * @returns {string}
 */
function fileStamp() {
  const d = new Date(),
    z = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}`;
}

/**
 * File name for a single-run export. The robot name is reduced to letters, digits, `_` and `-`
 * so it is safe on any file system.
 * @param {GameState} s the run being exported
 * @returns {string} e.g. `deathstack-Name-L1-T120-2026-11-04-1507.json`, where the level code
 *   comes from STRATA and `T` is the turn count
 */
function runFileName(s) {
  return `deathstack-${String(s.name).replace(/[^A-Za-z0-9_-]+/g, '_')}-${STRATA[s.depth].code}-T${s.turns}-${fileStamp()}.json`;
}

// ---- Delivery ----

/**
 * Fallback for when a file cannot be saved directly: holds the file name and text so the saves
 * screen can show a read-only text box to copy from. Null when no fallback is showing. Reset by
 * openSaves and by each new offerFile call.
 * @type {?{filename: string, text: string}}
 */
let exportBox = null;

/**
 * Gives the player a file. The Android app catches the reserved prompt() message and opens the
 * system's "save as" screen (GameChrome in MainActivity.kt); a browser gets a download. If that
 * fails, it sets `exportBox` and redraws so the text can be copied by hand.
 * @param {string} filename suggested file name
 * @param {string} text file contents
 */
function offerFile(filename, text) {
  exportBox = null;
  if (window.AndroidUpdate) {
    prompt('deathstack-save:' + filename, text);
    return;
  }
  try {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast('Downloading ' + filename);
  } catch (e) {
    exportBox = { filename, text };
    savesRedraw();
  }
}
