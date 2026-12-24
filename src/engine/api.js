/**
 * The engine's public face: the `Game` object that the UI, renderer and tests call, plus the
 * Node export the headless tests load. This is the last engine file in the build order.
 *
 * Rules: UI code (src/ui, src/render) should call engine functions through `Game.x` and not
 * reach into engine internals. Every value in `Game` is a function declared in another engine
 * file; that works at load time only because function declarations are hoisted across the one
 * concatenated script. To make a new engine function available to the UI, add its name here.
 * Do not rename `Game` members without updating every `Game.` caller (grep src/ui).
 * Works closely with engine/core.js (globals, `Hook`) and all the files named in the groups below.
 */

/**
 * The public engine API. Members by group and defining file:
 * - Run: `newGame`, `saveState`, `loadState` (setup.js), `player` (core.js), `ascend`,
 *   `canAscend`, `ratifySlot`, `ratifyFirm`, `finishRatify` (progression.js; the last three are
 *   the between-levels "ratify" upgrade screen).
 * - Turn actions: `playerMove`, `playerWait`, `restUntilDisturbed`, `attackBot`, `attachPart`,
 *   `storePart`, `detachPart`, `dropPart`, `togglePart`, `overclock`, `deployDrone` (actions.js),
 *   `fireVolley`, `volleyPlan` (volley.js), `hitCalc` (combat.js).
 * - Gutting disabled robots: `gutPart`, `gutRisk`, `gutTime`, `finishBot`, `shovePast`
 *   (gutting.js); `clearDown` (takedown.js, dismisses the knockdown report).
 * - Workshop and repairs: `stripPart`, `stripValue`, `nearMachine`, `workshopParts`
 *   (workshop.js), `kitbashOdds`, `kitbash` (kitbash.js), `patchInfo`, `patchPart`,
 *   `cannibalInfo`, `cannibalize`, `weldInfo`, `weldCore`, `overhaulInfo`, `overhaul`
 *   (field-repair.js), `previewSwap`, `loadoutStats` (swap-preview.js).
 * - Machines and encounters: `terminalCommands`, `runHack`, `fabricate`, `fabCost`, `refit`,
 *   `refitCost`, `repairPart`, `repairCore`, `useCoolant` (machines.js), `runEncounter`
 *   (encounters.js).
 * - Ending: `endingChoices`, `originalsLeft`, `madeOf`, `finishGame`, `finalScore` (ending.js).
 * - Rules helpers: `hostile` (bots.js), `partName` (parts.js), `slotUse`, `derive` (stats.js),
 *   `computeFOV`, `computeDM`, `bfsPath`, `hasLOF`, `line` (vision.js), `machAt`, `botAt`,
 *   `itemAt`, `tile`, `passable`, `isOpen` (core.js).
 */
const Game = {
  previewSwap,
  loadoutStats,
  player,
  newGame,
  saveState,
  loadState,
  ascend,
  canAscend,
  playerMove,
  playerWait,
  restUntilDisturbed,
  fireVolley,
  attackBot,
  attachPart,
  storePart,
  detachPart,
  dropPart,
  gutPart,
  gutRisk,
  gutTime,
  finishBot,
  shovePast,
  clearDown,
  stripPart,
  stripValue,
  nearMachine,
  workshopParts,
  kitbashOdds,
  kitbash,
  patchInfo,
  patchPart,
  cannibalInfo,
  cannibalize,
  weldInfo,
  weldCore,
  overhaulInfo,
  overhaul,
  togglePart,
  overclock,
  deployDrone,
  terminalCommands,
  runHack,
  fabricate,
  fabCost,
  refit,
  refitCost,
  repairPart,
  repairCore,
  useCoolant,
  runEncounter,
  ratifySlot,
  ratifyFirm,
  finishRatify,
  endingChoices,
  originalsLeft,
  madeOf,
  finishGame,
  finalScore,
  volleyPlan,
  hitCalc,
  hostile,
  partName,
  slotUse,
  derive,
  computeFOV,
  computeDM,
  bfsPath,
  machAt,
  botAt,
  itemAt,
  tile,
  passable,
  hasLOF,
  line,
  isOpen,
};

// ---- Node export (tests only) ----

// Inert in the browser, where `module` does not exist. In Node the headless tests get the live
// `G` through a getter, because `G` is reassigned by `newGame` and `loadState`. `SCAN` is
// reassigned by `computeFOV`, so `SCAN` (and `VIS`, for symmetry) are exported as functions that
// return the current value.
if (typeof module !== 'undefined')
  module.exports = {
    get G() {
      return G;
    },
    Game,
    Hook,
    T,
    FX,
    VIS: () => VIS,
    SCAN: () => SCAN,
    DIRS,
    MW,
    MH,
    idx,
    setFXReset: () => {
      FX.length = 0;
    },
  };
