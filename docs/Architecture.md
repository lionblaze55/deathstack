# Architecture

How Deathstack is put together, and the rules that keep it working. Read this first, then
[Glossary](Glossary.md), since many internal names differ from what the player sees.

## The shape of the program

The game is plain browser JavaScript with no framework, no dependencies and no module system.
`build.py` joins every file listed in `src/manifest.json` into one `<script>`, inlines the CSS, and
writes one self-contained `dist/index.html`. The Android app in `app/` is a thin shell that shows that page.

```
 src/data      Content tables: parts, robots, levels, story. Plain data.
    ▲
 src/engine    The rules. Reads data, changes the state G. Never touches the page.
    ▲  Game.*             │ Hook.*      (engine calls, the UI decides what they do)
    │                     ▼
 src/ui        The page: HUD, dial, sheets, screens, saves, input.
 src/render    Draws the map on a canvas from G.
 src/art       Pixel robots and icons, generated from a robot's actual parts.
 src/audio     Synthesized sound and music. No audio files.
 src/web       Service worker, so the hosted game works offline.
 src/boot.js   Starts everything. Always last.
```

The one dependency rule that matters: **`src/engine` and `src/data` never touch the DOM.** That is why
whole games can run in Node, which every test of the rules depends on. The manifest's `engine` list
is exactly the part that runs headless.

## One global scope

Because all files become one script, every top-level name is visible everywhere, and there is no
`import` to follow. To find something, search for it. Two consequences:

- **Names must be unique across the whole project.** A second top-level `const foo` is a syntax error
  that stops the entire game from loading.
- **Order matters only for what runs at load time.** Function declarations are hoisted, so they can
  sit in any file. These do run in file order, as listed in the manifest:
  - `const` and `let` initializers, such as the rows in `data/parts.js`, which call `W(...)` and need
    `PART_DEFS` to exist already;
  - `document.addEventListener` calls, whose order decides which listener sees an event first;
  - `boot()`, the only thing that starts the game, once everything else is defined.

  `ACT.x = ...` and `Hook.x = ...` run at load too, but only store a function, so they can go anywhere.

## State: `G`

Everything about a run lives in one plain JSON object, the global `G`. Fields are described in
`src/types.js`. Three properties follow, and all three need protecting:

- **Saving is `JSON.stringify(G)`.** No field may hold a function, a `Map` or a reference that must
  stay shared after a reload. Robots and parts refer to each other by `id` and `uid`.
- **Renaming a field breaks existing saves** unless you add a migration. See [Save format](Save-format.md) before
  changing `G`.
- **Runs are reproducible.** Game rules take randomness only from `R()`, `rint()`, `pick()` and
  `wpick()`, seeded generators that keep their position in `G.rs`. Never call `Math.random()` in
  `src/engine`: it would break seed replays and the fingerprint tests. Cosmetic code may use it.

A few non-saved values sit beside `G` in `engine/core.js` and are rebuilt as needed: `VIS` and `SCAN`
(what is visible now), `OCC`, `DM` (distance map for chasing the player) and `FX` (effects waiting to
be drawn).

## Time

Time is counted in units on `G.clock`, and a normal turn is 100 units. Each robot has a `ready` value:
the time it next acts.

1. The player acts, through a `Game.*` call in `engine/actions.js`, `volley.js` and so on.
2. The action calls `advance(cost)` in `engine/time.js`, which moves the player's `ready` forward by `cost`.
3. `advance` repeatedly runs whichever robot has the lowest `ready` until none is due before the
   player, running `worldTick()` every 100 units along the way. `worldTick` handles power, heat,
   corruption, repair, Exposure decay and the hunter timer.
4. Fields of view are recomputed, and the UI is told to redraw through `Hook.change`.

A fast robot simply acts more often. There is no separate turn order.

## Robots and parts

The player and every enemy are the same kind of object, a `Bot` (`engine/bots.js`), and every part is
a `Part` created from a row of `PART_DEFS` (`engine/parts.js`). A robot's abilities are nothing but the
sum of what is attached to it: `derive(b)` in `engine/stats.js` rebuilds `b.st` from its parts. **Call
`derive` after anything that changes a robot's parts.**

A part has a `slot`, where it goes on the body (`head`, `torso`, `arms`, `legs`), and a `kind`, what it does (`power`,
`drive`, `gear`, `weapon`). Slots decide room and which hits can reach it; kinds decide which stats it has. A hit picks
a slot first (`slotHitWeights` in `engine/combat.js`), then a part in it by `bulk` (`pickHitPart`). Sprites follow the same idea: `art/` draws a
robot from the parts it actually has, so tearing an arm off shows.

## Talking between the engine and the UI

| Direction | Mechanism | Where |
| --- | --- | --- |
| Page to engine | Click on an element with `data-a="name:arg"` calls `ACT.name(arg, element)` | one listener in `ui/core.js` |
| UI to engine | `Game.someAction()`, the public API | `engine/api.js` |
| Engine to UI | `Hook.something()`, empty by default so the engine works alone | declared in `engine/core.js`, set in `ui/hooks.js` |
| Engine to renderer | `fx({...})` queues visual effects in `FX` | drained by `render/effects.js` |
| Engine to player | `log(text, kind)` writes to the log | shown by `ui/play/hud.js` and `ui/sheets/log.js` |

UI code does read `G` and engine helpers directly for display. It should change game state only through
`Game.*`, because the engine is what advances time and keeps stats consistent.

## How the UI draws

There is no virtual DOM. Interface pieces are functions returning HTML strings:

- **HUD, dial, weapon chips and fire button** (`ui/play/`) are redrawn by `refreshNow()`. Call `refresh()`
  to schedule that for the next frame.
- **Bottom sheets** (`ui/sheets/`) are one render function given to `openSheet(render)`. Call `drawSheet()`
  to run it again after state changes. Sheet state, such as which row is open, lives in small top-level
  `let` variables next to the sheet.
- **Full screens** (`ui/screens/`) use `showScreen(html)` and `clearScreen()`.
- **Dynamic text must pass through `esc()`** before it goes into an HTML string. Names and log lines can
  come from imported files; see [Save format](Save-format.md).

## Where things live

| I want to change... | Look in |
| --- | --- |
| A part, robot, level, story text or starting option | `src/data/`, with [Adding content](Adding-content.md) |
| Damage, hit chance, explosions | `engine/combat.js`, `engine/volley.js` |
| What enemies do | `engine/ai.js`; wanted level in `engine/exposure.js` |
| Moving, attaching and dropping parts | `engine/actions.js` |
| Terminals, fabricators and other machines | `engine/machines.js`, `ui/sheets/machines.js` |
| Stripping, kitbashing, field repair | `engine/workshop.js`, `kitbash.js`, `field-repair.js`, `ui/sheets/bench.js` |
| Disabling and gutting robots | `engine/gutting.js`, `ui/sheets/gut.js` |
| Losing a fight without dying | `engine/takedown.js`, `ui/screens/down.js` |
| The swap comparison | `engine/swap-preview.js`, `ui/sheets/swap.js` |
| Slots, kinds and how often each is hit | `data/reference.js` (`SLOT_INFO`, `KIND_INFO`), `engine/combat.js` |
| Level layouts and what is placed on them | `engine/mapgen.js`, `engine/populate.js` |
| Going up a level, firmware choice | `engine/progression.js`, `ui/screens/ascend.js` |
| Movement dial and map gestures | `ui/play/dial.js`, `ui/play/map-input.js` |
| Tutorial | `ui/screens/walkthrough.js`, `ui/play/training.js` |
| Saves | `ui/saves/`, with [Save format](Save-format.md) |
| The update check | `ui/updates.js`, and `app/` for the Kotlin side |
| Colors and skins | `styles/tokens.css`, `render/view.js` (`SKINS`) |
| Sound and music | `audio/` |

## The Android app

`app/` is one Kotlin activity with a WebView. Gradle runs `build.py --app` first and packs the result as an asset, so the
app and the browser version are always the same game. The version comes from `package.json`.

| File | What it does |
| --- | --- |
| `MainActivity.kt` | Shows the page, saves exported files, opens the file picker, passes Back to `window.__back()` |
| `UpdateBridge.kt` | `window.AndroidUpdate`, which the page uses to check for and install updates |
| `AppUpdater.kt` | Talks to GitHub releases and Android's installer |

## Adding a source file

Add it to the right list in `src/manifest.json`, at a position that respects the load-order rule above.
A file in the `engine` list must not use the DOM.

## Code style

Formatting belongs to Prettier (`npm run format`, settings in `.prettierrc.json`). `data/parts.js` has a
very wide limit on purpose, so each part stays one row of a table. Conventions:

- Each file starts with a header comment, and every top-level item has a doc comment.
- Short parameter names recur with fixed meanings: `G` state, `p` the player, `b` a robot, `t` a target,
  `a` an attacker, `w` a weapon, `k` a machine, `m` a map, or a machine in the machine functions, `s` a
  stats object, `x`/`y` tile coordinates. The doc comment on each function says which applies.
- `src/types.js` holds the shapes of game objects. Keep it current when you add a field. It is comments
  only and is not part of the build.
