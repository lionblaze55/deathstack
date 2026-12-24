/**
 * Map generation: builds the 64 x 64 tile layout of one level, carves rooms and corridors, adds
 * doors and decoration, picks the start and exit stairs, and checks the result is connected.
 *
 * Entry points: `buildLevel(depth)` (called by `enterLevel` in progression.js and `newGame`) and
 * `addMachine` (also used by populate.js). The generators are chosen by `STRATA[depth].gen`:
 * 'rooms', 'halls', 'caves' or 'final'. Placing machines, loot and traps is in populate.js
 * (`placeMachines`, `placeContent`); spawning robots is `populate` there.
 * Works closely with data/levels.js (`STRATA`, which documents the layout fields) and
 * engine/core.js (tile codes `T`, `idx`, `R`).
 *
 * Rules: generation is deterministic from `G.rs`; changing the order or number of `R()` calls
 * changes every level of every seeded run. The generated `GameMap` is saved as is, so field
 * names are save-format (see `GameMap` in src/types.js). The final level uses fixed coordinates:
 * the Root console at (32, 8), the desk lamp at (32, 6), the Landlord at (32, 12) and the door
 * to the final room at (32, 21). Keep them in sync with populate.js and ending code.
 */

// ---- Map container ----

/**
 * Makes an empty map for the current level: all wall, nothing explored, no rooms, items,
 * machines or traps. Uses `G.clock` as the time the level was entered.
 * @returns {GameMap}
 */
function newMap() {
  return {
    t: new Array(MW * MH).fill(T.WALL),
    ex: new Array(MW * MH).fill(0),
    hp: {},
    rooms: [],
    items: [],
    mach: [],
    traps: [],
    enteredAt: G.clock,
    doorsGiven: 0,
  };
}

// ---- Carving primitives ----

/**
 * Fills a rectangle with a tile type.
 * @param {GameMap} m the map
 * @param {{x: number, y: number, w: number, h: number}} r the rectangle in tiles
 * @param {number} [v] tile code to write (default floor)
 */
function carveRoom(m, r, v) {
  for (let y = r.y; y < r.y + r.h; y++)
    for (let x = r.x; x < r.x + r.w; x++) m.t[idx(x, y)] = v || T.FLOOR;
}

/**
 * Digs an L-shaped corridor between two points: one straight leg then the other, with the order
 * chosen at random. Never touches the outer two tiles of the map. A wide corridor also opens the
 * tile to the right and the tile below each step.
 * @param {GameMap} m the map
 * @param {number} x0 start column
 * @param {number} y0 start row
 * @param {number} x1 end column
 * @param {number} y1 end row
 * @param {boolean} wide true for a two-tile-wide corridor
 */
function carveCorr(m, x0, y0, x1, y1, wide) {
  let x = x0,
    y = y0;
  const horizFirst = R() < 0.5;
  const set = (a, b) => {
    if (a > 1 && b > 1 && a < MW - 2 && b < MH - 2) {
      m.t[idx(a, b)] = T.FLOOR;
      if (wide) {
        m.t[idx(Math.min(a + 1, MW - 2), b)] = T.FLOOR;
        m.t[idx(a, Math.min(b + 1, MH - 2))] = T.FLOOR;
      }
    }
  };
  const hx = () => {
    while (x !== x1) {
      set(x, y);
      x += x < x1 ? 1 : -1;
    }
  };
  const hy = () => {
    while (y !== y1) {
      set(x, y);
      y += y < y1 ? 1 : -1;
    }
  };
  if (horizFirst) {
    hx();
    hy();
  } else {
    hy();
    hx();
  }
  set(x, y);
}

/**
 * Joins all rooms so the level is connected. First builds a spanning tree: starting from the
 * first room, it repeatedly links the closest unconnected room (by Manhattan distance between
 * room centres) to the connected set. Then adds `th.loops` (default 2) extra corridors between
 * random room pairs closer than 26, so there are alternate routes.
 * @param {GameMap} m the map, with `m.rooms` filled
 * @param {object} th the `STRATA` row (`wide` corridor chance, default 0.12, and `loops`)
 */
function connectRooms(m, th) {
  const rs = m.rooms;
  const inTree = [rs[0]],
    rest = rs.slice(1);
  const center = r => [r.x + (r.w >> 1), r.y + (r.h >> 1)];
  while (rest.length) {
    let bd = 1e9,
      ba = null,
      bb = null;
    for (const a of inTree)
      for (const b of rest) {
        const [ax, ay] = center(a),
          [bx, by] = center(b);
        const d = Math.abs(ax - bx) + Math.abs(ay - by);
        if (d < bd) {
          bd = d;
          ba = a;
          bb = b;
        }
      }
    const [ax, ay] = center(ba),
      [bx, by] = center(bb);
    carveCorr(m, ax, ay, bx, by, R() < (th.wide || 0.12));
    inTree.push(bb);
    rest.splice(rest.indexOf(bb), 1);
  }
  for (let i = 0; i < (th.loops || 2); i++) {
    const a = pick(rs),
      b = pick(rs);
    if (a === b) continue;
    const [ax, ay] = center(a),
      [bx, by] = center(b);
    if (Math.abs(ax - bx) + Math.abs(ay - by) > 26) continue;
    carveCorr(m, ax, ay, bx, by, false);
  }
}

// ---- Generators ----

/**
 * 'rooms' generator: scatters up to `th.rooms` non-overlapping rooms with a 2-tile gap (500
 * tries), carves them, and connects them. Also used for the lower part of the final level.
 * @param {GameMap} m the map; rooms are appended to `m.rooms`
 * @param {object} th recipe with `rooms`, `rmin`, `rmax` (room side range) and corridor fields
 * @param {{x: number, y: number, w: number, h: number}} [area] region to place rooms in
 *   (default: the whole map minus a 2-tile margin)
 */
function genRooms(m, th, area) {
  const A = area || { x: 2, y: 2, w: MW - 4, h: MH - 4 };
  const start = m.rooms.length;
  for (let n = 0; n < 500 && m.rooms.length - start < th.rooms; n++) {
    const w = rint(th.rmin, th.rmax),
      h = rint(th.rmin, th.rmax);
    const x = rint(A.x + 1, A.x + A.w - w - 2),
      y = rint(A.y + 1, A.y + A.h - h - 2);
    if (x < 2 || y < 2) continue;
    if (
      m.rooms.some(
        r => x < r.x + r.w + 2 && x + w + 2 > r.x && y < r.y + r.h + 2 && y + h + 2 > r.y
      )
    )
      continue;
    const r = { x, y, w, h };
    m.rooms.push(r);
    carveRoom(m, r);
  }
  connectRooms(m, th);
}

/**
 * 'halls' generator: splits the map into big halls by recursive binary partition (about
 * `th.split + 2` levels deep, stopping early where a region is too small), carves one room in
 * each, joins sibling regions with corridors, then punches glass windows into walls that have
 * floor on both sides. Larger halls get a grid of pillars (60% chance), some of which become glass.
 * @param {GameMap} m the map
 * @param {object} th recipe with `split` and `glass` (see data/levels.js)
 */
function genHalls(m, th) {
  const split = (r, depth) => {
    const canV = r.w > 15,
      canH = r.h > 15;
    if (depth >= th.split + 2 || (!canV && !canH)) {
      const room = { x: r.x + 1, y: r.y + 1, w: r.w - 2, h: r.h - 2 };
      m.rooms.push(room);
      carveRoom(m, room);
      if (room.w >= 11 && room.h >= 9 && R() < 0.6) {
        for (let y = room.y + 2; y < room.y + room.h - 2; y += 3)
          for (let x = room.x + 2; x < room.x + room.w - 2; x += 4) {
            m.t[idx(x, y)] = R() < (th.glass || 0) * 2 ? T.GLASS : T.WALL;
          }
      }
      return room;
    }
    const v = canV && (!canH || r.w > r.h);
    let a, b;
    if (v) {
      const c = rint(7, r.w - 8);
      a = { x: r.x, y: r.y, w: c, h: r.h };
      b = { x: r.x + c, y: r.y, w: r.w - c, h: r.h };
    } else {
      const c = rint(7, r.h - 8);
      a = { x: r.x, y: r.y, w: r.w, h: c };
      b = { x: r.x, y: r.y + c, w: r.w, h: r.h - c };
    }
    const ra = split(a, depth + 1),
      rb = split(b, depth + 1);
    const cx = o => o.x + (o.w >> 1),
      cy = o => o.y + (o.h >> 1);
    carveCorr(m, cx(ra), cy(ra), cx(rb), cy(rb), R() < 0.2);
    return R() < 0.5 ? ra : rb;
  };
  split({ x: 1, y: 1, w: MW - 2, h: MH - 2 }, 0);
  // 400 tries at turning wall tiles with floor on opposite sides into glass windows.
  for (let i = 0; i < 400; i++) {
    const x = rint(2, MW - 3),
      y = rint(2, MH - 3);
    if (m.t[idx(x, y)] !== T.WALL) continue;
    const hz = m.t[idx(x - 1, y)] === T.FLOOR && m.t[idx(x + 1, y)] === T.FLOOR;
    const vt = m.t[idx(x, y - 1)] === T.FLOOR && m.t[idx(x, y + 1)] === T.FLOOR;
    if ((hz || vt) && R() < (th.glass || 0)) m.t[idx(x, y)] = T.GLASS;
  }
}

/**
 * 'caves' generator: cave layout by cellular automaton. Fills the map with random walls (45%),
 * smooths it 5 times (a tile becomes wall if 5 or more of its 3 x 3 block are wall), keeps only
 * the largest open region (about 4% of it becomes rubble), then samples up to 22 pseudo-rooms:
 * 6 x 6 squares at least 8 tiles apart with at least 26 open tiles. Those stand in for rooms so
 * placement code can treat caves like any other level.
 * @param {GameMap} m the map
 */
function genCaves(m) {
  const w = MW,
    h = MH;
  let cur = new Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      cur[idx(x, y)] = x < 2 || y < 2 || x >= w - 2 || y >= h - 2 ? 1 : R() < 0.45 ? 1 : 0;
  for (let n = 0; n < 5; n++) {
    const nx = cur.slice();
    for (let y = 2; y < h - 2; y++)
      for (let x = 2; x < w - 2; x++) {
        let c = 0;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) c += cur[idx(x + a, y + b)];
        nx[idx(x, y)] = c >= 5 ? 1 : 0;
      }
    cur = nx;
  }
  // Flood-fill every open region and keep only the largest, so there are no sealed pockets.
  const seen = new Int32Array(w * h).fill(0);
  let bestId = 0,
    bestN = 0,
    id = 0;
  for (let i = 0; i < w * h; i++) {
    if (cur[i] || seen[i]) continue;
    id++;
    let cnt = 0;
    const q = [i];
    seen[i] = id;
    while (q.length) {
      const c = q.pop();
      cnt++;
      const x = c % w,
        y = (c / w) | 0;
      for (const [a, b] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const ni = idx(x + a, y + b);
        if (inb(x + a, y + b) && !cur[ni] && !seen[ni]) {
          seen[ni] = id;
          q.push(ni);
        }
      }
    }
    if (cnt > bestN) {
      bestN = cnt;
      bestId = id;
    }
  }
  for (let i = 0; i < w * h; i++)
    m.t[i] = seen[i] === bestId ? (R() < 0.04 ? T.RUBBLE : T.FLOOR) : T.WALL;
  /* Sample pseudo-rooms from open cave space. */
  for (let n = 0; n < 600 && m.rooms.length < 22; n++) {
    const x = rint(3, MW - 9),
      y = rint(3, MH - 9);
    let c = 0;
    for (let b = 0; b < 6; b++)
      for (let a = 0; a < 6; a++) if (m.t[idx(x + a, y + b)] !== T.WALL) c++;
    if (c < 26) continue;
    if (m.rooms.some(r => cheb(r.x, r.y, x, y) < 8)) continue;
    m.rooms.push({ x, y, w: 6, h: 6 });
  }
}

/**
 * 'final' generator: the Root. The top of the map is a fixed 36 x 18 final room (the
 * Reading Room, internal name `reading`, stored in `m.reading`) with indestructible walls
 * and two columns of pillars. Below it, 12 ordinary rooms are scattered and joined to the final
 * room by a wide corridor that ends in a door at (32, 21) flanked by indestructible wall. The
 * final room is not in `m.rooms`.
 * @param {GameMap} m the map
 * @param {object} th unused here
 */
function genFinal(m, th) {
  // Top: the final room. Its pillars stand every 4 rows, 5 tiles in from each side.
  const hall = { x: 14, y: 3, w: 36, h: 18 };
  carveRoom(m, hall);
  for (let y = hall.y + 2; y < hall.y + hall.h - 3; y += 4) {
    for (const x of [hall.x + 5, hall.x + hall.w - 6]) m.t[idx(x, y)] = T.HARD;
  }
  for (let x = hall.x - 1; x <= hall.x + hall.w; x++) {
    m.t[idx(x, hall.y - 1)] = T.HARD;
    m.t[idx(x, hall.y + hall.h)] = T.HARD;
  }
  for (let y = hall.y - 1; y <= hall.y + hall.h; y++) {
    m.t[idx(hall.x - 1, y)] = T.HARD;
    m.t[idx(hall.x + hall.w, y)] = T.HARD;
  }
  m.reading = hall;
  const t2 = { rooms: 12, rmin: 5, rmax: 10, loops: 5 };
  genRooms(m, t2, { x: 2, y: 24, w: MW - 4, h: MH - 26 });
  // Corridor from the door at the bottom of the final room to the nearest ordinary room.
  const nearest = m.rooms
    .slice()
    .sort((a, b) => Math.abs(a.x + a.w / 2 - 32) + a.y - (Math.abs(b.x + b.w / 2 - 32) + b.y))[0];
  carveCorr(
    m,
    32,
    hall.y + hall.h,
    nearest.x + (nearest.w >> 1),
    nearest.y + (nearest.h >> 1),
    true
  );
  m.t[idx(32, hall.y + hall.h)] = T.DOOR;
  m.t[idx(33, hall.y + hall.h)] = T.HARD;
  m.t[idx(31, hall.y + hall.h)] = T.HARD;
}

// ---- Doors and queries ----

/**
 * Turns one-tile gaps in room walls into doors. A floor tile just outside a room edge that has
 * wall on both sides becomes a door with chance `th.doors`.
 * @param {GameMap} m the map
 * @param {object} th the recipe (`doors`, 0 to 1)
 */
function applyDoors(m, th) {
  /* Door where a 1-wide gap passes through a room edge. */
  for (const r of m.rooms) {
    const check = (x, y, horiz) => {
      if (!inb(x, y) || m.t[idx(x, y)] !== T.FLOOR) return;
      const a = horiz ? m.t[idx(x - 1, y)] : m.t[idx(x, y - 1)];
      const b = horiz ? m.t[idx(x + 1, y)] : m.t[idx(x, y + 1)];
      if (a === T.WALL && b === T.WALL && R() < th.doors) m.t[idx(x, y)] = T.DOOR;
    };
    for (let x = r.x; x < r.x + r.w; x++) {
      check(x, r.y - 1, true);
      check(x, r.y + r.h, true);
    }
    for (let y = r.y; y < r.y + r.h; y++) {
      check(r.x - 1, y, false);
      check(r.x + r.w, y, false);
    }
  }
}

/**
 * Lists walkable floor tiles (floor, rubble or conduit) inside a rectangle.
 * @param {GameMap} m the map
 * @param {{x: number, y: number, w: number, h: number}} r the rectangle
 * @param {boolean} interior if true, keep only tiles with at least 7 of 8 walkable neighbours
 *   (so not next to walls)
 * @returns {Array<[number, number]>} [x, y] pairs
 */
function floorsIn(m, r, interior) {
  const out = [];
  for (let y = r.y; y < r.y + r.h; y++)
    for (let x = r.x; x < r.x + r.w; x++) {
      if (m.t[idx(x, y)] !== T.FLOOR && m.t[idx(x, y)] !== T.RUBBLE && m.t[idx(x, y)] !== T.CONDUIT)
        continue;
      if (interior) {
        let c = 0;
        for (const [a, b] of DIRS) if (passable(m.t[idx(x + a, y + b)])) c++;
        if (c < 7) continue;
      }
      out.push([x, y]);
    }
  return out;
}

/**
 * Flood fill from a tile over walkable tiles (8-way), treating machine tiles as blocked. Robots
 * are ignored. Used to measure path distance from the start and to check connectivity.
 * @param {GameMap} m the map
 * @param {number} sx start column
 * @param {number} sy start row
 * @returns {Int16Array} steps from the start for each tile, -1 if unreachable
 */
function bfsField(m, sx, sy) {
  const d = new Int16Array(MW * MH).fill(-1);
  const q = [idx(sx, sy)];
  d[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const c = q[h],
      x = c % MW,
      y = (c / MW) | 0;
    for (const [a, b] of DIRS) {
      const nx = x + a,
        ny = y + b;
      if (!inb(nx, ny)) continue;
      const ni = idx(nx, ny);
      if (d[ni] !== -1 || !passable(m.t[ni])) continue;
      if (m.mach.some(k => k.x === nx && k.y === ny)) continue;
      d[ni] = d[c] + 1;
      q.push(ni);
    }
  }
  return d;
}

// ---- Putting a level together ----

/**
 * Builds the complete map for one level and stores it in `G.map`. Tries up to 30 times, and
 * discards an attempt if it has fewer than 5 rooms, has no start room, the exit is under 25 steps
 * from the start, or machines cut the start off from the exit. Each attempt replaces `G.map`
 * (so `G.map` is half built during generation) and consumes random numbers. Order of work:
 * generator, doors, hard-wall border, rubble and conduit decoration, start stairs in the
 * southernmost room, exit stairs in the room farthest from the start, machines, then loot and
 * traps.
 * @param {number} depth level index into `STRATA`
 * @returns {GameMap} the finished map (also in `G.map`)
 * @throws {Error} 'level generation failed' if all 30 attempts fail
 */
function buildLevel(depth) {
  const th = STRATA[depth];
  for (let attempt = 0; attempt < 30; attempt++) {
    const m = newMap();
    G.map = m;
    if (th.gen === 'rooms') genRooms(m, th);
    else if (th.gen === 'halls') genHalls(m, th);
    else if (th.gen === 'caves') genCaves(m);
    else genFinal(m, th);
    if (th.gen !== 'caves') applyDoors(m, th);
    // Indestructible border around the whole map.
    for (let x = 0; x < MW; x++) {
      m.t[idx(x, 0)] = T.HARD;
      m.t[idx(x, MH - 1)] = T.HARD;
    }
    for (let y = 0; y < MH; y++) {
      m.t[idx(0, y)] = T.HARD;
      m.t[idx(MW - 1, y)] = T.HARD;
    }
    if (m.rooms.length < 5) continue;
    // Scatter rubble and conduit over plain floor, by the level's fractions.
    for (let i = 0; i < MW * MH; i++) {
      if (m.t[i] !== T.FLOOR) continue;
      const v = R();
      if (v < (th.rubble || 0)) m.t[i] = T.RUBBLE;
      else if (v < (th.rubble || 0) + (th.conduit || 0)) m.t[i] = T.CONDUIT;
    }
    // Start stairs: a random floor tile in the southernmost room (largest bottom edge).
    const south = m.rooms.slice().sort((a, b) => b.y + b.h - (a.y + a.h))[0];
    const sF = floorsIn(m, south, false);
    if (!sF.length) continue;
    const [sx, sy] = pick(sF);
    m.t[idx(sx, sy)] = T.DOWN;
    m.sx = sx;
    m.sy = sy;
    const d = bfsField(m, sx, sy);
    // Exit stairs: the middle floor tile of the room farthest from the start by walking distance.
    // The final level has no exit stairs; its exit is the Root console at (32, 8).
    let exitXY = null;
    if (th.gen !== 'final') {
      let best = -1;
      for (const r of m.rooms) {
        const fl = floorsIn(m, r, false);
        if (!fl.length) continue;
        const c = fl[fl.length >> 1];
        const dv = d[idx(c[0], c[1])];
        if (dv > best) {
          best = dv;
          exitXY = c;
        }
      }
      if (!exitXY || best < 25) continue;
      m.t[idx(exitXY[0], exitXY[1])] = T.UP;
      m.ux = exitXY[0];
      m.uy = exitXY[1];
    } else {
      if (d[idx(32, 12)] < 0) continue;
      m.ux = 32;
      m.uy = 8;
    }
    // Machines may block corridors, so the connection to the exit is checked again afterwards.
    placeMachines(m, th, depth, d);
    const d2 = bfsField(m, sx, sy);
    const target = th.gen === 'final' ? idx(32, 12) : idx(m.ux, m.uy);
    if (d2[target] < 0) continue;
    placeContent(m, th, depth, d2);
    return m;
  }
  throw new Error('level generation failed');
}

/**
 * Adds a machine to the map.
 * @param {GameMap} m the map
 * @param {string} type machine kind (terminal, fab, repair, scrap, coolant, cap, npc, lectern,
 *   lamp)
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {object} [o] extra fields copied onto the machine, such as `name`, `tier`, `charges`
 * @returns {Machine} the new machine; its `id` is its 1-based position in `m.mach`
 */
function addMachine(m, type, x, y, o = {}) {
  const k = Object.assign({ type, x, y, id: m.mach.length + 1 }, o);
  m.mach.push(k);
  return k;
}
