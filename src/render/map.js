/**
 * Canvas drawing of the level map: tiles, items, traps, machines, scanner blips, robots, the
 * target lock reticle, the dial preview and the pointer to the lift. drawMap(now) is called
 * once per frame by frame() in view.js, which has already moved the camera and robot positions.
 *
 * What is drawn depends on what the player knows: only tiles in G.map.ex (explored) are drawn;
 * tiles currently in line of sight (VIS[i]) are drawn at full strength and remembered ones are
 * dimmed. Robots appear only while visible (plus the player), and scanner blips (SCAN) mark
 * robots found with a sensor part. VIS and SCAN are filled by engine/vision.js.
 *
 * Drawing order, back to front: background, tiles, path preview, tile cursor, items, traps,
 * machines, scanner blips, robots, lock reticle and line of fire, dial preview, lift pointer.
 * All positions come from tileToScreen (view.js), sizes are multiples of the tile size V.ts.
 *
 * Works closely with: view.js (V, palette, tileToScreen), effects.js (drawn after the map),
 * art/ (botSprite, spriteCanvas, partIcon, iconCanvas), ui/play/targeting.js (currentLock,
 * solutionFor) and engine/core.js (T tile codes, VIS, SCAN, FX).
 *
 * Rules: drawing must not change game state. Reduced motion (CFG.motion === 'low') turns off the
 * blinking, pulsing and bobbing here. Colours that are not in the palette are fixed hex values
 * chosen to read on both dark and daylight skins.
 */

// ---- Whole map ----

/**
 * Draw the whole map for one frame. See the file header for the drawing order.
 * @param {number} now timestamp in ms from requestAnimationFrame (passed on to drawMachine)
 */
function drawMap(now) {
  const c = V.ctx,
    ts = V.ts,
    pal = palette();
  c.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
  c.fillStyle = pal.bg;
  c.fillRect(0, 0, V.w, V.h);
  const [x0, y0] = screenToTile(0, 0),
    [x1, y1] = screenToTile(V.w, V.h);
  const m = G.map;
  const glyphFont = '600 ' + Math.round(ts * 0.72) + 'px ' + FONT_DATA;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineCap = 'butt';
  // Remembered (not currently visible) tiles are drawn dimmer, more gently on the light skin.
  const wallDim = pal.light ? 0.55 : 0.42;
  // Tiles: only the part of the map on screen, and only tiles the player has explored.
  for (let y = Math.max(0, y0); y <= Math.min(MH - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(MW - 1, x1); x++) {
      const i = idx(x, y);
      if (!m.ex[i]) continue;
      const t = m.t[i];
      const vis = VIS[i];
      const [sx, sy] = tileToScreen(x, y);
      c.globalAlpha = vis ? 1 : wallDim;
      if (t === T.WALL || t === T.HARD || t === T.GLASS) {
        drawWall(c, m, x, y, sx, sy, ts, t, pal, vis);
      } else {
        // Lit floor gets a faint tint so the area in sight stands out from remembered floor.
        if (vis) {
          c.fillStyle = pal.floor;
          c.globalAlpha = 0.28;
          c.fillRect(sx, sy, ts, ts);
          c.globalAlpha = 1;
        }
        drawFloor(c, t, sx, sy, ts, pal, x, y, m, i, vis);
      }
    }
  }
  c.globalAlpha = 1;
  /* Path preview */
  if (V.path) {
    c.fillStyle = pal.accent;
    for (let i = 0; i < V.path.length; i++) {
      const [px, py] = V.path[i];
      const [sx, sy] = tileToScreen(px, py);
      c.globalAlpha = 0.65;
      c.fillRect(sx + ts * 0.4, sy + ts * 0.4, ts * 0.2, ts * 0.2);
    }
    c.globalAlpha = 1;
  }
  if (V.previewTile) {
    const [sx, sy] = tileToScreen(V.previewTile[0], V.previewTile[1]);
    c.strokeStyle = pal.accent;
    c.lineWidth = 1.5;
    c.strokeRect(sx + 1, sy + 1, ts - 2, ts - 2);
  }
  /* Items */
  c.font = glyphFont;
  for (const it of m.items) {
    if (!m.ex[idx(it.x, it.y)]) continue;
    if (it.x < x0 - 1 || it.x > x1 + 1 || it.y < y0 - 1 || it.y > y1 + 1) continue;
    const [sx, sy] = tileToScreen(it.x, it.y);
    const vis = VIS[idx(it.x, it.y)];
    c.globalAlpha = vis ? 1 : 0.5;
    // Scrap (internal name `scrap`) is a green diamond; a part is drawn as its icon.
    if (it.scrap) {
      c.fillStyle = pal.light ? '#2a7a2a' : '#8bff5a';
      const cx = sx + ts / 2,
        cy = sy + ts / 2,
        r = ts * 0.16;
      c.beginPath();
      c.moveTo(cx, cy - r * 1.3);
      c.lineTo(cx + r, cy);
      c.lineTo(cx, cy + r * 1.3);
      c.lineTo(cx - r, cy);
      c.closePath();
      c.fill();
    } else {
      c.imageSmoothingEnabled = false;
      c.drawImage(partIcon(it.part), sx + 2, sy + 2, ts - 4, ts - 4);
    }
  }
  c.globalAlpha = 1;
  /* Traps */
  for (const tr of m.traps) {
    if (!tr.seen || !m.ex[idx(tr.x, tr.y)]) continue;
    const [sx, sy] = tileToScreen(tr.x, tr.y);
    c.strokeStyle = '#efb23f';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(sx + ts * 0.25, sy + ts * 0.25);
    c.lineTo(sx + ts * 0.75, sy + ts * 0.75);
    c.moveTo(sx + ts * 0.75, sy + ts * 0.25);
    c.lineTo(sx + ts * 0.25, sy + ts * 0.75);
    c.stroke();
  }
  /* Machines */
  for (const k of m.mach) {
    if (k.dead || !m.ex[idx(k.x, k.y)]) continue;
    if (k.x < x0 - 1 || k.x > x1 + 1 || k.y < y0 - 1 || k.y > y1 + 1) continue;
    drawMachine(c, k, ts, pal, VIS[idx(k.x, k.y)], now);
  }
  /* Scanner blips: a boxed glyph for each robot a sensor part has detected, even out of sight.
     Teal is an ally, red a hostile, grey anyone else. */
  c.font = glyphFont;
  for (const b of SCAN) {
    if (b.dead) continue;
    const [sx, sy] = tileToScreen(b.x, b.y);
    c.globalAlpha = 0.65;
    c.strokeStyle =
      b.fac === 'ally' ? '#7ee0c0' : Game.hostile(b, player()) ? '#ff4560' : '#9bb4a8';
    c.lineWidth = 1;
    c.strokeRect(sx + 4.5, sy + 4.5, ts - 9, ts - 9);
    c.fillStyle = c.strokeStyle;
    c.font = '600 ' + Math.round(ts * 0.45) + 'px ' + FONT_DATA;
    c.fillText(b.g, sx + ts / 2, sy + ts / 2 + 1);
    c.font = glyphFont;
  }
  c.globalAlpha = 1;
  /* Robots */
  for (const b of G.bots) {
    if (b.dead) continue;
    if (!b.isP && !VIS[idx(b.x, b.y)]) continue;
    const d = V.disp[b.id] || b;
    const [sx, sy] = tileToScreen(d.x, d.y);
    if (sx < -ts || sy < -ts || sx > V.w + ts || sy > V.h + ts) continue;
    drawBot(c, b, sx, sy, ts, d, pal, glyphFont);
  }
  /* Lock reticle and line of fire. Pink dashed line from the player, four arc brackets around
     the target (they throb with V.pulse), and the average hit chance of the ready weapons. */
  const lockB = currentLock();
  const tgt = lockB ? [lockB.x, lockB.y] : V.lockTile;
  if (tgt) {
    const pb = V.disp[player().id] || player();
    const [ax, ay] = tileToScreen(pb.x + 0.5, pb.y + 0.5);
    const dd = lockB ? V.disp[lockB.id] || lockB : { x: tgt[0], y: tgt[1] };
    const [bx, by] = tileToScreen(dd.x + 0.5, dd.y + 0.5);
    c.strokeStyle = '#ff2e88';
    c.lineWidth = 1;
    c.globalAlpha = 0.55;
    c.setLineDash([3, 5]);
    c.beginPath();
    c.moveTo(ax, ay);
    c.lineTo(bx, by);
    c.stroke();
    c.setLineDash([]);
    c.globalAlpha = 1;
    // Bracket radius; the throb is skipped in reduced-motion mode.
    const r = ts * 0.68 + (CFG.motion !== 'low' ? Math.sin(V.pulse * 0.9) * 1.5 : 0);
    c.strokeStyle = '#ff2e88';
    c.lineWidth = 2;
    for (let a = 0; a < 4; a++) {
      const an = (a * Math.PI) / 2 + Math.PI / 4;
      c.beginPath();
      c.arc(bx, by, r, an - 0.42, an + 0.42);
      c.stroke();
    }
    if (lockB) {
      const sol = solutionFor(lockB);
      if (sol) {
        const txt = sol.best + '%';
        c.font = '600 ' + Math.max(11, Math.round(ts * 0.5)) + 'px ' + FONT_DATA;
        const w = c.measureText(txt).width + 6;
        c.fillStyle = '#e0126e';
        c.fillRect(bx + r * 0.5, by - r - 11, w, 15);
        c.fillStyle = '#fff';
        c.fillText(txt, bx + r * 0.5 + w / 2, by - r - 3);
      }
    }
  }
  /* Direction preview from the dial */
  if (V.dialPreview) {
    const [sx, sy] = tileToScreen(V.dialPreview[0], V.dialPreview[1]);
    c.strokeStyle = pal.accent;
    c.lineWidth = 2;
    c.globalAlpha = 0.9;
    c.strokeRect(sx + 1.5, sy + 1.5, ts - 3, ts - 3);
    c.globalAlpha = 1;
  }
  /* Edge pointer to the lift, once known. Not on the last level (7), which has no lift. */
  if (m.exitKnown && G.depth < 7) drawLiftPointer(c, m, pal);
}

// ---- Tiles ----

/**
 * Draw one wall, hard wall or glass tile as neon outlines on the sides that face open floor.
 * Solid rock with no open neighbour, even diagonally, is skipped so the map shows only wall
 * faces. Glass is a faint tinted dashed box. Walls that have taken damage (m.hp has an entry)
 * get a crack. About one wall face in 29 carries a small sign that flickers off now and then.
 * @param {CanvasRenderingContext2D} c the map context
 * @param {GameMap} m the level map
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {number} sx screen x of the tile's top-left corner
 * @param {number} sy screen y of the tile's top-left corner
 * @param {number} ts tile size in pixels
 * @param {number} t tile type code (T.WALL, T.HARD or T.GLASS)
 * @param {object} pal colours from palette()
 * @param {number} vis nonzero if the tile is in sight now (adds a glow, brightens signs)
 */
function drawWall(c, m, x, y, sx, sy, ts, t, pal, vis) {
  const open = (a, b) => {
    const q = tile(a, b);
    return q !== T.WALL && q !== T.HARD && q !== T.VOID && q !== T.GLASS;
  };
  const n = open(x, y - 1),
    s = open(x, y + 1),
    e = open(x + 1, y),
    w = open(x - 1, y);
  const anyDiag =
    open(x - 1, y - 1) || open(x + 1, y - 1) || open(x - 1, y + 1) || open(x + 1, y + 1);
  if (!n && !s && !e && !w && !anyDiag) return;
  if (t === T.GLASS) {
    c.fillStyle = pal.accent;
    const a0 = c.globalAlpha;
    c.globalAlpha = a0 * 0.14;
    c.fillRect(sx, sy, ts, ts);
    c.globalAlpha = a0;
    c.strokeStyle = pal.accent;
    c.lineWidth = 1;
    c.setLineDash([3, 3]);
    c.strokeRect(sx + ts * 0.15, sy + ts * 0.15, ts * 0.7, ts * 0.7);
    c.setLineDash([]);
    return;
  }
  const a0 = c.globalAlpha;
  c.fillStyle = pal.wall;
  c.globalAlpha = a0 * 0.16;
  c.fillRect(sx, sy, ts, ts);
  const edges = () => {
    c.beginPath();
    if (n) {
      c.moveTo(sx, sy + 1);
      c.lineTo(sx + ts, sy + 1);
    }
    if (s) {
      c.moveTo(sx, sy + ts - 1);
      c.lineTo(sx + ts, sy + ts - 1);
    }
    if (w) {
      c.moveTo(sx + 1, sy);
      c.lineTo(sx + 1, sy + ts);
    }
    if (e) {
      c.moveTo(sx + ts - 1, sy);
      c.lineTo(sx + ts - 1, sy + ts);
    }
    c.stroke();
  };
  c.strokeStyle = pal.wall;
  if (vis && !pal.light) {
    c.globalAlpha = a0 * 0.28;
    c.lineWidth = 5;
    edges();
  }
  c.globalAlpha = a0;
  c.lineWidth = t === T.HARD ? 2.5 : 1.5;
  edges();
  /* Now and then a dead neon sign on the wall. */
  const h = (x * 73 + y * 151) % 29;
  if (h === 0 && (n || s)) {
    c.fillStyle = pal.sign;
    const on = !vis || CFG.motion === 'low' || (V.pulse + x) % 11 !== 0;
    c.globalAlpha = a0 * (on ? (vis ? 0.95 : 0.5) : 0.25);
    const yy = n ? sy + ts * 0.3 : sy + ts * 0.42;
    for (let i = 0; i < 3; i++)
      c.fillRect(sx + ts * 0.14 + i * ts * 0.26, yy + (i % 2) * 3, ts * 0.18, ts * 0.22);
    c.globalAlpha = a0;
  }
  /* Cracks once a wall has taken damage */
  const hp = m.hp[idx(x, y)];
  if (hp != null) {
    c.strokeStyle = pal.accent;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(sx + ts * 0.25, sy + ts * 0.2);
    c.lineTo(sx + ts * 0.5, sy + ts * 0.5);
    c.lineTo(sx + ts * 0.4, sy + ts * 0.8);
    c.stroke();
  }
}

/**
 * Draw the decoration of one non-wall tile by type: floor grid lines (with an occasional wet
 * slick), rubble chips, conduit cross, door bar (open when a robot stands in it), vault slab,
 * and the lift (T.UP, green and pulsing) and arrival pad (T.DOWN) arrows. The hash expressions
 * on x and y make the decoration look varied but identical every frame.
 * @param {CanvasRenderingContext2D} c the map context
 * @param {number} t tile type code
 * @param {number} sx screen x of the tile's top-left corner
 * @param {number} sy screen y of the tile's top-left corner
 * @param {number} ts tile size in pixels
 * @param {object} pal colours from palette()
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {GameMap} m the level map; not used by this function
 * @param {number} i tile index (idx(x, y)); not used by this function
 * @param {number} vis nonzero if the tile is in sight now
 */
function drawFloor(c, t, sx, sy, ts, pal, x, y, m, i, vis) {
  if (t === T.FLOOR) {
    c.fillStyle = pal.wall;
    const a0 = c.globalAlpha;
    if (vis) {
      c.globalAlpha = a0 * 0.14;
      c.fillRect(sx, sy, ts, 1);
      c.fillRect(sx, sy, 1, ts);
      /* Wet concrete: the odd reflective slick */
      if ((x * 31 + y * 17) % 13 === 0) {
        c.fillStyle = pal.accent;
        c.globalAlpha = a0 * 0.1;
        c.fillRect(sx + ts * 0.15, sy + ts * 0.55, ts * 0.7, ts * 0.14);
      }
    } else {
      c.globalAlpha = a0 * 0.3;
      c.fillRect(sx + ts / 2 - 1, sy + ts / 2 - 1, 2, 2);
    }
    c.globalAlpha = a0;
  } else if (t === T.RUBBLE) {
    c.fillStyle = pal.wall;
    const r = (x * 7 + y * 13) % 5;
    c.fillRect(sx + ts * 0.2 + r, sy + ts * 0.3, 3, 2);
    c.fillRect(sx + ts * 0.6 - r * 0.5, sy + ts * 0.65, 3, 3);
    c.fillRect(sx + ts * 0.45, sy + ts * 0.2 + r, 2, 2);
  } else if (t === T.CONDUIT) {
    c.strokeStyle = pal.accent;
    c.lineWidth = 1;
    const a0 = c.globalAlpha;
    c.globalAlpha = a0 * 0.4;
    c.beginPath();
    c.moveTo(sx, sy + ts / 2);
    c.lineTo(sx + ts, sy + ts / 2);
    c.moveTo(sx + ts / 2, sy);
    c.lineTo(sx + ts / 2, sy + ts);
    c.stroke();
    c.globalAlpha = a0;
  } else if (t === T.DOOR) {
    const open = !!botAt(x, y);
    c.fillStyle = pal.accent;
    const horiz = tile(x - 1, y) === T.WALL || tile(x + 1, y) === T.WALL;
    if (open) {
      if (horiz) {
        c.fillRect(sx, sy + ts / 2 - 1, ts * 0.2, 2);
        c.fillRect(sx + ts * 0.8, sy + ts / 2 - 1, ts * 0.2, 2);
      } else {
        c.fillRect(sx + ts / 2 - 1, sy, 2, ts * 0.2);
        c.fillRect(sx + ts / 2 - 1, sy + ts * 0.8, 2, ts * 0.2);
      }
    } else if (horiz) {
      c.fillRect(sx, sy + ts / 2 - 2, ts, 4);
    } else {
      c.fillRect(sx + ts / 2 - 2, sy, 4, ts);
    }
  } else if (t === T.VAULT) {
    c.fillStyle = '#ffd23f';
    c.fillRect(sx + 1, sy + ts * 0.3, ts - 2, ts * 0.4);
    c.fillStyle = pal.bg;
    c.fillRect(sx + ts * 0.42, sy + ts * 0.38, ts * 0.16, ts * 0.24);
  } else if (t === T.UP || t === T.DOWN) {
    const cx = sx + ts / 2,
      cy = sy + ts / 2,
      up = t === T.UP;
    const glow = up && vis && CFG.motion !== 'low' ? 0.2 + (V.pulse % 3) * 0.08 : 0.16;
    c.fillStyle = up ? '#5dffb0' : pal.wall;
    const a0 = c.globalAlpha;
    c.globalAlpha = a0 * glow;
    c.fillRect(sx + 1, sy + 1, ts - 2, ts - 2);
    c.globalAlpha = a0;
    c.strokeStyle = up ? '#5dffb0' : pal.wall;
    c.lineWidth = 1.5;
    c.strokeRect(sx + 1.5, sy + 1.5, ts - 3, ts - 3);
    c.beginPath();
    const d = up ? -1 : 1;
    c.moveTo(cx, cy + d * ts * 0.24);
    c.lineTo(cx + ts * 0.24, cy - d * ts * 0.16);
    c.lineTo(cx - ts * 0.24, cy - d * ts * 0.16);
    c.closePath();
    c.fillStyle = up ? '#5dffb0' : pal.wall;
    c.fill();
  }
}

// ---- Machines and robots ----

/**
 * Draw one machine (terminal, fabricator, repair bay, scrap press, coolant vent, power cap, Root
 * console, lamp) as its icon on a faint glow of its colour, or an NPC as a robot sprite with a
 * yellow dot while it still has something to say. Used-up machines (locked, or a coolant vent
 * with no charges) are drawn grey with no glow. Remembered machines out of sight are dimmer.
 * @param {CanvasRenderingContext2D} c the map context
 * @param {Machine} k the machine; k.type picks the colour and icon
 * @param {number} ts tile size in pixels
 * @param {object} pal colours from palette()
 * @param {number} vis nonzero if the tile is in sight now
 * @param {number} now frame timestamp; not used by this function
 */
function drawMachine(c, k, ts, pal, vis, now) {
  const [sx, sy] = tileToScreen(k.x, k.y);
  const color =
    {
      terminal: '#27e6ff',
      fab: '#ff9a3c',
      repair: '#5dffb0',
      scrap: '#c9b98a',
      coolant: '#9fe9ff',
      cap: '#ffd23f',
      npc: '#e6b6ff',
      lectern: '#ffe48a',
      lamp: '#fff3b8',
    }[k.type] || '#aaa';
  c.globalAlpha = vis ? 1 : 0.55;
  c.imageSmoothingEnabled = false;
  const spent = k.locked || (k.type === 'coolant' && k.charges <= 0);
  if (k.type === 'npc') {
    const enc = ENCOUNTERS[k.enc];
    const a = enc.art;
    c.drawImage(
      spriteCanvas({
        body: a.body,
        eye: a.eye,
        c: a.c,
        mood: k.done ? 'sleep' : 'civil',
        rig: { drive: 'none', count: 0, arms: [], armor: 0 },
        immobile: true,
      }),
      sx,
      sy,
      ts,
      ts
    );
    if (!k.done) {
      c.fillStyle = '#f4ff3a';
      c.fillRect(sx + ts - 6, sy + 1, 4, 4);
    }
  } else {
    /* Soft glow behind live machines */
    if (!spent && !pal.light) {
      const a0 = c.globalAlpha;
      c.globalAlpha = a0 * 0.16;
      c.fillStyle = color;
      c.fillRect(sx, sy, ts, ts);
      c.globalAlpha = a0;
    }
    c.drawImage(
      iconCanvas(
        k.type,
        spent ? '#6d6a86' : color,
        k.type === 'cap'
          ? '#ff5a2e'
          : k.type === 'terminal'
            ? '#8bff5a'
            : k.type === 'repair'
              ? '#ffffff'
              : '#ffffff'
      ),
      sx + 1,
      sy + 1,
      ts - 2,
      ts - 2
    );
  }
  c.globalAlpha = 1;
}

/**
 * Draw one robot: ground shadow, a status frame around its tile, its sprite, and a bar under it.
 * Frames: the player gets a box in its own colour; allies a thin green box; hostile robots that
 * are alert (or angry, or hunting) get red corner brackets, unaware ones none; thieves a
 * yellow-green box. Bars: an offline robot shows a countdown to reboot (blue, or full red if it
 * has no power part left to reboot with); a damaged non-player robot shows core health.
 * @param {CanvasRenderingContext2D} c the map context
 * @param {Bot} b the robot
 * @param {number} sx screen x of its tile's top-left corner (already eased by V.disp)
 * @param {number} sy screen y of its tile's top-left corner
 * @param {number} ts tile size in pixels
 * @param {object} d its display record from V.disp (look, frame, flash)
 * @param {object} pal colours from palette(); not used by this function
 * @param {string} glyphFont canvas font string; not used by this function
 */
function drawBot(c, b, sx, sy, ts, d, pal, glyphFont) {
  const p = player();
  const hostileB = !b.isP && Game.hostile(b, p);
  // Bosses are drawn 1.5 times larger, centred on their tile.
  const big = b.boss ? 1.5 : 1;
  // Hovering and flying robots, and drones, bob up and down one pixel on the pulse.
  const hovering =
    b.st.ptype === 'hover' ||
    b.st.ptype === 'flight' ||
    (BOT_ART[b.kind] && BOT_ART[b.kind].body === 'drone');
  const bob = hovering && CFG.motion !== 'low' ? (V.pulse % 2 ? -1 : 0) : 0;
  /* Ground shadow and ownership ring */
  c.fillStyle = 'rgba(0,0,0,.45)';
  c.fillRect(sx + ts * 0.18, sy + ts - 4, ts * 0.64, 3);
  if (b.isP) {
    c.strokeStyle = b.c;
    c.lineWidth = 1.5;
    c.globalAlpha = 0.9;
    c.strokeRect(sx + 0.75, sy + 0.75, ts - 1.5, ts - 1.5);
    c.globalAlpha = 1;
  } else if (b.fac === 'ally') {
    c.strokeStyle = '#5dffb0';
    c.lineWidth = 1;
    c.strokeRect(sx + 0.5, sy + 0.5, ts - 1, ts - 1);
  } else if (hostileB && (b.aware > 0 || b.ang || b.hunter)) {
    /* Alerted enemies carry red corner brackets. Unaware ones do not. */
    c.strokeStyle = '#ff2a3c';
    c.lineWidth = 1.5;
    const a = 5;
    c.beginPath();
    c.moveTo(sx + 1, sy + a);
    c.lineTo(sx + 1, sy + 1);
    c.lineTo(sx + a, sy + 1);
    c.moveTo(sx + ts - a, sy + 1);
    c.lineTo(sx + ts - 1, sy + 1);
    c.lineTo(sx + ts - 1, sy + a);
    c.moveTo(sx + 1, sy + ts - a);
    c.lineTo(sx + 1, sy + ts - 1);
    c.lineTo(sx + a, sy + ts - 1);
    c.moveTo(sx + ts - a, sy + ts - 1);
    c.lineTo(sx + ts - 1, sy + ts - 1);
    c.lineTo(sx + ts - 1, sy + ts - a);
    c.stroke();
  }
  c.imageSmoothingEnabled = false;
  const s = ts * big,
    off = (s - ts) / 2;
  c.drawImage(botSprite(b, d, d.flash > 0), sx - off, sy - off * 1.6 + bob, s, s);
  if (b.thief && !b.disabled) {
    c.strokeStyle = '#c6e04a';
    c.lineWidth = 1.5;
    c.strokeRect(sx + 1, sy + 1, ts - 2, ts - 2);
  }
  /* Offline: blue bar counts down to reboot. Red means it has no power left. */
  if (b.disabled) {
    const powered = b.parts.some(q => q.kind === 'power');
    // Reboot countdown: the bar shrinks as G.clock (ticks) nears b.rebootAt; 10000 ticks is full.
    const f = powered ? clamp((b.rebootAt - G.clock) / 10000, 0, 1) : 1;
    c.fillStyle = '#000';
    c.fillRect(sx + 2, sy + ts - 3, ts - 4, 3);
    c.fillStyle = powered ? '#7fd6ff' : '#ff4560';
    c.fillRect(sx + 2, sy + ts - 3, (ts - 4) * f, 3);
  } else if (b.core < b.coreMax && !b.isP) {
    const f = Math.max(0, b.core / b.coreMax);
    c.fillStyle = '#000';
    c.fillRect(sx + 2, sy + ts - 3, ts - 4, 3);
    c.fillStyle = f > 0.5 ? '#5dffb0' : f > 0.25 ? '#ffd23f' : '#ff4560';
    c.fillRect(sx + 2, sy + ts - 3, (ts - 4) * f, 3);
  }
}

// ---- Lift pointer ----

/**
 * Draw a green arrow on the screen edge pointing toward the lift when the lift is known but off
 * screen. The arrow is placed where a line from the screen centre to the lift crosses a
 * rectangle 16 pixels inside the canvas edge.
 * @param {CanvasRenderingContext2D} c the map context
 * @param {GameMap} m the level map (m.ux, m.uy is the lift tile)
 * @param {object} pal colours from palette(); not used by this function
 */
function drawLiftPointer(c, m, pal) {
  const [sx, sy] = tileToScreen(m.ux + 0.5, m.uy + 0.5);
  if (sx > 8 && sy > 8 && sx < V.w - 8 && sy < V.h - 8) return;
  const ang = Math.atan2(sy - V.h / 2, sx - V.w / 2);
  const rx = V.w / 2 - 16,
    ry = V.h / 2 - 16;
  const sc = Math.min(rx / Math.abs(Math.cos(ang) || 0.001), ry / Math.abs(Math.sin(ang) || 0.001));
  const px = V.w / 2 + Math.cos(ang) * sc,
    py = V.h / 2 + Math.sin(ang) * sc;
  c.save();
  c.translate(px, py);
  c.rotate(ang);
  c.fillStyle = '#5dffb0';
  c.beginPath();
  c.moveTo(9, 0);
  c.lineTo(-5, 6);
  c.lineTo(-5, -6);
  c.closePath();
  c.fill();
  c.restore();
}
