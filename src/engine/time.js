/**
 * The game clock: how time passes after each player action, and what happens each world tick.
 *
 * Entry points: `advance(cost)` is called after every player action that takes time; it runs
 * the robots whose turn comes up, fires `worldTick` for every 100 clock units crossed, then
 * refreshes vision and notifies the UI. `worldTick` does per-turn upkeep (power, heat, repair,
 * Exposure decay, hunter spawns, robot cooldowns). `observe` records which robots have been seen.
 *
 * Works closely with ai.js (`botAct` runs each robot's turn), actions.js and volley.js (the
 * callers of `advance`), exposure.js (`addScr`, `spawnHunters`) and takedown.js (`playerDeath`).
 *
 * Rules to know before editing: there is no turn counter for actions. Time is a clock in
 * `G.clock`, 100 units to a normal move or turn, and each bot has its own `ready` time at which
 * it next acts. The player's `ready` only moves forward in `advance`. `G.turns` counts world
 * ticks (one per 100 clock units) and the periodic checks below use it with `%`. Every one of
 * these fields is saved, so changing the tick length would break old saves.
 */

// ---- Per-tick upkeep ----

/**
 * Run one world tick (100 clock units): everything that happens to the player and the level once
 * per normal turn, independent of who acted. In order: power and brownouts, heat and overheat
 * damage, corruption decay, part and core repair, Exposure decay or dwell pressure, the hunter
 * timer, and robot heat and alert cooldowns. May end the run (heat death), in which case it
 * returns early.
 */
function worldTick() {
  const p = player();
  G.turns++;
  /* Energy */
  // Net energy per tick is generation minus the upkeep of switched-on parts.
  const net = p.st.gen - p.st.upE;
  p.energy = clamp(p.energy + net, 0, p.st.eCap);
  // A brownout is empty energy with a negative net; `derive` then disables the energy-gated
  // gear (see `noBrown` in stats.js), so it is called whenever the state flips.
  const brown = p.energy <= 0 && net < 0;
  if (brown !== !!p.brown) {
    p.brown = brown;
    derive(p);
    log(
      brown ? 'BROWNOUT: not enough power for your gear.' : 'Power restored.',
      brown ? 'bad' : 'good'
    );
    if (brown) {
      fx({ k: 'sfx', s: 'brownout' });
    }
    if (brown)
      hint(
        'brownout',
        'Your gear uses more energy than you generate. Switch some off in the Rig or attach a Power part.'
      );
  }
  /* Heat */
  // Heat rises by the parts' upkeep heat and falls by dissipation, never below 0.
  p.heat = Math.max(0, p.heat + p.st.upH - p.st.diss);
  if (p.heat >= 150 && G.turns % 8 === 0) fx({ k: 'sfx', s: 'overheat' });
  if (p.heat >= 120)
    hint(
      'heat',
      'You are overheating. Above 150 heat, parts start taking damage. Fire fewer weapons, wait, or attach Vent Fins.'
    );
  // From 150 heat, each tick has a 10% chance (rising 0.5% per point over 150) of burning a
  // random part for 3 to 8 integrity.
  if (p.heat >= 150 && R() < 0.1 + (p.heat - 150) / 200) {
    const q = pick(p.parts);
    if (q) {
      const v = rint(3, 8);
      q.integ -= v;
      log('Heat damage: ' + partName(q) + ' -' + v + '.', 'bad');
      if (q.integ <= 0) destroyPart(p, q);
    }
  }
  // From 220 heat the core itself loses 2 per tick, and the run ends if it reaches zero.
  if (p.heat >= 220) {
    p.core -= 2;
    if (p.core <= 0) {
      playerDeath(null, 'HEAT');
      return;
    }
  }
  /* Corruption fades */
  if (p.corrupt > 0) p.corrupt = Math.max(0, p.corrupt - 0.5);
  /* Repairs */
  // Repair parts heal the most damaged part (lowest integrity fraction) each tick and cost
  // 1 scrap (`scrap`) every second tick. Core repair works the same way for the core.
  if (p.st.repair && p.scrap > 0) {
    const worst = p.parts
      .filter(q => q.integ < q.max)
      .sort((a, b) => a.integ / a.max - b.integ / b.max)[0];
    if (worst) {
      worst.integ = Math.min(worst.max, worst.integ + p.st.repair);
      if (G.turns % 2 === 0) p.scrap -= 1;
    }
  }
  if (p.st.coreRepair && p.core < p.coreMax && p.scrap > 0 && G.turns % 2 === 0) {
    p.core = Math.min(p.coreMax, p.core + p.st.coreRepair);
    p.scrap -= 1;
  }
  // Self-Heal Loop firmware (`possess`): every part heals 1 integrity every 4 ticks, free.
  if (has('possess') && G.turns % 4 === 0) for (const q of p.parts) if (q.integ < q.max) q.integ++;
  /* Scrutiny decay and dwell pressure */
  // Exposure (`scrutiny`) normally falls 1 every 10 ticks (every 5 with Log Scrubber, `statute`).
  // If the player has stayed on one level over 500 turns, it instead rises by 1 every 6 ticks.
  const onFloor = (G.clock - G.map.enteredAt) / 100;
  if (onFloor > 500 && G.turns % 6 === 0) addScr(1);
  else if (G.turns % (has('statute') ? 5 : 10) === 0) G.scrutiny = Math.max(0, G.scrutiny - 1);
  /* Hunters */
  // `G.nextHunt` is the tick count of the next hunter roll. From Exposure 30 up (and while the
  // Landlord lives) the roll succeeds with chance 0.2 + exposure/160, and the next roll comes
  // sooner the higher Exposure is, scaled by the density setting. Below 30, it re-checks in 30.
  if (G.turns >= G.nextHunt) {
    const s = G.scrutiny;
    if (s >= 30 && !G.flags.magistrateDead) {
      if (R() < 0.2 + s / 160) spawnHunters();
      G.nextHunt = G.turns + Math.round((320 - s * 2) * densityInfo().hunt);
    } else G.nextHunt = G.turns + 30;
  }
  /* Bot upkeep */
  // Robot heat falls 12 per tick. Alert falls 1 per tick (bosses never calm down); when a
  // hunter's alert runs out it stops hunting and forgets where the player was.
  for (const b of G.bots) {
    if (b.isP) continue;
    if (b.heat > 0) b.heat = Math.max(0, b.heat - 12);
    if (b.aware > 0 && !b.boss) {
      b.aware--;
      if (b.aware <= 0 && b.hunter) {
        b.hunter = 0;
        b.last = null;
      }
    }
  }
  if (p.core <= p.coreMax * 0.25 && G.turns % 12 === 0) fx({ k: 'sfx', s: 'lowcore' });
  if (p.core <= p.coreMax * 0.35)
    hint(
      'lowcore',
      'Your core is low. A Repair Bay can restore it. If the core reaches zero, the run ends.'
    );
}

// ---- Advancing the clock ----

/**
 * Spend game time on the player's action and let the world catch up. Moves the player's `ready`
 * time forward by `cost`, then repeatedly runs the next robot whose `ready` is earlier than that
 * (calling `worldTick` for each 100 units the clock crosses) until it is the player's turn
 * again. Afterwards it auto-collects scrap lying under the player, recomputes vision, records
 * sightings, and calls `Hook.change` so the UI redraws. Does nothing once the run is over.
 * @param {number} cost clock units the action takes (100 is one normal turn; a move costs the
 *   player's `st.moveTime`)
 */
function advance(cost) {
  if (G.over || G.ending) return;
  const p = player();
  // Refresh the distance map from the player, which robots use to path toward them.
  computeDM();
  const target = p.ready + cost;
  p.ready = target;
  // Run robots in order of `ready` until none is due before the player's new time. The guard
  // caps the loop at 4000 robot actions as a safety net.
  let guard = 0;
  while (guard++ < 4000) {
    let nxt = null;
    for (const b of G.bots) {
      if (b.isP || b.dead) continue;
      if (nxt === null || b.ready < nxt.ready) nxt = b;
    }
    if (!nxt || nxt.ready >= target) break;
    G.clock = Math.max(G.clock, nxt.ready);
    while (G.nextTick <= G.clock) {
      G.nextTick += 100;
      worldTick();
      if (G.over) return;
    }
    botAct(nxt);
    if (G.over) return;
  }
  G.clock = target;
  while (G.nextTick <= G.clock) {
    G.nextTick += 100;
    worldTick();
    if (G.over) return;
  }
  /* Scrap dropped under your feet is collected on the spot. */
  const under = itemAt(p.x, p.y);
  if (under && under.scrap && p.scrap < p.st.scrapCap) {
    const got = Math.min(p.st.scrapCap - p.scrap, under.scrap);
    p.scrap += got;
    under.scrap -= got;
    if (under.scrap <= 0) G.map.items.splice(G.map.items.indexOf(under), 1);
    fx({ k: 'num', x: p.x, y: p.y, txt: '+' + got, c: '#9fd98b' });
  }
  computeFOV();
  observe();
  Hook.change();
}

// ---- Sightings ----

/**
 * Note which robots are currently in view. First sighting of a robot kind sets
 * `G.sighted[kind]`, which the DATA tab (`codex`) uses; the first visible hostile also triggers
 * the targeting tutorial hint.
 */
function observe() {
  /* Note who has been sighted, for the Codex and hints. */
  for (const b of G.bots) {
    if (b.isP) continue;
    if (VIS[idx(b.x, b.y)]) {
      if (!G.sighted[b.kind]) G.sighted[b.kind] = 1;
      if (hostile(b, player()))
        hint(
          'firstEnemy',
          'Enemy in sight. Tap it to lock on, then press the trigger to fire. Each weapon shows its own hit chance.'
        );
    }
  }
}
