/**
 * Start-up. The last file in the client bundle: it runs once the whole page's code has loaded,
 * wires up the one-time listeners, and shows either a restored run or the title screen.
 *
 * Works closely with: ui/core.js (loadCfg), ui/play/dial.js (buildHelm), render/view.js
 * (initCanvas, requestDraw), ui/play/map-input.js (bindMap), ui/play/controls.js (bindSeal),
 * engine/setup.js (saveState, loadState), ui/screens/creator.js (enterPlay) and
 * ui/screens/title.js (showTitle).
 *
 * Rules: this file must stay last in the "client" list of src/manifest.json, because boot runs
 * during load and every function it calls must already exist.
 */

/**
 * Starts the game: loads the saved settings, builds the movement dial (internal name `helm`), sets
 * up the map canvas and its gestures and the hex fire button (`seal`), then shows the title screen.
 */
function boot() {
  adoptOldStorage();
  loadCfg();
  buildHelm();
  initCanvas();
  bindMap();
  bindSeal();
  // Redraw once the fonts are ready, so map glyphs measure and draw in the right one.
  if (document.fonts && document.fonts.ready)
    document.fonts.ready.then(() => {
      if (G) requestDraw();
    });
  showTitle();
  Updates.auto();
  // On the website, keep a copy for playing offline. The app and a plain file don't need it.
  if (location.protocol === 'https:' && 'serviceWorker' in navigator)
    navigator.serviceWorker.register('sw.js').catch(() => {});
}

/**
 * Back button in the Android app (MainActivity.kt calls this): closes the open sheet, or steps
 * back in the walkthrough or a title sub-screen.
 * @returns {boolean} false if there was nothing to close, which sends the app to the background
 */
window.__back = () => {
  if (SHEET) {
    closeSheet();
    return true;
  }
  if (document.querySelector('#screen .walk')) {
    if (walkPage) ACT.walkBack();
    else walkFinish();
    return true;
  }
  const back = document.querySelector('#screen [data-a="toTitle2"]');
  if (back) {
    back.click();
    return true;
  }
  return false;
};

boot();
