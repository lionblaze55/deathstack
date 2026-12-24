/**
 * Settings: the audio, controls and display options, plus the in-run menu sheet.
 *
 * Entry points: `openMenu` (the SET tab, through `ACT.tab`), which shows `renderMenu`, and
 * `settingsHTML`, also used by the title screen's Settings screen (src/ui/screens/title.js).
 * Every option button fires `ACT.cfg` with `key:value`; values are saved in `CFG` through
 * `saveCfg` (storage key `cfg`, see docs/Save-format.md). New options need a default in
 * `DEF_CFG` (src/ui/core.js) and a matching rule in `sanitizeCfg` (src/ui/saves/validate.js)
 * so backups keep working.
 *
 * Note: the global input listener here also handles the name and seed boxes of the new-run
 * screen (`NEW` in src/ui/screens/creator.js).
 */

// ---- Settings markup ----

/**
 * HTML for the audio section: music and effects on/off and volume, and footsteps.
 * @returns {string} HTML
 */
function audioSettingsHTML() {
  const playing = CFG.music && Music.now();
  return `<div class="sec"><span>AUDIO</span></div>
  <div class="setrow"><label>Music</label>${seg('music', String(CFG.music), [
    ['true', 'On'],
    ['false', 'Off'],
  ])}<small>${playing ? 'Now playing: ' + esc(playing) + '. It gets louder and adds drums when you are in a fight.' : 'An original 8-bit track for every level. It starts after your first tap.'}</small></div>
  <div class="setrow"><label>Music volume: ${Math.round(CFG.musicVol * 100)}%</label><input type="range" id="musicVol" min="0" max="100" step="5" value="${Math.round(CFG.musicVol * 100)}"></div>
  <div class="setrow"><label>Sound effects</label>${seg('sound', String(CFG.sound), [
    ['true', 'On'],
    ['false', 'Off'],
  ])}</div>
  <div class="setrow"><label>Effects volume: ${Math.round(CFG.volume * 100)}%</label><input type="range" id="sfxVol" min="0" max="100" step="5" value="${Math.round(CFG.volume * 100)}"></div>
  <div class="setrow"><label>Footsteps</label>${seg('steps', String(CFG.steps), [
    ['true', 'On'],
    ['false', 'Off'],
  ])}</div>`;
}

/**
 * True while the Settings sheet is asking the player to confirm abandoning the run.
 * @type {boolean}
 */
let menuConfirm = false;

/** Opens the Settings sheet with the abandon confirmation reset. */
function openMenu() {
  menuConfirm = false;
  openSheet(renderMenu);
}

/**
 * HTML for a row of mutually exclusive buttons that set one `CFG` value.
 * @param {string} id the `CFG` key the buttons change
 * @param {string} cur the current value, as a string (booleans as 'true' or 'false')
 * @param {Array<[string, string]>} opts `[value, label]` pairs
 * @returns {string} HTML
 */
function seg(id, cur, opts) {
  return `<div class="seg">${opts.map(o => `<button class="${cur === o[0] ? 'on' : ''}" data-a="cfg:${id}:${o[0]}">${o[1]}</button>`).join('')}</div>`;
}

/**
 * HTML for all settings: audio, then controls and display. Used by both the in-run sheet and the
 * title screen's Settings screen.
 * @returns {string} HTML
 */
function settingsHTML() {
  return (
    audioSettingsHTML() +
    `<div class="sec"><span>CONTROLS AND DISPLAY</span></div>
  <div class="setrow"><label>Handedness</label>${seg('hand', CFG.hand, [
    ['right', 'Dial on right'],
    ['left', 'Dial on left'],
  ])}</div>
  <div class="setrow"><label>Dial size</label>${seg('dial', CFG.dial, [
    ['s', 'Small'],
    ['m', 'Medium'],
    ['l', 'Large'],
  ])}</div>
  <div class="setrow"><label>Color scheme</label>${seg('skin', CFG.skin, [
    ['neon', 'Neon'],
    ['vapor', 'Vapor'],
    ['toxic', 'Toxic'],
    ['ice', 'Ice'],
    ['daylight', 'Daylight'],
  ])}<small>Neon changes color with each floor. Daylight is easiest to read in the sun.</small></div>
  <div class="setrow"><label>Tile size: ${CFG.tile}px</label><input type="range" id="tileRange" min="14" max="46" step="2" value="${CFG.tile}"></div>
  <div class="setrow"><label>Dragging the map</label>${seg('swipeMove', String(CFG.swipeMove), [
    ['false', 'Looks around'],
    ['true', 'Moves you'],
  ])}</div>
  <div class="setrow"><label>Auto-lock nearest enemy</label>${seg(
    'autolock',
    String(CFG.autolock),
    [
      ['true', 'On'],
      ['false', 'Off'],
    ]
  )}</div>
  <div class="setrow"><label>Vibration</label>${seg('haptics', String(CFG.haptics), [
    ['true', 'On'],
    ['false', 'Off'],
  ])}<small>Works on phones that support it.</small></div>
  <div class="setrow"><label>Motion</label>${seg('motion', CFG.motion, [
    ['full', 'Full'],
    ['low', 'Reduced'],
  ])}</div>
  <div class="setrow"><label>Tips</label>${seg('hints', String(CFG.hints), [
    ['true', 'On'],
    ['false', 'Off'],
  ])}</div>` +
    updateSettingsHTML() +
    aboutHTML()
  );
}

/**
 * HTML for the Updates section. Only the Android app updates itself, so a browser gets nothing.
 * @returns {string} HTML
 */
function updateSettingsHTML() {
  if (!Updates.available) return '';
  return `<div class="sec"><span>UPDATES</span></div>
  <div class="setrow"><label>Check when the game opens</label>${seg(
    'updates',
    String(CFG.updates),
    [
      ['true', 'On'],
      ['false', 'Off'],
    ]
  )}<small>Asks GitHub for a newer version. Nothing is downloaded until you say so.</small></div>
  <button class="btn alt" data-a="updateCheck">Check now</button>`;
}

/**
 * HTML for the About section: version, links and credits.
 * @returns {string} HTML
 */
function aboutHTML() {
  const link = (url, text) => `<a href="${url}" target="_blank" rel="noopener">${text}</a>`;
  return `<div class="sec"><span>ABOUT</span></div>
  <div class="note about">Deathstack ${VERSION}, free and open source under the MIT license.<br>
  Inspired by ${link('https://store.steampowered.com/app/722730/Cogmind/', 'Cogmind')} by Josh Ge (Grid Sage Games), a much bigger and deeper robot roguelike. If you like this, play that. Deathstack is a separate project, not affiliated with it.<br>
  ${link('https://github.com/lionblaze55/deathstack', 'Source code')} · ${link('https://lionblaze55.github.io/deathstack/', 'Website and wiki')} · ${link('https://ko-fi.com/lionblaze55', 'Support on Ko-fi')}</div>`;
}

/**
 * Builds the in-run Settings sheet: the settings, patrol density for this run, links to Saves
 * and How to play, Save and go to title, and a two-step Abandon run.
 * @returns {{title: string, sub: string, body: string}}
 */
function renderMenu() {
  let h = settingsHTML();
  h += `<div class="sec"><span>THIS RUN</span></div><div class="setrow"><label>Patrols</label><div class="seg">${Object.entries(
    DENSITY
  )
    .map(
      ([k, d]) =>
        `<button class="${(G.density || 'normal') === k ? 'on' : ''}" data-a="runDens:${k}">${esc(d.name)}</button>`
    )
    .join(
      ''
    )}</div><small>Takes effect on the next level. Repo crews change right away.</small></div><button class="btn" data-a="openSaves">Saves, export and import</button><button class="btn alt" data-a="walkFromGame">How to play</button><button class="btn alt" data-a="trainAgain">Replay the training steps</button><button class="btn alt" data-a="saveQuit">Save and go to title</button>`;
  h += menuConfirm
    ? `<p class="note lg-bad">This ends the run and deletes the save.</p><div class="btnrow"><button class="btn danger" data-a="abandon2">Abandon the run</button><button class="btn alt" data-a="menuNo">Keep playing</button></div>`
    : `<button class="btn alt" data-a="abandon1">Abandon run</button>`;
  return { title: 'Settings', sub: 'Saved on this device', body: h };
}

// ---- Handlers ----

/**
 * Every option button in the settings (arg: `key:value`). Stores the value in `CFG` ('true' and
 * 'false' become booleans), saves, applies it, and redraws. The key and value are not checked
 * here; only buttons built by `seg` can fire it in normal play.
 */
ACT.cfg = arg => {
  const [k, v] = arg.split(':');
  CFG[k] = v === 'true' ? true : v === 'false' ? false : v;
  saveCfg();
  applyCfg();
  setVolumes();
  audio();
  if (SHEET) drawSheet();
  if ($('screen').querySelector('[data-settings]')) showSettingsScreen();
  setTimeout(() => {
    resizeCanvas();
  }, 30);
};

// Live updates for slider and text inputs: tile size, new-run name and seed. The volume sliders
// are handled elsewhere.
document.addEventListener('input', ev => {
  if (ev.target.id === 'tileRange') {
    CFG.tile = +ev.target.value;
    ev.target.previousElementSibling.textContent = 'Tile size: ' + CFG.tile + 'px';
    saveCfg();
    applyCfg();
  }
  if (ev.target.id === 'nameInput') {
    NEW.name = ev.target.value
      .toUpperCase()
      .replace(/[^A-Z0-9 _-]/g, '')
      .slice(0, 14);
  }
  if (ev.target.id === 'seedInput') {
    NEW.seed = ev.target.value.trim().slice(0, 20);
  }
});

/** A patrol-density button (arg: key of `DENSITY`): changes it for the current run. */
ACT.runDens = k => {
  G.density = k;
  saveNow();
  drawSheet();
};

/** The "Save and go to title" button. */
ACT.saveQuit = () => {
  saveNow();
  closeSheet();
  showTitle();
};

/** The first "Abandon run" button: shows the confirmation. */
ACT.abandon1 = () => {
  menuConfirm = true;
  drawSheet();
};

/** The "Keep playing" button: cancels the abandon confirmation. */
ACT.menuNo = () => {
  menuConfirm = false;
  drawSheet();
};

/** The confirmed "Abandon the run" button: deletes the autosave and returns to the title. */
ACT.abandon2 = () => {
  store.del('save');
  G = null;
  closeSheet();
  showTitle();
};
