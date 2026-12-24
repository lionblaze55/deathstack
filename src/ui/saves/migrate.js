/**
 * Brings saves from older versions of the game up to date, so an update never costs anyone a run.
 *
 * Entry point: `migrateState(s)`, called by `checkState` (validate.js) before it checks anything
 * else, so every way of loading a save gets it: Continue, slots, and imported files.
 *
 * Adding a step: when the shape of `G` changes, raise STATE_VERSION (slots.js) and `v` in newGame
 * (engine/setup.js), then add a function to MIGRATIONS keyed by the version it starts from. Keep
 * the old steps. Input has not been validated yet, so a step may throw on a damaged save;
 * checkState reports that as a damaged save. test/fixtures/ has saves from each old version, and
 * test/engine/migrate.js loads them all.
 */

/**
 * Version 4 (the game was called Deadstack) to 5: parts moved from four kinds of slot (power,
 * drive, system, arms) to places on the body, and a few fields got clearer names.
 * @param {object} s run state to change in place
 */
function migrateV4(s) {
  const rename = (o, from, to) => {
    if (from in o) {
      o[to] = o[from];
      delete o[from];
    }
  };
  const fixPart = q => {
    const d = PART_DEFS[q.id];
    if (!d) return;
    q.slot = d.slot;
    q.kind = d.kind;
    rename(q, 'cov', 'bulk');
    rename(q, 'mCap', 'scrapCap');
  };
  for (const b of s.bots) {
    b.parts.forEach(fixPart);
    (b.held || []).forEach(fixPart);
    (b.inv || []).forEach(fixPart);
    rename(b, 'alert', 'aware');
    rename(b, 'matter', 'scrap');
  }
  for (const it of s.map.items) {
    if (it.part) fixPart(it.part);
    rename(it, 'matter', 'scrap');
  }
  // Slots: keep the total. Everything attached keeps a slot, and the spare ones go where the old
  // spare ones were, with old system slots shared out between the torso, head and arms.
  const p = s.bots[0];
  const old = p.slots;
  const slots = { head: 0, torso: 0, arms: 0, legs: 0 };
  for (const q of p.parts) slots[q.slot]++;
  let spare = old.power + old.prop + old.util + old.wep - p.parts.length;
  const give = (slot, n) => {
    const k = Math.max(0, Math.min(spare, n));
    slots[slot] += k;
    spare -= k;
  };
  const used = kind => p.parts.filter(q => q.kind === kind).length;
  give('legs', old.prop - used('drive'));
  give('arms', old.wep - used('weapon'));
  give('torso', old.power - used('power'));
  for (let i = 0; spare > 0; i++) give(['torso', 'head', 'arms'][i % 3], 1);
  p.slots = slots;
  s.aim = { wep: 'arms', prop: 'legs', power: 'torso' }[s.aim] || s.aim;
  s.v = 5;
}

/** Steps by the version they start from. Each one leaves `s.v` at the next version. */
const MIGRATIONS = { 4: migrateV4 };

/**
 * Runs every step needed to bring a save to STATE_VERSION. A version with no step is left as it
 * is, and checkState then refuses it.
 * @param {object} s run state, changed in place
 */
function migrateState(s) {
  while (s.v !== STATE_VERSION && Object.hasOwn(MIGRATIONS, s.v)) MIGRATIONS[s.v](s);
}
