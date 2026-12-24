/**
 * The full-screen overlay layer (`#screen`) used for the title, new-run flow, level-up, crash and
 * ending pages. Bottom sheets are separate (see ui/sheets/sheet.js).
 *
 * Entry points: `showScreen(html)` and `clearScreen()`. Whether a screen is open is tested with
 * `sheetOpen()`, which also counts `#screen` content, so input handlers ignore the map while a
 * screen is up.
 */

/** Empties and hides the overlay, then refits the canvas because the layout underneath shows. */
function clearScreen() {
  $('screen').innerHTML = '';
  $('screen').hidden = true;
  resizeCanvas();
}

/**
 * Replaces the overlay's contents and scrolls it to the top. Closes any open sheet first, since
 * sheets are drawn on top.
 * @param {string} html markup for the screen; every dynamic value in it must already be escaped
 */
function showScreen(html) {
  if (SHEET) closeSheet();
  const s = $('screen');
  s.hidden = false;
  s.innerHTML = html;
  s.scrollTop = 0;
}
