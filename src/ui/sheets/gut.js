/**
 * The salvage sheet for a disabled robot: pull its parts, finish it off, or push past it.
 *
 * Entry point: `openGut(b)`, reached through `Hook.gut` or from `openBot` when the robot is
 * disabled. The engine rules (pull time, damage risk, reboot) live in src/engine/gutting.js; this
 * file only presents them and calls `Game.gutPart`, `Game.finishBot` and `Game.shovePast`.
 * A disabled robot with a power part reboots at `b.rebootAt` (in ticks, compared with `G.clock`)
 * unless its power part is pulled first.
 */

/**
 * Opens the sheet for a disabled robot. Closes itself if the robot died or is no longer disabled.
 * Pull buttons only work when the player is adjacent; otherwise a "Walk over" button appears.
 * @param {Bot} b the disabled robot
 */
function openGut(b) {
  openSheet(() => {
    if (b.dead || !b.disabled) return null;
    const p = player();
    const near = cheb(p.x, p.y, b.x, b.y) === 1;
    const powered = b.parts.some(q => q.kind === 'power');
    const left = Math.max(0, Math.ceil((b.rebootAt - G.clock) / 100));
    const risk = Math.round(Game.gutRisk() * 100);
    const parts = b.parts.filter(q => !q.nodrop);
    let h = `<div class="stats"><div><small>Status</small><b>Offline</b></div><div><small>Reboots in</small><b class="${powered && left < 10 ? 'down' : ''}">${powered ? left + ' turns' : 'Never'}</b></div><div><small>Bag</small><b>${p.inv.length} / ${p.st.inv}</b></div></div>`;
    h += `<p class="note">${powered ? 'Pull its power part and it can never get back up.' : 'No power left. It is staying down.'} Each pull takes time, with a ${risk}% chance of damaging the part. If your bag is full, parts land on the floor.</p>`;
    if (!near) h += `<button class="btn go" data-a="gutWalk:${b.id}">Walk over to it</button>`;
    h += `<div class="sec"><span>PARTS</span><b>${parts.length}</b></div>`;
    h +=
      parts
        .map(
          q =>
            `<div class="row"><span class="g">${partIconHTML(q, 24)}</span><span class="m"><div class="nm" style="color:${KIND_INFO[q.kind].color}">${q.stolen ? '<span class="tag" style="color:#c6e04a">YOURS</span>' : ''}${esc(partName(q))}</div><div class="sb">${SLOT_INFO[q.slot].name} · ${KIND_INFO[q.kind].name} · T${q.tier} · ${q.integ}/${q.max} · ${Game.gutTime(q)} time</div>${ibar(q)}</span><button class="toggle on" data-a="gutPull:${b.id}:${q.uid}" ${near ? '' : 'disabled style="opacity:.4"'}>PULL</button></div>`
        )
        .join('') || '<p class="note">Nothing left worth taking.</p>';
    if (near)
      h += `<div class="btnrow"><button class="btn alt" data-a="gutFinish:${b.id}">Finish it off</button><button class="btn alt" data-a="gutPush:${b.id}">Push past it</button></div>`;
    return { title: b.name + b.tag, sub: 'Disabled · Tier ' + (b.tier || 1), body: h };
  });
}

/**
 * Finds a robot by id. Ids come from `data-a` arguments, so they arrive as strings (hence `==`).
 * @param {string|number} id robot id
 * @returns {Bot|undefined} the robot, or undefined if it is gone
 */
const botById = id => G.bots.find(b => b.id == id);

// ---- Handlers ----

/** A PULL button on the gut sheet (arg: `botId:partUid`): removes that part from the robot. */
ACT.gutPull = arg => {
  const [id, uid] = arg.split(':');
  const b = botById(id);
  if (!b) {
    closeSheet();
    return;
  }
  const q = b.parts.find(x => x.uid == uid);
  if (!q) return;
  const r = Game.gutPart(b, q);
  if (r)
    toast(
      r.snapped
        ? 'It came out damaged'
        : r.where === 'bag'
          ? 'In your bag'
          : 'Bag full: it is on the floor'
    );
  if (!G.over && SHEET) drawSheet();
};

/** The "Finish it off" button (arg: bot id): destroys the disabled robot. */
ACT.gutFinish = id => {
  const b = botById(id);
  closeSheet();
  if (b) Game.finishBot(b);
  refreshNow();
};

/** The "Push past it" button (arg: bot id): swaps places with the disabled robot. */
ACT.gutPush = id => {
  const b = botById(id);
  closeSheet();
  if (b) Game.shovePast(b);
  refreshNow();
};

/** The "Walk over to it" button (arg: bot id): travels next to the robot. */
ACT.gutWalk = id => {
  const b = botById(id);
  closeSheet();
  if (b) travelTo(b.x, b.y);
};
