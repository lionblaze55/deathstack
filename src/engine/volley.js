/**
 * The player's attacks: planning and firing a volley of all switched-on ranged weapons, and the
 * melee strike used by both the player and robots.
 *
 * Entry points: `volleyPlan` (read-only preview used by the targeting UI to show hit chances and
 * costs), `fireVolley` (spends resources, shoots, and advances the clock), `meleeAttack`, and
 * `activeWeapons`. Bots fire through `botFire` in ai.js instead, which calls `shootAt` and
 * `meleeAttack` directly. `attackBot` in actions.js picks between a volley and melee.
 *
 * Works closely with combat.js (`shootAt`, `hitCalc`, `damageBot`), time.js (`advance`) and
 * exposure.js (`addScr`).
 *
 * Rules to know before editing: `volleyPlan` and `fireVolley` must agree on costs, because the
 * UI shows the plan and the player pays what it says. Time is in clock units, where 100 is one
 * world tick (one normal turn). `fxDelay` staggers the visual
 * effects of consecutive shots and must be reset to 0 before a new volley.
 */

// ---- Weapon selection ----

/**
 * List a robot's weapons that are switched on.
 * @param {Bot} b the robot whose rig is searched
 * @returns {Part[]} weapons with `on` set, melee weapons included
 */
function activeWeapons(b) {
  return b.parts.filter(p => p.kind === 'weapon' && p.on);
}

// ---- Volley planning and firing ----

/**
 * Work out what firing every active ranged weapon at a tile would cost and do, without changing
 * anything. Weapons are tried in rig order and each one that is in range and affordable
 * reserves its energy and scrap, so later weapons can fail on "low energy" or "low scrap".
 * Melee weapons are skipped.
 * @param {number} tx target tile x
 * @param {number} ty target tile y
 * @param {object} [opts] unused
 * @returns {{list: object[], ready: object[], recoil: number, heat: number, time: number,
 *   eTotal: number, mTotal: number}} `list` has one row per ranged weapon
 *   (`{w, inRange, can, eCost, mCost, why}`, `why` is the failure reason or ''); `ready` is the
 *   rows that will fire; `recoil` is the accuracy penalty applied to every shot; `heat` is the
 *   heat added; `time` is the clock cost; `eTotal`/`mTotal` are the energy and scrap spent
 */
function volleyPlan(tx, ty, opts = {}) {
  const p = player();
  const d = cheb(p.x, p.y, tx, ty);
  const list = [];
  // Running balances, so each weapon is checked against what the earlier ones leave.
  let en = p.energy,
    ma = p.scrap;
  for (const w of activeWeapons(p)) {
    if (w.wclass === 'melee') continue;
    const inRange = d <= w.range;
    // w.e is energy per volley, w.m is scrap per volley; Ammo Thrift (`thrift`) halves scrap.
    const eCost = w.e,
      mCost = Math.ceil(w.m * (has('thrift') ? 0.5 : 1));
    const can = inRange && en >= eCost && ma >= mCost;
    // Decide the reason before this weapon's own cost comes off the running balances.
    const why = !inRange
      ? 'out of range'
      : en < eCost
        ? 'low energy'
        : ma < mCost
          ? 'low scrap'
          : '';
    if (can) {
      en -= eCost;
      ma -= mCost;
    }
    list.push({
      w,
      inRange,
      can,
      eCost,
      mCost,
      why,
    });
  }
  const ready = list.filter(l => l.can);
  // Recoil: the sum of every ready weapon's recoil per volley, except the first weapon's, which
  // is free, minus the player's recoil reduction. The `?.` makes this NaN with no ready
  // weapons; the isFinite check then resets it to 0.
  let rec = 0;
  for (const l of ready) rec += l.w.rec * l.w.shots;
  rec = Math.max(0, rec - ready[0]?.w.rec * ready[0]?.w.shots - p.st.recoilRed);
  if (!isFinite(rec)) rec = 0;
  // Overclocked weapons add 1.6x heat, or 1.3x with the Overclock Mod firmware (`overcl`).
  const heat = ready.reduce((s, l) => s + l.w.h * (l.w.over ? (has('overcl') ? 1.3 : 1.6) : 1), 0);
  // Base 100 (one turn), +22 for each extra weapon, plus part modifiers; never under 40.
  const time = Math.max(40, 100 + 22 * Math.max(0, ready.length - 1) + p.st.fireTime);
  return {
    list,
    ready,
    recoil: rec,
    heat,
    time,
    eTotal: ready.reduce((s, l) => s + l.eCost, 0),
    mTotal: ready.reduce((s, l) => s + l.mCost, 0),
  };
}

/**
 * Fire every ready ranged weapon at a tile, then spend the time. This is the main player attack
 * (the hex fire button, or bumping into an enemy). Charges energy, scrap and heat, adds a little
 * Exposure per weapon, and advances the world clock by the plan's time.
 * @param {number} tx target tile x
 * @param {number} ty target tile y
 * @returns {boolean} true if a volley was fired (a turn passed); false if nothing could fire,
 *   in which case a warning is logged and toasted and no time passes
 */
function fireVolley(tx, ty) {
  const p = player();
  const plan = volleyPlan(tx, ty);
  if (!plan.ready.length) {
    const reason =
      activeWeapons(p).filter(w => w.wclass !== 'melee').length === 0
        ? 'No ranged weapons are switched on.'
        : 'No weapon can fire: check range, energy and scrap.';
    log(reason, 'warn');
    Hook.toast(reason);
    return false;
  }
  if (!hasLOF(p.x, p.y, tx, ty) && !botAt(tx, ty)) {
    /* still fire at the wall */
  }
  fxDelay = 0;
  // Recoil is shared by the whole volley; G.aim is the called-shot setting (a slot or 'core').
  const ctx = { recoil: plan.recoil, aim: G.aim };
  for (const l of plan.ready) {
    const w = l.w;
    // Faulty parts (`faulty` is a 0..1 chance) may fail to fire and lose 2 integrity.
    if (w.faulty && R() < w.faulty) {
      log(partName(w) + ' MALFUNCTIONS and does not fire.', 'warn');
      w.integ = Math.max(1, w.integ - 2);
      continue;
    }
    p.energy -= l.eCost;
    p.scrap -= l.mCost;
    p.heat += w.h * (w.over ? (has('overcl') ? 1.3 : 1.6) : 1);
    // Race Condition firmware (`double`): 12% chance per weapon to fire all its shots twice free.
    const times = has('double') && R() < 0.12 ? 2 : 1;
    for (let tm = 0; tm < times; tm++) {
      for (let s = 0; s < w.shots; s++) {
        if (G.over) return true;
        shootAt(p, tx, ty, w, ctx);
      }
    }
  }
  addScr(0.35 * plan.ready.length);
  G.stats.volleys++;
  p.moved = false;
  fxDelay = 0;
  advance(plan.time);
  return true;
}

// ---- Melee ----

/**
 * Resolve one melee strike by `a` against `t`. Without a melee weapon the attacker rams for
 * 1 to 3 plus one per 6 mass. Otherwise the melee weapon with the highest maximum damage
 * attacks: the player pays its energy and heat first (and is refused if short of energy), then
 * a hit roll decides between damage and a miss. Does not advance the clock; the caller does
 * (`attackBot` in actions.js for the player, `botFire` in ai.js for robots).
 * @param {Bot} a the attacker (the player or a robot)
 * @param {Bot} t the target being struck
 */
function meleeAttack(a, t) {
  const ws = a.parts.filter(p => p.kind === 'weapon' && p.on && p.wclass === 'melee');
  fxDelay = 0;
  if (!ws.length) {
    /* Ramming */
    const dmg = rint(1, 3) + Math.floor((a.st.mass || 0) / 6);
    damageBot(t, dmg, 'IM', a, null, {});
    if (a.isP) log('You ram ' + t.name + t.tag + ' for ' + dmg + '.', 'sys');
    return;
  }
  // Use the weapon with the highest maximum damage.
  const w = ws.reduce((b, c) => (c.dmg[1] > b.dmg[1] ? c : b), ws[0]);
  if (a.isP) {
    if (a.energy < w.e) {
      log('Not enough energy for ' + w.name + '.', 'warn');
      Hook.toast('Not enough energy for melee.');
      return;
    }
    a.energy -= w.e;
    a.heat += w.h;
    fx({ k: 'sfx', s: 'melee' });
  }
  // Roll 0..99 against the hit chance in percent; a lower roll hits.
  const h = hitCalc(a, t, w, { aim: a.isP ? G.aim : null });
  const roll = Math.floor(R() * 100);
  fx({ k: 'slash', x: t.x, y: t.y, c: DMG_INFO[w.dt].color });
  if (roll < h.pct) {
    const notes = [];
    damageBot(t, rint(w.dmg[0], w.dmg[1]), w.dt, a, w, { note: notes, aim: a.isP ? G.aim : null });
    // The Leech weapon (id `leech`) also drains 4 energy from a player target.
    if (w.id === 'leech' && t.isP) {
      t.energy = Math.max(0, t.energy - 4);
    }
    logShot(a, t, w, h.pct, roll, true, notes);
  } else {
    fx({ k: 'num', x: t.x, y: t.y, txt: 'miss', c: '#8a8a7a' });
    logShot(a, t, w, h.pct, roll, false, []);
  }
  if (t && !t.dead && !t.isP) t.aware = Math.max(t.aware, 20);
}
