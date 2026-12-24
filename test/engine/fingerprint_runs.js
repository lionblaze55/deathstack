/**
 * Fingerprint of 30 fixed-seed bot runs.
 *
 * Plays 30 runs (seeds GOLD0 to GOLD29, cycling through chassis, difficulty, mode and patrol
 * density) with a simple deterministic bot, and prints one JSON object: for each seed a hash of
 * the final save plus depth, turns, kills, takedowns, guts, kitbash stats, score and save length.
 * Run it before and after a change and compare the output with `cmp`: any difference means the
 * game rules changed. See docs/Building-and-testing.md.
 *
 * Usage: node test/engine/fingerprint_runs.js > runs.json
 */
const fs = require('fs'),
  vm = require('vm'),
  crypto = require('crypto');
/**
 * Load the engine source into a fresh `vm` context with only the globals it needs.
 * @returns {object} the context; the engine's exports are in `ctx.module.exports`
 */
function loadEngine() {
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
  return ctx;
}
const ctx = loadEngine();
const { Game, Hook, T } = ctx.module.exports;
const M = ctx.module.exports;
// Tile index on the 64-wide map.
const idx = (x, y) => x + y * 64;
const out = {};
// Silence every UI hook; the engine calls them for toasts, sheets and sounds.
for (const k of Object.keys(Hook)) Hook[k] = () => {};
// Settings cycled through by run number.
const frames = ['bailiff', 'notary', 'courier', 'liquid', 'furnace', 'null'];
const diffs = ['mediated', 'standard', 'contested', 'hostile'];
const modes = ['reboot', 'iron'];
const dens = ['light', 'normal', 'heavy'];
// One run per seed.
for (let i = 0; i < 30; i++) {
  const seed = 'GOLD' + i;
  Game.newGame({
    seed,
    chassis: frames[i % 6],
    difficulty: diffs[i % 4],
    mode: modes[i % 2],
    density: dens[i % 3],
    name: 'BOT',
    doctrine: i % 3 ? 'steady' : 'hard',
    clauses: i % 5 == 0 ? ['glass'] : [],
  });
  let steps = 0;
  // The bot takes at most 1500 actions. Each pass does the first thing below that applies.
  while (steps++ < 1500) {
    const g = M.G;
    if (g.over || g.ending) break;
    const p = Game.player();
    // Dismiss the takedown screen after a lost fight.
    if (g.pendingDown) Game.clearDown();
    // Between levels: spend ratify slots, take the first firmware choice, then continue.
    if (g.pending) {
      while (g.pending.slots > 0)
        Game.ratifySlot(['arms', 'torso', 'legs', 'head'][(g.pending.slots + g.depth) % 4]);
      while (g.pending.fwChoices.length) Game.ratifyFirm(g.pending.fwChoices[0]);
      Game.finishRatify();
      continue;
    }
    // Alternate between disabling and killing: disable for 12 of every 40 actions.
    g.fireMode = steps % 40 < 12 ? 'disable' : 'kill';
    const vis = M.VIS();
    const foes = g.bots.filter(b => !b.isP && vis[idx(b.x, b.y)] && Game.hostile(b, p));
    // 1. A part on the floor: attach it to a free slot, else sometimes swap it for an attached
    // part of the same slot, else store it in the bag, else strip it for scrap.
    const it = Game.itemAt(p.x, p.y);
    if (it && it.part) {
      const q = it.part;
      if (Game.slotUse(p, q.slot) < p.slots[q.slot]) {
        Game.attachPart(q);
        continue;
      }
      const old = p.parts.filter(x => x.slot === q.slot)[0];
      if (steps % 3 == 0 && old) {
        Game.previewSwap(q, old.uid);
        Game.attachPart(q, old.uid);
        continue;
      }
      if (p.inv.length < p.st.inv) {
        Game.storePart(q);
        continue;
      }
      Game.stripPart(q);
      continue;
    }
    // 2. Safe with three or more bagged parts: kitbash the first three (boosted every 4th time).
    if (!foes.length && p.inv.length >= 3) {
      const r = Game.kitbash(p.inv.slice(0, 3), steps % 4 == 0 ? 1 : 0);
      if (r) continue;
    }
    // 3. Safe with a part below 40 percent: repair it from a bagged donor or with a patch.
    const hurt = p.parts.find(q => q.integ < q.max * 0.4);
    if (hurt && !foes.length) {
      if (p.inv[0] && steps % 2) {
        if (Game.cannibalize(hurt, p.inv[0])) continue;
      }
      if (Game.patchPart(hurt)) continue;
    }
    // 4. Safe with the core below 30 percent: weld it.
    if (p.core < p.coreMax * 0.3 && !foes.length && Game.weldCore()) continue;
    // 5. A disabled robot next to us: gut its first part, or finish it off every other time.
    const off = g.bots.find(
      b => b.disabled && Math.max(Math.abs(b.x - p.x), Math.abs(b.y - p.y)) === 1
    );
    if (off && off.parts.length) {
      Game.gutPart(off, off.parts[0]);
      continue;
    }
    if (off && steps % 2) {
      Game.finishBot(off);
      continue;
    }
    // 6. A hostile in view: melee when adjacent, else fire when a volley is ready.
    if (foes.length) {
      const e = foes[0];
      if (Math.max(Math.abs(e.x - p.x), Math.abs(e.y - p.y)) === 1) {
        Game.attackBot(e);
        continue;
      }
      const pl = Game.volleyPlan(e.x, e.y);
      if (pl.ready.length) {
        Game.fireVolley(e.x, e.y);
        continue;
      }
    }
    // 7. Beside an unlocked terminal: every 5th action run its first command.
    const near = (g.map.mach || []).find(
      k =>
        k.type === 'terminal' &&
        !k.locked &&
        Math.max(Math.abs(k.x - p.x), Math.abs(k.y - p.y)) <= 1
    );
    if (near && steps % 5 == 0) {
      const c = Game.terminalCommands(near)[0];
      if (c) {
        Game.runHack(near, c.id);
        continue;
      }
    }
    // 8. On the lift: go up.
    if (Game.tile(p.x, p.y) === T.UP) {
      Game.ascend();
      continue;
    }
    // 9. Otherwise walk toward the lift, pushing past disabled robots; wait when blocked.
    let path = Game.bfsPath(p.x, p.y, g.map.ux, g.map.uy);
    if (!path || !path.length) {
      Game.playerWait();
      continue;
    }
    const [nx, ny] = path[0];
    const bb = Game.botAt(nx, ny);
    if (bb && bb.disabled) {
      Game.shovePast(bb);
      continue;
    }
    if (!Game.playerMove(nx - p.x, ny - p.y)) Game.playerWait();
  }
  // Record the result of this run.
  const g = M.G;
  const s = Game.saveState();
  out[seed] = {
    h: crypto.createHash('sha1').update(s).digest('hex').slice(0, 12),
    d: g.depth,
    t: g.turns,
    k: g.stats.killTotal,
    dn: g.stats.downs || 0,
    g: g.stats.gutted || 0,
    kb: JSON.stringify(g.stats.kb || {}),
    score: Game.finalScore(),
    len: s.length,
  };
}
console.log(JSON.stringify(out, null, 0));
