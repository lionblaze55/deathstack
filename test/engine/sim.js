/**
 * Headless bot: plays whole runs through the engine to catch crashes and read the balance.
 *
 * Usage: node test/engine/sim.js [runs] [difficulty]
 *   runs        number of runs, default 20; chassis cycle through the six frames
 *   difficulty  default 'standard'
 *
 * A crash in any run prints `CRASH` and exits with code 1. After all runs it prints depth
 * reached, kills, killers, kitbash use, the average part tier on arriving at each level, how
 * many hostiles chase the player, and takedowns. A crash fails the test; odd numbers are for the
 * reader to judge.
 *
 * Environment variables:
 *   WORK=0        the bot does not use the bench (no kitbash, repair or strip)
 *   IRON=1        Permadeath mode
 *   DENSITY=...   patrol density: light, normal, heavy
 *   START=n       start on level n with a preset kit of parts (kits exist for 3, 5 and 7)
 *   ONE=1         stop after the start level is left (use with START)
 *   GUT=1         the bot disables robots and guts them
 *   MAXDOWNS=n    stop a run after n lost fights, default 6
 *   DD=1          print a loadout summary at the end of each run
 */
const vm = require('vm');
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
const { Game, Hook, T, DIRS, MW, MH, idx } = ctx.module.exports;
const M = ctx.module.exports;
// Command line: number of runs and difficulty name.
const runs = +process.argv[2] || 20;
const diffName = process.argv[3] || 'standard';
const chassisList = ['bailiff', 'notary', 'courier', 'liquid', 'furnace', 'null'];

/**
 * How good the bot thinks a part is: tier first, a little for condition, with a penalty for
 * faulty parts and melee weapons. Used to decide whether a new part beats an attached one.
 * @param {object} part
 * @returns {number}
 */
function score(part) {
  const t = part.tier;
  let v = t * 10 + (part.integ / part.max) * 5;
  if (part.affix === 'faulty') v -= 8;
  if (part.kind === 'weapon' && part.wclass === 'melee') v -= 6;
  return v;
}
/**
 * The attached part a new one would replace: the worst of the same kind in the same body slot, so
 * the bot never trades its only reactor for a plate.
 * @param {object} p the player
 * @param {object} part the new part
 * @returns {object|undefined}
 */
function rivalOf(p, part) {
  return p.parts
    .filter(q => q.slot === part.slot && q.kind === part.kind)
    .sort((a, b) => score(a) - score(b))[0];
}
// Slot points are spent in this order, over and over.
const SLOT_PLAN = ['arms', 'torso', 'legs', 'torso', 'head'];
let slotsSpent = 0;
// Statistics collected across runs. TIERS and SCRAP: per level, the average part tier and the
// scrap held on arrival. ENG: how many hostiles were chasing the player at each action.
const TIERS = {},
  SCRAP = {},
  ENG = { n: 0, sum: 0, ge3: 0, ge5: 0, peak: 0, hunters: 0, ids: new Set(), turns: 0 };
const USE_WORK = process.env.WORK !== '0';
/**
 * Bench work, done only when no hostile is in view: kitbash, repair, or swap in a better
 * bagged part. Each call does at most one action.
 * @param {object} p the player
 * @param {boolean} enemies true when a hostile is in view
 * @returns {boolean} true if an action was taken (the caller then ends its turn)
 */
function benchManage(p, enemies) {
  if (!USE_WORK || enemies) return false;
  const near = Game.workshopParts();
  /* Kitbash spare parts, preferring a matching set. */
  const spare = near.filter(q => !q.orig);
  const byKind = {};
  spare.forEach(q => (byKind[q.kind] = byKind[q.kind] || []).push(q));
  for (const k in byKind) {
    const grp = byKind[k].sort((a, b) => a.tier - b.tier).slice(0, 4);
    if (grp.length >= 3) {
      const o = Game.kitbashOdds(grp, 0);
      if (o && o.chance >= 35 && !o.noUpgrade) {
        const r = Game.kitbash(grp, 0);
        if (r) return true;
      }
    }
  }
  /* Repair */
  if (p.core < p.coreMax * 0.35) {
    const w = Game.weldInfo();
    if (w.amount > 0 && p.scrap >= w.cost + 10) {
      if (Game.weldCore()) return true;
    }
  }
  const hurt = p.parts
    .filter(q => q.integ < q.max * 0.4)
    .sort((a, b) => a.integ / a.max - b.integ / b.max)[0];
  if (hurt) {
    const d = near.filter(x => x.kind === hurt.kind && !x.orig)[0];
    if (d && Game.cannibalize(hurt, d)) return true;
    const i = Game.patchInfo(hurt);
    if (i && i.amount > 0 && p.scrap >= i.cost + 15 && Game.patchPart(hurt)) return true;
  }
  /* Swap bag parts in when they beat what is attached. */
  for (const q of p.inv) {
    const worst = rivalOf(p, q);
    if (worst && score(worst) + 6 < score(q)) {
      Game.attachPart(q, worst.uid);
      return true;
    }
  }
  return false;
}
/**
 * Part handling that is always done first: deal with a part on the tile under the player and
 * fill free slots from the bag. At most one action per call.
 * @param {object} p the player
 * @returns {boolean} true if an action was taken
 */
function manage(p) {
  /* Attach whatever is on the tile if useful. */
  const it = Game.itemAt(p.x, p.y);
  if (it && it.part) {
    const part = it.part;
    const cap = p.slots[part.slot],
      used = Game.slotUse(p, part.slot);
    if (used < cap) {
      Game.attachPart(part);
      return true;
    }
    const worst = rivalOf(p, part);
    if (worst && score(worst) + 4 < score(part)) {
      Game.attachPart(part, worst.uid);
      return true;
    }
    if (p.inv.length < p.st.inv) {
      Game.storePart(part);
      return true;
    }
    if (USE_WORK && p.scrap < p.st.scrapCap) {
      const r = Game.stripPart(part);
      if (r && !r.full) return true;
    }
  }
  /* Put bagged parts into empty slots. */
  for (const q of p.inv.slice()) {
    if (Game.slotUse(p, q.slot) < p.slots[q.slot]) {
      Game.attachPart(q);
      return true;
    }
  }
  return false;
}
/**
 * Play one whole run with the bot and return a summary object of how it went.
 * Returns `{stuck: true, ...}` if the bot cannot find a way to move for too long.
 * @param {string} seed
 * @param {string} chassis starting frame
 * @param {string} diff difficulty name
 */
function run(seed, chassis, diff) {
  let died = null,
    ended = null,
    ascend = 0;
  // Silence the UI hooks; the engine calls them for toasts, sheets and so on.
  Hook.death = () => {
    died = true;
  };
  Hook.ascend = () => {
    ascend++;
  };
  Hook.machine = () => {};
  Hook.item = () => {};
  Hook.story = () => {};
  Hook.toast = () => {};
  Hook.hint = () => {};
  // Optional start on a deeper level (START=n).
  const startD = +(process.env.START || 0);
  Game.newGame({
    seed,
    chassis,
    difficulty: diff,
    name: 'BOT',
    startDepth: startD,
    mode: process.env.IRON === '1' ? 'iron' : 'reboot',
    density: process.env.DENSITY || 'normal',
  });
  // On a deeper start, replace the starting rig with a preset kit scaled to that depth.
  if (startD) {
    const P0 = Game.player();
    const kits = {
      3: [
        'drum_fiss',
        'gen_clerk',
        'leg_ground',
        'leg_ground',
        'leg_ground',
        'pl_comp',
        'pl_steel',
        'hs_sink',
        'tg_comp',
        'sh_def',
        'slug',
        'plasma_c',
        'rocket',
      ],
      5: [
        'fus_lat',
        'ion_led',
        'leg_arb',
        'leg_arb',
        'leg_arb',
        'pl_vault',
        'pl_comp',
        'hs_loop',
        'hs_cryo',
        'tg_act',
        'sh_def',
        'driver',
        'lance',
        'plasma_r',
        'demo',
      ],
      7: [
        'core_chan',
        'fus_lat',
        'tr_siege',
        'tr_siege',
        'pl_seal',
        'pl_bench',
        'hs_cryo',
        'hs_void',
        'tg_lock',
        'sh_ward',
        'rp_nano',
        'gauss',
        'phase',
        'lance',
        'driver',
        'thermo',
      ],
    };
    // Kits exist for depths 3, 5 and 7; any other depth uses the depth 5 kit.
    const kit = kits[startD] || kits[5];
    P0.parts = kit.map(id => vm.runInContext('makePart', ctx)(id, { prov: 'kit' }));
    // Give the player exactly as many slots as the kit fills, plus core, scrap and energy.
    for (const s of ['head', 'torso', 'arms', 'legs'])
      P0.slots[s] = P0.parts.filter(q => q.slot === s).length;
    P0.coreMax = P0.core = Math.round(130 * Math.pow(1.15, startD));
    P0.scrap = 150;
    Game.derive(P0);
    P0.energy = P0.st.eCap;
    Game.computeFOV();
  }
  const G = () => M.G;
  slotsSpent = 0;
  let steps = 0,
    stuck = 0,
    levelStart = [];
  // Main loop: one pass per action, at most 60000. Each pass ends at the first step that acts
  // (`continue`); the order below is the bot's priority list.
  while (steps++ < 60000) {
    const g = G();
    // Stop on death (Permadeath), on an ending, or after too many lost fights.
    if (g.over) break;
    if (g.ending) break;
    if (g.stats.downs >= +(process.env.MAXDOWNS || 6)) break;
    // Dismiss the takedown screen; with ONE=1 stop once the start level has been left.
    if (g.pendingDown) Game.clearDown();
    if (process.env.ONE && g.depth > +process.env.START) break;
    const p = Game.player();
    // Step 1: between levels, ratify. Spend slot points round robin, take the first firmware
    // choice, and record the part tier and scrap on arrival for the statistics.
    if (g.pending) {
      while (g.pending.slots > 0) Game.ratifySlot(SLOT_PLAN[slotsSpent++ % SLOT_PLAN.length]);
      while (g.pending.fwChoices && g.pending.fwChoices.length)
        Game.ratifyFirm(g.pending.fwChoices[0]);
      Game.finishRatify();
      levelStart[g.depth] = g.turns;
      (TIERS[g.depth] = TIERS[g.depth] || []).push(
        p.parts.length ? p.parts.reduce((a, q) => a + q.tier, 0) / p.parts.length : 0
      );
      (SCRAP[g.depth] = SCRAP[g.depth] || []).push(p.scrap);
      continue;
    }
    // Statistics only: count awake hostiles within 10 tiles, and distinct hunters met.
    {
      const near = g.bots.filter(
        b =>
          !b.isP &&
          !b.disabled &&
          Game.hostile(b, p) &&
          (b.aware > 0 || b.hunter) &&
          Math.max(Math.abs(b.x - p.x), Math.abs(b.y - p.y)) <= 10
      );
      ENG.n++;
      ENG.sum += near.length;
      if (near.length >= 3) ENG.ge3++;
      if (near.length >= 5) ENG.ge5++;
      ENG.peak = Math.max(ENG.peak, near.length);
      g.bots.forEach(b => {
        if (b.hunter && !ENG.ids.has(g.depth + ':' + b.id)) {
          ENG.ids.add(g.depth + ':' + b.id);
          ENG.hunters++;
        }
      });
    }
    // Step 2: handle the part under the player and fill free slots.
    if (manage(p)) continue;
    // Step 3: bench work when no hostile is in view.
    if (
      benchManage(
        p,
        M.G.bots.some(b => !b.isP && M.VIS()[idx(b.x, b.y)] && Game.hostile(b, p))
      )
    )
      continue;
    /* Repair when low and standing at a machine is too complex; use heat waits. */
    // Step 4: fight. Find hostiles in view, nearest first.
    const vis = M.VIS();
    const enemies = g.bots.filter(b => !b.isP && vis[idx(b.x, b.y)] && Game.hostile(b, p));
    if (enemies.length) {
      enemies.sort(
        (a, b) =>
          Math.max(Math.abs(a.x - p.x), Math.abs(a.y - p.y)) -
          Math.max(Math.abs(b.x - p.x), Math.abs(b.y - p.y))
      );
      // Melee if adjacent; fire if a volley is ready, the shot is clear and heat is under 140;
      // wait to cool down if heat is 140 or more; otherwise fall through and keep moving.
      const e = enemies[0];
      const d = Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y));
      if (d === 1) {
        Game.attackBot(e);
        continue;
      }
      const plan = Game.volleyPlan(e.x, e.y);
      if (plan.ready.length && Game.hasLOF(p.x, p.y, e.x, e.y) && p.heat < 140) {
        Game.fireVolley(e.x, e.y);
        continue;
      }
      if (p.heat >= 140) {
        Game.playerWait();
        continue;
      }
    }
    /* Pick a destination: repair when hurt, items near, then lift. */
    // Step 5: choose where to go. With GUT=1, stay in disable mode and walk to the nearest
    // visible disabled robot that still has parts; gut its best part when adjacent.
    let goal = null;
    if (process.env.GUT === '1') {
      g.fireMode = 'disable';
      if (!enemies.length) {
        const off = g.bots
          .filter(b => b.disabled && M.VIS()[idx(b.x, b.y)] && b.parts.some(q => !q.nodrop))
          .sort(
            (a, b) =>
              Math.max(Math.abs(a.x - p.x), Math.abs(a.y - p.y)) -
              Math.max(Math.abs(b.x - p.x), Math.abs(b.y - p.y))
          )[0];
        if (off) {
          if (Math.max(Math.abs(off.x - p.x), Math.abs(off.y - p.y)) === 1) {
            const q = off.parts.filter(q => !q.nodrop).sort((a, b) => b.tier - a.tier)[0];
            Game.gutPart(off, q);
            continue;
          }
          goal = [off.x, off.y];
        }
      }
    }
    // A repair bay with core charges left, when the core is under 60 percent, scrap is above 5
    // and no hostile is in view: go to it, and use it when adjacent. If scrap is nearly gone,
    // zero its core charges so the bot does not keep returning to it.
    const bay = g.map.mach.find(
      k => k.type === 'repair' && g.map.ex[idx(k.x, k.y)] && k.coreCharges > 0
    );
    if (bay && p.core < p.coreMax * 0.6 && p.scrap > 5 && !enemies.length) {
      const d = Math.max(Math.abs(p.x - bay.x), Math.abs(p.y - bay.y));
      if (d <= 1) {
        Game.repairCore(bay);
        const worst = p.parts
          .filter(q => q.integ < q.max * 0.7)
          .sort((a, b) => a.integ / a.max - b.integ / b.max)[0];
        if (worst && bay.charges > 0 && p.scrap > 4) Game.repairPart(bay, worst);
        if (p.core >= p.coreMax * 0.6 || bay.coreCharges <= 0 || p.scrap <= 5) {
          bay.coreCharges = bay.coreCharges > 0 && p.scrap <= 5 ? 0 : bay.coreCharges;
        }
        continue;
      }
      goal = [bay.x, bay.y];
    }
    // After 700 turns on one level the bot stops detouring for loot and heads for the lift.
    // Otherwise it goes for nearby scrap piles (when below the cap) and nearby parts (when the
    // bag has room or scrap can still be stored), nearest first.
    const tooLong = g.turns - (levelStart[g.depth] || 0) > 700;
    const scrapGoal = tooLong
      ? null
      : g.map.items
          .filter(
            i =>
              i.scrap &&
              g.map.ex[idx(i.x, i.y)] &&
              Math.max(Math.abs(i.x - p.x), Math.abs(i.y - p.y)) < 12 &&
              p.scrap < p.st.scrapCap - 5
          )
          .sort(
            (a, b) =>
              Math.max(Math.abs(a.x - p.x), Math.abs(a.y - p.y)) -
              Math.max(Math.abs(b.x - p.x), Math.abs(b.y - p.y))
          )[0];
    const items = tooLong
      ? []
      : g.map.items.filter(
          i =>
            i.part &&
            Math.max(Math.abs(i.x - p.x), Math.abs(i.y - p.y)) < 14 &&
            g.map.ex[idx(i.x, i.y)]
        );
    const usefulBag = USE_WORK
      ? p.inv.length < p.st.inv || p.scrap < p.st.scrapCap
      : p.inv.length < p.st.inv;
    if (!goal && scrapGoal && !enemies.length) goal = [scrapGoal.x, scrapGoal.y];
    if (!goal && items.length && usefulBag) {
      items.sort(
        (a, b) =>
          Math.max(Math.abs(a.x - p.x), Math.abs(a.y - p.y)) -
          Math.max(Math.abs(b.x - p.x), Math.abs(b.y - p.y))
      );
      goal = [items[0].x, items[0].y];
    }
    // Step 6: standing on the lift: go up.
    if (Game.tile(p.x, p.y) === T.UP) {
      Game.ascend();
      continue;
    }
    // Nothing else to do: head for the lift. On the final level (the reading room) go to the
    // boss, or when it is gone to the ending machine at (32, 8) and finish the game.
    if (!goal) {
      if (g.map.reading) {
        const boss = g.bots.find(b => b.boss);
        if (!boss) {
          const near = Math.max(Math.abs(p.x - 32), Math.abs(p.y - 8));
          if (near <= 1) {
            Game.finishGame('sole');
            ended = 'sole';
            break;
          }
          goal = [32, 8];
        } else goal = [boss.x, boss.y];
      } else goal = [g.map.ux, g.map.uy];
    }
    if (goal[0] === p.x && goal[1] === p.y) goal = [g.map.ux, g.map.uy];
    // Step 7: take one step along the shortest path. If there is no path, fall back to the
    // lift; if there is still none, wait, and give up the run as stuck after 400 such waits.
    let path = Game.bfsPath(p.x, p.y, goal[0], goal[1]);
    if ((!path || !path.length) && !g.map.reading) {
      goal = [g.map.ux, g.map.uy];
      path = Game.bfsPath(p.x, p.y, goal[0], goal[1]);
    }
    if (!path || !path.length) {
      stuck++;
      Game.playerWait();
      if (stuck > 400) {
        console.log('STUCK no path', seed, g.depth, p.x, p.y, goal, Game.tile(goal[0], goal[1]));
        return { stuck: true, depth: g.depth, seed, chassis };
      }
      continue;
    }
    // Push past a disabled robot in the way, else move; a failed move waits and counts as
    // stuck (the run is abandoned after 2000).
    const [nx, ny] = path[0];
    {
      const off = Game.botAt(nx, ny);
      if (off && off.disabled) {
        Game.shovePast(off);
        continue;
      }
    }
    const ok = Game.playerMove(nx - p.x, ny - p.y);
    if (!ok) {
      stuck++;
      Game.playerWait();
      if (stuck > 2000) {
        console.log(
          'STUCK move',
          seed,
          g.depth,
          p.x,
          p.y,
          goal,
          nx,
          ny,
          Game.tile(nx, ny),
          !!Game.machAt(nx, ny),
          Game.botAt(nx, ny) && Game.botAt(nx, ny).name
        );
        return { stuck: true, depth: g.depth, seed, chassis };
      }
    }
  }
  // End of run: optional loadout summary, then the result object used by the report below.
  const g = G();
  const P = Game.player();
  const dd = {
    w: P.parts.filter(q => q.kind === 'weapon').length,
    rw: P.parts.filter(q => q.kind === 'weapon' && q.wclass !== 'melee').length,
    pw: P.parts.filter(q => q.kind === 'power').length,
    dr: P.parts.filter(q => q.kind === 'drive').length,
    e: Math.round(P.energy),
    gen: P.st.gen,
    up: P.st.upE,
    m: Math.round(P.scrap),
    h: Math.round(P.heat),
    inv: P.inv.length,
    slots: Object.values(P.slots).reduce((a, b) => a + b, 0),
    n: P.parts.length,
    mt: P.st.moveTime,
    cm: P.coreMax,
  };
  if (process.env.DD) console.log(JSON.stringify(dd));
  return {
    downs: g.stats.downs || 0,
    gutted: g.stats.gutted || 0,
    disabled: g.stats.disabled || 0,
    kb: g.stats.kb,
    strip: g.stats.stripped || 0,
    patch: g.stats.patched || 0,
    cann: g.stats.cannibal || 0,
    weld: g.stats.welded || 0,
    avgTier: P.parts.length ? P.parts.reduce((a, q) => a + q.tier, 0) / P.parts.length : 0,
    nParts: P.parts.length,
    scrapEnd: P.scrap,
    seed,
    chassis,
    depth: g.depth,
    turns: g.turns,
    kills: g.stats.killTotal,
    killer: g.over && g.over.killer,
    parts: Game.player().parts.length,
    ended,
    steps,
    core: Game.player().core,
  };
}
// Run the requested number of runs, cycling through chassis. Any exception ends the script.
const t0 = Date.now();
const results = [];
for (let i = 0; i < runs; i++) {
  const c = chassisList[i % chassisList.length];
  try {
    results.push(run('SIM' + i, c, diffName));
  } catch (e) {
    console.log('CRASH seed SIM' + i, c, e.stack);
    process.exit(1);
  }
}
// Report. avg(k) is the mean of result field k over all runs.
const avg = k => results.reduce((s, r) => s + (r[k] || 0), 0) / results.length;
// How many runs ended at each depth.
const hist = {};
results.forEach(r => (hist[r.depth] = (hist[r.depth] || 0) + 1));
console.log('runs', results.length, 'time', Date.now() - t0, 'ms');
console.log('depth histogram', JSON.stringify(hist));
console.log(
  'avg depth',
  avg('depth').toFixed(2),
  'turns',
  avg('turns').toFixed(0),
  'kills',
  avg('kills').toFixed(1)
);
console.log(
  'stuck',
  results.filter(r => r.stuck).length,
  'ended',
  results.filter(r => r.ended).length
);
// Count of runs by what killed the player, with the robot's serial number removed.
const killers = {};
results.forEach(r => {
  if (r.killer) {
    const k = r.killer.replace(/-\d+$/, '');
    killers[k] = (killers[k] || 0) + 1;
  }
});
console.log('killers', JSON.stringify(killers));
// Average depth for each chassis.
const byC = {};
results.forEach(r => {
  (byC[r.chassis] = byC[r.chassis] || []).push(r.depth);
});
for (const c in byC) console.log(c, (byC[c].reduce((a, b) => a + b, 0) / byC[c].length).toFixed(2));

// Kitbash outcomes summed over all runs, then how often the bot used the bench actions.
const tot = {};
results.forEach(r => {
  if (r.kb) for (const k in r.kb) tot[k] = (tot[k] || 0) + r.kb[k];
});
console.log(
  'kitbash',
  JSON.stringify(tot),
  'per run strip',
  avg('strip').toFixed(1),
  'patch',
  avg('patch').toFixed(1),
  'donor',
  avg('cann').toFixed(1),
  'weld',
  avg('weld').toFixed(1),
  'avgTier',
  avg('avgTier').toFixed(2),
  'parts',
  avg('nParts').toFixed(1),
  'scrap',
  avg('scrapEnd').toFixed(0)
);

// Average part tier and scrap on arrival at each level, how crowded combat got, and takedowns.
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
console.log(
  'on arrival, avg part tier by level',
  Object.keys(TIERS)
    .map(
      d =>
        'L' +
        (+d + 1) +
        ':' +
        mean(TIERS[d]).toFixed(1) +
        '(n' +
        TIERS[d].length +
        ', scrap ' +
        mean(SCRAP[d]).toFixed(0) +
        ')'
    )
    .join(' ')
);

console.log(
  'crowding: avg chasing you',
  (ENG.sum / ENG.n).toFixed(2),
  '| 3+ chasing',
  ((100 * ENG.ge3) / ENG.n).toFixed(1) + '% of actions',
  '| 5+',
  ((100 * ENG.ge5) / ENG.n).toFixed(1) + '%',
  '| peak',
  ENG.peak,
  '| hunters per run',
  (ENG.hunters / results.length).toFixed(1)
);

console.log(
  'takedowns per run',
  avg('downs').toFixed(2),
  'disabled',
  avg('disabled').toFixed(1),
  'gutted',
  avg('gutted').toFixed(1),
  'kills per 100 turns',
  ((100 * avg('kills')) / avg('turns')).toFixed(2)
);
