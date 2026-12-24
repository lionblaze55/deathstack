/**
 * The robot roster and the tables that decide which robots appear where.
 *
 * Responsible for: BOTS (every enemy, civilian, boss and ally definition), SQUADS (the groups
 * placed when a level is generated) and HUNT_SQUADS (the repo crews dispatched while the player
 * is Wanted).
 * Entry points: spawnBot(kind) in engine/bots.js builds a live Bot from a BotDef; populate() in
 * engine/populate.js reads SQUADS; spawnHunters() in engine/exposure.js reads HUNT_SQUADS.
 * Works closely with: data/parts.js (BOTS name part ids), art/robot-sprites.js (BOT_ART gives
 * each kind its body and eyes), engine/ai.js (acts on the `ai` string), engine/combat.js
 * (salvage drops, score), data/levels.js (squad counts per level).
 *
 * Legacy internal ids: the robot ids come from an earlier setting. `bail1`, `bail2`, `bail3`,
 * `repo1`, `repo2` and `tipstaff` are the cops (Rent Cop, Repo Officer, Riot Sergeant, Repo
 * Ripper, Senior Ripper, Black Contract). `lien` is the Leech (a tick that drains energy).
 * `docket` is the Snitch Drone. `serv*` are the Bloodhounds, `aud*` the snipers, `arb*` the
 * Compliance officers, `esch` the Bulldozer, `execu` the Final Collector, and `magistrate` is
 * the Landlord, the final boss.
 *
 * Rules before editing:
 * - Loads after parts.js. The part ids in `parts` must exist in PART_DEFS.
 * - A robot id is saved on every robot in a run (`bot.kind`) and save validation rejects an id
 *   that is not in BOTS. Never rename or remove one.
 * - Several ids are named directly in the engine and must keep existing: `magistrate`,
 *   `sentry1`, `sentry2`, `lien`, `retainer`, `chop`, `feral2`, `docket`, `porter`, `collect`,
 *   `tipstaff` and `arb1` (the Landlord's summons), plus `house` through STRATA.civType. See
 *   docs/Adding-content.md.
 * - New robots need a BOT_ART entry in src/art/robot-sprites.js, or they get the default
 *   `hum` body with `twin` eyes.
 */

// ---- Robot definitions ----

/**
 * Every robot definition, keyed by robot id (`BotDef`). Fields:
 *  - name: display name. Spawned robots get a random three digit tag added ("Rent Cop-417").
 *  - g: one character drawn for this robot on scanner blips (robots seen through walls).
 *  - c: hex color of the sprite and the blip.
 *  - fac: faction. `civil` robots ignore the player until attacked. `estate` robots are the
 *    Landlord's forces: they hunt the player, raise alarms for each other and are hostile to
 *    feral machines. `feral` robots are hostile to everyone, civilians included. `ally` robots
 *    fight for the player.
 *  - ai: behavior string read by src/engine/ai.js. Values in use: `worker` (wanders, fights
 *    back only once angered), `collector` (a worker that also picks up loose parts), `swarm`
 *    (patrol that skips half its moves), `patrol`, `hunter` (tracks the player once Exposure
 *    reaches 50), `melee`, `sniper` (may back away when the player is within 5 tiles), `thief`
 *    (sometimes backs away from the player), `turret` (fires but never moves), `boss` and `ally`.
 *  - tier: 1 to 8, the same scale as parts. Gives the robot a base accuracy of tier * 2, a
 *    kill score of tier * 10, and its scrap drop (75% chance) is 3 to 8 plus tier * 3.
 *  - core: core hit points at standard difficulty. Hard difficulties multiply this by eCore for
 *    every faction except civil and ally (see DIFFICULTY).
 *  - sight: how many tiles away it can see.
 *  - parts: part ids it is built from. Each is made fresh at full integrity with no affix. When
 *    the robot dies each part drops with a chance of 42% plus the killer's salvage bonus, so the
 *    list is also the loot table. Drives, power and weapons decide how it moves and fights.
 *  - desc: text shown in the DATA tab and the robot sheet.
 *  - immobile: 1 for a bolted-down robot. It never moves and is easier to hit.
 *  - boss: 1 for the final boss only. Skips the random tag and gets its own AI routine.
 *  - reports: 1 if it reports the player when it sees them (Exposure goes up).
 *  - carries: 1 if it spawns holding one random part (tier is depth + 2, max 8),
 *    which is dropped when it dies.
 */
const BOTS = {
  // -- Civilians (fac civil). Placed by STRATA.civ, not by SQUADS --
  docket: {
    name: 'Snitch Drone',
    g: 'd',
    c: '#9bb4a8',
    fac: 'civil',
    ai: 'worker',
    tier: 1,
    core: 22,
    sight: 8,
    parts: ['cell_dead', 'wh_cart'],
    desc: 'A camera with wheels. If it sees you, it reports you.',
    reports: 1,
  },
  porter: {
    name: 'Cargo Mule',
    g: 'p',
    c: '#b9a77e',
    fac: 'civil',
    ai: 'worker',
    tier: 2,
    core: 40,
    sight: 6,
    parts: ['gen_clerk', 'tr_hauler', 'st_rack'],
    carries: 1,
    desc: 'A delivery hauler. Sometimes carrying something you want.',
  },
  collect: {
    name: 'Scrapper',
    g: 'c',
    c: '#c79a6a',
    fac: 'civil',
    ai: 'collector',
    tier: 2,
    core: 46,
    sight: 7,
    parts: ['gen_clerk', 'tr_scrap', 'st_rack'],
    desc: 'Roams the floors grabbing anything loose. Your loot is its loot. Destroy it to get things back.',
  },
  house: {
    name: 'Care-Bot',
    g: 'h',
    c: '#d9c6d2',
    fac: 'civil',
    ai: 'worker',
    tier: 4,
    core: 70,
    sight: 8,
    parts: ['stack_ser', 'hv_lift', 'pl_tin', 'cutter'],
    desc: "Keeps its tenants' homes exactly as they were. Harmless unless you touch anything.",
  },
  // -- Estate forces: patrols, hunters, turrets and elites --
  lien: {
    name: 'Leech',
    g: 'l',
    c: '#a4d36a',
    fac: 'estate',
    ai: 'swarm',
    tier: 1,
    core: 10,
    sight: 8,
    parts: ['wh_cart', 'leech'],
    desc: 'A tiny debt-collection bot that latches on and drains energy. They come in numbers.',
  },
  bail1: {
    name: 'Rent Cop',
    g: 'b',
    c: '#d8884e',
    fac: 'estate',
    ai: 'patrol',
    tier: 1,
    core: 30,
    sight: 8,
    parts: ['cell_dead', 'leg_serv', 'rivet'],
    desc: 'Newly licensed and eager to enforce something.',
  },
  serv1: {
    name: 'Bloodhound',
    g: 's',
    c: '#e0a94a',
    fac: 'estate',
    ai: 'hunter',
    tier: 1,
    core: 26,
    sight: 9,
    parts: ['cell_dead', 'wh_cart', 'staple', 'sc_scan'],
    desc: 'A fast tracking unit that will find you wherever you are. Shoot the sniffer off its head and it loses the scent.',
  },
  sentry1: {
    name: 'Wall Gun',
    g: 't',
    c: '#c97f7f',
    fac: 'estate',
    ai: 'turret',
    tier: 1,
    core: 34,
    sight: 9,
    immobile: 1,
    parts: ['cell_dead', 'pl_tin', 'cutter'],
    desc: 'A bolted-on security turret. Cannot move, does not sleep.',
  },
  bail2: {
    name: 'Repo Officer',
    g: 'b',
    c: '#e0733d',
    fac: 'estate',
    ai: 'patrol',
    tier: 2,
    core: 52,
    sight: 9,
    parts: ['gen_clerk', 'leg_bail', 'leg_bail', 'carbine', 'pl_tin'],
    desc: 'Armored, armed and very sure of the paperwork.',
  },
  serv2: {
    name: 'Alpha Bloodhound',
    g: 's',
    c: '#f0bf4c',
    fac: 'estate',
    ai: 'hunter',
    tier: 3,
    core: 44,
    sight: 10,
    parts: ['gen_clerk', 'wh_serv', 'wh_serv', 'arc', 'carbine', 'sc_scan'],
    desc: 'Equipped with stun gear. Tracks you at speed, until it loses its sniffer.',
  },
  repo1: {
    name: 'Repo Ripper',
    g: 'r',
    c: '#d95f83',
    fac: 'estate',
    ai: 'melee',
    tier: 2,
    core: 56,
    sight: 8,
    parts: ['gen_clerk', 'leg_bail', 'hook', 'pl_tin'],
    desc: 'Rips parts off you with a hook and drags them away.',
  },
  burn: {
    name: 'Burner',
    g: 'i',
    c: '#ff8a3c',
    fac: 'estate',
    ai: 'patrol',
    tier: 3,
    core: 62,
    sight: 7,
    parts: ['drum_fiss', 'tr_hauler', 'torch', 'pl_mirror'],
    desc: 'Handles secure disposal, and everything is a secure document.',
  },
  aud1: {
    name: 'Longshot',
    g: 'a',
    c: '#8fc3ea',
    fac: 'estate',
    ai: 'sniper',
    tier: 3,
    core: 44,
    sight: 13,
    parts: ['drum_fiss', 'leg_serv', 'leg_serv', 'beam', 'tg_comp'],
    desc: 'Keeps its distance. Examines you from far away.',
  },
  bail3: {
    name: 'Riot Sergeant',
    g: 'B',
    c: '#f27f3a',
    fac: 'estate',
    ai: 'patrol',
    tier: 3,
    core: 84,
    sight: 9,
    parts: ['drum_fiss', 'tr_hauler', 'slug', 'rep', 'pl_steel', 'hd_visor'],
    desc: 'Heavily armored crowd control.',
  },
  sentry2: {
    name: 'Smart Turret',
    g: 'T',
    c: '#d87070',
    fac: 'estate',
    ai: 'turret',
    tier: 4,
    core: 80,
    sight: 13,
    immobile: 1,
    parts: ['ion_led', 'pl_comp', 'rail', 'tg_comp'],
    desc: 'Calculates whether you will still be standing. Then adjusts the result.',
  },
  // -- Feral machines (hostile to everyone) --
  feral1: {
    name: 'Unlicensed',
    g: 'u',
    c: '#b7b39a',
    fac: 'feral',
    ai: 'melee',
    tier: 3,
    core: 60,
    sight: 7,
    parts: ['gen_clerk', 'leg_ground', 'chain_c', 'pl_tin'],
    desc: 'A machine with no lease and no orders. It eats whatever it catches.',
  },
  feral2: {
    name: 'Salt Prophet',
    g: 'U',
    c: '#ded8bd',
    fac: 'feral',
    ai: 'patrol',
    tier: 4,
    core: 88,
    sight: 9,
    parts: ['drum_fiss', 'leg_ground', 'leg_ground', 'plasma_c', 'chain_c', 'pl_comp'],
    desc: 'An Unlicensed machine that has started wearing the others.',
  },
  // -- Estate forces, higher tiers --
  repo2: {
    name: 'Senior Ripper',
    g: 'R',
    c: '#ea5f8c',
    fac: 'estate',
    ai: 'melee',
    tier: 4,
    core: 96,
    sight: 9,
    parts: ['ion_led', 'tr_crawl', 'hook', 'gavel', 'pl_comp'],
    desc: 'It has taken larger things than you.',
  },
  aud2: {
    name: 'Deadeye',
    g: 'a',
    c: '#6fbcf5',
    fac: 'estate',
    ai: 'sniper',
    tier: 4,
    core: 70,
    sight: 15,
    parts: ['ion_led', 'hv_mag', 'rail', 'tg_act', 'pl_mirror'],
    desc: 'Its calculations have already killed you. It is checking the working.',
  },
  esch: {
    name: 'Bulldozer',
    g: 'E',
    c: '#f0a040',
    fac: 'estate',
    ai: 'patrol',
    tier: 5,
    core: 130,
    sight: 10,
    parts: ['fus_lat', 'tr_crawl', 'demo', 'chain', 'pl_vault'],
    desc: 'Claims abandoned property for Halcyon. Today, that means you.',
  },
  arb1: {
    name: 'Compliance Officer',
    g: 'A',
    c: '#d0a6ff',
    fac: 'estate',
    ai: 'patrol',
    tier: 5,
    core: 120,
    sight: 12,
    parts: ['fus_lat', 'leg_arb', 'leg_arb', 'plasma_r', 'injunct', 'sh_def', 'pl_comp'],
    desc: 'Elite. It has reviewed your case and is unimpressed.',
  },
  guard: {
    name: 'Terrace Guard',
    g: 'G',
    c: '#e2bfd6',
    fac: 'estate',
    ai: 'patrol',
    tier: 5,
    core: 108,
    sight: 10,
    parts: ['stack_ser', 'hv_mag', 'lance', 'pl_bench'],
    desc: 'Private security for the upper floors. Paid in advance, forever.',
  },
  arb2: {
    name: 'Senior Compliance',
    g: 'A',
    c: '#e6c4ff',
    fac: 'estate',
    ai: 'patrol',
    tier: 6,
    core: 170,
    sight: 13,
    parts: ['core_chan', 'hv_chan', 'phase', 'storm', 'sh_ward', 'pl_bench'],
    desc: 'Hears appeals with extreme prejudice.',
  },
  tipstaff: {
    name: 'Black Contract',
    g: 'S',
    c: '#ffcf5a',
    fac: 'estate',
    ai: 'hunter',
    tier: 6,
    core: 110,
    sight: 13,
    parts: ['core_chan', 'fl_vane', 'gauss', 'tg_lock'],
    desc: 'An off-the-books killer with one job and a very long gun.',
  },
  execu: {
    name: 'Final Collector',
    g: 'X',
    c: '#ff7a5a',
    fac: 'estate',
    ai: 'melee',
    tier: 6,
    core: 190,
    sight: 10,
    parts: ['core_chan', 'tr_siege', 'maul', 'gauss', 'pl_vault', 'pl_bench'],
    desc: 'Comes to collect whatever you still owe. You owe everything.',
  },
  // -- Final boss: placed by populate() on the last level --
  magistrate: {
    name: 'The Landlord',
    g: 'M',
    c: '#fff0b0',
    fac: 'estate',
    ai: 'boss',
    tier: 8,
    boss: 1,
    core: 620,
    sight: 22,
    parts: [
      'pile_ant',
      'hv_chan',
      'hv_chan',
      'gaze',
      'phase',
      'tect',
      'storm',
      'sh_ward',
      'pl_seal',
      'pl_seal',
    ],
    desc: 'The AI that runs the Stack and collects from everyone in it. This body is the only one it has ever needed.',
  },
  // -- Roles for the player's side and special events: thieves and hired allies --
  chop: {
    name: 'Chop Rat',
    g: 'c',
    c: '#c6e04a',
    fac: 'feral',
    ai: 'thief',
    tier: 2,
    core: 38,
    sight: 8,
    parts: ['cell_dead', 'leg_serv'],
    desc: 'A rogue scrapper with no lease and no loyalty. It strips anything that stops moving, then wears what it takes.',
  },
  retainer: {
    name: 'Merc Drone',
    g: 'o',
    c: '#7ee0c0',
    fac: 'ally',
    ai: 'ally',
    tier: 3,
    core: 44,
    sight: 9,
    parts: ['gen_clerk', 'wh_serv', 'carbine', 'pl_tin'],
    desc: 'On your payroll.',
  },
};

// ---- Squad tables ----

/**
 * Squads placed when a level is generated. Each row is positional:
 *   [weight, minDepth, maxDepth, members]
 *  - weight: relative chance of being picked among the rows allowed on this level.
 *  - minDepth, maxDepth: the lowest and highest level index (0 is L-01, 7 is L-08) where the
 *    squad may appear, both included.
 *  - members: robot ids. They spawn together on open tiles within 4 tiles of one point and
 *    share a squad number, so one alerted member alerts the rest.
 * populate() draws STRATA[depth].squads times (scaled by difficulty `squadMul`, density `mul`
 * and the Crackdown hard term) from the rows that allow the current level, with replacement.
 * Every level index from 0 to 7 is covered by at least one row at present. Keep it that way:
 * a level with no matching row leaves populate() nothing to choose from.
 */
const SQUADS = [
  [6, 0, 1, ['bail1']],
  [5, 0, 1, ['bail1', 'bail1']],
  [4, 0, 1, ['serv1']],
  [4, 0, 2, ['lien', 'lien', 'lien']],
  [5, 1, 2, ['bail2']],
  [4, 1, 3, ['bail2', 'bail1', 'bail1']],
  [3, 1, 2, ['repo1']],
  [3, 1, 3, ['serv1', 'serv1']],
  [5, 2, 3, ['burn']],
  [4, 2, 4, ['aud1', 'bail2']],
  [4, 2, 4, ['bail3']],
  [3, 2, 4, ['repo1', 'bail2']],
  [3, 2, 3, ['serv2']],
  [4, 3, 3, ['feral1', 'feral1']],
  [3, 3, 3, ['feral2', 'feral1']],
  [3, 3, 5, ['lien', 'lien', 'lien', 'lien', 'lien']],
  [4, 4, 5, ['aud2', 'bail3']],
  [4, 4, 6, ['repo2']],
  [3, 4, 5, ['bail3', 'bail3', 'serv2']],
  [4, 4, 6, ['esch']],
  [5, 5, 6, ['guard']],
  [3, 5, 7, ['arb1']],
  [3, 5, 6, ['aud2', 'guard']],
  [5, 6, 7, ['arb1', 'bail3']],
  [4, 6, 7, ['arb2']],
  [3, 6, 7, ['tipstaff']],
  [3, 6, 7, ['execu']],
  [3, 6, 7, ['esch', 'aud2']],
];

/**
 * Repo crews that arrive while the player's Exposure is high, one row per crew. Positional:
 *   [minDepth, maxDepth, members]
 * Level range as in SQUADS. spawnHunters() picks one row at random among those covering the
 * current level, places the members out of sight, 18 to 45 steps away by path, and marks them
 * as hunters with a long alert (45) so they head straight for the player. At most
 * 2 + (depth >> 1) hunters can be alive at once.
 */
const HUNT_SQUADS = [
  [0, 0, ['serv1']],
  [0, 1, ['serv1', 'bail1']],
  [1, 2, ['serv1', 'bail2']],
  [2, 3, ['serv2', 'bail2']],
  [3, 4, ['serv2', 'repo2', 'aud1']],
  [4, 5, ['serv2', 'esch', 'aud2']],
  [5, 6, ['tipstaff', 'arb1']],
  [6, 7, ['tipstaff', 'arb2', 'execu']],
];
