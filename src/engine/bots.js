/**
 * Robot creation, factions and movement bookkeeping.
 *
 * Entry points: `spawnBot` (every non-player robot comes from here; the player is built in
 * `newGame`), `hostile` (who may attack whom), and `moveBot` (the only safe way to change a
 * robot's tile).
 * Works closely with data/robots.js (`BOTS`), engine/parts.js (`makePart`), engine/stats.js
 * (`derive`), engine/populate.js (decides what to spawn) and engine/ai.js (acts on robots).
 *
 * Rules: robots are plain JSON saved in `G.bots`, so field names are save-format (see `Bot` in
 * src/types.js). The `OCC` tile lookup in core.js must always match each robot's `x`, `y`, so
 * never assign `b.x` or `b.y` directly; call `moveBot`.
 */

// ---- Spawning ----

/**
 * Creates a robot from a `BOTS` row, gives it its starting parts, derives its stats, and adds it
 * to `G.bots` and `OCC`. Draws from `R()` for the serial number, the first action delay and, for
 * carriers, the held part, in that order.
 * @param {string} kind key of `BOTS`
 * @param {number} x tile column; the caller must have checked the tile is open
 * @param {number} y tile row
 * @param {object} [opts]
 * @param {string} [opts.fac] faction override (for example 'ally' for the player's drone)
 * @param {string} [opts.ai] behaviour override
 * @param {number} [opts.squad] squad number so squad members stay together
 * @returns {Bot} the new robot
 */
function spawnBot(kind, x, y, opts = {}) {
  const def = BOTS[kind];
  G.nextBotId = (G.nextBotId || 1) + 1;
  const num = 100 + Math.floor(R() * 899);
  const b = {
    id: G.nextBotId,
    kind,
    name: def.name,
    tag: def.boss ? '' : '-' + num,
    g: def.g,
    c: def.c,
    fac: opts.fac || def.fac,
    ai: opts.ai || def.ai,
    tier: def.tier,
    x,
    y,
    core: def.core,
    coreMax: def.core,
    parts: [],
    ready: G.clock + rint(0, 90),
    heat: 0,
    aware: 0,
    stun: 0,
    corrupt: 0,
    moved: false,
    squad: opts.squad || 0,
    immobile: def.immobile ? 1 : 0,
    boss: def.boss ? 1 : 0,
    held: [],
    lastHit: 0,
  };
  // Difficulty scales enemy core integrity; allies and civilians are exempt.
  if (b.fac !== 'ally' && b.fac !== 'civil' && diff().eCore) {
    b.core = b.coreMax = Math.round(b.core * diff().eCore);
  }
  // Starting parts, labelled so the player sees whose parts they can pull out.
  for (const id of def.parts) {
    const p = makePart(id, { prov: 'Taken from ' + b.name + b.tag });
    b.parts.push(p);
  }
  // Carriers also hold one loose part that drops on death.
  if (def.carries)
    b.held.push(randomPart(Math.min(8, G.depth + 2), { prov: 'Carried by ' + b.name + b.tag }));
  derive(b);
  G.bots.push(b);
  OCC.set(idx(x, y), b);
  return b;
}

// ---- Factions ----

/**
 * Collapses factions into the groups used for hostility: the player and its allies form 'p'.
 * Every other faction is its own group.
 * @param {Bot} b the robot
 * @returns {string} group name
 */
function group(b) {
  return b.isP || b.fac === 'ally' ? 'p' : b.fac;
}

/**
 * Whether robot `a` will attack robot `b`. Disabled robots and same-group robots never fight.
 * Civilians only fight back against the player's group, and only after being attacked
 * (`ang`). The player's group only targets civilians that are angry; feral robots attack
 * civilians. All other faction pairs are hostile. The answer is not symmetric:
 * `hostile(civ, feral)` is false but `hostile(feral, civ)` is true.
 * @param {Bot} a the would-be attacker
 * @param {Bot} b the would-be target
 * @returns {boolean}
 */
function hostile(a, b) {
  if (a.disabled || b.disabled) return false;
  const ga = group(a),
    gb = group(b);
  if (ga === gb) return false;
  if (ga === 'civil') return gb === 'p' ? !!a.ang : false;
  if (gb === 'civil') return ga === 'p' ? !!b.ang : ga === 'feral';
  return true;
}

// ---- Movement ----

/**
 * Moves a robot to a new tile and keeps the `OCC` lookup in sync. It does no checks, so the
 * caller must already know the tile is open.
 * @param {Bot} b the robot to move
 * @param {number} x destination tile column
 * @param {number} y destination tile row
 */
function moveBot(b, x, y) {
  OCC.delete(idx(b.x, b.y));
  b.x = x;
  b.y = y;
  OCC.set(idx(x, y), b);
}
