/**
 * Shared tuning and helpers for working on parts away from the Fabricator: stripping and
 * recycling parts into scrap, and the pool of parts a workshop action may use.
 *
 * `WORK` is the tuning table for this file, kitbash.js and field-repair.js. The helpers
 * `nearMachine`, `takePart` and `givePart` are also used by those two files (and `givePart` by
 * gutting.js), and `workshopParts` by the bench UI. The UI is ui/sheets/bench.js (kitbash and
 * field repair) and ui/sheets/machines.js (recycler).
 *
 * Load order: manifest.json puts this file before kitbash.js and field-repair.js, and `WORK` is
 * a top-level const, so those files may only read it inside functions, not at load time.
 * Rules for editing: parts can live in the bag (`player().inv`) or lie on the floor next to the
 * player (`G.map.items`), and every workshop action must accept both.
 */

// ---- Tuning table ----

/**
 * Tuning numbers for stripping, kitbashing and field repair. Shares are fractions (0.4 = 40%).
 * Odds are in percentage points added to a chance that is then clamped.
 * - stripField: share of the Recycling Unit price paid when stripping by hand with no machine.
 * - schemMachine, schemField: chance (0..1) that stripping a part also teaches its schematic,
 *   at a Recycling Unit and by hand.
 * - kbBase: kitbash base odds indexed by number of parts combined (only 2..5 are valid).
 * - kbSameKind, kbSameId, kbBench, kbChop, kbFirmware: kitbash odds bonuses for parts of the
 *   same slot, identical parts, standing next to a Fabricator, the Chop Shop frame, and the
 *   Steady Solder firmware (internal `tinker`).
 * - kbBoost, kbBoostMax: odds per extra-scrap step, and the most steps allowed.
 * - kbJackpotShare: the jackpot is this share of the success chance, at least 1.
 * - kbCap: highest kitbash success chance in percent.
 * - kbRefund: share of the inputs' scrap value returned on a "refund" failure.
 * - patchShare: a field patch restores this share of the part's maximum integrity.
 * - patchCost: scrap per integrity point patched (x0.6 with a self-repair part).
 * - patchWear: share of the part's original maximum lost per patch (x0.5 with a self-repair part).
 * - patchWearFloor: patching never wears a part below this share of its original maximum.
 * - weldStep: core restored per emergency weld, as a share of max core.
 * - weldLevelCap: most core welding may restore on one level, as a share of max core.
 * - weldCeiling: core cannot be welded above this share of max core.
 * - weldCost: scrap per core point welded.
 */
const WORK = {
  stripField: 0.4 /* share of the recycler price you get with no machine */,
  schemMachine: 0.5,
  schemField: 0.15,
  kbBase: [0, 0, 16, 30, 42, 52],
  kbSameKind: 8,
  kbSameId: 10,
  kbBench: 12,
  kbChop: 8,
  kbFirmware: 10,
  kbBoost: 6,
  kbBoostMax: 3,
  kbJackpotShare: 0.15,
  kbCap: 80,
  kbRefund: 0.3,
  patchShare: 0.35,
  patchCost: 0.7,
  patchWear: 0.06,
  patchWearFloor: 0.4,
  weldStep: 0.1,
  weldLevelCap: 0.25,
  weldCeiling: 0.6,
  weldCost: 1,
};

// ---- Finding parts and machines ----

/**
 * Finds a machine of the given type on any of the tiles adjacent to the player.
 * @param {string} type machine type: 'fab', 'scrap', 'repair', 'coolant', 'terminal', etc.
 * @returns {Machine|null} the machine, or null if none is adjacent
 */
function nearMachine(type) {
  const p = player();
  for (const [a, b] of DIRS) {
    const k = machAt(p.x + a, p.y + b);
    if (k && k.type === type) return k;
  }
  return null;
}

/**
 * Parts lying on the floor on the player's tile or the 8 tiles around it.
 * @returns {Part[]}
 */
function floorPartsNear() {
  const p = player();
  return G.map.items.filter(i => i.part && cheb(i.x, i.y, p.x, p.y) <= 1).map(i => i.part);
}

/**
 * Every part a workshop action may use: the bag first, then nearby floor parts.
 * @returns {Part[]}
 */
function workshopParts() {
  return player().inv.concat(floorPartsNear());
}

/**
 * Removes a part from wherever it is, the bag or the floor items, so it can be consumed.
 * @param {Part} part the part object (matched by identity, not by id)
 * @returns {boolean} false if the part was in neither place
 */
function takePart(part) {
  const p = player();
  const i = p.inv.indexOf(part);
  if (i >= 0) {
    p.inv.splice(i, 1);
    return true;
  }
  const f = G.map.items.findIndex(it => it.part === part);
  if (f >= 0) {
    G.map.items.splice(f, 1);
    return true;
  }
  return false;
}

/**
 * Gives the player a part: into the bag if there is room, otherwise dropped near the player.
 * @param {Part} part the new part
 * @returns {'bag'|'floor'} where it ended up
 */
function givePart(part) {
  const p = player();
  if (p.inv.length < p.st.inv) {
    p.inv.push(part);
    return 'bag';
  }
  dropNear(p.x, p.y, { part });
  return 'floor';
}

// ---- Stripping and recycling ----

/**
 * Scrap a part would give if stripped: (6 + 7 per tier), scaled by condition from 60% (broken)
 * to 100% (intact), and by `WORK.stripField` if not at a Recycling Unit. At least 1.
 * @param {Part} part the part to price
 * @param {boolean} [atMachine] whether a Recycling Unit is adjacent; looked up if omitted
 * @returns {number} scrap
 */
function stripValue(part, atMachine) {
  const m = atMachine === undefined ? !!nearMachine('scrap') : atMachine;
  const cond = 0.6 + 0.4 * (part.integ / part.max);
  return Math.max(1, Math.round((6 + part.tier * 7) * cond * (m ? 1 : WORK.stripField)));
}

/**
 * Destroys a part for scrap. May also teach the part's schematic (see `WORK`). Scrap is capped
 * by the player's capacity (`st.scrapCap`). Takes 50 time units at a Recycling Unit, 60 by hand.
 * @param {Part} part the part to strip, from the bag or the floor
 * @returns {{full: true}|{scrap: number, schem: boolean, atMachine: boolean}|null} `{full}` if
 *   the player cannot carry more scrap; null if the part could not be found; otherwise the scrap
 *   gained (`scrap`), whether a schematic was learned, and whether a machine was used
 */
function stripPart(part) {
  const p = player();
  const room = p.st.scrapCap - p.scrap;
  if (room <= 0) return { full: true };
  const atMachine = !!nearMachine('scrap');
  const n = Math.min(room, stripValue(part, atMachine));
  if (!takePart(part)) return null;
  p.scrap += n;
  let schem = false;
  if (
    !G.schem.includes(part.id) &&
    !PART_DEFS[part.id].nodrop &&
    R() < (atMachine ? WORK.schemMachine : WORK.schemField)
  ) {
    G.schem.push(part.id);
    schem = true;
    log('Schematic recovered: ' + part.name + '.', 'good');
  }
  log((atMachine ? 'Recycled ' : 'Stripped ') + partName(part) + ' for ' + n + ' scrap.', 'sys');
  fx({ k: 'num', x: p.x, y: p.y, txt: '+' + n, c: '#9fd98b' });
  fx({ k: 'sfx', s: 'fab' });
  G.stats.stripped = (G.stats.stripped || 0) + 1;
  derive(p);
  advance(atMachine ? 50 : 60);
  return { scrap: n, schem, atMachine };
}
