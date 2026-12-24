/**
 * Strict validation of saved and imported runs. Nothing from a file, a paste or browser storage
 * may reach the game or the page until it has passed here.
 *
 * Entry points: `parseImport(text)` (file or pasted text to a checked preview object),
 * `checkState(s)` (one run state; also called before loading a slot) and the two sanitizers
 * `sanitizeCfg` and `sanitizeArchive` for the other parts of a backup. Every check failure is a
 * `SaveError` whose message completes the sentence "That file could not be imported because ...".
 *
 * Why it is strict: text from saves (robot names, log lines, part ids, uids, colors) is later
 * placed into innerHTML templates, `data-a` attributes and inline styles. A hand-edited file
 * could otherwise inject markup or script, or crash the engine with missing fields. The engine
 * code does not defend against that itself, so this file is the only gate.
 *
 * Works closely with slots.js (STATE_VERSION, HEX, SLOT_KEYS, MAX_IMPORT, summarize), files.js
 * (the format being parsed) and screen.js (callers). It reads many data tables (PART_DEFS,
 * AFFIXES, DOCS, ENCOUNTERS, STRATA, CHASSIS, DIFFICULTY, CLAUSES, FIRMWARE, BOTS, SKINS) and
 * the engine's `loadState`, so a new field in `G` usually needs a rule here too.
 *
 * Rules before editing: add checks, never loosen them casually; bump STATE_VERSION in slots.js
 * when old saves can no longer be loaded. See docs/Save-format.md for every rule and its reason.
 */

// ---- Errors and primitives ----

/**
 * Error thrown for any rejected save. The message is shown to the player, so it must be plain
 * English that fits after "because". Other exception types mean a real bug and are not caught
 * as save problems.
 */
class SaveError extends Error {}

/**
 * Rejects the save.
 * @param {string} msg player-readable reason, phrased to follow "because"
 * @throws {SaveError} always
 */
const bad = msg => {
  throw new SaveError(msg);
};

/**
 * True only for real, finite numbers. Excludes NaN, Infinity and numeric strings, which would
 * poison engine arithmetic or comparisons.
 * @param {*} v any value
 * @returns {boolean}
 */
const isNum = v => typeof v === 'number' && isFinite(v);

// ---- Deep scan of all text ----

/**
 * Walks a whole state and rejects dangerous text and structure anywhere in it.
 * Rejects: any string containing `<` or longer than 2000 characters; any string containing a
 * double quote unless it sits under a key named `text` (log lines); the keys `__proto__`,
 * `constructor` and `prototype`; nesting deeper than 12 levels. Arrays pass their parent key
 * down to their elements, so `log[i].text` is the one place quotes are allowed.
 * @param {*} v the value to check
 * @param {number} [depth] current nesting depth; callers leave this at 0
 * @param {string} [key] name of the object key holding `v`, used for the quote rule
 */
function scan(v, depth = 0, key = '') {
  if (depth > 12) bad('it is nested too deeply');
  if (typeof v === 'string') {
    if (v.includes('<') || v.length > 2000) bad('it contains text the game cannot accept');
    /* Only log lines legitimately hold double quotes, and those are always escaped when shown. */
    if (v.includes('"') && key !== 'text') bad('it contains text the game cannot accept');
    return;
  }
  if (Array.isArray(v)) {
    for (const x of v) scan(x, depth + 1, key);
    return;
  }
  if (v && typeof v === 'object')
    for (const k of Object.keys(v)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype')
        bad('it contains an invalid field');
      scan(v[k], depth + 1, k);
    }
}

// ---- Parts and machines ----

/**
 * Checks one part (equipped, carried, held by a robot, or lying on the floor) against its
 * definition in PART_DEFS. The id must exist, and slot, damage type, part type and weapon class
 * must match the definition. Integrity and max must be sane numbers, and the uid must be a whole
 * number because it is written into `data-a` attributes. Affix and refit ids must exist, and
 * weapons need a two-number `dmg` range.
 * @param {Part} q the part to check
 * @throws {SaveError} if anything is wrong
 */
function checkPart(q) {
  if (!q || typeof q !== 'object') bad('a part is damaged');
  const d = PART_DEFS[q.id];
  if (!d) bad('it lists a part this version does not have');
  if (q.slot !== d.slot || q.kind !== d.kind || !isNum(q.integ) || !isNum(q.max) || q.max <= 0)
    bad('a part is damaged');
  /* The uid goes into page markup, so it must be a plain whole number. */
  if (!Number.isInteger(q.uid)) bad('a part is damaged');
  if (q.baseMax != null && (!isNum(q.baseMax) || q.baseMax <= 0)) bad('a part is damaged');
  if (q.dt !== d.dt || q.ptype !== d.ptype || q.wclass !== d.wclass) bad('a part is damaged');
  for (const k of ['affix', 'refit']) if (q[k] != null && !AFFIXES[q[k]]) bad('a part is damaged');
  if (d.dmg && (!Array.isArray(q.dmg) || q.dmg.length !== 2 || !q.dmg.every(isNum)))
    bad('a weapon is damaged');
}

/**
 * Machine `type` values the game can place on a map: data terminal, fabricator, repair bay,
 * scrap machine, coolant vent, capacitor, character (npc), Root console (`lectern`) and lamp.
 * @type {string[]}
 */
const MACHINE_TYPES = [
  'terminal',
  'fab',
  'repair',
  'scrap',
  'coolant',
  'cap',
  'npc',
  'lectern',
  'lamp',
];

/**
 * Checks one map machine: integer in-bounds position, a known type, an integer id if present,
 * and the extra fields the engine reads for terminals, characters, repair bays, coolant vents and
 * capacitors.
 * @param {Machine} k the machine to check
 * @throws {SaveError} if anything is wrong
 */
function checkMachine(k) {
  if (
    !k ||
    !Number.isInteger(k.x) ||
    !Number.isInteger(k.y) ||
    !inb(k.x, k.y) ||
    !MACHINE_TYPES.includes(k.type)
  )
    bad('a machine is damaged');
  if (k.id != null && !Number.isInteger(k.id)) bad('a machine is damaged');
  if (k.type === 'terminal') {
    if (!k.used || typeof k.used !== 'object' || !isNum(k.tier) || !isNum(k.trace))
      bad('a terminal is damaged');
    for (const f of ['doc', 'doc2']) if (k[f] != null && !DOCS[k[f]]) bad('a terminal is damaged');
  }
  if (k.type === 'npc' && !ENCOUNTERS[k.enc]) bad('a character on the map is damaged');
  if (k.type === 'repair' && (!isNum(k.charges) || !isNum(k.coreCharges)))
    bad('a repair bay is damaged');
  if (k.type === 'coolant' && !isNum(k.charges)) bad('a coolant vent is damaged');
  if (k.type === 'cap' && !isNum(k.hp)) bad('a capacitor is damaged');
}

// ---- Whole-run check ----

/**
 * Validates one complete run state. Throws on the first problem found; returns normally only if
 * the state is safe to load. In order, it checks:
 * 1. version (exact match with STATE_VERSION) and the deep text scan;
 * 2. the run is still in progress (not `over` or `ending`);
 * 3. level index, frame, difficulty, id lists, numeric counters, color, and flags/stats/log;
 * 4. the map: array sizes, tile codes, rooms, floor items, machines and traps;
 * 5. targeting mode and optional settings, and the pending takedown and level-up (`pending`) data;
 * 6. every robot: position, uniqueness of tile, numeric fields, kind, color and parts;
 * 7. the player robot's inventory, energy, scrap (`scrap`) and slot counts;
 * 8. a real trial load through the engine, after which the previous game is put back.
 * @param {GameState} s parsed state, not yet trusted
 * @throws {SaveError} with a player-readable reason
 */
function checkState(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) bad('it has no run in it');
  if (s.v > STATE_VERSION) bad('it was made by a newer version of the game');
  scan(s);
  try {
    migrateState(s);
  } catch (e) {
    bad('it is damaged');
  }
  if (s.v !== STATE_VERSION) bad('it was made by an older, incompatible version of the game');
  if (s.over || s.ending) bad('that run has already finished');
  if (!Number.isInteger(s.depth) || s.depth < 0 || s.depth >= STRATA.length)
    bad('its level is invalid');
  if (!CHASSIS[s.chassis] || !DIFFICULTY[s.difficulty]) bad('its frame or difficulty is invalid');
  for (const [list, table] of [
    [s.clauses, CLAUSES],
    [s.fw, FIRMWARE],
    [s.docs, DOCS],
    [s.schem, PART_DEFS],
  ]) {
    if (!Array.isArray(list) || !list.every(k => table[k]))
      bad('its upgrade or record lists are damaged');
  }
  for (const k of ['rs', 'clock', 'nextTick', 'turns', 'scrutiny', 'nextHunt', 'seals'])
    if (!isNum(s[k])) bad('its counters are damaged');
  if (!HEX.test(s.color || '')) bad('its robot color is invalid');
  if (
    !s.flags ||
    typeof s.flags !== 'object' ||
    !s.stats ||
    typeof s.stats !== 'object' ||
    !Array.isArray(s.log)
  )
    bad('its run data is damaged');
  // Map shape: tiles and explored flags are one entry per cell of the MW x MH grid.
  const m = s.map;
  if (
    !m ||
    !Array.isArray(m.t) ||
    m.t.length !== MW * MH ||
    !Array.isArray(m.ex) ||
    m.ex.length !== MW * MH
  )
    bad('its map is damaged');
  if (!m.t.every(v => Number.isInteger(v) && v >= 0 && v <= 10)) bad('its map is damaged');
  if (![m.rooms, m.items, m.mach, m.traps].every(Array.isArray) || !m.rooms.length)
    bad('its map is damaged');
  for (const it of m.items) {
    // Floor items are either a part or a pile of scrap (`scrap`).
    if (!Number.isInteger(it.x) || !Number.isInteger(it.y) || !inb(it.x, it.y))
      bad('a floor item is damaged');
    if (it.part) checkPart(it.part);
    else if (!isNum(it.scrap)) bad('a floor item is damaged');
  }
  m.mach.forEach(checkMachine);
  for (const tr of m.traps)
    if (!tr || !Number.isInteger(tr.x) || !Number.isInteger(tr.y) || !inb(tr.x, tr.y))
      bad('a trap is damaged');
  // Optional settings: absent is fine (older runs), present must be a known value.
  if (!AIMS.includes(s.aim)) bad('its targeting mode is invalid');
  if (s.mode != null && !GO_DOWN[s.mode]) bad('its settings are invalid');
  if (s.density != null && !DENSITY[s.density]) bad('its settings are invalid');
  if (s.fireMode != null && !['kill', 'disable'].includes(s.fireMode))
    bad('its settings are invalid');
  if (s.pendingDown != null) {
    const d = s.pendingDown;
    if (
      typeof d !== 'object' ||
      !Array.isArray(d.parts) ||
      !Array.isArray(d.kept) ||
      !Array.isArray(d.issued)
    )
      bad('its takedown data is damaged');
  }
  if (s.pending != null) {
    const pd = s.pending;
    if (
      typeof pd !== 'object' ||
      !Number.isInteger(pd.slots) ||
      !Array.isArray(pd.fwChoices) ||
      !pd.fwChoices.every(k => FIRMWARE[k])
    )
      bad('its level-up data is damaged');
  }
  // Robots: the first must be the player. Two robots on one tile would break the occupancy map.
  if (!Array.isArray(s.bots) || !s.bots.length || !s.bots[0].isP) bad('it has no player robot');
  const seen = new Set();
  s.bots.forEach((b, i) => {
    if (!Number.isInteger(b.x) || !Number.isInteger(b.y) || !inb(b.x, b.y))
      bad('a robot is off the map');
    const at = b.x + b.y * MW;
    if (seen.has(at)) bad('two robots share a tile');
    seen.add(at);
    if (!Number.isInteger(b.id)) bad('a robot is damaged');
    if (
      !isNum(b.core) ||
      !isNum(b.coreMax) ||
      b.coreMax <= 0 ||
      !isNum(b.ready) ||
      !Array.isArray(b.parts)
    )
      bad('a robot is damaged');
    // Index 0 is the player and has no `kind` in BOTS.
    if (i > 0 && !BOTS[b.kind]) bad('it lists a robot this version does not have');
    if (b.c && !HEX.test(b.c)) bad('a robot color is invalid');
    b.parts.forEach(checkPart);
    (b.held || []).forEach(checkPart);
  });
  // Player-only fields. Slot counts of 0..60 are generous bounds for the four part slot types.
  const p = s.bots[0];
  if (!Array.isArray(p.inv) || !isNum(p.energy) || !isNum(p.scrap) || !p.slots)
    bad('the player robot is damaged');
  p.inv.forEach(checkPart);
  for (const k in SLOT_INFO)
    if (!Number.isInteger(p.slots[k]) || p.slots[k] < 0 || p.slots[k] > 60)
      bad('its slots are damaged');
  // Trial load: runs the engine's own loader, stat derivation, sprite build and terminal command
  // list on a copy, so a state that passes the shape checks but still crashes is caught here. The
  // `finally` restores the game that was running (or clears occupancy state if there was none).
  const prev = G;
  try {
    loadState(JSON.parse(JSON.stringify(s)));
    G.bots.forEach(derive);
    botSprite(player(), { x: player().x, y: player().y });
    Game.terminalCommands({ used: {}, tier: 1, trace: 0 });
  } catch (e) {
    if (e instanceof SaveError) throw e;
    bad('it would not load');
  } finally {
    G = prev;
    if (G) loadState(G);
    else {
      OCC = new Map();
      SCAN = [];
    }
  }
}

// ---- Settings and archive from backups ----

/**
 * Filters imported settings down to known keys whose value has the same type as the default in
 * DEF_CFG, then drops or clamps values outside their allowed set (skin, hand, dial, motion,
 * deck, tile size 14..46, volumes 0..1). The `seen` hint record is skipped here and handled by
 * the caller. Unknown keys are discarded so a file cannot add arbitrary settings.
 * @param {*} c settings object from a backup file
 * @returns {Object} a safe partial settings object (possibly empty)
 */
function sanitizeCfg(c) {
  const out = {};
  if (!c || typeof c !== 'object') return out;
  for (const k of Object.keys(DEF_CFG)) {
    if (!(k in c) || k === 'seen') continue;
    if (typeof c[k] === typeof DEF_CFG[k]) out[k] = c[k];
  }
  if (out.skin && !SKINS[out.skin]) delete out.skin;
  if (out.hand && !['left', 'right'].includes(out.hand)) delete out.hand;
  if (out.dial && !['s', 'm', 'l'].includes(out.dial)) delete out.dial;
  if (out.motion && !['full', 'low'].includes(out.motion)) delete out.motion;
  if (out.deck && out.deck !== 'dock') delete out.deck;
  if ('tile' in out) out.tile = clamp(out.tile, 14, 46);
  for (const k of ['volume', 'musicVol']) if (k in out) out[k] = clamp(out[k], 0, 1);
  return out;
}

/**
 * Cleans the past-runs list from a backup: at most 30 entries, each reduced to the known fields
 * as strings cut to 120 characters, plus a numeric score. Anything else is discarded.
 * @param {*} a archive array from a backup file
 * @returns {Object[]} safe archive records (possibly empty)
 */
function sanitizeArchive(a) {
  if (!Array.isArray(a)) return [];
  return a
    .slice(0, 30)
    .filter(r => r && typeof r === 'object')
    .map(r => {
      const o = {};
      for (const k of ['name', 'frame', 'result', 'depth', 'seed', 'diff'])
        o[k] = String(r[k] == null ? '' : r[k]).slice(0, 120);
      o.score = isNum(r.score) ? r.score : 0;
      return o;
    });
}

// ---- File import ----

/**
 * Turns file text into a checked import, or throws SaveError with a plain reason.
 * Accepts a run file (`kind: 'run'`), a backup (`kind: 'backup'`), or a bare game state, which is
 * wrapped as a run file. In a backup, each run that fails checkState is skipped and listed in
 * `skipped` instead of failing the whole file.
 * @param {string} text the file contents
 * @returns {{kind: 'run', state: GameState, meta: Object, exportedAt: ?string} |
 *   {kind: 'backup', runs: Object<string, GameState>, skipped: string[], settings: Object,
 *   seen: ?Object, archive: Object[], exportedAt: ?string}} the checked import, shown by
 *   importPreview in screen.js
 * @throws {SaveError} if the text is too large, not JSON, not a Deathstack save, or from a newer
 *   version
 */
function parseImport(text) {
  if (text.length > MAX_IMPORT) bad('the file is too large to be a save');
  let o;
  try {
    o = JSON.parse(text.replace(/^﻿/, ''));
  } catch (e) {
    bad('it is not valid JSON');
  }
  if (!o || typeof o !== 'object') bad('it is not a Deathstack save');
  /* A bare game state is accepted too. */
  if (o.format === undefined && o.v !== undefined && o.bots)
    o = { format: SAVE_FORMAT, formatVersion: 1, kind: 'run', state: o };
  // Files from before the game was renamed say deadstack-save.
  if (o.format !== SAVE_FORMAT && o.format !== 'deadstack-save') bad('it is not a Deathstack save');
  if (o.formatVersion > SAVE_FORMAT_VERSION) bad('it was made by a newer version of the game');
  if (o.kind === 'run') {
    checkState(o.state);
    return { kind: 'run', state: o.state, meta: summarize(o.state), exportedAt: o.exportedAt };
  }
  if (o.kind === 'backup') {
    const runs = {},
      skipped = [];
    for (const k of ['autosave', ...SLOT_KEYS]) {
      const st = o.runs && o.runs[k];
      if (!st) continue;
      try {
        checkState(st);
        runs[k] = st;
      } catch (e) {
        if (!(e instanceof SaveError)) throw e;
        skipped.push(slotName(k) + ': ' + e.message);
      }
    }
    return {
      kind: 'backup',
      runs,
      skipped,
      settings: sanitizeCfg(o.settings),
      seen: o.settings && typeof o.settings.seen === 'object' ? o.settings.seen : null,
      archive: sanitizeArchive(o.archive),
      exportedAt: o.exportedAt,
    };
  }
  bad('it is not a Deathstack save');
}
