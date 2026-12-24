/**
 * The player's non-combat-resolution actions: moving, bumping, waiting, resting, traps, and
 * managing parts (attach, store, detach, drop, toggle, overclock) and the drone bay.
 *
 * Entry points (all re-exported through `Game` in api.js and called by the UI): `playerMove`,
 * `attackBot`, `playerWait`, `restUntilDisturbed`, `attachPart`, `storePart`, `detachPart`,
 * `dropPart`, `togglePart`, `overclock`, `deployDrone`. `triggerTrap` is internal to movement.
 *
 * Works closely with time.js (`advance` spends the time each action costs), volley.js (the
 * attack the bump falls through to), combat.js (`explode`), exposure.js, stats.js (`derive` after
 * any change to the rig) and populate.js (`openAround`, `dropNear`).
 *
 * Rules to know before editing: an action that takes game time must call `advance(cost)` exactly
 * once, last, because `advance` runs the robots and ends with `Hook.change`. Actions that only
 * flip a flag (`togglePart`, `overclock`) take no time and call `Hook.change` themselves. Part
 * lists are `p.parts` (the RIG tab, called `rack` in some saves and code) and `p.inv` (bag).
 * Time costs are in clock units, 100 to a normal turn.
 */

/**
 * True when footstep sounds should play. Reads the user setting `CFG.steps` from the UI, and
 * treats a missing `CFG` (the headless Node engine, which has no UI) as on.
 * @returns {boolean} whether to emit step sound effects
 */
const STEP_ON = () => typeof CFG === 'undefined' || CFG.steps;

// ---- Movement and bumping ----

/**
 * Try to move the player one tile, or act on whatever is in the way. Handles in order: a
 * disabled robot (opens the gut sheet through `Hook.gut`, no move), allies and calm civilians
 * (swap places), hostile robots (attack via `attackBot`), machines (open through `Hook.machine`,
 * Plasma Tanks block), vault doors, then ordinary floor. A real step charges movement energy and
 * heat, picks up scrap on the tile, springs traps, and advances the clock.
 * @param {number} dx tile offset in x, -1, 0 or 1
 * @param {number} dy tile offset in y, -1, 0 or 1
 * @returns {boolean} true if time passed (moved, swapped or attacked); false if nothing happened
 */
function playerMove(dx, dy) {
  if (G.over || G.ending) return false;
  const p = player();
  const nx = p.x + dx,
    ny = p.y + dy;
  if (!inb(nx, ny)) return false;
  const o = botAt(nx, ny);
  if (o && o.disabled) {
    Hook.gut(o);
    return false;
  }
  if (o) {
    if (o.fac === 'ally' || (o.fac === 'civil' && !o.ang)) {
      /* Allies and bystanders shuffle past you. */
      // moveBot clears the old OCC entry and sets the new one; the explicit OCC.set calls then
      // put the other bot on the player's old tile and the player on the new tile.
      moveBot(o, p.x, p.y);
      OCC.set(idx(p.x, p.y), o);
      OCC.set(idx(nx, ny), p);
      p.x = nx;
      p.y = ny;
      p.moved = true;
      advance(p.st.moveTime);
      return true;
    }
    return attackBot(o);
  }
  const k = machAt(nx, ny);
  if (k) {
    if (k.type === 'cap') {
      log('A Plasma Tank blocks the way. It will explode if damaged.', 'sys');
      Hook.toast('Plasma Tank: explodes if shot');
      return false;
    }
    Hook.machine(k);
    return false;
  }
  const t = tile(nx, ny);
  if (t === T.VAULT) {
    log('Vault door. Unlock it from a terminal, or blast it open.', 'sys');
    Hook.toast('Vault: unlock at a terminal, or use explosives');
    return false;
  }
  if (!passable(t)) return false;
  /* Move */
  // Remember whether the player could pay the step's energy, to slow the move if not.
  const lowE = p.st.moveE > p.energy;
  moveBot(p, nx, ny);
  p.moved = true;
  if (STEP_ON())
    fx({
      k: 'sfx',
      s:
        p.st.ptype === 'treads'
          ? 'stepTreads'
          : p.st.ptype === 'hover' || p.st.ptype === 'flight'
            ? 'stepHover'
            : 'step',
    });
  p.energy = Math.max(0, p.energy - p.st.moveE);
  p.heat += p.st.moveH;
  // Walk-over pickup: scrap (`scrap`) is taken up to the scrap cap; parts only show a hint.
  const it = itemAt(nx, ny);
  if (it && it.scrap) {
    const room = p.st.scrapCap - p.scrap;
    const got = Math.min(room, it.scrap);
    p.scrap += got;
    fx({ k: 'num', x: nx, y: ny, txt: '+' + got, c: '#9fd98b' });
    if (got >= it.scrap) G.map.items.splice(G.map.items.indexOf(it), 1);
    else it.scrap -= got;
    fx({ k: 'sfx', s: 'scrap' });
  } else if (it && it.part) {
    hint(
      'firstItem',
      'You are standing on a part. Tap the center of the dial to inspect it, then Attach or Store it.'
    );
  }
  const tr = G.map.traps.find(q => q.x === nx && q.y === ny);
  if (tr) triggerTrap(tr);
  if (tile(nx, ny) === T.UP)
    hint(
      'lift',
      'This is the lift. Tap the center of the dial to go up. There is no way back down.'
    );
  // A step with too little energy for the drive takes 50% longer.
  advance(lowE ? p.st.moveTime * 1.5 : p.st.moveTime);
  return true;
}

// ---- Traps ----

/**
 * Spring a floor trap the player just stepped on, and remove it from the map. Trap kinds are
 * `alarm` (big Exposure gain and alerts robots within 14 tiles), `blast` (small explosion at the
 * trap), `em` (drains 25 energy and adds 15 corruption), and `lien` (spawns three Leech robots,
 * the `lien` robot id, around the trap). The trap list is `G.map.traps`.
 * @param {{x: number, y: number, kind: string, seen: boolean}} tr the trap being sprung
 */
function triggerTrap(tr) {
  const p = player();
  G.map.traps.splice(G.map.traps.indexOf(tr), 1);
  log('TRAP: ' + tr.kind + '!', 'bad');
  fx({ k: 'sfx', s: 'alarm' });
  if (tr.kind === 'alarm') {
    addScr(14);
    rouseAround(p, 14);
  } else if (tr.kind === 'blast') explode(tr.x, tr.y, 1, 12 + G.depth * 4, null, null);
  else if (tr.kind === 'em') {
    p.energy = Math.max(0, p.energy - 25);
    p.corrupt = clamp(p.corrupt + 15, 0, 100);
    fx({ k: 'ring', x: p.x, y: p.y, c: '#6fb6ff' });
  } else if (tr.kind === 'lien') {
    openAround(tr.x, tr.y, 3, 2).forEach(s => {
      const b = spawnBot('lien', s[0], s[1]);
      b.aware = 40;
    });
  }
}

// ---- Attacking, waiting and resting ----

/**
 * The player attacks a robot by bumping it or pressing the fire button on a lock. If any melee
 * weapon is switched on, the player always strikes in melee (and gains a little Exposure).
 * Otherwise a ranged volley fires if any weapon can, and if none can the player rams.
 * @param {Bot} o the robot being attacked
 * @returns {boolean} true (an attack always takes time), or the volley result when a volley fires
 */
function attackBot(o) {
  const p = player();
  const mel = p.parts.some(q => q.kind === 'weapon' && q.on && q.wclass === 'melee');
  if (mel) {
    meleeAttack(p, o);
    addScr(0.3);
    p.moved = false;
    if (!G.over) advance(100);
    return true;
  }
  const plan = volleyPlan(o.x, o.y);
  if (plan.ready.length) return fireVolley(o.x, o.y);
  meleeAttack(p, o);
  p.moved = false;
  if (!G.over) advance(100);
  return true;
}

/**
 * Pass one turn (100 clock units) without doing anything, letting energy, heat and repair tick.
 * @param {number} [n] unused; callers pass nothing and the wait is always one turn
 */
function playerWait(n) {
  if (G.over) return;
  const p = player();
  p.moved = false;
  advance(100);
}

/**
 * Wait turn after turn until something interrupts. Stops when the run ends, a hostile robot is
 * in view, the player loses core or a part, or (for rests of 50 turns or fewer) heat is gone and
 * energy is full.
 * @param {number} maxTurns most turns to wait
 * @returns {number} how many turns were actually waited
 */
function restUntilDisturbed(maxTurns) {
  const p = player();
  let n = 0;
  const startCore = p.core,
    startParts = p.parts.length;
  while (n < maxTurns) {
    if (G.over || G.ending) break;
    if (G.bots.some(b => !b.isP && VIS[idx(b.x, b.y)] && hostile(b, p))) break;
    playerWait();
    n++;
    if (p.core < startCore || p.parts.length < startParts) break;
    if (p.heat <= 0 && p.energy >= p.st.eCap && maxTurns <= 50) break;
  }
  return n;
}

// ---- Managing parts ----

/**
 * Attach a part from the bag or the floor to the player's rig. If the part's slot is full, the
 * caller must name a part to replace; otherwise `{need: 'replace'}` comes back and nothing
 * changes. The replaced part goes to the bag if there is room, else onto the floor. Takes 60
 * clock units.
 * @param {Part} part the part to attach (from `p.inv` or lying in `G.map.items`)
 * @param {number} [replaceUid] `uid` of the attached part to swap out when the slot is full
 * @returns {{ok: true} | {need: 'replace'}} result of the attempt
 */
function attachPart(part, replaceUid) {
  const p = player();
  const cap = p.slots[part.slot];
  const used = slotUse(p, part.slot);
  if (used >= cap) {
    if (!replaceUid) return { need: 'replace' };
    const old = p.parts.find(q => q.uid === replaceUid);
    if (!old) return { need: 'replace' };
    p.parts.splice(p.parts.indexOf(old), 1);
    // If the new part is itself in the bag, taking it out frees one bag slot for the old one.
    if (p.inv.length < p.st.inv + (p.inv.includes(part) ? 1 : 0)) p.inv.push(old);
    else {
      dropNear(p.x, p.y, { part: old });
      log(partName(old) + ' dropped.', 'sys');
    }
    log('Detached ' + partName(old) + '.', 'sys');
  }
  const i = p.inv.indexOf(part);
  if (i >= 0) p.inv.splice(i, 1);
  const f = G.map.items.findIndex(it => it.part === part);
  if (f >= 0) G.map.items.splice(f, 1);
  p.parts.push(part);
  part.on = true;
  derive(p);
  log('Attached ' + partName(part) + '.', 'good');
  fx({ k: 'sfx', s: 'attach' });
  p.moved = false;
  G.stats.attached++;
  advance(60);
  return { ok: true };
}

/**
 * Pick up a part from the floor into the bag. Takes 40 clock units.
 * @param {Part} part the part lying on the player's tile
 * @returns {boolean} false if the bag is full, otherwise true
 */
function storePart(part) {
  const p = player();
  if (p.inv.length >= p.st.inv) return false;
  const f = G.map.items.findIndex(it => it.part === part);
  if (f >= 0) G.map.items.splice(f, 1);
  p.inv.push(part);
  derive(p);
  log('Stored ' + partName(part) + '.', 'sys');
  fx({ k: 'sfx', s: 'pickup' });
  advance(40);
  return true;
}

/**
 * Remove an attached part from the rig. It goes to the bag, or onto the floor if the bag is
 * full. Takes 40 clock units.
 * @param {Part} part the attached part
 * @returns {boolean} false if the part is not attached
 */
function detachPart(part) {
  const p = player();
  const i = p.parts.indexOf(part);
  if (i < 0) return false;
  p.parts.splice(i, 1);
  if (p.inv.length < p.st.inv) p.inv.push(part);
  else dropNear(p.x, p.y, { part });
  derive(p);
  advance(40);
  return true;
}

/**
 * Throw a part away onto the floor near the player, from either the bag or the rig. Takes 20
 * clock units.
 * @param {Part} part a part in `p.inv` or `p.parts`
 * @returns {boolean} false if the player has no such part
 */
function dropPart(part) {
  const p = player();
  let i = p.inv.indexOf(part);
  if (i >= 0) p.inv.splice(i, 1);
  else {
    i = p.parts.indexOf(part);
    if (i >= 0) p.parts.splice(i, 1);
    else return false;
  }
  dropNear(p.x, p.y, { part });
  derive(p);
  advance(20);
  return true;
}

/**
 * Switch an attached part on or off from the RIG tab. Free (no game time); off parts add no
 * stats and no upkeep, which is how the player sheds energy and heat.
 * @param {Part} part the attached part to flip
 */
function togglePart(part) {
  part.on = !part.on;
  derive(player());
  Hook.change();
}

/**
 * Switch overclock on or off for a part. Overclocked parts perform better but run hotter (see
 * `derive` in stats.js and the heat math in volley.js). Free (no game time).
 * @param {Part} part the attached part to flip
 */
function overclock(part) {
  part.over = !part.over;
  derive(player());
  Hook.change();
}

// ---- Drone bay ----

/**
 * Launch a Merc Drone (robot id `retainer`) as an ally next to the player. Needs a drone bay
 * part (`st.droneBay`), works once per level (tracked in `G.flags.droneDepth`), and needs a
 * free tile within 3 tiles. Takes 50 clock units.
 * @returns {boolean} true if a drone was deployed
 */
function deployDrone() {
  const p = player();
  if (!p.st.droneBay) return false;
  if (G.flags.droneDepth === G.depth) {
    Hook.toast('Drone bay already used on this floor');
    return false;
  }
  const s = openAround(p.x, p.y, 1, 3)[0];
  if (!s) return false;
  G.flags.droneDepth = G.depth;
  spawnBot('retainer', s[0], s[1], { fac: 'ally', ai: 'ally' });
  log('Merc drone deployed.', 'good');
  advance(50);
  return true;
}
