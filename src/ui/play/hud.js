/**
 * The heads-up display: top bar (level, turn counter, Exposure meter), the four gauges, the RIG
 * strip of attached parts, the message ticker and the optional wide-screen side panel.
 *
 * Entry points: `refresh()` (queue one update on the next animation frame) and `refreshNow()`
 * (update immediately). Call refresh after any change to `G`; `Hook.change` in ui/hooks.js does
 * so for engine changes. refreshNow also redraws the dial, fire button, weapon chips and map
 * (see dial.js, targeting.js, render/view.js) and ticks the tutorial (training.js), so it is the
 * single "something changed, repaint everything" call.
 * Rule: `refreshNow` returns early with no run or no `#hud`, so it is safe to call from screens.
 */

// ---- Refresh ----

/** True while a refresh is already scheduled, so several calls in one frame collapse to one. */
let refreshQueued = false;

/** Schedules refreshNow for the next animation frame, once however often it is called. */
function refresh() {
  if (refreshQueued) return;
  refreshQueued = true;
  requestAnimationFrame(() => {
    refreshQueued = false;
    refreshNow();
  });
}

/**
 * Repaints the whole HUD from `G`: level name, turn, Exposure bar (`G.scrutiny`, 0 to 100), the
 * Core/Energy/Scrap (`scrap`)/Heat gauges, the RIG strip, the ticker and the side panel, then the
 * dial, fire button, chips and map, and finally advances the tutorial.
 */
function refreshNow() {
  if (!G || !$('hud')) return;
  const p = player();
  const th = STRATA[G.depth];
  const sl = scrLevel();
  $('hud-floor').innerHTML = `<small>${th.code}</small>${esc(th.name)}`;
  $('hud-time').textContent = 'T' + G.turns;
  $('scr').innerHTML = `<i style="width:${Math.round(G.scrutiny)}%"></i><span>${sl.name}</span>`;
  // Fills gauge element id: label text, bar width as a percent of max, and optionally its class.
  const g = (id, val, max, cls) => {
    const el = $(id);
    el.querySelector('b').textContent = val;
    el.querySelector('i').style.width =
      clamp(Math.round((100 * val) / Math.max(1, max)), 0, 100) + '%';
    if (cls != null) el.className = cls;
  };
  // Core gauge turns red below 35%; heat gauge scale is 0 to 200 and flags 'hot' from 100.
  const coreP = p.core / p.coreMax;
  g('g-core', Math.max(0, p.core), p.coreMax, 'gauge g-core' + (coreP < 0.35 ? ' low' : ''));
  g('g-en', Math.round(p.energy), p.st.eCap);
  g('g-mat', Math.round(p.scrap), p.st.scrapCap);
  g('g-heat', Math.round(p.heat), 200, 'gauge g-heat' + (p.heat >= 100 ? ' hot' : ''));
  // RIG strip (internal name rack): one tick per attached part, tinted by integrity, grouped by
  // slot; dim if switched off, hollow for each empty slot.
  let s = '';
  for (const slot in SLOT_INFO) {
    const ps = p.parts.filter(q => q.slot === slot);
    s += `<span class="strip-g"><em>${SLOT_INFO[slot].short}</em>`;
    for (const q of ps) {
      const f = q.integ / q.max;
      s += `<span class="tick${q.on ? '' : ' off'}"><i style="height:${Math.max(10, Math.round(f * 100))}%;background:${intColor(f)}"></i></span>`;
    }
    for (let i = ps.length; i < p.slots[slot]; i++) s += '<span class="tick empty"></span>';
    s += '</span>';
  }
  $('strip').innerHTML = s;
  // Dot on the RIG tab when a bag part would fit a free slot.
  const emptyDot = $('tab-rack-dot');
  if (emptyDot) emptyDot.hidden = !p.inv.some(i => slotUse(p, i.slot) < p.slots[i.slot]);
  /* Ticker */
  const lines = G.log.slice(-2);
  $('ticker').innerHTML = lines.map(l => `<div class="lg-${l.cat}">${esc(l.text)}</div>`).join('');
  // Repaint the other play controls from the new state.
  validateLock();
  drawChips();
  drawSeal();
  drawHelm();
  drawSide();
  requestDraw();
  Training.tick();
}

/**
 * Fills the `#side` panel (shown by CSS only on wide screens; skipped when hidden) with the RIG
 * list and the last 40 log lines, newest first.
 */
function drawSide() {
  const el = $('side');
  if (!el || getComputedStyle(el).display === 'none') return;
  const p = player();
  el.innerHTML =
    rackBody(p, false) +
    '<div class="sec" style="margin-top:12px"><span>LOG</span></div>' +
    G.log
      .slice(-40)
      .reverse()
      .map(l => `<div class="logline lg-${l.cat}"><span>${l.t}</span>${esc(l.text)}</div>`)
      .join('');
}
