/**
 * The Saves UI: slot cards, JSON import and export, and the handlers behind their buttons.
 *
 * Entry point: `ACT.openSaves` (fired by the "Saves" button on the title screen and in the
 * Settings sheet). It shows a bottom sheet when a run is active and a full screen otherwise. Every
 * button here is a `data-a="name:arg"` handler defined at the bottom of this file.
 *
 * Works closely with slots.js (keys, summaries), files.js (building and offering export files)
 * and validate.js (every piece of loaded or imported data goes through `checkState` or
 * `parseImport` first). Storage keys are listed in docs/Save-format.md.
 *
 * Rules before editing: never load a state into the game without `checkState`; the module-level
 * view variables below are UI-only and are never saved; all text from saves must go through
 * `esc()` when written into HTML, as the file contents are untrusted.
 */

// ---- View state (UI only, never saved) ----

/**
 * Where the Saves view is currently drawn: `'sheet'` (bottom sheet over a running game),
 * `'screen'` (full screen from the title) or null when closed.
 * @type {?string}
 */
let saveHost = null,
  /**
   * Pending two-step confirmation, `{k, a}` with slot name and action (`delete`, `over`, `load`,
   * `impSlot`) or `{a: 'impLoad'}`; null when none. Destructive buttons need a second click.
   * @type {?{k?: string, a: string}}
   */
  saveConfirm = null,
  /**
   * A checked import waiting for the player to choose what to do with it (the result of
   * `parseImport`); null when no import is previewed.
   * @type {?Object}
   */
  importView = null,
  /**
   * Error text shown in red under the import controls; null when none.
   * @type {?string}
   */
  importError = null,
  /**
   * One-line success message shown at the top of the view; null when none.
   * @type {?string}
   */
  saveNote = null;

// ---- Opening and drawing ----

/**
 * The run the player is currently in, if any.
 * @returns {?GameState} `G` while a run is in progress (not dead, not finished), else null
 */
function activeRun() {
  return G && !G.over && !G.ending ? G : null;
}

/**
 * Opens the Saves view, resetting any half-finished confirmation or import. Uses a sheet if a
 * run is active and no full screen is showing, otherwise a full screen.
 */
function openSaves() {
  saveConfirm = null;
  importView = null;
  importError = null;
  saveNote = null;
  exportBox = null;
  saveHost = activeRun() && !$('screen').childElementCount ? 'sheet' : 'screen';
  if (saveHost === 'sheet')
    openSheet(() => ({ title: 'Saves', sub: 'Slots and JSON files', body: savesBody() }));
  else savesRedraw();
}

/**
 * Redraws the Saves view in whichever host it is in, keeping the scroll position on a screen.
 * Does nothing when the view is closed.
 */
function savesRedraw() {
  if (saveHost === 'sheet') {
    if (SHEET) drawSheet();
    return;
  }
  if (saveHost !== 'screen') return;
  const top = $('screen').scrollTop;
  showScreen(
    `<div class="scr-in"><h1 class="scr-h">Saves</h1>${savesBody()}<div class="stick"><button class="btn go" style="width:100%" data-a="savesBack">Back</button></div></div>`
  );
  $('screen').scrollTop = top;
}

/** The Back button on the full-screen Saves view: closes it and returns to the title screen. */
ACT.savesBack = () => {
  saveHost = null;
  showTitle();
};

/** The "Saves" buttons on the title screen and in the Settings sheet. */
ACT.openSaves = openSaves;

// ---- Slot cards and page body ----

/**
 * HTML for one save slot card: summary (or Empty / damaged note) and the buttons that apply,
 * or the confirmation buttons when this slot has a pending confirmation.
 * @param {string} k `autosave`, `slot1`, `slot2` or `slot3`
 * @returns {string} HTML
 */
function slotRow(k) {
  const s = readRaw(slotStoreKey(k));
  let valid = null,
    m = null;
  if (s) {
    try {
      m = summarize(s);
      valid = true;
    } catch (e) {
      valid = false;
    }
  }
  const cur = activeRun();
  const conf = saveConfirm && saveConfirm.k === k ? saveConfirm.a : null;
  let acts = '';
  if (conf === 'delete')
    acts = `<button class="btn danger" data-a="slotDelete2:${k}">Delete it</button><button class="btn alt" data-a="saveCancel">Keep it</button>`;
  else if (conf === 'over')
    acts = `<button class="btn danger" data-a="slotSave2:${k}">Replace it</button><button class="btn alt" data-a="saveCancel">Cancel</button>`;
  else if (conf === 'load')
    acts = `<button class="btn danger" data-a="slotLoad2:${k}">Load, leaving this run</button><button class="btn alt" data-a="saveCancel">Cancel</button>`;
  else {
    if (s && valid) acts += `<button class="btn" data-a="slotLoad:${k}">Load</button>`;
    if (k !== 'autosave' && cur)
      acts += `<button class="btn alt" data-a="slotSave:${k}">Save here</button>`;
    if (s && valid) acts += `<button class="btn alt" data-a="slotExport:${k}">Export</button>`;
    if (s) acts += `<button class="btn alt" data-a="slotDelete:${k}">Delete</button>`;
  }
  return `<div class="card slot"><div><b>${slotName(k)}</b>${s && valid ? `: ${esc(m.name)}<div class="note">${esc(summaryLine(m))}</div><div class="note">${esc(summaryLine2(m))}</div>` : s ? '<div class="note lg-bad">This save is damaged.</div>' : '<div class="note">Empty</div>'}</div>${conf === 'load' ? '<div class="note lg-warn">Unsaved progress in your current run will be lost.</div>' : ''}${acts ? `<div class="btnrow">${acts}</div>` : ''}</div>`;
}

/**
 * HTML for the whole Saves view: current-run export buttons, the four slot cards, the file
 * import controls, and the copy box when a file could not be downloaded. While an import is
 * being previewed it shows only the preview.
 * @returns {string} HTML
 */
function savesBody() {
  const cur = activeRun();
  let h = '';
  if (saveNote) h += `<div class="note lg-good">${esc(saveNote)}</div>`;
  if (importView) return h + importPreview();
  if (cur) {
    const m = summarize(cur);
    h += `<div class="sec"><span>CURRENT RUN</span></div><div class="note">${esc(m.name)}: ${esc(summaryLine(m))}</div><div class="btnrow"><button class="btn go" data-a="exportCurrent">Export this run</button><button class="btn alt" data-a="copyCurrent">Copy as text</button></div>`;
  }
  h +=
    `<div class="sec"><span>ON THIS DEVICE</span></div>` +
    ['autosave', ...SLOT_KEYS].map(slotRow).join('');
  h += `<p class="note">The game autosaves as you play. A destroyed robot loses its autosave, but saves in slots and files stay.</p>`;
  h += `<div class="sec"><span>JSON FILES</span></div>
    <label class="btn" for="importFile" tabindex="0" id="importLabel">Import a save file</label>
    <input class="vh" type="file" id="importFile" accept=".json,application/json,text/plain" aria-label="Import a save file">
    <details id="pasteBox"><summary class="note">Or paste save text</summary><textarea id="importText" rows="4" spellcheck="false" aria-label="Paste save text"></textarea><button class="btn alt" data-a="importPaste" style="width:100%;margin-top:6px">Check pasted text</button></details>
    ${importError ? `<div class="note lg-bad" role="alert">${esc(importError)}</div>` : ''}
    <button class="btn alt" data-a="exportAll">Export everything<br><small class="note">All saves, settings and past runs, for moving to another device</small></button>`;
  if (exportBox) {
    h += `<div class="card"><b>Copy your save</b><div class="note">This view could not save a file. Copy this text into a file named ${esc(exportBox.filename)}, or paste it into Import later.</div><textarea id="exportText" rows="5" readonly spellcheck="false" aria-label="Save text">${esc(exportBox.text)}</textarea><button class="btn" data-a="copyExport">Copy text</button></div>`;
  }
  return h;
}

/**
 * HTML for the "checked and ready" preview of a validated import: a run offers play-now or
 * keep-in-a-slot; a backup offers restore (which replaces everything on the device).
 * @returns {string} HTML
 */
function importPreview() {
  const v = importView;
  const cur = activeRun();
  const when = v.exportedAt ? fmtDate(v.exportedAt) : '';
  let h = `<div class="sec"><span>CHECKED AND READY</span></div>`;
  if (v.kind === 'run') {
    h += `<div class="card"><b>${esc(v.meta.name)}</b><div class="note">${esc(summaryLine(v.meta))}</div><div class="note">${esc(summaryLine2(v.meta))}</div><div class="note">Seed ${esc(v.meta.seed)}${when ? ' · Exported ' + esc(when) : ''}</div></div>`;
    if (saveConfirm && saveConfirm.a === 'impLoad')
      h += `<div class="note lg-warn">Unsaved progress in your current run will be lost.</div><div class="btnrow"><button class="btn danger" data-a="impLoad2">Load, leaving this run</button><button class="btn alt" data-a="saveCancel">Cancel</button></div>`;
    else h += `<button class="btn go" data-a="impLoad">Play this run now</button>`;
    h += `<div class="sec"><span>OR KEEP IT IN A SLOT</span></div><div class="btnrow">${SLOT_KEYS.map(
      k => {
        const has = !!store.get(k);
        const conf = saveConfirm && saveConfirm.a === 'impSlot' && saveConfirm.k === k;
        return `<button class="btn ${conf ? 'danger' : 'alt'}" data-a="impSlot:${k}">${conf ? 'Replace ' : ''}${slotName(k)}${has && !conf ? ' (used)' : ''}</button>`;
      }
    ).join('')}</div>`;
  } else {
    const names = Object.keys(v.runs).map(slotName);
    h += `<div class="card"><b>Full backup</b>${when ? `<div class="note">Exported ${esc(when)}</div>` : ''}<div class="note">Saves: ${esc(names.join(', ') || 'none')}. Past runs: ${v.archive.length}. Settings included.</div>${v.skipped.length ? `<div class="note lg-warn">Skipped because they failed checks: ${esc(v.skipped.join('; '))}</div>` : ''}</div>`;
    h += `<div class="note lg-warn">Restoring replaces the saves, settings and past runs on this device.${cur ? ' Your current run closes.' : ''}</div><button class="btn danger" data-a="impRestore">Restore this backup</button>`;
  }
  h += `<button class="btn alt" data-a="impCancel">Cancel import</button>`;
  return h;
}

// ---- Import flow ----

/**
 * Validates import text and shows either the preview or a plain-English error. Nothing is
 * stored or loaded here. Scrolls to the top for a preview and to the bottom for an error.
 * @param {string} text file contents or pasted text
 */
function runImport(text) {
  try {
    importView = parseImport(text);
    importError = null;
    saveConfirm = null;
    exportBox = null;
    sfx('hackOk');
  } catch (e) {
    importView = null;
    importError =
      'That file could not be imported because ' +
      (e instanceof SaveError ? e.message : 'it could not be read') +
      '. Nothing was changed.';
    sfx('deny');
  }
  savesRedraw();
  const b = saveHost === 'sheet' ? document.querySelector('.sheet-b') : $('screen');
  if (b) b.scrollTop = importView ? 0 : b.scrollHeight;
}

/**
 * Reads a picked or dropped file as text and passes it to runImport, refusing files over
 * MAX_IMPORT before reading them.
 * @param {?File} f the file, or undefined if none was chosen
 */
function importFileObj(f) {
  if (!f) return;
  if (f.size > MAX_IMPORT) {
    importError =
      'That file could not be imported because it is too large to be a save. Nothing was changed.';
    savesRedraw();
    return;
  }
  const r = new FileReader();
  r.onload = () => runImport(String(r.result));
  r.onerror = () => {
    importError = 'That file could not be read. Nothing was changed.';
    savesRedraw();
  };
  r.readAsText(f);
}

// The hidden file input fired (the visible control is its label). Clear it so the same file can
// be picked again.
document.addEventListener('change', ev => {
  if (ev.target.id === 'importFile') {
    importFileObj(ev.target.files[0]);
    ev.target.value = '';
  }
});

// Lets Enter and Space activate the file-picker label from the keyboard.
document.addEventListener('keydown', ev => {
  if (ev.target.id === 'importLabel' && (ev.key === 'Enter' || ev.key === ' ')) {
    ev.preventDefault();
    $('importFile').click();
  }
});

// Drag and drop of a file onto the page works only while the Saves view is open.
document.addEventListener('dragover', ev => {
  if (saveHost && (SHEET || $('screen').childElementCount)) ev.preventDefault();
});

/** Dropping a file anywhere while the saves screen is open starts an import of that file. */
document.addEventListener('drop', ev => {
  if (
    saveHost &&
    (SHEET || $('screen').childElementCount) &&
    ev.dataTransfer &&
    ev.dataTransfer.files[0]
  ) {
    ev.preventDefault();
    importFileObj(ev.dataTransfer.files[0]);
  }
});

/** The "Check pasted text" button: validates the text in the paste box. */
ACT.importPaste = () => {
  const t = $('importText');
  if (t && t.value.trim()) runImport(t.value);
};

/** The Cancel / Keep it buttons on a slot confirmation: drops the pending confirmation. */
ACT.saveCancel = () => {
  saveConfirm = null;
  savesRedraw();
};

/** The "Cancel import" button: discards the previewed import. */
ACT.impCancel = () => {
  importView = null;
  saveConfirm = null;
  savesRedraw();
};

/**
 * Starts playing a state that has already passed checkState: closes the Saves view, loads a
 * deep copy (so the stored object is never mutated), enters play, autosaves, and reopens the
 * between-levels upgrade screen (`ratify`) if the run was saved there.
 * @param {GameState} state a validated state
 */
function playState(state) {
  saveHost = null;
  if (SHEET) closeSheet();
  loadState(JSON.parse(JSON.stringify(state)));
  enterPlay();
  saveNow();
  if (G.pending) {
    $('screen').hidden = false;
    showRatify();
  }
  toast('Run loaded');
}

/** The "Play this run now" button on an import preview; asks first if a run is active. */
ACT.impLoad = () => {
  if (activeRun()) {
    saveConfirm = { a: 'impLoad' };
    savesRedraw();
  } else playState(importView.state);
};

/** The confirmed "Load, leaving this run" button on an import preview. */
ACT.impLoad2 = () => playState(importView.state);

/** A slot button on an import preview (arg: slot key); the second click confirms an overwrite. */
ACT.impSlot = k => {
  if (store.get(k) && !(saveConfirm && saveConfirm.a === 'impSlot' && saveConfirm.k === k)) {
    saveConfirm = { a: 'impSlot', k };
    savesRedraw();
    return;
  }
  const ok = store.set(k, JSON.stringify(importView.state));
  importView = null;
  saveConfirm = null;
  saveNote = ok ? 'Imported to ' + slotName(k) + '.' : null;
  if (!ok)
    importError =
      'This browser would not store the save. It may be out of space or blocking storage.';
  savesRedraw();
};

/**
 * The "Restore this backup" button: replaces the autosave, all slots, past runs and settings with
 * the backup's contents (slots missing from the backup are deleted), ends any active run and
 * returns to the title screen.
 */
ACT.impRestore = () => {
  const v = importView;
  for (const k of ['autosave', ...SLOT_KEYS]) {
    const sk = slotStoreKey(k);
    if (v.runs[k]) store.set(sk, JSON.stringify(v.runs[k]));
    else store.del(sk);
  }
  store.set('archive', JSON.stringify(v.archive));
  CFG = Object.assign({}, DEF_CFG, v.settings, { seen: v.seen || CFG.seen });
  saveCfg();
  applyCfg();
  setVolumes();
  G = null;
  importView = null;
  saveHost = null;
  if (SHEET) closeSheet();
  showTitle();
  toast('Backup restored');
};

// ---- Export and copy ----

/** The "Export this run" button: saves the current run as a JSON file. */
ACT.exportCurrent = () => {
  const c = activeRun();
  if (c) {
    c.savedAt = Date.now();
    offerFile(runFileName(c), makeRunFile(c));
  }
};

/** The "Copy as text" button: shows the current run's file text in a copy box. */
ACT.copyCurrent = () => {
  const c = activeRun();
  if (c) {
    c.savedAt = Date.now();
    exportBox = { filename: runFileName(c), text: makeRunFile(c) };
    savesRedraw();
  }
};

/** The "Export everything" button: autosaves, then offers a full backup file. */
ACT.exportAll = () => {
  saveNow();
  offerFile('deathstack-backup-' + fileStamp() + '.json', makeBackupFile());
};

/** The "Copy text" button in the copy box: uses the clipboard, else selects the text. */
ACT.copyExport = () => {
  const t = $('exportText');
  if (!t) return;
  const sel = () => {
    t.focus();
    t.select();
    toast('Text selected. Copy it now.');
  };
  try {
    navigator.clipboard.writeText(t.value).then(() => toast('Copied'), sel);
  } catch (e) {
    sel();
  }
};

/** The Export button on a slot card (arg: slot key): offers that slot as a run file. */
ACT.slotExport = k => {
  const s = readRaw(slotStoreKey(k));
  if (s) offerFile(runFileName(s), makeRunFile(s));
};

// ---- Slot actions ----

/**
 * Stores the active run in a slot, after any overwrite confirmation. Reports success or a
 * storage failure (full or blocked storage) in the view.
 * @param {string} k `slot1`, `slot2` or `slot3`
 */
function writeSlot(k) {
  const c = activeRun();
  if (!c) return;
  c.savedAt = Date.now();
  const ok = store.set(k, saveState());
  saveConfirm = null;
  saveNote = ok ? 'Saved to ' + slotName(k) + '.' : null;
  if (!ok) importError = 'This browser would not store the save. Export it to a file instead.';
  sfx(ok ? 'attach' : 'deny');
  savesRedraw();
}

/** The "Save here" button on a slot card (arg: slot key); asks before overwriting. */
ACT.slotSave = k => {
  if (store.get(k)) {
    saveConfirm = { k, a: 'over' };
    savesRedraw();
  } else writeSlot(k);
};

/** The confirmed "Replace it" button on a slot card. */
ACT.slotSave2 = writeSlot;

/** The Delete button on a slot card (arg: slot key): asks for confirmation. */
ACT.slotDelete = k => {
  saveConfirm = { k, a: 'delete' };
  savesRedraw();
};

/** The confirmed "Delete it" button: removes the slot (or autosave) from storage. */
ACT.slotDelete2 = k => {
  store.del(slotStoreKey(k));
  saveConfirm = null;
  saveNote = slotName(k) + ' deleted.';
  savesRedraw();
};

/**
 * Validates a stored run with checkState and plays it, or shows why it could not be loaded.
 * @param {string} k `autosave`, `slot1`, `slot2` or `slot3`
 */
function loadSlot(k) {
  const raw = readRaw(slotStoreKey(k));
  try {
    checkState(raw);
    playState(raw);
  } catch (e) {
    saveConfirm = null;
    importError =
      slotName(k) +
      ' could not be loaded because ' +
      (e instanceof SaveError ? e.message : 'it is damaged') +
      '.';
    savesRedraw();
  }
}

/** The Load button on a slot card (arg: slot key); asks first if a run is active. */
ACT.slotLoad = k => {
  /* Loading your own autosave mid-run loses nothing worth a warning only if it is this run. */
  if (activeRun()) {
    saveConfirm = { k, a: 'load' };
    savesRedraw();
  } else loadSlot(k);
};

/** The confirmed "Load, leaving this run" button on a slot card. */
ACT.slotLoad2 = loadSlot;
