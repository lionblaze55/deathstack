/**
 * Touch, mouse and wheel input on the map canvas: panning, pinch zoom, tapping tiles to inspect
 * and travel, the tile popup, and click-to-walk.
 *
 * Entry points: `bindMap()` (once at boot), `tapTile`, `travelTo`, `closeTilePop`, plus the
 * `ACT.tile*` popup buttons. Map view state lives in `V` (render/view.js): `V.panX/panY` offset the
 * camera from the player in tiles, `V.ts` is tile size in pixels, `V.path` and `V.previewTile`
 * are the route preview and the highlighted tile.
 *
 * Tap logic: tapping a visible hostile locks it, tapping it again opens its sheet; tapping any
 * other tile shows a popup describing it with a GO button, and tapping the same tile again walks
 * there. Dragging pans the camera, or with `CFG.swipeMove` steps the player in the drag direction.
 *
 * Works with: dial.js (stepDir, seenFoes, autoTimer), targeting.js (V.lock), training.js, and
 * the engine's bfsPath and playerMove.
 */

// ---- Pointer gestures ----

/** Active pointers on the map canvas, id to {x, y} client position; two means a pinch. */
const PTR = new Map();

/**
 * Gesture in progress, or null. A drag/tap is {sx, sy: start position, moved: passed the 9 px
 * slop, pan0: camera offset at start, t: start time}; a pinch is {pinch: starting finger distance,
 * ts0: starting tile size, moved: true}.
 */
let mapGesture = null;

/**
 * Attaches the pointer and wheel handlers to the `#map` canvas. Once at boot.
 * One finger: a short press taps a tile (tapTile); a drag pans (or, with swipeMove, steps the
 * player once if it ends 24 px or more away). Two fingers: pinch scales the tile size between 14
 * and 46 px and saves it to CFG.tile on release. Mouse wheel zooms by 2 px
 * per notch and saves at once.
 */
function bindMap() {
  const cv = $('map');
  cv.addEventListener('pointerdown', ev => {
    if (!G) return;
    audio();
    try {
      cv.setPointerCapture(ev.pointerId);
    } catch (e) {}
    PTR.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (PTR.size === 1)
      mapGesture = {
        sx: ev.clientX,
        sy: ev.clientY,
        moved: false,
        pan0: [V.panX, V.panY],
        t: performance.now(),
      };
    else if (PTR.size === 2) {
      const [a, b] = [...PTR.values()];
      mapGesture = { pinch: Math.hypot(a.x - b.x, a.y - b.y), ts0: V.ts, moved: true };
    }
  });
  cv.addEventListener('pointermove', ev => {
    if (!PTR.has(ev.pointerId) || !mapGesture) return;
    PTR.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (mapGesture.pinch) {
      if (PTR.size < 2) return;
      const [a, b] = [...PTR.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      V.ts = clamp(Math.round((mapGesture.ts0 * d) / mapGesture.pinch), 14, 46);
      requestDraw();
      return;
    }
    const dx = ev.clientX - mapGesture.sx,
      dy = ev.clientY - mapGesture.sy;
    if (Math.hypot(dx, dy) > 9) mapGesture.moved = true;
    if (mapGesture.moved && !CFG.swipeMove) {
      V.panX = mapGesture.pan0[0] - dx / V.ts;
      V.panY = mapGesture.pan0[1] - dy / V.ts;
      V.cx = player().x + 0.5 + V.panX;
      V.cy = player().y + 0.5 + V.panY;
      requestDraw();
    }
  });
  const end = ev => {
    if (!PTR.has(ev.pointerId)) return;
    PTR.delete(ev.pointerId);
    const g = mapGesture;
    if (!g) return;
    if (g.pinch) {
      if (PTR.size === 0) {
        mapGesture = null;
        CFG.tile = V.ts;
        saveCfg();
      }
      return;
    }
    mapGesture = null;
    if (ev.type === 'pointercancel') return;
    const dx = ev.clientX - g.sx,
      dy = ev.clientY - g.sy;
    if (!g.moved) {
      const r = cv.getBoundingClientRect();
      const [x, y] = screenToTile(ev.clientX - r.left, ev.clientY - r.top);
      tapTile(x, y);
    } else if (CFG.swipeMove && Math.hypot(dx, dy) > 24) {
      let a = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
      if (a < 0) a += 360;
      stepDir(Math.round(a / 45) % 8);
    }
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener(
    'wheel',
    ev => {
      ev.preventDefault();
      V.ts = clamp(V.ts + (ev.deltaY < 0 ? 2 : -2), 14, 46);
      CFG.tile = V.ts;
      saveCfg();
      requestDraw();
    },
    { passive: false }
  );
}

// ---- Tile popup ----

/** The tile [x, y] currently described in the popup and previewed with a route, or null. */
let tileSel = null;

/** Hides the tile popup and clears the highlighted tile and route preview. */
function closeTilePop() {
  $('tilepop').hidden = true;
  tileSel = null;
  V.previewTile = null;
  V.path = null;
}

/**
 * Handles a tap on a map tile. Own tile opens the RIG. A visible hostile is locked, or its sheet
 * opens if already locked; other robots (including ones only seen by scanner) open their sheet.
 * An unexplored tile just toasts. Otherwise the first tap describes the tile and shows a route
 * preview with GO, AIM and INFO buttons; a second tap on the same tile confirms the walk.
 * @param {number} x map tile x
 * @param {number} y map tile y
 */
function tapTile(x, y) {
  if (!G || sheetOpen() || G.over) return;
  stopAuto();
  if (!inb(x, y)) return;
  const p = player();
  V.panX = V.panY = 0;
  if (x === p.x && y === p.y) {
    closeTilePop();
    openRack();
    return;
  }
  const ii = idx(x, y);
  const b = Game.botAt(x, y);
  if (b && (VIS[ii] || SCAN.includes(b))) {
    if (VIS[ii]) {
      if (V.lock === b.id) {
        openBot(b);
        return;
      }
      if (Game.hostile(b, p)) {
        V.lock = b.id;
        V.lockTile = null;
        closeTilePop();
        sfx('lock');
        haptic(6);
        refreshNow();
        return;
      }
    }
    if (!Game.hostile(b, p)) {
      openBot(b);
      return;
    }
    openBot(b);
    return;
  }
  if (!G.map.ex[ii]) {
    closeTilePop();
    toast('Unexplored');
    return;
  }
  Training.note('look');
  if (tileSel && tileSel[0] === x && tileSel[1] === y) {
    confirmTile();
    return;
  }
  // First tap: name the tile, and propose a route if it is walkable (or a machine to use).
  const it = Game.itemAt(x, y),
    k = Game.machAt(x, y),
    t = tile(x, y);
  let name = tileName(t),
    sub = '';
  if (k) {
    name = k.name || machLabel(k);
    sub = machHelp(k);
  } else if (it && it.part) {
    name = partName(it.part);
    sub =
      SLOT_INFO[it.part.slot].name +
      ' · ' +
      KIND_INFO[it.part.kind].name +
      ' · Tier ' +
      it.part.tier +
      ' · ' +
      it.part.integ +
      '/' +
      it.part.max;
  } else if (it && it.scrap) {
    name = it.scrap + ' scrap';
    sub = 'Walk over to collect';
  }
  const tr = G.map.traps.find(q => q.seen && q.x === x && q.y === y);
  if (tr) {
    name = 'Trap: ' + tr.kind;
    sub = 'Avoid, or trigger it from range';
  }
  tileSel = [x, y];
  V.previewTile = [x, y];
  let path = null;
  if (Game.passable(t) || k) path = Game.bfsPath(p.x, p.y, x, y, { known: true, avoidTraps: true });
  V.path = path && path.length ? (k ? path.slice(0, -1) : path) : null;
  const canFire = VIS[ii] && !(x === p.x && y === p.y);
  const pop = $('tilepop');
  pop.hidden = false;
  pop.innerHTML = `<div class="t">${esc(name)}<small>${esc(sub || (path ? path.length + ' steps' : 'No known route'))}</small></div>
    ${path ? `<button class="pill" data-a="tilego">${k ? 'GO USE' : 'GO'}</button>` : ''}
    ${canFire && p.parts.some(q => q.kind === 'weapon' && q.on && q.wclass !== 'melee') ? `<button class="pill dim" data-a="tileaim">AIM</button>` : ''}
    ${it && it.part ? `<button class="pill dim" data-a="tileinfo">INFO</button>` : ''}
    <button class="pill dim" data-a="tilex" aria-label="Close">X</button>`;
  requestDraw();
}

/**
 * Player-facing name for a terrain type.
 * @param {number} t tile type, one of the `T.*` constants
 * @returns {string} for example 'Lift up'; 'Unknown' for unlisted types
 */
function tileName(t) {
  return (
    {
      [T.FLOOR]: 'Floor',
      [T.DOOR]: 'Door',
      [T.VAULT]: 'Vault door',
      [T.UP]: 'Lift up',
      [T.DOWN]: 'Lift shaft (dead)',
      [T.RUBBLE]: 'Rubble',
      [T.GLASS]: 'Security glass',
      [T.WALL]: 'Wall',
      [T.HARD]: 'Reinforced wall',
      [T.CONDUIT]: 'Conduit floor',
    }[t] || 'Unknown'
  );
}

/**
 * One-line description of what a machine is for, shown in the tile popup.
 * @param {Machine} k the machine
 * @returns {string} help text, empty for unknown types
 */
function machHelp(k) {
  return (
    {
      terminal: 'Hack for maps, records and schematics',
      fab: 'Build and refit parts',
      repair: 'Repairs parts and your core',
      scrap: 'Turns parts into scrap',
      coolant: 'Clears your heat',
      cap: 'Explodes if damaged. Use it.',
      npc: 'Someone who wants to talk',
      lectern: 'The only console that can run the key',
      lamp: 'It has been on for 31 years',
    }[k.type] || ''
  );
}

/** X button on the tile popup: closes it. */
ACT.tilex = closeTilePop;

/** INFO button on the tile popup (shown for a floor part): opens the part card sheet. */
ACT.tileinfo = () => {
  if (tileSel) {
    const it = Game.itemAt(tileSel[0], tileSel[1]);
    if (it) {
      sheetSimple(partName(it.part), 'On the floor', partCard(it.part));
    }
  }
};

/** AIM button on the tile popup: locks that empty tile as a fire target (clears robot lock). */
ACT.tileaim = () => {
  if (tileSel) {
    V.lock = null;
    V.lockTile = tileSel.slice();
    closeTilePop();
    refreshNow();
    toast('Aiming at tile. Press the trigger to fire.');
  }
};

/** GO button on the tile popup: walks to the selected tile. */
ACT.tilego = confirmTile;

/** Closes the popup and starts walking to the selected tile. */
function confirmTile() {
  if (!tileSel) return;
  const [x, y] = tileSel;
  closeTilePop();
  travelTo(x, y);
}

// ---- Click-to-walk ----

/**
 * Walks the player to a tile one step at a time (72 ms apart), recomputing the shortest known
 * route each step and drawing it as V.path. Stops with a message when a new enemy comes into
 * view, the route is blocked or missing, after 120 steps, or when a sheet opens. On arrival it
 * opens the part underfoot, or the adjacent machine or offline robot that was the destination.
 * Offline robots in the way are shoved past; allies and bystanders are swapped with.
 * Shares `autoTimer` with runDirection so stopAuto cancels it.
 * @param {number} x destination tile x
 * @param {number} y destination tile y
 */
function travelTo(x, y) {
  const foes0 = seenFoes();
  const k = Game.machAt(x, y);
  let steps = 0;
  const go = () => {
    autoTimer = 0;
    if (!G || G.over || sheetOpen()) {
      V.path = null;
      return;
    }
    const p = player();
    if (seenFoes() > foes0) {
      toast('Stopped: enemy in sight');
      haptic(30);
      V.path = null;
      requestDraw();
      return;
    }
    if (p.x === x && p.y === y) {
      V.path = null;
      const it = Game.itemAt(p.x, p.y);
      if (it && it.part) openItem(it);
      else if (Game.canAscend()) hintOnce('liftarrive', 'Tap the center of the dial to ascend.');
      refresh();
      return;
    }
    if (k && cheb(p.x, p.y, x, y) === 1) {
      V.path = null;
      openMachine(k);
      return;
    }
    const offline = Game.botAt(x, y);
    if (offline && offline.disabled && cheb(p.x, p.y, x, y) === 1) {
      V.path = null;
      openGut(offline);
      return;
    }
    const path = Game.bfsPath(p.x, p.y, x, y, { known: true, avoidTraps: true });
    if (!path || !path.length) {
      V.path = null;
      toast('No route');
      return;
    }
    V.path = path;
    const [nx, ny] = path[0];
    const b = Game.botAt(nx, ny);
    if (b && b.disabled && !(nx === x && ny === y)) {
      Game.shovePast(b);
      steps++;
      refreshNow();
      autoTimer = setTimeout(go, 72);
      return;
    }
    if (b && b.fac !== 'ally' && !(b.fac === 'civil' && !b.ang)) {
      toast('Path blocked');
      V.path = null;
      requestDraw();
      return;
    }
    const moved = Game.playerMove(nx - p.x, ny - p.y);
    if (!moved) {
      V.path = null;
      return;
    }
    steps++;
    refreshNow();
    if (steps > 120) {
      V.path = null;
      return;
    }
    autoTimer = setTimeout(go, 72);
  };
  go();
}
