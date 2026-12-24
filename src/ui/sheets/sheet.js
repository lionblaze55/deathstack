/**
 * The bottom-sheet framework that most in-run dialogs are built on.
 *
 * Entry points: `openSheet(render)`, `sheetSimple(title, sub, body)`, `drawSheet()` and
 * `closeSheet()`. A sheet is a function that returns `{title, sub, body}` (body is HTML); it is
 * called again on every redraw so the sheet always reflects the current `G`. Returning null from
 * the render function closes the sheet. Only one sheet exists at a time (`SHEET`).
 *
 * Every other file in this folder calls `openSheet`. Their buttons use `data-a` handlers on `ACT`.
 *
 * Rules before editing: `body` is inserted as raw HTML, so callers must `esc()` any text that
 * did not come from the game's own tables. `title` and `sub` are escaped here.
 */

/**
 * The open sheet as `{render}`, or null when no sheet is showing. Other files test it to know
 * whether to redraw a sheet after a change.
 * @type {?{render: function(): ?{title: string, sub: string, body: string}}}
 */
let SHEET = null;

// ---- Opening, drawing, closing ----

/**
 * Whether anything modal is showing, either a sheet or a full screen. Used to ignore map input.
 * @returns {boolean}
 */
function sheetOpen() {
  return !!SHEET || !!$('screen').childElementCount;
}

/**
 * Shows a sheet and draws it at once.
 * @param {function(): ?{title: string, sub: string, body: string}} render builds the contents from
 *   current state; may return null to close the sheet (e.g. the thing it showed is gone)
 */
function openSheet(render) {
  SHEET = { render };
  drawSheet();
}

/**
 * Re-runs the render function and replaces the sheet's HTML, keeping the scroll position.
 * Call it after any change that should be visible in an open sheet.
 */
function drawSheet() {
  if (!SHEET) return;
  const r = SHEET.render();
  if (!r) {
    closeSheet();
    return;
  }
  const el = $('sheet');
  const prev = el.querySelector('.sheet-b');
  const top = prev ? prev.scrollTop : 0;
  el.hidden = false;
  el.innerHTML = `<div class="sheet-box" role="dialog" aria-label="${esc(r.title)}"><div class="sheet-h"><h2>${esc(r.title)}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</h2><button class="close-x" data-a="closeSheet" aria-label="Close">✕</button></div><div class="sheet-b">${r.body}</div></div>`;
  el.querySelector('.sheet-b').scrollTop = top;
  refresh();
}

/** Hides the sheet and clears it, then refreshes the HUD. */
function closeSheet() {
  SHEET = null;
  const el = $('sheet');
  el.hidden = true;
  el.innerHTML = '';
  if (G) refresh();
}

/** The close button (X) on every sheet. */
ACT.closeSheet = closeSheet;

/**
 * Shows a sheet whose contents never change.
 * @param {string} title heading text (escaped)
 * @param {string} sub small text beside the heading, or empty (escaped)
 * @param {string} body HTML for the sheet body (not escaped)
 */
function sheetSimple(title, sub, body) {
  openSheet(() => ({ title, sub, body }));
}

// Tapping the dim backdrop (the sheet element itself, outside the box) closes the sheet.
document.addEventListener('pointerdown', ev => {
  if (ev.target && ev.target.id === 'sheet') closeSheet();
});
