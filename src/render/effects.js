/**
 * Short-lived visual effects (shots, blasts, sparks, floating numbers) drawn on top of the map,
 * and the phone vibration helper.
 *
 * ---- Effect records ----
 * The engine creates an effect with fx({k: kind, ...}) in engine/core.js, which stamps it with a
 * start delay `d` (ms, so a volley's shots appear one after another) and appends it to the FX
 * queue. view.js frame() moves queued effects into V.active, calls initFx once, and calls drawFx
 * every frame. Coordinates are tile units. Kinds and their fields:
 * - tracer: x0, y0, x1, y1, c colour, w damage type code (KI draws a thinner line), miss
 *   (1 draws it faint). A bolt that travels from start to end in 150 ms.
 * - blast: x, y, r radius in tiles, c colour. An expanding disc with a white core, 380 ms.
 * - num: x, y, txt, c colour. A number or word that floats up one tile and fades, 720 ms.
 * - spark: x, y, c, n particle count (default 8). Particles fly outward and fade, 420 ms.
 * - ring: x, y, c. An expanding hollow circle (shield, offline, repair), 300 ms.
 * - slash: x, y, c. A diagonal melee cut, 170 ms.
 * - flash: id of a robot. Not drawn; makes that robot draw as a white silhouette for 90 ms.
 * - sfx: s sound name, optional x, y. Not drawn; only plays a sound through soundFor (sfx.js).
 * Any other kind lasts 200 ms and draws nothing.
 *
 * Rules: effects are cosmetic and use Math.random, which is not the seeded G.rs, so they never
 * affect replays or saves. Every effect, drawn or not, goes through drawFx so its sound plays at
 * the right moment (soundFor is called when its delay has passed).
 */

// ---- Effects ----

/**
 * Prepare a newly activated effect: set its duration `dur` in ms and any per-kind state (the
 * random particle velocities of a spark; the hit flash timer on the target robot). Called once
 * per effect by frame() in view.js.
 * @param {object} e the effect record; `dur` and, for sparks, `ps` are added to it
 */
function initFx(e) {
  if (e.k === 'spark') {
    e.ps = [];
    for (let i = 0; i < (e.n || 8); i++) {
      const a = Math.random() * 6.28,
        s = 0.8 + Math.random() * 2.4;
      e.ps.push({ vx: Math.cos(a) * s, vy: Math.sin(a) * s });
    }
    e.dur = 420;
  } else if (e.k === 'tracer') {
    e.dur = 150;
  } else if (e.k === 'blast') {
    e.dur = 380;
  } else if (e.k === 'num') {
    e.dur = 720;
  } else if (e.k === 'ring') {
    e.dur = 300;
  } else if (e.k === 'slash') {
    e.dur = 170;
  } else if (e.k === 'flash') {
    const d = V.disp[e.id];
    if (d) d.flash = 90;
    e.dur = 0;
  } else if (e.k === 'sfx') {
    e.dur = 0;
  } else e.dur = 200;
}

/**
 * Draw every active effect for this frame and drop the finished ones. Also fires each effect's
 * sound once, as soon as its start delay has passed. Progress f runs from 0 to 1 over the
 * effect's life and drives its size and fade.
 * @param {number} now timestamp in ms from requestAnimationFrame
 */
function drawFx(now) {
  const c = V.ctx,
    ts = V.ts;
  const live = [];
  for (const e of V.active) {
    // t is ms since this effect's start time; negative means its delay has not passed yet.
    const t = now - e.t0;
    if (t < 0) {
      live.push(e);
      continue;
    }
    if (!e.played) {
      e.played = true;
      soundFor(e);
    }
    if (t > e.dur) continue;
    live.push(e);
    const f = e.dur ? t / e.dur : 1;
    if (e.k === 'tracer') {
      const [a, b] = tileToScreen(e.x0 + 0.5, e.y0 + 0.5),
        [x, y] = tileToScreen(e.x1 + 0.5, e.y1 + 0.5);
      // The bolt head reaches the target at 62% of the effect's life (f * 1.6). The tail trails
      // the head by 0.45 of the path, so it reads as a streak, not a dot.
      const h = Math.min(1, f * 1.6),
        tail = Math.max(0, h - 0.45);
      c.strokeStyle = e.c;
      c.lineWidth = e.w === 'KI' ? 1.5 : 2.4;
      c.globalAlpha = e.miss ? 0.5 : 1;
      c.beginPath();
      c.moveTo(a + (x - a) * tail, b + (y - b) * tail);
      c.lineTo(a + (x - a) * h, b + (y - b) * h);
      c.stroke();
      c.globalAlpha = 1;
    } else if (e.k === 'blast') {
      const [x, y] = tileToScreen(e.x + 0.5, e.y + 0.5);
      // Radius grows from 0.3 to 1.2 times e.r tiles; the fill fades out as it grows.
      const r = (0.3 + f * 0.9) * e.r * ts;
      c.globalAlpha = (1 - f) * 0.85;
      c.fillStyle = e.c;
      c.beginPath();
      c.arc(x, y, r, 0, 6.3);
      c.fill();
      c.globalAlpha = 1 - f;
      c.fillStyle = '#fff6d5';
      c.beginPath();
      c.arc(x, y, r * 0.45, 0, 6.3);
      c.fill();
      c.globalAlpha = 1;
    } else if (e.k === 'num') {
      const [x, y] = tileToScreen(e.x + 0.5, e.y);
      c.font = '600 ' + Math.max(11, Math.round(ts * 0.52)) + 'px ' + FONT_DATA;
      c.fillStyle = '#000';
      c.globalAlpha = 1 - f * f;
      // Black drop shadow first, then the coloured text on top.
      c.fillText(e.txt, x + 1, y - f * ts * 0.9 + 1);
      c.fillStyle = e.c;
      c.fillText(e.txt, x, y - f * ts * 0.9);
      c.globalAlpha = 1;
    } else if (e.k === 'spark') {
      const [x, y] = tileToScreen(e.x + 0.5, e.y + 0.5);
      c.fillStyle = e.c;
      c.globalAlpha = 1 - f;
      for (const p of e.ps) c.fillRect(x + p.vx * f * ts * 0.8, y + p.vy * f * ts * 0.8, 2, 2);
      c.globalAlpha = 1;
    } else if (e.k === 'ring') {
      const [x, y] = tileToScreen(e.x + 0.5, e.y + 0.5);
      c.strokeStyle = e.c;
      c.lineWidth = 2;
      c.globalAlpha = 1 - f;
      c.beginPath();
      c.arc(x, y, ts * (0.5 + f * 0.5), 0, 6.3);
      c.stroke();
      c.globalAlpha = 1;
    } else if (e.k === 'slash') {
      const [x, y] = tileToScreen(e.x + 0.5, e.y + 0.5);
      c.strokeStyle = e.c;
      c.lineWidth = 2.5;
      c.globalAlpha = 1 - f;
      c.beginPath();
      c.moveTo(x - ts * 0.45, y - ts * 0.45 + f * 4);
      c.lineTo(x + ts * 0.45, y + ts * 0.45 - f * 4);
      c.stroke();
      c.globalAlpha = 1;
    }
  }
  V.active = live;
}

// ---- Vibration ----

/**
 * Vibrate the phone for a short buzz, if the player has haptics on (CFG.haptics) and the browser
 * supports it. Failures are ignored.
 * @param {number} ms buzz length in milliseconds; callers use 4 to 40
 */
function haptic(ms) {
  if (!CFG.haptics) return;
  try {
    navigator.vibrate && navigator.vibrate(ms);
  } catch (e) {}
}
