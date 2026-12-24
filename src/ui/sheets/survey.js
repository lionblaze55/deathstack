/**
 * The Floor map sheet: a full-level overview drawn on a small canvas.
 *
 * Entry point: `openMapSheet` (fired by the MAP tab button through `ACT.tab`, and by the M key).
 * Tapping a known tile closes the sheet and auto-walks there with `travelTo`. Only explored tiles
 * (`G.map.ex`) are drawn. The main in-game map is drawn elsewhere (src/render/).
 */

/**
 * Opens the Floor map sheet. The canvas only exists after the sheet HTML is inserted, so the
 * drawing is scheduled on the next tick.
 */
function openMapSheet() {
  openSheet(() => ({
    title: 'Floor map',
    sub: STRATA[G.depth].name,
    body: `<div class="mapwrap"><canvas id="fullmap" width="384" height="384" aria-label="Map of this floor"></canvas></div>
    <div class="legend"><span><i style="background:#fff"></i>You</span><span><i style="background:#5dffb0"></i>Lift</span><span><i style="background:#ff4560"></i>Hostile</span><span><i style="background:#9bb4a8"></i>Bystander</span><span><i style="background:#c6e04a"></i>Has your parts</span><span><i style="background:#27e6ff"></i>Machine</span><span><i style="background:#e8b64c"></i>Part</span></div>
    <p class="note">Tap a tile to walk there. Pinch the main map to zoom. Drag it to look around, and it recenters when you move.</p>`,
  }));
  setTimeout(drawFullMap, 0);
}

/**
 * Paints the overview map onto `#fullmap` (64 by 64 tiles at 6 pixels each) and installs the
 * tap-to-travel handler. Draws, in order: explored tiles, floor parts, machines, the lift, robots
 * the player can currently see or has scanned, then the player on top.
 */
function drawFullMap() {
  const cv = $('fullmap');
  if (!cv) return;
  const c = cv.getContext('2d'),
    s = 6;
  // Palette for the current skin; the loop below colors only explored tiles.
  const pal = palette();
  c.fillStyle = '#05080a';
  c.fillRect(0, 0, 384, 384);
  const m = G.map;
  for (let y = 0; y < MH; y++)
    for (let x = 0; x < MW; x++) {
      const i = idx(x, y);
      if (!m.ex[i]) continue;
      const t = m.t[i];
      c.fillStyle =
        t === T.WALL || t === T.HARD
          ? pal.light
            ? '#3b3220'
            : pal.wall
          : t === T.DOOR
            ? pal.accent
            : t === T.VAULT
              ? '#efb23f'
              : t === T.GLASS
                ? '#2c4c5a'
                : pal.floor;
      c.fillRect(x * s, y * s, s, s);
    }
  for (const it of m.items)
    if (it.part && m.ex[idx(it.x, it.y)]) {
      c.fillStyle = '#e8b64c';
      c.fillRect(it.x * s + 1, it.y * s + 1, s - 2, s - 2);
    }
  for (const k of m.mach)
    if (!k.dead && m.ex[idx(k.x, k.y)]) {
      c.fillStyle = '#27e6ff';
      c.fillRect(k.x * s, k.y * s, s, s);
    }
  if (m.exitKnown || m.ex[idx(m.ux, m.uy)]) {
    c.fillStyle = '#5dffb0';
    c.fillRect(m.ux * s - 2, m.uy * s - 2, s + 4, s + 4);
  }
  for (const b of G.bots) {
    if (b.isP) continue;
    if (VIS[idx(b.x, b.y)] || SCAN.includes(b)) {
      c.fillStyle = b.thief
        ? '#c6e04a'
        : b.fac === 'ally'
          ? '#7ee0c0'
          : Game.hostile(b, player())
            ? '#ff4560'
            : '#9bb4a8';
      c.fillRect(b.x * s, b.y * s, s, s);
    }
  }
  const p = player();
  c.fillStyle = '#fff';
  c.fillRect(p.x * s - 1, p.y * s - 1, s + 2, s + 2);
  // Tap on a known, reachable tile: close the sheet and walk there.
  cv.onpointerup = ev => {
    const r = cv.getBoundingClientRect();
    const x = Math.floor(((ev.clientX - r.left) / r.width) * MW),
      y = Math.floor(((ev.clientY - r.top) / r.height) * MH);
    if (!inb(x, y) || !m.ex[idx(x, y)]) return;
    const k = Game.machAt(x, y);
    if (!Game.passable(tile(x, y)) && !k) return;
    if (!Game.bfsPath(p.x, p.y, x, y, { known: true, avoidTraps: true })) {
      toast('No known route');
      return;
    }
    closeSheet();
    travelTo(x, y);
  };
}
