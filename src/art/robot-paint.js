/**
 * Robot sprite pipeline, part 2: the pixel painter. paintRobot turns a sprite spec into a 16x16
 * grid of colours; robot-sprites.js caches it as a canvas.
 *
 * ---- Sprite format ----
 * The grid is SPR x SPR (16x16) cells, indexed g[y][x], with (0,0) at the top left. Each cell is a
 * CSS colour string or null (transparent). There is no art file: every shape is built from two
 * drawing helpers, put(x, y, colour) for one cell and box(x, y, w, h, colour) for a filled
 * rectangle. Both clip to the grid. Later calls paint over earlier ones.
 *
 * paintRobot draws in this order: drive (legs, treads and so on) at the bottom, the body on top of
 * it, chest and shoulder plating, the reactor glow, the antenna, the two arms, the roof weapon,
 * the eyes, damage cracks, then a one-cell dark outline around the whole shape. In 'white' mode
 * every painted cell becomes white (the hit flash).
 *
 * ---- Sprite spec (the argument of paintRobot) ----
 * - body: key of BODIES (below). Unknown names fall back to 'hum'.
 * - eye: 'twin' two eyes, 'mono' one big eye, 'visor' one horizontal bar, 'grin' twin eyes plus a
 *   toothy mouth.
 * - c: base body colour '#rrggbb'. Four tones are derived: main (c), dark (x0.5), deep (x0.28)
 *   and lite (x1.35).
 * - ec: eye colour override, used only for the 'hero' mood (the player). Others use mood colours.
 * - mood: 'hero' (player), 'pain' (player under 30% core), 'angry', 'sleep', 'stun', 'civil',
 *   'friend'. Sets the eye colour and shape.
 * - rig: {drive, count, arms, armor, antenna} as returned by rigFrom (robot-sprites.js).
 * - immobile: true draws a fixed base plate instead of a drive (turrets, machines, NPCs).
 * - look: -1, 0 or 1 shifts the eyes one cell left or right (the way the robot last moved).
 * - frame: 0 or 1, the walk-cycle frame. It nudges legs, treads, thrusters and wings.
 * - hurt: true draws cracks and a spark (core under 35%).
 * - white: true turns the finished sprite into a flat white silhouette.
 *
 * ---- How to write a new robot body ----
 * Add a function to BODIES, keyed by the name used as `body` in BOT_ART (robot-sprites.js) or in
 * the creator's PLAYER_BODIES list (ui/screens/creator.js). It receives the helpers
 * (box, put) and six colours, in this order: m main, d dark, dp deep, l lite, me metal (mid grey),
 * ml metal light. Draw the torso and head with box and put, then RETURN an object of anchor
 * points telling the painter where to attach things. Each anchor may be null if the body has
 * no such place (the painter skips it):
 * - eyes: [x, y, gap]. x,y is the top-left cell of the left eye; gap is the distance in cells from
 *   the left eye to the right eye. For 'mono' and 'visor' the gap sets the width. Eyes are 2x2.
 * - armL, armR: [x, y] the shoulder joint where a left or right arm hangs from. If armL is null
 *   no arms are drawn at all.
 * - chest: [x, y, w, h] the rectangle that one armor part turns into a metal plate.
 * - shoulders: [xLeft, y, xRight] top-left cells of the two 3x2 shoulder plates (second armor).
 * - core: [x, y] one cell that glows yellow as the reactor.
 * - top: [x, y] the top-centre of the head. The antenna rises from it and the third weapon
 *   (roof gun) is drawn to its right. Null disables both.
 * - mouth: [x, y, w] the mouth rectangle, w cells wide and 2 tall, for 'grin' and the smiles of
 *   civil and friend moods.
 * The character creator previews every body listed in PLAYER_BODIES (ui/screens/creator.js).
 */

// ---- Painting a robot ----

/**
 * Paint one robot onto a 16x16 grid. Pure function of the spec: no randomness and no game state.
 * See the file header for the spec fields and the paint order.
 * @param {object} o sprite spec (body, eye, c, ec, mood, rig, immobile, look, frame, hurt, white)
 * @returns {Array<Array<string|null>>} 16 rows of 16 colour strings, null where transparent
 */
function paintRobot(o) {
  const g = Array.from({ length: SPR }, () => new Array(SPR).fill(null));
  const put = (x, y, col) => {
    if (x >= 0 && y >= 0 && x < SPR && y < SPR) g[y][x] = col;
  };
  const box = (x, y, w, h, col) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) put(i, j, col);
  };
  const main = o.c,
    dark = shade(o.c, 0.5),
    deep = shade(o.c, 0.28),
    lite = shade(o.c, 1.35);
  const metal = '#6d6a86',
    metalD = '#3b3853',
    metalL = '#a6a3c4';
  const rig = o.rig;
  /* Drive first, so the body sits on top. */
  // f is the walk frame (0 or 1); drive parts shift by one cell with it to look like they move.
  const f = o.frame ? 1 : 0;
  if (o.immobile) {
    box(3, 13, 10, 3, metalD);
    box(4, 12, 8, 1, metal);
    put(4, 14, metalL);
    put(11, 14, metalL);
  } else if (rig.drive === 'legs') {
    box(5, 11, 2, 4 - f, metal);
    box(9, 11, 2, 3 + f, metal);
    box(4, 15 - f, 3, 1, metalL);
    box(9, 14 + f, 3, 1, metalL);
    if (rig.count > 2) {
      box(3, 11, 1, 3, metalD);
      box(2, 14, 2, 1, metal);
      box(12, 11, 1, 3, metalD);
      box(12, 14, 2, 1, metal);
    }
    if (rig.count > 3) {
      put(1, 12, metalD);
      put(14, 12, metalD);
    }
  } else if (rig.drive === 'treads') {
    box(2, 12, 12, 4, '#25233a');
    box(3, 13, 10, 2, metalD);
    for (let i = 3 + f; i < 13; i += 2) put(i, 15, metalL);
    for (let i = 4 - f; i < 13; i += 2) put(i, 12, metal);
    put(2, 13, metal);
    put(13, 14, metal);
  } else if (rig.drive === 'wheels') {
    box(4, 12, 3, 3, '#25233a');
    box(9, 12, 3, 3, '#25233a');
    box(4, 15, 3, 1, metalD);
    box(9, 15, 3, 1, metalD);
    put(5, 13, f ? metalL : metal);
    put(10, 13, f ? metalL : metal);
    box(6, 11, 4, 1, metal);
    if (rig.count > 2) {
      box(1, 13, 2, 2, '#25233a');
      box(13, 13, 2, 2, '#25233a');
    }
  } else if (rig.drive === 'hover') {
    box(4, 12, 8, 1, metal);
    box(5, 13, 6, 1, f ? '#7df0ff' : '#27e6ff');
    box(6, 14, 4, 1, '#167f9c');
    if (f) box(7, 15, 2, 1, '#0d5166');
  } else if (rig.drive === 'flight') {
    box(0, 2 + f, 4, 1, metalL);
    box(12, 2 + f, 4, 1, metalL);
    box(2, 3 + f, 1, 2, metal);
    box(13, 3 + f, 1, 2, metal);
    box(6, 12, 4, 1, metal);
    put(7, 13, '#ffb648');
    put(8, 13, '#ffb648');
    if (f) put(7, 14, '#ff7a2e');
  } else {
    /* No drive: it is dragging itself. */
    box(4, 13, 8, 2, metalD);
    put(3, 15, metal);
    put(12, 15, metal);
    put(7, 15, '#ff7a2e');
  }
  /* Body */
  const B = BODIES[o.body] || BODIES.hum;
  const a = B(box, put, main, dark, deep, lite, metal, metalL);
  /* Plating */
  // One armor part gives a chest plate, two also give shoulder plates (2 is the cap from rigFrom).
  if (rig.armor >= 1 && a.chest) {
    const [x, y, w, h] = a.chest;
    box(x, y, w, h, metalL);
    box(x, y + h - 1, w, 1, metal);
    put(x, y, '#fff');
  }
  if (rig.armor >= 2 && a.shoulders) {
    box(a.shoulders[0], a.shoulders[1], 3, 2, metalL);
    box(a.shoulders[2], a.shoulders[1], 3, 2, metalL);
  }
  /* Reactor glow */
  if (a.core) {
    put(a.core[0], a.core[1], o.white ? '#fff' : '#ffe48a');
  }
  // Antenna from a scanner, sight or hack part: a two-cell mast with a pink tip.
  if (rig.antenna && a.top) {
    put(a.top[0], a.top[1] - 1, metalL);
    put(a.top[0], a.top[1] - 2, '#ff2e88');
  }
  /* Arms */
  if (a.armL) {
    paintArm(box, put, rig.arms[0], a.armL, -1, metal, metalD, metalL, o.body);
    paintArm(box, put, rig.arms[1], a.armR, 1, metal, metalD, metalL, o.body);
  }
  // A third weapon has no hand, so it is drawn as a small gun on the head, right of `top`.
  if (rig.arms[2] && a.top) {
    const col = DMG_INFO[rig.arms[2].slice(1)] ? DMG_INFO[rig.arms[2].slice(1)].color : metalL;
    box(a.top[0] + 2, a.top[1], 4, 1, metalD);
    put(a.top[0] + 6, a.top[1], col);
  }
  /* Eyes last. They do the talking. */
  paintEyes(box, put, o, a, dark);
  if (o.hurt) {
    /* Cracks and a live spark. */
    if (a.chest) {
      put(a.chest[0] + 1, a.chest[1] + 1, '#05030a');
      put(a.chest[0] + 2, a.chest[1] + 2, '#05030a');
    }
    put(a.top ? a.top[0] + 2 : 11, a.top ? a.top[1] : 3, f ? '#ffe48a' : '#ff7a2e');
  }
  /* Dark outline so a robot reads on any floor. */
  // Every empty cell that touches a painted cell (up, down, left or right) becomes outline.
  const out = g.map(r => r.slice());
  const OUT = '#05030a';
  for (let y = 0; y < SPR; y++)
    for (let x = 0; x < SPR; x++) {
      if (g[y][x]) continue;
      if ((g[y - 1] && g[y - 1][x]) || (g[y + 1] && g[y + 1][x]) || g[y][x - 1] || g[y][x + 1])
        out[y][x] = OUT;
    }
  // Hit flash: flatten the whole sprite, outline included, to white.
  if (o.white)
    for (let y = 0; y < SPR; y++)
      for (let x = 0; x < SPR; x++) if (out[y][x]) out[y][x] = '#ffffff';
  return out;
}

// ---- Arms and eyes ----

/**
 * Paint one arm and its weapon, hanging from a shoulder joint. The weapon code comes from rigFrom
 * (robot-sprites.js): a class letter plus damage type, e.g. 'bKI'. The glow colour is the damage
 * type colour from DMG_INFO. Shapes by class letter: b ballistic is a barrel pointing down with a
 * muzzle flash cell; e energy and s special are an emitter with a glowing tip; l launcher is a
 * tube standing on the shoulder; m melee is a blade, a block for impact (IM) or a diagonal
 * slash (SL). With no weapon the arm is an empty socket.
 * @param {Function} box rectangle painter from paintRobot
 * @param {Function} put single cell painter from paintRobot
 * @param {string|undefined} w weapon code such as 'bKI' or 'mSL', or undefined for an empty hand
 * @param {number[]} at [x, y] shoulder joint cell, from the body's armL or armR
 * @param {number} side -1 for the left arm, 1 for the right arm (mirrors the shapes)
 * @param {string} metal mid metal colour
 * @param {string} metalD dark metal colour
 * @param {string} metalL light metal colour
 * @param {string} body body name; not used by this function
 */
function paintArm(box, put, w, at, side, metal, metalD, metalL, body) {
  const [x, y] = at;
  if (!w) {
    /* Empty socket */ put(x, y, metalD);
    put(x + side, y + 1, metalD);
    return;
  }
  const kind = w[0],
    dt = w.slice(1);
  const glow = DMG_INFO[dt] ? DMG_INFO[dt].color : '#fff';
  const ox = side < 0 ? x - 3 : x;
  if (kind === 'b') {
    /* Barrel pointing down-forward */
    put(x, y, metal);
    box(side < 0 ? x - 2 : x + 1, y + 1, 2, 1, metal);
    box(x + side * 2, y + 2, 1, 3, metalL);
    put(x + side * 2, y + 5, '#ffe48a');
  } else if (kind === 'e' || kind === 's') {
    /* Emitter with a hot tip */
    put(x, y, metal);
    put(x + side, y + 1, metal);
    box(side < 0 ? x - 2 : x + 1, y + 2, 2, 2, metalD);
    put(x + side * 2, y + 4, glow);
    put(x + side, y + 4, glow);
  } else if (kind === 'l') {
    /* Launcher tube on the shoulder */
    box(side < 0 ? x - 2 : x, y - 3, 3, 3, metalD);
    box(side < 0 ? x - 2 : x, y - 3, 3, 1, metalL);
    put(side < 0 ? x - 1 : x + 1, y - 2, glow);
    put(x, y, metal);
  } else if (kind === 'm') {
    put(x, y, metal);
    put(x + side, y + 1, metal);
    if (dt === 'IM') {
      box(side < 0 ? x - 3 : x + 1, y + 2, 3, 2, metalL);
      put(x + side, y + 4, metal);
    } else if (dt === 'SL') {
      put(x + side, y + 2, glow);
      put(x + side * 2, y + 3, glow);
      put(x + side * 2, y + 4, glow);
      put(x + side * 3, y + 5, glow);
    } else {
      put(x + side, y + 2, metalL);
      put(x + side, y + 3, metalL);
      put(x + side, y + 4, glow);
      put(x + side, y + 5, glow);
    }
  }
}

/**
 * Paint the eyes (and mouth) last so they sit on top of everything. First a black socket is
 * painted for the eye style, then the lit pixels for the mood: angry has pulled-in brows, sleep
 * is a half-closed slit, stun is crossed or dashed, civil and friend are a small smile shape, and
 * pain blanks half of the right eye. The 'grin' style adds a toothy mouth (white teeth when
 * angry); civil and friend moods add a smile instead.
 * @param {Function} box rectangle painter from paintRobot
 * @param {Function} put single cell painter from paintRobot
 * @param {object} o sprite spec (uses mood, eye, ec, look)
 * @param {object} a anchor points returned by the body function (uses eyes and mouth)
 * @param {string} dark dark body colour; not used by this function
 */
function paintEyes(box, put, o, a, dark) {
  if (!a.eyes) return;
  const look = o.look || 0;
  const [lx, ly] = [a.eyes[0] + look, a.eyes[1]];
  const gap = a.eyes[2];
  const rx = lx + gap;
  const mood = o.mood;
  const style = o.eye;
  const col =
    {
      hero: o.ec || '#ffffff',
      pain: '#ffb648',
      friend: '#7ee0c0',
      civil: '#7df0ff',
      sleep: '#c98a3c',
      angry: '#ff2a3c',
      stun: '#6fb6ff',
    }[mood] || '#fff';
  const socket = '#05030a';
  /* Socket */
  if (style === 'visor') {
    box(lx - 1, ly, gap + 4, 2, socket);
  } else if (style === 'mono') {
    box(lx + (gap >> 1) - 1, ly - 1, 4, 4, socket);
  } else {
    box(lx - 1, ly - 1, 4, 3, socket);
    box(rx - 1, ly - 1, 4, 3, socket);
  }
  const eye = (x, y) => {
    if (mood === 'sleep') {
      put(x, y + 1 - (style === 'mono' ? 1 : 0), col);
      put(x + 1, y + 1 - (style === 'mono' ? 1 : 0), col);
    } else if (mood === 'stun') {
      put(x, y, col);
      put(x + 1, y + 1, col);
      put(x + 1, y - 1, '#fff');
    } else if (mood === 'civil' || mood === 'friend') {
      put(x, y + 1, col);
      put(x + 1, y, col);
      put(x + 2, y + 1, col);
    } else {
      put(x, y, col);
      put(x + 1, y, col);
      put(x, y + 1, col);
      put(x + 1, y + 1, col);
      if (mood === 'hero') put(x + 1, y, '#05030a');
    }
  };
  if (style === 'visor') {
    if (mood === 'sleep') box(lx - 1, ly + 1, gap + 4, 1, col);
    else if (mood === 'stun') {
      for (let i = -1; i < gap + 3; i += 2) put(lx + i, ly, col);
    } else {
      box(lx - 1, ly, gap + 4, 1, col);
      if (mood === 'angry') {
        put(lx, ly + 1, col);
        put(rx + 1, ly + 1, col);
      }
    }
  } else if (style === 'mono') {
    const mx = lx + (gap >> 1);
    if (mood === 'sleep') {
      box(mx - 1, ly + 1, 4, 1, col);
    } else if (mood === 'stun') {
      put(mx - 1, ly - 1, col);
      put(mx + 2, ly - 1, col);
      put(mx, ly, col);
      put(mx + 1, ly + 1, col);
      put(mx - 1, ly + 2, col);
      put(mx + 2, ly + 2, col);
    } else if (mood === 'civil' || mood === 'friend') {
      box(mx, ly, 2, 2, col);
    } else {
      box(mx - 1, ly - 1, 4, 4, col);
      box(mx, ly, 2, 2, mood === 'angry' ? '#fff' : '#05030a');
    }
  } else {
    eye(lx, ly);
    eye(rx, ly);
    if (mood === 'angry') {
      /* Brows pull in */ put(lx - 1, ly - 2, socket);
      put(lx, ly - 2, socket);
      put(lx + 1, ly - 1, socket);
      put(rx + 2, ly - 2, socket);
      put(rx + 1, ly - 2, socket);
      put(rx, ly - 1, socket);
    }
    if (mood === 'pain') {
      put(rx, ly, socket);
      put(rx + 1, ly + 1, socket);
    }
  }
  if (style === 'grin' && a.mouth) {
    const [mx, my, mw] = a.mouth;
    box(mx, my, mw, 2, socket);
    for (let i = mx; i < mx + mw; i += 2) put(i, my, mood === 'angry' ? '#ffffff' : '#c9c6dc');
    if (mood === 'angry') for (let i = mx + 1; i < mx + mw; i += 2) put(i, my + 1, '#ffffff');
  } else if ((mood === 'civil' || mood === 'friend') && a.mouth) {
    const [mx, my, mw] = a.mouth;
    box(mx + 1, my + 1, mw - 2, 1, socket);
    put(mx, my, socket);
    put(mx + mw - 1, my, socket);
  }
}

// ---- Body shapes ----

/**
 * Table of body shapes, keyed by body name: hum (default humanoid), brute (broad shoulders),
 * tall, drone (round and hovering), box (cargo bot), skull (scavenged, mismatched plates), nurse
 * (white medic coat with a pink mark), bug (low crawler with no arms), hound (four-legged,
 * faces left), turret (static gun housing), tank (wide hull with yellow hazard chevrons) and
 * crown (the Landlord boss). Each entry is a function (box, put, m, d, dp, l, me, ml) that
 * paints the body and returns the anchor object described in the file header. The `me` and `ml`
 * arguments are the mid and light metal colours; the `dp` deep tone is only used by 'tank'.
 */
const BODIES = {
  hum(box, put, m, d, dp, l, me, ml) {
    box(5, 1, 6, 5, m);
    box(5, 1, 6, 1, l);
    box(6, 6, 4, 1, d);
    box(4, 7, 8, 4, m);
    box(4, 7, 8, 1, l);
    box(4, 10, 8, 1, d);
    return {
      eyes: [6, 3, 3],
      armL: [3, 7],
      armR: [12, 7],
      chest: [6, 8, 4, 2],
      shoulders: [2, 6, 11],
      core: [7, 9],
      top: [8, 1],
      mouth: [6, 5, 4],
    };
  },
  brute(box, put, m, d, dp, l, me, ml) {
    box(1, 5, 14, 3, m);
    box(1, 5, 14, 1, l);
    box(3, 8, 10, 3, m);
    box(4, 11, 8, 1, d);
    box(5, 2, 6, 4, d);
    box(5, 2, 6, 1, m);
    return {
      eyes: [6, 3, 3],
      armL: [1, 8],
      armR: [14, 8],
      chest: [5, 8, 6, 3],
      shoulders: [1, 3, 12],
      core: [7, 9],
      top: [8, 2],
      mouth: [6, 5, 4],
    };
  },
  tall(box, put, m, d, dp, l, me, ml) {
    box(6, 0, 4, 6, m);
    box(6, 0, 4, 1, l);
    box(7, 6, 2, 1, d);
    box(5, 7, 6, 4, m);
    box(5, 10, 6, 1, d);
    put(5, 7, l);
    put(10, 7, l);
    return {
      eyes: [6, 2, 2],
      armL: [4, 7],
      armR: [11, 7],
      chest: [6, 8, 4, 2],
      shoulders: [3, 6, 10],
      core: [8, 9],
      top: [8, 0],
      mouth: [7, 4, 2],
    };
  },
  drone(box, put, m, d, dp, l, me, ml) {
    box(4, 2, 8, 9, m);
    box(3, 3, 10, 7, m);
    box(5, 1, 6, 1, l);
    box(4, 2, 8, 1, l);
    box(5, 11, 6, 1, d);
    box(3, 9, 10, 1, d);
    return {
      eyes: [5, 4, 4],
      armL: [2, 6],
      armR: [13, 6],
      chest: null,
      shoulders: [1, 3, 12],
      core: [8, 8],
      top: [8, 1],
      mouth: [6, 7, 4],
    };
  },
  box(box, put, m, d, dp, l, me, ml) {
    box(2, 3, 12, 8, m);
    box(2, 3, 12, 1, l);
    box(2, 10, 12, 1, d);
    for (let i = 3; i < 13; i += 3) box(i, 8, 1, 2, d);
    box(4, 1, 8, 2, d);
    box(4, 1, 8, 1, m);
    return {
      eyes: [5, 4, 4],
      armL: [1, 6],
      armR: [14, 6],
      chest: [4, 7, 8, 3],
      shoulders: [1, 1, 12],
      core: [13, 9],
      top: [8, 1],
      mouth: [6, 7, 4],
    };
  },
  skull(box, put, m, d, dp, l, me, ml) {
    /* Patched together from different robots: mismatched plates. */
    box(4, 1, 8, 6, '#c9c6b0');
    box(4, 1, 8, 1, '#efeeda');
    box(11, 2, 2, 4, m);
    box(3, 3, 2, 3, d);
    box(5, 7, 6, 1, '#8c8a78');
    box(4, 8, 8, 3, d);
    box(4, 8, 3, 3, m);
    box(10, 9, 2, 2, me);
    put(7, 9, l);
    return {
      eyes: [5, 3, 4],
      armL: [3, 8],
      armR: [12, 8],
      chest: [8, 8, 3, 2],
      shoulders: [2, 6, 11],
      core: [6, 9],
      top: [8, 1],
      mouth: [6, 6, 4],
    };
  },
  nurse(box, put, m, d, dp, l, me, ml) {
    box(5, 1, 6, 5, m);
    box(4, 2, 8, 3, m);
    box(5, 1, 6, 1, l);
    box(4, 6, 8, 5, m);
    box(3, 8, 10, 3, m);
    box(5, 7, 6, 3, '#ffffff');
    put(8, 8, '#ff2e88');
    put(7, 8, '#ff2e88');
    put(8, 7, '#ff2e88');
    return {
      eyes: [5, 3, 4],
      armL: [2, 7],
      armR: [13, 7],
      chest: null,
      shoulders: null,
      core: null,
      top: [8, 1],
      mouth: [6, 5, 4],
    };
  },
  bug(box, put, m, d, dp, l, me, ml) {
    box(4, 7, 8, 5, m);
    box(5, 6, 6, 1, l);
    box(5, 12, 6, 1, d);
    put(3, 13, me);
    put(5, 13, me);
    put(10, 13, me);
    put(12, 13, me);
    put(2, 12, me);
    put(13, 12, me);
    put(5, 5, ml);
    put(4, 4, ml);
    put(10, 5, ml);
    put(11, 4, ml);
    return {
      eyes: [5, 8, 4],
      armL: null,
      armR: null,
      chest: null,
      shoulders: null,
      core: null,
      top: null,
      mouth: [6, 11, 4],
    };
  },
  hound(box, put, m, d, dp, l, me, ml) {
    box(5, 7, 9, 4, m);
    box(5, 7, 9, 1, l);
    box(5, 10, 9, 1, d);
    box(1, 3, 7, 5, m);
    box(1, 3, 7, 1, l);
    box(0, 6, 3, 2, d);
    put(2, 2, d);
    put(6, 2, d);
    put(14, 6, m);
    put(15, 5, l);
    return {
      eyes: [2, 4, 3],
      armL: [5, 8],
      armR: [13, 8],
      chest: [8, 8, 4, 2],
      shoulders: null,
      core: [11, 9],
      top: [4, 3],
      mouth: [1, 7, 4],
    };
  },
  turret(box, put, m, d, dp, l, me, ml) {
    box(4, 4, 8, 8, m);
    box(5, 3, 6, 1, l);
    box(4, 4, 8, 1, l);
    box(4, 11, 8, 1, d);
    box(6, 1, 4, 2, d);
    return {
      eyes: [5, 6, 4],
      armL: [3, 7],
      armR: [12, 7],
      chest: null,
      shoulders: [2, 2, 11],
      core: [8, 10],
      top: [8, 1],
      mouth: [6, 9, 4],
    };
  },
  tank(box, put, m, d, dp, l, me, ml) {
    box(1, 4, 14, 7, m);
    box(1, 4, 14, 1, l);
    box(1, 10, 14, 1, d);
    box(1, 11, 14, 1, dp);
    box(4, 1, 8, 3, d);
    box(4, 1, 8, 1, m);
    put(2, 6, '#f4ff3a');
    put(3, 7, '#f4ff3a');
    put(4, 8, '#f4ff3a');
    put(13, 6, '#f4ff3a');
    put(12, 7, '#f4ff3a');
    put(11, 8, '#f4ff3a');
    return {
      eyes: [5, 5, 4],
      armL: [0, 7],
      armR: [15, 7],
      chest: [6, 8, 4, 2],
      shoulders: [0, 2, 13],
      core: [8, 9],
      top: [8, 1],
      mouth: [6, 8, 4],
    };
  },
  crown(box, put, m, d, dp, l, me, ml) {
    /* A faceless executive column under a halo of blades. */
    put(2, 1, '#ffe48a');
    put(5, 0, '#ffe48a');
    put(8, 0, '#fff');
    put(10, 0, '#ffe48a');
    put(13, 1, '#ffe48a');
    box(3, 1, 10, 1, '#ffb648');
    box(4, 2, 8, 7, m);
    box(3, 3, 10, 5, m);
    box(4, 2, 8, 1, l);
    box(5, 9, 6, 3, d);
    box(2, 9, 12, 1, '#ffb648');
    return {
      eyes: [5, 4, 4],
      armL: [2, 8],
      armR: [13, 8],
      chest: [6, 10, 4, 2],
      shoulders: [1, 6, 12],
      core: [8, 11],
      top: null,
      mouth: [6, 7, 4],
    };
  },
};
