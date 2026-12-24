/**
 * Map view state and the render loop. Owns the `V` object (camera, canvas, per-robot animation
 * records, aim/preview overlays), the colour skins, coordinate conversion between tiles and
 * screen pixels, and `frame()`, the requestAnimationFrame callback that animates and redraws.
 *
 * The drawing itself is in map.js (drawMap and friends) and effects.js (drawFx). The engine never
 * draws: it changes G and pushes short-lived effects onto FX (engine/core.js); the UI calls
 * requestDraw() after a change, and frame() picks everything up.
 *
 * Entry points: initCanvas (called once from boot), resizeCanvas (on layout change), requestDraw
 * (call after anything visible changes), tileToScreen / screenToTile (used by map input and the
 * drawing code), palette (current colours).
 *
 * Works closely with: map.js, effects.js, ui/play/map-input.js (pan, zoom, taps),
 * ui/play/targeting.js (V.lock, V.lockTile), ui/play/dial.js (V.dialPreview), ui/core.js (V.ts
 * from CFG.tile), and the screens that reset V.cx, V.cy, V.disp and V.active on a level change.
 *
 * Rules: the loop only keeps running while something is animating; anything that changes the
 * picture must call requestDraw() or it will not appear until the next redraw. Setting CFG.motion
 * to 'low' (Settings, reduced motion) removes camera glide, robot glide, sparks, bobbing and the
 * pulse; keep that in mind when adding animation.
 */

// ---- Skins and view state ----

/**
 * Colour schemes the player can pick in Settings (CFG.skin). Fields: bg canvas background; wall
 * wall outline and tint; floor floor tint; accent doors, conduits, highlights, path preview and
 * cracks; sign dead neon sign colour; light true for a bright background (the map then skips
 * glows and uses darker item colours). 'neon' has no colours of its own: mode 'strata' means
 * palette() takes wall, floor, accent and sign from the current level in STRATA.
 */
const SKINS = {
  neon: { mode: 'strata' },
  vapor: { bg: '#0d0612', wall: '#ff7ad9', floor: '#35143f', accent: '#7df0ff', sign: '#f4ff3a' },
  toxic: { bg: '#050b07', wall: '#57d13a', floor: '#143019', accent: '#d3ff5a', sign: '#ff2e88' },
  ice: { bg: '#060b13', wall: '#7fb2e6', floor: '#1b2b42', accent: '#dcedff', sign: '#7df0ff' },
  daylight: {
    bg: '#e8e8f0',
    wall: '#2c2845',
    floor: '#b9b6cc',
    accent: '#0a5f8a',
    sign: '#c2185b',
    light: true,
  },
};

/**
 * View state for the map canvas, a single shared object. Fields:
 * - canvas, ctx: the #map element and its 2D context (set by initCanvas).
 * - w, h: canvas size in CSS pixels; dpr: device pixel ratio, capped at 2.5.
 * - ts: tile size in CSS pixels (14 to 46, from the pinch zoom or the Settings slider).
 * - cx, cy: camera centre in tile units (a tile's centre is x + 0.5); glides toward the player.
 * - panX, panY: look-around offset in tiles added to the camera target; 0 when following.
 * - disp: per-robot display records keyed by robot id: {x, y} drawn position (floats that glide
 *   toward the robot's tile), {tx, ty} last tile seen, look (-1 or 1, last horizontal step),
 *   frame (0 or 1, flips each step), flash (ms of white hit flash left).
 * - active: effects now playing (taken from FX and given a start time t0 and duration dur).
 * - last: timestamp of the previous frame; raf: pending animation frame id (0 if none).
 * - dirty: set true by requestDraw; cleared after each drawn frame.
 * - deckOffset: pixels the map is shifted up by to leave room for the control deck. Nothing
 *   outside this file sets it, so it is always 0 at present.
 * - path: tiles [[x, y], ...] of the walking path preview, or null.
 * - previewTile: [x, y] tile the player is hovering or has selected, or null.
 * - lock: id of the robot locked as the fire target, or null; lockTile: [x, y] of a locked empty
 *   tile (for area weapons); only one of them is set at a time.
 * - dialPreview: [x, y] tile the movement dial would step to, or null.
 * - pulse: counter that ticks every 340 ms while the screen is idle; drives blinking and bobbing.
 */
const V = {
  canvas: null,
  ctx: null,
  w: 0,
  h: 0,
  dpr: 1,
  ts: 24,
  cx: 0,
  cy: 0,
  panX: 0,
  panY: 0,
  disp: {},
  active: [],
  last: 0,
  raf: 0,
  dirty: true,
  deckOffset: 0,
  path: null,
  previewTile: null,
  lock: null,
  lockTile: null,
  dialPreview: null,
  pulse: 0,
};

/**
 * The colours to draw the map with right now: the chosen skin, or for 'neon' the colours of the
 * current level (STRATA[G.depth]).
 * @returns {{bg: string, wall: string, floor: string, accent: string, sign: string,
 *   light: boolean}} colours as CSS strings
 */
function palette() {
  const skin = SKINS[CFG.skin] || SKINS.neon;
  const th = STRATA[G.depth];
  if (skin.mode === 'strata')
    return {
      bg: '#08060f',
      wall: th.wall,
      floor: th.floor,
      accent: th.accent,
      sign: th.sign,
      light: false,
    };
  return skin;
}

// ---- Canvas setup and coordinates ----

/** Find the #map canvas, get its context and size it. Called once from boot(). */
function initCanvas() {
  V.canvas = document.getElementById('map');
  V.ctx = V.canvas.getContext('2d');
  resizeCanvas();
}

/**
 * Match the canvas pixel size to its container (times the device pixel ratio) and redraw. Setting
 * canvas.width also clears it, so a redraw is always needed.
 */
function resizeCanvas() {
  if (!V.canvas) return;
  const r = V.canvas.parentElement.getBoundingClientRect();
  V.dpr = Math.min(2.5, window.devicePixelRatio || 1);
  V.w = r.width;
  V.h = r.height;
  V.canvas.width = Math.max(1, Math.round(r.width * V.dpr));
  V.canvas.height = Math.max(1, Math.round(r.height * V.dpr));
  requestDraw();
}

/** Ask for a redraw on the next animation frame. Cheap to call many times in a row. */
function requestDraw() {
  V.dirty = true;
  if (!V.raf) V.raf = requestAnimationFrame(frame);
}

/**
 * Convert a tile position to the canvas pixel of its top-left corner, relative to the camera.
 * Pass fractional values (x + 0.5) for tile centres.
 * @param {number} x tile column (may be fractional)
 * @param {number} y tile row (may be fractional)
 * @returns {number[]} [px, py] in CSS pixels
 */
function tileToScreen(x, y) {
  return [V.w / 2 + (x - V.cx) * V.ts, V.h / 2 - V.deckOffset / 2 + (y - V.cy) * V.ts];
}

/**
 * Inverse of tileToScreen: which tile is under a canvas pixel.
 * @param {number} px x in CSS pixels
 * @param {number} py y in CSS pixels
 * @returns {number[]} [x, y] whole tile coordinates (may be off the map)
 */
function screenToTile(px, py) {
  return [
    Math.floor((px - V.w / 2) / V.ts + V.cx + 0.0),
    Math.floor((py - V.h / 2 + V.deckOffset / 2) / V.ts + V.cy + 0.0),
  ];
}

// ---- Animation loop ----

/**
 * One animation frame: move queued effects into play, glide the camera and every robot toward
 * where they belong, redraw map and effects, and schedule another frame only if something is
 * still moving (so an idle game costs nothing).
 * @param {number} now timestamp in ms from requestAnimationFrame
 */
function frame(now) {
  V.raf = 0;
  if (!G || !V.canvas) return;
  const dt = Math.min(80, now - (V.last || now));
  V.last = now;
  let anim = false;
  // Move newly queued effects from FX into play, starting after their stagger delay (e.d).
  // In reduced-motion mode, sparks and missed tracers are skipped.
  while (FX.length) {
    const e = FX.shift();
    e.t0 = now + (e.d || 0);
    if (CFG.motion === 'low' && (e.k === 'spark' || (e.k === 'tracer' && e.miss))) continue;
    initFx(e);
    V.active.push(e);
  }
  // Camera: ease toward the player. k is the fraction of the gap closed this frame; this form
  // closes 99.85% of the gap in 300 ms whatever the frame rate. Reduced motion snaps (k = 1).
  const p = player();
  const tx = p.x + 0.5 + V.panX,
    ty = p.y + 0.5 + V.panY;
  const k = CFG.motion === 'low' ? 1 : 1 - Math.pow(0.0015, dt / 300);
  if (Math.abs(V.cx - tx) > 0.005 || Math.abs(V.cy - ty) > 0.005) {
    V.cx += (tx - V.cx) * k;
    V.cy += (ty - V.cy) * k;
    if (Math.abs(V.cx - tx) > 0.005 || Math.abs(V.cy - ty) > 0.005) anim = true;
    else {
      V.cx = tx;
      V.cy = ty;
    }
  }
  // Robots: keep a display record for each and glide it toward the robot's real tile.
  const seenIds = {};
  for (const b of G.bots) {
    seenIds[b.id] = 1;
    let d = V.disp[b.id];
    if (!d) {
      d = V.disp[b.id] = { x: b.x, y: b.y, flash: 0 };
    }
    // A jump of more than 4 tiles (teleport, new level) is shown instantly, not glided.
    if (Math.abs(d.x - b.x) > 4 || Math.abs(d.y - b.y) > 4) {
      d.x = b.x;
      d.y = b.y;
    }
    // The robot moved to a new tile: face the way it went and flip the walk frame.
    if (d.tx !== b.x || d.ty !== b.y) {
      if (d.tx != null && d.tx !== b.x) d.look = b.x > d.tx ? 1 : -1;
      d.tx = b.x;
      d.ty = b.y;
      d.frame = d.frame ? 0 : 1;
    }
    const kb = CFG.motion === 'low' ? 1 : 1 - Math.pow(0.0005, dt / 240);
    if (d.x !== b.x || d.y !== b.y) {
      d.x += (b.x - d.x) * kb;
      d.y += (b.y - d.y) * kb;
      if (Math.abs(d.x - b.x) < 0.02 && Math.abs(d.y - b.y) < 0.02) {
        d.x = b.x;
        d.y = b.y;
      } else anim = true;
    }
    if (d.flash > 0) {
      d.flash -= dt;
      anim = true;
    }
  }
  // Forget records of robots that no longer exist.
  for (const id in V.disp) if (!seenIds[id]) delete V.disp[id];
  drawMap(now);
  drawFx(now);
  if (V.active.length) anim = true;
  V.dirty = false;
  if (anim) V.raf = requestAnimationFrame(frame);
}

/**
 * Ambient pulse timer: every 340 ms, while the page is visible, motion is not reduced and no
 * full-screen panel covers the map, bump V.pulse and redraw. It drives the blinking wall signs,
 * the lift glow, the lock reticle throb and hover bobbing.
 */
setInterval(() => {
  if (
    G &&
    document.visibilityState === 'visible' &&
    CFG &&
    CFG.motion !== 'low' &&
    !document.getElementById('screen')?.childElementCount
  ) {
    V.pulse++;
    requestDraw();
  }
}, 340);
