/**
 * Play-screen controls other than the dial and map: bottom tab bar, HUD info popups, the fire
 * button's pointer gestures, the keyboard shortcuts and window resize handling.
 *
 * Entry points: `ACT.tab`, `ACT.hudInfo`, `bindSeal()` (called once from boot.js) and the
 * document-level keydown and window resize listeners, which attach when this file loads.
 *
 * Works with: dial.js (stepDir, hubAction, stopAuto), targeting.js (pressFire, cycleTarget),
 * the sheet openers in ui/sheets/, hud.js (refresh), and the `#tabs` buttons in shell.html.
 * Rule: every handler here first checks `G` (and usually `sheetOpen()`) because these listeners
 * live on the whole document and also fire on the title screen.
 */

// ---- Tabs and HUD popups ----

/**
 * Bottom tab bar button (`tab:<name>`): opens the matching sheet. Names are rack (RIG), bag,
 * bench, map, file (the DATA tab, opened on its records page), log and menu (SET). Also tells the
 * tutorial which tab was visited.
 */
ACT.tab = t => {
  if (!G) return;
  Training.note(t);
  ({
    rack: openRack,
    bag: openBag,
    bench: () => openBench(),
    map: openMapSheet,
    file: () => openCodex('rec'),
    log: openLog,
    menu: openMenu,
  })[t]();
};

/**
 * Tap on a HUD gauge (`hudInfo:core|energy|scrap|heat|scr`): opens a small sheet that explains
 * that stat with the player's live numbers. `scrap` is scrap; `scr` is Exposure (wanted level).
 */
ACT.hudInfo = which => {
  const p = player();
  const info = {
    core: [
      'Core',
      `<p>Your core is ${Math.round(p.core)} of ${p.coreMax}. If it reaches 0, the run ends. Repair Bays restore it.</p>`,
    ],
    energy: [
      'Energy',
      `<p>${Math.round(p.energy)} of ${p.st.eCap}. You make ${p.st.gen} and spend ${p.st.upE} each turn. Weapons and some drives also use it.</p>`,
    ],
    scrap: [
      'Scrap',
      `<p>${Math.round(p.scrap)} of ${p.st.scrapCap}. Weapons, fabrication and repairs use it. Find it on the floor and in wrecks.</p>`,
    ],
    heat: [
      'Heat',
      `<p>${Math.round(p.heat)} now. You vent ${p.st.diss} each turn. Accuracy drops above 100. Parts burn above 150. Your core burns above 220.</p>`,
    ],
    scr: [
      'Wanted level',
      `<p>${Math.round(G.scrutiny)} of 100: ${scrLevel().name}. ${scrLevel().note}</p><p class="note">Fighting and failed hacks raise it. Waiting lowers it, up to a point. Terminals can wipe it.</p>`,
    ],
  };
  const v = info[which];
  sheetSimple(v[0], 'Status', v[1]);
};

// ---- Fire button gestures ----

/**
 * Attaches pointer handlers to the hex fire button (`#seal`). Once at boot.
 * A tap fires (pressFire). Holding 480 ms opens the locked robot's info sheet instead. Dragging
 * sideways by more than 26 px cycles the target, repeating each further 26 px, and suppresses the
 * fire on release. Enter and Space also fire. Ignored while a sheet is open.
 */
function bindSeal() {
  const seal = $('seal');
  let st = null;
  seal.addEventListener('pointerdown', ev => {
    if (!G || sheetOpen()) return;
    ev.preventDefault();
    audio();
    try {
      seal.setPointerCapture(ev.pointerId);
    } catch (e) {}
    seal.classList.add('pressed');
    st = { x: ev.clientX, y: ev.clientY, t: performance.now(), done: false };
    st.hold = setTimeout(() => {
      if (!st || st.done) return;
      st.done = true;
      seal.classList.remove('pressed');
      haptic(14);
      const b = currentLock();
      if (b) openBot(b);
      else toast('No target locked');
    }, 480);
  });
  seal.addEventListener('pointermove', ev => {
    if (!st || st.done) return;
    const dx = ev.clientX - st.x;
    if (Math.abs(dx) > 26) {
      clearTimeout(st.hold);
      st.x = ev.clientX;
      st.swiped = true;
      cycleTarget(dx > 0 ? 1 : -1);
    }
  });
  const up = ev => {
    if (!st) return;
    clearTimeout(st.hold);
    seal.classList.remove('pressed');
    const s = st;
    st = null;
    if (ev.type === 'pointercancel' || s.done || s.swiped) return;
    pressFire();
  };
  seal.addEventListener('pointerup', up);
  seal.addEventListener('pointercancel', up);
  seal.addEventListener('contextmenu', e => e.preventDefault());
  seal.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      pressFire();
    }
  });
}

// ---- Keyboard ----

/**
 * Key to dial direction index for movement: 0 is north, then clockwise in 45 degree steps (1 NE,
 * 2 E, 3 SE, 4 S, 5 SW, 6 W, 7 NW), matching `DIRS` in the engine. Covers arrows, vi keys and
 * the number pad digits. -1 marks a key that is listed but ignored by the movement check.
 */
const KEYMAP = {
  ArrowUp: 0,
  ArrowRight: 2,
  ArrowDown: 4,
  ArrowLeft: 6,
  k: 0,
  u: 1,
  l: 2,
  n: 3,
  j: 4,
  b: 5,
  h: 6,
  y: 7,
  8: 0,
  9: 1,
  6: 2,
  3: 3,
  2: 4,
  1: 5,
  4: 6,
  7: 7,
};

// Global shortcuts: movement (KEYMAP), F fire, X fire mode, Tab/Shift+Tab target, . or 5 wait,
// G or Enter use the dial centre, R/I/M/Shift+L/C open RIG/BAG/MAP/LOG/DATA, V toggles music.
// Escape closes the open sheet. Movement and the rest are ignored while a sheet is open.
document.addEventListener('keydown', ev => {
  if (!G || ev.target.tagName === 'INPUT') return;
  if (ev.key === 'Escape') {
    if (SHEET) closeSheet();
    return;
  }
  if (sheetOpen()) return;
  const k = ev.key;
  if (k in KEYMAP && KEYMAP[k] >= 0) {
    ev.preventDefault();
    stopAuto();
    stepDir(KEYMAP[k]);
    return;
  }
  if (k === 'f' || k === 'F') {
    pressFire();
    return;
  }
  if (k === 'x') {
    ACT.fireMode();
    return;
  }
  if (k === 'Tab') {
    ev.preventDefault();
    cycleTarget(ev.shiftKey ? -1 : 1);
    return;
  }
  if (k === '.' || k === '5') {
    Game.playerWait();
    refreshNow();
    return;
  }
  if (k === 'g' || k === 'Enter') {
    hubAction();
    return;
  }
  if (k === 'r') openRack();
  if (k === 'i') openBag();
  if (k === 'm') openMapSheet();
  if (k === 'L') openLog();
  if (k === 'c') openCodex('rec');
  if (k === 'v') {
    CFG.music = !CFG.music;
    saveCfg();
    setVolumes();
    audio();
    toast(CFG.music ? 'Music on' : 'Music off');
  }
});

// Re-fit CSS sizes and the canvas when the window or phone orientation changes.
window.addEventListener('resize', () => {
  applyCfg();
  resizeCanvas();
  if (G) refresh();
  if ($('titlebg')) drawTitleBg();
});
