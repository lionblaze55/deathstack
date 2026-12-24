/**
 * "What would change if I attach this part?" Compares the player's current build with a
 * hypothetical one and produces a verdict for the swap sheet.
 *
 * Entry points: `previewSwap` (called through `Game.previewSwap` by ui/sheets/swap.js, once per
 * candidate part to replace) and `loadoutStats` (also exported by api.js). Both are read-only:
 * they run `derive()` on a throwaway copy of the player and never change `G`, the player or any
 * part. `derive` (stats.js) does the real stat math; this file only summarises and compares.
 *
 * Rules for editing: `SWAP_STATS` keys must match the keys returned by `loadoutStats`, and the
 * 'fmt' names ('sign', 'pct') must match what `fmtSwap` in ui/sheets/swap.js understands. The
 * verdict ids are the keys of `VERDICTS` in that UI file.
 */

// ---- Build summary ----

/**
 * Summarises a loadout into display stats. Runs `derive` on a shallow copy of the player with
 * the given parts and bag, so the real player's `st` is untouched.
 * @param {Part[]} parts the attached parts to evaluate
 * @param {Part[]} inv the bag contents to evaluate (they add to mass)
 * @returns {object} flat stats: `rangedDmg` (total damage per volley of all active ranged
 *   weapons), `meleeDmg` (best melee weapon), `range`, `nRanged`, `volleyE` and `volleyH` (energy
 *   and heat for one full volley), `eNet` and `hNet` (energy and heat per turn after upkeep),
 *   `eCap`, `speed` (10000 / move time, as a percent), `mass`, `sup` (support, the mass the
 *   drive can carry), `ptype` (active drive type), `idle` (drive parts doing nothing), `armor`
 *   (total integrity of armor parts), `shield` (percent absorbed), `acc`, `evade`, `sight`,
 *   `scan`, `hack`, `bag` (bag slots), `scrapCap` (scrap capacity), `stealth`, `repair`, `salvage`
 *   (percent), `craft` (kitbash bonus) and `resist` (average resistance over the four damage
 *   types KI, TH, EM and EX, in percent)
 */
function loadoutStats(parts, inv) {
  const p = player();
  const s = derive(Object.assign({}, p, { parts, inv }));
  // Average damage of one volley from a weapon: mean of its damage range times shots per volley,
  // x1.3 when overclocked.
  const avg = q => ((q.dmg[0] + q.dmg[1]) / 2) * q.shots * (q.over ? 1.3 : 1);
  const ranged = parts.filter(q => q.kind === 'weapon' && q.on && q.wclass !== 'melee');
  const melee = parts.filter(q => q.kind === 'weapon' && q.on && q.wclass === 'melee');
  return {
    // Ranged total is scaled by the damage multiplier and a flat 1.25.
    rangedDmg: Math.round(ranged.reduce((a, q) => a + avg(q), 0) * s.dmgMul * 1.25),
    meleeDmg: melee.length ? Math.round(Math.max(...melee.map(avg)) * s.meleeMul) : 0,
    range: ranged.length ? Math.max(...ranged.map(q => q.range)) : 0,
    nRanged: ranged.length,
    volleyE: ranged.reduce((a, q) => a + q.e, 0),
    volleyH: Math.round(ranged.reduce((a, q) => a + q.h * (q.over ? 1.6 : 1), 0)),
    eNet: Math.round((s.gen - s.upE) * 10) / 10,
    eCap: s.eCap,
    hNet: Math.round((s.upH - s.diss) * 10) / 10,
    speed: Math.round(10000 / s.moveTime),
    mass: Math.round(s.mass * 10) / 10,
    sup: s.sup,
    ptype: s.ptype,
    idle: s.idleDrives.length,
    armor: parts.filter(q => q.armor).reduce((a, q) => a + q.integ, 0),
    shield: Math.round(s.shield * 100),
    acc: s.acc,
    evade: s.evade,
    sight: s.sight,
    scan: Math.round(s.scan),
    hack: Math.round(s.hack),
    bag: s.inv,
    scrapCap: s.scrapCap,
    stealth: s.stealth,
    repair: s.repair,
    salvage: Math.round(s.salvage * 100),
    craft: s.craft || 0,
    resist: Math.round(['KI', 'TH', 'EM', 'EX'].reduce((a, k) => a + (s.res[k] || 0), 0) * 25),
  };
}

// ---- Comparison table ----

/**
 * The stats compared by `previewSwap`, in display order. Columns:
 * [0] key in the object from `loadoutStats`;
 * [1] label shown to the player;
 * [2] direction, 1 if a higher value is better and -1 if a lower value is better;
 * [3] importance weight (0.7 to 3) that scales this stat's effect on the swap score;
 * [4] optional display format for the UI: 'sign' puts a + before positive values, 'pct' appends
 *     a percent sign.
 */
const SWAP_STATS = [
  ['rangedDmg', 'Damage per volley', 1, 3],
  ['meleeDmg', 'Melee damage', 1, 2],
  ['range', 'Best range', 1, 1],
  ['eNet', 'Energy per turn', 1, 2, 'sign'],
  ['eCap', 'Energy store', 1, 1],
  ['hNet', 'Heat per turn', -1, 1.5, 'sign'],
  ['volleyE', 'Energy per volley', -1, 0.8],
  ['volleyH', 'Heat per volley', -1, 0.8],
  ['speed', 'Speed', 1, 2, 'pct'],
  ['armor', 'Armor', 1, 2],
  ['shield', 'Damage absorbed', 1, 2, 'pct'],
  ['resist', 'Average resistance', 1, 1.5, 'pct'],
  ['acc', 'Accuracy', 1, 1.5, 'sign'],
  ['evade', 'Evasion', 1, 1.5],
  ['sight', 'Sight', 1, 1],
  ['scan', 'Scan range', 1, 1],
  ['hack', 'Hacking', 1, 1, 'sign'],
  ['stealth', 'Quietness', 1, 1],
  ['bag', 'Bag slots', 1, 1],
  ['scrapCap', 'Scrap capacity', 1, 0.7],
  ['repair', 'Self-repair', 1, 1],
  ['salvage', 'Salvage', 1, 0.7, 'pct'],
  ['craft', 'Kitbash chance', 1, 0.7, 'pct'],
];

// ---- Swap preview ----

/**
 * Compares the current build with the build after attaching `part`, optionally in place of one
 * attached part. The incoming part is treated as switched on and not overclocked. The replaced
 * part goes to the bag if there is a free slot, otherwise it would drop to the floor.
 *
 * Each changed stat adds a gain or a loss. The score is the sum, over stats, of the relative
 * change (change divided by the old value, at least 4, limited to -1..1) times the stat's weight;
 * a speed change under 3 is ignored. Durability of the new part against the old one is added at
 * weight 0.8 when it differs by at least 3 or 10% of the old part's max.
 * @param {Part} part the part to attach, from the bag or lying on the floor
 * @param {number|null} oldUid `uid` of the attached part it would replace; falsy to just add it
 * @returns {{old: Part|null, gains: object[], losses: object[], warn: string[], notes: string[],
 *   verdict: string, score: number, before: object, after: object, fromBag: boolean}} the
 *   result. Each gain or loss is `{key, label, from, to, fmt}`. `warn` holds risks to show, and
 *   `notes` holds neutral facts. `verdict` is one of 'risky', 'better', 'worse', 'same',
 *   'tradeup', 'tradedown' or 'even'. `before` and `after` come from `loadoutStats`.
 */
function previewSwap(part, oldUid) {
  const p = player();
  const old = oldUid ? p.parts.find(q => q.uid === oldUid) : null;
  const incoming = Object.assign({}, part, { on: true, over: false });
  const parts = p.parts.filter(q => q !== old).concat([incoming]);
  const fromBag = p.inv.includes(part);
  let inv = p.inv.filter(q => q !== part);
  const room = inv.length < p.st.inv;
  if (old && room) inv = inv.concat([old]);
  const before = loadoutStats(p.parts, p.inv),
    after = loadoutStats(parts, inv);
  // Gains and losses are lists of {key, label, from, to, fmt} for the UI.
  const gains = [],
    losses = [];
  // Weighted sum of relative changes; positive means the swap looks like an upgrade.
  let score = 0;
  for (const [key, label, dir, weight, fmt] of SWAP_STATS) {
    const a = before[key],
      b = after[key];
    if (a === b) continue;
    // Ignore tiny speed changes caused by rounding.
    if (key === 'speed' && Math.abs(b - a) < 3) continue;
    const good = (b - a) * dir > 0;
    (good ? gains : losses).push({ key, label, from: a, to: b, fmt });
    score += Math.max(-1, Math.min(1, ((b - a) * dir) / Math.max(Math.abs(a), 4))) * weight;
  }
  // Condition of the part itself.
  if (old) {
    const d = part.integ - old.integ;
    if (Math.abs(d) >= Math.max(3, old.max * 0.1)) {
      (d > 0 ? gains : losses).push({
        key: 'integ',
        label: 'Part durability',
        from: old.integ,
        to: part.integ,
      });
      score += Math.max(-1, Math.min(1, d / Math.max(old.integ, 4))) * 0.8;
    }
  }
  // Warnings: situations where the swap could hurt even if the score looks fine.
  const warn = [];
  if (after.eNet < 0 && after.eNet < before.eNet)
    warn.push(
      'You would use more power than you make (' +
        after.eNet +
        ' per turn). Your gear will brown out once your energy runs dry.'
    );
  if (after.hNet > 0 && after.hNet > before.hNet)
    warn.push('You would keep building heat even when not firing (+' + after.hNet + ' per turn).');
  if (after.mass > after.sup && (before.mass <= before.sup || after.speed <= before.speed - 10))
    warn.push(
      'Overweight: mass ' +
        after.mass +
        ' on support ' +
        after.sup +
        '. Speed falls to ' +
        after.speed +
        '%.'
    );
  if (after.idle > before.idle)
    warn.push(
      part.kind === 'drive' && after.ptype !== part.ptype
        ? 'This ' +
            DRIVE_INFO[part.ptype].name.toLowerCase() +
            ' part will sit idle. Only your strongest drive type runs, and that is ' +
            DRIVE_INFO[after.ptype].name.toLowerCase() +
            '.'
        : 'Mixed drives: only your strongest drive type runs, so one of your drive parts will sit idle.'
    );
  // Slots mix kinds now, so a swap can take out something you cannot do without.
  if (old && old.kind === 'power' && !parts.some(q => q.kind === 'power'))
    warn.push('That is your only power part.');
  if (old && old.kind === 'drive' && !parts.some(q => q.kind === 'drive'))
    warn.push('That is your only drive. You would be crawling.');
  if (before.nRanged > 0 && after.nRanged === 0) warn.push('You would have no ranged weapon left.');
  if (after.nRanged && after.volleyE > after.eCap)
    warn.push(
      'A full volley costs ' + after.volleyE + ' energy, but you only store ' + after.eCap + '.'
    );
  if (part.faulty) warn.push('This part is Faulty and can malfunction.');
  if (part.integ / part.max < 0.35)
    warn.push('This part is close to breaking (' + part.integ + '/' + part.max + ').');
  const notes = [];
  if (old && old.orig) notes.push('Your existing part is an original.');
  if (old && old.refit) notes.push('You refit the existing part, and that upgrade stays with it.');
  if (old)
    notes.push(
      room
        ? partName(old) + ' goes in your bag.'
        : 'Your bag is full, so ' + partName(old) + ' drops to the floor.'
    );
  // Verdict: warnings with a weak score win, then pure gain or loss, then score thresholds.
  const verdict =
    warn.length && score <= 0.5
      ? 'risky'
      : !losses.length && gains.length
        ? 'better'
        : !gains.length && losses.length
          ? 'worse'
          : !gains.length
            ? 'same'
            : score > 0.25
              ? 'tradeup'
              : score < -0.25
                ? 'tradedown'
                : 'even';
  return {
    old,
    gains,
    losses,
    warn,
    notes,
    verdict,
    score: Math.round(score * 100) / 100,
    before,
    after,
    fromBag,
  };
}
