/**
 * Shared JSDoc type definitions for Deathstack. This file contains comments only. It is not in
 * `src/manifest.json`, is never built or run, and exists so that the doc comments in every other
 * file can refer to `Part`, `Bot`, `Machine`, `Item`, `GameMap`, `GameState`, `PartDef`, `BotDef`
 * and `BotStats` by name.
 *
 * SAVE COMPATIBILITY: all of the global `G` (GameState) is saved with `JSON.stringify(G)`, and so
 * is every field of the Part, Bot, Machine, Item and GameMap objects inside it. Renaming or
 * removing any field listed here breaks existing saves. `src/ui/saves/validate.js`
 * (`checkState`, `checkPart`, `checkMachine`) checks imported saves against these shapes, and
 * `STATE_VERSION` in `src/ui/saves/slots.js` must be bumped for an incompatible change. The one
 * exception is `Bot.st` (BotStats): it is saved too, but `loadState` recomputes it with `derive`.
 *
 * Internal names that differ from the screen (kept because saves use them): `scrutiny` = Exposure,
 * `strata`/`depth` = levels of the tower, `magistrate` = the Landlord, `lectern` = Root console,
 * `docs` = data shards, `fw` = firmware, `chassis` = frame, `reading` = final room,
 * `clauses` = hard terms, `ratify` = between-levels upgrade, `prov` = provenance, `orig` =
 * original starting part. Time is in ticks: `G.clock` counts ticks and 100 ticks is one normal
 * action (`advance(100)` in actions.js).
 */

/**
 * A part instance: an attached, carried, held or floor-lying piece of a robot. It is a copy of a
 * `PartDef` (made by `makePart` in engine/parts.js) plus the per-instance fields below. Stat
 * fields beyond the ones listed here come straight from the def and differ by kind; the ones
 * listed are the ones the engine reads. Affixes (data/affixes.js) edit these in place.
 *
 * @typedef {Object} Part
 * @property {string} id key into `PART_DEFS`; never changes
 * @property {number} uid unique number within the run (from `G.uid`); goes into page markup, so it
 *   must be a whole number
 * @property {string} name display name without affix prefixes (use `partName(p)` for the full one)
 * @property {'head'|'torso'|'arms'|'legs'} slot where on the body it goes
 * @property {'power'|'drive'|'gear'|'weapon'} kind what it does; decides which of the stats below
 *   it has
 * @property {number} tier 1 to 8; how advanced it is, used for drops and shop pricing
 * @property {number} integ current integrity (hit points); the part is destroyed at 0
 * @property {number} max integrity ceiling. Damage-wear and repair can lower or restore it
 * @property {number} [baseMax] the ceiling before field repair wore it down (field-repair.js)
 * @property {number} mass weight; heavier than the drive's support slows the robot
 * @property {number} bulk weight of this part when a hit on its body slot picks what to strike
 *   (default 20 if missing). Higher means it soaks more hits
 * @property {boolean} on true if the part is switched on and counts toward stats
 * @property {boolean} over true if overclocked (stronger output, extra heat, see `derive`)
 * @property {string} prov provenance: where it came from, shown on the part sheet
 * @property {boolean} [orig] true for an original starting part of the player (the Theseus
 *   firmware counts the non-original ones)
 * @property {boolean} [stolen] true while a thief robot carries it after a knockdown
 * @property {string} [affix] key into `AFFIXES` for the prefix rolled at creation
 * @property {string} [refit] key into `AFFIXES` for a prefix added at a Fabricator
 * @property {number} [gen] POWER: energy generated per tick-step
 * @property {number} [cap] POWER: energy capacity added
 * @property {number} [heat] POWER: heat produced while running
 * @property {string} [ptype] DRIVE: drive type key into `DRIVE_INFO` (legs, wheels and so on)
 * @property {number} [time] DRIVE: ticks per move for this drive
 * @property {number} [sup] DRIVE: support, the mass the drive carries before slowing down
 * @property {number} [me] DRIVE: energy per move
 * @property {number} [mh] DRIVE: heat per move
 * @property {string} [wclass] WEAPON: weapon class: ballistic, energy, launcher or melee
 * @property {string} [dt] WEAPON: damage type code (KI kinetic, TH thermal, EM electromagnetic,
 *   EX explosive, IM impact, SL slashing, PI piercing; see `DMG_INFO`)
 * @property {[number, number]} [dmg] WEAPON: min and max damage per shot (a copy, safe to edit)
 * @property {number} [range] WEAPON: reach in tiles
 * @property {number} [e] WEAPON: energy per shot
 * @property {number} [m] WEAPON: scrap per shot
 * @property {number} [h] WEAPON: heat per shot
 * @property {number} [acc] WEAPON: accuracy bonus. GEAR: accuracy bonus to the whole robot
 * @property {number} [rec] WEAPON: recoil per shot, which lowers accuracy of later shots in a volley
 * @property {number} [shots] WEAPON: shots fired per volley
 * @property {number} [blast] WEAPON: blast radius in tiles, 0 for none
 * @property {number} [pen] WEAPON: number of extra robots a shot passes through
 * @property {number} [crit] WEAPON: percent chance a kinetic or slash hit severs a part
 * @property {number} [armor] GEAR: 1 if this is a plating part (cannot be severed, soaks hits)
 * @property {Object<string, number>} [res] GEAR: resistance 0 to 1 per damage type code
 * @property {number} [upE] GEAR: upkeep energy per tick-step while on
 * @property {number} [diss] GEAR: heat dissipation bonus
 * @property {number} [scrapCap] GEAR: scrap carrying capacity bonus
 * @property {number} [eCap] GEAR: energy capacity bonus
 * @property {number} [hack] GEAR: hacking skill bonus
 * @property {number} [scan] GEAR: scanner range
 * @property {number} [sight] GEAR: vision range bonus
 * @property {number} [stealth] GEAR: stealth bonus
 * @property {number} [repair] GEAR: self-repair of parts
 * @property {number} [coreRepair] GEAR: self-repair of the core
 * @property {number} [evade] GEAR: evasion bonus
 * @property {number} [shield] GEAR: fraction of damage shielded (0 to 1)
 * @property {number} [recoilRed] GEAR: recoil reduction
 * @property {number} [dmgMul] GEAR: added to the damage multiplier
 * @property {number} [fireTime] GEAR: change to ticks per volley
 * @property {number} [meleeMul] GEAR: added to the melee damage multiplier
 * @property {number} [salvage] GEAR: extra scrap from salvage
 * @property {number} [craft] GEAR: fabricator and kitbash skill
 * @property {number} [coreAim] GEAR: bonus when aiming at cores
 * @property {number} [droneBay] GEAR: 1 if it holds a deployable drone
 * @property {number} [inv] GEAR: extra inventory room
 */

/**
 * A row of `PART_DEFS` (data/parts.js): the template a Part is copied from. Same fields as
 * `Part` for stats, plus the ones below, minus the per-instance fields (uid, on, over, prov,
 * affix, refit, baseMax, orig, stolen). `makePart` deletes `text` from the copy.
 *
 * @typedef {Object} PartDef
 * @property {string} id key in `PART_DEFS`
 * @property {string} name display name
 * @property {number} tier 1 to 8
 * @property {'head'|'torso'|'arms'|'legs'} slot body slot
 * @property {'power'|'drive'|'gear'|'weapon'} kind what it does
 * @property {string} text flavour description (read through `partText(p)`, not copied to Parts)
 * @property {number} integ base integrity before the 1.5x multiplier in `makePart`
 * @property {boolean} [nodrop] true if it never drops randomly (story or boss parts)
 * @property {number} mass weight
 * @property {number} bulk hit weight within its slot (see `Part.bulk`)
 */

/**
 * A robot, including the player (`G.bots[0]`, with `isP` true). Created by `spawnBot` in
 * engine/bots.js or by `newGame` for the player. Lives in `G.bots` and in the `OCC` lookup.
 *
 * @typedef {Object} Bot
 * @property {number} id unique number within the run (the player is 1)
 * @property {string} kind key into `BOTS`, or 'player'
 * @property {string} name display name
 * @property {string} tag serial suffix like '-472' (empty for bosses and the player)
 * @property {string} g map glyph, one character
 * @property {string} c hex colour of the glyph
 * @property {string} fac faction: player, ally, civil, feral or estate (the hostile bots);
 *   decides who is hostile to whom (`hostile` in bots.js)
 * @property {string} ai behaviour key used by engine/ai.js: worker, collector, patrol, melee,
 *   hunter, sniper, swarm, thief, turret, boss or ally
 * @property {number} tier 1 to 8 power level
 * @property {number} x tile column; change only through `moveBot` so `OCC` stays in sync
 * @property {number} y tile row
 * @property {number} core core integrity (the robot dies at 0)
 * @property {number} coreMax core integrity ceiling
 * @property {number} [coreBase] player only: pre-knockdown ceiling, set by takedown.js
 * @property {Part[]} parts attached parts (the RIG)
 * @property {Part[]} held parts a non-player carries and drops on death
 * @property {number} ready tick at which it next acts
 * @property {number} heat current heat
 * @property {number} aware awareness of the player; above 0 means it is chasing or searching
 * @property {number} stun ticks of stun remaining
 * @property {number} corrupt corruption percent, 0 to 100; lowers accuracy and hack odds
 * @property {boolean} moved true if it moved on its last action (affects accuracy)
 * @property {number} squad squad number (0 for none), from `G.squadSeq`
 * @property {0|1} immobile 1 for turrets
 * @property {0|1} boss 1 for the Landlord
 * @property {boolean} [isP] true only for the player
 * @property {boolean} [dead] set when destroyed; the robot is also removed from `G.bots` at once,
 *   so only code holding an old reference sees this flag
 * @property {boolean} [dormant] asleep until woken (the boss, and sleeping bots)
 * @property {boolean} [disabled] knocked out but not destroyed; can be gutted
 * @property {number} [rebootAt] tick when a disabled bot comes back online
 * @property {boolean} [ang] a civilian that has been attacked and now fights back
 * @property {number} lastHit tick of the last hit it took
 * @property {0|1} [hunter] 1 if it is tracking the player by Exposure
 * @property {number} [seenP] 1 once it has seen the player
 * @property {Array<[number, number]>|null} [path] cached route to its goal
 * @property {number} [pathGoal] tile index the cached path leads to
 * @property {[number, number]|null} [last] last known player position
 * @property {[number, number]|null} [goal] wander destination
 * @property {[number, number]|null} [goalItem] floor item a collector is heading for
 * @property {number} [rot] the boss's weapon rotation counter, used only by `botFire` in ai.js
 * @property {boolean} [reported] a snitch drone that has already reported the player
 * @property {0|1} [thief] set on thieves that stole parts at a knockdown
 * @property {number} [trackUntil] tick until which a thief shows on the scanner
 * @property {boolean} [brown] player only: true while browned out (no power)
 * @property {Part[]} [inv] player only: carried parts (the bag)
 * @property {number} [energy] player only: current energy
 * @property {number} [scrap] player only: scrap carried
 * @property {{head: number, torso: number, arms: number, legs: number}} [slots] player only: how
 *   many parts each body slot holds
 * @property {BotStats} st derived stats; always recomputed by `derive(b)`, never edit by hand
 */

/**
 * A row of `BOTS` (data/robots.js): the template for a robot kind.
 *
 * @typedef {Object} BotDef
 * @property {string} name display name
 * @property {string} g map glyph
 * @property {string} c hex colour
 * @property {string} fac faction
 * @property {string} ai behaviour key
 * @property {number} tier 1 to 8
 * @property {number} core starting core integrity
 * @property {number} sight vision range in tiles
 * @property {string[]} parts part ids it spawns with
 * @property {string} desc description shown on its sheet
 * @property {boolean} [immobile] true for turrets
 * @property {boolean} [boss] true for the Landlord
 * @property {boolean} [carries] true if it holds one random part to drop
 * @property {boolean} [reports] true for snitch drones that raise Exposure on sight
 */

/**
 * A machine standing on the map. `type` is one of terminal, fab, repair, scrap, coolant, cap,
 * npc, lectern, lamp (see `MACHINE_TYPES` in validate.js). Created by `addMachine`.
 *
 * @typedef {Object} Machine
 * @property {string} type machine kind
 * @property {number} x tile column
 * @property {number} y tile row
 * @property {number} id 1-based position in `GameMap.mach` at creation
 * @property {string} [name] display name
 * @property {boolean} [dead] set when destroyed; `machAt` skips dead machines
 * @property {number} [tier] terminal and fab: level strength (depth + 1)
 * @property {number} [trace] terminal: how much trace the player has raised on it
 * @property {Object<string, number>} [used] terminal: hack commands already run (id to 1)
 * @property {string|null} [doc] terminal: key into `DOCS` of the data shard it holds
 * @property {string} [doc2] terminal: second data shard if several share the level
 * @property {boolean} [locked] terminal: locked out after too much trace
 * @property {string} [enc] npc: key into `ENCOUNTERS`
 * @property {boolean} [done] npc: the encounter has been played
 * @property {number} [charges] repair: part repair charges; coolant: vent uses left
 * @property {number} [coreCharges] repair: core repair charges
 * @property {number} [hp] cap (plasma tank): hit points before it explodes
 */

/**
 * Something lying on the floor in `GameMap.items`: either a part or a heap of scrap.
 *
 * @typedef {Object} Item
 * @property {number} x tile column
 * @property {number} y tile row
 * @property {Part} [part] the part, if this is a part drop
 * @property {number} [scrap] scrap amount, if this is a scrap heap (no `part`)
 */

/**
 * One level's map, `G.map`. Rebuilt by `buildLevel` (engine/mapgen.js) on entering a level.
 *
 * @typedef {Object} GameMap
 * @property {number[]} t tile type per tile, length MW*MH, index `x + y*MW`, values of `T`
 * @property {number[]} ex explored flag per tile (0 or 1)
 * @property {Object<number, number>} hp wall hit points by tile index, for walls being broken
 * @property {{x: number, y: number, w: number, h: number}[]} rooms room rectangles
 * @property {Item[]} items floor items
 * @property {Machine[]} mach machines
 * @property {{x: number, y: number, kind: string, seen: boolean}[]} traps traps; kind is alarm,
 *   blast, em or lien (tick trap); `seen` once the player has found it
 * @property {number} enteredAt `G.clock` when the level was entered
 * @property {number} doorsGiven set to 0 at creation; no other code reads it (appears unused)
 * @property {number} sx start tile column (the arrival stairs, tile DOWN)
 * @property {number} sy start tile row
 * @property {number} ux exit tile column (tile UP)
 * @property {number} uy exit tile row
 * @property {boolean} [exitKnown] true once the player has learned where the exit is
 * @property {{x: number, y: number, w: number, h: number}} [reading] final level only: the final
 *   room (Reading Room) rectangle
 * @property {Array<[number, number]>} [vaultDoors] vault door tiles on this level
 */

/**
 * The whole run state, the global `G`. Saved and loaded as JSON (`saveState`, `loadState`).
 * Created by `newGame` in engine/setup.js. `null` before a run starts.
 *
 * @typedef {Object} GameState
 * @property {number} v save format version (`STATE_VERSION`, currently 5)
 * @property {string} seed run seed text the player can share
 * @property {number} rs random generator state used by `R()`; changes on every roll
 * @property {number} uid last part uid handed out
 * @property {number} clock game time in ticks
 * @property {number} nextTick tick of the next world tick
 * @property {number} turns world ticks elapsed
 * @property {number} depth current level index into `STRATA`
 * @property {string} name player robot name
 * @property {string} body body style key
 * @property {string} eyeStyle eye style key
 * @property {string} color player hex colour
 * @property {string} chassis key into `CHASSIS` (the frame)
 * @property {string} difficulty key into `DIFFICULTY`
 * @property {string} mode death mode key into `GO_DOWN` ('iron' is permadeath)
 * @property {string} density enemy density key into `DENSITY`
 * @property {'kill'|'disable'} fireMode whether volleys destroy or only disable
 * @property {number} graceUntil tick until which the player is safe after a knockdown
 * @property {string[]} clauses hard terms (run modifiers) chosen at start, keys of `CLAUSES`
 * @property {string[]} fw firmware keys owned, keys of `FIRMWARE`; test with `has(id)`
 * @property {Bot[]} bots all robots; `bots[0]` is the player
 * @property {{t: number, text: string, cat: string}[]} log message log, at most 400 lines; `t`
 *   is in whole 100-tick units
 * @property {number} scrutiny Exposure (wanted level), 0 to 100
 * @property {number} nextHunt turn count at which the next hunter squad may be sent
 * @property {Object<string, *>} flags story and encounter flags (bossMet, bossPhase, brief, cup,
 *   droneDepth, droneDepthOld, habeasUsed, letter, magistrateDead, policy)
 * @property {string[]} docs data shard keys found, keys of `DOCS`
 * @property {number} seals forged certificates held (the internal name `seals` has nothing to do
 *   with the hex fire button); three are needed for one ending
 * @property {string[]} schem known part ids the player can fabricate (schematics)
 * @property {string} aim targeting aim: 'any', 'core' or a body slot
 * @property {Object<string, number>} sighted robot kinds the player has seen alive (kind to 1)
 * @property {Object<string, number>} seenBots robot kinds destroyed so far (kind to count), used
 *   by the DATA tab
 * @property {Object<string, *>} stats run statistics: kills (by kind), killTotal, partsLost,
 *   score, volleys, hacks, hackOk, attached, fabbed, maxDepth; later added on demand: stripped,
 *   disabled, gutted, patched, cannibal, welded, downs, kb
 * @property {GameMap} map current level
 * @property {number} nextBotId last bot id handed out
 * @property {number} [squadSeq] last squad number handed out
 * @property {number} [censusUntil] tick until which all robots show on the map (set by a terminal)
 * @property {{slots: number, fwChoices: string[], extraFirm: number}|null} [pending] the
 *   between-levels upgrade (ratify) offer waiting for the player
 * @property {Object|null} [pendingDown] summary of the last knockdown, shown on the down screen
 * @property {Object|null} [over] set when the run has ended in death (killer, depth)
 * @property {string} [ending] key of the ending reached, if any
 * @property {number} [savedAt] ms timestamp stamped by the UI when saving
 */

/**
 * The derived stats object `Bot.st`, rebuilt from parts, frame, firmware and hard terms by
 * `derive(b)` in engine/stats.js. Never saved by hand and never edited directly.
 *
 * @typedef {Object} BotStats
 * @property {number} eCap energy capacity
 * @property {number} gen energy generated per world tick (one decimal)
 * @property {number} scrapCap scrap carrying capacity
 * @property {number} diss heat dissipated per world tick
 * @property {number} sup support: how much mass the drive carries before slowing
 * @property {number} mass total mass of parts (plus half the bag for the player)
 * @property {number} sight vision range in tiles
 * @property {number} scan scanner range, 0 for none
 * @property {number} acc accuracy bonus
 * @property {number} hack hacking skill
 * @property {number} inv bag capacity
 * @property {number} evade evasion, rounded
 * @property {number} meleeMul melee damage multiplier, starts at 1
 * @property {number} dmgMul damage multiplier, starts at 1
 * @property {number} recoilRed recoil reduction
 * @property {number} fireTime change to ticks per volley
 * @property {number} salvage extra scrap from salvage
 * @property {number} shield fraction of damage shielded, 0 to 1
 * @property {Object<string, number>} res resistance 0 to 1 per damage type code
 * @property {number} repair part self-repair
 * @property {number} coreRepair core self-repair
 * @property {number} stealth stealth
 * @property {number} upE energy upkeep per world tick from gear that is on
 * @property {number} upH heat from running parts per world tick
 * @property {number} coreAim bonus when aiming at cores
 * @property {number} moveTime ticks per move, at least 25
 * @property {number} moveE energy per move
 * @property {number} moveH heat per move
 * @property {string|null} ptype key of the one drive type that is running
 * @property {number[]} idleDrives uids of drives that sit idle because another type is stronger
 * @property {number} droneBay 1 if a drone bay is installed
 * @property {number} [craft] fabrication skill, present only if some part gives it
 */
