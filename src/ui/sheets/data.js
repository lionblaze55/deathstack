/**
 * The DATA tab (`codex` in the code): story shards, robots seen, the manual, and run statistics.
 *
 * Entry point: `openCodex(tab)`, where tab is `rec` (shards, i.e. `G.docs`), `bots`, `manual` or
 * `stats`. Shard text comes from `DOCS` in src/data/story.js. The manual is the static table in
 * `manualHTML` at the bottom of this file; update it when controls or rules change.
 */

// ---- State and opening ----

/**
 * Currently selected tab of the DATA sheet (`rec`, `bots`, `manual` or `stats`), and `docOpen`,
 * the key of the shard being read in `DOCS` or null when showing the shard list.
 * @type {string}
 */
let codexTab = 'rec',
  docOpen = null;

/**
 * Opens the DATA sheet.
 * @param {string} [tab] tab to show first; defaults to `rec` (shards)
 */
function openCodex(tab) {
  codexTab = tab || 'rec';
  docOpen = null;
  openSheet(renderCodex);
}

/**
 * Builds the DATA sheet contents for the current tab.
 * @returns {{title: string, sub: string, body: string}}
 */
function renderCodex() {
  const tabs = [
    ['rec', 'Shards'],
    ['bots', 'Robots'],
    ['manual', 'Manual'],
    ['stats', 'Run'],
  ];
  let h = `<div class="seg">${tabs.map(t => `<button class="${codexTab === t[0] ? 'on' : ''}" data-a="codexTab:${t[0]}">${t[1]}</button>`).join('')}</div>`;
  if (codexTab === 'rec') {
    h += `<div class="note">Shards decrypted: <b style="color:var(--neon-hi)">${G.docs.length}</b> of ${Object.keys(DOCS).length}. Read ${DOC_GOAL} to understand what you carry. Terminals and strangers hold the rest.</div>`;
    if (docOpen) {
      const d = DOCS[docOpen];
      h += `<div class="doc"><div class="k">${esc(d.k)}</div><h3>${esc(d.t)}</h3>${d.b
        .split('\n\n')
        .map(x => `<p>${esc(x)}</p>`)
        .join('')}</div><button class="btn alt" data-a="docClose">Back to shards</button>`;
    } else {
      h += `<div class="optlist">${G.docs
        .slice()
        .reverse()
        .map(
          k =>
            `<button class="row" data-a="docOpen:${k}"><span class="m"><div class="nm">${esc(DOCS[k].t)}</div><div class="sb">${esc(DOCS[k].k)} · ${STRATA[DOCS[k].s].code}</div></span></button>`
        )
        .join('')}</div>`;
    }
  } else if (codexTab === 'bots') {
    const ks = Object.keys(G.sighted);
    h += ks.length
      ? ks
          .map(
            k =>
              `<div class="row" style="align-items:flex-start">${portraitHTML(specURL(kindSpec(k)), 48, BOTS[k].name)}<span class="m"><div class="nm">${esc(BOTS[k].name)} <span class="note">Tier ${BOTS[k].tier}${G.stats.kills[k] ? ' · ' + G.stats.kills[k] + ' destroyed' : ''}</span></div><div class="note" style="white-space:normal">${esc(BOTS[k].desc)}</div></span></div>`
          )
          .join('')
      : '<p class="note">You have not seen anyone yet.</p>';
  } else if (codexTab === 'manual') {
    h += manualHTML();
  } else {
    const st = G.stats;
    const ch = CHASSIS[G.chassis];
    h += `<div class="stats">
      <div><small>Frame</small><b style="font-size:11px">${esc(ch.name.replace(' Frame', ''))}</b></div><div><small>Difficulty</small><b>${esc(diff().name)}</b></div><div><small>Seed</small><b style="font-size:11px">${esc(G.seed)}</b></div>
      <div><small>Destroyed</small><b>${st.killTotal}</b></div><div><small>Parts lost</small><b>${st.partsLost}</b></div><div><small>Parts attached</small><b>${st.attached}</b></div>
      <div><small>Hacks</small><b>${st.hackOk}/${st.hacks}</b></div><div><small>Fabricated</small><b>${st.fabbed}</b></div><div><small>Originals left</small><b>${Game.originalsLeft()}</b></div></div>`;
    if (G.clauses.length)
      h += `<div class="note">Clauses: ${G.clauses.map(c => esc(CLAUSES[c].name)).join(', ')}</div>`;
    h += `<div class="sec"><span>YOU ARE MADE OF</span></div><div class="note" style="white-space:pre-line">${Object.entries(
      Game.madeOf()
    )
      .map(([k, v]) => v + ' · ' + esc(k))
      .join('\n')}</div>`;
  }
  return { title: 'Data', sub: 'Decrypted from the Stack', body: h };
}

// ---- Handlers ----

/** A tab button on the DATA sheet (arg: tab name): switches tab. */
ACT.codexTab = t => {
  codexTab = t;
  docOpen = null;
  drawSheet();
};

/** A shard in the list (arg: shard key in `DOCS`): opens it for reading, scrolled to top. */
ACT.docOpen = k => {
  docOpen = k;
  drawSheet();
  const b = document.querySelector('.sheet-b');
  if (b) b.scrollTop = 0;
};

/** The "Back to shards" button: returns from a shard to the list. */
ACT.docClose = () => {
  docOpen = null;
  drawSheet();
};

// ---- Manual ----

/**
 * HTML of the in-game manual tab. The `rows` table is `[heading, text]` pairs, shown in order
 * as a definition list; both are escaped. Numbers in the text (heat thresholds, reboot time, rat
 * tracking time) are copied from the game rules by hand and are not read from the engine, so
 * they go stale if the rules change.
 * @returns {string} HTML
 */
function manualHTML() {
  const rows = [
    [
      'The dial',
      'Tap a wedge to take one step. Hold it to keep walking. Slide your thumb around the dial to steer. Flick outward from the center to sprint until something interesting happens. Each wedge shows what is in that direction: red means an enemy, with your hit chance.',
    ],
    [
      'The dial center',
      'It changes with what you can do: TAKE a part, USE a machine, ASCEND at a lift, or WAIT. Hold it to rest until you are disturbed.',
    ],
    [
      'The trigger',
      'Press it to fire every active weapon at your target. Hold it for the full firing solution. Slide across it to change target. AIM makes a called shot at the core or a part of the body.',
    ],
    [
      'Weapon tabs',
      'Tap to switch a weapon on or off. Each one shows its own hit chance. FAR means out of range, NRG means low energy, SCR means low scrap.',
    ],
    [
      'Reading a robot',
      'Sprites are built from what a robot is really wearing, so you can see its legs, guns and plating, and see them go when you shoot them off. Its eyes show what it knows: dim half-closed eyes mean it has not noticed you, red eyes and corner brackets mean it is hunting you, flickering blue means it is stunned, and soft eyes mean a bystander or ally.',
    ],
    [
      'The map',
      'Tap an enemy to lock on, and tap again to inspect it. Tap a tile to see what it is, tap again to walk there. Pinch to zoom, and drag to look around.',
    ],
    ['Parts', 'You are what you have attached. When a part reaches 0 integrity it is gone.'],
    [
      'Your body',
      'Every part goes on your head, torso, arms or legs, and each has its own slots. A hit lands on one part of the body first, then on something attached there. Bulkier parts take more of the hits, so plating protects whatever shares its part of the body and nothing else. Your core is in your torso, along with power, cooling and storage, so what you leave out of there matters. If you have nothing on your head, arms or legs, those hits land elsewhere.',
    ],
    [
      'Energy',
      'Power parts make energy. Firing, moving on some drives and running gear all spend it. In a brownout, most gear stops working.',
    ],
    [
      'Scrap',
      'Pick it up from the floor. It feeds ballistic weapons and launchers, fabrication, and repair.',
    ],
    [
      'Heat',
      'Firing and running hot make heat. Vents dissipate it. Past 100 your accuracy falls. Past 150 parts start to burn. Past 220 your core burns too.',
    ],
    [
      'Mass and support',
      'Drives give support. If your mass goes over your support, you slow down, sometimes badly. Only your strongest drive type runs at once.',
    ],
    [
      'Wanted level',
      'Fighting, being reported and failing hacks all raise it. Past 30, repo crews start to arrive. It falls if you stay quiet, and it rises again if you linger on a floor too long.',
    ],
    [
      'Damage types',
      Object.values(DMG_INFO)
        .map(d => d.name + ': ' + d.note)
        .join(' '),
    ],
    [
      'Hit chance',
      'Base 60. Adds your targeting and the weapon. Subtracts moving, range, recoil from other weapons in the volley, and target evasion. Evasion comes from the drive type: flight is the hardest to hit.',
    ],
    [
      'Machines',
      'Terminal: hack it. Fabricator: build and refit parts. Repair bay: fix parts and core. Recycler: scrap parts for materials and schematics. Coolant vent: clears heat. Plasma tank: explodes when shot.',
    ],
    [
      'Stripping',
      'Any part in your bag, under you or next to you can be stripped for scrap, even with a full bag. Better condition pays more. A Recycling Unit pays 2.5 times as much and recovers schematics more often.',
    ],
    [
      'Kitbashing',
      'On the BENCH tab, pick 2 to 5 old parts and roll for a part one tier above their average. More parts, matching parts and a Fabricator beside you improve the odds, and you can burn extra scrap for more. The parts are always used up. Failure can leave you a worn part, some scrap, or nothing but heat.',
    ],
    [
      'Repair',
      "Repair Bays fix parts cleanly and restore your core. In the field, a patch costs scrap and permanently lowers that part's maximum integrity. Rebuilding from a donor part costs no scrap, and a matching donor also removes wear. An emergency weld restores some core, up to 60%, a limited amount per level.",
    ],
    [
      'Taking robots alive',
      'Tap LETHAL at the top of the weapon list to switch to DISABLE. You get -8 to hit, and a robot that would be destroyed goes offline instead. Walk into it, or tap GUT, to choose which parts to pull. Parts come out in the condition they were in, with a small chance of damage, and each one takes time. A disabled robot reboots after about 80 turns unless you pull its power part. You can also finish it off, or push past it.',
    ],
    [
      'Losing a fight',
      'When your core fails, rogue Chop Rats strip about half your parts and some scrap, and you wake up elsewhere with a damaged core and your weakest power part, drive and weapon. Each takedown takes a little more and lowers your maximum core slightly. The rats wear what they took, and your map tracks them for 150 turns. Destroy or gut them to get everything back. If you chose Permadeath when you started, the run ends instead.',
    ],
    [
      'Climbing',
      'Each lift gives you more slots and a firmware choice, and raises your maximum core. There is no way back down.',
    ],
    [
      'Keyboard',
      'Arrow keys or numpad to move. F fire. X lethal or disable. Tab next target. Period wait. G or Enter for the dial center. R rig, I bag, M map, Shift+L log, C data, V music on or off.',
    ],
    [
      'Saves',
      'The game autosaves as you play. Open Saves from the title screen or from SET to use the three manual slots, or to export and import JSON files. Export everything to move all your saves and settings to another device.',
    ],
    [
      'Audio',
      'Music and sound effects turn on and off separately under SET, each with its own volume. Music starts after your first tap, and adds drums when you are in a fight.',
    ],
  ];
  return `<div class="manual"><dl>${rows.map(r => `<dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd>`).join('')}</dl></div>`;
}
