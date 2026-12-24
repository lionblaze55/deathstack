/**
 * HTML builders that show the player what attaching or swapping a part would change.
 *
 * Entry points: `swapOptionsHTML(part, actionFor)` (used when the part's slot type is full, so one
 * equipped part must be replaced) and `attachPreviewHTML(part)` (used when a slot is free). Both
 * are used by the Salvage sheet (item.js), the Bag sheet (bag.js) and the workshop in bench.js.
 *
 * The numbers come from `Game.previewSwap(part, oldUid)` in src/engine/swap-preview.js, which
 * returns `{gains, losses, warn, notes, verdict, score}`. This file only formats them.
 */

/**
 * Display text and color tone for each verdict `previewSwap` can return. Each value is
 * `[label shown to the player, tone]`; the tone becomes a CSS class on the label: `up` (good),
 * `mid` (neutral), `down` (bad) or `warn` (a risk was detected).
 * @type {Object<string, [string, string]>}
 */
const VERDICTS = {
  better: ['UPGRADE', 'up'],
  tradeup: ['MOSTLY BETTER', 'up'],
  even: ['EVEN TRADE', 'mid'],
  same: ['NO REAL CHANGE', 'mid'],
  tradedown: ['MOSTLY WORSE', 'down'],
  worse: ['DOWNGRADE', 'down'],
  risky: ['RISKY', 'warn'],
};

// ---- Formatting helpers ----

/**
 * Formats one stat value in a swap preview line.
 * @param {number} v the value
 * @param {string} [f] `'sign'` to prefix positive values with +, `'pct'` to append %, or
 *   undefined for a plain number
 * @returns {string}
 */
function fmtSwap(v, f) {
  if (f === 'sign') return (v > 0 ? '+' : '') + v;
  if (f === 'pct') return v + '%';
  return String(v);
}

/**
 * HTML for a group of stat changes (before and after) in a swap preview.
 * @param {Array<{label: string, from: number, to: number, fmt?: string}>} list stat changes
 * @param {string} cls CSS class: `up` for gains or `down` for losses
 * @param {string} mark triangle character shown before each label
 * @returns {string} HTML
 */
function fxLines(list, cls, mark) {
  return list
    .map(
      e =>
        `<div class="swapfx ${cls}"><span>${mark} ${esc(e.label)}</span><b>${esc(fmtSwap(e.from, e.fmt))} → ${esc(fmtSwap(e.to, e.fmt))}</b></div>`
    )
    .join('');
}

/**
 * One-line summary of what a part does, from its first five stat rows. Mass, Bulk and (for
 * non-drive parts) Type are left out as they do not describe its function.
 * @param {Part} q the part
 * @returns {string} plain text, rows joined with " · "
 */
function partDoes(q) {
  const rows = statRows(q).filter(
    r =>
      (r.l !== 'Mass' && r.l !== 'Bulk' && r.l !== 'Type') || (r.l === 'Type' && q.kind === 'drive')
  );
  return rows
    .slice(0, 5)
    .map(r => r.l + ' ' + r.v)
    .join(' · ');
}

// ---- Swap and attach views ----

/**
 * HTML for the "slots full" choice: one card per equipped part of the same body slot, ordered
 * best first, each with its verdict, stat changes, warnings and a Replace button. A short line
 * at the top says which swap is best, or that none is worth it.
 * @param {Part} part the new part that would be attached
 * @param {function(Part): string} actionFor builds the `data-a` string for replacing the given
 *   equipped part (e.g. `o => 'itSwap:' + o.uid`)
 * @returns {string} HTML
 */
function swapOptionsHTML(part, actionFor) {
  const p = player();
  const opts = p.parts
    .filter(x => x.slot === part.slot)
    .map(o => ({ o, v: Game.previewSwap(part, o.uid) }))
    .sort((a, b) => b.v.score - a.v.score);
  const best = opts.find(
    x => !x.v.warn.length && x.v.score > 0.25 && ['better', 'tradeup'].includes(x.v.verdict)
  );
  let h = `<div class="sec"><span>${SLOT_INFO[part.slot].name} FULL: CHOOSE WHAT TO REPLACE</span><b>${opts.length}</b></div>`;
  if (best)
    h += `<p class="note">By the numbers, the best swap is <b style="color:var(--good)">${esc(partName(best.o))}</b>.</p>`;
  else if (opts.every(x => x.v.score < 0 || x.v.verdict === 'risky'))
    h += `<p class="note lg-warn">Every swap here costs you more than it gains. You may want to store or strip this part instead.</p>`;
  else h += `<p class="note">No clear winner here. It depends on how you play.</p>`;
  for (const { o, v } of opts) {
    const [label, tone] = VERDICTS[v.verdict];
    const isBest = best && best.o === o;
    h += `<div class="swapcard${isBest ? ' best' : ''}">
      <div class="swaphead"><span class="g">${partIconHTML(o, 24)}</span><span class="m"><div class="nm">${o.orig ? '<span class="tag" style="color:var(--neon)">ORIG</span>' : ''}${esc(partName(o))}</div><div class="sb">${KIND_INFO[o.kind].name} · Tier ${o.tier} · ${o.integ}/${o.max}${o.on ? '' : ' · switched off'}</div>${ibar(o)}</span><span class="vd ${tone}">${label}</span></div>
      <div class="note"><b>Does now:</b> ${esc(partDoes(o))}</div>
      ${v.gains.length || v.losses.length ? `<div class="swapfxs">${fxLines(v.gains, 'up', '▲')}${fxLines(v.losses, 'down', '▼')}</div>` : '<div class="note">Your robot\'s numbers stay about the same.</div>'}
      ${v.warn.map(w => `<div class="note lg-warn">! ${esc(w)}</div>`).join('')}
      ${v.notes.length ? `<div class="note">${esc(v.notes.join(' '))}</div>` : ''}
      <details class="swapmore"><summary>Full stats for ${esc(o.name)}</summary>${partCard(o, null)}</details>
      <button class="btn ${isBest ? 'go' : 'alt'}" data-a="${actionFor(o)}">Replace ${esc(o.name)}</button>
    </div>`;
  }
  return h;
}

/**
 * HTML box listing what attaching a part into a free slot would change.
 * @param {Part} part the part to attach
 * @returns {string} HTML, or an empty string if nothing would change
 */
function attachPreviewHTML(part) {
  const v = Game.previewSwap(part, null);
  if (!v.gains.length && !v.losses.length && !v.warn.length) return '';
  return `<div class="swapcard"><div class="note"><b>Attaching this changes:</b></div><div class="swapfxs">${fxLines(v.gains, 'up', '▲')}${fxLines(v.losses, 'down', '▼')}</div>${v.warn.map(w => `<div class="note lg-warn">! ${esc(w)}</div>`).join('')}</div>`;
}
