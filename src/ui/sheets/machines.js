/**
 * Sheets for map machines and characters: hacking terminals, Fabricator, Repair Bay, Recycling
 * Unit (`scrap` machine), Coolant Vent, story characters (`npc`) and the Root console (`lectern`).
 *
 * Entry point: `openMachine(k)`, wired to `Hook.machine` and the dial center. It picks the sheet
 * by `k.type`. The rules are in the engine (src/engine/machines.js, workshop.js, field-repair.js,
 * encounters); these sheets show prices and odds and call the matching `Game.*` function.
 *
 * Quirk to know: several sheets assign their `ACT.*` handlers inside the `open*` function so they
 * can close over the machine `k`. They overwrite the previous machine's handlers, which is safe
 * because only one sheet is open at a time.
 */

/**
 * Opens the right sheet for a machine the player used. Lamps and capacitors have no sheet.
 * @param {Machine} k the machine (see `type`: terminal, fab, repair, scrap, coolant, npc, lectern)
 */
function openMachine(k) {
  if (k.type === 'terminal') return openTerminal(k);
  if (k.type === 'fab') return openFab(k);
  if (k.type === 'repair') return openRepair(k);
  if (k.type === 'scrap') return openScrap(k);
  if (k.type === 'coolant') return openCoolant(k);
  if (k.type === 'npc') return openNpc(k);
  if (k.type === 'lectern') return openLectern(k);
}

// ---- Terminal (hacking) ----

/**
 * Lines of the terminal's scrolling output. Reset when a terminal opens; only the last six are
 * shown. Entries may contain trusted HTML (`<span>` for color), so text added from the game
 * must be escaped first.
 * @type {string[]}
 */
let termLines = [];

/**
 * Opens a data terminal: trace meter, command list with success odds, and the output log.
 * `ACT.hack` is set here and acts on this terminal.
 * @param {Machine} k a terminal machine; `k.trace` is 0 to 100, `k.locked` after trace completes
 */
function openTerminal(k) {
  termLines = [
    `> NODE ${STRATA[G.depth].code}/${k.id} // HALCYON PUBLIC ACCESS`,
    k.locked ? '> ACCESS LOCKED. TRACE COMPLETE.' : '> Select a command.',
  ];
  openSheet(() => {
    const cmds = k.locked ? [] : Game.terminalCommands(k);
    const tr = Math.min(100, Math.round(k.trace || 0));
    let h = `<div class="gauge"><div class="lbl"><span>TRACE</span><b>${tr}%</b></div><div class="bar"><i style="width:${tr}%;background:var(--bad)"></i></div></div>
    <div class="term">${termLines.slice(-6).join('\n')}</div>`;
    if (k.locked)
      h += '<p class="note">This terminal is locked out. A repo crew is on its way.</p>';
    h += cmds
      .map(
        c =>
          `<button class="row" data-a="hack:${c.id}"><span class="m"><div class="nm" style="white-space:normal">${esc(c.label)}</div><div class="sb" style="white-space:normal">${esc(c.desc)}</div></span><span class="pr">${c.pct}%</span></button>`
      )
      .join('');
    h += `<p class="note">Failure raises trace a lot. Success raises it a little. At 100%, the terminal locks and hunters come. Your hacking bonus is +${Math.round(player().st.hack)}.</p>`;
    return { title: k.name, sub: 'Tier ' + k.tier + ' · Hacking', body: h };
  });
  /** A command button on the terminal sheet (arg: command id): attempts the hack. */
  ACT.hack = id => {
    const cmds = Game.terminalCommands(k);
    const c = cmds.find(x => x.id === id);
    sfx('hackKey');
    const r = Game.runHack(k, id);
    if (!r) return;
    sfx(r.locked ? 'hackLock' : r.ok ? 'hackOk' : 'hackNo');
    termLines.push(
      `> ${c.label}`,
      r.ok
        ? `<span class="ok">ROLL ${r.roll} UNDER ${r.pct}: GRANTED</span>`
        : `<span class="no">ROLL ${r.roll} OVER ${r.pct}: DENIED</span>`,
      esc(r.msg)
    );
    if (r.locked) termLines.push('<span class="no">TRACE COMPLETE. LOCKED.</span>');
    haptic(r.ok ? 8 : 26);
    if (G.over) return;
    drawSheet();
  };
}

// ---- Fabricator ----

/**
 * Selected tab of the Fabricator sheet: `build` (make a part from a known schematic) or `refit`
 * (add a permanent modifier to a part).
 * @type {string}
 */
let fabTab = 'build';

/**
 * Opens the Fabricator sheet. Build lists known schematics (`G.schem`) with their scrap cost;
 * Refit lists parts that have no refit yet. Prices come from `Game.fabCost` and `Game.refitCost`.
 * @param {Machine} k the Fabricator
 */
function openFab(k) {
  openSheet(() => {
    const p = player();
    let h = `<div class="seg"><button class="${fabTab === 'build' ? 'on' : ''}" data-a="fabTab:build">Build</button><button class="${fabTab === 'refit' ? 'on' : ''}" data-a="fabTab:refit">Refit</button></div><div class="note">You have <b style="color:#8bff5a">${Math.round(p.scrap)}</b> scrap.</div>`;
    if (fabTab === 'build') {
      const list = G.schem.slice().sort((a, b) => PART_DEFS[a].tier - PART_DEFS[b].tier);
      h += list
        .map(id => {
          const d = PART_DEFS[id],
            c = Game.fabCost(id);
          return `<div class="row"><span class="g">${partIconHTML(d, 24)}</span><span class="m"><div class="nm">${esc(d.name)}</div><div class="sb">${SLOT_INFO[d.slot].name} · ${KIND_INFO[d.kind].name} · Tier ${d.tier} · ${esc(d.text)}</div></span><button class="toggle on" data-a="fab:${id}" ${p.scrap >= c ? '' : 'disabled style="opacity:.4"'}>${c}◆</button></div>`;
        })
        .join('');
      h +=
        '<p class="note">Find more schematics at terminals, or by scrapping parts at a Recycling Unit.</p>';
    } else {
      const parts = p.parts.concat(p.inv).filter(q => !q.refit);
      h += '<p class="note">Each part can take one refit. Refits are permanent.</p>';
      h +=
        parts
          .map(q => {
            const opts = REFITS.filter(r => !r.kinds || r.kinds.includes(q.kind));
            const c = Game.refitCost(q);
            return `<div class="card"><h3 style="color:${KIND_INFO[q.kind].color}">${esc(partName(q))}<small>${c} scrap</small></h3><div class="seg">${opts.map(r => `<button data-a="refit:${q.uid}:${r.id}" ${p.scrap >= c ? '' : 'disabled style="opacity:.4"'}>${esc(r.name)}<div class="note">${esc(r.note)}</div></button>`).join('')}</div></div>`;
          })
          .join('') || '<p class="note">Everything you own has been refit already.</p>';
    }
    h += `<button class="btn" data-a="tab:bench">Open the kitbash bench (bonus here)</button>`;
    return { title: 'Fabricator', sub: 'Build parts. Refit parts.', body: h };
  });
}

/** A Fabricator tab button (arg: `build` or `refit`). */
ACT.fabTab = t => {
  fabTab = t;
  drawSheet();
};

/** A schematic row on the Build tab (arg: part id): fabricates it into the bag. */
ACT.fab = id => {
  if (Game.fabricate(id)) {
    sfx('fab');
    toast('Fabricated. It is in your bag.');
    drawSheet();
  }
};

/** A refit choice on the Refit tab (arg: `partUid:refitId`). */
ACT.refit = arg => {
  const [u, r] = arg.split(':');
  const q = findPart(u);
  if (q && Game.refit(q, r)) drawSheet();
};

// ---- Repair Bay ----

/**
 * Opens the Repair Bay sheet: repair the core (also clears corruption), repair damaged parts, and
 * overhaul worn parts (restores max integrity lost to field patches). Each bay has limited
 * charges, `k.charges` for parts and `k.coreCharges` for the core. Buttons are disabled when the
 * player lacks the scrap. Costs shown: core 0.5 scrap per point, parts 0.35 per point.
 * @param {Machine} k the Repair Bay
 */
function openRepair(k) {
  openSheet(() => {
    const p = player();
    let h = `<div class="stats"><div><small>Scrap</small><b>${Math.round(p.scrap)}</b></div><div><small>Part charge</small><b>${k.charges}</b></div><div><small>Core charge</small><b>${k.coreCharges}</b></div></div>`;
    const need = p.coreMax - p.core;
    const coreCan = Math.min(need, k.coreCharges);
    h += `<div class="row"><span class="m"><div class="nm">Core</div><div class="sb">${Math.round(p.core)}/${p.coreMax}. Also purges corruption.</div></span><button class="toggle on" data-a="repCore" ${coreCan > 0 && p.scrap >= Math.ceil(coreCan * 0.5) ? '' : 'disabled style="opacity:.4"'}>+${coreCan} · ${Math.ceil(coreCan * 0.5)}◆</button></div>`;
    const dmg = p.parts.concat(p.inv).filter(q => q.integ < q.max);
    h +=
      dmg
        .map(q => {
          const can = Math.min(q.max - q.integ, k.charges),
            c = Math.ceil(can * 0.35);
          return `<div class="row"><span class="m"><div class="nm">${esc(partName(q))}</div><div class="sb">${q.integ}/${q.max}</div>${ibar(q)}</span><button class="toggle on" data-a="repPart:${q.uid}" ${can > 0 && p.scrap >= c ? '' : 'disabled style="opacity:.4"'}>+${can} · ${c}◆</button></div>`;
        })
        .join('') || '<p class="note">None of your parts need repair.</p>';
    const worn = p.parts.concat(p.inv).filter(q => Game.overhaulInfo(q));
    if (worn.length)
      h +=
        `<div class="sec"><span>OVERHAUL</span><b>Removes patch wear</b></div>` +
        worn
          .map(q => {
            const o = Game.overhaulInfo(q);
            return `<div class="row"><span class="m"><div class="nm">${esc(partName(q))}</div><div class="sb">Max ${q.max}, was ${q.baseMax}</div></span><button class="toggle on" data-a="repOver:${q.uid}" ${p.scrap >= o.cost && k.charges >= o.amount ? '' : 'disabled style="opacity:.4"'}>+${o.amount} · ${o.cost}</button></div>`;
          })
          .join('');
    return { title: 'Repair Bay', sub: 'Limited charge per bay', body: h };
  });
  /** The Core button on the Repair Bay sheet. */
  ACT.repCore = () => {
    if (Game.repairCore(k)) sfx('repair');
    drawSheet();
  };
  /** An Overhaul button (arg: part uid). */
  ACT.repOver = uid => {
    const q = findPart(uid);
    if (q && Game.overhaul(k, q)) sfx('repair');
    drawSheet();
  };
  /** A part Repair button (arg: part uid). */
  ACT.repPart = uid => {
    const q = findPart(uid);
    if (q) {
      if (Game.repairPart(k, q)) sfx('repair');
      drawSheet();
    }
  };
}

// ---- Recycling Unit and Coolant Vent ----

/**
 * Opens the Recycling Unit sheet: lists parts in the bag and on the floor beside the player with
 * the scrap each pays at the machine. Uses `ACT.stripIt` from bench.js.
 * @param {Machine} k the Recycling Unit (unused; the pool is relative to the player)
 */
function openScrap(k) {
  openSheet(() => {
    const p = player();
    const list = Game.workshopParts();
    let h =
      '<p class="note">Feed it parts from your bag or from the floor next to you. It pays much more than stripping by hand, and often recovers the schematic.</p>';
    h +=
      list
        .map(
          q =>
            `<div class="row"><span class="g">${partIconHTML(q, 24)}</span><span class="m"><div class="nm">${esc(partName(q))}</div><div class="sb">${p.inv.includes(q) ? 'Bag' : 'Floor'} · T${q.tier} · ${q.integ}/${q.max}${G.schem.includes(q.id) ? ' · schematic known' : ''}</div></span><button class="toggle on" data-a="stripIt:${q.uid}">+${Game.stripValue(q, true)}</button></div>`
        )
        .join('') || '<p class="note">Nothing in your bag or on the floor beside you.</p>';
    return {
      title: 'Recycling Unit',
      sub: 'Scrap ' + Math.round(p.scrap) + ' / ' + p.st.scrapCap,
      body: h,
    };
  });
}

/**
 * Opens the Coolant Vent sheet: one flush clears all heat and uses one of the vent's charges.
 * @param {Machine} k the vent; `k.charges` is how many flushes are left
 */
function openCoolant(k) {
  openSheet(() => {
    const p = player();
    return {
      title: 'Coolant Vent',
      sub: k.charges + ' flushes left',
      body: `<p>Your heat is <b>${Math.round(p.heat)}</b>. A flush clears it completely.</p><button class="btn go" data-a="cool" ${k.charges > 0 ? '' : 'disabled'}>Flush coolant</button>`,
    };
  });
  /** The "Flush coolant" button on the Coolant Vent sheet. */
  ACT.cool = () => {
    if (Game.useCoolant(k)) sfx('vent');
    closeSheet();
  };
}

// ---- Characters and the Root console ----

/**
 * Opens an encounter with a map character: story text and a list of choices (some locked behind
 * a requirement). After a choice, the sheet shows the outcome text. `ACT.enc` is set here.
 * @param {Machine} k the character, with `k.enc` an id in `ENCOUNTERS` and `k.done` once used
 */
function openNpc(k) {
  const enc = ENCOUNTERS[k.enc];
  if (k.done) {
    sheetSimple(enc.name, 'Contact', '<p class="note">There is nothing more to say here.</p>');
    return;
  }
  let result = null;
  openSheet(() => {
    if (result)
      return {
        title: enc.name,
        sub: 'Contact',
        body: `<div class="doc">${result
          .split('\n\n')
          .map(x => `<p>${esc(x)}</p>`)
          .join('')}</div><button class="btn" data-a="closeSheet">Continue</button>`,
      };
    const opts = enc.opts
      .map((o, i) => {
        const ok = !o.req || o.req(G);
        return `<button class="opt" data-a="enc:${i}" ${ok ? '' : 'disabled'}><b>${esc(o.l)}</b>${ok ? '' : `<span>${esc(o.reqText)}</span>`}</button>`;
      })
      .join('');
    return {
      title: enc.name,
      sub: STRATA[G.depth].name,
      body: `<div class="portrait">${portraitHTML(specURL({ body: enc.art.body, eye: enc.art.eye, c: enc.art.c, mood: 'civil', rig: { drive: 'none', count: 0, arms: [], armor: 0 }, immobile: true }), 72, enc.name)}</div><div class="doc">${enc.text
        .split('\n\n')
        .map(x => `<p>${esc(x)}</p>`)
        .join('')}</div><div class="optlist">${opts}</div>`,
    };
  });
  /** A choice button in an encounter (arg: index into the encounter options). */
  ACT.enc = i => {
    const o = enc.opts[+i];
    result = Game.runEncounter(k, o.fx, o.r);
    drawSheet();
    const b = document.querySelector('.sheet-b');
    if (b) b.scrollTop = 0;
    refresh();
  };
}

/**
 * Opens the Root console (`lectern`, the final-room terminal). While the Landlord (`magistrate`)
 * lives it only shows a locked message; once it is dead it starts the ending choice.
 * @param {Machine} k the console (unused)
 */
function openLectern(k) {
  if (!G.flags.magistrateDead) {
    sheetSimple(
      'Root Console',
      'L-08',
      '<p>A desk lamp, a chair and one port the right size for the key. The Landlord is still running. It will not let you plug in while it can stop you.</p>'
    );
    return;
  }
  showEndingChoice();
}
