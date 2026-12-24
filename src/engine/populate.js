/**
 * Filling a freshly generated level: machines, vaults, loose parts and scrap, traps, and robot
 * squads.
 *
 * Entry points: `placeMachines` and `placeContent` (both called from `buildLevel` in mapgen.js,
 * the first before the connectivity check and the second after) and `populate(depth)` (called by
 * `enterLevel` in progression.js after the map exists). `openAround` and `dropNear` are also used
 * by combat, AI and progression code to find free tiles.
 * Works closely with engine/mapgen.js (`addMachine`, `floorsIn`, `bfsField`), data/levels.js
 * (`STRATA` counts: terms, caps, items, scrap, squads, civ, turrets), data/robots.js (`SQUADS`),
 * data/story.js (`DOCS`, `ENCOUNTERS`) and engine/parts.js (`randomPart`).
 *
 * Rules: everything here draws from `R()`, so the order of calls fixes what every seed produces.
 * The final level places things at fixed coordinates: the Root console at (32, 8), the desk lamp
 * at (32, 6) and the dormant Landlord at (32, 12). Keep them in sync with mapgen.js.
 */

// ---- Machines and vaults ----

/**
 * Places the level's machines on open floor and carves its locked vaults. Candidate spots are
 * interior floor tiles (not next to walls) more than 3 steps from the start. Each machine takes
 * a spot at least 3 tiles from every other machine. Machines, in order: Public Terminals
 * (`th.terms`, carrying this level's data shards, with any extra shards as a second shard on
 * the first terminals), a Fabricator (85% chance, none with the Fabs Offline hard term), a Repair
 * Bay, a Recycling Unit (80%), a Coolant Vent, Plasma Tanks, the level's NPC, then 1 vault
 * (2 from level index 4). A machine is skipped if no spot is free. On the final level it also adds
 * the Root console (internal `lectern`) and the desk lamp.
 *
 * A vault is a 5 x 4 closet carved from solid wall above or below a room at least 7 wide. Its door
 * is a `T.VAULT` tile that opens at a terminal or by explosives, and it holds 3 parts.
 * @param {GameMap} m the map (modified in place)
 * @param {object} th the `STRATA` row for this level
 * @param {number} depth level index
 * @param {Int16Array} d walking distance from the start for each tile (`bfsField`)
 */
function placeMachines(m, th, depth, d) {
  const rooms = m.rooms.filter(r => !m.reading || r !== m.reading);
  const spots = [];
  for (const r of rooms) {
    const fl = floorsIn(m, r, true).filter(
      p =>
        m.t[idx(p[0], p[1])] !== T.DOWN && m.t[idx(p[0], p[1])] !== T.UP && d[idx(p[0], p[1])] > 3
    );
    if (fl.length) spots.push({ r, fl });
  }
  // Spots already taken; every machine keeps 3 tiles from all the others.
  const used = new Set();
  const takeSpot = () => {
    for (let i = 0; i < 40; i++) {
      const s = pick(spots);
      if (!s) return null;
      const p = pick(s.fl);
      const key = idx(p[0], p[1]);
      if (used.has(key)) continue;
      if ([...used].some(u => cheb(u % MW, (u / MW) | 0, p[0], p[1]) < 3)) continue;
      used.add(key);
      return p;
    }
    return null;
  };
  // Terminals: each carries a data shard for this level that the player has not found yet.
  const docs = Object.keys(DOCS).filter(k => DOCS[k].s === depth && !G.docs.includes(k));
  for (let i = 0; i < th.terms; i++) {
    const p = takeSpot();
    if (!p) continue;
    addMachine(m, 'terminal', p[0], p[1], {
      tier: depth + 1,
      trace: 0,
      used: {},
      doc: docs.shift() || null,
      name: 'Public Terminal',
    });
  }
  // Shards left over after every terminal has one are added as second shards.
  while (docs.length) {
    const t = m.mach.find(k => k.type === 'terminal' && !k.doc2);
    if (!t) break;
    t.doc2 = docs.shift();
  }
  if (!clause('nofab') && R() < 0.85) {
    const p = takeSpot();
    if (p) addMachine(m, 'fab', p[0], p[1], { name: 'Fabricator', tier: depth + 1 });
  }
  {
    const p = takeSpot();
    if (p)
      addMachine(m, 'repair', p[0], p[1], {
        name: 'Repair Bay',
        charges: 40 + depth * 16,
        coreCharges: 20 + depth * 5,
      });
  }
  if (R() < 0.8) {
    const p = takeSpot();
    if (p) addMachine(m, 'scrap', p[0], p[1], { name: 'Recycling Unit' });
  }
  {
    const p = takeSpot();
    if (p) addMachine(m, 'coolant', p[0], p[1], { name: 'Coolant Vent', charges: 3 });
  }
  for (let i = 0; i < (th.caps || 2 + (depth >> 1)); i++) {
    const p = takeSpot();
    if (!p) continue;
    addMachine(m, 'cap', p[0], p[1], { name: 'Plasma Tank', hp: 18 + depth * 5 });
  }
  /* NPC */
  const encId = Object.keys(ENCOUNTERS).find(k => ENCOUNTERS[k].s === depth);
  if (encId) {
    const p = takeSpot();
    if (p) addMachine(m, 'npc', p[0], p[1], { name: ENCOUNTERS[encId].name, enc: encId });
  }
  /* Vault: closet carved out of solid wall beside a room */
  // Rooms are tried in random order. Each room offers a closet above and one below. A closet is
  // used only if all the wall around it is solid and the tile inside the room is floor.
  let vaults = 0;
  for (const r of shuffled(rooms)) {
    if (vaults >= 1 + (depth > 3 ? 1 : 0)) break;
    const sides = [
      {
        dx: 0,
        dy: -1,
        bx: r.x + 1,
        by: r.y - 6,
        w: 5,
        h: 4,
        dox: r.x + 3,
        doy: r.y - 1,
        dix: r.x + 3,
        diy: r.y - 2,
      },
      {
        dx: 0,
        dy: 1,
        bx: r.x + 1,
        by: r.y + r.h + 2,
        w: 5,
        h: 4,
        dox: r.x + 3,
        doy: r.y + r.h,
        dix: r.x + 3,
        diy: r.y + r.h + 1,
      },
    ];
    for (const s of sides) {
      if (s.bx < 3 || s.by < 3 || s.bx + s.w >= MW - 3 || s.by + s.h >= MH - 3 || r.w < 7) continue;
      let ok = true;
      for (let y = s.by - 1; y <= s.by + s.h; y++)
        for (let x = s.bx - 1; x <= s.bx + s.w; x++) if (m.t[idx(x, y)] !== T.WALL) ok = false;
      if (m.t[idx(s.dox, s.doy)] !== T.WALL || m.t[idx(s.dix, s.diy)] !== T.WALL) ok = false;
      if (m.t[idx(s.dox, s.doy + (s.dy > 0 ? -1 : 1))] !== T.FLOOR) ok = false;
      if (!ok) continue;
      carveRoom(m, { x: s.bx, y: s.by, w: s.w, h: s.h });
      m.t[idx(s.dix, s.diy)] = T.FLOOR;
      m.t[idx(s.dox, s.doy)] = T.VAULT;
      m.vaultDoors = m.vaultDoors || [];
      m.vaultDoors.push([s.dox, s.doy]);
      // Three parts, tier depth + 2 (or +3 with 30% chance), with a 60% chance of a good affix.
      for (let k = 0; k < 3; k++) {
        m.items.push({
          x: s.bx + 1 + k * 1 + (k > 1 ? 1 : 0) - (k === 0 ? 0 : 0),
          y: s.by + 1 + (k % 2),
          part: randomPart(Math.min(8, depth + 2 + (R() < 0.3 ? 1 : 0)), {
            prov: 'Locked vault, ' + th.name,
            affix:
              R() < 0.6 ? pick(['hardened', 'tuned', 'cooled', 'light', 'frugal', 'proto']) : null,
          }),
        });
      }
      vaults++;
      break;
    }
  }
  if (th.gen === 'final') {
    addMachine(m, 'lectern', 32, 8, { name: 'Root Console' });
    addMachine(m, 'lamp', 32, 6, { name: 'Her Desk Lamp' });
  }
}

// ---- Loot, scrap and traps ----

/**
 * Scatters floor items and traps. Everything goes on tiles reachable from the start. "Safe"
 * tiles are more than 12 steps from the start and outside the final room. Order: a few parts near
 * the start (3 on the first level, one each of weapon, drive and system; 1 elsewhere), then
 * `th.items` random parts on safe tiles at 60% to 100% integrity, then `th.scrap` piles of scrap
 * (halved by the Scrap Drought hard term, internal `sparse`), then `4 + depth` traps on safe
 * tiles.
 * @param {GameMap} m the map (modified in place)
 * @param {object} th the `STRATA` row for this level
 * @param {number} depth level index
 * @param {Int16Array} d walking distance from the start, computed after machines were placed
 */
function placeContent(m, th, depth, d) {
  const allFloors = [];
  for (let i = 0; i < MW * MH; i++) {
    const x = i % MW,
      y = (i / MW) | 0;
    if (m.t[i] === T.FLOOR || m.t[i] === T.CONDUIT || m.t[i] === T.RUBBLE) {
      if (d[i] >= 0 && !m.mach.some(k => k.x === x && k.y === y)) allFloors.push([x, y, d[i]]);
    }
  }
  // Safe tiles: far from the start and outside the final room.
  const safe = allFloors.filter(
    f => f[2] > 12 && !(m.reading && f[1] <= m.reading.y + m.reading.h)
  );
  const free = list => {
    for (let i = 0; i < 40; i++) {
      const f = pick(list);
      if (!itemAtM(m, f[0], f[1])) return f;
    }
    return pick(list);
  };
  // Floor salvage: a little near the start so the player has choices at once.
  const near = allFloors.filter(f => f[2] > 2 && f[2] < 14);
  for (let i = 0; i < (depth === 0 ? 3 : 1) && near.length; i++) {
    const f = free(near);
    const kind = depth === 0 ? ['weapon', 'drive', 'gear'][i] : null;
    m.items.push({
      x: f[0],
      y: f[1],
      part: randomPart(depth + 1, { kind, affix: null, prov: 'Scavenged, ' + th.name, frac: 0.9 }),
    });
  }
  for (let i = 0; i < th.items; i++) {
    const f = free(safe);
    m.items.push({
      x: f[0],
      y: f[1],
      part: randomPart(depth + 1, { prov: 'Scavenged, ' + th.name, frac: 0.6 + R() * 0.4 }),
    });
  }
  const mN = clause('sparse') ? th.scrap >> 1 : th.scrap;
  for (let i = 0; i < mN; i++) {
    const f = free(allFloors.filter(f => f[2] > 3));
    m.items.push({ x: f[0], y: f[1], scrap: rint(8, 18) + depth * 4 });
  }
  /* Traps */
  const trapKinds = depth < 2 ? ['alarm', 'blast'] : ['alarm', 'blast', 'em', 'lien'];
  for (let i = 0; i < 4 + depth; i++) {
    const f = pick(safe);
    if (!itemAtM(m, f[0], f[1]))
      m.traps.push({ x: f[0], y: f[1], kind: pick(trapKinds), seen: false });
  }
}

/**
 * Like `itemAt`, but for an explicit map (during generation `G.map` is not final yet).
 * @param {GameMap} m the map
 * @param {number} x tile column
 * @param {number} y tile row
 * @returns {boolean} true if a floor item is on that tile
 */
function itemAtM(m, x, y) {
  return m.items.some(i => i.x === x && i.y === y);
}

// ---- Robots ----

/**
 * @returns {object} the `DENSITY` row for the run's enemy density setting (the Normal row if the
 *   saved key is missing); its `mul` scales the squad count
 */
function densityInfo() {
  return DENSITY[G.density] || DENSITY.normal;
}

/**
 * Spawns the level's robots. The map must already exist. Order: hostile squads drawn from
 * `SQUADS` (weighted, by level range; count is `th.squads` scaled by difficulty and density with a
 * minimum of 2, plus 30% more with the Crackdown hard term, internal `crowded`), civilians
 * (`th.civ`, one per placement), turrets on room floors (`sentry2` from level index 4, `sentry1`
 * before), and on the final level the dormant Landlord (internal `magistrate`) at (32, 12). If the
 * clerk encounter was played (`G.flags.brief`), the Landlord starts without his Executive Ward.
 * Squads and civilians go on tiles more than 16 steps from the start.
 * @param {number} depth level index
 */
function populate(depth) {
  const m = G.map,
    th = STRATA[depth];
  const d = bfsField(m, m.sx, m.sy);
  const floors = [];
  for (let i = 0; i < MW * MH; i++) {
    if ((m.t[i] === T.FLOOR || m.t[i] === T.CONDUIT) && d[i] > 16)
      floors.push([i % MW, (i / MW) | 0]);
  }
  // Places a group of robots together near a random far tile. Tries 30 centres; returns the
  // spawned robots, or none if no centre had enough open tiles within 4 rings.
  const placeSquad = (ids, opts = {}) => {
    const sq = (G.squadSeq = (G.squadSeq || 1) + 1);
    for (let tries = 0; tries < 30; tries++) {
      const c = opts.at || pick(floors);
      if (m.reading && !opts.at && c[1] <= m.reading.y + m.reading.h) continue;
      const spots = openAround(c[0], c[1], ids.length, 4);
      if (spots.length < ids.length) continue;
      return ids.map((id, i) => spawnBot(id, spots[i][0], spots[i][1], { squad: sq }));
    }
    return [];
  };
  // SQUADS rows are [weight, min level, max level, robot ids].
  const table = SQUADS.filter(s => depth >= s[1] && depth <= s[2]);
  let n =
    Math.max(2, Math.round(th.squads * (diff().squadMul || 1) * densityInfo().mul)) +
    (clause('crowded') ? Math.ceil(th.squads * 0.3) : 0);
  for (let i = 0; i < n; i++) {
    const s = wpick(table, s => s[0]);
    placeSquad(s[3]);
  }
  /* Civilians */
  const civPool = th.civType
    ? [th.civType, th.civType, 'docket']
    : depth < 1
      ? ['docket', 'docket', 'porter', 'collect']
      : ['docket', 'porter', 'collect'];
  for (let i = 0; i < th.civ; i++) placeSquad([pick(civPool)]);
  /* Turrets, placed on room edges */
  for (let i = 0; i < (th.turrets || (depth > 0 ? 2 : 1)); i++) {
    const r = pick(m.rooms);
    const fl = floorsIn(m, r, false).filter(p => d[idx(p[0], p[1])] > 14);
    if (fl.length) {
      const p = pick(fl);
      if (isOpen(p[0], p[1])) spawnBot(depth >= 4 ? 'sentry2' : 'sentry1', p[0], p[1]);
    }
  }
  if (th.gen === 'final') {
    const boss = spawnBot('magistrate', 32, 12);
    boss.dormant = true;
    if (G.flags.brief) {
      boss.parts = boss.parts.filter(p => p.id !== 'sh_ward');
      derive(boss);
    }
  }
}

// ---- Finding free tiles ----

/**
 * Finds up to `n` open tiles around a centre, nearest rings first. Stairs, walls, robots and
 * machines are skipped.
 * @param {number} cx centre column
 * @param {number} cy centre row
 * @param {number} n how many tiles are wanted
 * @param {number} r largest ring radius to search
 * @returns {Array<[number, number]>} [x, y] pairs; fewer than `n` if there is no room
 */
function openAround(cx, cy, n, r) {
  const out = [];
  for (let rad = 0; rad <= r && out.length < n; rad++) {
    for (let y = cy - rad; y <= cy + rad; y++)
      for (let x = cx - rad; x <= cx + rad; x++) {
        if (cheb(x, y, cx, cy) !== rad) continue;
        if (
          isOpen(x, y) &&
          tile(x, y) !== T.UP &&
          tile(x, y) !== T.DOWN &&
          !out.some(o => o[0] === x && o[1] === y)
        )
          out.push([x, y]);
        if (out.length >= n) return out;
      }
  }
  return out;
}

/**
 * Puts a floor item on the nearest free walkable tile (within 4 rings), skipping tiles that
 * already hold an item or a machine. Random among the tiles of the nearest ring that has any.
 * Sets `item.x` and `item.y` and pushes it onto `G.map.items`.
 * @param {number} x preferred column
 * @param {number} y preferred row
 * @param {Item} item the item to place; its coordinates are overwritten
 * @returns {boolean} false if no tile was found within 4 rings (the item is then not placed)
 */
function dropNear(x, y, item) {
  for (let r = 0; r <= 4; r++) {
    const c = [];
    for (let b = y - r; b <= y + r; b++)
      for (let a = x - r; a <= x + r; a++) {
        if (cheb(a, b, x, y) !== r) continue;
        const t = tile(a, b);
        if ((t === T.FLOOR || t === T.RUBBLE || t === T.CONDUIT) && !itemAt(a, b) && !machAt(a, b))
          c.push([a, b]);
      }
    if (c.length) {
      const [a, b] = pick(c);
      item.x = a;
      item.y = b;
      G.map.items.push(item);
      return true;
    }
  }
  return false;
}
