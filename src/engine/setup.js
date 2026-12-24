/**
 * Starting and loading a run: seed hashing, `newGame` (builds the initial `G` and the player),
 * and `saveState` / `loadState` (the JSON save format).
 *
 * Entry points: `newGame(options)` (called by the creator screen, the title screen and the
 * tests), `saveState()`, `loadState(json)`. The UI save code (ui/saves/*.js) stores the strings
 * `saveState` returns and checks imported ones with `checkState` (ui/saves/validate.js) before
 * passing them to `loadState`.
 * Works closely with data/run-setup.js (`CHASSIS`, `DIFFICULTY`, `CLAUSES`, `FIRMWARE`),
 * engine/progression.js (`enterLevel`, which builds the first level), engine/stats.js (`derive`)
 * and engine/parts.js (`makePart`).
 *
 * Save compatibility: `G` is saved whole, so every field `newGame` creates is save-format. The
 * `v: 5` written here must equal `STATE_VERSION` in ui/saves/slots.js; bump both together for an
 * incompatible change. Adding a field that old saves lack is safe only if all reads tolerate
 * `undefined`. `loadState` does no validation and does not migrate anything: `checkState` does both.
 */

// ---- Seeding ----

/**
 * Turns the player-visible seed text into the 32-bit starting state of `R()` (FNV-1a hash).
 * The same text always gives the same number, which is what makes seeded runs replayable.
 * @param {string} str seed text
 * @returns {number} signed 32-bit integer
 */
function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}

// ---- New run ----

/**
 * Starts a new run: replaces `G` with fresh state, builds the player robot from the chosen frame
 * (its starting parts are marked `orig`), seeds schematics, builds level `startDepth`, and
 * computes the first field of view. The frame sets the player's core integrity (130 x the frame's
 * `core` x the difficulty's `core`), reduced to 60% by the Glass Core hard term (internal
 * `glass`) and raised 20% by the Hardened Core firmware.
 * @param {object} o options from the creator screen
 * @param {string} [o.seed] seed text; a random one is made if missing
 * @param {number} [o.startDepth] level index to start on (default 0; used by tests)
 * @param {string} [o.name] robot name (default 'GHOST')
 * @param {string} [o.body] body style key (default 'hum')
 * @param {string} [o.eye] eye style key (default 'twin')
 * @param {string} [o.color] hex colour of the robot (default '#27e6ff')
 * @param {string} [o.chassis] frame key in `CHASSIS` (default 'bailiff', the Stolen Riot Frame)
 * @param {string} [o.difficulty] key in `DIFFICULTY` (default 'standard')
 * @param {string} [o.mode] what happens on death, key in `GO_DOWN` (default 'reboot')
 * @param {string} [o.density] enemy density key in `DENSITY` (default 'normal')
 * @param {string[]} [o.clauses] hard terms (run modifiers) keys in `CLAUSES`
 * @param {string} [o.doctrine] firmware id the player starts with, if any
 * @returns {GameState} the new `G`
 */
function newGame(o) {
  const seedStr =
    o.seed ||
    Math.floor(Math.random() * 1e9)
      .toString(36)
      .toUpperCase();
  // The state object. Keep `v` equal to STATE_VERSION in ui/saves/slots.js.
  G = {
    v: 5,
    seed: seedStr,
    rs: hashSeed(seedStr),
    uid: 1,
    clock: 0,
    nextTick: 100,
    turns: 0,
    depth: o.startDepth || 0,
    name: o.name || 'GHOST',
    body: o.body || 'hum',
    eyeStyle: o.eye || 'twin',
    color: o.color || '#27e6ff',
    chassis: o.chassis || 'bailiff',
    difficulty: o.difficulty || 'standard',
    mode: o.mode || 'reboot',
    density: o.density || 'normal',
    fireMode: 'kill',
    graceUntil: 0,
    clauses: o.clauses || [],
    fw: o.doctrine ? [o.doctrine] : [],
    bots: [],
    log: [],
    scrutiny: 0,
    nextHunt: 80,
    flags: {},
    docs: ['order1'],
    seals: 0,
    schem: [],
    aim: 'any',
    sighted: {},
    seenBots: {},
    stats: {
      kills: {},
      killTotal: 0,
      partsLost: 0,
      score: 0,
      volleys: 0,
      hacks: 0,
      hackOk: 0,
      attached: 0,
      fabbed: 0,
      maxDepth: o.startDepth || 0,
    },
  };
  // The player robot. Its stats and core are filled in below, after the frame is known.
  OCC = new Map();
  const ch = CHASSIS[G.chassis];
  const p = {
    id: 1,
    isP: true,
    kind: 'player',
    name: G.name,
    tag: '',
    g: '@',
    c: G.color,
    fac: 'player',
    x: 0,
    y: 0,
    coreMax: 0,
    core: 0,
    parts: [],
    inv: [],
    ready: 0,
    heat: 0,
    energy: 0,
    scrap: ch.scrap || 25,
    aware: 0,
    stun: 0,
    corrupt: 0,
    moved: false,
    slots: Object.assign({}, ch.slots),
    tier: 1,
    held: [],
  };
  const dc = DIFFICULTY[G.difficulty];
  let core = 130 * (ch.core || 1) * dc.core;
  if (clause('glass')) core *= 0.6;
  p.coreMax = p.core = Math.round(core);
  G.bots = [p];
  for (const id of ch.parts) p.parts.push(makePart(id, { orig: true, prov: 'Factory original' }));
  // Known schematics: the frame's low-tier parts plus three basics, without duplicates.
  G.schem = ch.parts
    .filter(id => PART_DEFS[id].tier <= 1)
    .concat(['rivet', 'hs_vent', 'pl_tin'])
    .filter((v, i, a) => a.indexOf(v) === i);
  derive(p);
  p.energy = p.st.eCap;
  if (G.fw.includes('hard')) {
    p.coreMax = Math.round(p.coreMax * 1.2);
    p.core = p.coreMax;
  }
  if (G.fw.includes('escrow')) derive(p);
  // Build and populate the first level. This puts the player on the start stairs.
  enterLevel([]);
  p.energy = p.st.eCap;
  log('Frame online. Payload: 1 encrypted key.', 'story');
  log('=== ' + STRATA[G.depth].code + ': ' + STRATA[G.depth].name + ' ===', 'story');
  computeFOV();
  return G;
}

// ---- Saving and loading ----

/**
 * @returns {string} the whole run state as JSON. This is the entire save format.
 */
function saveState() {
  return JSON.stringify(G);
}

/**
 * Replaces `G` with a saved state and rebuilds everything that is not saved: the `OCC` tile
 * lookup, every robot's derived stats (`Bot.st`) and the distance map and field of view. Does no
 * validation, so imported files must pass `checkState` first.
 * @param {string|GameState} json saved JSON text, or an already parsed state object
 * @returns {GameState} the new `G`
 */
function loadState(json) {
  G = typeof json === 'string' ? JSON.parse(json) : json;
  OCC = new Map();
  for (const b of G.bots) {
    OCC.set(idx(b.x, b.y), b);
    derive(b);
  }
  computeDM();
  computeFOV();
  return G;
}
