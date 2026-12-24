# Maintainer notes

Things worth knowing before you change something, found while working on the code.

## Odd, but left alone

| Where | What happens |
| --- | --- |
| `engine/ai.js`, `botFire`; `engine/actions.js`, `attackBot` | With a melee weapon and a target next to them, robots and the player always use it, even with guns switched on. |
| `engine/bots.js`, `hostile` | `hostile(civil, feral)` is false but `hostile(feral, civil)` is true, so the order of the arguments matters. Residents don't fight back against ferals. |

## Traps

- **The state version is in two places:** `STATE_VERSION` in `ui/saves/slots.js` and `v` in `newGame` in
  `engine/setup.js`. Change them together, and add a migration.
- **A double quote or `<` in a saved name makes that save invalid.** `scan()` in `ui/saves/validate.js` rejects them. Part
  names, robot names, stranger names and `prov` strings are all saved.
- **Part numbers are copied when a part is created.** Rebalancing a table doesn't reach parts in existing saves, and
  `makePart` multiplies `integ` by 1.5, so players see 1.5 times the number in `data/parts.js`.
- **Changing a part's slot needs a migration.** Saves hold the slot, and the validator compares it with the table.
- **Some ids are named directly in code.** Deleting them breaks the game. The lists are in the headers of `data/parts.js`
  and `data/robots.js`.
- **Firmware and hard terms do nothing by themselves.** Each id is checked by name through `has('id')` or `clause('id')`,
  so a new table row needs engine code too.
- **Level content is tied to level index.** `SQUADS`, `HUNT_SQUADS`, `DOCS` and `ENCOUNTERS` use it, and a level index with
  no squad crashes `populate()`. Music tracks `l0` to `l7` must also cover every level, or `Music.tick` throws.
- **Handlers valid only while a sheet is open.** Several `ACT.*` handlers in `ui/sheets/item.js` and
  `ui/sheets/machines.js`, such as `itAttach`, `hack` and `cool`, are assigned inside `open*` and close over one part or
  machine.
- **Sheets are drawn above full screens,** so that the update popup can show on the title screen. `showScreen` closes any
  open sheet first.
- **Some engine actions trust the UI.** `ratifyFirm`, `ratifySlot` and some `runEncounter` cases don't check their input
  again.
- **The sprite cache key must list every spec field.** If `paintRobot` starts reading a new field, add it to `spriteKey`,
  or two different looks will share one image.
- **`--dial` in the stylesheet is overridden.** `applyCfg()` sets it inline, so the `tokens.css` default and the
  `responsive.css` overrides don't apply once the script runs.
- **Tutorial progress is keyed by step id** in `CFG.seen`. Renaming a step shows it again to existing players.
- **The manual repeats numbers by hand.** `manualHTML` in `ui/sheets/data.js` quotes heat thresholds, reboot time and more,
  as does [How to play](How-to-play.md). Update both if the rules change.
- **The updater calls the page by name.** `UpdateBridge.kt` calls `Updates.onChecked` and the other `on*` functions in
  `ui/updates.js`, so renaming one side alone breaks updates without an error.

## Not used by anything

`DRIVE_INFO.noise`, `AFFIXES.worn.minTier`, `G.flags.droneDepthOld` and `doorsGiven` are never read. The `.rowicon`,
`.pick` and `.strip-more` styles are never rendered. They can all go.
