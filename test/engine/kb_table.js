/**
 * Expected value of kitbashing against recycling, per part tier.
 *
 * For a table of cases (part tier, number of parts, with or without a fabricator bench, part
 * condition) it prints the kitbash odds and compares the expected scrap value of the outcome
 * (valued at the fabricator price) with what recycling the inputs would pay. A gain above 1.00x
 * means kitbashing beats recycling. No pass or fail; read the numbers after changing kitbash odds
 * or prices.
 *
 * Usage: node test/engine/kb_table.js
 */
const fs = require('fs'),
  vm = require('vm'),
  path = require('path');
const src = require('./engine_source');
const ctx = {
  console,
  module: {},
  Math,
  JSON,
  Map,
  Set,
  Array,
  Object,
  Int16Array,
  Int32Array,
  Uint8Array,
  String,
  Number,
  Boolean,
  isFinite,
};
vm.createContext(ctx);
vm.runInContext(src, ctx);
const { Game, Hook } = ctx.module.exports;
const M = ctx.module.exports;
Hook.death = () => {};
// Engine helper for building a part by id, taken from inside the context.
const mk = vm.runInContext('makePart', ctx);
/** All droppable parts of one tier and kind, excluding the special 'gaze' part. */
const defsOfTier = (t, kind) =>
  vm
    .runInContext('Object.values(PART_DEFS)', ctx)
    .filter(d => d.tier === t && d.kind === kind && !d.nodrop && d.id !== 'gaze');
/** Fabricator scrap price of a part of tier t. */
const fab = t => 18 + t * t * 3 + t * 3;
console.log(
  'tier n bench cond | chance jackpot upgrade worn scrap burn | input:recycle output:EV(fab-price) gain'
);
// Each case: [tier, number of input parts, bench present (1) or field (0), part condition 0 to 1].
for (const [t, n, bench, cond] of [
  [1, 2, 0, 0.6],
  [1, 3, 0, 0.6],
  [1, 3, 1, 0.6],
  [1, 4, 1, 0.4],
  [2, 3, 0, 0.6],
  [2, 3, 1, 0.6],
  [2, 5, 1, 0.3],
  [3, 3, 1, 0.6],
  [3, 4, 0, 0.6],
  [4, 3, 1, 0.6],
  [4, 4, 1, 0.6],
  [5, 3, 1, 0.6],
  [5, 4, 1, 0.8],
  [6, 4, 1, 0.6],
  [7, 5, 1, 0.6],
]) {
  // A fresh game starting at the part's depth, with n identical weapons at the given condition.
  Game.newGame({ seed: 'K', chassis: 'bailiff', name: 'K', startDepth: Math.min(7, t) });
  const G = M.G,
    P = Game.player();
  const d = defsOfTier(t, 'weapon')[0];
  const parts = [];
  for (let i = 0; i < n; i++) parts.push(mk(d.id, { frac: cond }));
  // Field: remove every fabricator from the level. Bench: put one next to the player.
  if (!bench) G.map.mach = G.map.mach.filter(k => k.type !== 'fab');
  else {
    const s = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]
      .map(([a, b]) => [P.x + a, P.y + b])
      .find(([x, y]) => Game.isOpen(x, y));
    G.map.mach.push({ type: 'fab', x: s[0], y: s[1], id: 999, name: 'F', tier: 1 });
  }
  // Odds of each outcome, scrap the inputs would fetch from a recycler, and the expected value
  // of the kitbash: each outcome's chance times the fabricator price of what it gives.
  // Jackpot is a tier up (weight 1.3), success the target tier (0.9), side result 0.4 of the
  // input tier, refund its scrap. A burn gives nothing.
  const o = Game.kitbashOdds(parts, 0);
  const rec = parts.reduce((a, q) => a + Game.stripValue(q, true), 0);
  const ev =
    (o.jackpot / 100) * fab(Math.min(8, o.target + 1)) * 1.3 +
    (o.success / 100) * fab(o.target) * 0.9 +
    (o.side / 100) * fab(t) * 0.4 +
    (o.refund / 100) * o.refundScrap;
  console.log(
    `T${t} x${n} ${bench ? 'bench' : 'field'} ${Math.round(cond * 100)}% | ${o.chance}% ${o.jackpot} ${o.success} ${o.side} ${o.refund} ${o.burn} | ${rec} -> ${Math.round(ev)} ${(ev / rec).toFixed(2)}x`
  );
}
