/**
 * The Log sheet: a scrolling list of recent game messages.
 * Entry point: `openLog`. Reads `G.log`; the engine appends lines through its `log` function.
 */

/**
 * Opens the Log sheet showing the latest 150 log lines, newest first. The text is escaped here,
 * and the line category `cat` becomes a CSS class (`lg-<cat>`) that colors the line.
 */
function openLog() {
  openSheet(() => ({
    title: 'Log',
    sub: 'Every shot, with its odds and roll',
    body:
      G.log
        .slice(-150)
        .reverse()
        .map(l => `<div class="logline lg-${l.cat}"><span>T${l.t}</span>${esc(l.text)}</div>`)
        .join('') || '<p class="note">Nothing yet.</p>',
  }));
}
