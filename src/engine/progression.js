/**
 * Moving between levels of the tower: taking the lift up, the between-levels upgrade screen
 * (internal name "ratify"), and building a freshly entered level.
 *
 * Entry points: `canAscend`, `ascend` (called from ui/screens/ascend.js after the player taps
 * the lift), `ratifySlot` / `ratifyFirm` / `finishRatify` (the three actions on the upgrade
 * screen) and `enterLevel` (also called once by setup.js when a new run starts). Level layout
 * comes from `buildLevel` in mapgen.js and monsters from `populate` in populate.js.
 *
 * Rules for editing: `G.pending` is the saved state of the upgrade screen. While it is non-null
 * the game shows that screen on load, so every path out of it must end in `finishRatify`.
 * `G.depth` counts up from 0 and indexes the `STRATA` table (data/levels.js).
 */

// ---- Taking the lift ----

/**
 * True when the player stands on the lift-up tile (`T.UP`).
 * @returns {boolean}
 */
function canAscend() {
  return tile(player().x, player().y) === T.UP;
}

/**
 * Takes the player up one level. Allies within 12 tiles come along. Awards 100 points times the
 * new depth, builds the new level, then gives the player +15% max core and heals half of the new
 * max core. Exposure is halved. Finally it sets up `G.pending` (the upgrade screen) and fires
 * `Hook.ascend` so the UI can show it.
 */
function ascend() {
  const p = player();
  const followers = G.bots.filter(b => b.fac === 'ally' && cheb(b.x, b.y, p.x, p.y) <= 12);
  G.depth++;
  G.stats.score += 100 * G.depth;
  if (G.depth > G.stats.maxDepth) G.stats.maxDepth = G.depth;
  enterLevel(followers);
  // Core grows 15% each level.
  const growth = Math.round(p.coreMax * 0.15);
  p.coreMax += growth;
  p.core = Math.min(p.coreMax, p.core + Math.round(p.coreMax * 0.5));
  G.scrutiny *= 0.5;
  // Upgrade screen: draw 3 distinct unowned firmware choices at random from the seeded stream.
  const ch = CHASSIS[G.chassis];
  const pool = Object.keys(FIRMWARE).filter(k => !G.fw.includes(k));
  const chooseN = n => {
    const out = [];
    const pp = pool.slice();
    while (out.length < n && pp.length) {
      const i = Math.floor(R() * pp.length);
      out.push(pp.splice(i, 1)[0]);
    }
    return out;
  };
  // Slots: 2 per level, +1 for frames with extraSlots, -1 with the Lean Build hard term
  // (internal `lean`), never below 1. `extraFirm` is how many extra firmware picks the frame gives.
  G.pending = {
    slots: Math.max(1, 2 + (ch.extraSlots || 0) - (clause('lean') ? 1 : 0)),
    fwChoices: chooseN(3),
    extraFirm: ch.extraFirm || 0,
  };
  log('=== ' + STRATA[G.depth].code + ': ' + STRATA[G.depth].name + ' ===', 'story');
  Hook.ascend();
}

// ---- Upgrade screen (internal name "ratify") ----

/**
 * Spends one pending upgrade slot to permanently add a slot of the given type to the player.
 * Does nothing if there is no upgrade screen open or no slots left.
 * @param {string} slot body slot: 'head', 'torso', 'arms' or 'legs'
 */
function ratifySlot(slot) {
  if (!G.pending || G.pending.slots <= 0) return;
  player().slots[slot]++;
  G.pending.slots--;
}

/**
 * Picks a firmware (internal `fw`) on the upgrade screen and applies its immediate effects:
 * Hardened Core (`hard`) raises max core and current core by 20%, and Crew (`class`) spawns a
 * hired drone ally now. Afterwards it either offers a fresh set of up to 3 choices (when the
 * frame grants extra picks) or empties the choice list. Does not check that `id` was offered.
 * @param {string} id key into the `FIRMWARE` table
 */
function ratifyFirm(id) {
  if (!G.pending) return;
  G.fw.push(id);
  const p = player();
  if (id === 'hard') {
    p.coreMax = Math.round(p.coreMax * 1.2);
    p.core = Math.round(p.core * 1.2);
  }
  if (id === 'class') {
    const s = openAround(p.x, p.y, 1, 3)[0];
    if (s) spawnBot('retainer', s[0], s[1], { fac: 'ally', ai: 'ally' });
  }
  derive(p);
  if (G.pending.extraFirm > 0) {
    G.pending.extraFirm--;
    const pool = Object.keys(FIRMWARE).filter(k => !G.fw.includes(k));
    const out = [];
    while (out.length < 3 && pool.length)
      out.push(pool.splice(Math.floor(R() * pool.length), 1)[0]);
    G.pending.fwChoices = out;
  } else G.pending.fwChoices = [];
}

/**
 * Closes the upgrade screen: clears `G.pending`, recomputes stats and the field of view, and
 * tells the UI to redraw.
 */
function finishRatify() {
  const p = player();
  G.pending = null;
  derive(p);
  computeFOV();
  Hook.change();
}

// ---- Building a level ----

/**
 * Builds and populates the level for the current `G.depth` and puts the player on its start
 * tile. Resets the bot list to just the player, so any ally that should survive must be passed
 * in. Also schedules the first repo-crew hunt 60 turns out and applies the Crew and Pirated
 * Maps firmware (internal `class` and `discover`).
 * @param {Bot[]} [followers] allies to carry over; they are placed near the start tile and made
 *   to wait 10 time units before acting
 */
function enterLevel(followers = []) {
  const p = player();
  G.bots = [p];
  OCC = new Map();
  buildLevel(G.depth);
  const m = G.map;
  p.x = m.sx;
  p.y = m.sy;
  OCC.set(idx(p.x, p.y), p);
  m.enteredAt = G.clock;
  G.nextHunt = G.turns + 60;
  // Written here but not read anywhere else in the source.
  G.flags.droneDepthOld = 0;
  populate(G.depth);
  const sp = openAround(p.x, p.y, followers.length, 4);
  followers.forEach((b, i) => {
    if (!sp[i]) return;
    b.x = sp[i][0];
    b.y = sp[i][1];
    b.ready = G.clock + 10;
    b.path = null;
    b.goal = null;
    G.bots.push(b);
    OCC.set(idx(b.x, b.y), b);
  });
  // Crew firmware: a free hired drone each level, unless allies already came along.
  if (has('class') && !followers.length) {
    const s = openAround(p.x, p.y, 1, 3)[0];
    if (s) spawnBot('retainer', s[0], s[1], { fac: 'ally', ai: 'ally' });
  }
  // Pirated Maps firmware: reveal the area around the lift and within 16 tiles of the start.
  if (has('discover')) {
    const cx = m.ux,
      cy = m.uy;
    m.exitKnown = true;
    for (let y = 0; y < MH; y++)
      for (let x = 0; x < MW; x++)
        if (cheb(x, y, cx, cy) < 6 || cheb(x, y, p.x, p.y) < 16) m.ex[idx(x, y)] = 1;
  }
  derive(p);
  computeDM();
  computeFOV();
}
