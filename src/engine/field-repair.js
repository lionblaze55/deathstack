/**
 * Repair away from a Repair Bay: patching parts at the cost of permanent wear, rebuilding a
 * part from a donor part, emergency core welds, and the bay-side overhaul that removes wear.
 *
 * Wear model: a part's `max` can be lowered by patching. `baseMax` (set on the first patch,
 * absent before) remembers the maximum before wear, so `part.baseMax > part.max` means the part
 * is worn. Overhaul and a same-id donor restore `max` back to `baseMax`.
 *
 * Tuning numbers are in `WORK` (workshop.js, loaded earlier). `takePart` also comes from there.
 * The UI is ui/sheets/bench.js, and api.js exports these as `Game.*`. Each `*Info` function
 * previews a cost without changing anything, and its matching action function re-checks it.
 *
 * Rules for editing: saves keep `part.baseMax` and `G.map.coreWelded`, which is reset with each
 * new level because it lives on the map. The actions set `p.moved = false`, so a repair counts as
 * standing still for the Steady Hand firmware (internal id `steady`).
 */

// ---- Patching ----

/**
 * The wear-free maximum integrity of a part.
 * @param {Part} part
 * @returns {number} `part.baseMax` if the part has been patched, else its current `max`
 */
function baseMaxOf(part) {
  return part.baseMax || part.max;
}

/**
 * Previews a field patch. It restores `WORK.patchShare` of the part's max (at least 1, at most
 * the damage) and permanently lowers max by `WORK.patchWear` of the base max (at least 1), but
 * never below `WORK.patchWearFloor` of the base. A part with a self-repair stat (`st.repair`
 * above 0) pays 40% less scrap and takes half the wear. If the part is already so close to its
 * new max that nothing would be gained, `amount` is 0.
 * @param {Part} part the damaged part
 * @returns {{amount: number, cost: number, wear: number}|null} integrity restored, scrap cost
 *   and max integrity lost; null if the part is undamaged
 */
function patchInfo(part) {
  const base = baseMaxOf(part);
  const need = part.max - part.integ;
  if (need <= 0) return null;
  // Any part giving a self-repair stat counts as a welder here.
  const welder = player().st.repair > 0;
  const amount = Math.min(need, Math.max(1, Math.round(part.max * WORK.patchShare)));
  const cost = Math.max(1, Math.ceil(amount * WORK.patchCost * (welder ? 0.6 : 1)));
  // Wear is capped so max never drops below the floor share of the base max.
  const floor = Math.round(base * WORK.patchWearFloor);
  const wear = Math.min(
    Math.max(0, part.max - floor),
    Math.max(1, Math.round(base * WORK.patchWear * (welder ? 0.5 : 1)))
  );
  return {
    amount: Math.min(
      amount,
      part.max - wear - part.integ > 0 ? amount : Math.max(0, part.max - wear - part.integ)
    ),
    cost,
    wear,
  };
}

/**
 * Patches a part in the field using `patchInfo`: pays scrap, lowers max integrity, restores
 * integrity. Takes 120 time units.
 * @param {Part} part the part to patch
 * @returns {boolean} false if nothing to restore or not enough scrap
 */
function patchPart(part) {
  const p = player();
  const i = patchInfo(part);
  if (!i || i.amount <= 0 || p.scrap < i.cost) return false;
  p.scrap -= i.cost;
  part.baseMax = baseMaxOf(part);
  part.max -= i.wear;
  part.integ = Math.min(part.max, part.integ + i.amount);
  log(
    'Patched ' +
      partName(part) +
      ' +' +
      i.amount +
      '.' +
      (i.wear ? ' Maximum integrity -' + i.wear + '.' : ''),
    'good'
  );
  fx({ k: 'sfx', s: 'repair' });
  p.moved = false;
  G.stats.patched = (G.stats.patched || 0) + 1;
  advance(120);
  return true;
}

// ---- Rebuilding from a donor part ----

/**
 * Previews rebuilding a part from a donor. The donor gives a share of its own current integrity:
 * 90% for an identical part, 55% for the same kind, 25% otherwise. The amount is at least 1 and
 * at most the damage. An identical donor also removes patch wear.
 * @param {Part} part the part being rebuilt
 * @param {Part} donor the part that would be consumed
 * @returns {{amount: number, share: number, clearsWear: boolean}} integrity restored, the share
 *   used, and whether wear (`baseMax` above `max`) would be removed
 */
function cannibalInfo(part, donor) {
  const same = donor.id === part.id;
  const share = same ? 0.9 : donor.kind === part.kind ? 0.55 : 0.25;
  return {
    amount: Math.min(part.max - part.integ, Math.max(1, Math.round(donor.integ * share))),
    share,
    clearsWear: same && (part.baseMax || 0) > part.max,
  };
}

/**
 * Rebuilds a part by consuming a donor part. Costs no scrap. Takes 100 time units.
 * @param {Part} part the part to rebuild
 * @param {Part} donor the part to destroy, from the bag or the floor
 * @returns {boolean} false if they are the same part, nothing would change, or the donor is
 *   missing
 */
function cannibalize(part, donor) {
  const p = player();
  if (part === donor) return false;
  const i = cannibalInfo(part, donor);
  if (i.amount <= 0 && !i.clearsWear) return false;
  if (!takePart(donor)) return false;
  if (i.clearsWear) {
    part.max = part.baseMax;
  }
  part.integ = Math.min(part.max, part.integ + i.amount);
  log(
    'Rebuilt ' +
      partName(part) +
      ' +' +
      i.amount +
      ' using ' +
      partName(donor) +
      '.' +
      (i.clearsWear ? ' Wear removed.' : ''),
    'good'
  );
  fx({ k: 'sfx', s: 'repair' });
  p.moved = false;
  G.stats.cannibal = (G.stats.cannibal || 0) + 1;
  derive(p);
  advance(100);
  return true;
}

// ---- Emergency core weld ----

/**
 * Previews an emergency core weld. One weld restores `WORK.weldStep` of max core, limited by
 * how much welding is left on this level (`WORK.weldLevelCap` of max core, tracked in
 * `G.map.coreWelded`) and by the ceiling (`WORK.weldCeiling` of max core).
 * @returns {{amount: number, cost: number, left: number, ceil: number}} core restored, scrap
 *   cost, core still weldable on this level, and the core value welding cannot exceed
 */
function weldInfo() {
  const p = player();
  const used = G.map.coreWelded || 0;
  const left = Math.round(p.coreMax * WORK.weldLevelCap) - used;
  const ceil = Math.round(p.coreMax * WORK.weldCeiling);
  const amount = Math.min(Math.round(p.coreMax * WORK.weldStep), left, ceil - p.core);
  return {
    amount: Math.max(0, amount),
    cost: Math.ceil(Math.max(0, amount) * WORK.weldCost),
    left: Math.max(0, left),
    ceil,
  };
}

/**
 * Does one emergency weld: pays scrap, restores core, adds 1 Exposure (the noise gets noticed)
 * and takes 200 time units.
 * @returns {boolean} false if no core can be welded or the player cannot afford it
 */
function weldCore() {
  const p = player();
  const i = weldInfo();
  if (i.amount <= 0 || p.scrap < i.cost) return false;
  p.scrap -= i.cost;
  p.core += i.amount;
  G.map.coreWelded = (G.map.coreWelded || 0) + i.amount;
  log('Emergency core weld +' + i.amount + '.', 'good');
  fx({ k: 'sfx', s: 'repair' });
  addScr(1);
  p.moved = false;
  G.stats.welded = (G.stats.welded || 0) + 1;
  advance(200);
  return true;
}

// ---- Overhaul at a Repair Bay ----

/**
 * Previews an overhaul, which removes patch wear. Costs the wear size in bay charges plus
 * 0.8 scrap per point and 2 scrap per part tier.
 * @param {Part} part the part to overhaul
 * @returns {{amount: number, cost: number}|null} max integrity regained and scrap cost; null if
 *   the part is not worn
 */
function overhaulInfo(part) {
  if (!part.baseMax || part.baseMax <= part.max) return null;
  const amount = part.baseMax - part.max;
  return { amount, cost: Math.ceil(amount * 0.8) + part.tier * 2 };
}

/**
 * Overhauls a worn part at a Repair Bay: sets its `max` back to `baseMax`. This does not heal
 * the part. Takes 80 time units.
 * @param {Machine} m the Repair Bay, which pays `amount` of its `charges`
 * @param {Part} part the worn part
 * @returns {boolean} false if the part is not worn, or scrap or bay charges are short
 */
function overhaul(m, part) {
  const p = player();
  const i = overhaulInfo(part);
  if (!i || p.scrap < i.cost || m.charges < i.amount) return false;
  p.scrap -= i.cost;
  m.charges -= i.amount;
  part.max = part.baseMax;
  log('Overhauled ' + partName(part) + '. Wear removed.', 'good');
  advance(80);
  return true;
}
