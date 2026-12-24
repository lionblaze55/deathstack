/**
 * Robot behavior: how every non-player bot notices the player, moves, shoots and fights, one turn
 * at a time.
 *
 * Entry point: `botAct(b)`, called from `advance` in time.js whenever bot `b`'s `ready` time comes
 * up. It picks a behavior from `b.ai` (a field of the robot def in data/robots.js: `worker`,
 * `collector`, `ally`, `turret`, `sniper`, `thief`, `hunter`, `patrol`, `melee`, `swarm`) and
 * always ends by adding to `b.ready` so the bot acts again later. Bosses (`b.boss`) use `actBoss`.
 *
 * Works closely with time.js (`advance` schedules turns; `worldTick` counts alert down), volley.js
 * and combat.js (`meleeAttack`, `shootAt`), exposure.js (`rouseAround`, `addScr`), vision.js
 * (`hasLOS`, `hasLOF`, `bfsPath`, the `DM` distance map from the player) and gutting.js
 * (`rebootBot`).
 *
 * Rules to know before editing: every code path through a bot's turn must add time to `b.ready`
 * (100 for a standing action, `b.st.moveTime` for a step, or the cost `botFire` returns), or the
 * bot would act again at once. Robot state fields used here (`aware`, `last`, `path`, `hunter`,
 * `ang`, `seenP`, `thief`, `dormant`, `disabled`, `stun`, `squad`) are all saved with the run.
 * Robot ids with legacy names: `docket` is the Snitch Drone, `lien` the Leech (a tick), and the
 * `bail*` ids are cops such as the Rent Cop.
 */

// ---- Noticing the player ----

/**
 * Find the closest hostile robot or the player that bot `b` can currently see.
 * A target must be within sight (4 tiles further when `b` is alerted), in line of sight, and
 * if it is the player, either already noticed or passing the `noticesPlayer` roll. Angry
 * civilians (`b.ang`) always see the player.
 * @param {Bot} b the robot looking for a target
 * @param {boolean} [sightOnly] unused
 * @returns {Bot|null} the nearest visible hostile, or null
 */
function nearestTarget(b, sightOnly) {
  let best = null,
    bd = 1e9;
  const sight = b.st.sight;
  const p = player();
  for (const o of G.bots) {
    if (o === b || o.dead || !hostile(b, o)) continue;
    const d = cheb(b.x, b.y, o.x, o.y);
    if (d > sight + (b.aware > 0 ? 4 : 0) || d >= bd) continue;
    if (o === p && !b.ang && !noticesPlayer(b, d)) continue;
    if (!hasLOS(b.x, b.y, o.x, o.y)) continue;
    best = o;
    bd = d;
  }
  return best;
}

/**
 * Roll whether bot `b` spots the player at distance `d`. An alerted bot always does. Otherwise
 * the bot's sight, minus the player's stealth, is the effective range; inside it the chance is
 * 32% plus 10% per tile closer than that range plus Exposure/300. On success the bot is alerted
 * for 15 ticks, shows a "!", and the first time it sees the player an Estate robot adds 1.5
 * Exposure and calls out to robots within 4 tiles.
 * @param {Bot} b the robot that might notice
 * @param {number} d Chebyshev distance to the player in tiles
 * @returns {boolean} true if the player is noticed
 */
function noticesPlayer(b, d) {
  if (b.aware > 0) return true;
  const p = player();
  const eff = b.st.sight - p.st.stealth;
  if (d > eff) return false;
  const chance = 0.32 + (eff - d) * 0.1 + G.scrutiny / 300;
  if (R() < chance) {
    b.aware = 15;
    fx({ k: 'num', x: b.x, y: b.y, txt: '!', c: '#ffcf5a' });
    if (!b.seenP) {
      b.seenP = 1;
      if (b.fac === 'estate') addScr(1.5);
      rouseAround(b, 4);
    }
    return true;
  }
  return false;
}

// ---- Movement ----

/**
 * Move bot `b` one step toward a tile. When the goal is the player's tile it walks downhill on
 * the shared distance map `DM` (cheap, no pathfinding). For any other goal it follows a cached
 * breadth-first path in `b.path`, recomputed when the goal changes. If the next path tile is
 * blocked, the bot clears its path if far off it and has a 40% chance to sidestep randomly.
 * Sets `b.moved` on a successful step. Does not touch `b.ready`; the caller adds the time.
 * @param {Bot} b the robot to move
 * @param {number} tx goal tile x
 * @param {number} ty goal tile y
 * @returns {boolean} true if the bot moved along its route
 */
function stepToward(b, tx, ty) {
  /* Greedy step on player's map if target is player, else path. */
  const p = player();
  if (tx === p.x && ty === p.y) {
    // DM is -1 where the player cannot be reached; only step onto tiles that lower the value.
    const c = DM[idx(b.x, b.y)];
    let opts = [];
    for (const [a, c2] of DIRS) {
      const nx = b.x + a,
        ny = b.y + c2;
      if (!isOpen(nx, ny)) continue;
      const v = DM[idx(nx, ny)];
      if (v < 0) continue;
      if (c < 0 || v < c) opts.push([nx, ny, v]);
    }
    if (opts.length) {
      opts.sort((x, y) => x[2] - y[2]);
      moveBot(b, opts[0][0], opts[0][1]);
      b.moved = true;
      return true;
    }
    return false;
  }
  if (!b.path || !b.path.length || b.pathGoal !== idx(tx, ty)) {
    b.path = bfsPath(b.x, b.y, tx, ty);
    b.pathGoal = idx(tx, ty);
  }
  if (!b.path || !b.path.length) return false;
  const [nx, ny] = b.path[0];
  if (isOpen(nx, ny)) {
    moveBot(b, nx, ny);
    b.path.shift();
    b.moved = true;
    return true;
  }
  if (cheb(b.x, b.y, nx, ny) > 1) {
    b.path = null;
  }
  /* Blocked. Sidestep randomly. */
  if (R() < 0.4) {
    b.path = null;
    randomStep(b);
  }
  return false;
}

/**
 * Move bot `b` one step in a random open direction, never onto the lift tile.
 * @param {Bot} b the robot to move
 * @returns {boolean} false if every neighbouring tile was blocked
 */
function randomStep(b) {
  const opts = DIRS.filter(([a, c]) => isOpen(b.x + a, b.y + c) && tile(b.x + a, b.y + c) !== T.UP);
  if (!opts.length) return false;
  const [a, c] = pick(opts);
  moveBot(b, b.x + a, b.y + c);
  b.moved = true;
  return true;
}

// ---- Shooting ----

/**
 * Make bot `b` attack `tgt` if it can: a melee strike when adjacent and armed for melee,
 * otherwise a volley of every active ranged weapon in range. Does nothing if no weapon is in
 * range, there is no clear line of fire, or a non-hostile robot stands in the way. Bosses with
 * more than two usable weapons fire only two per turn, rotating through them (`b.rot`).
 * @param {Bot} b the attacker
 * @param {Bot} tgt the target
 * @returns {number} clock units the attack took (110 for melee, 100 plus 18 per extra weapon for
 *   a volley), or 0 if the bot did not attack and should move instead
 */
function botFire(b, tgt) {
  const d = cheb(b.x, b.y, tgt.x, tgt.y);
  if (d === 1 && b.parts.some(p => p.kind === 'weapon' && p.on && p.wclass === 'melee')) {
    meleeAttack(b, tgt);
    return 110;
  }
  let ws = activeWeapons(b).filter(w => w.wclass !== 'melee' && d <= w.range);
  if (b.boss && ws.length > 2) {
    b.rot = (b.rot || 0) + 1;
    ws = [ws[b.rot % ws.length], ws[(b.rot + 1) % ws.length]];
  }
  if (!ws.length || !hasLOF(b.x, b.y, tgt.x, tgt.y)) return 0;
  /* Do not shoot through friends. */
  const pts = line(b.x, b.y, tgt.x, tgt.y);
  for (let i = 0; i < pts.length - 1; i++) {
    const o = botAt(pts[i][0], pts[i][1]);
    if (o && !o.disabled && !hostile(b, o)) return 0;
  }
  fxDelay = 0;
  // Volley recoil is the summed recoil of all weapons minus the first weapon's. It lowers hit
  // chance for every shot. Robots ignore energy, scrap and heat costs.
  let rec = Math.max(0, ws.reduce((s, w) => s + w.rec, 0) - (ws[0].rec || 0));
  for (const w of ws) {
    for (let s = 0; s < w.shots; s++) {
      if (G.over || tgt.dead) break;
      shootAt(b, tgt.x, tgt.y, w, { recoil: rec });
    }
  }
  fxDelay = 0;
  return 100 + 18 * (ws.length - 1);
}

// ---- A robot's turn ----

/**
 * Run one turn for robot `b`. Clears the move flag, then in order: a disabled robot waits (and
 * reboots when its timer is up and it still has a power part); a stunned robot loses a turn; a
 * dormant robot (the sleeping Landlord boss) wakes with full alert when the player is visible
 * within 12 tiles; workers and collectors follow civilian rules; allies go to `actAlly`;
 * everything else goes to `actCombat`.
 * @param {Bot} b the robot whose turn it is (`b.ready` has come up)
 */
function botAct(b) {
  const p = player();
  b.moved = false;
  if (b.disabled) {
    b.ready += 100;
    if (G.clock >= b.rebootAt && b.parts.some(q => q.kind === 'power')) rebootBot(b);
    return;
  }
  if (b.stun > 0) {
    b.stun--;
    b.ready += 100;
    return;
  }
  if (b.dormant) {
    b.ready += 100;
    if (cheb(b.x, b.y, p.x, p.y) < 12 && VIS[idx(b.x, b.y)]) {
      b.dormant = false;
      // 999 is effectively permanent: worldTick never counts a boss's alert down.
      b.aware = 999;
      if (!G.flags.bossMet) {
        G.flags.bossMet = 1;
        Hook.story('magistrate');
      }
    }
    return;
  }
  const mt = b.st.moveTime;
  const def = BOTS[b.kind];
  /* Workers and collectors */
  // Civilians. Once provoked (`b.ang`) they fight like any other robot. Snitch Drones
  // (`def.reports`) may report the player when within 7 tiles and visible.
  if (b.ai === 'worker' || b.ai === 'collector') {
    if (b.ang) return actCombat(b);
    if (def.reports && !b.reported && cheb(b.x, b.y, p.x, p.y) <= 7 && VIS[idx(b.x, b.y)]) {
      // 45% per turn in range, once per drone: +5 Exposure and an alert within 8 tiles.
      if (R() < 0.45) {
        b.reported = true;
        addScr(5);
        log(b.name + b.tag + ' has reported your position.', 'warn');
        fx({ k: 'num', x: b.x, y: b.y, txt: 'REPORTED', c: '#ffcf5a' });
        fx({ k: 'sfx', s: 'report' });
        hint(
          'report',
          'Snitch Drones report what they see, and that raises your Wanted level. Destroy them first if you can.'
        );
        rouseAround(b, 8);
      }
    }
    // Scrappers (`collector`) pick up loose parts on their tile, else head for the nearest part
    // on the floor within 18 tiles, re-checking every 6 ticks.
    if (b.ai === 'collector') {
      const here = itemAt(b.x, b.y);
      if (here && here.part) {
        b.held.push(here.part);
        G.map.items.splice(G.map.items.indexOf(here), 1);
        if (VIS[idx(b.x, b.y)])
          log(b.name + b.tag + ' collects a ' + partName(here.part) + '.', 'warn');
        b.ready += 100;
        return;
      }
      if (G.turns % 6 === 0 || !b.goalItem) {
        let best = null,
          bd = 18;
        for (const it of G.map.items) {
          if (!it.part) continue;
          const d = cheb(it.x, it.y, b.x, b.y);
          if (d < bd) {
            bd = d;
            best = it;
          }
        }
        b.goalItem = best ? [best.x, best.y] : null;
      }
      if (b.goalItem) {
        if (!stepToward(b, b.goalItem[0], b.goalItem[1]) && !b.path) b.goalItem = null;
        b.ready += mt;
        return;
      }
    }
    return actWander(b);
  }
  if (b.ai === 'ally') return actAlly(b);
  return actCombat(b);
}

/**
 * Idle behavior: walk toward a random floor tile in a random room, picking a new goal on arrival
 * (and 2% of the time at random). Always costs one step of time.
 * @param {Bot} b the robot wandering
 */
function actWander(b) {
  if (!b.goal || (b.x === b.goal[0] && b.y === b.goal[1]) || R() < 0.02) {
    const r = pick(G.map.rooms);
    const fl = floorsIn(G.map, r, false);
    b.goal = fl.length ? pick(fl) : null;
    b.path = null;
  }
  if (b.goal && !stepToward(b, b.goal[0], b.goal[1]) && !b.path) b.goal = null;
  b.ready += b.st.moveTime;
}

/**
 * Turn for a robot fighting for the player (the Merc Drone, `retainer`). It shoots or chases the
 * nearest visible enemy within its sight, and otherwise follows the player, staying within 2 tiles.
 * @param {Bot} b the ally
 */
function actAlly(b) {
  const p = player();
  let best = null,
    bd = 99;
  for (const o of G.bots) {
    if (o === b || o.dead || !hostile(b, o)) continue;
    const d = cheb(b.x, b.y, o.x, o.y);
    if (d <= b.st.sight && d < bd && hasLOS(b.x, b.y, o.x, o.y)) {
      best = o;
      bd = d;
    }
  }
  if (best) {
    const t = botFire(b, best);
    if (t) {
      b.ready += t;
      return;
    }
    if (stepToward(b, best.x, best.y)) {
      b.ready += b.st.moveTime;
      return;
    }
  }
  const d = cheb(b.x, b.y, p.x, p.y);
  if (d > 2) {
    stepToward(b, p.x, p.y);
    b.ready += b.st.moveTime;
    return;
  }
  b.ready += 100;
}

/**
 * Main hostile behavior, used by Estate robots, feral robots and angry civilians. Priority:
 * turrets shoot or wait; with a target in view, thieves may flee and snipers may back away, then
 * the bot fires or closes in; hunters and anything with `b.hunter` walk straight at the player
 * even unseen; alerted bots search the last known player position; the rest wander or idle.
 * @param {Bot} b the robot acting
 */
function actCombat(b) {
  const p = player();
  const tgt = nearestTarget(b);
  const mt = b.st.moveTime;
  if (b.boss) return actBoss(b, tgt);
  if (b.ai === 'turret') {
    if (tgt) {
      const t = botFire(b, tgt);
      if (t) {
        b.ready += t;
        return;
      }
    }
    b.ready += 100;
    return;
  }
  if (tgt) {
    if (tgt === p) {
      b.aware = Math.max(b.aware, 14);
      b.last = [p.x, p.y];
    }
    if (b.ai === 'thief' && tgt === p && cheb(b.x, b.y, p.x, p.y) < 7 && R() < 0.55) {
      /* Thieves would rather keep what they took. */
      // Within 6 tiles of the player, 55% of turns move to a tile that is farther away.
      const d0 = cheb(b.x, b.y, p.x, p.y);
      const away = DIRS.map(([a, c]) => [b.x + a, b.y + c]).filter(
        ([x, y]) => isOpen(x, y) && cheb(x, y, p.x, p.y) > d0
      );
      if (away.length) {
        const [x, y] = pick(away);
        moveBot(b, x, y);
        b.moved = true;
        b.ready += mt;
        return;
      }
    }
    if (b.ai === 'sniper') {
      const d = cheb(b.x, b.y, tgt.x, tgt.y);
      // Snipers closer than 5 tiles back away 55% of the time to keep range.
      if (d < 5 && R() < 0.55) {
        /* Back away */
        let opts = DIRS.map(([a, c]) => [b.x + a, b.y + c]).filter(
          ([x, y]) => isOpen(x, y) && cheb(x, y, tgt.x, tgt.y) > d
        );
        if (opts.length) {
          const [x, y] = pick(opts);
          moveBot(b, x, y);
          b.moved = true;
          b.ready += mt;
          return;
        }
      }
    }
    const t = botFire(b, tgt);
    if (t) {
      b.ready += t;
      return;
    }
    if (stepToward(b, tgt.x, tgt.y)) {
      b.ready += mt;
      return;
    }
    if (R() < 0.5) randomStep(b);
    b.ready += mt;
    return;
  }
  // No target in view. Hunters (repo crews, or Bloodhounds once Exposure reaches 50) home in on
  // the player through the distance map, whether or not they can see them.
  // A Bloodhound tracks with the sniffer on its head: shoot that off and it has to look for you.
  const canTrack = b.ai !== 'hunter' || b.parts.some(q => q.slot === 'head');
  if (canTrack && (b.hunter || (b.ai === 'hunter' && G.scrutiny >= 50))) {
    if (DM[idx(b.x, b.y)] >= 0 && stepToward(b, p.x, p.y)) {
      b.ready += mt;
      return;
    }
    b.ready += 100;
    return;
  }
  if (b.aware > 0) {
    /* Without eyes on you, they search where they last knew you were. */
    if (
      b.last &&
      !(b.x === b.last[0] && b.y === b.last[1]) &&
      stepToward(b, b.last[0], b.last[1])
    ) {
      b.ready += mt;
      return;
    }
    // Arrived (within 1 tile) at the last known spot with nothing found: calm down to alert 4.
    if (b.last && cheb(b.x, b.y, b.last[0], b.last[1]) <= 1) {
      b.last = null;
      b.aware = Math.min(b.aware, 4);
    } else if (!b.last) {
      randomStep(b);
      b.ready += mt;
      return;
    }
    b.ready += 100;
    return;
  }
  if (
    b.ai === 'swarm' ||
    b.ai === 'hunter' ||
    b.ai === 'patrol' ||
    b.ai === 'melee' ||
    b.ai === 'sniper' ||
    b.ai === 'thief'
  ) {
    // Leeches (`swarm`) idle half the time.
    if (b.ai === 'swarm' && R() < 0.5) {
      b.ready += 100;
      return;
    }
    return actWander(b);
  }
  b.ready += 100;
}

// ---- The Landlord boss ----

/**
 * Turn for the final boss (the Landlord, internal id `magistrate`). Summons reinforcements once
 * when its core falls below 67% (a Black Contract robot and two Leeches) and once below 34% (two
 * Compliance Officers), tracked in `G.flags.bossPhase`. Then it shoots its target, else
 * advances on the player until within 5 tiles, else waits.
 * @param {Bot} b the boss
 * @param {Bot|null} tgt its current target from `nearestTarget`, if any
 */
function actBoss(b, tgt) {
  const hp = b.core / b.coreMax;
  G.flags.bossPhase = G.flags.bossPhase || 0;
  if (hp < 0.67 && G.flags.bossPhase < 1) {
    G.flags.bossPhase = 1;
    bossSummon(b, ['tipstaff', 'lien', 'lien'], 'The Landlord buys a Black Contract on you.');
  }
  if (hp < 0.34 && G.flags.bossPhase < 2) {
    G.flags.bossPhase = 2;
    bossSummon(
      b,
      ['arb1', 'arb1'],
      'The Landlord revokes your access. Compliance Officers enter the chamber.'
    );
  }
  if (tgt) {
    const t = botFire(b, tgt);
    if (t) {
      b.ready += t;
      return;
    }
  }
  const p = player();
  if (cheb(b.x, b.y, p.x, p.y) > 5 && stepToward(b, p.x, p.y)) {
    b.ready += b.st.moveTime;
    return;
  }
  b.ready += 100;
}

/**
 * Spawn reinforcement robots in the Landlord's chamber for a boss phase change. They start at
 * alert 60 as hunters, so they chase the player at once.
 * @param {Bot} b the boss (unused; the spawn point is fixed near the bottom of the final room)
 * @param {string[]} ids robot kind ids to spawn, one per spot found
 * @param {string} msg story message shown in the log and as a toast
 */
function bossSummon(b, ids, msg) {
  log(msg, 'story');
  Hook.toast(msg);
  const sp = openAround(32, G.map.reading.y + G.map.reading.h - 2, ids.length, 6);
  sp.forEach((s, i) => {
    const n = spawnBot(ids[i], s[0], s[1]);
    n.aware = 60;
    n.hunter = 1;
  });
}
