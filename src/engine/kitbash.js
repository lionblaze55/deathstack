/**
 * Kitbash: the player combines 2 to 5 old parts and rolls for one new part, usually of a
 * higher tier. Chance is shown to the player as a list of labelled bonuses and penalties.
 *
 * Entry points: `kitbashOdds` (preview, no side effects), `kitbash` (the roll), plus the cost
 * helpers `kitbashCap` and `kitbashBoostCost`. Tuning numbers are in the `WORK` table in
 * workshop.js, which loads earlier; `takePart`, `givePart` and `nearMachine` also come from
 * there. The UI is ui/sheets/bench.js, and api.js exports these as `Game.*`.
 *
 * Rules for editing: a roll of 0..99 is compared with the jackpot, success and failure bands
 * in that order, so changing one band changes the others. Randomness must use `R()` so runs
 * replay. Outcome counts are saved in `G.stats.kb`.
 */

// ---- Costs and limits ----

/**
 * Highest tier the player can kitbash toward without a penalty on this level: depth + 3, max 8.
 * @returns {number}
 */
function kitbashCap() {
  return Math.min(8, G.depth + 3);
}

/**
 * Scrap price of one "extra scrap" boost step: 5 + 4 per target tier.
 * @param {number} target the tier the kitbash is aiming for
 * @returns {number} scrap per step
 */
function kitbashBoostCost(target) {
  return 5 + target * 4;
}

// ---- Odds ----

/**
 * Works out the odds and outcome bands for a proposed kitbash, without changing anything.
 * The target tier is the average input tier rounded, plus 1 (max 8). Chance is the sum of the
 * labelled `rows` clamped to 5..`WORK.kbCap` percent. Inside that chance the lowest
 * `jackpot` rolls give a bonus tier. Above it, the failure percent is split into `burn`
 * (heat damage; none with Steady Solder, 6% of failures at a bench, otherwise 16%), `refund`
 * (34% of failures, returns scrap) and `side` (the rest, a worse part).
 * @param {Part[]} parts the parts to combine, from the bag or floor
 * @param {number} [boost] extra-scrap steps, clamped to 0..`WORK.kbBoostMax`
 * @returns {object|null} null unless 2 to 5 parts. Otherwise an object with `n`, `avg` and
 *   `best` tier, `target` tier, `rows` ([label, points] pairs), `chance`, `jackpot`, `success`,
 *   `side`, `refund` and `burn` (all in percent of the 0..99 roll), `bench`, `sameKind`,
 *   `steps`, `boostCost`, `cost` (scrap for the boost), `originals` (count of original parts
 *   used), `refundScrap` and `noUpgrade` (target is not above the best input)
 */
function kitbashOdds(parts, boost) {
  const p = player();
  const n = parts.length;
  if (n < 2 || n > 5) return null;
  const avg = parts.reduce((a, q) => a + q.tier, 0) / n;
  const best = Math.max(...parts.map(q => q.tier));
  const target = Math.min(8, Math.round(avg) + 1);
  // Each row is [label, points]; rows with 0 points are hidden.
  const rows = [];
  const add = (l, v) => {
    if (v) rows.push([l, Math.round(v)]);
  };
  add(n + ' parts combined', WORK.kbBase[n]);
  const sameKind = parts.every(q => q.kind === parts[0].kind);
  const sameId = parts.every(q => q.id === parts[0].id);
  if (sameKind) add('Same kind of part', WORK.kbSameKind);
  if (sameId) add('Matched set', WORK.kbSameId);
  const cond = parts.reduce((a, q) => a + q.integ / q.max, 0) / n;
  // Average condition: worn below 60% hurts, intact parts give up to +10.
  add('Condition of parts', (cond - 0.6) * 25);
  add('Faulty parts', -4 * parts.filter(q => q.affix === 'faulty').length);
  const bench = !!nearMachine('fab');
  add(bench ? 'Fabricator bench' : 'No bench', bench ? WORK.kbBench : 0);
  if (CHASSIS[G.chassis].mods.fabDiscount) add('Chop Shop frame', WORK.kbChop);
  add('Tools', p.st.craft || 0);
  if (has('tinker')) add('Firmware', WORK.kbFirmware);
  // Higher targets are harder: -3 per tier above 2.
  add('Tier ' + target + ' difficulty', -(target - 2) * 3);
  const cap = kitbashCap();
  // Aiming above the level cap costs 20 per tier over.
  if (target > cap) add('Beyond this level', -(target - cap) * 20);
  const steps = clamp(boost || 0, 0, WORK.kbBoostMax);
  add('Extra scrap', steps * WORK.kbBoost);
  const chance = clamp(
    rows.reduce((a, r) => a + r[1], 0),
    5,
    WORK.kbCap
  );
  // Jackpot is the bottom slice of the success range, at least 1 point.
  const jackpot = Math.max(1, Math.round(chance * WORK.kbJackpotShare));
  const fail = 100 - chance;
  const noBurn = has('tinker');
  const burn = noBurn ? 0 : Math.round(fail * (bench ? 0.06 : 0.16));
  const refund = Math.round(fail * 0.34);
  const side = fail - burn - refund;
  return {
    n,
    avg,
    best,
    target,
    rows,
    chance,
    jackpot,
    success: chance - jackpot,
    side,
    refund,
    burn,
    bench,
    sameKind,
    steps,
    boostCost: kitbashBoostCost(target),
    cost: steps * kitbashBoostCost(target),
    originals: parts.filter(q => q.orig).length,
    refundScrap: Math.max(
      1,
      Math.round(parts.reduce((a, q) => a + 6 + q.tier * 7, 0) * WORK.kbRefund)
    ),
    noUpgrade: target <= best,
  };
}

// ---- Rolling ----

/**
 * Picks which part a kitbash produces: a random droppable part (not `nodrop`, not 'gaze') of
 * one of the input kinds and the wanted tier, falling back to lower tiers when that kind has
 * none. Gear has a 65% chance to stay in the same body slot. If all inputs share a weapon class or drive type, there is a 65% chance per attribute
 * (weapon class first, then drive type) to stay within that family.
 * @param {Part[]} parts the input parts
 * @param {number} tier the tier to aim for
 * @returns {string} a key into `PART_DEFS`
 */
function kitbashResultId(parts, tier) {
  const from = pick(parts);
  let pool = Object.values(PART_DEFS).filter(
    d => !d.nodrop && d.id !== 'gaze' && d.kind === from.kind && d.tier === tier
  );
  for (let t = tier - 1; !pool.length && t >= 1; t--)
    pool = Object.values(PART_DEFS).filter(
      d => !d.nodrop && d.id !== 'gaze' && d.kind === from.kind && d.tier === t
    );
  // Gear covers a lot of ground, so it usually comes out for the same body slot as an input.
  if (from.kind === 'gear' && R() < 0.65) {
    const f = pool.filter(d => d.slot === from.slot);
    if (f.length) pool = f;
  }
  // True when every input has the same non-empty value for attribute `k`.
  const same = k => parts.every(q => q[k] && q[k] === parts[0][k]);
  for (const k of ['wclass', 'ptype']) {
    if (same(k) && R() < 0.65) {
      const f = pool.filter(d => d[k] === parts[0][k]);
      if (f.length) pool = f;
    }
  }
  return pick(pool).id;
}

/**
 * Performs a kitbash. Pays the boost cost, consumes the inputs, rolls 0..99 and applies the
 * outcome: 'jackpot' (a part one tier above target with a good affix), 'success' (a target tier
 * part at 70..100% integrity, 25% chance of a random affix), 'side' (a worse, 'worn' part at
 * the average tier), 'refund' (some scrap back) or 'burn' (heat +30 plus 4 per target tier,
 * a blast and +2 Exposure). Without a nearby Fabricator it also adds 0.5 Exposure. Takes 120 time
 * units at a bench and 200 in the field.
 * @param {Part[]} parts the inputs; each must still be in the bag or on the floor
 * @param {number} [boost] extra-scrap steps to buy
 * @returns {{roll: number, chance: number, jackpotAt: number, outcome: string, part?: Part,
 *   scrap?: number, where?: string}|null} the result for the UI, or null if the odds are invalid,
 *   the boost is unaffordable or an input part is missing. `where` is 'bag' or 'floor'
 */
function kitbash(parts, boost) {
  const p = player();
  const o = kitbashOdds(parts, boost);
  if (!o || p.scrap < o.cost) return null;
  if (!parts.every(q => p.inv.includes(q) || G.map.items.some(i => i.part === q))) return null;
  p.scrap -= o.cost;
  const names = parts.map(q => q.name);
  const prov =
    'Kitbashed from ' +
    (names.length > 3 ? names.slice(0, 3).join(', ') + ' and more' : names.join(', '));
  parts.forEach(takePart);
  // Roll 0..99: jackpot band first, then success, then the failure bands.
  const roll = Math.floor(R() * 100);
  G.stats.kb = G.stats.kb || { jackpot: 0, success: 0, side: 0, refund: 0, burn: 0 };
  const res = { roll, chance: o.chance, jackpotAt: o.jackpot };
  if (roll < o.jackpot) {
    res.outcome = 'jackpot';
    // One tier above target, but never more than one above the level cap.
    const tier = Math.min(8, Math.min(o.target + 1, kitbashCap() + 1));
    const r = R();
    res.part = makePart(kitbashResultId(parts, tier), {
      affix: r < 0.08 ? 'heirloom' : r < 0.55 ? 'proto' : 'tuned',
      prov,
    });
  } else if (roll < o.chance) {
    res.outcome = 'success';
    const r = R();
    res.part = makePart(kitbashResultId(parts, o.target), {
      affix: r < 0.75 ? null : pick(['hardened', 'light', 'tuned', 'cooled', 'frugal']),
      prov,
      frac: 0.7 + R() * 0.3,
    });
  } else {
    // Failure: position within the failure range picks side, refund or burn.
    const f = roll - o.chance;
    if (f < o.side) {
      res.outcome = 'side';
      res.part = makePart(kitbashResultId(parts, Math.max(1, Math.round(o.avg))), {
        affix: 'worn',
        prov,
        frac: 0.5 + R() * 0.3,
      });
    } else if (f < o.side + o.refund) {
      res.outcome = 'refund';
      res.scrap = Math.min(p.st.scrapCap - p.scrap, o.refundScrap);
      p.scrap += res.scrap;
    } else {
      res.outcome = 'burn';
      p.heat += 30 + o.target * 4;
      fx({ k: 'blast', x: p.x, y: p.y, r: 0.9, c: '#ff8a3c' });
      addScr(2);
    }
  }
  G.stats.kb[res.outcome]++;
  if (res.part) res.where = givePart(res.part);
  const msg = {
    jackpot: 'JACKPOT',
    success: 'Kitbash worked',
    side: 'Kitbash came out worse than planned',
    refund: 'Kitbash failed, some scrap saved',
    burn: 'KITBASH BURNED OUT',
  }[res.outcome];
  log(
    msg +
      ' (' +
      o.chance +
      '%, rolled ' +
      roll +
      ')' +
      (res.part ? ': ' + partName(res.part) : res.scrap ? ': +' + res.scrap + ' scrap' : '.'),
    res.outcome === 'burn' ? 'bad' : res.part && res.outcome !== 'side' ? 'good' : 'warn'
  );
  derive(p);
  if (!o.bench) addScr(0.5);
  advance(o.bench ? 120 : 200);
  return res;
}
