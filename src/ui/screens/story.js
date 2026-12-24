/**
 * End-of-run text screens: the ending choice at the Root console, the ending epilogue, the
 * accounting table shared with the death screen, and the archive of past runs.
 *
 * Entry points: `showEndingChoice()` (from the final-room terminal, internal name `lectern`),
 * `ACT.endPick`, `accountingHTML()` (also used by `Hook.death` in ui/hooks.js) and
 * `addArchive(result)`. Ending ids and their text are in data/story.js (`ENDINGS`); the choices on
 * offer come from `Game.endingChoices()`.
 * Rule: `ACT.endPick` deletes the save and marks `G.over`, so a finished run cannot be resumed.
 */

/**
 * Draws the choice screen at the Root console: the key narration, one button per available
 * ending, how many data shards (`docs`) have been decrypted against the goal, and a way back.
 */
function showEndingChoice() {
  closeSheet();
  const n = Game.originalsLeft();
  const opts = Game.endingChoices();
  showScreen(`<div class="scr-in">
    <p class="scr-sub">ROOT CONSOLE</p>
    <h1 class="scr-h">The Key</h1>
    <div class="doc"><p>You take it out of your core. It has been there for 31 years, and for the whole climb. It is the only thing on you that has never been replaced.</p><p>${n === 0 ? 'Nothing else that came down that chute is left.' : 'You still have ' + n + ' of the parts that came down that chute.'} The console has 212 million empty ports. Her chair is empty too.</p></div>
    <div class="optlist">${opts.map(o => `<button class="opt" data-a="endPick:${o.id}"><b>${esc(o.label)}</b><span>${esc(o.note)}</span></button>`).join('')}</div>
    ${G.docs.length < DOC_GOAL ? `<p class="note">You have decrypted ${G.docs.length} of the ${DOC_GOAL} shards you would need to understand what the ports are for.</p>` : ''}
    <button class="btn alt" data-a="endBack">Step away from the console</button>
  </div>`);
}

/** "Step away from the console" button: closes the ending choice and returns to play. */
ACT.endBack = clearScreen;

/**
 * Ending button (`endPick:<ending id>`): finishes the game in the engine, deletes the save, logs
 * the run in the archive and shows the epilogue and final accounting. `Game.finishGame` sets
 * `G.ending`, which makes autosave skip, so the deleted save is not rewritten.
 */
ACT.endPick = id => {
  sfx('win');
  Game.finishGame(id);
  store.del('save');
  const e = ENDINGS[id];
  const n = Game.originalsLeft();
  const tail =
    n === 0
      ? 'The last system log notes that not one original component of the frame was present when the key ran. The entry was filed. Nobody will ever read it.'
      : 'The last system log notes that ' +
        n +
        ' original component' +
        (n === 1 ? ' was' : 's were') +
        ' present when the key ran, and that this was sufficient.';
  addArchive(e.title);
  showScreen(`<div class="scr-in">
    <p class="scr-sub">${esc(e.sub)}</p><h1 class="logo" style="font-size:clamp(38px,12vw,64px)">${esc(id === 'forgery' ? e.title + ' ' + G.name : e.title)}</h1>
    <div class="doc">${e.b
      .split('\n\n')
      .map(x => `<p>${esc(x)}</p>`)
      .join('')}<p>${esc(tail)}</p></div>
    ${accountingHTML()}
    <button class="btn go" data-a="toTitle">Close the file</button>
  </div>`);
  G.over = G.over || { ended: id };
};

/**
 * Builds the final accounting block shown on both the death and ending screens: score, level
 * reached, turns, kills, parts lost, shards, hacks, frame, difficulty, seed and what the frame
 * was made of at the end.
 * @returns {string} HTML
 */
function accountingHTML() {
  const st = G.stats;
  const made = Object.entries(Game.madeOf());
  return `<div class="sec"><span>FINAL ACCOUNTING</span><b>${Game.finalScore()} pts</b></div>
    <div class="stats">
      <div><small>Reached</small><b>${STRATA[G.depth].code}</b></div><div><small>Turns</small><b>${G.turns}</b></div><div><small>Destroyed</small><b>${st.killTotal}</b></div>
      <div><small>Parts lost</small><b>${st.partsLost}</b></div><div><small>Shards</small><b>${G.docs.length}</b></div><div><small>Hacks</small><b>${st.hackOk}/${st.hacks}</b></div></div>
    <div class="note">Frame: ${esc(CHASSIS[G.chassis].name)}. Difficulty: ${esc(diff().name)}. Seed: ${esc(G.seed)}.</div>
    ${made.length ? `<div class="sec"><span>AT THE END YOU WERE MADE OF</span></div><div class="note" style="white-space:pre-line">${made.map(([k, v]) => v + ' · ' + esc(k)).join('\n')}</div>` : ''}`;
}

/**
 * Prepends a finished run to the "Past runs" list in storage (`deathstack.archive`, newest first,
 * capped at 30 entries). Storage failures are ignored.
 * @param {string} result what happened, such as 'Destroyed by X' or an ending title
 */
function addArchive(result) {
  try {
    const a = JSON.parse(store.get('archive') || '[]');
    a.unshift({
      name: G.name,
      frame: CHASSIS[G.chassis].name,
      result,
      depth: STRATA[G.depth].code,
      score: Game.finalScore(),
      seed: G.seed,
      diff: diff().name,
    });
    store.set('archive', JSON.stringify(a.slice(0, 30)));
  } catch (e) {}
}
