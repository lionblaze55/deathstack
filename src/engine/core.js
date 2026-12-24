/**
 * Engine foundation: the shared global state, the tile and map constants, the seeded random
 * generator, the engine-to-UI `Hook` callbacks, and small lookup helpers used everywhere.
 *
 * Everything here is a plain global in one shared script scope (no modules). This file loads
 * after the data tables and before every other engine file, so later files may use these names
 * freely, but nothing here may call into a later file at load time.
 *
 * Rules a maintainer must know:
 * - All run state lives in `G` (see `GameState` in src/types.js) and is saved as JSON. Anything
 *   kept outside `G` (`FX`, `VIS`, `SCAN`, `OCC`, `DM`, `fxDelay`) is derived or transient and
 *   is rebuilt by `loadState`, `computeFOV` and `computeDM`, never saved.
 * - All randomness must come from `R()`, which is seeded from `G.rs`. Using `Math.random` in game
 *   rules breaks exact replay. Changing the number or order of `R()` calls changes every
 *   seeded run.
 * - The engine has no DOM. It reaches the UI only through `Hook`, which src/ui/hooks.js
 *   overrides in the browser.
 *
 * Works closely with: engine/setup.js (`newGame`, `loadState`), engine/vision.js (fills `VIS`,
 * `SCAN`, `DM`), engine/bots.js (keeps `OCC` in sync) and engine/api.js (the `Game` facade).
 */

// ---- Map constants ----

/**
 * Tile type codes stored in `GameMap.t`. These numbers are saved, so never renumber them (the
 * save validator accepts 0 to 10). VOID is outside the map. VAULT is a locked vault door. HARD
 * is indestructible wall (map border and final-room trim). UP is the exit stairs to the next
 * level and DOWN is the arrival stairs, where the player starts. CONDUIT is a walkable floor
 * decoration.
 */
const T = {
  VOID: 0,
  WALL: 1,
  FLOOR: 2,
  DOOR: 3,
  VAULT: 4,
  UP: 5,
  DOWN: 6,
  RUBBLE: 7,
  GLASS: 8,
  HARD: 9,
  CONDUIT: 10,
};

/** Map width and height in tiles. Every map is exactly 64 x 64; the save validator checks it. */
const MW = 64,
  MH = 64;

// ---- Exposure levels ----

/**
 * Named bands of Exposure (internal name `scrutiny`, `G.scrutiny`, 0 to 100). `at` is the lowest
 * Exposure value in the band; `name` and `note` are shown in the HUD. The last row whose `at` is
 * at or below the current value applies (see `scrLevel` in exposure.js).
 */
const SCR_LEVELS = [
  { at: 0, name: 'CLEAN', note: 'No one is looking for you yet.' },
  { at: 25, name: 'FLAGGED', note: 'Repo crews may be sent.' },
  { at: 50, name: 'WANTED', note: 'Repo crews arrive regularly.' },
  { at: 75, name: 'KILL ORDER', note: 'The Landlord knows where you are.' },
];

// ---- Math helpers ----

/**
 * Limits a number to a range.
 * @param {number} v the value
 * @param {number} a lowest allowed result
 * @param {number} b highest allowed result
 * @returns {number} `v`, or the nearest bound if it is outside
 */
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * Chebyshev distance: the number of king moves between two tiles (diagonals cost 1, the same as
 * movement does).
 * @param {number} a x of the first tile
 * @param {number} b y of the first tile
 * @param {number} c x of the second tile
 * @param {number} d y of the second tile
 * @returns {number} distance in tiles
 */
const cheb = (a, b, c, d) => Math.max(Math.abs(a - c), Math.abs(b - d));

/** The eight neighbour offsets as [dx, dy], clockwise from north. Used for moves and fills. */
const DIRS = [
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
];

// ---- Global run state ----

/**
 * The whole run state (`GameState`), or null before a run starts. Replaced by `newGame` and
 * `loadState`. Plain JSON so a save is just `JSON.stringify(G)`.
 * @type {GameState|null}
 */
let G = null;

/**
 * Queue of visual and sound effects the engine emits through `fx()`, such as tracers, blasts and
 * floating numbers. Each entry has a kind `k` (for example 'blast', 'num', 'sfx'), usually tile
 * coordinates, and a start delay `d`. The renderer (render/view.js) drains it every frame. Not
 * saved. Capped at 200 entries.
 * @type {object[]}
 */
let FX = [];

/**
 * Field-of-view mask for the player: 1 where the tile is visible right now, else 0. Index is
 * `x + y*MW`. Refilled by `computeFOV`. Not saved.
 * @type {Uint8Array}
 */
let VIS = new Uint8Array(MW * MH);

/**
 * Robots shown on the map as blips although the player cannot see their tile: allies, robots in
 * scanner range, tracked thieves, and everything during a census. Set by `computeFOV`. Not saved.
 * @type {Bot[]}
 */
let SCAN = [];

/**
 * Occupancy lookup from tile index (`idx(x, y)`) to the robot standing there. It must be updated
 * whenever a robot is spawned, moved or removed (`spawnBot`, `moveBot`), and is rebuilt from
 * `G.bots` by `newGame`, `loadState` and level changes. Not saved.
 * @type {Map<number, Bot>}
 */
let OCC = new Map();

/**
 * Distance map from the player: walking steps to each tile, or -1 if unreachable. Index is
 * `x + y*MW`. Refilled by `computeDM`; used to place hunter squads away from the player. Not saved.
 * @type {Int16Array}
 */
let DM = new Int16Array(MW * MH);

/**
 * Delay in milliseconds given to the next effect queued by `fx()`. Volley and AI code raise it
 * between shots so tracers and blasts play one after another, and reset it to 0 afterwards.
 * @type {number}
 */
let fxDelay = 0;

// ---- Engine to UI hooks ----

/**
 * Callbacks the engine uses to reach the UI. These defaults do nothing, so the engine runs
 * headless. src/ui/hooks.js replaces them in the browser. `item` and `ending` are not called by
 * any current code. Hooks:
 * - gut(bot): the player bumped a disabled robot; open the gut sheet.
 * - knockdown(): the player's core failed in a non-iron mode; show the crash screen.
 * - hint(key, text): a one-time tip; the UI shows it once per key.
 * - machine(machine): the player bumped a machine; open its sheet.
 * - death(): the run ended in death (iron mode); show the death screen.
 * - story(key): a story beat ('magistrate' or 'magistrate_dead').
 * - ascend(): the player took the exit stairs; show the between-levels upgrade (ratify) screen.
 * - change(): run state changed; refresh the HUD and schedule an autosave.
 * - toast(text): show a short message.
 */
const Hook = {
  gut() {},
  knockdown() {},
  hint() {},
  machine() {},
  item() {},
  death() {},
  story() {},
  ascend() {},
  ending() {},
  change() {},
  toast() {},
};

// ---- Seeded random numbers ----

/**
 * The game's only source of randomness: a mulberry32 generator whose state is `G.rs`, so a run
 * with the same seed and the same inputs replays exactly. Advances `G.rs` on every call.
 * @returns {number} a float in [0, 1)
 */
function R() {
  G.rs = (G.rs + 0x6d2b79f5) | 0;
  let t = G.rs;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * Random whole number, inclusive at both ends.
 * @param {number} a lowest result
 * @param {number} b highest result
 * @returns {number}
 */
const rint = (a, b) => a + Math.floor(R() * (b - a + 1));

/**
 * Picks a random element of a non-empty array (one `R()` call).
 * @template T
 * @param {T[]} a the choices
 * @returns {T}
 */
const pick = a => a[Math.floor(R() * a.length)];

/**
 * A shuffled copy of a list (Fisher-Yates, seeded). Use this rather than `sort(() => R() - 0.5)`,
 * whose number of `R()` calls depends on the browser, so a seed could differ between browsers.
 * @param {Array} list the list to copy; it is not changed
 * @returns {Array} the items in random order
 */
function shuffled(list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Weighted random pick (one `R()` call). Calls `wf` on every item twice, once to sum and once to
 * walk, so `wf` must be cheap and give the same answer each time.
 * @template T
 * @param {T[]} items the choices
 * @param {(item: T) => number} wf returns the non-negative weight of an item
 * @returns {T} the chosen item (the last one if rounding runs off the end)
 */
function wpick(items, wf) {
  let s = 0;
  for (const i of items) s += wf(i);
  let r = R() * s;
  for (const i of items) {
    r -= wf(i);
    if (r <= 0) return i;
  }
  return items[items.length - 1];
}

// ---- Tile and map lookups ----

/**
 * Converts tile coordinates to the flat array index used by `GameMap.t`, `GameMap.ex`, `VIS`,
 * `DM` and `OCC`. Does not check bounds.
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {number}
 */
const idx = (x, y) => x + y * MW;

/**
 * Bounds check.
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {boolean} true if the tile is inside the 64 x 64 map
 */
const inb = (x, y) => x >= 0 && y >= 0 && x < MW && y < MH;

/**
 * Tile type at a position.
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {number} a `T` code, or `T.VOID` outside the map
 */
const tile = (x, y) => (inb(x, y) ? G.map.t[idx(x, y)] : T.VOID);

/**
 * Whether a tile type can be walked on, ignoring robots and machines. Floor, doors, stairs,
 * rubble and conduit count; walls, glass, vault doors and void do not.
 * @param {number} t a `T` code
 * @returns {boolean}
 */
const passable = t =>
  t === T.FLOOR || t === T.DOOR || t === T.UP || t === T.DOWN || t === T.RUBBLE || t === T.CONDUIT;

// ---- State shortcuts ----

/**
 * @returns {Bot} the player robot, always `G.bots[0]`
 */
const player = () => G.bots[0];

/**
 * @param {string} fw firmware id (key of `FIRMWARE`)
 * @returns {boolean} true if the player owns it
 */
const has = fw => G.fw.includes(fw);

/**
 * @param {string} c hard term id (key of `CLAUSES`)
 * @returns {boolean} true if this run was started with it
 */
const clause = c => G.clauses.includes(c);

/**
 * @returns {object} the `DIFFICULTY` row for the current run (damage, core and Exposure scaling)
 */
const diff = () => DIFFICULTY[G.difficulty];

// ---- Things on the map ----

/**
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {Machine|undefined} the live machine on that tile; destroyed machines are ignored
 */
const machAt = (x, y) => G.map.mach.find(m => m.x === x && m.y === y && !m.dead);

/**
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {Bot|undefined} the robot on that tile, from the `OCC` lookup
 */
const botAt = (x, y) => OCC.get(idx(x, y));

/**
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {Item|undefined} the first floor item on that tile
 */
const itemAt = (x, y) => G.map.items.find(i => i.x === x && i.y === y);

/**
 * Whether something can step onto a tile right now.
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {boolean} true if the tile is in bounds, walkable, and holds no robot or machine
 */
function isOpen(x, y) {
  return inb(x, y) && passable(tile(x, y)) && !botAt(x, y) && !machAt(x, y);
}

/**
 * Whether a tile blocks line of sight. Walls, hard walls, vault doors and void block. A closed
 * door blocks too, but a door with a robot standing in it is open. Glass does not block sight
 * (it does block shots; see `hasLOF`).
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {boolean}
 */
function opaque(x, y) {
  const t = tile(x, y);
  if (t === T.WALL || t === T.HARD || t === T.VOID || t === T.VAULT) return true;
  if (t === T.DOOR) return !botAt(x, y);
  return false;
}

// ---- Messages and effects ----

/**
 * Adds a line to the message log, keeping only the newest 400. The line records the turn number
 * (`G.clock` / 100).
 * @param {string} text the message
 * @param {string} [cat] category that sets its colour: 'sys' (default), 'story', 'good', 'bad'
 *   or 'warn'
 */
function log(text, cat) {
  G.log.push({ t: Math.floor(G.clock / 100), text, cat: cat || 'sys' });
  if (G.log.length > 400) G.log.shift();
}

/**
 * Queues a visual or sound effect for the renderer, stamping it with the current `fxDelay`.
 * Keeps only the newest 200 queued effects.
 * @param {{k: string, x?: number, y?: number}} o effect description; `k` is the kind and the
 *   other fields depend on it (see `initFx` in render/effects.js)
 */
function fx(o) {
  o.d = fxDelay;
  FX.push(o);
  if (FX.length > 200) FX.shift();
}

/**
 * Asks the UI to show a one-time tip.
 * @param {string} k tip id, so the UI can show each tip only once
 * @param {string} text the tip
 */
const hint = (k, text) => Hook.hint(k, text);
