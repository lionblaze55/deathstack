/**
 * Exposure (the wanted level, stored as `G.scrutiny`, 0 to 100) and the repo crews it summons.
 *
 * Entry points: `addScr` raises Exposure, `scrLevel` names the current tier for the HUD,
 * `rouseAround` wakes nearby Estate robots when something loud happens, and `spawnHunters`
 * drops a repo crew (hunters) onto the map. Callers are spread across the engine: combat.js,
 * volley.js, ai.js, gutting.js, actions.js, machines.js and time.js (which rolls for hunters).
 *
 * Rules to know before editing: `scr`/`scrutiny` is the saved name for Exposure and must keep
 * that key in saves. Hunters are ordinary bots with `hunter = 1` and a shared `squad` id taken
 * from `G.squadSeq`; time.js clears `hunter` when their alert timer runs out. The tier table
 * `SCR_LEVELS` lives in core.js and the squad table `HUNT_SQUADS` in data/robots.js.
 */

// ---- Raising and reading Exposure ----

/**
 * Add to the player's Exposure, scaled by difficulty and modifiers, then clamped to 0..100.
 * Scaling: the difficulty `scr` multiplier, x1.5 with the Wanted Poster hard term (`litig`),
 * x0.85 while the Quiet Firmware part (`sn_ghost`) is switched on.
 * @param {number} n base Exposure points to add before scaling
 */
function addScr(n) {
  let v = n * diff().scr;
  if (clause('litig')) v *= 1.5;
  if (player() && player().parts.some(p => p.id === 'sn_ghost' && p.on)) v *= 0.85;
  G.scrutiny = clamp(G.scrutiny + v, 0, 100);
}

/**
 * Find the Exposure tier the player is in (CLEAN, FLAGGED, WANTED, KILL ORDER).
 * @returns {{at: number, name: string, note: string}} the highest `SCR_LEVELS` row whose
 *   threshold the current Exposure has reached
 */
function scrLevel() {
  let l = SCR_LEVELS[0];
  for (const s of SCR_LEVELS) if (G.scrutiny >= s.at) l = s;
  return l;
}

// ---- Alerting robots ----

/**
 * Make Estate robots near a noise or a kill raise their alert and move toward it. Affects
 * robots within `r` tiles (Chebyshev distance) of `b`, plus everyone in the same squad at any
 * distance. Only faction `estate` robots react; the player and `b` itself are skipped.
 * @param {Bot} b the robot that made the noise (often the player, or a bot that just died)
 * @param {number} r alert radius in tiles
 */
function rouseAround(b, r) {
  for (const o of G.bots) {
    if (o.isP || o === b) continue;
    if (o.fac !== 'estate') continue;
    if (cheb(o.x, o.y, b.x, b.y) <= r || (b.squad && o.squad === b.squad)) {
      // Alert counts down one per world tick (see worldTick), so 14 lasts about 14 turns.
      o.aware = Math.max(o.aware, 14);
      /* They head for the shout, not straight to you. */
      if (!o.hunter) {
        o.last = [b.x, b.y];
        o.path = null;
      }
    }
  }
}

// ---- Repo crews ----

/**
 * Spawn a repo crew (a hunter squad) somewhere the player cannot see. Does nothing if the cap
 * of active hunters is reached (2 plus half the depth, rounded down), if no `HUNT_SQUADS` row
 * covers the current depth, or if no hidden tile 18 to 45 steps from the player is found in 80
 * random tries. Crew members start at alert 45 with `hunter = 1`, and share a new squad id.
 * @param {string} [reason] log line to show instead of the default dispatch message
 */
function spawnHunters(reason) {
  const p = player();
  if (G.bots.filter(b => b.hunter).length >= 2 + (G.depth >> 1)) return;
  // HUNT_SQUADS rows are [minDepth, maxDepth, robot kind ids]; row[2] is the crew list.
  const entry = HUNT_SQUADS.filter(h => G.depth >= h[0] && G.depth <= h[1]);
  if (!entry.length) return;
  const row = pick(entry);
  /* Arrive from an unseen spot as far as sensible. */
  const cands = [];
  for (let i = 0; i < 80; i++) {
    const x = rint(2, MW - 3),
      y = rint(2, MH - 3);
    if (!isOpen(x, y)) continue;
    // DM is the walking distance from the player; VIS marks tiles in the player's view.
    const d = DM[idx(x, y)];
    if (d < 18 || d > 45 || VIS[idx(x, y)]) continue;
    cands.push([x, y]);
  }
  if (!cands.length) return;
  const c = pick(cands);
  const sq = (G.squadSeq = (G.squadSeq || 1) + 1);
  const spots = openAround(c[0], c[1], row[2].length, 4);
  spots.forEach((s, i) => {
    const b = spawnBot(row[2][i], s[0], s[1], { squad: sq });
    b.aware = 45;
    b.hunter = 1;
  });
  fx({ k: 'sfx', s: 'hunters' });
  log(reason || 'A repo crew has been dispatched.', 'warn');
  hint(
    'hunters',
    'Repo crews come when your Wanted level is high. It drops if you stay quiet, and you can wipe it at a terminal.'
  );
}
