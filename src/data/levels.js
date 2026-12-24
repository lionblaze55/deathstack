/**
 * The eight levels of the tower ("strata" in the code, `depth` in G.depth), from the Sump up to
 * the Root.
 *
 * Responsible for: STRATA, the per-level recipe for map generation and population. The array
 * index is the level number: STRATA[0] is L-01 (`G.depth` 0) and STRATA[7] is L-08.
 * Read by: engine/mapgen.js (buildLevel and the generators, using gen, rooms, rmin, rmax, loops,
 * doors, rubble, conduit, glass, split), engine/populate.js (squads, civ, civType, items,
 * scrap, terms, caps, turrets), render/view.js (palette) and the UI (name, code, flavor).
 * Works closely with: data/robots.js (SQUADS and HUNT_SQUADS are indexed by the same level
 * numbers), data/story.js (DOCS and ENCOUNTERS name a level in their `s` field), and
 * ui/saves/validate.js (a saved depth must be a valid index into STRATA).
 *
 * Rules before editing:
 * - The array order is the climb order, and saves store only the index. Inserting or removing a
 *   level changes the meaning of every saved depth and breaks old saves.
 * - The last entry must be the only one with gen 'final'. Its layout, boss, console and desk lamp
 *   sit at fixed coordinates in mapgen.js and populate.js.
 * - Several things are keyed by level index outside this table: SQUADS and HUNT_SQUADS ranges,
 *   `s` in DOCS and ENCOUNTERS, trap kinds (only 2 kinds before level index 2), the turret type
 *   (sentry2 from index 4) and part tiers (floor loot uses tier depth + 1). Check them when you
 *   add or reorder a level.
 * - Unknown keys are ignored; missing optional keys use the defaults in the field list.
 */

/**
 * One recipe per level. Fields (counts are per level; "tiles" are map cells; the map is 64 x 64):
 * Identity
 *  - name, code: shown in the HUD, level screens and save slots. code looks like "L-03".
 *  - flavor: one or two sentences shown on the upgrade screen on arrival.
 * Layout (read by mapgen.js)
 *  - gen: which generator builds the map. `rooms` scatters rectangular rooms and joins them with
 *    corridors. `halls` splits the map into big halls. `caves` grows organic caves and ignores
 *    rooms, loops, doors, split and glass. `final` builds the fixed Root layout.
 *  - rooms: how many rooms to try to place (`rooms` generator). rmin, rmax: smallest and largest
 *    room side in tiles.
 *  - loops: extra corridors that join random rooms, giving alternate routes. Default 2.
 *  - wide: chance (0 to 1) that a corridor is two tiles wide. Default 0.12. Not set on any level.
 *  - doors: chance (0 to 1) that a one-tile gap in a room edge gets a door.
 *  - rubble: fraction (0 to 1) of floor tiles turned into rubble, which is walkable.
 *  - conduit: fraction of floor tiles turned into conduit floor (walkable decoration). Default 0.
 *  - split: `halls` only. The map is divided recursively up to split + 2 levels deep, so there
 *    are at most 2^(split+2) halls (fewer when a piece is too small to divide). Lower means
 *    fewer, bigger halls.
 *  - glass: `halls` only. Chance (0 to 1) that a wall tile with floor on both sides becomes a
 *    glass window; hall pillars use double this chance.
 * Population (read by populate.js)
 *  - squads: how many squads to draw from SQUADS. Scaled by difficulty squadMul and density
 *    mul, with a minimum of 2.
 *  - civ: number of civilian robots (one each, drawn from civType or the default civilian mix).
 *  - civType: robot id used for most civilians on this level (two thirds of the pool).
 *  - turrets: number of turrets on room edges. Default 1 on level 0 and 2 elsewhere.
 *  - items: parts lying on the floor, plus a few extra near the start. scrap: piles of scrap.
 *  - terms: number of Public Terminals. Each holds up to two data shards for this level, so
 *    shards with `s` equal to this level need at most 2 * terms to all be placed.
 *  - caps: number of Plasma Tank machines (cap machines in code). Default 2 + (depth >> 1).
 * Look (read by view.js)
 *  - wall, floor, accent, sign: hex colors of walls, floor, highlights and wall neon signs. Used
 *    only when the player's map skin is the default `neon`; other skins use their own palette.
 * Not set here but fixed in populate.js: up to 1 locked vault (up to 2 from level index 4), a
 * Fabricator (85% chance, none under the Fabs Offline hard term), a Repair Bay, a Coolant Vent
 * and a Recycling Unit (80% chance).
 */
const STRATA = [
  {
    name: 'The Sump',
    code: 'L-01',
    gen: 'rooms',
    rooms: 18,
    rmin: 4,
    rmax: 9,
    loops: 4,
    doors: 0.45,
    rubble: 0.05,
    squads: 4,
    civ: 4,
    items: 11,
    scrap: 9,
    terms: 3,
    wall: '#2fbf8f',
    floor: '#123a33',
    accent: '#8bff5a',
    sign: '#ff2e88',
    flavor:
      'Everything the city throws away ends up here, and that includes you. The rain is warm and tastes like batteries.',
  },
  {
    name: 'Night Market',
    code: 'L-02',
    gen: 'halls',
    split: 5,
    glass: 0.16,
    doors: 0.8,
    rubble: 0.01,
    squads: 5,
    civ: 5,
    items: 11,
    scrap: 8,
    terms: 4,
    wall: '#b44dff',
    floor: '#2a1440',
    accent: '#ff2e88',
    sign: '#27e6ff',
    flavor: 'Stolen eyes, bootleg firmware and hot soup, all sold under the same flickering sign.',
  },
  {
    name: 'Chop Line',
    code: 'L-03',
    gen: 'rooms',
    rooms: 15,
    rmin: 6,
    rmax: 13,
    loops: 6,
    doors: 0.25,
    rubble: 0.04,
    conduit: 0.08,
    caps: 8,
    squads: 6,
    civ: 5,
    items: 12,
    scrap: 10,
    terms: 3,
    wall: '#ff7a2e',
    floor: '#3a1c10',
    accent: '#ffc53a',
    sign: '#27e6ff',
    flavor: 'Where the Stack rebuilds itself, one repossessed part at a time.',
  },
  {
    name: 'Drowned Blocks',
    code: 'L-04',
    gen: 'caves',
    squads: 8,
    civ: 2,
    items: 12,
    scrap: 12,
    terms: 2,
    wall: '#2a9dc9',
    floor: '#0e2c3d',
    accent: '#7df0ff',
    sign: '#b44dff',
    flavor: 'An old district the flood took. No network, no leases and no one to answer to.',
  },
  {
    name: 'Underwriting',
    code: 'L-05',
    gen: 'rooms',
    rooms: 26,
    rmin: 3,
    rmax: 7,
    loops: 8,
    doors: 0.8,
    rubble: 0,
    turrets: 7,
    squads: 8,
    civ: 5,
    items: 12,
    scrap: 9,
    terms: 5,
    wall: '#4d7dff',
    floor: '#121f4a',
    accent: '#9fd0ff',
    sign: '#f4ff3a',
    flavor: 'Rows of quiet rooms calculating what you are worth and how long you have.',
  },
  {
    name: 'The Terraces',
    code: 'L-06',
    gen: 'halls',
    split: 4,
    glass: 0.1,
    doors: 0.9,
    rubble: 0,
    squads: 7,
    civ: 9,
    civType: 'house',
    items: 13,
    scrap: 9,
    terms: 3,
    wall: '#ff6fb5',
    floor: '#3a1630',
    accent: '#ffd29a',
    sign: '#7df0ff',
    flavor: 'Real plants and fake sunlight. The people who live here have never seen a repo crew.',
  },
  {
    name: 'Compliance',
    code: 'L-07',
    gen: 'halls',
    split: 3,
    glass: 0.05,
    doors: 0.6,
    rubble: 0.01,
    turrets: 4,
    squads: 9,
    civ: 3,
    items: 13,
    scrap: 10,
    terms: 4,
    wall: '#ff3b5c',
    floor: '#300f1e',
    accent: '#ff9aa8',
    sign: '#f4ff3a',
    flavor: 'The tower that decides who gets to keep their hands.',
  },
  {
    name: 'Root',
    code: 'L-08',
    gen: 'final',
    squads: 5,
    civ: 0,
    items: 8,
    scrap: 8,
    terms: 2,
    wall: '#e8f6ff',
    floor: '#1a2238',
    accent: '#27e6ff',
    sign: '#ff2e88',
    flavor: 'One console. One desk lamp. One process that has never been stopped.',
  },
];
