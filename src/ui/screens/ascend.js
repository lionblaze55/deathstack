/**
 * Moving up the tower: the lift confirmation sheet, and the "ratify" screen shown on arrival
 * where the player spends new slots and picks firmware.
 *
 * Entry points: `openAscendConfirm()` (from the dial hub), `ACT.goUp`, `showRatify()` (from
 * `Hook.ascend` and from the title's Continue when a save was made mid-upgrade) and the
 * `ACT.rat*` buttons. The pending upgrade lives in `G.pending` ({slots: slots still to add,
 * fwChoices: firmware ids on offer, extraFirm: extra firmware picks granted by the frame}), which
 * the engine fills in (engine/progression.js) and is saved with the run. `fw` is firmware.
 */

/**
 * Opens the lift prompt sheet. Warns if rogue bots on this level still hold stolen parts of the
 * player's, or if bag parts would fit empty slots. There is no way back down.
 */
function openAscendConfirm() {
  const p = player();
  const next = STRATA[G.depth + 1];
  const unused = p.inv.filter(i => slotUse(p, i.slot) < p.slots[i.slot]).length;
  openSheet(() => ({
    title: 'Lift',
    sub: 'To ' + next.code + ': ' + next.name,
    body: `<p>There is no way back down. Anything you leave here stays here.</p>
    ${G.bots.some(b => b.thief && b.parts.some(q => q.stolen)) ? '<p class="note lg-warn">Rogue bots on this level still have your parts. Leave now and they are gone for good.</p>' : ''}
    ${unused ? `<p class="note lg-warn">You have ${unused} part${unused > 1 ? 's' : ''} in your bag that would fit an empty slot.</p>` : ''}
    <div class="btnrow"><button class="btn go" data-a="goUp">Take the lift</button><button class="btn alt" data-a="closeSheet">Not yet</button></div>`,
  }));
}

/** "Take the lift" button: clears targets and paths, ascends via the engine, recentres, saves. */
ACT.goUp = () => {
  closeSheet();
  V.lock = null;
  V.lockTile = null;
  V.disp = {};
  V.path = null;
  const p = player();
  sfx('ascend');
  Game.ascend();
  V.cx = p.x + 0.5;
  V.cy = p.y + 0.5;
  saveNow();
};

/**
 * Draws the between-levels upgrade screen (internal name ratify) from `G.pending`: buttons to add
 * a slot to each of the four slot types while any remain, the firmware choices, and an Enter
 * button enabled only when all slots are spent and the firmware offer has been taken (each
 * pick brings a fresh offer while the frame's extra picks last). With nothing pending, blanks
 * the overlay and refreshes.
 */
function showRatify() {
  const th = STRATA[G.depth];
  const scr = $('screen');
  const pd = G.pending;
  if (!pd) {
    scr.innerHTML = '';
    refresh();
    return;
  }
  const p = player();
  const canFinish = pd.slots <= 0 && pd.fwChoices.length === 0;
  scr.innerHTML = `<div class="scr-in">
    <p class="scr-sub">${th.code} · CORE UPGRADED TO ${p.coreMax}</p>
    <h1 class="scr-h">${esc(th.name)}</h1>
    <p class="logo-sub" style="font-size:17px;line-height:23px">${esc(th.flavor)}</p>
    <div class="sec"><span>ADD SLOTS</span><b>${pd.slots} left</b></div>
    <div class="slotpick">${Object.keys(SLOT_INFO)
      .map(
        s =>
          `<button data-a="ratSlot:${s}" ${pd.slots > 0 ? '' : 'disabled'} aria-label="Add ${SLOT_INFO[s].name} slot"><span style="color:${SLOT_INFO[s].color}">${SLOT_INFO[s].name}</span><b>${p.slots[s]}</b><span class="note">${slotUse(p, s)} used</span><span class="note slot-what">${esc(SLOT_INFO[s].text)}</span></button>`
      )
      .join('')}</div>
    ${pd.fwChoices.length ? `<div class="sec"><span>CHOOSE FIRMWARE</span>${pd.extraFirm ? `<b>+${pd.extraFirm} more</b>` : ''}</div><div class="optlist">${pd.fwChoices.map(f => `<button class="opt" data-a="ratFw:${f}"><b>${esc(FIRMWARE[f].name)}</b><span>${esc(FIRMWARE[f].text)}</span></button>`).join('')}</div>` : G.fw.length ? `<div class="sec"><span>FIRMWARE INSTALLED</span><b>${G.fw.length}</b></div><div class="note">${G.fw.map(f => esc(FIRMWARE[f].name)).join(', ')}</div>` : ''}
    <div class="stick"><button class="btn go" style="width:100%" data-a="ratDone" ${canFinish ? '' : 'disabled'}>${canFinish ? 'Enter ' + esc(th.name) : 'Make your choices above'}</button></div>
  </div>`;
  scr.scrollTop = 0;
}

/** Slot button on the upgrade screen (`ratSlot:<slot id>`): spends one slot point there. */
ACT.ratSlot = s => {
  Game.ratifySlot(s);
  showRatify();
};

/** Firmware option on the upgrade screen (`ratFw:<firmware id>`): installs it. */
ACT.ratFw = f => {
  Game.ratifyFirm(f);
  showRatify();
};

/** Enter button on the upgrade screen: completes the upgrade, starts the level, saves. */
ACT.ratDone = () => {
  Game.finishRatify();
  clearScreen();
  refreshNow();
  saveNow();
};
