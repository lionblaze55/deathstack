/**
 * Seeing and finding paths: the player's field of view, line checks for sight and shots, the
 * distance map from the player, and breadth-first pathfinding.
 *
 * Entry points: `computeFOV` (call after anything that changes what the player can see: moves,
 * doors, destroyed walls, new level, load), `computeDM`, `bfsPath`, `line`, `hasLOS`, `hasLOF`.
 * Writes the globals `VIS`, `SCAN` and `DM` (core.js) and marks explored tiles in `G.map.ex`.
 * Works closely with engine/ai.js (sight and path steps), engine/combat.js and volley.js (line
 * of fire), engine/exposure.js (`DM`) and the renderer (`VIS`, `SCAN`).
 *
 * Rules: sight and shots differ on purpose. Glass lets you see through but stops shots, and a
 * door blocks sight (unless someone stands in it) but not shots. Do not use random numbers here.
 */

// ---- Field of view ----

/**
 * The eight octant transforms used by the shadow-casting algorithm, as [xx, xy, yx, yy]. Each
 * maps a (column, row) offset inside one octant to a map offset.
 */
const OCTS = [
  [1, 0, 0, 1],
  [0, 1, 1, 0],
  [0, -1, 1, 0],
  [-1, 0, 0, 1],
  [-1, 0, 0, -1],
  [0, -1, -1, 0],
  [0, 1, -1, 0],
  [1, 0, 0, -1],
];

/**
 * Recomputes what the player can see. Clears and refills `VIS` using recursive shadow casting
 * out to `st.sight`, and marks every visible tile as explored. Then rebuilds `SCAN` (robots
 * shown without line of sight) and flags traps within 2 tiles (4 with a scanner) as seen.
 * Returns early, leaving `VIS` cleared, if there is no player yet.
 */
function computeFOV() {
  VIS.fill(0);
  const p = player();
  if (!p) return;
  const r = p.st.sight;
  mark(p.x, p.y);
  for (const o of OCTS) cast(p.x, p.y, 1, 1, 0, r, o[0], o[1], o[2], o[3]);
  // Scanner blips: allies, a census (terminal command), tracked thieves, scanner range.
  SCAN = [];
  const census = G.clock < (G.censusUntil || 0);
  for (const b of G.bots) {
    if (b.isP || VIS[idx(b.x, b.y)]) continue;
    if (
      census ||
      b.fac === 'ally' ||
      (b.thief && G.clock < b.trackUntil) ||
      (p.st.scan && cheb(p.x, p.y, b.x, b.y) <= p.st.scan)
    )
      SCAN.push(b);
  }
  // Traps are only noticed when close and in view.
  for (const tr of G.map.traps) {
    if (!tr.seen && VIS[idx(tr.x, tr.y)] && cheb(p.x, p.y, tr.x, tr.y) <= (p.st.scan ? 4 : 2)) {
      tr.seen = true;
      log('Trap detected: ' + tr.kind + '.', 'warn');
    }
  }
}

/**
 * Marks a tile visible and explored.
 * @param {number} x tile column
 * @param {number} y tile row
 */
function mark(x, y) {
  if (inb(x, y)) {
    const i = idx(x, y);
    VIS[i] = 1;
    G.map.ex[i] = 1;
  }
}

/**
 * Recursive shadow casting of one octant, the classic row-by-row algorithm. Walks rows outward,
 * tracking the slopes `start` and `end` of the light cone, and splits the cone when a wall
 * interrupts it.
 * @param {number} cx player tile column
 * @param {number} cy player tile row
 * @param {number} row distance of the row being scanned
 * @param {number} start upper slope of the visible cone
 * @param {number} end lower slope of the visible cone
 * @param {number} radius sight range in tiles
 * @param {number} xx octant transform (with `xy`, `yx`, `yy`; see `OCTS`)
 * @param {number} xy octant transform
 * @param {number} yx octant transform
 * @param {number} yy octant transform
 */
function cast(cx, cy, row, start, end, radius, xx, xy, yx, yy) {
  if (start < end) return;
  const r2 = radius * radius;
  for (let j = row; j <= radius; j++) {
    let dx = -j - 1,
      dy = -j,
      blocked = false,
      newStart = 0;
    while (dx <= 0) {
      dx++;
      const X = cx + dx * xx + dy * xy,
        Y = cy + dx * yx + dy * yy;
      const l = (dx - 0.5) / (dy + 0.5),
        r = (dx + 0.5) / (dy - 0.5);
      if (start < r) continue;
      else if (end > l) break;
      // The `+ radius` makes the circle slightly fatter so its edge is not jagged.
      if (dx * dx + dy * dy <= r2 + radius) mark(X, Y);
      if (blocked) {
        if (opaque(X, Y)) {
          newStart = r;
          continue;
        } else {
          blocked = false;
          start = newStart;
        }
      } else if (opaque(X, Y) && j < radius) {
        blocked = true;
        cast(cx, cy, j + 1, start, l, radius, xx, xy, yx, yy);
        newStart = r;
      }
    }
    if (blocked) break;
  }
}

// ---- Lines ----

/**
 * Bresenham line between two tiles. Does not include the start tile but does include the end
 * tile. Stops after 200 steps as a safety limit.
 * @param {number} x0 start column
 * @param {number} y0 start row
 * @param {number} x1 end column
 * @param {number} y1 end row
 * @returns {Array<[number, number]>} the tiles along the line, in order
 */
function line(x0, y0, x1, y1) {
  const pts = [];
  let dx = Math.abs(x1 - x0),
    dy = Math.abs(y1 - y0),
    sx = x0 < x1 ? 1 : -1,
    sy = y0 < y1 ? 1 : -1,
    err = dx - dy,
    x = x0,
    y = y0;
  for (let n = 0; n < 200; n++) {
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      x += sx;
    }
    if (e2 < dx) {
      err += dx;
      y += sy;
    }
    pts.push([x, y]);
  }
  return pts;
}

/**
 * Line of sight between two tiles: true if no tile strictly between them is `opaque`. The
 * target tile itself is not checked, so you can see a wall face. Glass does not block.
 * @param {number} x0 viewer column
 * @param {number} y0 viewer row
 * @param {number} x1 target column
 * @param {number} y1 target row
 * @returns {boolean}
 */
function hasLOS(x0, y0, x1, y1) {
  const pts = line(x0, y0, x1, y1);
  for (let i = 0; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    if (opaque(x, y)) return false;
  }
  return true;
}

/**
 * Line of fire between two tiles: true if shots can travel between them. Unlike sight, walls,
 * hard walls, void, vault doors and glass stop shots, while doors do not. The target tile
 * itself is not checked.
 * @param {number} x0 shooter column
 * @param {number} y0 shooter row
 * @param {number} x1 target column
 * @param {number} y1 target row
 * @returns {boolean}
 */
function hasLOF(x0, y0, x1, y1) {
  const pts = line(x0, y0, x1, y1);
  for (let i = 0; i < pts.length - 1; i++) {
    const [x, y] = pts[i],
      t = tile(x, y);
    if (t === T.WALL || t === T.HARD || t === T.VOID || t === T.VAULT || t === T.GLASS)
      return false;
  }
  return true;
}

// ---- Distance and paths ----

/**
 * Fills `DM` with the walking distance (8-way, in steps) from the player to every reachable
 * tile, -1 for unreachable ones. Walls and machines block; robots do not. Used to place hunter
 * squads a set distance from the player.
 */
function computeDM() {
  DM.fill(-1);
  const p = player();
  const q = [idx(p.x, p.y)];
  DM[q[0]] = 0;
  for (let h = 0; h < q.length; h++) {
    const c = q[h],
      x = c % MW,
      y = (c / MW) | 0,
      d = DM[c];
    for (const [dx, dy] of DIRS) {
      const nx = x + dx,
        ny = y + dy;
      if (!inb(nx, ny)) continue;
      const ni = idx(nx, ny);
      if (DM[ni] !== -1) continue;
      if (!passable(G.map.t[ni]) || machAt(nx, ny)) continue;
      DM[ni] = d + 1;
      q.push(ni);
    }
  }
}

/**
 * Breadth-first shortest path (8-way moves, all steps cost the same) from one tile to another.
 * Robots do not block the path, only walls and machines do. The goal tile is always allowed
 * even if it is not walkable, so a path to a machine or a wall can be found.
 * @param {number} sx start column
 * @param {number} sy start row
 * @param {number} tx goal column
 * @param {number} ty goal row
 * @param {object} [opts]
 * @param {boolean} [opts.known] only walk through tiles the player has explored
 * @param {boolean} [opts.avoidTraps] do not step on traps the player has seen
 * @returns {Array<[number, number]>|null} tiles from the next step up to and including the goal,
 *   or null if unreachable
 */
function bfsPath(sx, sy, tx, ty, opts = {}) {
  const prev = new Int32Array(MW * MH).fill(-1);
  const start = idx(sx, sy),
    goal = idx(tx, ty);
  prev[start] = start;
  const q = [start];
  for (let h = 0; h < q.length; h++) {
    const c = q[h];
    if (c === goal) break;
    const x = c % MW,
      y = (c / MW) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx,
        ny = y + dy;
      if (!inb(nx, ny)) continue;
      const ni = idx(nx, ny);
      if (prev[ni] !== -1) continue;
      if (ni !== goal) {
        if (!passable(G.map.t[ni]) || machAt(nx, ny)) continue;
        if (opts.known && !G.map.ex[ni]) continue;
        if (opts.avoidTraps && G.map.traps.some(tr => tr.seen && tr.x === nx && tr.y === ny))
          continue;
      }
      prev[ni] = c;
      q.push(ni);
    }
  }
  if (prev[goal] === -1) return null;
  const out = [];
  let c = goal;
  while (c !== start) {
    out.push([c % MW, (c / MW) | 0]);
    c = prev[c];
  }
  out.reverse();
  return out;
}
