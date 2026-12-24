# Building and testing

## The game

```
python3 build.py
```

This writes `dist/index.html`, the whole game in one file, and `dist/web/`, the same game as an installable web app. It
needs only Python. Open `dist/index.html` in a browser to play your changes; there is nothing to run or watch.

`npm install` is optional. It gets Prettier, for `npm run format`, and the parser used by `tools/same_program.js`.

## The Android app

```
./gradlew assembleDebug       # app/build/outputs/apk/debug/
./gradlew testDebugUnitTest   # the updater's tests
```

You need JDK 17, Python 3 and the Android SDK (platform 35), with `ANDROID_HOME` pointing at it. The easiest way to get
the SDK is Android Studio, which can open this folder directly. A debug build has a different key from the released app,
so the two can't replace each other. Release builds are covered in [Releasing](Releasing.md).

## Generated files

| Command | What it updates |
| --- | --- |
| `node tools/wiki_tables.js` | The tables in [Parts](Parts.md) and [Robots](Robots.md) |
| `python3 tools/make_icons.py` | The app, web and website icons |
| `python3 tools/screenshots.py` | The website's screenshots |

## Tests

There is no test framework. The tests are small scripts that need only Node and Python with
[Playwright](https://playwright.dev/python/).

```
pip install playwright && playwright install chromium   # once
python3 test/run_all.py            # build, then everything below that gives a pass or fail
python3 test/run_all.py --fast     # the same, skipping the slower game simulation
```

### Engine tests: Node, no browser

`test/engine/engine_source.js` joins the manifest's `engine` files for loading into Node's `vm`.

| Script | What it is for |
| --- | --- |
| `sim.js` | A bot plays whole runs and prints balance numbers. Use it after any balance change, and read the output: a crash fails, but odd numbers are for you to judge. |
| `kb_table.js` | The expected value of kitbashing against recycling, per tier. |
| `migrate.js` | Loads real saves from older versions and checks that nothing was lost. |
| `fingerprint_runs.js` | Plays 30 fixed-seed runs and prints a fingerprint of each result. |

`node test/engine/sim.js [runs] [difficulty]` also reads these environment variables:

| Variable | Effect |
| --- | --- |
| `WORK=0` | The bot does not use the bench. |
| `IRON=1` | Permadeath mode. |
| `DENSITY=light` | Patrol density: `light`, `normal` or `heavy`. |
| `START=n`, `ONE=1` | Start on level `n`; stop after that level. |
| `GUT=1` | The bot disables and guts robots. |
| `MAXDOWNS=n` | Stop a run after `n` lost fights. |
| `DD=1` | Print a loadout summary at the end of each run. |

### Browser tests: Playwright, headless Chromium

These run against the built `dist/index.html`, so **build first**. Each prints what it saw plus `errors [...]`,
the page errors it caught. `run_all.py` fails a script that crashes or reports errors. Screenshots go to
`test/out/`, which is not kept.

| Script | What it covers |
| --- | --- |
| `checks.py` | Rules that must hold: how hits land, called shots, old saves, the updater, playing offline, the Back button. |
| `ui_all.py` | A tour of every sheet and screen, plus overflow at phone and desktop sizes. |
| `gest.py` | Dial, map gestures, weapon chips and target cycling. |
| `bench_ui.py` | Strip, kitbash and repair screens. |
| `gutwalk.py` | Disabling a robot, walking to it, gutting it. |
| `rogue.py` | Lost fights, reboots and Permadeath. |
| `swap.py` | The swap comparison. |
| `intro.py` | The walkthrough and hands-on training. |
| `audio_save.py` | Sound settings, saves, imports and exports, including rejection of bad files. |

`gallery.py`, `shot.py` and `live.py` take screenshots for looking at, and are not pass or fail.

### Proving a refactor changed nothing

For work that must not change behavior, capture fingerprints first, then compare afterward:

```
# before your change
python3 build.py
node test/engine/fingerprint_runs.js > /tmp/runs_before.json
python3 test/browser/fingerprint_screens.py "$PWD/dist/index.html" /tmp/screens_before.json

# after your change: repeat with _after, then
cmp /tmp/runs_before.json /tmp/runs_after.json
python3 test/browser/compare_fingerprints.py /tmp/screens_before.json /tmp/screens_after.json

# and to prove only comments, formatting or safe reordering changed:
python3 tools/bundle.py /tmp/bundle_before.js   # run this one before your change as well
node tools/same_program.js /tmp/bundle_before.js /tmp/bundle_after.js
```

- `fingerprint_runs.js` catches any change in game rules that the 30 runs reach.
- `fingerprint_screens.py` opens about 50 states on 4 screen sizes and hashes the page structure, the text and
  every computed style. It catches cascade changes from moving CSS.
- `same_program.js` compares parsed code, ignoring comments and formatting, and allows only reorderings
  that cannot affect the result.

They catch different things. While this codebase was split up, `same_program.js` approved a move of a
`Hook.x =` line, and only the screen fingerprints showed that a load-time call elsewhere had been
overwriting it. Use all three.

### Not covered

Tests cannot judge how sound actually sounds, how the game feels on a real phone (Chromium only emulates
touch and screen size).
