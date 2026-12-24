/**
 * Display tables for the four part vocabularies: body slots, kinds, damage types and drive types.
 *
 * Responsible for: the names, colors and short text the UI shows for them, plus the numbers
 * that feed the rules (SLOT_INFO.hit and hitYou, DRIVE_INFO.evade). The keys themselves (`power`, `KI`, `treads`...)
 * are used all over the engine as ids, so they are effectively fixed.
 * Read by: src/ui (sheets, HUD, dial, targeting), src/art/icons.js and robot-paint.js,
 * src/engine/stats.js (DRIVE_INFO) and src/engine/combat.js (DMG_INFO colors).
 * Works closely with: data/parts.js, which uses these keys in `slot`, `kind`, `dt` and `ptype`.
 *
 * Rules before editing:
 * - First file in the build order, and there are no modules: every other data file and engine
 *   file sees these consts as globals.
 * - Adding a new slot, kind, damage type or drive type is NOT just a new row here. The engine switches
 *   on these keys (see docs/Adding-content.md). Changing only the text or color fields is safe.
 * - Keys are saved inside parts in run saves (`slot`, `kind`, `dt`, `ptype`), and save validation compares
 *   them to PART_DEFS, so never rename a key.
 */

/**
 * The four body slots, keyed by the slot id stored in `part.slot`. A slot is a place on the body:
 * it decides where a part goes, what it competes with for room, and how often it gets hit.
 * What a part does is its kind, see KIND_INFO. Fields per slot:
 *  - name: full label in capitals, used for section headers.
 *  - short: label for the HUD strip.
 *  - color: hex color for slot headers.
 *  - hit: how likely a hit on another robot lands on this slot, relative to the other slots that
 *    have parts in them. The core sits in the torso, so the torso can always be hit.
 *  - hitYou: the same for the player, whose core is a little better protected.
 *  - text: one line for the upgrade screen and the manual.
 * The slot ids also key `player.slots` (how many parts each slot holds, see CHASSIS.slots in
 * run-setup.js). Screens list slots in the order written here.
 */
const SLOT_INFO = {
  head: {
    name: 'HEAD',
    short: 'HEAD',
    color: '#c9a2ff',
    hit: 10,
    hitYou: 12,
    text: 'Scopes, scanners and hacking decks.',
  },
  torso: {
    name: 'TORSO',
    short: 'TORSO',
    color: '#e8b64c',
    hit: 75,
    hitYou: 30,
    text: 'Power, cooling, storage and plating. Your core is in here.',
  },
  arms: {
    name: 'ARMS',
    short: 'ARMS',
    color: '#e5714f',
    hit: 20,
    hitYou: 26,
    text: 'Weapons, and the gear that helps you use them.',
  },
  legs: {
    name: 'LEGS',
    short: 'LEGS',
    color: '#6fc3b2',
    hit: 20,
    hitYou: 22,
    text: 'Drives, dodging and quiet feet.',
  },
};

/**
 * What a part does, keyed by the id stored in `part.kind`. Each row helper in parts.js sets it.
 *  - name: label shown next to the slot on part cards.
 *  - glyph: one character for a floor part of this kind on the movement dial (helm).
 *  - color: hex color of the part's name and icon.
 * Power makes energy, a drive moves you, a weapon attacks and gear is everything else.
 */
const KIND_INFO = {
  power: { name: 'Power', glyph: '%', color: '#e8b64c' },
  drive: { name: 'Drive', glyph: '=', color: '#6fc3b2' },
  gear: { name: 'Gear', glyph: '&', color: '#9fb2d9' },
  weapon: { name: 'Weapon', glyph: '}', color: '#e5714f' },
};

/**
 * The seven damage types, keyed by the code stored in `part.dt` (weapons) and used as the key of
 * armor resistances (`part.res`).
 *  - name: full name shown on part sheets and the DATA tab.
 *  - color: hex color for damage numbers, slash effects and the weapon chips in the fire bar.
 *  - note: one-line description shown on the part sheet. Display text only: the real behavior
 *    lives in src/engine/combat.js (damageBot): KI/SL can sever parts on a critical hit, TH adds
 *    heat to the target, EM halves damage to parts and boosts damage to the core, EX lands as
 *    three chunks, IM knocks back, PI biases hits toward the core. Edit both when you change one.
 * KI, TH, EM and EX are used by ranged weapons. IM, SL and PI are the melee types.
 */
const DMG_INFO = {
  KI: { name: 'Kinetic', color: '#e6dcc0', note: 'Critical hits sever parts clean off the frame.' },
  TH: {
    name: 'Thermal',
    color: '#ff8a3c',
    note: 'Adds heat to the target. Overheated robots lock up.',
  },
  EM: {
    name: 'Electromagnetic',
    color: '#6fb6ff',
    note: 'Weak against parts, strong against the core. Corrupts and stuns.',
  },
  EX: {
    name: 'Explosive',
    color: '#ffc04d',
    note: 'Splits into fragments. Cracks walls and destroys floor items.',
  },
  IM: { name: 'Impact', color: '#c9b4ff', note: 'Melee. Knocks targets back and can stun them.' },
  SL: { name: 'Slashing', color: '#ff6d7e', note: 'Melee. High chance to sever a part.' },
  PI: {
    name: 'Piercing',
    color: '#7ee0c0',
    note: 'Melee. Slips past plating and strikes the core more often.',
  },
};

/**
 * The five drive types, keyed by the `ptype` stored on drive parts.
 *  - name: label shown on the part sheet and the RIG tab.
 *  - evade: flat bonus to the owner's evasion (chance-to-be-hit penalty on attackers) from its
 *    strongest drive type. Added in derive() in src/engine/stats.js.
 *  - noise: not read anywhere in the code at present (checked with Grep). Safe to ignore.
 * Only the drive type with the highest total support runs; other drive types attached to the
 * same frame sit idle (see derive()).
 */
const DRIVE_INFO = {
  treads: { name: 'Treads', evade: 0, noise: 3 },
  legs: { name: 'Legs', evade: 6, noise: 2 },
  wheels: { name: 'Wheels', evade: 8, noise: 2 },
  hover: { name: 'Hover', evade: 12, noise: 1 },
  flight: { name: 'Flight', evade: 20, noise: 1 },
};
