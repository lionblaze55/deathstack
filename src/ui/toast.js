/**
 * Transient messages: small toasts and one-time coach tips, both drawn into the `#toast` box.
 *
 * Entry points: `toast(text)` (also reached from the engine via `Hook.toast`) and
 * `hintOnce(key, text)` (reached via `Hook.hint`). Coach tips are remembered in `CFG.seen`, so a
 * tip shows once per device unless the player turns hints off. Works with `ui/core.js` (CFG, ACT).
 */

/**
 * Shows a short message for about 2 seconds. Identical text already on screen is ignored and at
 * most 2 toasts are kept, the oldest being dropped.
 * @param {string} text message to show
 */
function toast(text) {
  const box = $('toast');
  if (!box) return;
  if ([...box.children].some(n => n.textContent === text)) return;
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  box.appendChild(t);
  while (box.children.length > 2) box.removeChild(box.firstChild);
  setTimeout(() => t.remove(), 2100);
}

/**
 * Shows a coach tip with a GOT IT button, once ever per key. Does nothing if hints are off or the
 * key is already in CFG.seen. The key is recorded and saved even if the toast box is missing.
 * A new tip replaces any coach tip on screen; it disappears after 11 seconds.
 * @param {string} k unique tip key stored in CFG.seen
 * @param {string} text the tip text
 */
function hintOnce(k, text) {
  if (!CFG.hints || CFG.seen[k]) return;
  CFG.seen[k] = 1;
  saveCfg();
  const box = $('toast');
  if (!box) return;
  [...box.querySelectorAll('.coach')].forEach(n => n.remove());
  const t = document.createElement('div');
  t.className = 'toast coach';
  t.innerHTML = `<b>${esc(text)}</b><button data-a="dismiss">GOT IT</button>`;
  box.appendChild(t);
  setTimeout(() => t.remove(), 11000);
}

/** GOT IT button on a coach tip: removes that toast. */
ACT.dismiss = (a, el) => el.closest('.toast').remove();
