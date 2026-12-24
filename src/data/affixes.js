/**
 * Part modifiers: random "affixes" found on loot, and the "refits" a player buys at a Fabricator.
 *
 * Responsible for: AFFIXES (id -> modifier that rewrites a part's numbers), the shared tune()
 * helper, and REFITS (the five modifiers the Fabricator menu offers).
 * Entry points: makePart(id, {affix}) in engine/parts.js calls AFFIXES[affix].apply when a part
 * is created; refit() in engine/machines.js calls AFFIXES[refitId].apply on an existing part;
 * rollAffix() picks a random one using `w`.
 * Works closely with: data/parts.js (the fields these functions edit), ui/format.js (shows the
 * name and note), ui/sheets/machines.js (lists REFITS), ui/saves/validate.js (an unknown
 * `affix` or `refit` id makes a save invalid).
 *
 * Rules before editing:
 * - Refits reuse the AFFIXES table: every REFITS id must also be an AFFIXES key.
 * - AFFIXES keys are saved on parts (`part.affix`, `part.refit`). Never rename or remove one.
 * - Some ids are named directly in other files: kitbash.js ('heirloom', 'proto', 'tuned', 'worn',
 *   'hardened', 'light', 'cooled', 'frugal', 'faulty'), populate.js (vault loot list) and
 *   encounters.js ('heirloom', 'hardened', 'tuned', 'light'). Check them before removing an id.
 * - apply() runs on a copy of the part, not on the definition, and it runs at two different
 *   moments: at creation (before makePart applies its 1.5x integrity and sets `max`), and at
 *   refit time (machines.js sets integ to max first, then recomputes max from integ after).
 *   Either way `apply` should only edit `integ`, `mass` and the stat fields, never `max`.
 */

// ---- Random affixes ----

/**
 * Random part prefixes, keyed by affix id. Each entry has:
 *  - name: prefix shown before the part name (so "Worn Rivet Gun"). Also used for refits.
 *  - w: weight in the random roll. rollAffix() gives no affix 58% of the time, otherwise picks
 *    by weight, so the odds are w divided by the total of all w values (84 at present).
 *  - minTier: on `worn` only. Not read anywhere in the code (checked with Grep).
 *  - note: one-line description shown on the part sheet. Display text only, so keep it in step
 *    with apply().
 *  - apply(p): edits the live part `p` in place. Stats it touches: integ, mass, dmg, gen, cap,
 *    time, sup and system stats (see tune), h, heat, mh (heat), e, m, me, upE (running cost).
 *    It may also set flags that other code reads: `faulty` (chance a weapon fails to fire, read
 *    in volley.js) and `proto`.
 * Heat and cost reductions round up, so a cost of 1 never reaches 0. `frugal` rounds upE down,
 * so a cost of 1 becomes 0.
 */
const AFFIXES = {
  worn: {
    name: 'Worn',
    w: 26,
    minTier: 1,
    note: 'Used hard by its last three owners.',
    apply: p => {
      p.integ = Math.round(p.integ * 0.7);
    },
  },
  hardened: {
    name: 'Hardened',
    w: 10,
    note: '+40% integrity.',
    apply: p => {
      p.integ = Math.round(p.integ * 1.4);
      p.mass = (p.mass || 0) + 1;
    },
  },
  light: {
    name: 'Lightened',
    w: 10,
    note: '-40% mass, -10% integrity.',
    apply: p => {
      p.mass = Math.max(0, Math.round(p.mass * 0.6));
      p.integ = Math.round(p.integ * 0.9);
    },
  },
  tuned: { name: 'Tuned', w: 9, note: '+15% output.', apply: tune },
  cooled: {
    name: 'Cooled',
    w: 9,
    note: '-40% heat.',
    apply: p => {
      if (p.h) p.h = Math.ceil(p.h * 0.6);
      if (p.heat) p.heat = Math.ceil(p.heat * 0.6);
      if (p.mh) p.mh = Math.ceil(p.mh * 0.6);
    },
  },
  frugal: {
    name: 'Frugal',
    w: 8,
    note: '-40% running cost.',
    apply: p => {
      if (p.e) p.e = Math.ceil(p.e * 0.6);
      if (p.m) p.m = Math.ceil(p.m * 0.6);
      if (p.me) p.me = Math.ceil(p.me * 0.6);
      if (p.upE) p.upE = Math.floor(p.upE * 0.6);
    },
  },
  faulty: {
    name: 'Faulty',
    w: 8,
    note: '-30% integrity. Malfunctions at random.',
    apply: p => {
      p.integ = Math.round(p.integ * 0.7);
      p.faulty = 0.07;
    },
  },
  proto: {
    name: 'Prototype',
    w: 3,
    note: '+32% output and +20% integrity.',
    apply: p => {
      tune(p);
      tune(p);
      p.integ = Math.round(p.integ * 1.2);
      p.proto = 1;
    },
  },
  heirloom: {
    name: "Founder's",
    w: 1,
    note: 'Built by Ren Ibarra personally. +52% output, +50% integrity, lighter.',
    apply: p => {
      tune(p);
      tune(p);
      tune(p);
      p.integ = Math.round(p.integ * 1.5);
      p.mass = Math.max(0, p.mass - 1);
    },
  },
};

// ---- Shared helper ----

/**
 * One step of the "+output" modifier used by `tuned` (1 step), `proto` (2) and `heirloom` (3).
 * Each step multiplies by 1.15: weapon damage (both ends of the range), power generation, and
 * the listed gear stats (acc, scan, hack, diss, scrapCap, eCap, evade, repair; gear only).
 * Power capacity gets 1.1, drive time 0.93 (faster), drive support 1.1, and shield 1.1 capped at
 * 0.7. The gain compounds across steps.
 * Rounding: damage and time round to the nearest integer, the others round up.
 * @param {Part} p the live part to edit in place
 */
function tune(p) {
  if (p.dmg) p.dmg = [Math.round(p.dmg[0] * 1.15), Math.round(p.dmg[1] * 1.15)];
  if (p.gen) {
    p.gen = Math.ceil(p.gen * 1.15);
    p.cap = Math.ceil(p.cap * 1.1);
  }
  if (p.time) p.time = Math.round(p.time * 0.93);
  if (p.sup) p.sup = Math.ceil(p.sup * 1.1);
  ['acc', 'scan', 'hack', 'diss', 'scrapCap', 'eCap', 'evade', 'repair'].forEach(k => {
    if (p[k] && p.kind === 'gear') p[k] = Math.ceil(p[k] * 1.15);
  });
  if (p.shield) p.shield = Math.min(0.7, p.shield * 1.1);
}

// ---- Fabricator refits ----

/**
 * The upgrades offered at a Fabricator, in menu order. A part accepts only one refit ever
 * (refit() refuses if `part.refit` is set), and the price is 12 + 8 * tier scrap.
 *  - id: key of AFFIXES whose apply() does the work. Stored in `part.refit`.
 *  - name: button label in the menu (not the same as AFFIXES[id].name, which is the prefix).
 *  - note: description under the button.
 *  - kinds: part kinds the refit may be applied to, or null for any kind. A menu filter only:
 *    the engine itself does not check it.
 */
const REFITS = [
  { id: 'hardened', name: 'Reinforce', note: '+40% integrity, +1 mass', kinds: null },
  { id: 'light', name: 'Strip weight', note: '-40% mass, -10% integrity', kinds: null },
  { id: 'tuned', name: 'Tune output', note: '+15% output', kinds: null },
  { id: 'cooled', name: 'Add cooling', note: '-40% heat', kinds: ['weapon', 'power', 'drive'] },
  {
    id: 'frugal',
    name: 'Economize',
    note: '-40% energy and scrap cost',
    kinds: ['weapon', 'drive', 'gear'],
  },
];
