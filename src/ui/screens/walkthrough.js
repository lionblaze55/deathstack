/**
 * The "How to play" walkthrough: a short sequence of illustrated pages teaching the dial, the
 * fire button, parts, losing, the gauges, the bench and survival, ending with a link to the manual.
 *
 * Entry points: `openWalk(mode)` and the `ACT.walk*` buttons. Mode says where Done goes:
 * 'title' (from the title menu) returns to the title, 'new' (first run, from creator.js
 * `afterStory`) starts the game, 'game' (from the SET menu via `ACT.walkFromGame`) returns to play.
 * Finishing or skipping sets `CFG.seen.walk`, so the walkthrough is shown automatically once.
 *
 * Content is the `WALK` page list. Sprites come from the same art functions as the game
 * (`portraitHTML`, `rigFrom`, `kindSpec`) and the dial demo reuses `polar` and `wedgePath` from
 * play/dial.js, so the pictures track art changes. Text is shown through `esc`; the `v` visuals
 * and the `item` helper build HTML by hand, so their text arguments must be trusted literals.
 * Note: this file defines the global const `item`; avoid reusing that name at top level.
 */

// ---- Demo sprite helpers ----

/**
 * Builds the sprite rig (attached parts drawn on the body) for a demo robot.
 * @param {string[]} ids part ids from PART_DEFS
 * @returns {object} rig for a sprite spec
 */
const heroRig = ids => rigFrom(ids.map(i => PART_DEFS[i]));

/**
 * Builds a sprite spec for the player-style demo robot (brute body, twin eyes, cyan).
 * @param {string[]} ids part ids to draw on it
 * @param {string} [mood] expression, default 'hero'
 * @param {boolean} [hurt] draw it damaged
 * @returns {object} spec for specURL
 */
const heroSpec = (ids, mood, hurt) => ({
  body: 'brute',
  eye: 'twin',
  c: '#27e6ff',
  mood: mood || 'hero',
  rig: heroRig(ids),
  hurt: !!hurt,
});

/**
 * A captioned portrait for a walkthrough page.
 * @param {object} spec sprite spec
 * @param {number} size portrait size in px
 * @param {string} label caption, also the image label
 * @returns {string} HTML
 */
const spriteBox = (spec, size, label) =>
  `<div class="walk-sprite">${portraitHTML(specURL(spec), size, label)}<span>${esc(label)}</span></div>`;

// ---- Demo dial ----

/**
 * The eight example wedges on page 2, in dial order (north first, clockwise). cls = wedge style,
 * the same class names drawHelm uses ('w-' prefix added); txt = glyph shown; p = optional hit
 * percent; t, d = title and description shown when that wedge is tapped.
 */
const DEMO_WEDGES = [
  { cls: 'open', txt: '', t: 'Open floor', d: 'A clear step. Hold the wedge to keep walking.' },
  {
    cls: 'foe',
    txt: 'b',
    p: '76%',
    t: 'Enemy',
    d: 'Red shows your hit chance. Tapping it attacks.',
  },
  { cls: 'door', txt: '', t: 'Door', d: 'Walk through it. Doors block the view until you do.' },
  { cls: 'item', txt: '}', t: 'A part', d: 'Step on it, then tap the center of the dial.' },
  { cls: 'wall', txt: '', t: 'Wall', d: 'Dark means blocked.' },
  { cls: 'mach', txt: 'T', t: 'Machine', d: 'Terminals, fabricators and repair bays. Tap to use.' },
  {
    cls: 'up',
    txt: '▲',
    t: 'The lift',
    d: 'Your goal on every level. Step on it, then tap the center.',
  },
  { cls: 'trap', txt: 'x', t: 'Known trap', d: 'Step around it.' },
];

/** Index of the demo wedge currently selected on the dial page (starts on the Enemy wedge). */
let walkDemo = 1;

/**
 * Builds a non-interactive copy of the dial for the demo page; tapping a wedge fires `walkDemo`.
 * @returns {string} SVG markup
 */
function demoDialHTML() {
  let s = `<svg viewBox="-104 -104 208 208" role="img" aria-label="Example dial"><circle class="rim" r="103"></circle>`;
  DEMO_WEDGES.forEach((w, i) => {
    const [lx, ly] = polar(70, i * 45),
      [px, py] = polar(66, i * 45);
    s += `<g class="wg w-${w.cls}${walkDemo === i ? ' demo-sel' : ''}" data-a="walkDemo:${i}"><path class="wedge" d="${wedgePath(i, 38, 95, 1.2)}"></path>
      <g transform="translate(${px} ${py}) rotate(${i * 45})"><path class="chev" d="M-10 5 L0 -7 L10 5 L5 5 L0 -1 L-5 5 Z"></path></g>
      <text class="wl" x="${lx}" y="${ly - 1}">${esc(w.txt)}</text><text class="wp" x="${lx}" y="${ly + 16}">${esc(w.p || '')}</text></g>`;
  });
  return (
    s +
    `<g><circle class="hub" r="35"></circle><text class="hubt" y="-3">WAIT</text><text class="hubs" y="13">hold: rest</text></g></svg>`
  );
}

// ---- Page building blocks ----

/**
 * One sample HUD gauge for the gauges page.
 * @param {string} cls gauge colour class (g-core, g-en, g-mat, g-heat)
 * @param {string} label short caption such as CORE
 * @param {number} val number shown
 * @param {number} pct fill width in percent
 * @returns {string} HTML
 */
function gaugeDemo(cls, label, val, pct) {
  return `<span class="gauge ${cls}"><span class="lbl"><span>${label}</span><b>${val}</b></span><span class="bar" style="display:block"><i style="width:${pct}%"></i></span></span>`;
}

/**
 * One sample weapon chip, in the style drawChips produces.
 * @param {string} n weapon name
 * @param {string} p hit-chance text
 * @param {string} s stats line
 * @param {string} c name colour (damage-type colour), may be empty
 * @param {boolean} [off] show it switched off
 * @returns {string} HTML
 */
function chipDemo(n, p, s, c, off) {
  return `<span class="chip${off ? ' off' : ''}"><span class="n" style="color:${c}">${n}</span><span class="p">${p}</span><span class="s">${s}</span></span>`;
}

/**
 * A tagged row for a walkthrough list. Arguments are inserted unescaped, so pass literals only.
 * @param {string} tag short badge text
 * @param {string} title bold heading
 * @param {string} text detail line
 * @param {boolean|number} [go] true to style the badge as an action
 * @returns {string} HTML
 */
const item = (tag, title, text, go) =>
  `<div class="walk-item"><span class="walk-tag${go ? ' go' : ''}">${tag}</span><span><b>${title}</b><span class="d">${text}</span></span></div>`;

// ---- Pages ----

/**
 * The walkthrough pages in order. Fields: h = heading; p = intro line; v() = function returning
 * the HTML visual (called on every draw, so it can depend on `walkDemo`); x = optional closing
 * line shown under the visual.
 */
const WALK = [
  {
    h: 'Climb the tower',
    p: 'You are a scrap robot at the bottom of the Stack. Climb all 8 levels to the console at the top, and run the key in your core.',
    v: () =>
      spriteBox(heroSpec(['leg_serv', 'leg_serv', 'rivet', 'hammer']), 84, 'You') +
      spriteBox(kindSpec('bail2'), 64, 'Repo Officer') +
      spriteBox(kindSpec('serv1'), 64, 'Bloodhound'),
    x: 'Every level has a lift to the next one. There is no way back down.',
  },
  {
    h: 'Move with the dial',
    p: 'Your thumb stays on the dial. Each wedge shows what is in that direction, so you can read it without looking at the map. Try tapping these.',
    v: () =>
      `<div class="walk-dial">${demoDialHTML()}</div><div class="walk-cap" aria-live="polite"><b>${esc(DEMO_WEDGES[walkDemo].t)}.</b> ${esc(DEMO_WEDGES[walkDemo].d)}</div>`,
    x: 'Tap to step. Hold to keep walking, and slide your thumb to steer. Flick out from the center to sprint.',
  },
  {
    h: 'The center does the rest',
    p: 'The middle of the dial changes to whatever you can do right here.',
    v: () =>
      `<div class="walk-list">${item('TAKE', 'A part is under you', 'Attach it, store it, or strip it for scrap.', 1)}${item('USE', 'A machine is beside you', 'Hack a terminal, build parts, repair.', 1)}${item('ASCEND', 'You are on the lift', 'Go up, and gain slots and an upgrade.', 1)}${item('WAIT', 'Nothing else to do', 'Pass a turn. Hold it to rest and cool down.')}</div>`,
  },
  {
    h: 'Fight with the trigger',
    p: 'The nearest enemy locks on automatically, or tap one on the map to choose. Press the trigger to fire every weapon that is switched on.',
    v: () =>
      `<div class="walk-hex"><svg viewBox="-50 -50 100 100" aria-hidden="true"><polygon points="0,-48 42,-24 42,24 0,48 -42,24 -42,-24" fill="var(--hot)"></polygon></svg><div class="t"><b>76%</b>FIRE 2 ARMS</div></div><div class="walk-chips">${chipDemo('Rivet Gun', '76%', 'r7 e1 s1 h2', '#e6dcc0')}${chipDemo('Rocket Pod', 'FAR', 'r9 e2 s4 h9', '#ffc04d')}${chipDemo('Claw Hammer', 'OFF', 'tap to switch', '', 1)}</div>`,
    x: 'The tabs beside it show each weapon. Tap one to switch it on or off. FAR means out of range. Hold the trigger to see how the odds are worked out.',
  },
  {
    h: 'You are your parts',
    p: 'Shots hit your parts as well as your core. Each part that breaks is gone: lose your legs and you crawl, lose your guns and you can only ram.',
    v: () =>
      spriteBox(heroSpec(['leg_serv', 'leg_serv', 'rivet', 'rep', 'pl_steel']), 84, 'Fully armed') +
      spriteBox(heroSpec(['leg_serv', 'rivet'], 'hero', true), 84, 'After a bad fight'),
    x: 'Destroyed robots drop parts. Attach what you need in the RIG and BAG tabs. Your robot changes to match, and so do theirs.',
  },
  {
    h: 'Head, torso, arms, legs',
    p: 'Every part goes on one of these, and each has its own slots. A hit lands on one part of the body, then on something attached there.',
    v: () =>
      `<div class="walk-list">${Object.values(SLOT_INFO)
        .map(s => item(s.name, s.text, ''))
        .join('')}</div>`,
    x: 'Plating only covers its own part of the body. Your core is in your torso, so weigh that armor against another battery.',
  },
  {
    h: 'Take them apart',
    p: 'Tap LETHAL at the top of the weapon list to switch to DISABLE. A robot that would be destroyed goes offline instead. Walk into it and choose which parts to pull.',
    v: () =>
      spriteBox(Object.assign(kindSpec('bail2'), { mood: 'stun' }), 72, 'Offline') +
      `<div class="walk-list">${item('GUT', 'Parts come out intact', 'A kill drops only some parts, and they are damaged.', 1)}${item('80 TURNS', 'Then it reboots', 'Unless you pull its power part.')}</div>`,
  },
  {
    h: 'Losing is not the end',
    p: 'When your core fails, rogue Chop Rats strip about half of what you carry and you wake up somewhere else, with the hunt called off.',
    v: () =>
      spriteBox(heroSpec(['leg_serv', 'rivet'], 'pain', true), 72, 'You, after') +
      spriteBox(
        Object.assign(kindSpec('chop'), {
          mood: 'angry',
          rig: heroRig(['leg_serv', 'leg_serv', 'rivet', 'rocket', 'pl_steel']),
        }),
        72,
        'Chop Rat, wearing your parts'
      ),
    x: 'They wear what they took, and your map tracks them for a while. Catch them before you leave the level and you get it all back. You can choose Permadeath when you start a run if you prefer.',
  },
  {
    h: 'Watch four numbers',
    p: 'These stay at the top of the screen. Tap any of them in the game for details.',
    v: () =>
      `<div class="walk-list"><div class="walk-gauges">${gaugeDemo('g-core', 'CORE', 137, 100)}</div><div class="note">Your life. Only repair bays and emergency welds restore it.</div><div class="walk-gauges">${gaugeDemo('g-en', 'ENRG', 50, 80)}</div><div class="note">Weapons and gear use it. Power parts make it.</div><div class="walk-gauges">${gaugeDemo('g-mat', 'SCRP', 25, 55)}</div><div class="note">Ammo, repairs and building. Pick it up or strip parts for it.</div><div class="walk-gauges">${gaugeDemo('g-heat', 'HEAT', 90, 45)}</div><div class="note">Firing makes heat. Past 100 you aim worse. Past 150 parts start to burn.</div></div>`,
  },
  {
    h: 'Fix and build at the BENCH',
    p: 'Spare parts are never useless. Open the BENCH tab any time, or stand next to a machine for better results.',
    v: () =>
      `<div class="walk-list">${item('STRIP', 'Break parts for scrap', 'Works even with a full bag.')}${item('KITBASH', 'Combine old parts', 'Roll for a better tier. It can fail, and the parts are used up either way.')}${item('REPAIR', 'Patch in the field', 'Costs scrap and permanent wear. Repair bays leave no wear.')}</div>`,
  },
  {
    h: 'How to stay alive',
    p: 'You do not have to fight everything.',
    v: () =>
      spriteBox(Object.assign(kindSpec('bail2'), { mood: 'sleep' }), 64, 'Not aware of you') +
      spriteBox(kindSpec('bail2'), 64, 'Hunting you') +
      `<div class="walk-list">${item('EYES', 'Read their eyes', 'Dim eyes have not seen you. Sneak past them.')}${item('CLEAN', 'Watch the wanted badge', 'Fighting raises it. Past FLAGGED, repo crews start hunting you.')}${item('SCAN', 'Check before you commit', 'Tap an enemy twice to see its parts and your odds.')}</div>`,
    x: "Retreat through doors, shoot off an enemy's weapons, and keep moving: staying too long on a level brings trouble.",
  },
];

/**
 * Walkthrough state: `walkMode` is 'title', 'new' or 'game' (see header); `walkPage` is the
 * current index into WALK.
 */
let walkMode = 'title',
  walkPage = 0;

// ---- Navigation ----

/**
 * Starts the walkthrough at page 1.
 * @param {string} mode 'title', 'new' or 'game'; decides what finishing does
 */
function openWalk(mode) {
  walkMode = mode;
  walkPage = 0;
  walkDemo = 1;
  drawWalk();
}

/** Draws the current page with progress dots, the visual and Back/Next/Skip buttons. */
function drawWalk() {
  const w = WALK[walkPage],
    last = walkPage === WALK.length - 1;
  const nextLabel = !last ? 'Next' : walkMode === 'new' ? 'Start playing' : 'Done';
  showScreen(`<div class="walk">
    <div class="walk-top" aria-label="Page ${walkPage + 1} of ${WALK.length}">${WALK.map((_, i) => `<i class="${i <= walkPage ? 'on' : ''}"></i>`).join('')}</div>
    <h1 class="walk-h">${esc(w.h)}</h1>
    <p class="walk-p">${esc(w.p)}</p>
    <div class="walk-vis">${w.v()}</div>
    ${w.x ? `<p class="walk-p">${esc(w.x)}</p>` : ''}
    <div class="walk-foot">
      <div class="btnrow">${walkPage ? '<button class="btn alt" data-a="walkBack">Back</button>' : ''}<button class="btn go" data-a="walkNext">${nextLabel}</button></div>
      ${last ? (walkMode === 'new' ? '' : '<button class="btn alt" data-a="walkManual">Read the full manual</button>') : `<button class="btn alt" data-a="walkSkip">${walkMode === 'new' ? 'Skip to the game' : 'Close'}</button>`}
    </div></div>`);
}

/** Marks the walkthrough as seen and goes where the mode says: start game, play, or title. */
function walkFinish() {
  CFG.seen.walk = 1;
  saveCfg();
  if (walkMode === 'new') beginGame(NEW);
  else if (walkMode === 'game') {
    clearScreen();
    refreshNow();
  } else showTitle();
}

/** Next button (Done on the last page). */
ACT.walkNext = () => {
  if (walkPage < WALK.length - 1) {
    walkPage++;
    drawWalk();
  } else walkFinish();
};

/** Back button. */
ACT.walkBack = () => {
  walkPage = Math.max(0, walkPage - 1);
  drawWalk();
};

/** Skip or Close button: finishes early. */
ACT.walkSkip = walkFinish;

/** Tap on a demo dial wedge (`walkDemo:<index>`): selects it and redraws its caption. */
ACT.walkDemo = i => {
  walkDemo = +i;
  drawWalk();
};

/** Read the full manual button on the last page: shows the manual from the DATA tab. */
ACT.walkManual = () =>
  showScreen(
    `<div class="scr-in"><h1 class="scr-h">Manual</h1>${manualHTML()}<div class="stick"><button class="btn go" style="width:100%" data-a="walkManualBack">Back</button></div></div>`
  );

/** Back button on the manual: returns to the last walkthrough page. */
ACT.walkManualBack = () => drawWalk();

/** How to play button in the SET menu: closes the sheet, opens the walkthrough in game mode. */
ACT.walkFromGame = () => {
  closeSheet();
  openWalk('game');
};
