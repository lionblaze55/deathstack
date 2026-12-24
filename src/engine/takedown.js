/**
 * What happens when the player's core reaches zero: permadeath, or a "takedown" where rogue bots
 * strip parts off the frame and the player reboots somewhere else.
 *
 * Entry points: `playerDeath(att, dt)` is called by `killBot` in combat.js and by `worldTick` in
 * time.js (heat death). It tries the one-time rescues first, then either ends the run (Permadeath
 * mode, `G.mode === 'iron'`) or calls `takedown`. `clearDown` is called by the UI after the player
 * has read the takedown screen (src/ui/screens/down.js).
 *
 * Works closely with ui/hooks.js (`Hook.death`, `Hook.knockdown`), ai.js (the stolen-parts
 * thieves are ordinary `chop` robots with `thief = 1`), vision.js (thieves show as scanner blips
 * until `trackUntil`) and ui/saves/validate.js (checks the shape of `G.pendingDown`).
 *
 * Rules to know before editing: `G.pendingDown` is saved, so a game can be reloaded while the
 * takedown screen is waiting. Keep its fields in step with the validator. Stolen parts are marked
 * `stolen = true` so `killBot` and `gutPart` return them to the player intact.
 */

// ---- Death and rescues ----

/**
 * Handle the player's core failing. In order: Dead Man's Switch firmware (`habeas`, once per
 * run) restores 30% core; a bought policy (`G.flags.policy`, from a story encounter) restores 50%
 * core; otherwise Permadeath ends the run and any other mode starts a takedown.
 * @param {Bot|null} att the robot that dealt the killing blow, or null (heat, traps, the Stack)
 * @param {string} dt damage type of the killing blow, or 'HEAT' for overheating
 */
function playerDeath(att, dt) {
  const p = player();
  if (has('habeas') && !G.flags.habeasUsed) {
    G.flags.habeasUsed = true;
    p.core = Math.round(p.coreMax * 0.3);
    log("DEAD MAN'S SWITCH: your core is restored to 30%. You only get this once.", 'story');
    fx({ k: 'ring', x: p.x, y: p.y, c: '#ffe48a' });
    return;
  }
  if (G.flags.policy) {
    G.flags.policy = false;
    p.core = Math.round(p.coreMax * 0.5);
    log(
      'POLICY PAID OUT: your core is restored to 50%. "As predicted," says a distant lens.',
      'story'
    );
    fx({ k: 'ring', x: p.x, y: p.y, c: '#7fe0cb' });
    return;
  }
  if (G.mode !== 'iron') {
    takedown(att, dt);
    return;
  }
  // Permadeath: `G.over` ends the run and carries the cause for the death screen.
  p.core = 0;
  G.over = {
    killer: att ? att.name + (att.tag || '') : dt === 'HEAT' ? 'Overheating' : 'the Stack',
    depth: G.depth,
  };
  log('CORE FAILURE. The key goes dark.', 'bad');
  fx({ k: 'blast', x: p.x, y: p.y, r: 2, c: '#ff6d5e' });
  Hook.death();
}

// ---- Takedown (the non-permadeath penalty) ----

/**
 * Apply the takedown penalty: strip parts and scrap from the player, reduce the core, cut
 * Exposure, move the player to a quiet spot on the level, and spawn Chop Rats that carry the
 * stolen parts. The run continues. Records a summary in `G.pendingDown` and calls
 * `Hook.knockdown` so the UI can show it. Each repeat takedown in a run steals a bigger share.
 * @param {Bot|null} att the robot that killed the player, or null
 * @param {string} dt damage type of the killing blow, or 'HEAT'
 */
function takedown(att, dt) {
  const p = player();
  const downs = (G.stats.downs = (G.stats.downs || 0) + 1);
  // Each part and bag item is stolen with this chance: 45% the first time, +5% per later
  // takedown, capped at 75%.
  const share = Math.min(0.75, 0.45 + 0.05 * (downs - 1));
  const from = { x: p.x, y: p.y };
  const by = att ? att.name + (att.tag || '') : dt === 'HEAT' ? 'overheating' : 'the Stack';
  /* Decide what is taken. You keep your weakest power part, drive and weapon. */
  const keep = new Set();
  for (const kind of ['power', 'drive', 'weapon']) {
    const worst = p.parts.filter(q => q.kind === kind).sort((a, b) => a.tier - b.tier)[0];
    if (worst) keep.add(worst);
  }
  const stolen = [];
  for (const q of p.parts.slice())
    if (!keep.has(q) && R() < share) {
      p.parts.splice(p.parts.indexOf(q), 1);
      stolen.push(q);
    }
  for (const q of p.inv.slice())
    if (R() < share) {
      p.inv.splice(p.inv.indexOf(q), 1);
      stolen.push(q);
    }
  /* Never leave the player unable to act. */
  // If a kind you need to function is missing and its body slot has room, issue a worn starter
  // part (70% integrity).
  const issued = [];
  for (const id of ['cell_dead', 'leg_serv', 'rivet']) {
    const { kind, slot } = PART_DEFS[id];
    if (!p.parts.some(q => q.kind === kind) && slotUse(p, slot) < p.slots[slot]) {
      const q = makePart(id, { affix: 'worn', prov: 'Dug out of a dumpster', frac: 0.7 });
      p.parts.push(q);
      issued.push(q.name);
    }
  }
  // Lose 40% of scrap. The core ceiling drops to 95% of itself, but never below 60% of its
  // original value (`coreBase`, set on the first takedown), and the core restarts at 40%.
  const scrapLost = Math.round(p.scrap * 0.4);
  p.scrap -= scrapLost;
  p.coreBase = p.coreBase || p.coreMax;
  p.coreMax = Math.max(Math.round(p.coreBase * 0.6), Math.round(p.coreMax * 0.95));
  p.core = Math.round(p.coreMax * 0.4);
  p.heat = 0;
  p.corrupt = 0;
  p.brown = false;
  p.moved = false;
  // Every remaining part is switched back on and repaired to at least 25%.
  for (const q of p.parts) {
    q.on = true;
    q.integ = Math.max(q.integ, Math.round(q.max * 0.25));
  }
  derive(p);
  p.energy = Math.round(p.st.eCap * 0.5);
  /* The hunt is called off: the Landlord's records say you were scrapped. */
  G.scrutiny *= 0.4;
  G.nextHunt = G.turns + 120;
  G.aim = 'any';
  // Calm every robot. A boss goes dormant again and heals 20% of its core.
  for (const b of G.bots) {
    if (b.isP) continue;
    b.aware = 0;
    b.hunter = 0;
    b.last = null;
    b.path = null;
    if (b.boss) {
      b.dormant = true;
      b.core = Math.min(b.coreMax, b.core + Math.round(b.coreMax * 0.2));
    }
  }
  /* Wake somewhere safe, away from everyone. */
  // Sample 300 random open tiles reachable from the death spot and score each: 3 points per
  // tile of distance to the nearest awake hostile (counted up to 14), plus path distance
  // from the death spot (up to 25). The final room (`reading`) and the lift are excluded.
  const dist = bfsField(G.map, from.x, from.y);
  let best = null,
    bestScore = -1;
  for (let i = 0; i < 300; i++) {
    const x = rint(2, MW - 3),
      y = rint(2, MH - 3);
    if (!isOpen(x, y) || tile(x, y) === T.UP || dist[idx(x, y)] < 0) continue;
    if (G.map.reading && y <= G.map.reading.y + G.map.reading.h) continue;
    let near = 99;
    for (const b of G.bots)
      if (!b.isP && !b.disabled && hostile(b, p)) near = Math.min(near, cheb(x, y, b.x, b.y));
    const sc = Math.min(near, 14) * 3 + Math.min(dist[idx(x, y)], 25);
    if (sc > bestScore) {
      bestScore = sc;
      best = [x, y];
    }
  }
  if (best) moveBot(p, best[0], best[1]);
  /* Rogue bots leave wearing what they took. */
  // One Chop Rat per 3 stolen parts (1 to 3), spawned around the death spot. They are tracked
  // on the map for 15000 clock units (150 turns), and killing one drops the stolen parts back.
  const crew = stolen.length ? clamp(Math.ceil(stolen.length / 3), 1, 3) : 0;
  const thieves = [];
  const spots = openAround(from.x, from.y, crew, 6);
  for (let i = 0; i < spots.length; i++) {
    const t = spawnBot('chop', spots[i][0], spots[i][1], { squad: 0 });
    t.tier = G.depth + 1;
    t.coreMax = t.core = 30 + G.depth * 16;
    t.thief = 1;
    t.trackUntil = G.clock + 15000;
    thieves.push(t);
  }
  stolen.forEach((q, i) => {
    if (!thieves.length) return;
    const t = thieves[i % thieves.length];
    q.stolen = true;
    q.on = true;
    q.over = false;
    t.parts.push(q);
  });
  thieves.forEach(t => {
    derive(t);
    log(
      t.name +
        t.tag +
        ' got away with: ' +
        t.parts
          .filter(q => q.stolen)
          .map(q => q.name)
          .join(', ') +
        '.',
      'warn'
    );
  });
  // 300 clock units (3 turns) of invulnerability after waking; `damageBot` checks `graceUntil`.
  G.graceUntil = G.clock + 300;
  G.stats.score = Math.max(0, G.stats.score - 100);
  log('CORE FAILURE. Rogue bots strip your frame. You reboot somewhere else.', 'bad');
  fx({ k: 'sfx', s: 'alarm' });
  computeDM();
  computeFOV();
  // Summary for the takedown screen; cleared by `clearDown` once the player dismisses it.
  G.pendingDown = {
    by,
    parts: stolen.map(q => partName(q)),
    kept: p.parts.map(q => partName(q)),
    issued,
    scrapLost,
    core: p.core,
    coreMax: p.coreMax,
    downs,
    crew: thieves.length,
    turn: G.turns,
  };
  Hook.knockdown();
}

/**
 * Dismiss the takedown summary after the player has seen it (`G.pendingDown` back to null).
 */
function clearDown() {
  G.pendingDown = null;
}
