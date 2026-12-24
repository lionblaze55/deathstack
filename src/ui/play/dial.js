/**
 * The movement dial (internal name `helm`): an SVG wheel of eight wedges plus a centre hub that
 * handles walking, sprinting, resting and every context action (take, gut, use, ascend).
 *
 * Entry points: `buildHelm()` (once at boot), `drawHelm()` (called by refreshNow to relabel the
 * wedges from the map), `stepDir`, `runDirection`, `hubAction`, `stopAuto`.
 * Wedge index i is a direction: 0 north, then clockwise by 45 degrees (same order as `DIRS` in
 * the engine). The centre hub shows the best action available where the player stands.
 *
 * Gestures: tap a wedge to step; hold it to repeat (first repeat after 300 ms, then every 115 ms,
 * stopping when a new enemy comes into view); slide to another wedge to steer; tap the hub for its
 * action; hold the hub 520 ms to rest; flick out of the hub within 300 ms to sprint that way.
 *
 * Works with: controls.js (keyboard calls stepDir and hubAction), map-input.js (travelTo shares
 * `autoTimer`), screens/walkthrough.js (reuses polar and wedgePath to draw a demo dial).
 */

// ---- Dial geometry and construction ----

/**
 * Pointer state for the dial. `down` is the active touch: {z: zone at press, id: pointer id,
 * t: press time, moved, steps: steps taken, foes: enemies in view at press, dirNow: wedge currently
 * held or null, hold: long-press timer, longed: long rest fired, fromHub/lastDir: set when the
 * touch started in the hub and dragged out}, or null. `timer` is the repeat-step timeout id.
 * `size` and `wedges` are unused.
 */
const HELM = { size: 200, wedges: [], down: null };

/**
 * Converts a compass angle to x/y offsets.
 * @param {number} r radius
 * @param {number} deg degrees clockwise from north (up)
 * @returns {number[]} [x, y] in SVG units
 */
function polar(r, deg) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [r * Math.cos(a), r * Math.sin(a)];
}

/**
 * Builds the SVG path of one dial wedge: a ring segment 45 degrees wide.
 * @param {number} i wedge index 0 to 7 (0 north, clockwise)
 * @param {number} r0 inner radius
 * @param {number} r1 outer radius
 * @param {number} gap degrees trimmed from each side so neighbours do not touch
 * @returns {string} SVG path data
 */
function wedgePath(i, r0, r1, gap) {
  const c = i * 45,
    a0 = c - 22.5 + gap,
    a1 = c + 22.5 - gap;
  const [x0, y0] = polar(r1, a0),
    [x1, y1] = polar(r1, a1),
    [x2, y2] = polar(r0, a1),
    [x3, y3] = polar(r0, a0);
  return `M${x0} ${y0} A${r1} ${r1} 0 0 1 ${x1} ${y1} L${x2} ${y2} A${r0} ${r0} 0 0 0 ${x3} ${y3} Z`;
}

/**
 * Draws the empty dial SVG into `#helm` (rim ticks, eight wedges each with a chevron, sprite
 * image, glyph and hit-percent label, and the hub) and attaches the pointer handlers.
 * drawHelm fills in the contents later. Viewbox units run -104 to 104 on both axes.
 */
function buildHelm() {
  let s = `<svg viewBox="-104 -104 208 208" aria-hidden="true"><circle class="rim" r="103"></circle>`;
  for (let i = 0; i < 72; i++) {
    const [a, b] = polar(102, i * 5),
      [c, d] = polar(i % 9 === 0 ? 96 : 99, i * 5);
    s += `<line class="rim-tick" x1="${a}" y1="${b}" x2="${c}" y2="${d}"></line>`;
  }
  for (let i = 0; i < 8; i++) {
    const [lx, ly] = polar(70, i * 45),
      [px, py] = polar(66, i * 45);
    s += `<g class="wg" id="wg${i}"><path class="wedge" d="${wedgePath(i, 38, 95, 1.2)}"></path>
      <g transform="translate(${px} ${py}) rotate(${i * 45})"><path class="chev" d="M-10 5 L0 -7 L10 5 L5 5 L0 -1 L-5 5 Z"></path></g>
      <image class="wimg" id="wi${i}" x="${lx - 15}" y="${ly - 20}" width="30" height="30"></image><text class="wl" id="wl${i}" x="${lx}" y="${ly - 1}"></text><text class="wp" id="wp${i}" x="${lx}" y="${ly + 16}"></text></g>`;
  }
  s += `<g id="hubg"><circle class="hub" r="35"></circle><text class="hubt" id="hubt" y="-3">WAIT</text><text class="hubs" id="hubs" y="13"></text></g></svg>`;
  $('helm').innerHTML = s;
  const helm = $('helm');
  helm.addEventListener('pointerdown', helmDown);
  helm.addEventListener('pointermove', helmMove);
  helm.addEventListener('pointerup', helmUp);
  helm.addEventListener('pointercancel', helmUp);
  helm.addEventListener('contextmenu', e => e.preventDefault());
}

// ---- Dial pointer handling ----

/**
 * Works out which part of the dial a pointer is over.
 * @param {PointerEvent} ev the pointer event
 * @returns {{hub: boolean}|{dir: number}} hub if within the centre circle (radius under 37 of 104
 *   units), otherwise the wedge index 0 to 7
 */
function helmZone(ev) {
  const r = $('helm').getBoundingClientRect();
  const dx = ev.clientX - (r.left + r.width / 2),
    dy = ev.clientY - (r.top + r.height / 2);
  const dist = (Math.hypot(dx, dy) / (r.width / 2)) * 104;
  if (dist < 37) return { hub: true };
  let ang = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
  if (ang < 0) ang += 360;
  return { dir: Math.round(ang / 45) % 8 };
}

/**
 * Highlights one wedge and tells the map to draw a preview marker on the tile it leads to.
 * @param {number|null} i wedge index to highlight, or null to clear
 */
function setActiveWedge(i) {
  for (let k = 0; k < 8; k++) $('wg' + k).classList.toggle('active', k === i);
  if (i == null) V.dialPreview = null;
  else {
    const p = player();
    V.dialPreview = [p.x + DIRS[i][0], p.y + DIRS[i][1]];
  }
  requestDraw();
}

/**
 * Pointer press on the dial. In a wedge: steps once at once and schedules repeat walking. In the
 * hub: arms the 520 ms long-press rest. Cancels any auto-walk.
 * @param {PointerEvent} ev the pointer event
 */
function helmDown(ev) {
  ev.preventDefault();
  if (!G || sheetOpen()) return;
  audio();
  stopAuto();
  try {
    $('helm').setPointerCapture(ev.pointerId);
  } catch (e) {}
  const z = helmZone(ev);
  HELM.down = {
    z,
    id: ev.pointerId,
    t: performance.now(),
    moved: false,
    steps: 0,
    foes: seenFoes(),
  };
  if (z.hub) {
    $('hubg').classList.add('pressed-hub');
    // Long press in the hub = rest. (`HELM.down.dir` is never set, so that part of the test is
    // always true; the other conditions decide.)
    HELM.down.hold = setTimeout(() => {
      if (HELM.down && HELM.down.z.hub && !HELM.down.dir && HELM.down.dirNow == null) {
        HELM.down.longed = true;
        $('hubg').classList.remove('pressed-hub');
        longRest();
      }
    }, 520);
    return;
  }
  HELM.down.dirNow = z.dir;
  setActiveWedge(z.dir);
  stepDir(z.dir);
  HELM.down.steps = 1;
  scheduleRepeat(300);
}

/**
 * Queues the next held-wedge step. Stops, with a toast and buzz, if a new enemy has come into view
 * since the press, or if the step moved nothing (wall, bump into a machine or robot).
 * @param {number} ms delay before the step: 300 for the first repeat, then shorter
 */
function scheduleRepeat(ms) {
  clearTimeout(HELM.timer);
  HELM.timer = setTimeout(() => {
    const d = HELM.down;
    if (!d || d.dirNow == null || sheetOpen() || !G || G.over) return;
    if (seenFoes() > d.foes) {
      toast('Enemy in sight');
      haptic(30);
      d.dirNow = null;
      setActiveWedge(null);
      return;
    }
    const moved = stepDir(d.dirNow);
    if (!moved) {
      d.dirNow = null;
      setActiveWedge(null);
      return;
    }
    d.steps++;
    setActiveWedge(d.dirNow);
    scheduleRepeat(115);
  }, ms);
}

/**
 * Pointer drag on the dial: re-aims to the wedge under the finger and steps immediately.
 * @param {PointerEvent} ev the pointer event
 */
function helmMove(ev) {
  const d = HELM.down;
  if (!d || ev.pointerId !== d.id || d.sprint) return;
  const z = helmZone(ev);
  if (z.hub) {
    if (d.dirNow != null) {
      d.dirNow = null;
      setActiveWedge(null);
      clearTimeout(HELM.timer);
    }
    return;
  }
  if (d.z.hub) {
    /* Dragging out of the hub steers. */
    clearTimeout(d.hold);
    $('hubg').classList.remove('pressed-hub');
    d.z = { dragged: true };
    d.fromHub = performance.now();
  }
  if (z.dir !== d.dirNow) {
    d.dirNow = z.dir;
    d.lastDir = z.dir;
    setActiveWedge(z.dir);
    stepDir(z.dir);
    d.steps++;
    scheduleRepeat(260);
  }
}

/**
 * Pointer release or cancel on the dial. Releasing in the hub without a long press runs the hub
 * action; a quick drag out of the hub (under 300 ms) sprints in the last wedge direction.
 * @param {PointerEvent} ev the pointer event
 */
function helmUp(ev) {
  const d = HELM.down;
  clearTimeout(HELM.timer);
  $('hubg').classList.remove('pressed-hub');
  setActiveWedge(null);
  if (!d) return;
  HELM.down = null;
  clearTimeout(d.hold);
  if (d.z.hub && !d.longed && ev.type !== 'pointercancel') hubAction();
  /* A quick flick out of the center sprints that way. */ else if (
    d.fromHub &&
    d.lastDir != null &&
    performance.now() - d.t < 300 &&
    ev.type !== 'pointercancel'
  )
    runDirection(d.lastDir);
}

// ---- Movement ----

/**
 * Counts hostile robots in view; movement loops compare it with a saved count to stop when a new
 * enemy appears.
 * @returns {number}
 */
function seenFoes() {
  return G ? targetsInView().length : 0;
}

/**
 * Takes one move in a direction through the engine (so bumping attacks or opens things) and
 * refreshes the HUD. Does nothing during a sheet or after the run ends.
 * @param {number} i direction index 0 to 7 (0 north, clockwise)
 * @returns {boolean} true if the player actually changed tile, so a repeat loop may continue
 */
function stepDir(i) {
  if (!G || G.over || sheetOpen()) return false;
  const [dx, dy] = DIRS[i];
  V.path = null;
  V.previewTile = null;
  closeTilePop();
  const p = player();
  const px = p.x,
    py = p.y;
  V.panX = V.panY = 0;
  const acted = Game.playerMove(dx, dy);
  haptic(4);
  refreshNow();
  /* Continue only if still free to move to more ground. */
  return acted && (p.x !== px || p.y !== py);
}

/** Timeout id of the running sprint or travel loop (runDirection, travelTo), 0 if none. */
let autoTimer = 0;

/** Cancels a sprint or click-to-travel loop in progress. */
function stopAuto() {
  if (autoTimer) {
    clearTimeout(autoTimer);
    autoTimer = 0;
  }
}

/**
 * Sprint: steps in one direction every 55 ms until something interesting happens: a new enemy in
 * view, a blocked tile, a seen trap ahead, a part underfoot, a lift or door, a corridor opening
 * out or closing in (change of 3 or more open neighbours), or 40 steps.
 * @param {number} i direction index 0 to 7
 */
function runDirection(i) {
  const foes0 = seenFoes();
  // Number of passable tiles around the player; a big change means a junction or room edge.
  const neigh = () => {
    const p = player();
    let c = 0;
    for (const [a, b] of DIRS) if (Game.passable(Game.tile(p.x + a, p.y + b))) c++;
    return c;
  };
  let n0 = neigh(),
    steps = 0;
  setActiveWedge(i);
  const go = () => {
    autoTimer = 0;
    if (!G || G.over || sheetOpen()) {
      setActiveWedge(null);
      return;
    }
    const p = player();
    if (seenFoes() > foes0) {
      toast('Enemy in sight');
      haptic(30);
      setActiveWedge(null);
      return;
    }
    const [dx, dy] = DIRS[i];
    const tt = Game.tile(p.x + dx, p.y + dy);
    if (!Game.isOpen(p.x + dx, p.y + dy) || tt === T.VAULT) {
      setActiveWedge(null);
      return;
    }
    if (G.map.traps.some(t => t.seen && t.x === p.x + dx && t.y === p.y + dy)) {
      setActiveWedge(null);
      return;
    }
    const c0 = Game.tile(p.x, p.y);
    stepDir(i);
    steps++;
    setActiveWedge(i);
    const n1 = neigh();
    if (
      Game.itemAt(p.x, p.y)?.part ||
      tile(p.x, p.y) === T.UP ||
      tile(p.x, p.y) === T.DOOR ||
      c0 === T.DOOR
    ) {
      setActiveWedge(null);
      return;
    }
    if (steps > 1 && Math.abs(n1 - n0) >= 3) {
      setActiveWedge(null);
      return;
    }
    n0 = n1;
    if (steps > 40) {
      setActiveWedge(null);
      return;
    }
    autoTimer = setTimeout(go, 55);
  };
  go();
}

// ---- Hub (centre of the dial) ----

/**
 * Chooses what the dial centre does at the player's position. Priority: ascend if on the lift,
 * take a part underfoot, gut an adjacent visible offline robot, use an adjacent machine (not a
 * Plasma Tank `cap` or `lamp`), else wait.
 * @returns {{t: string, s: string, act: string, hi?: boolean, b?: Bot, k?: Machine}} t and s are
 *   the big and small hub texts; act is 'up', 'item', 'gut', 'mach' or 'wait'; hi highlights
 *   it; b and k carry the robot or machine for 'gut' and 'mach'
 */
function hubInfo() {
  const p = player();
  if (Game.canAscend()) return { t: 'ASCEND', s: 'next floor', act: 'up', hi: true };
  const it = Game.itemAt(p.x, p.y);
  if (it && it.part) return { t: 'TAKE', s: 'inspect part', act: 'item', hi: true };
  for (const [a, b] of DIRS) {
    const o = Game.botAt(p.x + a, p.y + b);
    if (o && o.disabled && VIS[idx(o.x, o.y)])
      return { t: 'GUT', s: 'pull parts', act: 'gut', b: o, hi: true };
  }
  for (const [a, b] of DIRS) {
    const k = Game.machAt(p.x + a, p.y + b);
    if (k && k.type !== 'cap' && k.type !== 'lamp')
      return { t: 'USE', s: machLabel(k), act: 'mach', k, hi: true };
  }
  return { t: 'WAIT', s: 'hold: rest', act: 'wait' };
}

/**
 * Short player-facing name for a machine type.
 * @param {Machine} k the machine
 * @returns {string} for example 'repair bay'; 'use' for unknown types
 */
function machLabel(k) {
  return (
    {
      terminal: 'terminal',
      fab: 'fabricator',
      repair: 'repair bay',
      scrap: 'recycler',
      coolant: 'coolant',
      npc: 'talk',
      lectern: 'root console',
    }[k.type] || 'use'
  );
}

/** Performs what hubInfo says: wait a turn, or open the lift prompt, gut sheet, item or machine. */
function hubAction() {
  if (!G || G.over || sheetOpen()) return;
  const h = hubInfo();
  haptic(6);
  if (h.act === 'wait') {
    Game.playerWait();
    refreshNow();
  } else if (h.act === 'up') openAscendConfirm();
  else if (h.act === 'gut') openGut(h.b);
  else if (h.act === 'item') openItem(Game.itemAt(player().x, player().y));
  else if (h.act === 'mach') openMachine(h.k);
}

/**
 * Long press on the hub: rests up to 50 turns until something disturbs the player. Refused with
 * enemies in view.
 */
function longRest() {
  if (!G || sheetOpen()) return;
  haptic(16);
  if (targetsInView().length) {
    toast('You cannot rest with enemies in sight');
    return;
  }
  const n = Game.restUntilDisturbed(50);
  toast('Rested for ' + n + ' turn' + (n === 1 ? '' : 's'));
  refreshNow();
}

// ---- Dial display ----

/**
 * Relabels the eight wedges and the hub from the map around the player. Each wedge gets a style
 * class by what is there: robot (foe, ally, civil bystander, or gut for an offline one, with a
 * sprite and hit percent for foes), machine letter, blocked, unexplored, wall, lift, known trap,
 * item glyph (a diamond for scrap, else the slot glyph), door, or plain open floor.
 */
function drawHelm() {
  const p = player();
  const vis = VIS;
  for (let i = 0; i < 8; i++) {
    const [dx, dy] = DIRS[i];
    const x = p.x + dx,
      y = p.y + dy;
    const ii = idx(x, y);
    let cls = 'open',
      txt = '',
      pct = '';
    const known = inb(x, y) && G.map.ex[ii];
    const b = Game.botAt(x, y);
    const k = Game.machAt(x, y);
    const t = tile(x, y);
    // Hit percent on a foe wedge: melee weapon if one is on, else mean of ranged weapons ready.
    let spr = '';
    if (b && vis[ii]) {
      spr = canvasURL(botSprite(b, null, false));
      if (b.disabled) {
        cls = 'gut';
        pct = 'GUT';
      } else if (b.fac === 'ally') cls = 'ally';
      else if (Game.hostile(b, p)) {
        cls = 'foe';
        const mel = p.parts.find(q => q.kind === 'weapon' && q.on && q.wclass === 'melee');
        if (mel) pct = Game.hitCalc(p, b, mel, {}).pct + '%';
        else {
          const s = solutionFor(b);
          if (s.ready.length) pct = s.best + '%';
        }
      } else cls = 'civ';
    } else if (k && known) {
      if (k.type === 'cap') {
        cls = 'block';
        txt = '!';
      } else if (k.type === 'lamp') {
        cls = 'block';
        txt = '*';
      } else {
        cls = 'mach';
        txt = {
          terminal: 'T',
          fab: 'F',
          repair: 'R',
          scrap: 'S',
          coolant: 'V',
          npc: '?',
          lectern: '#',
        }[k.type];
      }
    } else if (!known) {
      cls = 'unknown';
    } else if (t === T.VAULT) {
      cls = 'block';
      txt = '#';
    } else if (!Game.passable(t)) {
      cls = 'wall';
    } else if (t === T.UP) {
      cls = 'up';
      txt = '▲';
    } else if (G.map.traps.some(q => q.seen && q.x === x && q.y === y)) {
      cls = 'trap';
      txt = 'x';
    } else if (Game.itemAt(x, y)) {
      const it = Game.itemAt(x, y);
      cls = 'item';
      txt = it.scrap ? '◆' : KIND_INFO[it.part.kind].glyph;
    } else if (t === T.DOOR) cls = 'door';
    const g = $('wg' + i);
    const active = g.classList.contains('active');
    g.setAttribute('class', 'wg w-' + cls + (active ? ' active' : ''));
    $('wl' + i).textContent = txt;
    const wi = $('wi' + i);
    if (spr) {
      wi.setAttribute('href', spr);
      wi.style.display = '';
    } else if (wi.style.display !== 'none') {
      wi.removeAttribute('href');
      wi.style.display = 'none';
    }
    $('wp' + i).textContent = pct;
  }
  const h = hubInfo();
  $('hubt').textContent = h.t;
  $('hubs').textContent = h.s;
  $('hubg').setAttribute('class', h.hi ? 'hub-a' : '');
}
