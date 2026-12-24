/**
 * The robot info sheet: what a robot is, its status, parts and, if hostile and in view, the
 * firing solution against it.
 *
 * Entry point: `openBot(b)`, called when the player taps a robot. Disabled robots are handed to
 * `openGut` in gut.js. The odds shown come from `solutionFor` in src/ui/play/targeting.js.
 */

/**
 * Opens the info sheet for a robot. Closes itself if the robot dies. For a visible hostile it
 * shows the firing solution and Lock target; for a visible bystander (`fac === 'civil'`) it offers
 * to lock on anyway, which raises the Wanted level (`scrutiny`).
 * @param {Bot} b the robot that was tapped
 */
function openBot(b) {
  if (b.disabled) return openGut(b);
  openSheet(() => {
    if (b.dead) return null;
    const def = BOTS[b.kind];
    const p = player();
    const host = Game.hostile(b, p);
    let h = `<div class="portrait">${portraitHTML(canvasURL(botSprite(b, null, false)), 72, b.name)}<div class="note">${esc(def.desc)}</div></div><div class="stats">
      <div><small>Core</small><b>${Math.max(0, Math.round(b.core))}/${b.coreMax}</b></div>
      <div><small>Speed</small><b>${b.immobile ? 'Fixed' : Math.round(10000 / b.st.moveTime) + '%'}</b></div>
      <div><small>Status</small><b class="${b.aware > 0 ? 'down' : ''}">${b.stun > 0 ? 'Disabled' : b.aware > 0 ? 'Hunting' : 'Unaware'}</b></div></div>`;
    if (host && VIS[idx(b.x, b.y)]) {
      const sol = solutionFor(b);
      if (sol.rows.length) {
        h += `<div class="sec"><span>FIRING SOLUTION</span><b>${sol.plan.time} time · ${sol.plan.eTotal}E ${sol.plan.mTotal}S ${Math.round(sol.plan.heat)}H</b></div>`;
        const first = sol.rows.find(r => r.can) || sol.rows[0];
        h += `<div class="bd">${first.hit.rows.map(r => `<span>${esc(r[0])}</span><b>${r[1] > 0 ? '+' : ''}${r[1]}</b>`).join('')}<span class="tot">${esc(first.w.name)}</span><b class="tot">${first.hit.pct}%</b></div>`;
        h += sol.rows
          .map(
            r =>
              `<div class="note">${esc(r.w.name)}: ${r.can ? r.hit.pct + '%, ' + r.w.dmg[0] + '-' + r.w.dmg[1] + ' ' + r.w.dt + (r.w.shots > 1 ? ' x' + r.w.shots : '') : r.why}</div>`
          )
          .join('');
      }
      h += `<div class="btnrow"><button class="btn" data-a="botLock:${b.id}">Lock target</button><button class="btn alt" data-a="aimCycle">${AIM_NAMES[G.aim]}</button></div>`;
    } else if (VIS[idx(b.x, b.y)] && b.fac === 'civil') {
      h += `<button class="btn danger" data-a="botAttack:${b.id}">Lock on anyway (raises Wanted level)</button>`;
    }
    // Parts by body slot, with how likely a hit is to land there given the current called shot.
    const hits = slotHitWeights(b, { aim: G.aim });
    const hitSum = hits.reduce((a, e) => a + e[1], 0);
    for (const [slot, w] of hits) {
      const ps = b.parts.filter(q => q.slot === slot);
      h += `<div class="sec"><span style="color:${SLOT_INFO[slot].color}">${SLOT_INFO[slot].name}${slot === 'torso' ? ' + CORE' : ''}</span><b>${Math.round((100 * w) / hitSum)}% of hits</b></div>`;
      for (const q of ps)
        h += `<div class="row" style="min-height:40px"><span class="m"><div class="nm" style="color:${KIND_INFO[q.kind].color}">${esc(partName(q))}</div><div class="sb">${KIND_INFO[q.kind].name} · ${q.integ}/${q.max}${q.dmg ? ' · ' + q.dmg[0] + '-' + q.dmg[1] + ' ' + q.dt : ''}</div>${ibar(q)}</span></div>`;
    }
    return {
      title: b.name + b.tag,
      sub:
        (b.thief ? 'Carrying your parts · ' : '') +
        (host ? 'Hostile' : b.fac === 'ally' ? 'Your ally' : 'Bystander') +
        ' · Tier ' +
        (b.tier || 1),
      body: h,
    };
  });
}

/** The "Lock target" button on the robot sheet (arg: bot id): targets it and closes. */
ACT.botLock = id => {
  V.lock = +id;
  V.lockTile = null;
  closeSheet();
};

/** The "Lock on anyway" button for a bystander (arg: bot id): targets it and closes. */
ACT.botAttack = id => {
  V.lock = +id;
  V.lockTile = null;
  closeSheet();
  toast('Locked on a bystander. Press the trigger to fire.');
};

/** The called-shot button on the robot sheet: steps through the aim modes, then redraws. */
ACT.aimCycle = () => {
  ACT.aim();
  drawSheet();
};
