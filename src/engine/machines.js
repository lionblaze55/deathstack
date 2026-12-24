/**
 * Machine rules: what the player can do at the fixed machines on a floor.
 *
 * Covers the Public Terminal hacking minigame (terminalCommands, runHack, applyHack), schematics
 * and the Fabricator (addSchematic, fabCost, fabricate, refitCost, refit), and the Repair Bay and
 * Coolant Vent (repairPart, repairCore, useCoolant). Machines themselves are plain objects in
 * `G.map.mach`, created by `populate()` in populate.js (fields used here: `type`, `tier`, `trace`,
 * `used`, `locked`, `doc`, `doc2`, `charges`, `coreCharges`).
 *
 * Works closely with: populate.js (creates machines), encounters.js (calls `applyHack` and
 * `addDoc` for its NPC rewards), api.js (exports these as `Game.*`) and ui/sheets/machines.js
 * (the UI that calls them). Every action here may cost game time through `advance()`.
 *
 * Rules for editing: all state must stay plain JSON on `G` or on the machine object, because
 * saves are `JSON.stringify(G)`. Use `R()` (seeded) for chance, never `Math.random`, so runs
 * replay exactly. In this file `G.seals` counts forged certificates (hacked at a terminal) and
 * has nothing to do with the hex fire button, which the legacy name `seal` also refers to.
 */

// ---- Terminal hacking ----

/**
 * Builds the list of hack commands a terminal currently offers, with success odds.
 * Commands already run successfully on this terminal (`m.used`) are left out. The vault and
 * turret commands only appear when the floor has a locked vault door or a turret.
 * Odds are base + your hacking stat - 6 per terminal tier - 0.3 per point of trace - a third of
 * your corruption, rounded and clamped to 3..98 percent.
 * @param {Machine} m the terminal being hacked (`type === 'terminal'`)
 * @returns {{id: string, label: string, desc: string, pct: number}[]} the available commands;
 *   `pct` is the success chance in percent
 */
function terminalCommands(m) {
  const list = [];
  const p = player();
  // Success chance for a command with base odds `b`, after hacking skill and penalties.
  const pct = b =>
    clamp(
      Math.round(b + p.st.hack - (m.tier || 1) * 6 - (m.trace || 0) * 0.3 - (p.corrupt || 0) / 3),
      3,
      98
    );
  const add = (id, label, desc, b) => {
    if (!m.used[id]) list.push({ id, label, desc, pct: pct(b) });
  };
  if (m.doc) add('doc', 'Decrypt shard: ' + DOCS[m.doc].t, 'Adds this shard to your Data tab.', 90);
  if (m.doc2)
    add('doc2', 'Decrypt shard: ' + DOCS[m.doc2].t, 'Adds this shard to your Data tab.', 75);
  add('map', 'Download floor plan', 'Reveals the layout of this floor.', 85);
  add('exit', 'Locate lift', 'Marks the lift on your map.', 92);
  add('census', 'Run ping sweep', 'Shows every robot on the floor for 60 turns.', 72);
  add('expunge', 'Wipe your record', 'Reduces your Wanted level by 30.', 60);
  add('schem', 'Download schematic', 'Lets you fabricate a new part.', 66);
  if (G.map.vaultDoors && G.map.vaultDoors.some(([x, y]) => tile(x, y) === T.VAULT))
    add('vault', 'Unlock vault', 'Opens a locked vault on this floor.', 62);
  if (G.bots.some(b => b.ai === 'turret'))
    add('turrets', 'Stand down turrets', 'Disables turrets on this floor.', 58);
  add('recall', 'Spoof an all-clear', 'Sends alerted robots back to patrol.', 50);
  add(
    'forge',
    'Forge a root certificate',
    'High risk. Three certificates allow a different ending.',
    28
  );
  return list;
}

/**
 * Attempts one hack command: rolls against its odds, applies the effect on success, and adds
 * trace either way. A success adds 7 trace and a failure 26 (times 0.75 with the Root Kit
 * firmware, internal id `poa`). A failure also adds 2 Exposure. When trace reaches 100 the
 * terminal locks for good, adds 15 Exposure, alerts robots within 18 tiles and calls a repo crew
 * (hunters). Every attempt takes 60 time units, win or lose.
 * @param {Machine} m the terminal being hacked
 * @param {string} cmdId the `id` of one of the commands from `terminalCommands(m)`
 * @returns {{ok: boolean, roll: number, pct: number, msg: string, locked: boolean}|null} the
 *   outcome (the UI shows `msg`), or null if that command is not currently offered
 */
function runHack(m, cmdId) {
  const p = player();
  const cmd = terminalCommands(m).find(c => c.id === cmdId);
  if (!cmd) return null;
  // Success when a 0..99 roll lands under the command's percent chance.
  const roll = Math.floor(R() * 100);
  const ok = roll < cmd.pct;
  const bump = has('poa') ? 0.75 : 1;
  m.trace = (m.trace || 0) + (ok ? 7 : 26) * bump;
  G.stats.hacks++;
  let msg = '';
  if (ok) {
    m.used[cmdId] = 1;
    msg = applyHack(m, cmdId);
    G.stats.hackOk++;
    log('HACK ok: ' + cmd.label + ' (' + cmd.pct + '%, rolled ' + roll + ').', 'good');
  } else {
    log('HACK failed: ' + cmd.label + ' (' + cmd.pct + '%, rolled ' + roll + ').', 'warn');
    addScr(2);
    msg = 'Access denied. Trace is rising.';
  }
  // Trace complete: lock the terminal and punish the player.
  let locked = false;
  if (m.trace >= 100) {
    m.locked = true;
    locked = true;
    addScr(15);
    rouseAround(p, 18);
    log('Trace complete. The terminal locks and the Landlord knows where you are.', 'bad');
    spawnHunters('Trace complete. A repo crew is on its way.');
  }
  advance(60);
  return { ok, roll, pct: cmd.pct, msg, locked };
}

/**
 * Applies the effect of one successful hack command. Also called directly by encounters.js, so
 * NPC rewards can reuse the map and lift commands without a terminal roll.
 * @param {Machine} m the terminal (or NPC machine) the command ran on
 * @param {string} id a command id from `terminalCommands`: doc, doc2, map, exit, census,
 *   expunge, schem, vault, turrets, recall or forge
 * @returns {string} the result text shown to the player, or '' for an unknown id
 */
function applyHack(m, id) {
  const p = player();
  switch (id) {
    case 'doc':
      return addDoc(m.doc);
    case 'doc2':
      return addDoc(m.doc2);
    case 'map':
      // Mark every non-wall tile as explored, then any wall that touches a walkable tile.
      for (let i = 0; i < MW * MH; i++)
        if (G.map.t[i] !== T.WALL && G.map.t[i] !== T.HARD) G.map.ex[i] = 1;
      for (let y = 1; y < MH - 1; y++)
        for (let x = 1; x < MW - 1; x++) {
          if (G.map.t[idx(x, y)] === T.WALL) {
            let n = false;
            for (const [a, b] of DIRS) if (passable(tile(x + a, y + b))) n = true;
            if (n) G.map.ex[idx(x, y)] = 1;
          }
        }
      return 'Floor plan downloaded. Open the Map to see it.';
    case 'exit':
      G.map.ex[idx(G.map.ux, G.map.uy)] = 1;
      G.map.exitKnown = true;
      return 'Lift located. It is marked on your Map.';
    case 'census':
      // Clock units: 100 per turn, so 6000 is the 60 turns promised to the player.
      G.censusUntil = G.clock + 6000;
      return 'Ping sweep active for 60 turns.';
    case 'expunge':
      G.scrutiny = Math.max(0, G.scrutiny - 30);
      return 'Record wiped. Wanted level reduced by 30.';
    case 'schem':
      return addSchematic();
    case 'vault':
      // Turn each still-locked vault door into an ordinary door and reveal it.
      for (const [x, y] of G.map.vaultDoors)
        if (tile(x, y) === T.VAULT) {
          G.map.t[idx(x, y)] = T.DOOR;
          G.map.ex[idx(x, y)] = 1;
        }
      return 'Vault unlocked. It is marked on your Map.';
    case 'turrets':
      // Stun counts down by 1 each time the bot acts (ai.js), so 9999 keeps turrets down.
      for (const b of G.bots) if (b.ai === 'turret') b.stun = 9999;
      return 'Turrets are standing down.';
    case 'recall':
      // Calm every Landlord-faction robot: clear alert, hunter flag and current path.
      for (const b of G.bots)
        if (!b.isP && b.fac === 'estate') {
          b.aware = 0;
          b.hunter = 0;
          b.path = null;
        }
      return 'All units returning to patrol.';
    case 'forge':
      // Three forged certificates unlock the 'forgery' ending (see ending.js).
      G.seals++;
      return 'You now hold ' + G.seals + ' of 3 forged certificates.';
  }
  return '';
}

// ---- Data shards and schematics ----

/**
 * Adds a data shard (story collectible, internal name `docs`) to the player's DATA tab.
 * @param {string} id key into the `DOCS` table in data/story.js
 * @returns {string} result text for the UI; 'Already decrypted.' if the id is empty or owned
 */
function addDoc(id) {
  if (!id || G.docs.includes(id)) return 'Already decrypted.';
  G.docs.push(id);
  log('Shard decrypted: ' + DOCS[id].t + '.', 'story');
  return 'Shard decrypted: ' + DOCS[id].t;
}

/**
 * Teaches the player the schematic of a random part they have not learned yet, so the
 * Fabricator can print it. Candidates are droppable parts (not `nodrop`, not the 'gaze' part)
 * within two tiers below the cap. The default cap is the floor depth + 2, at most tier 8.
 * @param {number} [fromTier] tier cap to use instead of depth + 2
 * @returns {string} result text for the UI
 */
function addSchematic(fromTier) {
  const tier = fromTier || Math.min(8, G.depth + 2);
  const pool = Object.values(PART_DEFS).filter(
    d =>
      !d.nodrop &&
      d.id !== 'gaze' &&
      d.tier <= tier &&
      d.tier >= tier - 2 &&
      !G.schem.includes(d.id)
  );
  if (!pool.length) return 'No new schematics here.';
  const d = pick(pool);
  G.schem.push(d.id);
  log('Schematic learned: ' + d.name + '.', 'good');
  return 'Schematic learned: ' + d.name;
}

// ---- Fabricator ----

/**
 * Scrap price to print a part from its schematic: 18 + 3 * tier squared + 3 * tier, reduced by
 * the frame's fabricator discount (the Chop Shop frame has 30%).
 * @param {string} id key into `PART_DEFS`
 * @returns {number} the cost in scrap
 */
function fabCost(id) {
  const d = PART_DEFS[id];
  const base = 18 + d.tier * d.tier * 3 + d.tier * 3;
  return Math.round(base * (1 - (CHASSIS[G.chassis].mods.fabDiscount || 0)));
}

/**
 * Prints a new part at a Fabricator. The part goes to the bag, or onto the floor beside the
 * player if the bag is full. Takes 150 time units.
 * @param {string} id key into `PART_DEFS`; the caller must already know the schematic
 * @returns {boolean} false if the player cannot afford it
 */
function fabricate(id) {
  const p = player();
  const c = fabCost(id);
  if (p.scrap < c) return false;
  p.scrap -= c;
  const part = makePart(id, { prov: 'Fabricated by you', affix: null });
  if (p.inv.length < p.st.inv) p.inv.push(part);
  else dropNear(p.x, p.y, { part });
  derive(p);
  log('Fabricated ' + part.name + ' for ' + c + ' scrap.', 'good');
  G.stats.fabbed++;
  fx({ k: 'sfx', s: 'attach' });
  advance(150);
  return true;
}

/**
 * Scrap price to refit a part with an affix: 12 + 8 per part tier.
 * @param {Part} part the part to refit
 * @returns {number} the cost in scrap
 */
function refitCost(part) {
  return Math.round(12 + part.tier * 8);
}

/**
 * Applies an affix to a part at the Fabricator. A part can be refit once (`part.refit` records
 * which affix). The affix is applied to a fully repaired copy so its effect on maximum
 * integrity is measured cleanly, then the part keeps the same fraction of integrity it had
 * before. `baseMax`, the pre-wear maximum used by field repair, is scaled by the same change.
 * Takes 100 time units.
 * @param {Part} part the part to refit
 * @param {string} refitId key into `AFFIXES`
 * @returns {boolean} false if unaffordable or the part was already refit
 */
function refit(part, refitId) {
  const p = player();
  const c = refitCost(part);
  if (p.scrap < c || part.refit) return false;
  p.scrap -= c;
  const ratio = part.integ / part.max;
  const oldMax = part.max;
  part.integ = part.max;
  AFFIXES[refitId].apply(part);
  part.max = part.integ;
  if (part.baseMax) part.baseMax = Math.round((part.baseMax * part.max) / oldMax);
  part.integ = Math.max(1, Math.round(part.max * ratio));
  part.refit = refitId;
  derive(p);
  log('Refit: ' + partName(part) + '.', 'good');
  fx({ k: 'sfx', s: 'attach' });
  advance(100);
  return true;
}

// ---- Repair Bay and Coolant Vent ----

/**
 * Repairs one part at a Repair Bay with no wear. Restores as much integrity as the part needs
 * or the bay has left (`m.charges`), at 0.35 scrap per point (rounded up). Takes 50 time units.
 * @param {Machine} m the Repair Bay
 * @param {Part} part the part to repair
 * @returns {boolean} false if nothing to repair, no charges, or not enough scrap
 */
function repairPart(m, part) {
  const p = player();
  const need = part.max - part.integ;
  const can = Math.min(need, m.charges);
  const c = Math.ceil(can * 0.35);
  if (can <= 0 || p.scrap < c) return false;
  p.scrap -= c;
  m.charges -= can;
  part.integ += can;
  log('Repaired ' + partName(part) + ' +' + can + '.', 'good');
  advance(50);
  return true;
}

/**
 * Repairs the player's core at a Repair Bay and clears corruption (which lowers hack odds). Uses
 * the bay's separate `coreCharges` at 0.5 scrap per point (rounded up). Takes 100 time units.
 * @param {Machine} m the Repair Bay
 * @returns {boolean} false if nothing to repair, no charges, or not enough scrap
 */
function repairCore(m) {
  const p = player();
  const need = p.coreMax - p.core;
  const can = Math.min(need, m.coreCharges);
  const c = Math.ceil(can * 0.5);
  if (can <= 0 || p.scrap < c) return false;
  p.scrap -= c;
  m.coreCharges -= can;
  p.core += can;
  p.corrupt = 0;
  log('Core repaired +' + can + '. Corruption purged.', 'good');
  advance(100);
  return true;
}

/**
 * Uses one charge of a Coolant Vent (3 per vent) to set the player's heat to zero. Free of
 * scrap cost. Takes 50 time units.
 * @param {Machine} m the Coolant Vent
 * @returns {boolean} false if the vent is empty
 */
function useCoolant(m) {
  const p = player();
  if (m.charges <= 0) return false;
  m.charges--;
  p.heat = 0;
  log('Coolant flush. Heat cleared.', 'good');
  fx({ k: 'ring', x: p.x, y: p.y, c: '#9fe9ff' });
  advance(50);
  return true;
}
