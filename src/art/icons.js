/**
 * Pixel icons for parts and map machines, plus canvas-to-URL helpers.
 *
 * ICONS holds the art as text grids. iconCanvas colours and outlines one into a canvas, and
 * partIcon / partIconHTML pick the right icon and colours for a Part. render/map.js draws these
 * for floor items and machines; the sheets (rig, bag, bench, gut, swap, machines) show them in
 * rows via partIconHTML.
 *
 * ---- Icon format ----
 * Each icon is an array of 12 strings of 12 characters (the painter pads short rows with
 * transparent cells and expects 12 rows). One character is one cell:
 *   '.'  transparent
 *   '#'  the base colour (for parts, the slot colour from SLOT_INFO)
 *   '+'  a dark shade of the base colour (x0.55), for shading and inner detail
 *   'o'  the accent colour: the damage-type colour for weapons, white for most machines, or a
 *        light shade of the base (x1.45) when no accent is given
 * A one-cell dark outline (#05030a) is added around every icon automatically, so do not draw it.
 * Cells are drawn 6 pixels wide, giving a 72x72 canvas that the map scales down.
 * To add an icon, add a key to ICONS: a part icon is named by partIconName, a machine icon by the
 * machine type (the `type` field of a map machine). Unknown names fall back to 'chip'.
 *
 * Works closely with: robot-sprites.js (shade, gridToCanvas), data/reference.js (SLOT_INFO,
 * DMG_INFO), render/map.js, and the ui/sheets files.
 */

// ---- Icon art ----

/**
 * Icon art, keyed by name. Part icons: power, legs, treads, wheels, hover, flight (drives, named
 * by ptype), armor, chip (every other system part and the fallback), ballistic, energy, launcher,
 * melee, special (weapons, named by wclass). Machine icons, named by machine type: terminal, fab,
 * repair, scrap, coolant, cap, lectern (the Root console in the final room) and lamp. See the
 * file header for the character legend. The 'special' icon is currently a copy of 'melee'.
 * @type {Object<string, string[]>}
 */
const ICONS = {
  power: [
    '............',
    '....####....',
    '...#++++#...',
    '...#+oo+#...',
    '...#+oo+#...',
    '...#++++#...',
    '...#+oo+#...',
    '...#+oo+#...',
    '...#++++#...',
    '...######...',
    '............',
    '............',
  ],
  legs: [
    '............',
    '...######...',
    '...######...',
    '...##..##...',
    '...##..##...',
    '...##..##...',
    '...++..++...',
    '...++..++...',
    '...##..##...',
    '..###..###..',
    '............',
    '............',
  ],
  treads: [
    '............',
    '............',
    '............',
    '..########..',
    '.#o+o+o+o+#.',
    '.#++++++++#.',
    '.#o+o+o+o+#.',
    '..########..',
    '............',
    '............',
    '............',
    '............',
  ],
  wheels: [
    '............',
    '............',
    '...######...',
    '...##..##...',
    '..####.####.',
    '.##++#.#++#.',
    '.#+oo#.#oo+#',
    '.##++#.#++#.',
    '..####.####.',
    '............',
    '............',
    '............',
  ],
  hover: [
    '............',
    '............',
    '...######...',
    '..#++++++#..',
    '.##########.',
    '............',
    '...oooooo...',
    '............',
    '....oooo....',
    '............',
    '............',
    '............',
  ],
  flight: [
    '............',
    '.####..####.',
    '...##..##...',
    '...######...',
    '....#++#....',
    '....#++#....',
    '.....oo.....',
    '.....oo.....',
    '............',
    '............',
    '............',
    '............',
  ],
  armor: [
    '............',
    '..########..',
    '..#++++++#..',
    '..#+####+#..',
    '..#+####+#..',
    '..#+####+#..',
    '...#+##+#...',
    '...#+##+#...',
    '....#++#....',
    '.....##.....',
    '............',
    '............',
  ],
  chip: [
    '............',
    '..#.#.#.#...',
    '.##########.',
    '..#++++++#..',
    '.##+oooo+##.',
    '..#+oooo+#..',
    '.##+oooo+##.',
    '..#++++++#..',
    '.##########.',
    '..#.#.#.#...',
    '............',
    '............',
  ],
  ballistic: [
    '............',
    '............',
    '.##########o',
    '.##########.',
    '.#+++++.....',
    '.###.##.....',
    '.###........',
    '.##.........',
    '.##.........',
    '............',
    '............',
    '............',
  ],
  energy: [
    '............',
    '............',
    '.....####.oo',
    '.#########oo',
    '.#++++####.o',
    '.###.##.....',
    '.###........',
    '.##.........',
    '............',
    '............',
    '............',
    '............',
  ],
  launcher: [
    '............',
    '...#######..',
    '..#+++++++#o',
    '..#+++++++#o',
    '..#+++++++#o',
    '...#######..',
    '....##.##...',
    '....##......',
    '............',
    '............',
    '............',
    '............',
  ],
  melee: [
    '..........o.',
    '.........oo.',
    '........oo..',
    '.......oo...',
    '......oo....',
    '.....oo.....',
    '..#.oo......',
    '...##.......',
    '...##.......',
    '..#..#......',
    '............',
    '............',
  ],
  special: [
    '..........o.',
    '.........oo.',
    '........oo..',
    '.......oo...',
    '......oo....',
    '.....oo.....',
    '..#.oo......',
    '...##.......',
    '...##.......',
    '..#..#......',
    '............',
    '............',
  ],
  terminal: [
    '############',
    '#++++++++++#',
    '#+oo.ooo.o+#',
    '#+.ooo.oo.+#',
    '#+oo.oo.oo+#',
    '#++++++++++#',
    '############',
    '....####....',
    '..########..',
    '.#+#+#+#+#+.',
    '.#+#+#+#+#+.',
    '............',
  ],
  fab: [
    '############',
    '#..........#',
    '#.##++++##.#',
    '#....##....#',
    '#....oo....#',
    '#...#oo#...#',
    '#..######..#',
    '#.########.#',
    '############',
    '#+#+#+#+#+##',
    '############',
    '............',
  ],
  repair: [
    '............',
    '....####....',
    '....#oo#....',
    '....#oo#....',
    '.####oo####.',
    '.#oooooooo#.',
    '.#oooooooo#.',
    '.####oo####.',
    '....#oo#....',
    '....#oo#....',
    '....####....',
    '............',
  ],
  scrap: [
    '............',
    '.#........#.',
    '.##########.',
    '.#++++++++#.',
    '.#+#.#.#.+#.',
    '.#+#.#.#.+#.',
    '.#+#.#.#.+#.',
    '.#+#.#.#.+#.',
    '.#++++++++#.',
    '..########..',
    '...o....o...',
    '............',
  ],
  coolant: [
    '.....#......',
    '....###.....',
    '...##o##....',
    '..##ooo##...',
    '..#ooooo#...',
    '..#oo+oo#...',
    '..#o+++o#...',
    '...#ooo#....',
    '....###.....',
    '............',
    '#+#+#+#+#+#+',
    '############',
  ],
  cap: [
    '...######...',
    '..#oooooo#..',
    '..#o####o#..',
    '..#o#oo#o#..',
    '..#o#oo#o#..',
    '..#o#oo#o#..',
    '..#o#..#o#..',
    '..#o#oo#o#..',
    '..#o####o#..',
    '..#oooooo#..',
    '...######...',
    '............',
  ],
  lectern: [
    '############',
    '#++++++++++#',
    '#+oo.oooo.+#',
    '#+o.oo.ooo+#',
    '#+oooo.oo.+#',
    '#++++++++++#',
    '############',
    '.....##.....',
    '.##########.',
    '.#+#+#+#+#+.',
    '############',
    '............',
  ],
  lamp: [
    '...######...',
    '..#oooooo#..',
    '.#oooooooo#.',
    '.##########.',
    '.....##.....',
    '.....##.....',
    '.....##.....',
    '.....##.....',
    '....####....',
    '..########..',
    '............',
    '............',
  ],
};

// ---- Icon rendering ----

/**
 * Cache of icon canvases keyed by name + base colour + accent colour. It is never cleared, which
 * is fine because the number of combinations is small.
 * @type {Map<string, HTMLCanvasElement>}
 */
const ICON_CACHE = new Map();

/**
 * Build (or fetch from cache) the canvas for an icon in the given colours.
 * @param {string} name key of ICONS; unknown names use 'chip'
 * @param {string} col base colour '#rrggbb' (the '#' cells; '+' is derived from it)
 * @param {string} [acc] accent colour for the 'o' cells; defaults to a light shade of col
 * @returns {HTMLCanvasElement} a 72x72 canvas, shared with the cache, so do not draw on it
 */
function iconCanvas(name, col, acc) {
  const k = name + col + (acc || '');
  let cv = ICON_CACHE.get(k);
  if (cv) return cv;
  const art = ICONS[name] || ICONS.chip;
  const lite = shade(col, 1.45),
    dark = shade(col, 0.55);
  const grid = art.map(r =>
    r.split('').map(ch => (ch === '#' ? col : ch === '+' ? dark : ch === 'o' ? acc || lite : null))
  );
  /* Pad to square. */
  const n = 12;
  for (const r of grid) while (r.length < n) r.push(null);
  /* Outline */
  const out = grid.map(r => r.slice());
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (grid[y][x]) continue;
      if (
        (grid[y - 1] && grid[y - 1][x]) ||
        (grid[y + 1] && grid[y + 1][x]) ||
        grid[y][x - 1] ||
        grid[y][x + 1]
      )
        out[y][x] = '#05030a';
    }
  cv = gridToCanvas(out, 6);
  ICON_CACHE.set(k, cv);
  return cv;
}

// ---- Part icons ----

/**
 * Choose the ICONS key for a part: power parts use 'power', drives use their drive type, weapons
 * use their weapon class, and any other part is 'armor' if it has an armor value, else 'chip'.
 * @param {Part|PartDef} p the part or its definition
 * @returns {string} key of ICONS
 */
function partIconName(p) {
  if (p.kind === 'power') return 'power';
  if (p.kind === 'drive') return p.ptype;
  if (p.kind === 'weapon') return p.wclass;
  return p.armor ? 'armor' : 'chip';
}

/**
 * Canvas icon for a part, coloured by its slot (SLOT_INFO) with weapons accented in the colour of
 * their damage type (DMG_INFO). Other parts get a white accent.
 * @param {Part|PartDef} p the part or its definition
 * @returns {HTMLCanvasElement} cached icon canvas
 */
function partIcon(p) {
  return iconCanvas(
    partIconName(p),
    KIND_INFO[p.kind].color,
    p.dt ? DMG_INFO[p.dt].color : '#ffffff'
  );
}

/**
 * HTML for a part icon as an inline image, for use in list rows.
 * @param {Part|PartDef} p the part or its definition
 * @param {number} size width and height in CSS pixels
 * @returns {string} an <img> tag string
 */
function partIconHTML(p, size) {
  return `<img class="pix" src="${canvasURL(partIcon(p))}" width="${size}" height="${size}" alt="">`;
}

// ---- Canvas to URL ----

/**
 * Convert a canvas to a data: URL, remembered on the canvas as `_u` so the encode happens once.
 * Safe only for the cached sprite and icon canvases, which are never redrawn.
 * @param {HTMLCanvasElement} cv the canvas
 * @returns {string} PNG data URL
 */
function canvasURL(cv) {
  if (!cv._u) cv._u = cv.toDataURL();
  return cv._u;
}
