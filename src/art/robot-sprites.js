/**
 * Robot sprite pipeline, part 1: which look a robot gets and how it is turned into a canvas.
 *
 * Every robot (the player, enemies, NPCs, portraits) is drawn from a "sprite spec": a plain object
 * {body, eye, c, ec, mood, rig, immobile, look, frame, hurt, white}. This file builds specs from
 * live bots (botSpec) or from robot definitions (kindSpec), caches the finished canvases
 * (spriteCanvas) and converts pixel grids to canvases (gridToCanvas, also used by icons.js).
 * The actual pixel painting lives in robot-paint.js (paintRobot, BODIES).
 *
 * Entry points: botSprite (map and sheets), specURL / portraitHTML (portraits in the DOM),
 * kindSpec (portrait of a robot type with no live bot), rigFrom (summarise attached parts).
 *
 * Works closely with: robot-paint.js (paintRobot, SPR), icons.js (shade, canvasURL), render/map.js
 * (drawBot, drawMachine), ui/screens/creator.js (player body and eye choice, G.body, G.eyeStyle,
 * G.color).
 *
 * Rules: the cache key in spriteKey must list every spec field that paintRobot reads, or two
 * different looks will share one canvas. Robot ids in BOT_ART are the same ids as in BOTS
 * (data/robots.js); some are legacy names (see the BOT_ART comment).
 */

// ---- Look tables ----

/** Sprite grid size in cells. Every robot is a SPR x SPR (16x16) grid of colour strings or null. */
const SPR = 16;

/**
 * Look of each robot type, keyed by robot id (the keys of BOTS). Fields:
 * - body: name of a body shape, a key of BODIES in robot-paint.js (hum, brute, tall, drone, box,
 *   skull, nurse, bug, hound, turret, tank, crown).
 * - eye: eye style: 'twin' (two eyes), 'mono' (one big eye), 'visor' (one bar), 'grin' (eyes plus
 *   a toothy mouth).
 * Optional per-entry overrides `c` (body colour) and `ec` (eye colour) are honoured by botSpec,
 * but no entry sets them: the body colour normally comes from the robot definition (BotDef.c).
 * Legacy ids: bail* are cops, lien is a tick, docket is a snitch drone, magistrate is the Landlord.
 * A robot id missing here falls back to the 'hum' body with 'twin' eyes.
 */
const BOT_ART = {
  chop: { body: 'skull', eye: 'grin' },
  docket: { body: 'drone', eye: 'mono' },
  porter: { body: 'box', eye: 'twin' },
  collect: { body: 'box', eye: 'grin' },
  house: { body: 'nurse', eye: 'twin' },
  lien: { body: 'bug', eye: 'twin' },
  bail1: { body: 'hum', eye: 'visor' },
  serv1: { body: 'hound', eye: 'twin' },
  sentry1: { body: 'turret', eye: 'mono' },
  bail2: { body: 'hum', eye: 'visor' },
  serv2: { body: 'hound', eye: 'visor' },
  repo1: { body: 'brute', eye: 'grin' },
  burn: { body: 'brute', eye: 'mono' },
  aud1: { body: 'tall', eye: 'mono' },
  bail3: { body: 'brute', eye: 'visor' },
  sentry2: { body: 'turret', eye: 'visor' },
  feral1: { body: 'skull', eye: 'grin' },
  feral2: { body: 'skull', eye: 'mono' },
  repo2: { body: 'brute', eye: 'grin' },
  aud2: { body: 'tall', eye: 'visor' },
  esch: { body: 'tank', eye: 'visor' },
  arb1: { body: 'tall', eye: 'visor' },
  guard: { body: 'hum', eye: 'twin' },
  arb2: { body: 'tall', eye: 'mono' },
  tipstaff: { body: 'hound', eye: 'mono' },
  execu: { body: 'tank', eye: 'grin' },
  magistrate: { body: 'crown', eye: 'mono' },
  retainer: { body: 'drone', eye: 'twin' },
};

// ---- Colour and part helpers ----

/**
 * Multiply each RGB channel of a colour by a factor, clamped to 0-255. Used to derive the dark and
 * light tones of a sprite from its one base colour. Also used by icons.js.
 * @param {string} hex colour in '#rrggbb' form (no shorthand, no alpha)
 * @param {number} f brightness factor; below 1 darkens, above 1 lightens
 * @returns {string} the new colour as '#rrggbb'
 */
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const ch = v => Math.max(0, Math.min(255, Math.round(v * f)));
  return (
    '#' +
    [(n >> 16) & 255, (n >> 8) & 255, n & 255]
      .map(v => ch(v).toString(16).padStart(2, '0'))
      .join('')
  );
}

/**
 * Summarise the attached parts of a robot into the few facts the sprite shows. Works on live parts
 * and on part definitions alike, as long as they carry slot, ptype, sup, wclass, dt, armor and the
 * scan/sight/hack fields.
 * - drive: the drive type ('legs', 'treads', 'wheels', 'hover', 'flight') whose parts have the
 *   most total support (sup, with a +100 per-part bonus so the number of parts counts first);
 *   'none' if there is no drive part.
 * - count: how many drive parts of that type (more legs or wheels draw extra limbs).
 * - arms: up to three weapon codes: a class letter plus the damage type, e.g. 'bKI' (b ballistic,
 *   e energy, l launcher, s special), or 'm' plus the damage type for melee, e.g. 'mSL'. The
 *   first two are drawn in the left and right hands, the third on the head mount.
 * - armor: number of armor parts, capped at 2 (1 adds a chest plate, 2 adds shoulder plates).
 * - antenna: true if any part scans, sees or hacks (draws an aerial).
 * - shield: true if any part has a shield. Nothing reads it yet.
 * @param {Part[]|PartDef[]} parts attached parts or definitions
 * @returns {{drive: string, count: number, arms: string[], armor: number, antenna: boolean,
 *   shield: boolean}}
 */
function rigFrom(parts) {
  const drives = {};
  const arms = [];
  let armor = 0,
    antenna = false,
    shield = false;
  for (const p of parts) {
    if (p.kind === 'drive') drives[p.ptype] = (drives[p.ptype] || 0) + (p.sup || 1) + 100;
    else if (p.kind === 'weapon') arms.push(p.wclass === 'melee' ? 'm' + p.dt : p.wclass[0] + p.dt);
    else if (p.armor) armor++;
    else if (p.scan || p.sight || p.hack) antenna = true;
    else if (p.shield) shield = true;
  }
  let drive = 'none',
    count = 0,
    top = -1;
  for (const k in drives)
    if (drives[k] > top) {
      top = drives[k];
      drive = k;
      count = parts.filter(q => q.ptype === k).length;
    }
  return { drive, count, arms: arms.slice(0, 3), armor: Math.min(armor, 2), antenna, shield };
}

// ---- Choosing a robot's look ----

/**
 * Pick the body shape and eye style for a robot. The player uses the choices made in the creator
 * (G.body, G.eyeStyle). Anyone else uses BOT_ART by robot id, or an `artOverride` field on the bot
 * if one is set (nothing in the current code sets it).
 * @param {Bot} b the robot to draw
 * @returns {{body: string, eye: string, c?: string, ec?: string}} art entry; see BOT_ART
 */
function botArt(b) {
  if (b.isP) return { body: G.body || 'hum', eye: G.eyeStyle || 'twin' };
  return b.artOverride || BOT_ART[b.kind] || { body: 'hum', eye: 'twin' };
}

/**
 * Decide the facial expression of a robot from its state. The first matching rule wins, so order
 * matters: the player is 'hero' (or 'pain' under 30% core); offline robots show 'stun'; allies
 * 'friend'; calm civilians 'civil'; dormant robots 'sleep'; alerted, angry or hunting robots
 * 'angry'; anyone else (unaware) looks asleep. paintEyes turns the mood into pixels.
 * @param {Bot} b the robot to draw
 * @returns {string} one of 'hero', 'pain', 'stun', 'friend', 'civil', 'sleep', 'angry'
 */
function botMood(b) {
  if (b.isP) return b.core < b.coreMax * 0.3 ? 'pain' : 'hero';
  if (b.stun > 0 || b.disabled) return 'stun';
  if (b.fac === 'ally') return 'friend';
  if (b.fac === 'civil' && !b.ang) return 'civil';
  if (b.dormant) return 'sleep';
  if (b.aware > 0 || b.ang || b.hunter) return 'angry';
  return 'sleep';
}

// ---- Sprite cache and canvases ----

/**
 * Cache of finished sprite canvases, keyed by spriteKey. Each canvas is 96x96 pixels. The whole
 * cache is dropped when it passes 600 entries (see spriteCanvas), which is cheap because sprites
 * are quick to repaint.
 * @type {Map<string, HTMLCanvasElement>}
 */
const SPRITES = new Map();

/**
 * Build the cache key for a sprite spec. It lists every field paintRobot reads, so keep the two
 * in step: add a new painted field here too, or different looks will collide in the cache.
 * @param {object} o sprite spec (see botSpec)
 * @returns {string} key such as 'hum|twin|#ff00ff|...'
 */
function spriteKey(o) {
  return [
    o.body,
    o.eye,
    o.c,
    o.ec || '',
    o.mood,
    o.look || 0,
    o.frame || 0,
    o.white ? 1 : 0,
    o.hurt ? 1 : 0,
    o.rig.drive,
    o.rig.count,
    o.rig.arms.join('.'),
    o.rig.armor,
    o.rig.antenna ? 1 : 0,
    o.immobile ? 1 : 0,
  ].join('|');
}

/**
 * Get the canvas for a sprite spec, painting and caching it on first use.
 * @param {object} o sprite spec; needs body, eye, c, mood and rig, the rest is optional
 * @returns {HTMLCanvasElement} a 96x96 canvas (16 cells of 6 pixels), shared with the cache, so
 *   callers must not draw on it
 */
function spriteCanvas(o) {
  const k = spriteKey(o);
  let cv = SPRITES.get(k);
  if (cv) return cv;
  if (SPRITES.size > 600) SPRITES.clear();
  const grid = paintRobot(o);
  cv = gridToCanvas(grid, 6);
  SPRITES.set(k, cv);
  return cv;
}

/**
 * Render a square colour grid to a new canvas, one filled square per non-null cell.
 * @param {Array<Array<string|null>>} grid rows of CSS colours; null cells stay transparent
 * @param {number} cell size of one grid cell in canvas pixels
 * @returns {HTMLCanvasElement} a canvas of grid.length * cell pixels on each side
 */
function gridToCanvas(grid, cell) {
  const size = grid.length * cell;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const c = cv.getContext('2d');
  for (let y = 0; y < grid.length; y++)
    for (let x = 0; x < grid.length; x++) {
      if (grid[y][x]) {
        c.fillStyle = grid[y][x];
        c.fillRect(x * cell, y * cell, cell, cell);
      }
    }
  return cv;
}

// ---- Building specs from robots ----

/**
 * Turn a live robot into a sprite spec: look, colour, mood, attached-part summary and animation
 * state. Called once per robot per frame by botSprite, so keep it cheap.
 * @param {Bot} b the robot to draw
 * @param {{look?: number, frame?: number}|null} d the renderer's per-robot display record
 *   (V.disp[b.id]): look is -1 or 1 for which way it last stepped, frame is the 0/1 walk frame
 * @returns {object} sprite spec; `hurt` is true under 35% core and shows cracks and sparks
 */
function botSpec(b, d) {
  const art = botArt(b);
  return {
    body: art.body,
    eye: art.eye,
    c: b.isP ? G.color : art.c || b.c,
    ec: b.isP ? null : art.ec,
    mood: botMood(b),
    rig: rigFrom(b.parts),
    immobile: !!b.immobile,
    look: d && d.look ? d.look : 0,
    frame: d && d.frame ? d.frame : 0,
    hurt: b.core < b.coreMax * 0.35,
  };
}

/**
 * Get the canvas to draw for a live robot.
 * @param {Bot} b the robot to draw
 * @param {object|null} d display record, see botSpec
 * @param {boolean} white true for the one-frame white silhouette shown when the robot is hit
 * @returns {HTMLCanvasElement} cached 96x96 sprite canvas
 */
function botSprite(b, d, white) {
  const s = botSpec(b, d);
  s.white = !!white;
  return spriteCanvas(s);
}

/**
 * Portrait as an image URL, for sheets and the creator.
 * @param {object} spec sprite spec (see botSpec and kindSpec)
 * @returns {string} a data: URL of the sprite
 */
function specURL(spec) {
  return canvasURL(spriteCanvas(spec));
}

/**
 * Sprite spec for a robot type with no live bot, used for portraits in the DATA tab, the title
 * screen, the walkthrough and the Landlord intro. The mood is 'civil' for civilians and allies
 * and 'angry' for everyone else; the rig is built from the type's starting parts.
 * @param {string} kind robot id (a key of BOTS)
 * @returns {object} sprite spec for specURL or spriteCanvas
 */
function kindSpec(kind) {
  const def = BOTS[kind],
    art = BOT_ART[kind] || { body: 'hum', eye: 'twin' };
  return {
    body: art.body,
    eye: art.eye,
    c: def.c,
    mood: def.fac === 'civil' || def.fac === 'ally' ? 'civil' : 'angry',
    rig: rigFrom(def.parts.map(id => PART_DEFS[id])),
    immobile: !!def.immobile,
  };
}

// ---- Portraits ----

/**
 * HTML for a pixel-art portrait image. The `pix` class turns off image smoothing in the CSS.
 * @param {string} url image URL, usually from specURL or canvasURL
 * @param {number} size width and height in CSS pixels
 * @param {string} [label] alt text
 * @returns {string} an <img> tag string
 */
function portraitHTML(url, size, label) {
  return `<img class="pix" src="${url}" width="${size}" height="${size}" alt="${label || ''}">`;
}
