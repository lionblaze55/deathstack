/**
 * Everything the player chooses before and during a run: frames, firmware, hard terms, difficulty
 * and the character creator's looks.
 *
 * Responsible for: CHASSIS (starting frames), FIRMWARE (upgrades chosen on each new level), CLAUSES
 * (hard terms, the optional run modifiers), DENSITY, GO_DOWN (what happens on death), DIFFICULTY,
 * and the creator's PLAYER_BODIES, PLAYER_EYES and PLAYER_COLORS lists.
 * Entry points: newGame() in engine/setup.js reads the chosen keys and builds the first
 * state; ui/screens/creator.js builds its menus from these tables; engine/progression.js draws
 * firmware choices from FIRMWARE.
 * Works closely with: data/parts.js (frames list starting part ids), engine/stats.js (applies
 * frame mods and firmware), engine/combat.js and engine/populate.js (difficulty, density and
 * hard terms), engine/ending.js (score multipliers), ui/saves/validate.js (saved keys must exist).
 *
 * Legacy internal names: `chassis` is the frame (the starting body), `fw` is firmware, `clauses`
 * are hard terms, `docs` elsewhere are data shards. Some keys are old names: the frame
 * `bailiff` is the Stolen Riot Frame, `notary` the Netrunner Frame, `liquid` the Chop Shop Frame,
 * `furnace` the Furnace Rat Frame, `null` the Blank Frame; the difficulty keys `mediated`,
 * `standard`, `contested`, `hostile` are Street Level, Standard, Hardwired and Foreclosure; and
 * the firmware keys are listed in the FIRMWARE doc below.
 *
 * Rules before editing:
 * - Every key here is saved in the run (`G.chassis`, `G.fw`, `G.clauses`, `G.difficulty`,
 *   `G.density`, `G.mode`) and the save validator rejects an unknown key. Never rename a key.
 * - Firmware and hard-term effects are NOT in this file. Each id is checked by name in the
 *   engine with has('id') or clause('id'). A new firmware or hard term needs engine code too.
 *   See docs/Adding-content.md.
 */

// ---- Frames ----

/**
 * The six starting frames, keyed by frame id (saved as G.chassis). Fields:
 *  - name: display name. tag: short role label shown in the creator. perk, text: the perk line
 *    and the flavor line shown when the frame is selected. Display only; keep perk accurate.
 *  - body: the sprite body the creator picks by default for this frame (a key of BODIES in
 *    art/robot-paint.js and of PLAYER_BODIES).
 *  - slots: how many parts each body slot can hold at the start: { head, torso, arms, legs }.
 *    Each upgrade screen adds more. Not checked against `parts`.
 *  - parts: ids of the starting parts. They are created marked `orig` (original parts, which
 *    some firmware and an encounter care about) and with provenance "Factory original".
 *    Parts of tier 1 here, plus rivet, hs_vent and pl_tin, start in the player's schematic list.
 *  - mods: stat bonuses applied in derive() (engine/stats.js): acc, hack, stealth, evade, diss
 *    and salvage are added; speed multiplies move time (0.88 is 12% faster). Two more are read
 *    elsewhere: heatDmg (added to thermal damage, combat.js) and fabDiscount (fraction off
 *    Fabricator prices, and a kitbash bonus, machines.js and kitbash.js).
 *  - core: multiplier on the starting core hit points (base 130, then times difficulty `core`).
 *  - scrap: starting scrap. Default 25.
 *  - extraFirm: extra firmware picks offered after each level. extraSlots: extra slot points to
 *    spend after each level (the normal amount is 2).
 */
const CHASSIS = {
  bailiff: {
    name: 'Stolen Riot Frame',
    tag: 'Direct combat',
    body: 'brute',
    slots: { head: 1, torso: 2, arms: 2, legs: 2 },
    parts: ['cell_dead', 'leg_serv', 'leg_serv', 'tg_scope', 'rivet', 'hammer'],
    mods: { acc: 5 },
    core: 1.05,
    perk: 'Weapons start accurate. Starts with an extra arm slot.',
    text: 'Riot police surplus. It still knows how to stand as if it has authority.',
  },
  notary: {
    name: 'Netrunner Frame',
    tag: 'Hacking and stealth',
    body: 'tall',
    slots: { head: 2, torso: 2, arms: 1, legs: 2 },
    parts: ['batt_file', 'leg_serv', 'leg_serv', 'hk_stamp', 'sc_scan', 'cutter'],
    mods: { hack: 15, stealth: 1 },
    core: 0.9,
    perk: '+15 hacking and quieter than most. A fragile core.',
    text: 'Light, patient and able to convince almost anything that you belong here.',
  },
  courier: {
    name: 'Street Courier Frame',
    tag: 'Speed',
    body: 'hum',
    slots: { head: 1, torso: 2, arms: 1, legs: 2 },
    parts: ['cell_dead', 'wh_cart', 'wh_cart', 'st_rack', 'staple'],
    mods: { speed: 0.88, evade: 5 },
    core: 0.85,
    perk: 'Moves 12% faster and is harder to hit.',
    text: 'If you never stop moving, the Landlord cannot serve you.',
  },
  liquid: {
    name: 'Chop Shop Frame',
    tag: 'Salvage and crafting',
    body: 'box',
    slots: { head: 1, torso: 3, arms: 1, legs: 1 },
    parts: ['cell_dead', 'batt_file', 'tr_scrap', 'st_tank', 'cb_salv', 'rivet'],
    mods: { salvage: 0.2, fabDiscount: 0.3 },
    scrap: 60,
    core: 1,
    perk: '+20% salvage. Fabrication costs 30% less. Starts with 60 scrap.',
    text: 'Everything is worth something once it is taken apart.',
  },
  furnace: {
    name: 'Furnace Rat Frame',
    tag: 'Heat and energy weapons',
    body: 'brute',
    slots: { head: 1, torso: 3, arms: 2, legs: 1 },
    parts: ['cell_dead', 'gen_clerk', 'tr_scrap', 'hs_vent', 'cutter', 'cutter'],
    mods: { diss: 8, heatDmg: 0.15 },
    core: 1.05,
    perk: 'Dissipates extra heat. Thermal damage +15%.',
    text: 'It ran a district incinerator for a decade and is comfortable near fire.',
  },
  null: {
    name: 'Blank Frame',
    tag: 'Expert',
    body: 'skull',
    slots: { head: 0, torso: 1, arms: 1, legs: 1 },
    parts: ['cell_dead', 'leg_serv', 'staple'],
    mods: {},
    core: 0.8,
    extraFirm: 1,
    extraSlots: 1,
    perk: 'Starts very weak. Gains 1 extra slot and 1 extra firmware each floor.',
    text: 'No serial and no history. Everything you become, you take.',
  },
};

// ---- Firmware ----

/**
 * Firmware upgrades, keyed by firmware id (saved in G.fw). The player picks one of three random
 * ones not yet owned after each level. Fields:
 *  - name, text: shown in the choice list and the RIG tab. The text is display only.
 *  - doctrine: 1 if the firmware can also be picked as the starting boot chip in the creator.
 * The effect lives in the engine and is found by id: search for has('id'), for example
 * has('cold') in stats.js. The ids are legacy names: steady (Steady Hand), damper (Recoil
 * Patch), cold (Cold Boot), thrift (Ammo Thrift), poa (Root Kit), expedite (Overdrive Patch),
 * lien (Chop Contract), possess (Self-Heal Loop), contempt (Street Brawler), double (Race
 * Condition), statute (Log Scrubber), sealed (Ghost Protocol), hard (Hardened Core), escrow
 * (Extended Buffer), forecl (Finisher), sever (Failover), discover (Pirated Maps), habeas
 * (Dead Man's Switch), class (Crew), heir (Factory Warranty), tinker (Steady Solder), theseus
 * (Composite Build), overcl (Overclock Mod).
 * A firmware entry added here shows up in the draw automatically but does nothing until the
 * engine checks for it.
 */
const FIRMWARE = {
  steady: {
    name: 'Steady Hand',
    text: '+10 accuracy when you did not move last action.',
    doctrine: 1,
  },
  damper: { name: 'Recoil Patch', text: 'Recoil penalties reduced by 4.' },
  cold: { name: 'Cold Boot', text: 'Heat dissipation +25%.', doctrine: 1 },
  thrift: { name: 'Ammo Thrift', text: 'Weapons use 50% less scrap.' },
  poa: { name: 'Root Kit', text: '+15 hacking. Hacks build trace 25% more slowly.', doctrine: 1 },
  expedite: { name: 'Overdrive Patch', text: 'Moves take 10% less time.', doctrine: 1 },
  lien: {
    name: 'Chop Contract',
    text: 'Enemies drop 20% more salvage. Salvaged parts arrive in better condition.',
    doctrine: 1,
  },
  possess: {
    name: 'Self-Heal Loop',
    text: 'All attached parts slowly regain integrity, at no cost.',
  },
  contempt: { name: 'Street Brawler', text: 'Melee damage +30%. Melee hit chance +10.' },
  double: { name: 'Race Condition', text: '12% chance for each weapon to fire twice for free.' },
  statute: { name: 'Log Scrubber', text: 'Your Wanted level falls twice as fast.', doctrine: 1 },
  sealed: { name: 'Ghost Protocol', text: 'Enemies notice you from 2 tiles closer.' },
  hard: {
    name: 'Hardened Core',
    text: 'Maximum core +20%. The core is hit 15% less often.',
    doctrine: 1,
  },
  escrow: { name: 'Extended Buffer', text: 'Energy capacity +40. Scrap capacity +40.' },
  forecl: { name: 'Finisher', text: '+30% damage against targets below 35% core.' },
  sever: {
    name: 'Failover',
    text: 'A part that would be destroyed has a 30% chance to survive with 1 integrity.',
    doctrine: 1,
  },
  discover: {
    name: 'Pirated Maps',
    text: 'Each floor starts with its layout and lift partly mapped.',
  },
  habeas: {
    name: "Dead Man's Switch",
    text: 'Once per run, survive a killing blow with 30% core.',
  },
  class: {
    name: 'Crew',
    text: 'Allies deal 30% more damage. Each floor starts with a hired drone.',
  },
  heir: {
    name: 'Factory Warranty',
    text: 'Original parts, the ones you started with, take 40% less damage.',
  },
  tinker: { name: 'Steady Solder', text: 'Kitbash chance +10. Kitbashes never burn out.' },
  theseus: {
    name: 'Composite Build',
    text: '+1 accuracy and +1 energy per turn for each salvaged part attached.',
  },
  overcl: { name: 'Overclock Mod', text: 'Overclocked parts make 50% less extra heat.' },
};

// ---- Hard terms ----

/**
 * Optional run modifiers the player can switch on in the creator, keyed by id (saved in
 * G.clauses). Fields:
 *  - name, text: display. The text is display only.
 *  - score: multiplier on the final score. The multipliers of all chosen terms multiply together.
 * Effects are found by id with clause('id'): glass (setup.js, core x0.6), sparse (populate.js and
 * combat.js, less scrap), dark (stats.js, sight -2 with a floor of 4), litig (exposure.js,
 * Exposure builds x1.5), nofab (populate.js, no Fabricator), crowded (populate.js, 30% more
 * squads) and lean (progression.js, one less slot point per level). `litig` is the Wanted
 * Poster and `crowded` the Crackdown hard term.
 */
const CLAUSES = {
  glass: { name: 'Glass Core', text: 'Core 40% smaller.', score: 1.3 },
  sparse: { name: 'Scrap Drought', text: 'Half as much scrap on the floor.', score: 1.2 },
  dark: { name: 'Blackout', text: 'Sight reduced by 2.', score: 1.2 },
  litig: { name: 'Wanted Poster', text: 'Your Wanted level builds 50% faster.', score: 1.2 },
  nofab: { name: 'Fabs Offline', text: 'Fabricators are out of service.', score: 1.15 },
  crowded: { name: 'Crackdown', text: '30% more hostile squads.', score: 1.3 },
  lean: { name: 'Lean Build', text: 'One fewer slot each floor.', score: 1.5 },
};

// ---- Difficulty and run options ----

/**
 * Patrol density options, keyed by id (saved in G.density). Fields:
 *  - name, text: display.
 *  - mul: multiplier on the number of squads placed per level (see STRATA.squads).
 *  - hunt: multiplier on the wait between repo crew dispatch checks. Above 1 means crews come
 *    less often.
 *  - score: multiplier on the final score.
 * densityInfo() in populate.js falls back to `normal` if the saved key is missing.
 */
const DENSITY = {
  light: {
    name: 'Quiet streets',
    text: 'About half the patrols, and repo crews come less often. Best for learning.',
    mul: 0.55,
    hunt: 1.5,
    score: 0.8,
  },
  normal: {
    name: 'Normal',
    text: 'Enough patrols that you will have to choose your fights.',
    mul: 0.8,
    hunt: 1,
    score: 1,
  },
  heavy: {
    name: 'Crackdown',
    text: 'A full patrol on every corner. Repo crews come often.',
    mul: 1.15,
    hunt: 0.7,
    score: 1.3,
  },
};

/**
 * What happens when the player's core fails, keyed by mode id (saved in G.mode). The code only
 * tests for `iron`: that ends the run (and multiplies the score by 1.5, as the text says); any
 * other key runs the takedown routine in engine/takedown.js. Fields: name, text (display).
 */
const GO_DOWN = {
  reboot: {
    name: 'Get stripped and reboot',
    text: 'When your core fails, rogue bots strip your parts and you wake up somewhere else. Hunt them down to get your parts back.',
  },
  iron: { name: 'Permadeath', text: 'When your core fails, the run is over. Score x1.5.' },
};

/**
 * Difficulty levels, keyed by id (saved in G.difficulty). Fields:
 *  - name, text: display.
 *  - eDmg: multiplier on damage that enemies deal to the player and the player's allies.
 *  - core: multiplier on the player's starting core hit points.
 *  - scr: multiplier on every Exposure (wanted level, `scr`) gain.
 *  - score: multiplier on the final score.
 *  - squadMul: optional multiplier on squads per level. Missing means 1.
 *  - eCore: optional multiplier on enemy core hit points, for every faction except civil and
 *    ally. Missing means 1.
 */
const DIFFICULTY = {
  mediated: {
    name: 'Street Level',
    text: 'For learning the Stack. Enemies hit softer. Your core is larger.',
    eDmg: 0.5,
    core: 1.5,
    scr: 0.6,
    score: 0.5,
    squadMul: 0.7,
  },
  standard: {
    name: 'Standard',
    text: 'The intended experience. Hard, and fair.',
    eDmg: 0.75,
    core: 1,
    scr: 0.9,
    score: 1,
    squadMul: 0.9,
  },
  contested: {
    name: 'Hardwired',
    text: 'Enemies are tougher and more alert.',
    eDmg: 1.05,
    core: 1,
    scr: 1.1,
    score: 1.5,
    eCore: 1.2,
  },
  hostile: {
    name: 'Foreclosure',
    text: 'For those who have already read the last shard.',
    eDmg: 1.25,
    core: 0.9,
    scr: 1.3,
    score: 2.2,
    eCore: 1.35,
  },
};

// ---- Character creator looks ----

/**
 * Body choices in the creator as [body key, label]. The key must exist in BODIES in
 * src/art/robot-paint.js. Stored as G.body.
 */
const PLAYER_BODIES = [
  ['brute', 'Bruiser'],
  ['hum', 'Runner'],
  ['tall', 'Stalker'],
  ['drone', 'Orb'],
  ['box', 'Crate'],
  ['skull', 'Revenant'],
];

/** Eye choices in the creator as [eye key, label]. Stored as G.eyeStyle. */
const PLAYER_EYES = [
  ['twin', 'Twin'],
  ['visor', 'Visor'],
  ['mono', 'Cyclops'],
  ['grin', 'Grin'],
];

/**
 * Sprite color swatches in the creator, as hex strings. The first is the default. Saved as
 * G.color, which the save validator requires to be a hex color.
 */
const PLAYER_COLORS = [
  '#27e6ff',
  '#ff2e88',
  '#f4ff3a',
  '#8bff5a',
  '#b98cff',
  '#ff8a3c',
  '#f1f4ff',
  '#ff5a5a',
];
