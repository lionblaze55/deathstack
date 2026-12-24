/**
 * Part instances: creating a `Part` from a `PART_DEFS` row, naming it, and rolling random drops.
 *
 * Entry points: `makePart` (used by `spawnBot`, `newGame`, the fabricator, takedown and loot
 * placement), `randomPart` (floor loot, vaults, carried parts), `partName` and `partText`.
 * Works closely with data/parts.js (`PART_DEFS`), data/affixes.js (`AFFIXES`), engine/stats.js
 * (reads the fields set here) and engine/populate.js / mapgen.js (place the drops).
 *
 * Rules: a Part is plain JSON and is saved inside bots, the bag and floor items, so its field
 * names are save-format (see `Part` in src/types.js). `makePart` and the roll functions draw from
 * `R()`; changing how many random numbers they use changes every seeded run.
 */

// ---- Creating parts ----

/**
 * Fallback part id counter, used only if there is no run (`G` is null). During a run, ids come
 * from `G.uid`, which is saved so ids stay unique after loading.
 * @type {number}
 */
let _uid = 1;

/**
 * Builds a new part instance from a definition. Copies the def (so editing the instance never
 * touches `PART_DEFS`), gives it a unique `uid`, applies an optional affix, then sets integrity.
 * Integrity is multiplied by 1.5 after the affix runs, so all parts are sturdier than the table
 * says and affix integrity changes scale with it. `max` is the full integrity and `integ` is the
 * current value (at least 1).
 * @param {string} id key of `PART_DEFS`
 * @param {object} [opts]
 * @param {string} [opts.affix] key of `AFFIXES` to apply
 * @param {number} [opts.frac] starting integrity as a fraction of `max` (default 1, full)
 * @param {string} [opts.prov] provenance text shown on the part (default 'Scavenged')
 * @param {boolean} [opts.orig] mark as an original starting part
 * @returns {Part}
 */
function makePart(id, opts = {}) {
  const def = PART_DEFS[id];
  const p = Object.assign({}, def);
  if (def.dmg) p.dmg = def.dmg.slice();
  if (def.res) p.res = Object.assign({}, def.res);
  p.uid = G ? (G.uid = (G.uid || 1) + 1) : _uid++;
  p.on = true;
  p.over = false;
  delete p.text;
  if (opts.affix) {
    AFFIXES[opts.affix].apply(p);
    p.affix = opts.affix;
  }
  p.integ = Math.round(p.integ * 1.5);
  p.max = p.integ;
  p.integ = Math.max(1, Math.round(p.max * (opts.frac == null ? 1 : opts.frac)));
  p.prov = opts.prov || 'Scavenged';
  if (opts.orig) p.orig = true;
  return p;
}

/**
 * Full display name: affix prefix, then refit prefix, then the base name, for example
 * "Hardened Tuned Rivet Gun" for a part with affix 'hardened' and refit 'tuned'.
 * @param {Part} p the part
 * @returns {string}
 */
function partName(p) {
  return (
    (p.affix ? AFFIXES[p.affix].name + ' ' : '') +
    (p.refit ? AFFIXES[p.refit].name + ' ' : '') +
    p.name
  );
}

/**
 * Flavour text of a part. Instances do not carry it (`makePart` deletes it), so it is read from
 * the definition.
 * @param {Part} p the part
 * @returns {string}
 */
function partText(p) {
  return PART_DEFS[p.id].text;
}

// ---- Random drops ----

/**
 * Rolls whether a new part has an affix and which. 58% of parts get none; otherwise the pick is
 * weighted by each affix's `w`.
 * @returns {string|null} an `AFFIXES` key, or null for a plain part
 */
function rollAffix() {
  if (R() < 0.58) return null;
  const k = wpick(Object.keys(AFFIXES), k => AFFIXES[k].w);
  return k;
}

/**
 * Picks a part id suited to a level of loot. Candidates are drop-eligible parts (not `nodrop`,
 * not the boss's 'gaze') whose tier is from 2 below to 1 above `tier`. Weights favour the exact
 * tier (8), one tier off (4) and others (1.5), with weapons 1.1x and gear 0.8x as likely. If no
 * part qualifies for the kind, any droppable part is considered.
 * @param {number} tier target tier, roughly depth + 1
 * @param {string} [kind] restrict to one part kind, a key of KIND_INFO
 * @returns {string} a `PART_DEFS` key
 */
function randomPartId(tier, kind) {
  const ids = Object.values(PART_DEFS).filter(
    d =>
      !d.nodrop &&
      d.id !== 'gaze' &&
      (!kind || d.kind === kind) &&
      d.tier <= tier + 1 &&
      d.tier >= tier - 2
  );
  const def = wpick(ids.length ? ids : Object.values(PART_DEFS).filter(d => !d.nodrop), d => {
    const dt = Math.abs(d.tier - tier);
    return (
      (dt === 0 ? 8 : dt === 1 ? 4 : 1.5) *
      (d.kind === 'weapon' ? 1.1 : d.kind === 'gear' ? 0.8 : 1)
    );
  });
  return def.id;
}

/**
 * Makes a random part for loot. Uses `randomPartId` and, unless told otherwise, `rollAffix`.
 * @param {number} tier target tier (see `randomPartId`)
 * @param {object} [opts]
 * @param {string} [opts.kind] restrict to one part kind, a key of KIND_INFO
 * @param {string|null} [opts.affix] force this affix; pass null for none. Left undefined, one
 *   is rolled
 * @param {string} [opts.prov] provenance text
 * @param {number} [opts.frac] starting integrity fraction
 * @returns {Part}
 */
function randomPart(tier, opts = {}) {
  return makePart(randomPartId(tier, opts.kind), {
    affix: opts.affix === undefined ? rollAffix() : opts.affix,
    prov: opts.prov,
    frac: opts.frac,
  });
}
