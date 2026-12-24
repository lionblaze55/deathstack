/**
 * Target selection and the fire controls: which hostile is locked, the weapon chips, the hex fire
 * button (internal id `seal`), called-shot aim, lethal/disable mode, and the fire action itself.
 *
 * Entry points: `targetsInView`, `currentLock`, `validateLock`, `solutionFor` (hit-chance plan
 * for a target), `cycleTarget`, `drawChips`, `drawSeal`, `pressFire`. State lives in `V.lock`
 * (locked robot id), `V.lockTile` (locked empty tile as [x, y]), `G.aim` (called-shot part) and
 * `G.fireMode` ('kill' or 'disable'); the last two are saved with the run.
 *
 * Works with: hud.js (refreshNow calls validateLock, drawChips, drawSeal), controls.js
 * (bindSeal wires the fire button gestures), map-input.js (tapping a robot locks it), and the
 * engine's volleyPlan, hitCalc and fireVolley.
 * Rule: V.lock and V.lockTile are mutually exclusive; set one and clear the other.
 */

// ---- Lock management ----

/**
 * Lists hostile robots the player can currently see.
 * @returns {Bot[]} hostiles in line of sight, nearest first (king-move distance)
 */
function targetsInView() {
  const p = player();
  const list = G.bots.filter(b => !b.isP && VIS[idx(b.x, b.y)] && Game.hostile(b, p));
  list.sort((a, b) => cheb(a.x, a.y, p.x, p.y) - cheb(b.x, b.y, p.x, p.y));
  return list;
}

/**
 * Looks up the robot behind V.lock.
 * @returns {Bot|null} the locked robot, or null if none is locked or it no longer exists
 */
function currentLock() {
  if (V.lock == null) return null;
  return G.bots.find(b => b.id === V.lock) || null;
}

/**
 * Keeps the lock sane after every state change: drops a lock on a robot that left view or died,
 * drops a tile lock whose tile is no longer visible, and (with CFG.autolock) locks the nearest
 * hostile when nothing is locked.
 */
function validateLock() {
  const b = currentLock();
  if (b && !VIS[idx(b.x, b.y)]) V.lock = null;
  if (V.lock != null && !currentLock()) V.lock = null;
  if (V.lock == null && !V.lockTile && CFG.autolock) {
    const t = targetsInView();
    if (t.length) {
      V.lock = t[0].id;
    }
  }
  if (V.lockTile && !VIS[idx(V.lockTile[0], V.lockTile[1])]) V.lockTile = null;
}

/**
 * Works out what firing at a robot would do: the engine's volley plan plus a hit chance per weapon.
 * @param {Bot} b the target
 * @returns {{plan: object, rows: {w: Part, can: boolean, why: string, hit: {pct: number}}[],
 *   best: number, ready: object[]}} plan is Game.volleyPlan; rows has one entry per ranged weapon
 *   (why is the engine's reason it cannot fire, '' if it can; hit.pct is its hit chance in
 *   percent); ready is the subset of rows with can true; best is the mean hit.pct over ready,
 *   or 0 if none
 */
function solutionFor(b) {
  const plan = Game.volleyPlan(b.x, b.y);
  const p = player();
  const rows = plan.list.map(l => ({
    w: l.w,
    can: l.can,
    why: l.why,
    hit: Game.hitCalc(p, b, l.w, { recoil: plan.recoil, aim: G.aim }),
  }));
  const ready = rows.filter(r => r.can);
  const best = ready.length
    ? Math.round(ready.reduce((s, r) => s + r.hit.pct, 0) / ready.length)
    : 0;
  return { plan, rows, best, ready };
}

/**
 * Moves the lock to the next or previous visible hostile (nearest-first order, wrapping), clears
 * any tile lock, and plays the lock sound. Toasts if there is nothing to target.
 * @param {number} dir 1 for next, -1 for previous
 */
function cycleTarget(dir) {
  const t = targetsInView();
  if (!t.length) {
    toast('No hostile robots in sight');
    return;
  }
  const i = t.findIndex(b => b.id === V.lock);
  V.lock = t[(i + dir + t.length) % t.length].id;
  V.lockTile = null;
  sfx('lock');
  haptic(6);
  refreshNow();
}

/** Previous-target button next to the fire button. */
ACT.tprev = () => cycleTarget(-1);

/** Next-target button next to the fire button. */
ACT.tnext = () => cycleTarget(1);

// ---- Called shots ----

/** Cycle order for G.aim: 'any' (no call), 'core', or a body slot the shots favour. */
const AIMS = ['any', 'core', 'head', 'torso', 'arms', 'legs'];

/** Button labels for each G.aim value. */
const AIM_NAMES = {
  any: 'AIM:ANY',
  core: 'AIM:CORE',
  head: 'AIM:HEAD',
  torso: 'AIM:TORSO',
  arms: 'AIM:ARMS',
  legs: 'AIM:LEGS',
};

/** AIM button: cycles G.aim through AIMS, with a one-time explanation of called shots. */
ACT.aim = () => {
  // Skip body slots the locked robot has nothing left in: there is nothing there to shoot off.
  const lock = currentLock();
  do G.aim = AIMS[(AIMS.indexOf(G.aim) + 1) % AIMS.length];
  while (lock && SLOT_INFO[G.aim] && !lock.parts.some(q => q.slot === G.aim));
  if (G.aim !== 'any')
    hintOnce(
      'aim',
      'Called shot: -15 to hit, but your shots favor that part of the body. Arms to disarm a robot, legs to strand it, head to blind it or throw a Bloodhound off your trail.'
    );
  refreshNow();
};

// ---- Weapon chips and fire mode ----

/**
 * Rebuilds the `#chips` strip: the LETHAL/DISABLE mode chip, then one chip per attached weapon
 * (name, hit chance against the lock, range/energy/scrap/heat summary, integrity bar).
 * The hit-chance field shows a percent, OFF for a switched-off weapon, `--` for melee out of
 * reach, or FAR / NRG / SCR when the weapon cannot fire (out of range, low energy, low scrap).
 */
function drawChips() {
  const p = player();
  const lock = currentLock();
  const ws = p.parts.filter(q => q.kind === 'weapon');
  const sol = lock ? solutionFor(lock) : null;
  const dis = G.fireMode === 'disable';
  // The mode chip shows DISABLE with its -8 to-hit penalty when disable mode is on.
  const modeChip = `<button class="chip mode${dis ? ' dis' : ''}" data-a="fireMode" aria-pressed="${dis}"><span class="n">${dis ? 'DISABLE' : 'LETHAL'}</span><span class="p">${dis ? '-8' : ''}</span><span class="s">${dis ? 'no kills' : 'tap to disable'}</span></button>`;
  if (!ws.length) {
    $('chips').innerHTML =
      modeChip + '<div class="chip-empty">No arms attached. Salvage a weapon from the floor.</div>';
    return;
  }
  $('chips').innerHTML =
    modeChip +
    ws
      .map(w => {
        // sub line: melee shows 'melee'; ranged shows r=range e=energy s=scrap h=heat per volley.
        let pct = '',
          blocked = false,
          sub =
            w.wclass === 'melee'
              ? 'melee'
              : 'r' + w.range + ' e' + w.e + (w.m ? ' s' + w.m : '') + ' h' + w.h;
        if (!w.on) pct = 'OFF';
        else if (lock) {
          if (w.wclass === 'melee') {
            if (cheb(p.x, p.y, lock.x, lock.y) === 1)
              pct = Game.hitCalc(p, lock, w, { aim: G.aim }).pct + '%';
            else pct = '--';
          } else {
            const r = sol.rows.find(x => x.w === w);
            if (r && r.can) pct = r.hit.pct + '%';
            else {
              pct =
                r && r.why === 'out of range' ? 'FAR' : r && r.why === 'low energy' ? 'NRG' : 'SCR';
              blocked = true;
            }
          }
        }
        const f = w.integ / w.max;
        return `<button class="chip${w.on ? '' : ' off'}${blocked ? ' block' : ''}" data-a="chip:${w.uid}" aria-pressed="${w.on}"><span class="n" style="color:${w.on ? DMG_INFO[w.dt].color : ''}">${esc(w.name)}</span><span class="p">${pct}</span><span class="s">${w.over ? 'OC ' : ''}${sub}</span><span class="ib" style="width:${Math.round(f * 100)}%;background:${intColor(f)}"></span></button>`;
      })
      .join('');
}

/** Mode chip (or the X key): toggles G.fireMode between 'kill' and 'disable'. */
ACT.fireMode = () => {
  G.fireMode = G.fireMode === 'disable' ? 'kill' : 'disable';
  if (G.fireMode === 'disable')
    hintOnce(
      'firemode',
      'Disable mode: -8 to hit. Your shots leave a robot offline instead of destroying it, so you can walk up and pull out the parts you want, undamaged.'
    );
  haptic(8);
  refreshNow();
};

/** Weapon chip: switches that weapon (by part uid) on or off. */
ACT.chip = uid => {
  const w = player().parts.find(q => q.uid == uid);
  if (w) {
    Game.togglePart(w);
    sfx('toggle');
    haptic(6);
    refreshNow();
  }
};

// ---- Fire button ----

/**
 * Updates the hex fire button text from the current lock: mean hit chance and number of arms that
 * would fire, a melee STRIKE if adjacent with no ranged shot, NO SHOT, AIM for a tile lock, or SCAN
 * with no target. Also toggles the `none` and `dis` styles and refreshes the AIM button label.
 */
function drawSeal() {
  const seal = $('seal');
  const lock = currentLock();
  let big = 'SCAN',
    sub = 'NO TARGET',
    sm = '';
  let none = true;
  if (lock) {
    const sol = solutionFor(lock);
    const p = player();
    const adj = cheb(p.x, p.y, lock.x, lock.y) === 1;
    const mel = p.parts.find(q => q.kind === 'weapon' && q.on && q.wclass === 'melee');
    if (sol.ready.length) {
      big = sol.best + '%';
      sub =
        (G.fireMode === 'disable' ? 'DISABLE ' : 'FIRE ') +
        sol.ready.length +
        (sol.ready.length > 1 ? ' ARMS' : ' ARM');
      none = false;
    } else if (adj && mel) {
      big = Game.hitCalc(p, lock, mel, { aim: G.aim }).pct + '%';
      sub = G.fireMode === 'disable' ? 'DISABLE' : 'STRIKE';
      none = false;
    } else {
      big = 'X';
      sub = 'NO SHOT';
    }
    sm = lock.name;
  } else if (V.lockTile) {
    big = 'AIM';
    sub = 'FIRE AT TILE';
    none = false;
  }
  seal.classList.toggle('none', none);
  seal.classList.toggle('dis', G.fireMode === 'disable');
  seal.querySelector('.seal-t').innerHTML =
    `<b class="${/%$/.test(big) ? '' : 'word'}">${esc(big)}</b><span>${esc(sub)}</span>${sm ? `<small>${esc(sm)}</small>` : ''}`;
  $('aimbtn').textContent = AIM_NAMES[G.aim];
  $('aimbtn').classList.toggle('on', G.aim !== 'any');
}

/**
 * Fire button press (also F key and Enter on the button). With a lock: fires the ready weapons,
 * or melees if the target is adjacent and no ranged weapon can fire, else explains why not. With
 * a tile lock: fires at that tile. With no lock: locks the nearest hostile instead of firing.
 */
function pressFire() {
  if (sheetOpen() || G.over) return;
  stopAuto();
  const p = player();
  const lock = currentLock();
  if (lock) {
    const plan = Game.volleyPlan(lock.x, lock.y);
    if (!plan.ready.length && cheb(p.x, p.y, lock.x, lock.y) === 1) {
      Game.attackBot(lock);
      haptic(12);
      refreshNow();
      return;
    }
    if (plan.ready.length) {
      // Warn at heat 180: parts start burning at 150 and the core at 220 (see ACT.hudInfo).
      if (p.heat >= 180)
        hintOnce('heatfire', 'Firing at this heat will damage your parts. Wait or vent first.');
      if (Game.fireVolley(lock.x, lock.y)) haptic(14);
    } else toast('No shot: check range, energy, scrap or your active arms');
  } else if (V.lockTile) {
    if (Game.fireVolley(V.lockTile[0], V.lockTile[1])) haptic(14);
  } else {
    const t = targetsInView();
    if (t.length) {
      V.lock = t[0].id;
      haptic(6);
    } else toast('Nothing in sight. Tap a tile on the map to aim at it.');
  }
  refreshNow();
}
