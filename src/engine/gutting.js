/**
 * Disabling robots and gutting them: the non-lethal "Disable" fire mode and what the player can do
 * to a robot left offline.
 *
 * Entry points: `disableBot` (called from `damageBot` in combat.js when a killing blow lands in
 * Disable mode), `rebootBot` (called from `botAct` in ai.js once the timer runs out), and the
 * player actions `gutPart`, `gutRisk`, `gutTime`, `finishBot` and `shovePast`, which the gut
 * sheet (src/ui/sheets/gut.js) and map input call through `Game`.
 *
 * Rules to know before editing: a disabled robot stays in `G.bots` and on its tile with
 * `disabled = true` and 1 core. `hostile()` treats disabled robots as non-hostile and
 * `shootAt` shoots past them. A disabled robot reboots at `rebootAt` only if it still has a
 * power-slot part, so gutting its power part keeps it down for good. Time is in clock units,
 * 100 to a normal turn.
 */

// ---- Disabling and rebooting ----

/**
 * Knock a robot offline instead of killing it. Sets its core to 1, clears its hunting state, and
 * schedules a reboot 70 to 100 turns later. Costs a little Exposure and shows a one-time hint.
 * @param {Bot} b the robot whose core just hit zero in Disable fire mode
 */
function disableBot(b) {
  b.core = 1;
  b.disabled = true;
  b.stun = 0;
  b.aware = 0;
  b.hunter = 0;
  b.last = null;
  b.path = null;
  // rebootAt is a clock value: 70 to 100 turns of 100 units each.
  b.rebootAt = G.clock + rint(70, 100) * 100;
  G.stats.disabled = (G.stats.disabled || 0) + 1;
  addScr(0.4);
  log(
    'DISABLED: ' + b.name + b.tag + '. Walk into it to gut it. It reboots if left alone.',
    'good'
  );
  fx({ k: 'ring', x: b.x, y: b.y, c: '#7fd6ff' });
  fx({ k: 'num', x: b.x, y: b.y, txt: 'OFFLINE', c: '#7fd6ff' });
  hint(
    'disabled',
    'Disabled. Walk into it, or tap it, to pull out the parts you want. Take its power part and it never gets back up.'
  );
}

/**
 * Bring a disabled robot back online with 20% of its core. If the player can see it, it starts
 * alert and heads for where the player is now. Called from `botAct` when `G.clock` passes
 * `rebootAt` and the robot still has a power part.
 * @param {Bot} b the disabled robot that reboots
 */
function rebootBot(b) {
  b.disabled = false;
  b.core = Math.max(1, Math.round(b.coreMax * 0.2));
  b.ready = G.clock + 100;
  const seen = VIS[idx(b.x, b.y)];
  if (seen) {
    b.aware = 20;
    b.last = [player().x, player().y];
    log(b.name + b.tag + ' reboots.', 'warn');
    fx({ k: 'num', x: b.x, y: b.y, txt: 'REBOOT', c: '#ffcf5a' });
  }
}

// ---- Gutting ----

/**
 * Chance that a part is damaged while being pulled out of a disabled robot. Starts at 20% and
 * drops by 25 percentage points per point of the player's salvage skill, with a floor of 5%.
 * @returns {number} probability from 0.05 to 0.2
 */
function gutRisk() {
  return clamp(0.2 - (player().st.salvage || 0) * 0.25, 0.05, 0.2);
}

/**
 * Time it takes to pull out one part: 60 clock units plus 10 per part tier.
 * @param {Part} part the part being removed
 * @returns {number} clock units
 */
function gutTime(part) {
  return 60 + (part.tier || 1) * 10;
}

/**
 * Pull a part out of a disabled robot and give it to the player (bag if there is room, otherwise
 * the floor). The part comes out switched on, not overclocked, and no longer marked `stolen`. With
 * probability `gutRisk()` it loses half its integrity on the way out. Advances the clock by
 * `gutTime(part)`.
 * @param {Bot} b the disabled robot being gutted
 * @param {Part} part one of `b.parts`
 * @returns {{snapped: boolean, where: 'bag'|'floor'} | null} what happened, or null if the robot
 *   is not disabled, the part cannot be taken (`nodrop`) or the robot does not hold it
 */
function gutPart(b, part) {
  if (!b.disabled || part.nodrop) return null;
  const i = b.parts.indexOf(part);
  if (i < 0) return null;
  b.parts.splice(i, 1);
  derive(b);
  part.on = true;
  part.over = false;
  delete part.stolen;
  const snapped = R() < gutRisk();
  if (snapped) part.integ = Math.max(1, Math.round(part.integ * 0.5));
  const where = givePart(part);
  G.stats.gutted = (G.stats.gutted || 0) + 1;
  log(
    'Pulled ' +
      partName(part) +
      ' from ' +
      b.name +
      b.tag +
      (snapped ? ', damaging it on the way out.' : '.'),
    snapped ? 'warn' : 'good'
  );
  fx({ k: 'sfx', s: 'attach' });
  fx({ k: 'spark', x: b.x, y: b.y, c: '#ffcf5a', n: 6 });
  const p = player();
  derive(p);
  p.moved = false;
  advance(gutTime(part));
  return { snapped, where };
}

/**
 * Destroy a disabled robot for good. Goes through `killBot`, so it drops salvage and counts as a
 * kill by the player. Takes 60 clock units.
 * @param {Bot} b the disabled robot to finish
 * @returns {boolean} false if the robot is not disabled
 */
function finishBot(b) {
  if (!b.disabled) return false;
  player().moved = false;
  killBot(b, player(), 'IM');
  advance(60);
  return true;
}

/**
 * Swap places with an adjacent disabled robot, so it no longer blocks a corridor. Updates the
 * occupancy map by hand and costs one normal move.
 * @param {Bot} b the disabled robot to step past
 * @returns {boolean} false if it is not disabled or not adjacent
 */
function shovePast(b) {
  if (!b.disabled) return false;
  const p = player();
  if (cheb(p.x, p.y, b.x, b.y) !== 1) return false;
  const px = p.x,
    py = p.y,
    bx = b.x,
    by = b.y;
  OCC.delete(idx(px, py));
  OCC.delete(idx(bx, by));
  p.x = bx;
  p.y = by;
  b.x = px;
  b.y = py;
  OCC.set(idx(bx, by), p);
  OCC.set(idx(px, py), b);
  p.moved = true;
  advance(p.st.moveTime);
  return true;
}
