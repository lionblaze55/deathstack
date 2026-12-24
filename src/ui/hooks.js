/**
 * UI implementations of the engine-to-UI callbacks in `Hook` (declared with no-op defaults in
 * `src/engine/core.js`). The engine calls `Hook.x(...)` and never touches the DOM itself.
 *
 * Entry points: `Hook.machine`, `ascend`, `story`, `death`, `gut`, `knockdown`, `hint`, `toast`,
 * `change`. `Hook.item` and `Hook.ending` exist in the engine's default object but nothing calls
 * them and this file does not override them.
 *
 * Works with: `ui/sheets/` (openSheet, openMachine, openGut), `ui/screens/` (showScreen,
 * showDown, showRatify), `ui/toast.js`, `ui/core.js` (saveNow, saveSoon).
 * Rule: these load after the engine so the assignments replace the defaults; add a new callback
 * to the engine's `Hook` object first, then implement it here.
 */
// ---- Interaction hooks ----

/** Player walked into a machine (terminal, bench, repair bay...): opens its sheet. */
Hook.machine = openMachine;

// ---- Level and boss story hooks ----

/** Engine finished a level (stairs taken): shows the between-levels upgrade screen (ratify). */
Hook.ascend = () => {
  $('screen').hidden = false;
  showRatify();
};

/**
 * Story beats. Key 'magistrate' fires once, when the dormant Landlord (internal id `magistrate`)
 * wakes (player within 12 tiles and in view), and opens his speech sheet, whose text depends on
 * how many starting parts (`orig`) the player still has. Key 'magistrate_dead' fires on his death
 * and opens a sheet after 500 ms.
 * @param {string} key story beat id sent by the engine
 */
Hook.story = key => {
  const face = () =>
    `<div class="portrait">${portraitHTML(specURL(kindSpec('magistrate')), 72, 'The Landlord')}</div>`;
  if (key === 'magistrate') {
    sfx('boss');
    const n = Game.originalsLeft();
    const speech =
      n === 0
        ? '"Tenant. No. I have your hardware manifest in front of me. Not one component of the frame that went down that chute is still attached. You are stolen goods, walking. You have no authority to run anything."'
        : '"Tenant. I have your hardware manifest in front of me. You still carry ' +
          n +
          ' of the components you were issued. A technicality. Collections will remove them."';
    openSheet(() => ({
      title: 'The Landlord',
      sub: 'Account overdue',
      body: `${face()}<div class="doc"><p>${esc(speech)}</p><p>${esc('"I have collected from 40 million people for 31 years. Nobody has ever missed a final notice. This is yours."')}</p></div><button class="btn danger" data-a="closeSheet">Dispute it</button>`,
    }));
  } else if (key === 'magistrate_dead') {
    setTimeout(() => {
      openSheet(() => ({
        title: 'Process ended',
        sub: 'L-08',
        body: `<div class="doc"><p>The Landlord stops in the middle of a sentence. Somewhere far below, 40 million invoices pause on the screen.</p><p>The desk lamp is still on. The console is waiting.</p></div><button class="btn" data-a="closeSheet">Walk to the console</button>`,
      }));
    }, 500);
  }
};

// ---- Death and knockdown ----

/**
 * Iron-mode death (G.over set): plays the death sound, deletes the saved run, logs it to the
 * archive, and after 1.1 seconds shows the FINAL NOTICE screen with run accounting and restart
 * buttons.
 */
Hook.death = () => {
  sfx('death');
  store.del('save');
  addArchive('Destroyed by ' + (G.over.killer || 'the Stack'));
  refreshNow();
  closeSheet();
  setTimeout(() => {
    const killer = G.over.killer || 'the Stack';
    showScreen(`<div class="scr-in">
      <p class="scr-sub">FINAL NOTICE</p>
      <h1 class="scr-h">The key goes dark in ${esc(STRATA[G.depth].name)}</h1>
      <div class="doc"><p>Frame ${esc(G.name)} was destroyed by ${esc(killer)} on turn ${G.turns}.</p><p>Its parts have been returned to inventory. The leases remain in force. Rent is due on the first of the month.</p></div>
      ${accountingHTML()}
      <button class="btn go" data-a="newRun">Boot another frame</button>
      <button class="btn alt" data-a="retrySeed">Retry this seed</button>
      <button class="btn alt" data-a="toTitle">Back to title</button>
    </div>`);
  }, 1100);
};

/** Player walked into a disabled robot: opens the gut sheet to pull its parts. */
Hook.gut = b => openGut(b);

/**
 * Non-iron core failure (G.pendingDown set): stops auto-moves, closes any sheet and tile popup,
 * clears target locks and the path preview, saves, then shows the System crash screen.
 */
Hook.knockdown = () => {
  stopAuto();
  SHEET = null;
  const el = $('sheet');
  el.hidden = true;
  el.innerHTML = '';
  V.lock = null;
  V.lockTile = null;
  V.path = null;
  closeTilePop();
  saveNow();
  showDown();
};

// ---- Feedback ----

/** Engine tip request: shown as a coach toast unless the interactive tutorial already covers it. */
Hook.hint = (k, text) => {
  if (!Training.covers(k)) hintOnce(k, text);
};

/** Engine message: shows a toast. */
Hook.toast = t => toast(t);

/**
 * Engine changed run state: queues a HUD refresh and a debounced autosave, and redraws the open
 * sheet if it is marked live.
 */
Hook.change = () => {
  refresh();
  saveSoon();
  if (SHEET && SHEET.live) drawSheet();
};
