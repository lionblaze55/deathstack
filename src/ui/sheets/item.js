/**
 * The Salvage sheet: what the player can do with a part lying on the floor under them.
 *
 * Entry point: `openItem(it)`, called when the player stands on a floor item. Attach, swap, store
 * and strip all go through `Game.*` engine functions (attachPart, storePart) or the helpers in
 * bench.js and swap.js. Closely related to bag.js, which offers the same actions for carried parts.
 */

/**
 * Opens the Salvage sheet for a floor item. The sheet closes itself if the item leaves the map
 * (picked up or destroyed). The `ACT.it*` handlers are (re)assigned on each call and close over
 * this one part, so they are only valid while this sheet is the open one.
 * @param {{x: number, y: number, part?: Part, scrap?: number}} it a floor item; ignored unless
 *   it holds a part (scrap piles are picked up directly)
 */
function openItem(it) {
  if (!it || !it.part) return;
  const part = it.part;
  const p = player();
  openSheet(() => {
    if (!G.map.items.includes(it)) return null;
    const free = slotUse(p, part.slot) < p.slots[part.slot];
    const same = p.parts.filter(x => x.slot === part.slot && x.kind === part.kind);
    let h = partCard(part, same.length === 1 ? same[0] : null);
    const room = p.inv.length < p.st.inv;
    if (free)
      h +=
        attachPreviewHTML(part) +
        `<button class="btn go" data-a="itAttach">Attach to empty ${SLOT_INFO[part.slot].name.toLowerCase()} slot</button>`;
    h += stripButton(part, 'itStrip');
    h += `<div class="btnrow"><button class="btn alt" data-a="itStore" ${room ? '' : 'disabled'}>${room ? 'Store in bag' : 'Bag full'}</button><button class="btn alt" data-a="closeSheet">Leave it</button></div>`;
    if (!free) {
      h += swapOptionsHTML(part, o => `itSwap:${o.uid}`);
    }
    return { title: 'Salvage', sub: 'You are standing on this part', body: h };
  });
  // Handlers for this sheet's buttons; each acts on `part` and then closes the sheet.
  /** The "Attach to empty slot" button on the Salvage sheet. */
  ACT.itAttach = () => {
    Game.attachPart(part);
    closeSheet();
  };
  /** A swap option on the Salvage sheet (arg: uid of the equipped part to replace). */
  ACT.itSwap = uid => {
    Game.attachPart(part, +uid);
    closeSheet();
  };
  /** The "Store in bag" button on the Salvage sheet. */
  ACT.itStore = () => {
    Game.storePart(part);
    closeSheet();
  };
  /** The strip-for-scrap button on the Salvage sheet; stays open if the strip failed. */
  ACT.itStrip = () => {
    const r = stripWithToast(part);
    if (r && !r.full) closeSheet();
  };
}
