/**
 * The RIG tab (`rack` in the code): the player's attached parts, derived stats and firmware.
 *
 * Entry point: `openRack`. `rackBody(p, interactive)` builds the body and is also used by the
 * bench in bench.js (non-interactive). Stat values come from `player().st`, computed by `derive`
 * in src/engine/stats.js. Each part row has ON/OFF and OC (overclock) toggles; tapping a part
 * opens its card with Repair, Detach and Drop.
 *
 * `findPart` is shared with bag.js, which looks up parts in the bag by uid the same way.
 */

/**
 * Builds the HTML of the RIG tab: portrait, stat grid, warnings, then the four slot groups
 * (head, torso, arms, legs) with their parts, and finally firmware and frame notes.
 * @param {Bot} p the player robot
 * @param {boolean} [interactive] false for a read-only view: no expandable rows and no firmware
 *   or frame section
 * @returns {string} HTML
 */
function rackBody(p, interactive = true) {
  const s = p.st;
  // Net energy per turn: generated minus upkeep, rounded to one decimal.
  const net = Math.round((s.gen - s.upE) * 10) / 10;
  const heatNet = Math.round((s.upH - s.diss) * 10) / 10;
  // moveTime is in clock ticks per step; 100 ticks is 100% speed.
  const speed = Math.round(10000 / s.moveTime);
  const over = s.mass > s.sup;
  // Stat grid cells as [label, value, CSS class]; class `down` highlights a bad value.
  const cells = [
    ['Energy/turn', (net > 0 ? '+' : '') + net, net < 0 ? 'down' : ''],
    ['Heat/turn', (heatNet > 0 ? '+' : '') + heatNet, heatNet > 0 ? 'down' : ''],
    ['Mass / support', Math.round(s.mass) + ' / ' + s.sup, over ? 'down' : ''],
    ['Speed', speed + '%', ''],
    ['Move time', s.moveTime, ''],
    ['Drive', s.ptype ? DRIVE_INFO[s.ptype].name : 'Crawling', s.ptype ? '' : 'down'],
    ['Accuracy', '+' + s.acc, ''],
    ['Evasion', s.evade, ''],
    ['Sight', s.sight + (s.scan ? ' / scan ' + Math.round(s.scan) : ''), ''],
    ['Hacking', '+' + Math.round(s.hack), ''],
    ['Bag', p.inv.length + ' / ' + s.inv, ''],
    ['Corruption', Math.round(p.corrupt || 0) + '%', p.corrupt > 20 ? 'down' : ''],
  ];
  const ch0 = CHASSIS[G.chassis];
  let h = `<div class="portrait">${portraitHTML(canvasURL(botSprite(p, null, false)), 72, 'Your robot')}<div class="note"><b style="color:var(--neon-hi)">${esc(G.name)}</b><br>${esc(ch0.name)}<br>Your body changes with what you attach.</div></div><div class="stats">${cells.map(c => `<div><small>${c[0]}</small><b class="${c[2]}">${esc(c[1])}</b></div>`).join('')}</div>`;
  if (s.mass > s.sup)
    h += `<div class="note lg-warn">Overweight. You are moving slower than your drive allows. Add support, or detach some mass.</div>`;
  if (s.idleDrives.length)
    h += `<div class="note lg-warn">Mixed drives: only your strongest drive type runs. The others are idle.</div>`;
  const hits = slotHitWeights(p);
  const hitSum = hits.reduce((a, e) => a + e[1], 0);
  for (const slot in SLOT_INFO) {
    const ps = p.parts.filter(q => q.slot === slot);
    // How often an incoming hit lands on this part of the body, which is what plating here covers.
    const share = Math.round((100 * (hits.find(e => e[0] === slot) || [0, 0])[1]) / hitSum);
    h += `<div class="sec"><span style="color:${SLOT_INFO[slot].color}">${SLOT_INFO[slot].name}</span><b>${share ? share + '% of hits · ' : ''}${ps.length} / ${p.slots[slot]}</b></div>`;
    for (const q of ps) {
      const open = interactive && rackOpen === q.uid;
      const idle = s.idleDrives.includes(q.uid);
      h += `<div class="row${q.on ? '' : ' off'}${open ? ' sel' : ''}">
        <button class="m" data-a="rackPick:${q.uid}" style="text-align:left;min-height:34px"><div class="nm" style="color:${KIND_INFO[q.kind].color}">${q.orig ? '<span class="tag" style="color:var(--neon)">ORIG</span>' : ''}${esc(partName(q))}</div><div class="sb">${idle ? 'Idle: mixed drive · ' : ''}${KIND_INFO[q.kind].name} · ${q.integ}/${q.max}${q.over ? ' · overclocked' : ''}</div>${ibar(q)}</button>
        ${q.over ? '<button class="toggle oc" data-a="rackOc:' + q.uid + '">OC</button>' : ''}
        <button class="toggle ${q.on ? 'on' : ''}" data-a="rackToggle:${q.uid}">${q.on ? 'ON' : 'OFF'}</button></div>`;
      if (open) {
        h +=
          partCard(q) +
          `<div class="btnrow">
        <button class="btn alt" data-a="rackOc:${q.uid}">${q.over ? 'Stop overclock' : 'Overclock'}</button>
        ${q.integ < q.max ? `<button class="btn" data-a="benchRepair:${q.uid}">Repair</button>` : ''}<button class="btn alt" data-a="rackDetach:${q.uid}">Detach</button>
        <button class="btn alt" data-a="rackDrop:${q.uid}">Drop</button>
        ${q.droneBay ? `<button class="btn" data-a="drone">Deploy drone</button>` : ''}</div>
        <div class="note">Overclocking gives +30% output and much more heat.</div>`;
      }
    }
    for (let i = ps.length; i < p.slots[slot]; i++)
      h += `<div class="row empty">Empty ${SLOT_INFO[slot].name.toLowerCase()} slot</div>`;
  }
  if (interactive) {
    h += `<div class="sec"><span>FIRMWARE</span><b>${G.fw.length}</b></div>`;
    h += G.fw.length
      ? G.fw
          .map(
            f =>
              `<div class="note"><b style="color:var(--neon-hi)">${esc(FIRMWARE[f].name)}.</b> ${esc(FIRMWARE[f].text)}</div>`
          )
          .join('')
      : '<div class="note">None yet. You pick firmware each time you climb a floor.</div>';
    const ch = CHASSIS[G.chassis];
    h += `<div class="sec"><span>FRAME</span></div><div class="note"><b style="color:var(--neon-hi)">${esc(ch.name)}.</b> ${esc(ch.perk)}</div>`;
    if (G.flags.policy)
      h += `<div class="note lg-good">Policy active. Your next killing blow is covered.</div>`;
    if (G.seals) h += `<div class="note lg-story">Forged certificates: ${G.seals} / 3</div>`;
  }
  return h;
}

// ---- Opening and state ----

/**
 * `uid` of the part whose row is expanded on the RIG tab, or null if none is.
 * @type {?number}
 */
let rackOpen = null;

/** Opens the RIG tab sheet with every row collapsed. */
function openRack() {
  rackOpen = null;
  openSheet(() => ({
    title: 'Rig',
    sub: player().parts.length + ' parts attached',
    body: rackBody(player()),
  }));
}

/**
 * Finds one of the player's parts by uid, attached or in the bag. Uids arrive from `data-a`
 * attributes as strings, hence `==`.
 * @param {string|number} uid part uid
 * @returns {Part|undefined}
 */
const findPart = uid => {
  const p = player();
  return p.parts.find(q => q.uid == uid) || p.inv.find(q => q.uid == uid);
};

// ---- Handlers ----

/** A part row on the RIG tab (arg: part uid): expands it, or collapses it if open. */
ACT.rackPick = uid => {
  rackOpen = rackOpen == uid ? null : +uid;
  drawSheet();
};

/** The ON/OFF toggle on a part row (arg: part uid). */
ACT.rackToggle = uid => {
  const q = findPart(uid);
  if (q) {
    Game.togglePart(q);
    drawSheet();
    refresh();
  }
};

/** The OC button or "Overclock" button on a part (arg: part uid): toggles overclock. */
ACT.rackOc = uid => {
  const q = findPart(uid);
  if (q) {
    Game.overclock(q);
    hintOnce('oc', 'Overclocked parts run hot. Keep an eye on the Heat gauge.');
    drawSheet();
    refresh();
  }
};

/** The Detach button on an open part (arg: part uid): moves it to the bag. */
ACT.rackDetach = uid => {
  const q = findPart(uid);
  if (q) {
    Game.detachPart(q);
    rackOpen = null;
    drawSheet();
  }
};

/** The Drop button on an open part (arg: part uid): leaves it on the floor. */
ACT.rackDrop = uid => {
  const q = findPart(uid);
  if (q) {
    Game.dropPart(q);
    rackOpen = null;
    drawSheet();
  }
};

/** The "Deploy drone" button on a drone-bay part: launches a drone and closes the sheet. */
ACT.drone = () => {
  Game.deployDrone();
  closeSheet();
};
