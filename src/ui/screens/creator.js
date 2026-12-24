/**
 * New-run flow: the frame creator, the opening story pages, and the start of a game.
 *
 * Entry points: `ACT.newRun` (title) opens `showCreator`; its Drop button runs `ACT.ncGo`, which
 * shows the opening log (`storyPage`), then `afterStory` goes to the how-to-play walkthrough on a
 * first run or straight to `beginGame`. `enterPlay` is also the way every other path (Continue,
 * boot hot-reload, Retry seed) puts a loaded `G` on screen.
 *
 * State: the creator's draft is the global `NEW`; `ACT.nc*` handlers edit it and redraw. The name
 * and seed text boxes write into NEW from the `input` listener in ui/sheets/settings.js.
 * Rule: `beginGame` passes `NEW`-shaped options to the engine's `newGame`; keep field names in sync
 * with `newGame` (engine/setup.js).
 */

/** New frame button: opens the creator. */
ACT.newRun = () => {
  G = null;
  showCreator();
};

/**
 * Retry this seed button on the death screen: starts a fresh run with the dead run's seed, frame,
 * difficulty, patrol density, mode, hard terms (`clauses`), name, looks and starting firmware
 * (`G.fw[0]`, since `newGame` puts it first in the firmware list).
 */
ACT.retrySeed = () => {
  const s = {
    seed: G.seed,
    chassis: G.chassis,
    difficulty: G.difficulty,
    density: G.density,
    mode: G.mode,
    clauses: G.clauses,
    doctrine: G.fw[0] || NEW.doctrine,
    name: G.name,
    body: G.body,
    eye: G.eyeStyle,
    color: G.color,
  };
  G = null;
  beginGame(s);
};

// ---- Creator draft ----

/**
 * Creator draft: the options for the next run. chassis = frame id (key of CHASSIS); doctrine =
 * starting firmware id (a FIRMWARE entry with a `doctrine` flag); difficulty, density, mode =
 * keys of DIFFICULTY, DENSITY and GO_DOWN ('reboot' or 'iron' permadeath); clauses = hard-term ids
 * chosen; name = handle (max 14 characters); body and eye = look keys; color = hex from
 * PLAYER_COLORS; seed = text seed, empty for random. Persists until the page reloads.
 */
const NEW = {
  chassis: 'bailiff',
  doctrine: 'steady',
  difficulty: 'standard',
  density: 'normal',
  mode: 'reboot',
  clauses: [],
  name: 'GHOST',
  body: 'brute',
  eye: 'twin',
  color: PLAYER_COLORS[0],
  seed: '',
};

/**
 * Builds the sprite URL for the creator preview: the chosen frame's starting parts on the
 * chosen look.
 * @param {string} [body] body style to preview instead of NEW.body
 * @param {string} [eye] eye style to preview instead of NEW.eye
 * @returns {string} image URL
 */
function previewURL(body, eye) {
  const c = CHASSIS[NEW.chassis];
  return specURL({
    body: body || NEW.body,
    eye: eye || NEW.eye,
    c: NEW.color,
    mood: 'hero',
    rig: rigFrom(c.parts.map(i => PART_DEFS[i])),
  });
}

// ---- Creator screen ----

/**
 * Draws the whole creator form from NEW (every click re-renders it and restores the scroll
 * position): frame, boot chip, patrols, defeat mode, difficulty, hard terms, look, seed.
 */
function showCreator() {
  const docs = Object.keys(FIRMWARE).filter(k => FIRMWARE[k].doctrine);
  const nameVal = esc(NEW.name),
    seedVal = esc(NEW.seed);
  const prev = $('screen').querySelector('.scr-in');
  const top = $('screen').scrollTop;
  const ch = CHASSIS[NEW.chassis];
  showScreen(`<div class="scr-in">
    <h1 class="scr-h">New frame</h1>
    <p class="scr-sub">Choose what was left in the crate. Everything after this, you take from others.</p>
    <div class="preview">${portraitHTML(previewURL(), 88, 'Your robot')}<div><b>${esc(NEW.name || 'GHOST')}</b><span class="note">${esc(ch.name)}<br>Attached parts show on your body as you play.</span></div></div>
    <div class="sec"><span>FRAME</span></div>
    <div class="optlist">${Object.entries(CHASSIS)
      .map(
        ([k, c]) =>
          `<button class="opt ${NEW.chassis === k ? 'on' : ''}" data-a="ncCh:${k}" aria-pressed="${NEW.chassis === k}"><b>${esc(c.name)}</b><em>${esc(c.tag)}</em>${NEW.chassis === k ? `<span>${esc(c.text)}</span><span>${esc(c.perk)}</span><span>Starts with: ${c.parts.map(p => esc(PART_DEFS[p].name)).join(', ')}.</span>` : ''}</button>`
      )
      .join('')}</div>
    <div class="sec"><span>BOOT CHIP</span><b>Starting firmware</b></div>
    <div class="optlist">${docs.map(k => `<button class="opt ${NEW.doctrine === k ? 'on' : ''}" data-a="ncDoc:${k}" aria-pressed="${NEW.doctrine === k}"><b>${esc(FIRMWARE[k].name)}</b><span>${esc(FIRMWARE[k].text)}</span></button>`).join('')}</div>
    <div class="sec"><span>PATROLS</span><b>You can change this later</b></div>
    <div class="optlist">${Object.entries(DENSITY)
      .map(
        ([k, d]) =>
          `<button class="opt ${NEW.density === k ? 'on' : ''}" data-a="ncDens:${k}" aria-pressed="${NEW.density === k}"><b>${esc(d.name)}</b><span>${esc(d.text)}</span></button>`
      )
      .join('')}</div>
    <div class="sec"><span>WHEN YOU LOSE A FIGHT</span></div>
    <div class="optlist">${Object.entries(GO_DOWN)
      .map(
        ([k, d]) =>
          `<button class="opt ${NEW.mode === k ? 'on' : ''}" data-a="ncMode:${k}" aria-pressed="${NEW.mode === k}"><b>${esc(d.name)}</b><span>${esc(d.text)}</span></button>`
      )
      .join('')}</div>
    <div class="sec"><span>DIFFICULTY</span></div>
    <div class="optlist">${Object.entries(DIFFICULTY)
      .map(
        ([k, d]) =>
          `<button class="opt ${NEW.difficulty === k ? 'on' : ''}" data-a="ncDiff:${k}" aria-pressed="${NEW.difficulty === k}"><b>${esc(d.name)}</b><span>${esc(d.text)}</span></button>`
      )
      .join('')}</div>
    <div class="sec"><span>HARD TERMS</span><b>Optional. Harder, higher score</b></div>
    <div class="optlist">${Object.entries(CLAUSES)
      .map(
        ([k, c]) =>
          `<button class="opt ${NEW.clauses.includes(k) ? 'on' : ''}" data-a="ncCl:${k}" aria-pressed="${NEW.clauses.includes(k)}"><b>${esc(c.name)}</b><span>${esc(c.text)} Score x${c.score}.</span></button>`
      )
      .join('')}</div>
    <div class="sec"><span>LOOK</span></div>
    <label for="nameInput" class="note">Handle</label><input type="text" id="nameInput" value="${nameVal}" maxlength="14" autocapitalize="characters" autocomplete="off">
    <div class="note">Body</div>
    <div class="swatches bodypick">${PLAYER_BODIES.map(([k, n]) => `<button class="${NEW.body === k ? 'on' : ''}" data-a="ncB:${k}" aria-label="${n}">${portraitHTML(previewURL(k, null), 48, '')}${n}</button>`).join('')}</div>
    <div class="note">Eyes</div>
    <div class="swatches bodypick">${PLAYER_EYES.map(([k, n]) => `<button class="${NEW.eye === k ? 'on' : ''}" data-a="ncE:${k}" aria-label="${n}">${portraitHTML(previewURL(null, k), 48, '')}${n}</button>`).join('')}</div>
    <div class="note">Your color</div>
    <div class="swatches">${PLAYER_COLORS.map(c => `<button class="${NEW.color === c ? 'on' : ''}" data-a="ncC:${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')}</div>
    <label for="seedInput" class="note">Seed. Leave blank for a random run, or share one with a friend.</label><input type="text" id="seedInput" value="${seedVal}" maxlength="20" autocomplete="off" placeholder="Random">
    <div class="stick"><button class="btn go" style="width:100%" data-a="ncGo">Drop it down the chute</button><button class="btn alt" style="width:100%;margin-top:6px" data-a="toTitleSafe">Back</button></div>
  </div>`);
  $('screen').scrollTop = top;
}

/** Back button on the creator. */
ACT.toTitleSafe = () => showTitle();

// ---- Creator choice handlers (nc = new character); each sets one NEW field and redraws ----

/** Frame button. Also resets the body style to that frame's default. */
ACT.ncCh = k => {
  NEW.chassis = k;
  NEW.body = CHASSIS[k].body;
  showCreator();
};

/** Boot chip (starting firmware) button. */
ACT.ncDoc = k => {
  NEW.doctrine = k;
  showCreator();
};

/** Difficulty button. */
ACT.ncDiff = k => {
  NEW.difficulty = k;
  showCreator();
};

/** Patrols (density) button. */
ACT.ncDens = k => {
  NEW.density = k;
  showCreator();
};

/** Defeat mode button (reboot or permadeath). */
ACT.ncMode = k => {
  NEW.mode = k;
  showCreator();
};

/** Hard term button: toggles that term in NEW.clauses. */
ACT.ncCl = k => {
  const i = NEW.clauses.indexOf(k);
  if (i >= 0) NEW.clauses.splice(i, 1);
  else NEW.clauses.push(k);
  showCreator();
};

/** Body style swatch. */
ACT.ncB = k => {
  NEW.body = k;
  showCreator();
};

/** Eye style swatch. */
ACT.ncE = k => {
  NEW.eye = k;
  showCreator();
};

/** Colour swatch. */
ACT.ncC = c => {
  NEW.color = c;
  showCreator();
};

/** Drop it down the chute button: starts the opening story pages. */
ACT.ncGo = () => {
  storyPage(0);
};

// ---- Opening story and game start ----

/**
 * Shows one page of the opening log from STORY_OPEN.
 * @param {number} i page index
 */
function storyPage(i) {
  const s = STORY_OPEN[i];
  showScreen(`<div class="scr-in" style="justify-content:center;min-height:100%">
    <div class="doc"><div class="k">Log ${i + 1} of ${STORY_OPEN.length}</div><h3>${esc(s.h)}</h3>${s.b
      .split('\n\n')
      .map(x => `<p>${esc(x)}</p>`)
      .join('')}</div>
    <div class="btnrow"><button class="btn go" data-a="storyNext:${i}">${i < STORY_OPEN.length - 1 ? 'Next' : 'Power on'}</button></div>
    ${i < STORY_OPEN.length - 1 ? '<button class="btn alt" data-a="storySkip">Skip the story</button>' : ''}
  </div>`);
}

/** Next / Power on button on a story page (`storyNext:<page>`). */
ACT.storyNext = i => {
  i = +i;
  if (i < STORY_OPEN.length - 1) storyPage(i + 1);
  else afterStory();
};

/** Skip the story button. */
ACT.storySkip = () => afterStory();

/** After the story: first-time players see the walkthrough, others start the game. */
function afterStory() {
  if (CFG.seen.walk) beginGame(NEW);
  else openWalk('new');
}

/**
 * Creates the run in the engine from creator-shaped options, shows it, saves, and starts the
 * tutorial.
 * @param {object} o options with the fields of NEW (name, body, eye, color, chassis, doctrine,
 *   difficulty, density, mode, clauses, seed)
 */
function beginGame(o) {
  newGame({
    name: (o.name || 'GHOST').trim() || 'GHOST',
    body: o.body,
    eye: o.eye,
    color: o.color,
    chassis: o.chassis,
    doctrine: o.doctrine,
    difficulty: o.difficulty,
    density: o.density,
    mode: o.mode,
    clauses: o.clauses.slice(),
    seed: o.seed || null,
  });
  enterPlay();
  saveNow();
  Training.begin();
}

/**
 * Switches from any screen to the play view for the current `G`: resets camera, target lock and
 * effects, applies settings, refits the canvas, syncs the tutorial and repaints. If the run was
 * saved mid-takedown, shows the crash screen again.
 */
function enterPlay() {
  clearScreen();
  V.cx = player().x + 0.5;
  V.cy = player().y + 0.5;
  V.disp = {};
  V.active = [];
  V.lock = null;
  V.lockTile = null;
  V.panX = V.panY = 0;
  FX.length = 0;
  applyCfg();
  resizeCanvas();
  Training.sync();
  refreshNow();
  if (G.pendingDown) showDown();
}
