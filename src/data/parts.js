/**
 * The catalog of every part in the game: power cells, drives, gear and weapons.
 *
 * Responsible for: building PART_DEFS (id -> PartDef), the single source of truth for part stats,
 * names and flavor text. Parts are declared with four positional row helpers: P (power),
 * D (drive), U (gear) and W (weapon). Each helper documents its column order below.
 * Read by: src/engine/parts.js (makePart copies a def into a live Part; random drops),
 * stats.js (derive adds up the stats), combat.js and volley.js (weapon fields), machines.js
 * (fabrication cost and schematics), setup.js and BOTS in robots.js (starting loadouts),
 * art/icons.js and the UI (names and text). ui/saves/validate.js checks saved parts against it.
 * Works closely with: affixes.js (modifiers that edit a copy of a def), reference.js (slot,
 * damage type and drive type tables), robots.js and run-setup.js (they list part ids).
 *
 * Rules before editing:
 * - Loads right after reference.js. P, D, U, W, BAL, NRG, LAU, MEL and _add become globals.
 * - A part id is saved in run files and is referenced by BOTS, CHASSIS and G.schem. Never
 *   rename or delete one that has shipped; add a new id instead.
 * - Some part ids are named directly in other files and must keep existing: cell_dead, leg_serv
 *   and rivet (takedown.js issues them as a worn starter kit), rivet, hs_vent and pl_tin (the
 *   starting schematics in setup.js), cell_twin, stack_ser, hs_cryo, st_rack, hk_stamp, pl_steel
 *   and box (encounter rewards in encounters.js), sn_ghost (exposure.js), sh_ward (the Landlord's
 *   ward, populate.js), leech (its energy drain in volley.js), gaze (skipped by random drops) and
 *   the title and walkthrough screens (leg_serv, rivet, hammer, rep, rocket, pl_tin, pl_steel).
 * - Numbers here are copied into each Part when it is created, so a rebalance only affects
 *   parts created afterwards. Parts already in a save keep their old numbers.
 * - makePart multiplies `integ` by 1.5 after any affix, so the integrity players see is 1.5x
 *   the number written here.
 * - Any key may be added to a def, but only the keys listed in the table docs below are read.
 *
 * Common fields (every part):
 *  - id: unique string key (the table key). Saved with the part.
 *  - name: display name.
 *  - tier: 1 to 8. Decides where it drops (random drops use tiers from level-2 to level+1,
 *    where level is depth+1 for floor loot), which schematics a terminal can teach, and the
 *    Fabricator price: 18 + 3*tier^2 + 3*tier scrap (see fabCost in machines.js).
 *  - slot: where it goes on the body: `head`, `torso`, `arms` or `legs` (SLOT_INFO). Power is
 *    always torso, drives are always legs, weapons are always arms; gear says which.
 *  - kind: what it does: `power`, `drive`, `gear` or `weapon` (KIND_INFO). Set by the helper.
 *  - mass: weight. A frame whose total mass exceeds its total drive support moves slower.
 *  - integ: base integrity (hit points of the part) before the 1.5x in makePart. At 0 the part
 *    is destroyed.
 *  - bulk: the part's weight when a hit that has landed on its body slot picks which part to
 *    strike. In the torso the core competes too, with a weight of 130 (30 for the player), so a
 *    bulky torso part shields it. See pickHitPart in engine/combat.js.
 *  - text: flavor line shown on the part sheet. Not copied onto live parts; read back through
 *    partText() in engine/parts.js.
 *  - nodrop: optional, 1. Part is never picked by random generation or schematics, cannot be
 *    pulled off a disabled robot, and is not dropped when severed. Used for enemy-only limbs.
 *
 * Fields for one kind of part are described at each helper.
 */

/**
 * Every part definition, keyed by part id. Filled by the P, D, U and W helpers below at load
 * time. Treat as read-only after load: makePart() copies from it and never edits it.
 * @type {Object<string, PartDef>}
 */
const PART_DEFS = {};

/**
 * Registers one definition under its id. A repeated id silently replaces the earlier entry.
 * @param {PartDef} o the finished definition, which must have an `id`
 */
function _add(o) {
  PART_DEFS[o.id] = o;
}

// ---- Row helpers ----

/**
 * Declares a POWER part (cell, generator, reactor).
 * Columns: id, name, tier, gen, cap, heat, mass, integ, text.
 *  - gen: energy generated per turn while attached and switched on (one turn is 100 ticks of
 *    game time). The frame's net energy per turn is total gen minus total gear upkeep (`upE`).
 *  - cap: energy storage this part adds to the frame's maximum energy.
 *  - heat: heat added to the frame each turn the part is on. Heat is cleared by `diss` gear.
 *  - bulk is computed as 20 + mass * 4.
 * @param {string} id unique part id
 * @param {string} name display name
 * @param {number} tier 1 to 8
 * @param {number} gen energy per turn
 * @param {number} cap energy capacity
 * @param {number} heat heat per turn
 * @param {number} mass weight
 * @param {number} integ base integrity before the 1.5x in makePart
 * @param {string} text flavor line
 */
function P(id, name, tier, gen, cap, heat, mass, integ, text) {
  _add({ id, name, tier, slot: 'torso', kind: 'power', gen, cap, heat, mass, integ, bulk: 20 + mass * 4, text });
}

/**
 * Declares a DRIVE part (treads, legs, wheels, hover, flight).
 * Columns: id, name, tier, ptype, time, sup, me, mh, mass, integ, text.
 *  - ptype: a key of DRIVE_INFO. Only the strongest drive type on a frame runs.
 *  - time: ticks one step takes with this drive (100 ticks is one turn, so 100 is a normal
 *    speed and lower is faster). Several drives of the running type are averaged.
 *  - sup: support, how much total frame mass the drive carries without slowing down. Supports
 *    of the running drive type add together. Above it, move time grows with the excess.
 *  - me: energy spent on each step. Summed over the running drives.
 *  - mh: heat added on each step. Summed over the running drives.
 *  - bulk is computed as 30 + mass * 4.
 * @param {string} id unique part id
 * @param {string} name display name
 * @param {number} tier 1 to 8
 * @param {string} ptype drive type, a key of DRIVE_INFO
 * @param {number} time ticks per step
 * @param {number} sup support in mass units
 * @param {number} me energy per step
 * @param {number} mh heat per step
 * @param {number} mass weight
 * @param {number} integ base integrity before the 1.5x in makePart
 * @param {string} text flavor line
 */
function D(id, name, tier, ptype, time, sup, me, mh, mass, integ, text) {
  _add({ id, name, tier, slot: 'legs', kind: 'drive', ptype, time, sup, me, mh, mass, integ, bulk: 30 + mass * 4, text });
}

/**
 * Declares a GEAR part (armor, cooling, sensors, storage, hacking and so on).
 * Columns: id, name, tier, slot, stats, mass, integ, text, bulk.
 * `stats` is an object whose keys are merged into the def. The keys derive() in
 * engine/stats.js understands are:
 *  - armor: 1 marks a plate. Plates cannot be severed by a critical hit and count toward the
 *    armor drawn on the sprite.
 *  - res: { damageType: fraction } resistance. Fractions from several parts combine
 *    multiplicatively. 0.5 halves incoming damage of that type.
 *  - diss: heat removed per turn.
 *  - upE: energy drained per turn while the part is on (upkeep). Parts without it are free.
 *  - acc: accuracy points added to every weapon. coreAim: raises the weight of the core when a
 *    hit picks its target, by that fraction (0.35 is +35%).
 *  - scan: radius in tiles at which robots show through walls. sight: extra tiles of vision.
 *  - inv: extra bag slots. scrapCap: extra scrap capacity. eCap: extra energy capacity.
 *  - hack: bonus to terminal hacking odds, in percentage points.
 *  - stealth: how many tiles closer enemies must come before they notice you.
 *  - repair: integrity restored per turn to the most damaged part (costs scrap).
 *    coreRepair: core points restored per turn (costs scrap).
 *  - evade: flat evasion added. shield: fraction of damage absorbed (0.25 is 25%), paid for in
 *    energy when the owner is the player.
 *  - recoilRed: volley recoil points removed. dmgMul: added to the ranged damage multiplier
 *    (0.15 is +15%). meleeMul: the same for melee. fireTime: ticks added to a volley (negative
 *    is faster).
 *  - craft: kitbash success chance in percentage points. salvage: extra salvage fraction
 *    (0.2 is +20%) when enemies drop parts.
 *  - droneBay: 1 lets the Rig deploy a hired drone once per level.
 * bulk is the optional last argument and defaults to 18. Plates pass 70 to 150 so they draw
 * hits away from the other parts on the same slot.
 * During a brownout (the frame has no energy and negative net power), derive() ignores hack,
 * acc, scan, sight, stealth, repair, coreRepair, evade and shield. The rest keep working.
 * @param {string} id unique part id
 * @param {string} name display name
 * @param {number} tier 1 to 8
 * @param {string} slot body slot: head, torso, arms or legs
 * @param {Object} stats the stat keys above
 * @param {number} mass weight
 * @param {number} integ base integrity before the 1.5x in makePart
 * @param {string} text flavor line
 * @param {number} [bulk] hit weight within its slot, default 18
 */
function U(id, name, tier, slot, stats, mass, integ, text, bulk) {
  _add(Object.assign({ id, name, tier, slot, kind: 'gear', mass, integ, bulk: bulk || 18, text }, stats));
}

/**
 * Declares a WEAPON. Columns: id, name, tier, wclass, dt, dmg, s, text.
 *  - wclass: `ballistic`, `energy`, `launcher` or `melee` (see the BAL, NRG, LAU, MEL consts).
 *    Melee weapons hit adjacent targets only and are used by walking into them.
 *  - dt: a key of DMG_INFO.
 *  - dmg: [min, max] damage of one projectile (a random whole number in range).
 *  - s: overrides for the defaults listed below. Only write the fields that differ.
 * Defaults and meaning of the override fields:
 *  - range: 7. Reach in tiles (1 for melee). Hit chance drops beyond 60% of range.
 *  - e: 0. Energy spent per volley by this weapon.
 *  - m: 0. Scrap (ammunition) spent per volley by this weapon.
 *  - h: 0. Heat added per volley.
 *  - acc: 0. Accuracy points added or removed for this weapon.
 *  - rec: 1. Recoil per projectile. A volley's recoil is rec * shots summed over every weapon
 *    that fires, minus the first weapon's, minus the owner's recoilRed. It lowers hit chance.
 *  - shots: 1. Projectiles per volley.
 *  - blast: 0. Explosion radius in tiles around the impact (launchers).
 *  - pen: 0. How many further robots in line behind the target the shot also hits, at 80%
 *    damage. Stops at walls.
 *  - crit: 0. Percent chance that a hit part is severed. Only used by KI and SL damage.
 *  - mass: 2, integ: 20, bulk: 24. As for any part.
 * @param {string} id unique part id
 * @param {string} name display name
 * @param {number} tier 1 to 8
 * @param {string} wclass weapon class
 * @param {string} dt damage type, a key of DMG_INFO
 * @param {number[]} dmg [min, max] damage per projectile
 * @param {Object} s overrides of the default fields above
 * @param {string} text flavor line
 */
function W(id, name, tier, wclass, dt, dmg, s, text) {
  _add(
    Object.assign(
      {
        id,
        name,
        tier,
        slot: 'arms',
        kind: 'weapon',
        wclass,
        dt,
        dmg,
        range: 7,
        e: 0,
        m: 0,
        h: 0,
        acc: 0,
        rec: 1,
        shots: 1,
        blast: 0,
        pen: 0,
        crit: 0,
        mass: 2,
        integ: 20,
        bulk: 24,
        text,
      },
      s
    )
  );
}

// ---- Power parts ----
P('cell_dead', 'Dumpster Cell', 1, 5, 20, 1, 1, 22, 'Pulled from a dead scooter. It holds a charge out of spite.');

P('batt_file', 'Bootleg Battery', 1, 2, 60, 0, 2, 26, 'Long, thin and unlabeled. It stores far more than it makes.');

P('gen_clerk', 'Lease-Grade Generator', 2, 8, 25, 2, 3, 34, 'Standard issue on the lower floors. The serial number has been filed off twice.');

P('cell_twin', 'Twin-Stack Cell', 2, 6, 45, 1, 2, 30, 'Two cells wired in parallel by someone who was in a hurry.');

P('drum_fiss', 'Fission Drum', 3, 13, 30, 5, 5, 42, 'Runs hot and does not apologize.');

P('bank_cap', 'Capacitor Bank', 3, 4, 110, 1, 3, 30, 'For anyone who fires everything at once.');

P('ion_led', 'Ion Block', 4, 16, 50, 3, 4, 50, 'A clean, quiet source from the Underwriting floors.');

P('stack_ser', 'Care-Bot Battery', 4, 11, 90, 1, 3, 44, 'Salvaged from household staff. It runs quietly so as not to wake anyone.');

P('fus_lat', 'Fusion Lattice', 5, 22, 60, 6, 6, 60, 'A brittle lattice with no real equal at this weight.');

P('core_chan', 'Tower Reactor', 6, 28, 80, 7, 7, 75, 'It powers a whole compliance floor. Overkill, unless you plan to object.');

P('pile_ant', 'Antimatter Escrow', 7, 36, 110, 9, 7, 80, 'Held in place by a magnetic field and a monthly payment. Do not miss it.');

P('sun_vale', "Founder's Reactor", 8, 46, 150, 8, 8, 100, 'The private reactor from the Root chamber. It has kept one desk lamp lit for 31 years.');

// ---- Drive parts ----
D('tr_scrap', 'Scrap Treads', 1, 'treads', 150, 9, 0, 0, 3, 40, 'Loud and slow, and they will carry anything.');

D('leg_serv', 'Service Legs', 1, 'legs', 115, 5, 1, 1, 2, 26, 'Made for stairwells. That is a good sign.');

D('wh_cart', 'Delivery Wheels', 1, 'wheels', 85, 3, 0, 0, 1, 16, 'Fast on the flat. One wheel squeaks.');

D('tr_hauler', 'Hauler Treads', 2, 'treads', 145, 14, 0, 1, 5, 60, 'Cargo-grade. Rated for one vending machine per unit.');

D('leg_bail', 'Repo Legs', 2, 'legs', 105, 7, 1, 1, 3, 36, 'Designed to arrive looking official.');

D('wh_serv', 'Hound Wheels', 2, 'wheels', 75, 4, 1, 1, 2, 22, 'They do not need to know where you went. They only need to go faster.');

D('hv_lift', 'Lift Skirt', 3, 'hover', 70, 4, 3, 2, 2, 22, 'A hover skirt from a noodle delivery rig. Silent on wet concrete.');

D('leg_ground', 'Flood Legs', 3, 'legs', 95, 9, 1, 1, 4, 44, 'Sure-footed in rubble and knee-deep runoff.');

D('tr_crawl', 'Vault Crawler', 4, 'treads', 130, 22, 0, 1, 7, 90, 'Used to move safes. Now it moves you.');

D('hv_mag', 'Mag-Lev Skirt', 4, 'hover', 62, 6, 4, 3, 2, 30, 'Rides the old rail fields. Heat builds up quickly.');

D('fl_rotor', 'Courier Rotor', 4, 'flight', 48, 2, 6, 5, 1, 16, 'Barely a machine at all. Extremely hard to hit.');

D('leg_arb', 'Compliance Legs', 5, 'legs', 88, 13, 2, 2, 5, 58, 'Long strides. Nobody hurries them.');

D('hv_chan', 'Executive Glide', 6, 'hover', 56, 9, 5, 3, 3, 44, 'A hover rig for people who have never touched a floor.');

D('fl_vane', 'Vector Vanes', 6, 'flight', 40, 3, 8, 6, 2, 24, 'The fastest legal transit in the Stack.');

D('tr_siege', 'Foreclosure Tracks', 7, 'treads', 120, 34, 0, 2, 9, 130, 'For repossessing a building, or the rooms inside it.');

D('fl_ghost', 'Ghost Wing', 8, 'flight', 34, 4, 8, 5, 2, 34, 'Not listed in any inventory.');

// ---- Gear: armor, cooling, targeting, sensors, storage, hacking and the rest ----
U('pl_tin', 'Sheet Metal', 1, 'torso', { armor: 1 }, 2, 34, 'Cut from a shop shutter. It takes the shot so something else does not.', 70);

U('pl_steel', 'Vending Armor', 2, 'torso', { armor: 1 }, 3, 60, 'Cut from a vandal-proof vending machine.', 90);

U('pl_comp', 'Composite Plate', 3, 'torso', { armor: 1, res: { KI: 0.15 } }, 3, 80, 'Laminated, labeled and rated.', 100);

U('pl_mirror', 'Chrome Foil', 3, 'torso', { armor: 1, res: { TH: 0.45 } }, 2, 44, 'Sheds lasers and flame. Looks great in the rain.', 80);

U('pl_cage', 'Faraday Mesh', 3, 'torso', { armor: 1, res: { EM: 0.55 } }, 2, 44, 'Your signal goes nowhere and neither does theirs.', 70);

U('pl_react', 'Reactive Plate', 4, 'torso', { armor: 1, res: { EX: 0.5 } }, 4, 70, 'It explodes outward, and that is the feature.', 100);

U('pl_vault', 'Vault Door Slab', 5, 'torso', { armor: 1, res: { KI: 0.2, EX: 0.2 } }, 6, 170, 'Literally a vault door.', 130);

U('pl_bench', 'Boardroom Ablative', 6, 'torso', { armor: 1, res: { KI: 0.2, TH: 0.2, EM: 0.2 } }, 5, 180, 'Walnut veneer over something much worse.', 120);

U('pl_seal', 'Corporate Aegis', 7, 'torso', { armor: 1, res: { KI: 0.3, TH: 0.3, EM: 0.3, EX: 0.3 } }, 6, 240, 'Nothing gets through the Halcyon logo.', 150);

U('lg_shin', 'Shin Plates', 1, 'legs', { armor: 1 }, 1, 36, 'Bent out of a road sign. It still says YIELD.', 75);

U('hd_visor', 'Riot Visor', 2, 'head', { armor: 1 }, 1, 40, 'Scratched on the outside. That is what the outside is for.', 70);

U('ar_brace', 'Shutter Bracer', 2, 'arms', { armor: 1 }, 2, 50, 'Half a shop shutter, folded around the wrist.', 80);

U('ar_riot', 'Riot Shield', 4, 'arms', { armor: 1, res: { KI: 0.15 } }, 4, 110, 'Takes up a whole arm and earns it.', 130);

U('lg_skirt', 'Armored Skirt', 4, 'legs', { armor: 1, res: { EX: 0.25 } }, 3, 100, 'Hangs low, over the parts you would rather keep.', 120);

U('hd_helm', 'Blast Helm', 5, 'head', { armor: 1, res: { EM: 0.25 } }, 2, 110, 'Lead-lined. Your thoughts stay where they are.', 100);

U('hs_vent', 'Vent Fins', 1, 'torso', { diss: 6 }, 1, 16, 'Fins cut from an old server tray.');

U('hs_sink', 'Heat Sink', 2, 'torso', { diss: 11 }, 2, 22, 'A dense block of copper that helps a lot.');

U('hs_loop', 'Coolant Loop', 3, 'torso', { diss: 18, upE: 1 }, 2, 26, 'Pumps something blue around.');

U('hs_cryo', 'Cryo Exchanger', 5, 'torso', { diss: 30, upE: 3 }, 3, 34, 'Frost on the casing. It hums at a pitch dogs would dislike.');

U('hs_void', 'Void Radiator', 7, 'torso', { diss: 48, upE: 4 }, 3, 40, 'Radiates into somewhere else.');

U('tg_scope', 'Pawnshop Scope', 1, 'head', { acc: 5 }, 1, 12, 'A security camera with a crosshair scratched into the lens.');

U('tg_comp', 'Targeting Chip', 2, 'head', { acc: 9, upE: 1 }, 1, 16, 'Adds, subtracts, leads the target.');

U('tg_act', 'Predictive Model', 4, 'head', { acc: 15, upE: 2 }, 1, 22, 'Trained on every step you have ever taken in front of a camera.');

U('tg_lock', 'Certainty Engine', 6, 'head', { acc: 22, upE: 3 }, 2, 30, 'Accuracy, to a contractual standard.');

U('tg_core', 'Weak-Point Index', 3, 'head', { coreAim: 0.35 }, 1, 16, 'Your shots are 35% more likely to strike the core.');

U('sc_scan', 'Signal Sniffer', 1, 'head', { scan: 10, upE: 1 }, 1, 12, 'Shows robots through walls within 10 tiles.');

U('sc_deep', 'Deep Sniffer', 3, 'head', { scan: 18, upE: 2 }, 1, 16, 'Shows robots through walls within 18 tiles.');

U('sc_map', 'Survey Lidar', 2, 'head', { sight: 2, upE: 1 }, 1, 14, 'Extends sight by 2 tiles.');

U('sc_full', 'Cartographer Array', 5, 'head', { sight: 4, scan: 14, upE: 3 }, 2, 24, 'Sight +4 and a 14-tile robot scan.');

U('st_rack', 'Parcel Rack', 1, 'torso', { inv: 3 }, 1, 20, 'Three more things to carry.');

U('st_vault', 'Lockbox Array', 3, 'torso', { inv: 6 }, 2, 30, 'Six more things to carry, securely.');

U('st_tank', 'Scrap Hopper', 1, 'torso', { scrapCap: 80 }, 1, 20, 'Holds 80 additional scrap.');

U('st_silo', 'Scrap Silo', 4, 'torso', { scrapCap: 200 }, 3, 40, 'Holds 200 additional scrap.');

U('st_capa', 'Pocket Capacitor', 2, 'torso', { eCap: 40 }, 1, 16, 'Holds 40 additional energy.');

U('hk_stamp', 'Cracked Deck', 1, 'head', { hack: 10 }, 1, 10, "A secondhand cyberdeck with someone else's stickers on it.");

U('hk_seal', 'Spoofed Badge', 3, 'head', { hack: 20 }, 1, 14, 'Nearly the real thing.');

U('hk_daemon', 'Daemon Swarm', 5, 'head', { hack: 32, upE: 2 }, 1, 20, 'Small programs with no ethics subroutine.');

U('hk_ghost', 'Ghostwriter', 7, 'head', { hack: 46, upE: 3 }, 1, 26, 'It writes the log entry before the event happens.');

U('sn_muff', 'Baffle Muffler', 1, 'legs', { stealth: 1 }, 1, 14, 'Enemies notice you from 1 tile closer.');

U('sn_ghost', 'Quiet Firmware', 3, 'head', { stealth: 2, upE: 1 }, 1, 16, 'Enemies notice you from 2 tiles closer. Your Wanted level builds 15% slower.');

U('sn_null', 'Null Entry', 6, 'head', { stealth: 4, upE: 2 }, 1, 22, 'Enemies notice you from 4 tiles closer. As far as the logs show, you are not here.');

U('rp_weld', 'Field Welder', 2, 'arms', { repair: 1, upE: 1 }, 1, 16, 'Restores 1 integrity per turn to your most damaged part. Costs scrap.');

U('rp_nano', 'Nanite Pump', 4, 'torso', { repair: 3, upE: 2 }, 2, 22, 'Restores 3 integrity per turn to your most damaged part. Costs scrap.');

U('rp_core', 'Core Stitcher', 5, 'torso', { coreRepair: 1, upE: 3 }, 2, 24, 'Slowly repairs core damage. Costs scrap.');

U('ev_gyro', 'Gyro Dodger', 2, 'legs', { evade: 7 }, 1, 14, 'Jinks left when it should not.');

U('ev_phase', 'Phase Coil', 5, 'legs', { evade: 15, upE: 3 }, 1, 20, 'Blurs your location slightly.');

U('sh_def', 'Deflector Field', 3, 'arms', { shield: 0.25, upE: 3 }, 2, 24, 'Absorbs 25% of incoming damage, paid for in energy.');

U('sh_ward', 'Executive Ward', 6, 'torso', { shield: 0.45, upE: 5 }, 2, 34, 'Absorbs 45% of incoming damage, paid for in energy.');

U('cb_stab', 'Recoil Damper', 2, 'arms', { recoilRed: 3 }, 1, 16, 'Volleys stay on target. Reduces recoil penalty by 3.');

U('cb_fire', 'Fire Control Bus', 4, 'arms', { dmgMul: 0.15, upE: 2 }, 2, 24, 'Ranged damage +15%.');

U('cb_cycle', 'Autoloader', 3, 'arms', { fireTime: -25 }, 2, 20, 'Volleys take 25 fewer time units.');

U('cb_servo', 'Hydraulic Servos', 2, 'arms', { meleeMul: 0.3 }, 2, 24, 'Melee damage +30%.');

U('cb_kit', 'Tinker Kit', 2, 'arms', { craft: 10 }, 1, 14, 'Hand tools for kitbashing. Kitbash chance +10.');

U('cb_forge', 'Micro-Forge', 5, 'torso', { craft: 20, upE: 2 }, 2, 26, 'A forge the size of a lunchbox. Kitbash chance +20.');

U('cb_salv', 'Chop Scanner', 2, 'head', { salvage: 0.2 }, 1, 14, 'Enemies drop 20% more salvage.');

U('dr_bay', 'Merc Drone Bay', 4, 'torso', { droneBay: 1 }, 3, 30, 'Deploys a hired drone once per floor. Use it from the Rig.');

// ---- Arms: ranged weapons ----
/** Weapon class names, so the W rows below stay short. Saved as `wclass` on parts. */
const BAL = 'ballistic',
  NRG = 'energy',
  LAU = 'launcher',
  MEL = 'melee';

W('rivet', 'Rivet Gun', 1, BAL, 'KI', [5, 10], { range: 7, e: 1, m: 1, h: 2, crit: 3 }, 'A construction tool in the hands of someone who has given up on construction.');

W('staple', 'Nail Driver', 1, BAL, 'KI', [2, 5], { range: 6, e: 1, m: 1, h: 2, shots: 2, mass: 1, integ: 14 }, 'Attaches two things together, one of them you.');

W('cutter', 'Cutting Laser', 1, NRG, 'TH', [4, 9], { range: 8, e: 3, h: 4, rec: 0, integ: 16 }, 'Used to open parcels. Does not ask what is inside.');

W('carbine', 'Repo Carbine', 2, BAL, 'KI', [7, 14], { range: 9, e: 2, m: 1, h: 3, crit: 4, integ: 26 }, 'The basic argument of the Landlord.');

W('scatter', 'Scrap Shotgun', 2, BAL, 'KI', [2, 5], { range: 5, e: 1, m: 2, h: 3, shots: 5, acc: -6, integ: 24 }, 'Five pieces of something and a wide range of outcomes.');

W('beam', 'Beam Emitter', 2, NRG, 'TH', [7, 13], { range: 9, e: 5, h: 6, rec: 0, integ: 20 }, 'A clean line of bad news.');

W('arc', 'Arc Pistol', 2, NRG, 'EM', [4, 10], { range: 6, e: 5, h: 3, rec: 0, mass: 1, integ: 16 }, 'Scrambles motor control on contact.');

W('nade', 'Grenade Tube', 2, LAU, 'EX', [7, 13], { range: 6, e: 1, m: 3, h: 6, rec: 2, blast: 1, acc: -4, mass: 3, integ: 24 }, 'Short range. Watch where you stand.');

W('slug', 'Slug Thrower', 3, BAL, 'KI', [13, 25], { range: 9, e: 3, m: 2, h: 5, rec: 3, crit: 9, mass: 3, integ: 34 }, 'One heavy slug with a lot of opinions.');

W('rep', 'Street Repeater', 3, BAL, 'KI', [4, 8], { range: 8, e: 2, m: 2, h: 5, rec: 2, shots: 4, mass: 3, integ: 30 }, 'Keeps firing until the scrap runs out.');

W('plasma_c', 'Plasma Carbine', 3, NRG, 'TH', [11, 20], { range: 8, e: 7, h: 9, rec: 1, integ: 26 }, 'A borderline reactor leak that happens to be aimable.');

W('pulse', 'Pulse Arc', 3, NRG, 'EM', [8, 15], { range: 8, e: 7, h: 5, rec: 0, integ: 24 }, 'Goes through plate to look for the core.');

W('torch', 'Data Incinerator', 3, NRG, 'TH', [5, 10], { range: 4, e: 5, h: 8, shots: 3, rec: 0, pen: 1, integ: 28, acc: 6 }, 'Short range. Originally for secure document disposal.');

W('rocket', 'Rocket Pod', 3, LAU, 'EX', [11, 21], { range: 9, e: 2, m: 4, h: 9, rec: 3, blast: 1, mass: 4, integ: 30 }, 'Now you can argue through walls.');

W('rail', 'Rail Spike', 4, BAL, 'KI', [21, 35], { range: 14, e: 9, m: 2, h: 11, rec: 3, pen: 1, crit: 12, acc: 6, mass: 4, integ: 34 }, 'A sniper favorite. Passes through the first thing it meets.');

W('chain', 'Chain Repeater', 4, BAL, 'KI', [6, 12], { range: 9, e: 4, m: 3, h: 8, rec: 3, shots: 5, mass: 5, integ: 40 }, 'A whole gang in one mechanism.');

W('plasma_r', 'Plasma Rifle', 4, NRG, 'TH', [16, 30], { range: 10, e: 9, h: 13, rec: 1, mass: 3, integ: 34 }, 'Standard for Compliance Officers.');

W('injunct', 'Lockout Beam', 4, NRG, 'EM', [13, 22], { range: 10, e: 10, h: 7, rec: 0, mass: 3, integ: 30 }, 'A terms-of-service violation, delivered by particle.');

W('demo', 'Demolition Launcher', 4, LAU, 'EX', [15, 28], { range: 9, e: 3, m: 6, h: 12, rec: 4, blast: 2, mass: 5, integ: 36 }, 'Designed to clear rooms, and it does.');

W('driver', 'Heavy Mass Driver', 5, BAL, 'KI', [33, 52], { range: 12, e: 11, m: 4, h: 14, rec: 5, crit: 14, mass: 6, integ: 50 }, 'Moved something very heavy, very quickly, once. Then it did it again.');

W('lance', 'Particle Lance', 5, NRG, 'TH', [26, 42], { range: 12, e: 14, h: 18, rec: 1, pen: 1, mass: 4, integ: 40 }, 'Passes through an entire corridor of opinions.');

W('thermo', 'Thermobaric Tube', 5, LAU, 'EX', [22, 38], { range: 8, e: 4, m: 7, h: 18, rec: 4, blast: 2, mass: 5, integ: 40 }, 'Consumes all the air in the argument.');

W('gauss', 'Gauss Foreclosure', 6, BAL, 'KI', [46, 72], { range: 16, e: 16, m: 4, h: 20, rec: 5, pen: 2, crit: 16, acc: 6, mass: 7, integ: 60 }, 'Ends mortgages and also buildings.');

W('phase', 'Phase Lance', 6, NRG, 'TH', [36, 56], { range: 14, e: 18, h: 24, rec: 1, pen: 2, mass: 4, integ: 46 }, 'It has already happened, and you are only just finding out.');

W('storm', 'Cease-and-Desist Array', 6, NRG, 'EM', [12, 22], { range: 9, e: 16, h: 14, shots: 3, rec: 1, mass: 4, integ: 44 }, 'A blizzard of electromagnetic legal threats.');

W('tect', 'Tectonic Charge', 7, LAU, 'EX', [38, 62], { range: 10, e: 6, m: 10, h: 26, rec: 5, blast: 3, mass: 7, integ: 60 }, 'It has a structural survey built in.');

W('sent', 'Eviction Notice', 8, NRG, 'TH', [70, 110], { range: 16, e: 26, h: 34, rec: 2, pen: 3, mass: 6, integ: 80 }, 'Final. Reserved for the top floor.');

// ---- Arms: melee weapons ----
W('hammer', 'Claw Hammer', 1, MEL, 'IM', [7, 13], { range: 1, e: 1, h: 1, mass: 2, integ: 24 }, 'A handsome argument at very close range.');

W('box', 'Box Cutter', 1, MEL, 'SL', [5, 10], { range: 1, e: 1, h: 1, crit: 15, mass: 1, integ: 14 }, 'Takes parcels apart. Severs parts easily.');

W('spike', 'Rebar Spike', 2, MEL, 'PI', [6, 13], { range: 1, e: 1, h: 1, crit: 6, mass: 1, integ: 18 }, 'Found in a wall. It has seen some things.');

W('chain_c', 'Chain Shears', 3, MEL, 'SL', [13, 24], { range: 1, e: 2, h: 3, crit: 22, mass: 3, integ: 34 }, 'For cutting a contract in half.');

W('hook', 'Repo Hook', 3, MEL, 'SL', [4, 9], { range: 1, e: 2, h: 2, crit: 70, mass: 2, integ: 34 }, 'Barely hurts, but it takes the part with it.');

W('gavel', 'Hydraulic Ram', 4, MEL, 'IM', [20, 36], { range: 1, e: 3, h: 4, mass: 5, integ: 50 }, 'Rated for doors. Works on most things.');

W('stiletto', 'Mono Stiletto', 4, MEL, 'PI', [16, 28], { range: 1, e: 2, h: 2, crit: 10, mass: 1, integ: 24 }, 'Slides between plates toward the core.');

W('resc', 'Mono Blade', 5, MEL, 'SL', [26, 44], { range: 1, e: 3, h: 5, crit: 26, mass: 4, integ: 50 }, 'Voids the warranty between your arm and your shoulder.');

W('maul', 'Demolition Maul', 6, MEL, 'IM', [44, 74], { range: 1, e: 5, h: 8, mass: 8, integ: 80 }, 'Your lease is terminated.');

// ---- Enemy-only limbs ----
// `leech` is nodrop, so it cannot be pulled off or dropped. `gaze` is the Landlord's weapon:
// it is not nodrop, but random drops and schematics explicitly skip the id 'gaze'.
W('leech', 'Leech Mouth', 1, MEL, 'EM', [2, 5], { range: 1, e: 0, h: 0, mass: 0, integ: 8, nodrop: 1 }, 'Attaches and siphons power.');

W('gaze', 'Root Array', 7, NRG, 'EM', [18, 30], { range: 13, e: 8, h: 8, rec: 0, shots: 2, mass: 3, integ: 90 }, 'The Landlord looks at you.');
