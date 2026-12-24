# Save format

What Deathstack keeps in the browser, the two export file formats, every
rule that `src/ui/saves/validate.js` enforces, and what to do when the shape of the run state `G`
changes. Code lives in `src/ui/saves/` (`slots.js`, `files.js`, `migrate.js`, `validate.js`, `screen.js`) and
`src/ui/core.js` (`store`, `saveNow`).

## 1. What the browser stores

All keys are in `localStorage` and are prefixed `deathstack.` by the `store` helper in
`src/ui/core.js`. Reads and writes are wrapped in try/catch, so a browser that blocks storage
makes the game work without saving instead of crashing. `store.set` returns false on failure.

| Full key | Written by | Contents |
| --- | --- | --- |
| `deathstack.save` | `saveNow()` in `core.js` | The autosave: `JSON.stringify(G)` of the current run. |
| `deathstack.slot1`, `slot2`, `slot3` | `writeSlot` and `ACT.impSlot` in `screen.js` | A manual slot: the same JSON as the autosave. |
| `deathstack.cfg` | `saveCfg()` in `core.js` | The settings object `CFG` (skin, hand, dial, volumes, tile size, hints seen, and so on). Defaults are in `DEF_CFG`. |
| `deathstack.archive` | `addArchive` in `screens/story.js` | Array of at most 30 past-run records, newest first: name, frame, result, depth code, score, seed, difficulty. |

Notes:

- The UI calls the autosave `autosave`, but it is stored under the key `save`. `slotStoreKey`
  in `slots.js` does the translation. Slots use their own names (`slot1` to `slot3`) as keys.
- The autosave is written when the tab is hidden, on `pagehide`, and shortly after play events
  (`saveSoon`). It is deleted when the run ends for good (a permadeath death, picking an ending, or
  "Abandon the run"); a normal defeat in reboot mode keeps it. Slots and
  exported files are never deleted by the game.
- A run state has a version number in `G.v`. See section 6.
- The game was called Deadstack before 1.0. `adoptOldStorage()` in `core.js` copies `deadstack.*` keys to
  the new names once, if there is nothing newer.
- The Android app keeps the time of its last update check in `deathstack.updateCheck`.

## 2. Export file formats

Both formats are JSON, pretty-printed with one-space indent, and share a wrapper:

- `format`: always the string `deathstack-save` (`SAVE_FORMAT`). Files from before 1.0 say `deadstack-save` and are
  still accepted.
- `formatVersion`: the version of the wrapper, currently `1` (`SAVE_FORMAT_VERSION`). This is
  separate from the run-state version `G.v`.
- `kind`: `run` or `backup`.
- `game`: `Deathstack` (informational only, never checked).
- `exportedAt`: ISO date-time string.

### Run file (`kind: "run"`)

Made by `makeRunFile`; named like `deathstack-NAME-L3-T412-2026-11-04-1507.json`. It holds one
complete run. `summary` is for humans and is ignored on import (the importer recomputes it from
`state`).

```json
{
 "format": "deathstack-save",
 "formatVersion": 1,
 "kind": "run",
 "game": "Deathstack",
 "exportedAt": "2026-11-04T15:07:12.000Z",
 "summary": { "name": "ROOK", "frame": "Scrapper", "level": "L3 Name", "turns": 412 },
 "state": { "v": 5, "seed": "K3F9Q", "depth": 2, "bots": [ "..." ], "map": { "...": "..." } }
}
```

(`summary` is shortened here. The real one has the fields returned by `summarize` in
`slots.js`. `state` is the whole `G`.)

### Backup file (`kind: "backup"`)

Made by `makeBackupFile` ("Export everything"); named `deathstack-backup-YYYY-MM-DD-HHMM.json`.
It holds every stored run that exists, keyed `autosave`, `slot1`, `slot2`, `slot3`, plus the
settings and past runs, for moving to another device.

```json
{
 "format": "deathstack-save",
 "formatVersion": 1,
 "kind": "backup",
 "game": "Deathstack",
 "exportedAt": "2026-11-04T15:07:12.000Z",
 "runs": { "autosave": { "v": 5, "...": "..." }, "slot2": { "v": 5, "...": "..." } },
 "settings": { "skin": "neon", "hand": "right", "tile": 30, "seen": {} },
 "archive": [ { "name": "ROOK", "frame": "Scrapper", "result": "Died", "depth": "L3", "score": 120, "seed": "K3F9Q", "diff": "Normal" } ]
}
```

### A third accepted shape

`parseImport` also accepts a bare run state (an object with `v` and `bots` and no `format`) and
wraps it as a run file. This lets players paste what an older build wrote.

## 3. Import pipeline

1. `importFileObj` refuses a picked file larger than `MAX_IMPORT` (8 MiB) before reading it.
   Pasted text goes straight to step 2.
2. `parseImport(text)` throws `SaveError` with a plain reason, or returns a checked preview.
3. `importPreview` shows the preview. Nothing is stored or loaded until the player confirms.
4. Confirmed runs are stored with `JSON.stringify(importView.state)`, or played via `playState`
   (which loads a deep copy). A confirmed backup is written key by key by `ACT.impRestore`.

Slots and the autosave go through `checkState` too, so there is one way in for every saved run.

## 4. Validation rules

Every failure throws `SaveError`. The message completes the sentence "That file could not be
imported because ...", so each reason below is the text the player sees.

### 4.1 File level (`parseImport`)

| Rule | Reason shown | Guards against |
| --- | --- | --- |
| Text length at most `MAX_IMPORT` | "the file is too large to be a save" | A huge file freezing the page in `JSON.parse` or filling storage. |
| A leading byte-order mark is stripped, then it must parse as JSON | "it is not valid JSON" | Random or truncated files; BOM from some editors. |
| Result must be an object | "it is not a Deathstack save" | Files that are valid JSON but a number, string or null. |
| `format` must equal `deathstack-save`, or the old `deadstack-save` (bare states excepted) | "it is not a Deathstack save" | Importing another program's JSON. |
| `formatVersion` must not exceed `SAVE_FORMAT_VERSION` | "it was made by a newer version of the game" | A file whose layout this build cannot understand. |
| `kind` must be `run` or `backup` | "it is not a Deathstack save" | Unknown or missing kinds. |
| In a backup, each run is checked separately; failures are skipped and listed | "Skipped because they failed checks" on the preview | One bad slot ruining a whole backup. |

### 4.2 Run state (`checkState`)

Checks run in this order, and the first failure stops everything.

| Rule | Reason shown | Guards against |
| --- | --- | --- |
| State must be a non-array object | "it has no run in it" | Wrong JSON shape. |
| `v` greater than `STATE_VERSION` | "it was made by a newer version of the game" | State with fields this build does not know. |
| `v` not equal to `STATE_VERSION` after `migrateState` has run (also when missing) | "it was made by an older, incompatible version of the game" | Old shapes with no migration. See section 6. |
| Deep scan, see 4.3 | "it contains text the game cannot accept" and similar | Markup injection, prototype pollution, stack overflow. |
| Not `over` and not `ending` | "that run has already finished" | Loading a dead or finished run into play. |
| `depth` is an integer in `0` to `STRATA.length - 1` | "its level is invalid" | Reading a missing level entry (`STRATA[depth]` is used everywhere). |
| `chassis` is in `CHASSIS`, `difficulty` is in `DIFFICULTY` | "its frame or difficulty is invalid" | Missing table entries. |
| `clauses`, `fw`, `docs`, `schem` are arrays and every entry exists in `CLAUSES`, `FIRMWARE`, `DOCS`, `PART_DEFS` | "its upgrade or record lists are damaged" | Unknown ids that would hit `undefined.name` in the UI. |
| `rs`, `clock`, `nextTick`, `turns`, `scrutiny`, `nextHunt`, `seals` are finite numbers | "its counters are damaged" | `NaN` and `Infinity`, which break the random generator and the turn clock. |
| `color` matches `#rrggbb` (`HEX`) | "its robot color is invalid" | Colors are written into `style` attributes and canvas fills; a crafted value could add CSS or attributes. |
| `flags` and `stats` are objects, `log` is an array | "its run data is damaged" | Crashes on first write to these. |
| `map.t` and `map.ex` have exactly `MW * MH` (64 x 64) entries; every tile is an integer 0 to 10; `rooms`, `items`, `mach`, `traps` are arrays and there is at least one room | "its map is damaged" | Out-of-range indexing, unknown tile kinds (`T` has values 0 to 10). |
| Each floor item has integer in-bounds `x`, `y` and either a valid part or a finite `scrap` amount | "a floor item is damaged" | Items drawn off the map or with no usable content. |
| Each machine passes `checkMachine`, see 4.5 | "a machine is damaged" and similar | Same. |
| Each trap has integer in-bounds `x`, `y` | "a trap is damaged" | Same. |
| `aim` is in `AIMS` | "its targeting mode is invalid" | Unknown called-shot mode. |
| `mode` (if present) is in `GO_DOWN`; `density` (if present) is in `DENSITY`; `fireMode` (if present) is `kill` or `disable` | "its settings are invalid" | Unknown option keys. |
| `pendingDown` (if present) has array `parts`, `kept`, `issued` | "its takedown data is damaged" | Crashes when the player is stripped after a defeat. |
| `pending` (if present) has integer `slots` and `fwChoices`, an array of known firmware ids | "its level-up data is damaged" | Crashes on the between-levels upgrade screen (`ratify`). |
| `bots` is a non-empty array whose first entry is the player (`isP`) | "it has no player robot" | `player()` returning the wrong or missing robot. |
| Each robot has integer in-bounds `x`, `y` | "a robot is off the map" | Reading outside the occupancy grid. |
| No two robots on one tile | "two robots share a tile" | The occupancy map holds one robot per tile; duplicates would make one invisible and untargetable. |
| Each robot has an integer `id`, finite `core`, `coreMax` above 0, finite `ready`, and a `parts` array | "a robot is damaged" | `NaN` timing and hit points. |
| Every non-player robot's `kind` exists in `BOTS` | "it lists a robot this version does not have" | `BOTS[kind]` being undefined. |
| A robot's optional color `c` matches `HEX` | "a robot color is invalid" | Same as `color` above. |
| Every part of every robot (`parts` and `held`) passes `checkPart` | "a part is damaged" and similar | See 4.4. |
| The player has array `inv`, finite `energy` and `scrap`, and a `slots` object | "the player robot is damaged" | Crashes in the HUD. |
| Every `inv` part passes `checkPart` | as above | As above. |
| `slots.head`, `torso`, `arms`, `legs` are integers 0 to 60 | "its slots are damaged" | Huge slot counts that make the RIG tab render thousands of rows. |
| Trial load, see 4.6 | "it would not load" | Anything the shape checks missed. |

### 4.3 Deep text scan (`scan`)

`scan` walks the whole state, including every robot, part and log line. It rejects:

- any string that contains `<`, or is longer than 2000 characters;
- any string that contains `"`, unless it sits under a key named `text` (log lines are the only
  place a double quote is allowed, and the Log sheet escapes them);
- the object keys `__proto__`, `constructor` and `prototype`;
- nesting deeper than 12 levels (arrays count as a level).

Reasons: strings from a state end up in HTML built by template literals, in `data-a` attributes
and in inline `style` values. `<` blocks tags. `"` blocks breaking out of an attribute value.
The length cap stops layout-breaking or memory-hungry text. The three keys block prototype
pollution when objects are merged or cloned. The depth cap stops a deeply nested file from
overflowing the call stack in `scan` or in `JSON.stringify` later.

### 4.4 Parts (`checkPart`)

| Rule | Reason shown | Guards against |
| --- | --- | --- |
| Part is an object | "a part is damaged" | Wrong shape. |
| `id` exists in `PART_DEFS` | "it lists a part this version does not have" | Parts removed or renamed in a later version. |
| `slot` and `kind` equal the definition's; `integ` and `max` are finite; `max` above 0 | "a part is damaged" | A weapon claiming to be a power part, `NaN` health, divide-by-zero in integrity bars. |
| `uid` is an integer | "a part is damaged" | Uids are written into `data-a="bagPick:<uid>"` and similar attributes. A non-number could inject attribute text. |
| `baseMax` (if present) is finite and above 0 | "a part is damaged" | `NaN` in repair math. |
| `dt`, `ptype` and `wclass` equal the definition's | "a part is damaged" | Edited damage types or drive classes that the combat code indexes by name. |
| `affix` and `refit` (if present) exist in `AFFIXES` | "a part is damaged" | Unknown modifier ids. |
| If the definition has `dmg`, the part has a two-number `dmg` array | "a weapon is damaged" | Weapons that crash the damage roll. |

### 4.5 Machines (`checkMachine`)

All machines need an integer in-bounds `x`, `y` and a `type` from `MACHINE_TYPES`; `id`, if
present, must be an integer ("a machine is damaged"). Then, by type:

- `terminal`: `used` is an object, `tier` and `trace` are finite, and `doc` and `doc2`, if
  present, are keys of `DOCS` ("a terminal is damaged").
- `npc`: `enc` is a key of `ENCOUNTERS` ("a character on the map is damaged").
- `repair`: `charges` and `coreCharges` are finite ("a repair bay is damaged").
- `coolant`: `charges` is finite ("a coolant vent is damaged").
- `cap`: `hp` is finite ("a capacitor is damaged").

These fields are read by the machine sheets without further checks. `fab`, `scrap`, `lectern`
and `lamp` need nothing beyond the common checks.

### 4.6 The trial load

The last step of `checkState` makes a deep copy, runs `loadState` on it, calls `derive` on every
robot, builds the player's sprite, and asks the engine for a terminal command list. Any
non-`SaveError` exception becomes "it would not load". A `finally` block puts back the game
that was running (`G`, plus `OCC` and `SCAN` when there was none), so validating an import while
playing does not disturb the current run. This catches combinations the shape checks cannot
see. It does not simulate turns, so a state may still misbehave later.

### 4.7 Settings and past runs in a backup

`sanitizeCfg` keeps only keys that exist in `DEF_CFG` and whose type matches the default's type
(a boolean stays a boolean). `seen` is skipped. Then it removes unknown choices: `skin` must be
in `SKINS`, `hand` is `left` or `right`, `dial` is `s`, `m` or `l`, `motion` is `full` or `low`,
`deck` must be `dock`; `tile` is clamped to 14 to 46, and `volume` and `musicVol` to 0 to 1. This
stops a file from adding settings the game does not define, or from setting a skin name that
`SKINS` does not define, which `applyCfg` writes to `data-skin` and the renderer indexes.

`sanitizeArchive` keeps at most 30 records. Each record is rebuilt from six known fields, each
turned into a string and cut to 120 characters, and `score` must be a finite number or becomes
0. This matters because the Past runs screen prints `score` without escaping, so it has to be a
number. The strings are escaped when shown.

Known gap: the `seen` object in a backup's settings (the list of tips already shown) is accepted
as is when it is an object. It is only used as `CFG.seen[key]` flags, so the risk is low, but it
is not scanned.

## 5. Why strict validation matters

An imported file is untrusted text that the game will later put into HTML. The UI is built with
template literals and `innerHTML`, and values from `G` appear in text, in `data-a="name:arg"`
attributes read by the click handler, and in `style` attributes. The game escapes text it
prints (`esc()`), but it does not and cannot escape everything it concatenates into attributes,
because it assumes `G` is well formed. A hand-edited save with a part uid of `1" onmouseover="...`
or a color of `red;background:url(...)` would otherwise run script or restyle the page in the
player's session. Players share saves, so this is a realistic attack: someone posts a "lucky
seed" file.

Strict validation also keeps corrupt saves from causing crashes that are hard to recover from:
a `NaN` in the turn clock, a robot on a missing tile, or an unknown part id would throw inside
the draw loop, and since the game autosaves, the bad state would load again on every launch.
Checking at the boundary means the rest of the code can keep treating `G` as trusted.

So: be strict. Prefer rejecting a good but odd save over accepting a dangerous one, and when you
add a field to `G` that reaches HTML, add a rule for it here.

## 6. When the shape of `G` changes

`G` is saved with a plain `JSON.stringify`, so any change to a saved field changes the save
format. Follow this checklist.

1. **Decide whether old saves can still load.** Adding an optional field that the code treats
   as absent when missing is safe; no version bump. Renaming or removing a field, changing its
   meaning or units, or adding a required field that old saves lack is not safe.
2. **For an incompatible change, raise `STATE_VERSION`** in `src/ui/saves/slots.js` and `v` in `newGame`
   (`src/engine/setup.js`) together.
3. **Write a migration** in `src/ui/saves/migrate.js`, keyed by the version it starts from, and keep the
   old ones. `checkState` runs them before its checks, so every way of loading a save gets them. Version
   4 to 5, which moved parts to body slots, is there as an example. Before you change anything, save a
   few real runs from the current version into `test/fixtures/` and load them in `test/engine/migrate.js`.
4. **Update `src/types.js`** (the `GameState`, `Bot`, `Part`, `Machine`, `Item` and `GameMap`
   shapes) and the comments that describe them.
5. **Update `validate.js`.** Add a rule for every new field that the UI reads or that reaches
   HTML: type, range, and membership in the data table it indexes. Remember `scan` already
   covers all strings, so you only need type and range rules.
6. **Change `SAVE_FORMAT_VERSION`** only if the wrapper itself changes (new top-level keys such
   as `runs` or `settings`). Older builds will refuse a higher number with "made by a newer
   version", which is the intended behavior. Keep reading all earlier wrapper versions.
7. **Settings (`CFG`):** add the key and its default to `DEF_CFG` in `src/ui/core.js`. If the
   value is constrained, add a clamp or membership check in `sanitizeCfg`. An unknown or
   mistyped key is silently dropped on import.
8. **Test** by exporting a run before the change and importing it after, by importing a
   hand-edited file with a quote, a `<`, a huge number and a missing field, and by loading a
   slot written by the old build.
