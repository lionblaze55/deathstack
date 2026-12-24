/**
 * The Bag sheet: parts the player carries but has not attached.
 *
 * Entry point: `openBag`. Tapping a row expands it with a part card, an attach or swap choice,
 * Strip (turn the part into scrap) and Drop. The sheet and the Salvage sheet (item.js) share the
 * same helpers: `partCard`, `attachPreviewHTML`, `swapOptionsHTML`, `stripWithToast`.
 * Bag capacity is `player().st.inv`; stored parts count as half mass.
 */

/**
 * `uid` of the bag part whose row is expanded, or null if all rows are collapsed.
 * @type {?number}
 */
let bagOpen = null;

/** Opens the Bag sheet with every row collapsed. */
function openBag() {
  bagOpen = null;
  openSheet(renderBag);
}

/**
 * Builds the Bag sheet contents: one row per carried part, with the open row expanded.
 * @returns {{title: string, sub: string, body: string}} sheet contents
 */
function renderBag() {
  const p = player();
  let h = '';
  if (!p.inv.length)
    h +=
      '<p class="note">Your bag is empty. Stand on a part and tap the center of the dial to pick it up.</p>';
  for (const q of p.inv) {
    const open = bagOpen === q.uid;
    const free = slotUse(p, q.slot) < p.slots[q.slot];
    h += `<button class="row${open ? ' sel' : ''}" data-a="bagPick:${q.uid}"><span class="g">${partIconHTML(q, 24)}</span><span class="m"><div class="nm">${esc(partName(q))}</div><div class="sb">${SLOT_INFO[q.slot].name} · ${KIND_INFO[q.kind].name} · T${q.tier} · ${q.integ}/${q.max}${free ? ' · free slot' : ''}</div>${ibar(q)}</span></button>`;
    if (open) {
      const same = p.parts.filter(x => x.slot === q.slot && x.kind === q.kind);
      h += partCard(q, same.length === 1 ? same[0] : null);
      if (free)
        h +=
          attachPreviewHTML(q) +
          `<button class="btn go" data-a="bagAttach:${q.uid}">Attach</button>`;
      else h += swapOptionsHTML(q, o => `bagSwap:${q.uid}:${o.uid}`);
      h += `<div class="btnrow"><button class="btn alt" data-a="bagStrip:${q.uid}">Strip for ${Game.stripValue(q)} scrap</button><button class="btn alt" data-a="bagDrop:${q.uid}">Drop</button></div>`;
    }
  }
  return {
    title: 'Bag',
    sub: p.inv.length + ' of ' + p.st.inv + ' slots · half mass while stored',
    body: h,
  };
}

/** A bag row (arg: part uid): expands it, or collapses it if already open. */
ACT.bagPick = uid => {
  bagOpen = bagOpen == uid ? null : +uid;
  drawSheet();
};

/** The Attach button on an open bag row (arg: part uid). */
ACT.bagAttach = uid => {
  const q = findPart(uid);
  if (q) {
    Game.attachPart(q);
    bagOpen = null;
    drawSheet();
  }
};

/** A swap option on an open bag row (arg: `bagUid:equippedUid`). */
ACT.bagSwap = arg => {
  const [a, b] = arg.split(':');
  const q = findPart(a);
  if (q) {
    Game.attachPart(q, +b);
    bagOpen = null;
    drawSheet();
  }
};

/** The Strip button on an open bag row (arg: part uid): scraps the part for `scrap`. */
ACT.bagStrip = uid => {
  const q = findPart(uid);
  if (q) {
    stripWithToast(q);
    bagOpen = null;
    drawSheet();
  }
};

/** The Drop button on an open bag row (arg: part uid): leaves the part on the floor. */
ACT.bagDrop = uid => {
  const q = findPart(uid);
  if (q) {
    Game.dropPart(q);
    bagOpen = null;
    drawSheet();
  }
};
