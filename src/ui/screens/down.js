/**
 * The "System crash" screen shown after a non-iron-mode core failure (a takedown, not a game
 * over): what rogue Chop Rat bots stole, what is left, and a Reboot button.
 *
 * Entry points: `showDown()` (from `Hook.knockdown` and from enterPlay when a save was made
 * mid-crash) and `ACT.downOk`. Reads `G.pendingDown`, which the engine fills in
 * (engine/takedown.js) and `Game.clearDown` clears. Because it lives in the saved state, closing
 * the page on this screen brings the player back to it.
 */

/**
 * Draws the crash report from `G.pendingDown`: who caused it, core, parts stolen, scrap lost, the
 * list of stolen parts and survivors, and any starter parts found in a dumpster. Does nothing if
 * no takedown is pending.
 */
function showDown() {
  const d = G.pendingDown;
  if (!d) return;
  const lost = d.parts.length;
  showScreen(`<div class="scr-in">
    <p class="scr-sub">TAKEDOWN ${d.downs} · TURN ${d.turn}</p>
    <h1 class="scr-h">System crash</h1>
    <div class="doc"><div class="k">Reboot log</div><p>${esc('Core failure, caused by ' + d.by + '. The Landlord logged you as scrap and closed the file.')}</p><p>${esc(lost ? 'Chop Rats reached your frame first. They took what they wanted and left the rest in an alley.' : 'Chop Rats went through your frame, and found nothing they wanted.')}</p><p>${esc('The key is still in your core. Nobody knows to look for it.')}</p></div>
    <div class="stats"><div><small>Core</small><b>${d.core} / ${d.coreMax}</b></div><div><small>Parts stolen</small><b class="${lost ? 'down' : ''}">${lost}</b></div><div><small>Scrap lost</small><b class="${d.scrapLost ? 'down' : ''}">${d.scrapLost}</b></div></div>
    ${
      lost
        ? `<div class="sec"><span>STOLEN</span><b>${d.crew} rogue bot${d.crew === 1 ? '' : 's'}</b></div><div class="note" style="white-space:pre-line">${d.parts.map(esc).join('\n')}</div>
    <p class="note lg-warn">They are wearing your parts, and your map tracks them for 150 turns. Destroy or gut them on this level to get everything back.</p>`
        : ''
    }
    <div class="sec"><span>WHAT YOU STILL HAVE</span></div><div class="note" style="white-space:pre-line">${d.kept.map(esc).join('\n')}</div>
    ${d.issued.length ? `<p class="note">You found ${esc(d.issued.join(', '))} in a dumpster.</p>` : ''}
    <div class="stick"><button class="btn go" style="width:100%" data-a="downOk">Reboot</button></div>
  </div>`);
}

/** Reboot button on the crash screen: clears the pending takedown, recentres the camera, saves. */
ACT.downOk = () => {
  Game.clearDown();
  clearScreen();
  const p = player();
  V.disp = {};
  V.panX = V.panY = 0;
  V.cx = p.x + 0.5;
  V.cy = p.y + 0.5;
  refreshNow();
  saveNow();
};
