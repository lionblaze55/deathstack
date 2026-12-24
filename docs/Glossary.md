# Glossary

The story changed while the game was being made. Internal names were kept wherever they appear in save files or would
touch hundreds of lines, so the code sometimes uses a different word from the screen.

**Renaming these needs a migration for existing saves.** See [Save format](Save-format.md).

| In the code | On screen | Meaning |
| --- | --- | --- |
| `scrutiny`, `scr` | Exposure | Wanted level. High values send hunting squads. |
| `seal`, `#seal` | Hex fire button | The big fire control. Also `drawSeal`, `bindSeal`. |
| `helm`, `#helm` | Movement dial | The wedge-shaped directional control. |
| `rack` | RIG tab | Parts currently attached to the player. |
| `inv` | BAG tab | Parts carried but not attached. |
| `strata`, `depth` | Levels | The floors of the tower. `G.depth` is the current one. |
| `chassis` | Frame | Starting body chosen in the creator. |
| `fw` | Firmware | A perk chosen each level. |
| `doctrine` | Boot firmware | The firmware chosen at the start. |
| `clauses` | Hard terms | Optional run modifiers. |
| `docs` | Data shards | Story collectibles. |
| `codex`, `file` | DATA tab | Shards, robot notes, manual and stats. |
| `ratify` | Upgrade screen | The between-levels screen for slots and firmware. |
| `magistrate` | The Landlord | The final boss. `G.flags.magistrateDead`. |
| `lectern` | Root console | The terminal in the final room. |
| `reading` | Final room | The room where the ending is chosen. |
| `seals`, `G.seals` | Certificates | Collected to unlock a different ending. |
| `bailiff`, `bail1`, `bail2`... | Cops | Robot ids. `bailiff` is also a frame id. |
| `lien` | Ticks | Small leech robots. |
| `docket` | Snitch Drone | Reports the player. |
| `prov` | Provenance | Where a part came from, shown on its card. |
| `orig` | Original | A part the player started with. Counted by endings. |
| `fac` | Faction | Which side a robot is on. |
| `mass`, `sup` | Mass, support | Weight of parts against what the legs can carry. |
| `gen`, `eCap` | Generation, energy capacity | Energy per tick, and how much is stored. |
| `diss` | Dissipation | Heat lost per tick. |
| `slot` | Head, torso, arms, legs | Where on the body a part goes. |
| `kind` | Power, drive, gear, weapon | What a part does. |
| `bulk` | Bulk | How likely a part is to take a hit that lands on its slot. |
| `aware` | Eyes and corner brackets | How long a robot keeps hunting you. 0 means it has not noticed. |
| `integ`, `max` | Integrity | A part's current and maximum health. |
| `frac` | Fraction | Starting condition of a new part, from 0 to 1. |

Short forms: `P`, `D`, `U`, `W` are the row helpers in `data/parts.js` for power, drive, gear and weapon
parts. `T` is the tile-type table, `MW`/`MH` the map size, `R()` the seeded random number, `V` the camera
and view state in `render/view.js`, `$` is `document.getElementById`, and `esc` escapes text for HTML.
