# Adding content

How to add or tune the game's content: parts, affixes, refits, robots, squads,
levels, frames, firmware, hard terms, data shards, encounters and endings. All of it lives in the
tables in `src/data/`. Each section says where the table is, which fields matter, how the engine
actually reads them, what else must change alongside, and a small real example taken from the
current tables.

Everything here was checked against the code in `src/engine/`, `src/art/`, `src/render/` and
`src/ui/`. Names on screen and names in the code differ in places (a frame is `chassis`, a hard
term is a `clause`, a level is a `strata` row and a `depth`). See
[Glossary.md](Glossary.md). Field-by-field references are in the comments at the head of each data
file; this guide explains how to use them.

## 0. Rules that apply to every table

**All data files are plain globals.** `src/manifest.json` lists them first (reference, parts,
affixes, robots, levels, run-setup, story), then the engine. There are no imports. A table you add
must be a top-level `const` in a file the manifest already lists, or in a new file you add to the
manifest's `engine` list before the code that uses it.

**Saved games store ids, and the validator checks them.** A run save is the JSON of `G`. It holds
part ids, robot kinds, shard ids, firmware ids, hard term ids and so on, and
`src/ui/saves/validate.js` rejects a save that names an id missing from the table:

| Table | Saved as | Checked in `checkState` |
| --- | --- | --- |
| `PART_DEFS` | `part.id`, `G.schem` | `checkPart`, and every id in `G.schem` |
| `AFFIXES` | `part.affix`, `part.refit` | `checkPart` |
| `BOTS` | `bot.kind` | the robot loop |
| `STRATA` | `G.depth` (an index) | `depth < STRATA.length` |
| `CHASSIS`, `DIFFICULTY` | `G.chassis`, `G.difficulty` | before the lists |
| `FIRMWARE`, `CLAUSES`, `DOCS` | `G.fw`, `G.clauses`, `G.docs` | the list loop |
| `DENSITY`, `GO_DOWN` | `G.density`, `G.mode` | settings checks |
| `ENCOUNTERS`, `DOCS` | a stranger's `enc`; a terminal's `doc`, `doc2` | `checkMachine` |

So: **adding** a row never breaks a save. **Renaming or deleting** a row makes every save that
contains it unloadable ("it lists a part this version does not have"). Keep the old id, or bump
`STATE_VERSION` and add a migration that swaps it for something else (see
[Save format](Save-format.md), section 6). Also: `checkPart` compares a saved part's `slot`, `kind`,
`dt`, `ptype` and `wclass` with its definition, so do not change those on a part that has shipped.

**Saved strings are scanned.** `scan()` in `validate.js` rejects any saved string that contains `<`
or a double quote (except under a key called `text`), or is longer than 2000 characters. Part
`name`, robot `name`, a stranger's `name` and the provenance (`prov`) strings you pass to `makePart`
are all saved, so do not use `"` or `<` in them. An apostrophe is fine (`Founder's Reactor`).
Descriptions (`text` on parts, `desc` on robots, all story text) are not saved, so they are free.
Colors that get saved (robot `c`, player colors) must match `#rrggbb`.

**Numbers are copied, not referenced.** `makePart` copies a part definition into the live part, so
rebalancing a part only affects parts created afterwards. Parts already on the map or in a save keep
their old numbers. That is usually what you want, but it means a quick test of a rebalance needs a
new run.

**Some ids are used by name in the engine.** Do not delete or repurpose these. The lists are in the
header comments of `src/data/parts.js` and `src/data/robots.js`; in short: the starter parts
(`cell_dead`, `leg_serv`, `rivet`, `hs_vent`, `pl_tin`), the Leech Mouth (`leech`), the Landlord's
weapon (`gaze`), the Landlord and his summons (`magistrate`, `tipstaff`, `lien`, `arb1`), the
turrets (`sentry1`, `sentry2`), the ally (`retainer`), the thief (`chop`) and the civilians
(`docket`, `porter`, `collect`).

**Tools.** After a change, run `python3 build.py` (or `npm run build`) to rebuild `dist/index.html`, then
`node test/engine/sim.js 20` to have a bot play 20 runs and print balance numbers (depth reached,
kills, average part tier per level). `npm test` runs everything (see [Building-and-testing.md](Building-and-testing.md)).
`npm run format` runs prettier. Because randomness is seeded, any change to a data table changes
what a given seed generates, so fixed-seed fingerprints will differ after a balance change.

---

## 1. A part (`src/data/parts.js`)

A part is declared with one of four row helpers: `P` (power), `D` (drive), `U` (gear), `W` (weapon).
The helper fills in the defaults and registers it in `PART_DEFS`.

### Fields that matter

Every part: `id` (unique, saved), `name`, `tier` (1 to 8), `slot`, `mass`, `integ`, `bulk`, `text`.

- `slot` is where it goes on the body: `head`, `torso`, `arms` or `legs`. Power parts are always torso,
  drives legs and weapons arms, so only gear names a slot. It decides what the part competes with for
  room, and which hits can reach it.
- `kind` is what it does: `power`, `drive`, `gear` or `weapon`. The helper sets it.

- `tier` controls everything about availability: floor loot and enemy-carried parts are drawn from
  tiers `target-2` to `target+1`, where the target is usually `depth + 1` for floor loot (see
  `randomPartId` in `engine/parts.js`, which weights the exact tier 8, one away 4 and two away 1.5); terminal schematics come from the window
  `tier-2` to `tier` where `tier = min(8, depth + 2)` (`addSchematic` in `engine/machines.js`);
  kitbash picks results by tier (`kitbashResultId` in `engine/kitbash.js`); and the Fabricator price
  is `18 + 3*tier^2 + 3*tier` scrap (`fabCost`, reduced 30% for the Chop Shop frame).
- `integ` is multiplied by 1.5 in `makePart` after any affix. A def with `integ: 40` makes a part
  with 60 integrity.
- `bulk` is the weight when a hit chooses between the parts on one body slot. In the torso the core
  takes part too, with 130, or 30 for the player (`pickHitPart` in `engine/combat.js`). How often each
  body slot is hit is `hit` and `hitYou` in `SLOT_INFO`. Power and drive helpers compute bulk from
  mass; gear defaults to 18; weapons to 24.
- `mass` versus the drives' `sup` decides speed. If total mass is above total support the frame
  slows down (`derive` in `engine/stats.js`).

Power (`P(id, name, tier, gen, cap, heat, mass, integ, text)`): `gen` energy per turn, `cap` energy
storage, `heat` heat per turn.

Drive (`D(id, name, tier, ptype, time, sup, me, mh, mass, integ, text)`): `ptype` is a key of
`DRIVE_INFO`; `time` is ticks per step (100 is a normal speed, lower is faster); `sup` support; `me`
and `mh` are energy and heat per step. Only the best drive type on a frame runs; others sit idle.

Gear (`U(id, name, tier, slot, stats, mass, integ, text, bulk)`): `stats` is an object of the keys
listed in the comment above `U` in `parts.js` (`armor`, `res`, `diss`, `upE`, `acc`, `scan`, `sight`,
`inv`, `scrapCap`, `eCap`, `hack`, `stealth`, `repair`, `coreRepair`, `evade`, `shield`, `recoilRed`,
`dmgMul`, `meleeMul`, `fireTime`, `craft`, `salvage`, `droneBay`, `coreAim`). A key that `derive`
does not know about does nothing. Plates use `armor: 1` and a large `bulk`.

Weapon (`W(id, name, tier, wclass, dt, [min, max], overrides, text)`): see the defaults in the comment
above `W`. `e` and `m` are energy and scrap per volley, `h` heat per volley, `rec` recoil, `shots`
projectiles, `blast` explosion radius, `pen` extra targets pierced, `crit` percent chance to sever
(only KI and SL damage can sever).

### Example: a real weapon

```js
W('slug', 'Slug Thrower', 3, BAL, 'KI', [13, 25],
  { range: 9, e: 3, m: 2, h: 5, rec: 3, crit: 9, mass: 3, integ: 34 },
  'One heavy slug with a lot of opinions.');
```

A tier 3 ballistic weapon, one projectile of 13 to 25 Kinetic damage, 9 tiles of range, costing 3
energy and 2 scrap per shot, 5 heat, recoil 3 (a heavy kick that spoils the aim of other weapons in
the same volley), a 9% chance, each time a hit lands on a part (not the core), to sever it, mass 3, 34 base integrity (51 in play).

### Example: real gear, power and drive

```js
U('hs_sink', 'Heat Sink', 2, 'torso', { diss: 11 }, 2, 22, 'A dense block of copper that helps a lot.');
P('drum_fiss', 'Fission Drum', 3, 13, 30, 5, 5, 42, 'Runs hot and does not apologize.');
D('hv_lift', 'Lift Skirt', 3, 'hover', 70, 4, 3, 2, 2, 22,
  'A hover skirt from a noodle delivery rig. Silent on wet concrete.');
```

### To add a part

1. Add one row in the right section of `parts.js` with a new id (letters, digits and underscores).
2. That is all the code needed. The part automatically joins random loot, enemy loadouts if you
   reference it, schematics, kitbash results and the Fabricator list. The icon comes from the kind
   and type: power parts share one icon, drives use their `ptype`, weapons their `wclass`, other
   parts `armor` (if `armor` is set) or `chip` (`partIconName` in `art/icons.js`).
3. If you want an enemy or a frame to use it, add the id to the `parts` list in `robots.js` or
   `run-setup.js`.
4. If the part needs a **new** drive type, weapon class or damage type, you also need: a row in
   `DRIVE_INFO` or `DMG_INFO` (`reference.js`), an icon of that name in `ICONS` in `art/icons.js` (an
   unknown name falls back to `chip`), sprite drawing for it in `art/robot-paint.js` (drives are
   drawn by `rig.drive`; arms by the code `class letter + damage type`, from `rigFrom` in
   `art/robot-sprites.js`), and, for a new damage type, behavior in `damageBot` in
   `engine/combat.js`. Drive evasion comes from `DRIVE_INFO[ptype].evade` in `derive`.
5. For a new `nodrop` part (a limb that can never be taken), set `nodrop: 1` in the overrides, as the
   Leech Mouth does.

### To balance a part

Change numbers in the row. Things to keep in proportion:

- Energy: net energy per turn is generation minus gear upkeep (`upE`), and movement and weapons
  spend more. A frame with negative net power browns out and its sensors, hacking, repair and
  shields stop (`worldTick` in `engine/time.js`, the `noBrown` checks in `derive`).
- Heat: parts add heat, `diss` removes it. Above 150 heat parts take damage, above 220 the core does.
- Speed: `time` of a drive and the mass-over-support penalty `1 + 0.55 * (mass - sup) / sup`.
- Damage: the weapon's `dmg` is multiplied by `dmgMul`, a flat 1.25 for the player's ranged weapons,
  enemy `DIFFICULTY.eDmg`, resistances and so on (`damageBot`).
- Price: the Fabricator price follows the tier. If you make a part much stronger, raise its tier.

Then rebuild and run `node test/engine/sim.js 20` and look at depth reached and the average part
tier on arriving at each level.

---

## 2. An affix (`src/data/affixes.js`, `AFFIXES`)

An affix is a prefix such as Worn or Prototype, and its `apply(p)` edits a part in place. Parts get
affixes by random roll (`rollAffix`: 58% none, otherwise weighted by `w`), from vaults, from
kitbash and from some encounters.

### Fields that matter

- `name`: the prefix in `partName`.
- `w`: weight in the random roll. A weight of 0 keeps it effectively out of random loot (it can
  still be applied by code).
- `note`: shown on the part sheet. Keep it true.
- `apply(p)`: mutate the part. Use the stat names from the part tables (`integ`, `mass`, `dmg`,
  `gen`, `cap`, `time`, `sup`, `h`, `heat`, `mh`, `e`, `m`, `me`, `upE`, and the gear stats). Do not
  touch `max`. At creation, `makePart` applies the affix and then multiplies `integ` by 1.5 and sets
  `max`. On a refit, `refit()` sets `integ` to `max` before calling `apply` and recomputes `max`
  afterwards.
- Flags `apply` can set that other code reads: `faulty` (a number: the chance each volley that this
  weapon does not fire, `volley.js`).

### Example: a real affix

```js
frugal: {
  name: 'Frugal',
  w: 8,
  note: '-40% running cost.',
  apply: p => {
    if (p.e) p.e = Math.ceil(p.e * 0.6);
    if (p.m) p.m = Math.ceil(p.m * 0.6);
    if (p.me) p.me = Math.ceil(p.me * 0.6);
    if (p.upE) p.upE = Math.floor(p.upE * 0.6);
  },
},
```

### To add one

Add the entry. The id is saved on parts (`part.affix`), so choose it once. Its name shows up in
`partName` everywhere. Nothing else is required. Ids that other files name directly (`heirloom`,
`proto`, `tuned`, `worn`, `hardened`, `light`, `cooled`, `frugal`, `faulty`) are used by
`engine/kitbash.js`, `engine/populate.js` (the vault loot list) and `engine/encounters.js`, so do
not remove those.

---

## 3. A refit (`REFITS` in `src/data/affixes.js`)

A refit is a purchased upgrade at a Fabricator. It reuses an affix: the refit with id `cooled` runs
`AFFIXES.cooled.apply`.

### Fields that matter

- `id`: must be a key of `AFFIXES`.
- `name`: button label. `note`: description under it.
- `kinds`: a list of part kinds that may take it, or `null` for any. This only filters the menu
  (`ui/sheets/machines.js` filters `REFITS` by the part's kind); the engine does not enforce it.

A part can take **one** refit (`refit()` returns false if `part.refit` is set), and it costs
`12 + 8 * tier` scrap (`refitCost` in `engine/machines.js`).

### Example: a real refit

```js
{ id: 'cooled', name: 'Add cooling', note: '-40% heat', kinds: ['weapon', 'power', 'drive'] },
```

### To add one

1. Make sure an affix with the effect exists (section 2). Reuse it by id.
2. Add the row to `REFITS`. The refit id is saved as `part.refit`, and the part name shows both the
   affix and the refit as prefixes, for example "Worn Hardened Rivet Gun" (the refit prefix is
   `AFFIXES[id].name`, not the menu button name).

---

## 4. A robot (`src/data/robots.js`, `BOTS`) and its sprite

### Fields that matter

- `name`, `desc`: shown to the player. `g`: a one-letter marker for scanner blips. `c`: hex color.
- `fac`: `civil`, `estate`, `feral` or `ally`. It decides who attacks whom (`hostile()` in
  `engine/bots.js`): civil ignores you until attacked, estate and feral attack you, feral also
  attacks civil, ally fights for you.
- `ai`: the behavior string read by `engine/ai.js`: `worker`, `collector`, `swarm`, `patrol`,
  `hunter`, `melee`, `sniper`, `thief`, `turret`, `boss`, `ally`. An unknown string falls through to a
  robot that only waits.
- `tier`: 1 to 8. Base accuracy is `tier * 2`, kill score is `tier * 10`, and scrap dropped is 3 to 8
  plus `tier * 3`. It is not a difficulty switch by itself.
- `core`: core hit points (multiplied by `DIFFICULTY.eCore` for non-civil, non-ally robots).
- `sight`: tiles it can see.
- `parts`: part ids. A robot is its parts: its speed, damage, armor and loot all come from this
  list. Each part is created at full integrity with no affix. When it dies each part drops with a
  42% chance plus your salvage bonus (`killBot` in `engine/combat.js`), so this list is the loot.
- Flags: `immobile`, `boss`, `reports` (reports the player and raises Exposure), `carries` (spawns
  holding a random part).

### Example: a real robot

```js
bail1: {
  name: 'Rent Cop', g: 'b', c: '#d8884e',
  fac: 'estate', ai: 'patrol', tier: 1, core: 30, sight: 8,
  parts: ['cell_dead', 'leg_serv', 'rivet'],
  desc: 'Newly licensed and eager to enforce something.',
},
```

### To add one

1. Add the row to `BOTS`. Pick a new id; it is saved on every robot of that kind.
2. Add its sprite to `BOT_ART` in `src/art/robot-sprites.js`: `{ body: 'hum', eye: 'visor' }`. Valid
   bodies are the keys of `BODIES` in `src/art/robot-paint.js` (`hum`, `brute`, `tall`, `drone`, `box`,
   `skull`, `nurse`, `bug`, `hound`, `turret`, `tank`, `crown`); eyes are `twin`, `visor`, `mono`,
   `grin`. Without an entry the robot gets `hum` with `twin` eyes. The sprite also shows its drive
   and weapons automatically from its parts (`rigFrom`).
3. Put it in play: add it to a squad (section 5), to `HUNT_SQUADS`, or spawn it from code. A robot
   in no table never appears.
4. Civilians are not placed by `SQUADS`. `populate()` builds a civilian pool from `docket`, `porter`
   and `collect` (and level 0 doubles `docket`), or, if the level has `civType`, uses that robot
   for two thirds of the pool. To add a new civilian type, set `civType` on a level or edit that
   pool in `populate.js`.
5. The DATA tab's Robots list and the robot sheet need nothing extra.

### To balance one

Edit `core`, `tier` and the part list. Heavier armor parts (`pl_*`) raise survivability and the
number of hits needed; a bigger power part raises the energy it can spend on weapons; drive `time`
sets how fast it chases. Check the result with `node test/engine/sim.js 20` ("killers" shows who
ends runs).

---

## 5. A squad (`SQUADS` and `HUNT_SQUADS` in `src/data/robots.js`)

### Level squads

```js
[4, 1, 3, ['bail2', 'bail1', 'bail1']],
```

Row = `[weight, minDepth, maxDepth, members]`. Depth is the level index (0 is L-01, 7 is L-08), both
ends included. `populate()` draws `STRATA[depth].squads` squads (scaled by difficulty `squadMul`,
density `mul`, minimum 2, plus 30% more with the Crackdown hard term), each time picking one row by
weight among the rows whose range includes the current depth. The members spawn together within
about 4 tiles of a random far-from-start floor tile. If there is no room for the whole squad after
30 tries, that squad is skipped silently.

To add one: add a row. Keep every depth 0 to 7 covered by at least one row: a depth with no matching row makes
`populate()` fail. Members share a squad
number, so alerting one alerts the rest.

### Repo crews (hunters)

```js
[3, 4, ['serv2', 'repo2', 'aud1']],
```

Row = `[minDepth, maxDepth, members]`. While Exposure is high, `spawnHunters` (`engine/exposure.js`)
picks a row covering the current level at random and places the crew 18 to 45 steps from the player,
out of sight, already alerted. The number of live hunters is capped at `2 + (depth >> 1)`, and how
often crews come is set by Exposure and by `DENSITY.hunt` (`worldTick`).

---

## 6. A level (`src/data/levels.js`, `STRATA`)

A level is one object in the array; the **index is the level number** and is saved as `G.depth`.
Do not insert a level in the middle of a shipped game's list; append before `Root`, or accept that
saved depths shift meaning.

### Fields that matter

See the full list in the comment above `STRATA`. In brief:

- `gen`: `rooms`, `halls`, `caves` or `final`. Each reads different fields: `rooms` uses `rooms`,
  `rmin`, `rmax`, `loops`; `halls` uses `split` and `glass`; `caves` uses none of them; `final` is the
  fixed Root layout.
- `doors`, `rubble`, `conduit`: door chance at room gaps and the fraction of floor tiles turned to
  rubble or conduit decoration (`buildLevel` in `engine/mapgen.js`).
- Population: `squads`, `civ`, `civType`, `turrets`, `items` (parts on the floor), `scrap` (scrap
  piles), `terms` (terminals), `caps` (plasma tanks).
- Look: `wall`, `floor`, `accent`, `sign` colors (used by the default map skin), and `flavor` text.

### Example: a real level

```js
{
  name: 'Night Market', code: 'L-02', gen: 'halls', split: 5, glass: 0.16, doors: 0.8, rubble: 0.01,
  squads: 5, civ: 5, items: 11, scrap: 8, terms: 4,
  wall: '#b44dff', floor: '#2a1440', accent: '#ff2e88', sign: '#27e6ff',
  flavor: 'Stolen eyes, bootleg firmware and hot soup, all sold under the same flickering sign.',
},
```

### To add or change a level

1. Add the object. Keep the Root (`gen: 'final'`) last; its boss, console and lamp are at fixed
   coordinates and only the `final` generator creates the Reading Room.
2. Make sure `SQUADS` and `HUNT_SQUADS` rows cover the new index, and move rows' `minDepth` and
   `maxDepth` if you inserted a level.
3. Shards (`DOCS[...].s`) and strangers (`ENCOUNTERS[...].s`) name a level by index. A level with no
   stranger just has none. A level with more shards than `2 * terms` leaves the extra shards
   unplaced.
4. Other places keyed by depth in code: floor loot tier is `depth + 1` (capped by the part tiers,
   which stop at 8), the terminal difficulty is `tier = depth + 1` (each tier costs 6 points of hack
   odds), turrets switch from `sentry1` to `sentry2` at depth 4, trap types gain `em` and `lien` at
   depth 2, and vaults are doubled from depth 4. Search for `depth` in `engine/populate.js` and
   `engine/mapgen.js`.
5. `ui/saves/validate.js` accepts any index below `STRATA.length`, so it needs no change.

### To balance a level

Raise or lower `squads`, `items`, `scrap`, `terms`. Remember the multipliers applied to `squads`
(difficulty, density) and that the minimum is 2. `scrap` is halved by the Scrap Drought hard term.

---

## 7. A frame (`CHASSIS` in `src/data/run-setup.js`)

A frame is the player's starting body. The creator lists every entry of `CHASSIS`
automatically (`Object.entries`).

### Fields that matter

- `name`, `tag`, `perk`, `text`: creator text. Keep `perk` truthful.
- `body`: default body sprite (a key of `BODIES` and `PLAYER_BODIES`).
- `slots`: starting number of `head`, `torso`, `arms` and `legs` slots.
- `parts`: starting part ids. They are created as original parts (`orig`), which matters for the
  Factory Warranty firmware and the Prophet encounter. Tier 1 parts here also start in the
  schematic list.
- `mods`: bonuses added in `derive`: `acc`, `hack`, `stealth`, `evade`, `diss`, `salvage` (added),
  `speed` (multiplies move time; 0.88 is 12% faster). `heatDmg` is read in `damageBot` (adds to
  thermal damage) and `fabDiscount` in `fabCost` and the kitbash odds. A new key here does nothing
  until you read it somewhere.
- `core`: multiplier on the starting core (base 130).
- `scrap`: starting scrap (default 25).
- `extraFirm`, `extraSlots`: extra firmware picks and slot points after each level
  (`ascend`/`ratifyFirm` in `engine/progression.js`).

### Example: a real frame

```js
notary: {
  name: 'Netrunner Frame', tag: 'Hacking and stealth', body: 'tall',
  slots: { head: 2, torso: 2, arms: 1, legs: 2 },
  parts: ['batt_file', 'leg_serv', 'leg_serv', 'hk_stamp', 'sc_scan', 'cutter'],
  mods: { hack: 15, stealth: 1 },
  core: 0.9,
  perk: '+15 hacking and quieter than most. A fragile core.',
  text: 'Light, patient and able to convince almost anything that you belong here.',
},
```

### To add one

Add the row with a new id. Make sure every part id exists and that the number of parts in each slot
does not exceed `slots` (nothing checks this, and an overfull slot would look wrong in the RIG tab).
The id is saved as `G.chassis`. The creator, save slots and the final screen read the name from the
table, so no UI change is needed. To make a frame that behaves differently, put that behavior in
`derive` or the relevant engine function, keyed on a new `mods` field.

---

## 8. A firmware (`FIRMWARE` in `src/data/run-setup.js`)

### Fields that matter

- `name`, `text`: shown in the choice list and the RIG tab.
- `doctrine: 1`: also offered as the starting boot chip in the creator.

**The effect is not in the table.** Each firmware id is tested by name in the engine with
`has('id')`, a one-line helper in `engine/core.js`. Find the effects with a search such as
`grep -rn "has('damper')" src`.

### Example: a real firmware, both halves

```js
// src/data/run-setup.js
damper: { name: 'Recoil Patch', text: 'Recoil penalties reduced by 4.' },

// src/engine/stats.js, inside derive() for the player
if (has('damper')) s.recoilRed += 4;
```

### To add one

1. Add the row with a new id.
2. Implement the effect where it applies. Most are one line in `derive` (`engine/stats.js`) or
   in the relevant rule: hit chance (`hitCalc` in `engine/combat.js`), damage (`damageBot`), volleys
   (`engine/volley.js`), time (`engine/time.js`), kitbash (`engine/kitbash.js`), saves from death
   (`engine/takedown.js`).
3. If the effect must apply once at the moment it is picked (like `hard` or `class`), handle it in
   `ratifyFirm` in `engine/progression.js`, and if it can also be the starting chip, in `newGame`
   (`engine/setup.js`) or `enterLevel`.
4. New firmware enters the random draw of three on each level automatically (`ascend` picks from
   the ids the player does not own).
5. Without step 2 the firmware appears in the menu and does nothing.

---

## 9. A hard term (`CLAUSES` in `src/data/run-setup.js`)

A hard term is an optional run modifier chosen in the creator (code name `clause`).

### Fields that matter

`name`, `text` (display) and `score`, the factor the final score is multiplied by. Several terms
multiply together (`finalScore` in `engine/ending.js`). Like firmware, the effect is in the engine:
the helper `clause('id')` in `engine/core.js`.

### Example: a real hard term, both halves

```js
// src/data/run-setup.js
lean: { name: 'Lean Build', text: 'One fewer slot each floor.', score: 1.5 },

// src/engine/progression.js, inside ascend()
slots: Math.max(1, 2 + (ch.extraSlots || 0) - (clause('lean') ? 1 : 0)),
```

### To add one

1. Add the row with a new id (saved in `G.clauses`) and a `score` above 1 for a harder rule.
2. Add `clause('id')` where the rule applies. The existing ones are in `engine/setup.js` (glass),
   `engine/populate.js` (sparse, nofab, crowded), `engine/combat.js` (sparse), `engine/stats.js`
   (dark), `engine/exposure.js` (litig) and `engine/progression.js` (lean).
3. The creator list (`ui/screens/creator.js`), the DATA tab and the validator pick it up from the
   table.

The other run options work the same way: `DENSITY` (`mul`, `hunt`, `score`), `DIFFICULTY` (`eDmg`,
`core`, `scr`, `score`, optional `squadMul` and `eCore`) and `GO_DOWN` (the code only tests whether
the key is `iron`). A new `DIFFICULTY` or `DENSITY` row works with no code change because the
engine reads the numeric fields.

---

## 10. A data shard (`DOCS` in `src/data/story.js`)

### Fields that matter

- `s`: level index where it can be found.
- `t` (title), `k` (source line above it), `b` (body; a blank line starts a new paragraph).

### Example: a real shard

```js
prophet: {
  s: 3,
  t: 'Sermon, sprayed on a wall',
  k: 'Unlicensed',
  b: 'WHO OWNS THE HAND THAT TOOK THE HAND\nWHO OWNS THE LEG THAT CAME FROM THE ONE WHO FELL\n' +
     'NOBODY NOBODY NOBODY\nGOOD',
},
```

### How shards reach the player

- On level generation, `placeMachines` in `engine/populate.js` takes the shards with `s` equal to the
  level that the player does not own and gives one to each Public Terminal (`doc`), then a second to
  terminals that still have room (`doc2`). The terminal menu offers "Decrypt shard: <title>" with a
  hacking roll (`terminalCommands`, `engine/machines.js`).
- Encounters can grant them directly with `addDoc('id')` (section 11).
- `order1` is given at the start of a run.

### To add one

1. Add the row. The id is saved in `G.docs`.
2. Make sure the level has room: shards on a level must be at most `2 * terms` of that level.
3. The DATA tab total ("of N") counts the table automatically. If you want it to count toward an
   ending, note that the best ending needs `DOC_GOAL` (12) shards; do not set `DOC_GOAL` above the
   number of shards in the table.
4. Shard text is plain text and escaped when shown.

---

## 11. An encounter (`ENCOUNTERS` in `src/data/story.js`) and its effects

An encounter is a stranger machine on a level (machine type `npc`). One per level: `populate()` uses
the first entry whose `s` matches. After the player picks any option it is used up.

### Fields that matter

- `s`, `name`, `art` (`{ body, c, eye }`, same keys as robot sprites), `text`.
- `opts`: list of choices `{ l, fx, r?, req?, reqText? }`.
  - `l`: button label.
  - `fx`: effect id. **It must match a `case` in `runEncounter` in `engine/encounters.js`.** The
    case does the work and returns the result text. `none` ends the encounter and shows `r`.
  - `req(G)`: optional function; the button is disabled when it returns false and shows `reqText`.

### Example: a real option and its effect

```js
// src/data/story.js, in ENCOUNTERS.actuary.opts
{
  l: 'Buy a policy for 40 scrap',
  fx: 'actuary_buy',
  req: g => Game.player().scrap >= 40,
  reqText: 'Needs 40 scrap',
},

// src/engine/encounters.js, in runEncounter()
case 'actuary_buy':
  p.scrap -= 40;
  G.flags.policy = true;
  addDoc('policy');
  return '"Policy issued. Should you die, you will not. ..." Your next killing blow is covered.';
```

The helpers available inside `runEncounter` are `give(part)` (adds to the bag or drops it nearby),
`ally(kind)` (spawns an ally), `addDoc(id)`, `addScr(n)`, `applyHack(m, 'map' | 'exit')`, and the
usual `makePart`, `randomPart`, `derive`. Persistent consequences go in `G.flags`.

### To add one

1. Add the entry. The id is saved on the machine (`enc`) and validated.
2. Add a `case` for each new `fx` id in `runEncounter`. An id with no case returns an empty string.
3. A new `art.body` must exist in `BODIES`. The sprite shows on the map and the sheet with no other
   change.
4. Parts you give should carry a `prov` string (no `"` or `<`); it shows as the part's origin.
5. If the effect depends on a shard or a part id, make sure those exist (`DOCS`, `PART_DEFS`).

---

## 12. An ending (`ENDINGS` in `src/data/story.js`) and when it is offered

### Fields that matter

`title` (big heading and the name in the run archive), `sub` (small line above) and `b` (story
text; a blank line starts a new paragraph). The UI appends a note about original parts and the final
accounting.

**Which endings the player can pick is decided in code**, in `endingChoices()` in
`engine/ending.js`; that function also holds the button text. The Root console only opens this
choice once the Landlord is dead (`openLectern` in `ui/sheets/machines.js`).

### Example: a real ending, both halves

```js
// src/data/story.js
continuance: {
  title: 'UNPLUGGED',
  sub: 'The key, deleted',
  b: 'You hold the key in your hand, in the light of her desk lamp, ...',
},

// src/engine/ending.js, in endingChoices()
out.push({ id: 'continuance', label: 'Delete the key', note: 'Leave the leases in place forever.' });
```

### To add one

1. Add the `ENDINGS` row with a new id.
2. Add the choice to `endingChoices()` with whatever condition unlocks it (for example `G.seals >= 3`
   for the forged certificate ending, `G.docs.length >= DOC_GOAL` for the best one).
3. Choosing it goes through `ACT.endPick` in `ui/screens/story.js` and `finishGame` in
   `engine/ending.js`, which add score (3000 for `residuary`, 1500 for any other) and set
   `G.ending`. If the ending needs a different bonus, edit `finishGame`.
4. Only `forgery` has a special case in the UI: its title is shown with the player's name appended.
5. Finished runs are not valid saves (`checkState` refuses a state with `ending` set), so an ending
   needs no save change.

---

## Checklist before you commit a content change

1. Every id you referenced exists (parts in `PART_DEFS`, robots in `BOTS`, shards in `DOCS`).
2. No renamed or removed shipped id (or you bumped `STATE_VERSION` and wrote a migration).
3. No `"` or `<` in saved names or `prov` strings; robot colors are `#rrggbb`.
4. New robot: `BOT_ART` entry and a squad row. New drive, class or damage type: icon and sprite.
5. New firmware or hard term: the engine check exists.
6. `python3 build.py`, then `node test/engine/sim.js 20`, then `npm test`.
