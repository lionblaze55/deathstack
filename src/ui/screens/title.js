/**
 * The title screen and the menus reachable from it: Continue, settings, past runs and the
 * how-to-play walkthrough entry.
 *
 * Entry points: `showTitle()` (boot, after a run ends, Back buttons), `drawTitleBg()` (also on
 * window resize), `ACT.continue`, `ACT.newRun`, `ACT.retrySeed`, `ACT.toTitle`, `ACT.toTitle2`.
 * A saved run exists when `deathstack.save` is set (see core.js `store`); Continue checks it with
 * `checkState`, then loads it with `loadState` and `enterPlay` (creator.js).
 *
 * Works with: creator.js (`NEW` draft, showCreator, beginGame), walkthrough.js (openWalk),
 * ui/sheets/settings.js (settingsHTML), ui/saves/ (the Saves screen).
 */

// ---- Title screen ----

/** Back-to-title button (death and ending screens): drops the finished run and shows the title. */
ACT.toTitle = () => {
  G = null;
  showTitle();
};

/**
 * Draws the title screen: logo, a row of sample robot portraits, and menu buttons. Continue only
 * appears with a saved run and Past runs only with archive entries. Then paints the skyline canvas.
 */
function showTitle() {
  const has = !!store.get('save');
  const arch = (() => {
    try {
      return JSON.parse(store.get('archive') || '[]');
    } catch (e) {
      return [];
    }
  })();
  showScreen(`<div class="title-wrap"><canvas id="titlebg"></canvas><div class="title-in">
    <div class="crew">${titleCrew()}</div>
    <h1 class="logo">DEATHSTACK</h1>
    <p class="logo-sub">Every part you own is stolen. So is the key in your chest. Climb.</p>
    <div class="menu">
      ${has ? `<button class="btn go" data-a="continue">Continue<small>Pick up your saved run</small></button>` : ''}
      <button class="btn ${has ? '' : 'go'}" data-a="newRun">New frame<small>Build a robot and start the climb</small></button>
      <button class="btn alt" data-a="howto">How to play</button>
      <button class="btn alt" data-a="openSaves">Saves<small>Slots, import and export</small></button>
      <button class="btn alt" data-a="settingsScreen">Settings</button>
      ${arch.length ? `<button class="btn alt" data-a="archive">Past runs<small>${arch.length} past run${arch.length === 1 ? '' : 's'}</small></button>` : ''}
    </div>
    <p class="title-foot">Inspired by Cogmind by Josh Ge<br>v${VERSION}</p></div></div>`);
  drawTitleBg();
  Updates.showWaiting();
}

/**
 * Builds the four sample robot portraits on the title: a hero built from starter parts, a repo
 * officer, a bloodhound and a leech (internal robot ids `bail2`, `serv1`, `lien`).
 * @returns {string} HTML
 */
function titleCrew() {
  const hero = {
    body: 'brute',
    eye: 'twin',
    c: '#27e6ff',
    mood: 'hero',
    rig: rigFrom(['leg_serv', 'leg_serv', 'rivet', 'hammer', 'pl_tin'].map(i => PART_DEFS[i])),
  };
  return (
    portraitHTML(specURL(hero), 96, 'A salvaged robot') +
    portraitHTML(specURL(kindSpec('bail2')), 56, 'A repo officer') +
    portraitHTML(specURL(kindSpec('serv1')), 44, 'A bloodhound') +
    portraitHTML(specURL(kindSpec('lien')), 32, 'A leech')
  );
}

/**
 * Paints the title backdrop on `#titlebg`: a night-sky gradient, three rows of lit towers from
 * far to near with neon signs, and rain. The skyline is the same every time because it uses a
 * private seeded generator (seed 77), not the game's `G.rs`.
 */
function drawTitleBg() {
  const cv = $('titlebg');
  if (!cv) return;
  const r = cv.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = r.width * dpr;
  cv.height = r.height * dpr;
  const c = cv.getContext('2d');
  c.scale(dpr, dpr);
  const sky = c.createLinearGradient(0, 0, 0, r.height);
  sky.addColorStop(0, '#0a0620');
  sky.addColorStop(0.45, '#2a0c46');
  sky.addColorStop(0.72, '#5c1250');
  sky.addColorStop(1, '#08060f');
  c.fillStyle = sky;
  c.fillRect(0, 0, r.width, r.height);
  // Park-Miller generator, returns 0 to 1. Kept local so drawing never touches game randomness.
  let seed = 77;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Three rows of towers, far to near. Row legend: [top, fill colour, window size in px, lit].
  // `top` sets tower height as a share of canvas height (plus random); `lit` scales how many
  // windows are lit and how bright, and how many towers carry a neon sign.
  const signs = ['#ff2e88', '#27e6ff', '#f4ff3a', '#b98cff', '#8bff5a'];
  [
    [0.16, '#160b2e', 3, 0.3],
    [0.34, '#0f0824', 4, 0.55],
    [0.5, '#090518', 5, 0.8],
  ].forEach(([top, col, cell, lit]) => {
    let x = -10;
    while (x < r.width) {
      const w = 34 + rnd() * 70,
        h = r.height * (top + rnd() * 0.28);
      const y = r.height * 0.82 - h;
      c.fillStyle = col;
      c.fillRect(x, y, w, h + r.height * 0.2);
      for (let yy = y + 6; yy < y + h; yy += cell * 2.4)
        for (let xx = x + 4; xx < x + w - 4; xx += cell * 2.2) {
          if (rnd() < lit * 0.4) {
            c.fillStyle = rnd() < 0.8 ? '#ffd9a0' : '#7df0ff';
            c.globalAlpha = 0.25 + rnd() * 0.6 * lit;
            c.fillRect(xx, yy, cell, cell * 1.3);
          }
        }
      c.globalAlpha = 1;
      if (rnd() < 0.45 * lit + 0.1) {
        const col2 = signs[Math.floor(rnd() * signs.length)],
          sh = 22 + rnd() * 60,
          sx = x + w - 7;
        c.fillStyle = col2;
        c.globalAlpha = 0.25;
        c.fillRect(sx - 3, y + 10, 10, sh + 4);
        c.globalAlpha = 0.95;
        for (let k = 0; k < sh; k += 9) c.fillRect(sx, y + 12 + k, 4, 6);
        c.globalAlpha = 1;
      }
      x += w + rnd() * 8 - 2;
    }
  });
  /* Rain */
  c.strokeStyle = 'rgba(170,220,255,.2)';
  c.lineWidth = 1;
  c.beginPath();
  for (let i = 0; i < 170; i++) {
    const x = rnd() * r.width,
      y = rnd() * r.height,
      l = 7 + rnd() * 12;
    c.moveTo(x, y);
    c.lineTo(x - l * 0.2, y + l);
  }
  c.stroke();
}

/**
 * Continue button: loads the saved run and enters play, going straight to the upgrade screen if
 * the save was made mid-upgrade. An unreadable save is deleted with a toast.
 */
ACT.continue = () => {
  const s = store.get('save');
  if (!s) {
    showTitle();
    return;
  }
  try {
    const state = JSON.parse(s);
    checkState(state);
    loadState(state);
    enterPlay();
    if (G.pending) {
      $('screen').hidden = false;
      showRatify();
    }
  } catch (e) {
    if (e instanceof SaveError) {
      // Keep the data: the player can still export it from Saves. Starting a new run replaces it.
      G = null;
      showTitle();
      toast('That save could not be loaded because ' + e.message + '.');
      return;
    }
    store.del('save');
    toast('That save could not be read.');
    showTitle();
  }
};

/** How to play button on the title: opens the walkthrough in title mode. */
ACT.howto = () => openWalk('title');

/**
 * Back button on the settings and past-runs screens: returns to the game if a run is live,
 * otherwise to the title.
 */
ACT.toTitle2 = () => {
  if (G && !G.over) {
    clearScreen();
    refreshNow();
  } else showTitle();
};

/** Settings button on the title. */
ACT.settingsScreen = () => showSettingsScreen();

/** Shows the settings as a full screen (they are a sheet in play). */
function showSettingsScreen() {
  showScreen(
    `<div class="scr-in" data-settings="1"><h1 class="scr-h">Settings</h1>${settingsHTML()}<div class="stick"><button class="btn go" style="width:100%" data-a="toTitle2">Back</button></div></div>`
  );
}

/** Past runs button: lists the archive written by addArchive, newest first. */
ACT.archive = () => {
  const a = (() => {
    try {
      return JSON.parse(store.get('archive') || '[]');
    } catch (e) {
      return [];
    }
  })();
  showScreen(
    `<div class="scr-in"><h1 class="scr-h">Past runs</h1><div class="optlist">${a.map(r => `<div class="opt"><b>${esc(r.name)}: ${esc(r.result)}</b><span>${esc(r.frame)} · ${esc(r.depth)} · ${esc(r.diff)} · ${r.score} pts · Seed ${esc(r.seed)}</span></div>`).join('')}</div><div class="stick"><button class="btn go" style="width:100%" data-a="toTitle2">Back</button></div></div>`
  );
};
