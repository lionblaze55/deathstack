/**
 * Derived stats: turns a robot's parts, frame, firmware and hard terms into the numbers the rest
 * of the rules read (`Bot.st`, typed `BotStats` in src/types.js).
 *
 * Entry points: `derive(b)` and `slotUse(b, slot)`. `derive` must be called again after anything
 * changes a robot's parts, switches a part on or off, overclocks, browns out, or changes the
 * player's firmware or frame. `loadState` calls it for every robot, so `Bot.st` in a save is
 * always overwritten on load and new stat fields need no migration.
 * Works closely with engine/time.js (energy and heat use `gen`, `upE`, `upH`, `diss`),
 * engine/actions.js (movement), engine/volley.js and combat.js (accuracy, damage, evasion),
 * data/parts.js (the part fields read here) and data/run-setup.js (`CHASSIS`, `FIRMWARE`).
 *
 * Time units: energy and heat are applied once per world tick (every 100 game ticks). `moveTime`
 * is in game ticks per move.
 */

// ---- Stat derivation ----

/**
 * Recomputes `b.st` from scratch and stores it. Only parts that are switched on count, except
 * that every part's mass counts. During a brownout (`b.brown`, no power) the gear that needs
 * power for sensing and targeting (hack, accuracy, scan, sight, stealth, repair, evasion and
 * shields) stop working; passive ones keep working. Overclocked parts (`p.over`) give 30% more
 * of their stat (`om`) and cost extra heat.
 * Also clamps the player's current energy and scrap to the new capacities.
 * @param {Bot} b the robot, player or not
 * @returns {BotStats} the stats object, the same one stored in `b.st`
 */
function derive(b) {
  const pl = !!b.isP;
  // Base values before parts. The player gets a small built-in generator, energy and scrap
  // capacity, bag space (`inv`), and sight 8. Other robots get more heat dissipation and support
  // than the player, their sight from `BOTS`, and accuracy of 2 per tier.
  const s = {
    eCap: pl ? 30 : 0,
    gen: pl ? 2 : 0,
    scrapCap: pl ? 40 : 0,
    diss: pl ? 9 : 25,
    sup: pl ? 2 : 6,
    mass: 0,
    sight: pl ? 8 : BOTS[b.kind] ? BOTS[b.kind].sight : 8,
    scan: 0,
    acc: pl ? 0 : (b.tier || 1) * 2,
    hack: 0,
    inv: pl ? 5 : 0,
    evade: 0,
    meleeMul: 1,
    dmgMul: 1,
    recoilRed: 0,
    fireTime: 0,
    salvage: 0,
    shield: 0,
    res: {},
    repair: 0,
    coreRepair: 0,
    stealth: 0,
    upE: 0,
    upH: 0,
    coreAim: 0,
    moveTime: 200 /* ticks per move with no drive; 100 ticks is one normal action */,
    moveE: 0,
    moveH: 0,
    ptype: null,
    droneBay: 0,
  };
  // Pass 1: add up each part. Drives are only collected here and resolved below.
  const props = {};
  for (const p of b.parts) {
    s.mass += p.mass || 0;
    if (!p.on) continue;
    // om: overclock output multiplier. ovh: overclock heat factor (Overclock Mod halves it).
    const om = p.over ? 1.3 : 1;
    const ovh = (p.over ? 1 : 0) * (pl && has('overcl') ? 0.5 : 1);
    if (p.kind === 'power') {
      // Generators: heat per world tick; overclocking gives 35% more energy and adds (heat + 3)
      // extra heat.
      s.gen += p.gen * (p.over ? 1.35 : 1);
      s.eCap += p.cap;
      s.upH += p.heat + ovh * (p.heat + 3);
    } else if (p.kind === 'drive') {
      (props[p.ptype] = props[p.ptype] || []).push(p);
    } else if (p.kind === 'gear') {
      // Systems: add each stat the part has. Shield and resistance stack as 1 - product of
      // (1 - value), so more plating never reaches 100%.
      const noBrown = !b.brown;
      if (p.upE) s.upE += p.upE;
      if (p.over) s.upH += 3 * ovh;
      if (p.diss) s.diss += p.diss * om;
      if (p.inv) s.inv += p.inv;
      if (p.scrapCap) s.scrapCap += p.scrapCap;
      if (p.eCap) s.eCap += p.eCap;
      if (p.hack && noBrown) s.hack += p.hack * om;
      if (p.acc && noBrown) s.acc += p.acc * om;
      if (p.scan && noBrown) s.scan = Math.max(s.scan, p.scan * om);
      if (p.sight && noBrown) s.sight += Math.round(p.sight * om);
      if (p.stealth && noBrown) s.stealth += p.stealth;
      if (p.repair && noBrown) s.repair += p.repair;
      if (p.coreRepair && noBrown) s.coreRepair += p.coreRepair;
      if (p.evade && noBrown) s.evade += p.evade * om;
      if (p.shield && noBrown) s.shield = 1 - (1 - s.shield) * (1 - p.shield);
      if (p.recoilRed) s.recoilRed += p.recoilRed;
      if (p.dmgMul) s.dmgMul += p.dmgMul * om;
      if (p.fireTime) s.fireTime += p.fireTime;
      if (p.meleeMul) s.meleeMul += p.meleeMul * om;
      if (p.salvage) s.salvage += p.salvage;
      if (p.craft) s.craft = (s.craft || 0) + p.craft;
      if (p.coreAim) s.coreAim += p.coreAim;
      if (p.droneBay) s.droneBay = 1;
      if (p.res) for (const k in p.res) s.res[k] = 1 - (1 - (s.res[k] || 0)) * (1 - p.res[k]);
    }
  }
  // Pass 2: drives. Only the drive type with the most total support runs; the rest sit idle and
  // are listed in `idleDrives`. Move time is the average of the running drives (overclock is 18%
  // faster), and the drive type adds its evasion bonus.
  /* Only the strongest drive type runs. Mixed drives sit idle. */
  let best = null,
    bestSup = -1;
  for (const k in props) {
    const su = props[k].reduce((a, p) => a + p.sup, 0);
    if (su > bestSup) {
      bestSup = su;
      best = k;
    }
  }
  s.idleDrives = [];
  if (best) {
    s.ptype = best;
    let tt = 0;
    for (const p of props[best]) {
      s.sup += p.sup;
      tt += p.time * (p.over ? 0.82 : 1);
      s.moveE += p.me;
      s.moveH += p.mh + (p.over ? 2 : 0);
    }
    s.moveTime = tt / props[best].length;
    s.evade += DRIVE_INFO[best].evade;
    for (const k in props) if (k !== best) props[k].forEach(p => s.idleDrives.push(p.uid));
  }
  // Pass 3 (player only): bag weight, frame modifiers (`CHASSIS[...].mods`), firmware and hard
  // terms. `speed` is a move-time multiplier, so below 1 is faster.
  if (pl) {
    // Carried parts weigh half as much as attached ones.
    for (const it of b.inv) s.mass += (it.mass || 0) * 0.5;
    const ch = CHASSIS[G.chassis];
    const m = ch.mods;
    if (m.acc) s.acc += m.acc;
    if (m.hack) s.hack += m.hack;
    if (m.stealth) s.stealth += m.stealth;
    if (m.evade) s.evade += m.evade;
    if (m.diss) s.diss += m.diss;
    if (m.salvage) s.salvage += m.salvage;
    if (m.speed) s.moveTime *= m.speed;
    if (has('cold')) s.diss *= 1.25;
    if (has('poa')) s.hack += 15;
    if (has('expedite')) s.moveTime *= 0.9;
    if (has('lien')) s.salvage += 0.2;
    if (has('sealed')) s.stealth += 2;
    if (has('damper')) s.recoilRed += 4;
    if (has('escrow')) {
      s.eCap += 40;
      s.scrapCap += 40;
    }
    // Composite Build firmware: +1 accuracy and +1 energy for each non-original part attached.
    if (has('theseus')) {
      const n = b.parts.filter(p => !p.orig).length;
      s.acc += n;
      s.gen += n;
    }
    // Blackout hard term.
    if (clause('dark')) s.sight = Math.max(4, s.sight - 2);
  }
  // Overweight: move time is multiplied by 1 + 0.55 * (mass - support) / support, capped at 4x.
  // Then round the values and keep move time at 25 ticks or more.
  if (s.mass > s.sup) s.moveTime *= Math.min(4, 1 + (0.55 * (s.mass - s.sup)) / Math.max(1, s.sup));
  s.moveTime = Math.max(25, Math.round(s.moveTime));
  s.acc = Math.round(s.acc);
  s.evade = Math.round(s.evade);
  s.gen = Math.round(s.gen * 10) / 10;
  s.diss = Math.round(s.diss);
  b.st = s;
  if (pl) {
    b.energy = Math.min(b.energy, s.eCap);
    b.scrap = Math.min(b.scrap, s.scrapCap);
  }
  return s;
}

/**
 * @param {Bot} b the robot
 * @param {string} slot 'head', 'torso', 'arms' or 'legs'
 * @returns {number} how many attached parts are on that part of the body
 */
function slotUse(b, slot) {
  return b.parts.filter(p => p.slot === slot).length;
}
