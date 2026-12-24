/**
 * The Bench sheet: field workshop with three tabs, Kitbash, Repair and Strip.
 *
 * Entry point: `openBench(tab)` (reached from the BENCH tab button via `ACT.tab`, from a
 * Fabricator sheet, and by `ACT.benchRepair` from the RIG tab). The rules live in the engine
 * files src/engine/workshop.js (strip, parts pool), kitbash.js and field-repair.js; this file
 * shows their odds and prices and calls `Game.kitbash`, `Game.stripPart`, `Game.weldCore`,
 * `Game.patchPart` and `Game.cannibalize`.
 *
 * Every action may use parts from the bag or from the floor beside the player (`workshopParts`).
 * The helpers `stripButton` and `stripWithToast` are also used by item.js and bag.js, and
 * `ACT.stripIt` is also fired by the Recycling Unit sheet in machines.js.
 */

// ---- State ----

/**
 * UI state of the Bench sheet, reset by `openBench`.
 * - benchTab: selected tab, `kit`, `fix` or `strip`.
 * - benchSel: `uid`s of the parts picked for the next kitbash, in pick order (2 to 5).
 * - benchBoost: extra-scrap steps chosen for the kitbash, 0 to 3; each adds 6 percentage points.
 * - benchResult: outcome of the last kitbash (from `Game.kitbash`), shown until the tab changes.
 * - benchRepairOpen: `uid` of the damaged part whose donor list is open on the Repair tab.
 */
let benchTab = 'kit',
  benchSel = [],
  benchBoost = 0,
  benchResult = null,
  benchRepairOpen = null;

/**
 * Opens the Bench sheet and resets its state.
 * @param {string} [tab] `kit` (default), `fix` or `strip`
 */
function openBench(tab) {
  benchTab = tab || 'kit';
  benchSel = [];
  benchBoost = 0;
  benchResult = null;
  benchRepairOpen = null;
  openSheet(renderBench);
}

// ---- Strip helpers (shared with item.js and bag.js) ----

/**
 * HTML for a "Strip for N scrap" button that respects the player's remaining scrap capacity
 * (`st.scrapCap`). It is disabled when scrap is full, and warns when part of the value would be lost.
 * @param {Part} part the part that would be stripped
 * @param {string} action `ACT` name to fire; the handler receives no argument from this button
 * @returns {string} HTML
 */
function stripButton(part, action) {
  const p = player();
  const n = Game.stripValue(part);
  const room = p.st.scrapCap - p.scrap;
  const label =
    room <= 0
      ? 'Scrap full'
      : `Strip for ${Math.min(n, room)} scrap${Game.nearMachine('scrap') ? ' (recycler)' : ''}${room < n ? ', the rest is wasted' : ''}`;
  return `<button class="btn" data-a="${action}" ${room > 0 ? '' : 'disabled'}>${esc(label)}</button>`;
}

/**
 * Strips a part for scrap and tells the player the result in a toast.
 * @param {Part} part the part to strip
 * @returns {?{full?: boolean, scrap?: number, schem?: boolean}} the engine result, or null if
 *   the part could not be found; `full` means scrap is at capacity and nothing happened
 */
function stripWithToast(part) {
  const r = Game.stripPart(part);
  if (!r) return null;
  if (r.full) {
    toast('Your scrap is full');
    return r;
  }
  toast('+' + r.scrap + ' scrap' + (r.schem ? '. Schematic recovered: ' + part.name : ''));
  return r;
}

/**
 * Finds a part in the workshop pool (bag, then nearby floor) by uid.
 * @param {string|number} uid part uid; `==` is used because it may arrive as a string
 * @returns {Part|undefined}
 */
function findWorkshopPart(uid) {
  return Game.workshopParts().find(q => q.uid == uid);
}

// ---- Handlers ----

/** A strip button on the Strip tab or the Recycling Unit sheet (arg: part uid). */
ACT.stripIt = uid => {
  const q = findWorkshopPart(uid);
  if (q) {
    stripWithToast(q);
    benchSel = benchSel.filter(u => u != uid);
    drawSheet();
  }
};

/** The Repair button on an open RIG part (arg: part uid): opens the Bench Repair tab on it. */
ACT.benchRepair = uid => {
  openBench('fix');
  benchRepairOpen = +uid;
  drawSheet();
};

/** A Bench tab button (arg: `kit`, `fix` or `strip`). */
ACT.benchTab = t => {
  benchTab = t;
  benchResult = null;
  drawSheet();
};

/** A part row on the Kitbash tab (arg: part uid): adds or removes it from the selection. */
ACT.benchPick = uid => {
  uid = +uid;
  const i = benchSel.indexOf(uid);
  if (i >= 0) benchSel.splice(i, 1);
  else if (benchSel.length < 5) benchSel.push(uid);
  else toast('A kitbash takes 5 parts at most');
  drawSheet();
};

/** An extra-scrap button on the Kitbash tab (arg: 0 to 3 steps). */
ACT.benchBoost = v => {
  benchBoost = +v;
  drawSheet();
};

/** The Clear button on the Kitbash tab: empties the selection and the last result. */
ACT.benchClear = () => {
  benchSel = [];
  benchBoost = 0;
  benchResult = null;
  drawSheet();
};

/**
 * The Kitbash button: runs the kitbash on the selected parts, plays a sound for the outcome and
 * shows the result at the top of the sheet.
 */
ACT.benchGo = () => {
  const parts = benchSel.map(findWorkshopPart).filter(Boolean);
  const r = Game.kitbash(parts, benchBoost);
  if (!r) {
    toast('That kitbash is no longer possible');
    return;
  }
  benchSel = [];
  benchBoost = 0;
  benchResult = r;
  sfx('hackKey');
  setTimeout(
    () =>
      sfx(
        { jackpot: 'win', success: 'hackOk', side: 'deny', refund: 'deny', burn: 'blast' }[
          r.outcome
        ]
      ),
    170
  );
  haptic(r.outcome === 'jackpot' ? 40 : 14);
  if (G.over) return;
  drawSheet();
  const b = document.querySelector('.sheet-b');
  if (b) b.scrollTop = 0;
};

/** The "Attach now" button on a kitbash result: attaches the new part, or opens the bag to swap. */
ACT.benchAttach = () => {
  const r = benchResult;
  if (!r || !r.part) return;
  const p = player();
  if (slotUse(p, r.part.slot) >= p.slots[r.part.slot]) {
    toast('No free slot. Swap it in from your bag.');
    openBag();
    bagOpen = r.part.uid;
    drawSheet();
    return;
  }
  if (p.inv.includes(r.part) || G.map.items.some(i => i.part === r.part)) Game.attachPart(r.part);
  benchResult = null;
  drawSheet();
};

// ---- Kitbash tab ----

/**
 * HTML for the result card of the last kitbash: outcome heading, the roll against the chance,
 * and the new part if one was made.
 * @param {{outcome: string, roll: number, chance: number, scrap?: number, part?: Part,
 *   where?: string}} r result from `Game.kitbash`; outcome is `jackpot`, `success`, `side`,
 *   `refund` or `burn`
 * @returns {string} HTML
 */
function benchOutcomeHTML(r) {
  const head = {
    jackpot: 'Jackpot!',
    success: 'It worked',
    side: 'Not what you planned',
    refund: 'It fell apart',
    burn: 'Burned out',
  }[r.outcome];
  const sub = {
    jackpot: 'Better than you hoped for.',
    success: 'A clean upgrade.',
    side: 'It runs, but it is nothing special.',
    refund: 'You saved ' + (r.scrap || 0) + ' scrap from the wreck.',
    burn: 'Everything is slag, and your frame took the heat.',
  }[r.outcome];
  let h = `<div class="outcome ${r.outcome}"><h3>${esc(head)}</h3><div class="note">Rolled ${r.roll} against ${r.chance}%. ${esc(sub)}</div>`;
  if (r.part) {
    const p = player();
    const free = slotUse(p, r.part.slot) < p.slots[r.part.slot];
    const peers = p.parts.filter(x => x.slot === r.part.slot && x.kind === r.part.kind);
    h += partCard(r.part, peers.length === 1 ? peers[0] : null);
    h += `<div class="note">${r.where === 'bag' ? 'It is in your bag.' : 'Your bag is full, so it is on the floor.'}</div>`;
    if (free) h += `<button class="btn go" data-a="benchAttach">Attach now</button>`;
  }
  return h + '</div>';
}

/**
 * Builds the Kitbash tab: the part list, the odds bar and breakdown for the current selection,
 * the extra-scrap choice and the go button. Drops selected parts that are no longer available.
 * @returns {string} HTML
 */
function kitTab() {
  const p = player();
  const list = Game.workshopParts();
  const fab = Game.nearMachine('fab');
  benchSel = benchSel.filter(u => list.some(q => q.uid == u));
  let h = '';
  if (benchResult) h += benchOutcomeHTML(benchResult);
  h += `<p class="note">Pick 2 to 5 parts from your bag or the floor beside you, then roll for a part one tier above their average. The parts are always used up.${fab ? ' You are at a Fabricator, so your odds are better and burnouts are rare.' : ' Stand next to a Fabricator for better odds.'}</p>`;
  if (!list.length)
    h +=
      '<p class="note">You have no spare parts here. Attached parts cannot be used: detach them first.</p>';
  h += list
    .map(q => {
      const on = benchSel.includes(q.uid);
      return `<button class="row${on ? ' picked' : ''}" data-a="benchPick:${q.uid}" aria-pressed="${on}"><span class="g">${partIconHTML(q, 24)}</span><span class="m"><div class="nm">${q.orig ? '<span class="tag" style="color:var(--neon)">ORIG</span>' : ''}${esc(partName(q))}</div><div class="sb">${p.inv.includes(q) ? 'Bag' : 'Floor'} · ${SLOT_INFO[q.slot].name} · ${KIND_INFO[q.kind].name} · T${q.tier} · ${q.integ}/${q.max}</div>${ibar(q)}</span><span class="pr">${on ? benchSel.indexOf(q.uid) + 1 : ''}</span></button>`;
    })
    .join('');
  const parts = benchSel.map(findWorkshopPart).filter(Boolean);
  if (parts.length === 1) h += '<p class="note">Pick at least one more part.</p>';
  const o = Game.kitbashOdds(parts, benchBoost);
  if (o) {
    h += `<div class="sec"><span>ODDS</span><b>Aiming for Tier ${o.target} ${o.sameKind ? KIND_INFO[parts[0].kind].name.toLowerCase() : 'of a random kind'}</b></div>`;
    const seg_ = [
      ['Jackpot', o.jackpot, 'var(--warn)'],
      ['Upgrade', o.success, 'var(--good)'],
      ['Worn', o.side, 'var(--neon)'],
      ['Scrap', o.refund, 'var(--dim)'],
      ['Burnout', o.burn, 'var(--bad)'],
    ];
    h += `<div class="oddsbar" aria-hidden="true">${seg_.map(s => `<i style="width:${s[1]}%;background:${s[2]}"></i>`).join('')}</div>`;
    h += `<div class="odds">${seg_.map(s => `<div><small>${s[0]}</small><b>${s[1]}%</b></div>`).join('')}</div>`;
    h += `<div class="bd">${o.rows.map(r => `<span>${esc(r[0])}</span><b>${r[1] > 0 ? '+' : ''}${r[1]}</b>`).join('')}<span class="tot">Chance of an upgrade</span><b class="tot">${o.chance}%</b></div>`;
    if (o.noUpgrade)
      h += `<p class="note lg-warn">Tier ${o.target} is no better than your best part here (Tier ${o.best}). Mixing tiers drags the result down.</p>`;
    if (o.originals)
      h += `<p class="note lg-warn">This uses ${o.originals} original part${o.originals > 1 ? 's' : ''}. You cannot get those back.</p>`;
    h += `<div class="setrow"><label>Spend extra scrap: ${o.boostCost} per +6%</label><div class="seg">${[0, 1, 2, 3].map(n => `<button class="${benchBoost === n ? 'on' : ''}" data-a="benchBoost:${n}" ${p.scrap >= n * o.boostCost ? '' : 'disabled style="opacity:.4"'}>${n ? '+' + n * 6 + '%' : 'None'}</button>`).join('')}</div></div>`;
    h += `<div class="btnrow"><button class="btn go" data-a="benchGo" ${p.scrap >= o.cost ? '' : 'disabled'}>Kitbash ${parts.length} parts: ${o.chance}%${o.cost ? ' · ' + o.cost + ' scrap' : ''}</button><button class="btn alt" data-a="benchClear">Clear</button></div>`;
  }
  return h;
}

// ---- Repair tab ----

/**
 * Builds the Repair tab: the Repair Bay shortcut, emergency weld for the core, and every damaged
 * part with Patch (costs scrap and permanently lowers max integrity) and Donor (repair by
 * cannibalizing another part) options.
 * @returns {string} HTML
 */
function fixTab() {
  const p = player();
  const w = Game.weldInfo();
  let h = '';
  const bay = Game.nearMachine('repair');
  h += bay
    ? `<button class="btn go" data-a="benchBay">Use the Repair Bay beside you</button><p class="note">A bay repairs with no wear, and it is the only full fix for your core.</p>`
    : '<p class="note">Repair Bays do this cleanly. Out here, every fix has a cost.</p>';
  h += `<div class="sec"><span>CORE</span><b>${Math.round(p.core)} / ${p.coreMax}</b></div>`;
  h += `<div class="row"><span class="m"><div class="nm">Emergency weld</div><div class="sb" style="white-space:normal">Works up to ${w.ceil} core. ${w.left} left on this level.</div></span><button class="toggle on" data-a="benchWeld" ${w.amount > 0 && p.scrap >= w.cost ? '' : 'disabled style="opacity:.4"'}>${w.amount > 0 ? '+' + w.amount + ' · ' + w.cost : 'N/A'}</button></div>`;
  const dmg = p.parts.concat(p.inv).filter(q => q.integ < q.max);
  h += `<div class="sec"><span>DAMAGED PARTS</span><b>Scrap ${Math.round(p.scrap)}</b></div>`;
  if (!dmg.length) h += '<p class="note">None of your parts need repair.</p>';
  for (const q of dmg) {
    const i = Game.patchInfo(q);
    const open = benchRepairOpen === q.uid;
    h += `<div class="row${open ? ' sel' : ''}" style="flex-wrap:wrap"><span class="g">${partIconHTML(q, 24)}</span><span class="m"><div class="nm">${esc(partName(q))}</div><div class="sb">${p.parts.includes(q) ? 'Attached' : 'Bag'} · ${q.integ}/${q.max}${q.baseMax > q.max ? ', was ' + q.baseMax : ''}</div>${ibar(q)}</span>
      <button class="toggle" data-a="benchDonors:${q.uid}">DONOR</button><button class="toggle on" data-a="benchPatch:${q.uid}" ${i && i.amount > 0 && p.scrap >= i.cost ? '' : 'disabled style="opacity:.4"'}>${i && i.amount > 0 ? 'PATCH' : 'WORN OUT'}</button></div>`;
    if (i && i.amount > 0)
      h += `<div class="note">Patch: +${i.amount} for ${i.cost} scrap. ${i.wear ? 'Maximum integrity -' + i.wear + ', permanently.' : 'This part cannot wear any further.'}</div>`;
    if (open) {
      const donors = Game.workshopParts().filter(d => d !== q);
      h += donors.length
        ? donors
            .map(d => {
              const c = Game.cannibalInfo(q, d);
              return `<button class="row" data-a="benchUse:${q.uid}:${d.uid}"><span class="g">${partIconHTML(d, 24)}</span><span class="m"><div class="nm">${esc(partName(d))}</div><div class="sb">${p.inv.includes(d) ? 'Bag' : 'Floor'} · ${d.integ}/${d.max}${d.id === q.id ? ' · exact match' : d.kind === q.kind ? ' · same kind' : ' · poor match'}${c.clearsWear ? ' · removes wear' : ''}</div></span><span class="pr">+${c.amount}</span></button>`;
            })
            .join('')
        : '<p class="note">No donor parts in your bag or beside you.</p>';
    }
  }
  return h;
}

// ---- Strip tab ----

/**
 * Builds the Strip tab: every part in the workshop pool with the scrap it would give.
 * @returns {string} HTML
 */
function stripTab() {
  const p = player();
  const list = Game.workshopParts();
  const m = Game.nearMachine('scrap');
  let h = `<p class="note">Strip parts in your bag, under you or beside you. You do not need bag space. ${m ? 'The recycler beside you pays full price.' : 'A Recycling Unit pays 2.5 times as much.'} Better condition pays more.</p>`;
  h += `<div class="note">Scrap ${Math.round(p.scrap)} / ${p.st.scrapCap}</div>`;
  h +=
    list
      .map(
        q =>
          `<div class="row"><span class="g">${partIconHTML(q, 24)}</span><span class="m"><div class="nm">${q.orig ? '<span class="tag" style="color:var(--neon)">ORIG</span>' : ''}${esc(partName(q))}</div><div class="sb">${p.inv.includes(q) ? 'Bag' : 'Floor'} · T${q.tier} · ${q.integ}/${q.max}</div>${ibar(q)}</span><button class="toggle on" data-a="stripIt:${q.uid}" ${p.scrap < p.st.scrapCap ? '' : 'disabled style="opacity:.4"'}>+${Game.stripValue(q)}</button></div>`
      )
      .join('') || '<p class="note">Nothing to strip here.</p>';
  return h;
}

/**
 * Builds the Bench sheet contents: tab buttons plus the selected tab's body.
 * @returns {{title: string, sub: string, body: string}}
 */
function renderBench() {
  const tabs = [
    ['kit', 'Kitbash'],
    ['fix', 'Repair'],
    ['strip', 'Strip'],
  ];
  const body = { kit: kitTab, fix: fixTab, strip: stripTab }[benchTab]();
  return {
    title: 'Bench',
    sub: 'Scrap ' + Math.round(player().scrap) + ' / ' + player().st.scrapCap,
    body:
      `<div class="seg">${tabs.map(t => `<button class="${benchTab === t[0] ? 'on' : ''}" data-a="benchTab:${t[0]}">${t[1]}</button>`).join('')}</div>` +
      body,
  };
}

/** The Emergency weld button on the Repair tab: restores some core for scrap. */
ACT.benchWeld = () => {
  if (Game.weldCore()) {
    if (!G.over) drawSheet();
  }
};

/** The PATCH button on a damaged part (arg: part uid): field repair that wears the part. */
ACT.benchPatch = uid => {
  const q = findPart(uid);
  if (q && Game.patchPart(q) && !G.over) drawSheet();
};

/** The DONOR button on a damaged part (arg: part uid): shows or hides the donor list. */
ACT.benchDonors = uid => {
  benchRepairOpen = benchRepairOpen == uid ? null : +uid;
  drawSheet();
};

/** A donor row (arg: `damagedUid:donorUid`): consumes the donor to repair the damaged part. */
ACT.benchUse = arg => {
  const [a, d] = arg.split(':');
  const q = findPart(a),
    dn = findWorkshopPart(d);
  if (q && dn && Game.cannibalize(q, dn) && !G.over) {
    benchRepairOpen = null;
    drawSheet();
  }
};

/** The "Use the Repair Bay beside you" button: opens the Repair Bay sheet. */
ACT.benchBay = () => {
  const k = Game.nearMachine('repair');
  if (k) openRepair(k);
};
