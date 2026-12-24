/**
 * The interactive tutorial ("TRAINING n OF m" banner) shown during a player's first run.
 *
 * Entry points: the `Training` object (`begin`, `restart`, `sync`, `tick`, `note`, `covers`),
 * `ACT.trainSkip` and `ACT.trainAgain`. `Training.tick()` runs at the end of every refreshNow;
 * `sync()` runs when a run starts or loads (enterPlay); `begin()` runs when a new game starts.
 *
 * Save rules: progress is stored in `CFG.seen` (device settings, not the run save) under keys
 * `trainOn`, `trainDone`, `trainOff`, `t_<note>` (a screen the player visited, set by `note`) and
 * `t_step_<id>` (a finished step). Changing a step id re-triggers that step for existing players.
 *
 * Works with: hud.js (tick), controls.js (note for tabs), map-input.js (note 'look'), hooks.js
 * (`covers` suppresses the matching coach tips), screens/creator.js (begin, sync).
 */

/** "Replay the training steps" button in the SET menu: resets progress and closes the sheet. */
ACT.trainAgain = () => {
  Training.restart();
  closeSheet();
};

// ---- Tutorial state and steps ----

/**
 * Tutorial controller. Fields: `active` (banner is running), `moved` (steps the player has walked
 * since sync), `lastX/lastY` (previous position, for counting moves), `base` ({gear, depth}
 * snapshot at sync, used to detect progress), `cur` (unused), `curKey` (what the banner currently
 * shows, to avoid rebuilding it), and `steps` (the list below).
 */
const Training = {
  active: false,
  moved: 0,
  lastX: null,
  lastY: null,
  base: null,
  cur: null,
  /**
   * Tutorial steps. Fields: id (stable key stored in CFG.seen), hi (CSS selector of the element to
   * highlight), text() (instruction shown), done(t) (true once the player has done it; t is the
   * Training object), when() (optional: step is conditional and counts as a bonus, shown first
   * when it applies and not needed to finish). Required steps may finish in any order.
   */
  steps: [
    {
      id: 'move',
      hi: '#helm',
      text: () => 'Tap a wedge on the dial to step, or hold it to keep walking. Take 3 steps.',
      done: t => t.moved >= 3,
    },
    {
      id: 'fight',
      hi: '#seal',
      when: () => targetsInView().length > 0,
      text: () =>
        'Enemy in sight. Press the trigger to fire. Tap the enemy on the map to choose a different one.',
      done: () => G.stats.volleys > 0 || G.stats.killTotal > 0,
    },
    {
      id: 'look',
      hi: '#map',
      text: () => 'Tap something on the map to see what it is. Tap it again to walk there.',
      done: t => t.noted('look'),
    },
    {
      id: 'take',
      hi: '#helm',
      text: () =>
        Game.itemAt(player().x, player().y)?.part
          ? 'You are on a part. Tap TAKE in the center of the dial.'
          : 'Find a part: a small icon on the floor. Walk onto it, then tap the center of the dial.',
      done: t => G.stats.attached + (G.stats.stripped || 0) + player().inv.length > t.base.gear,
    },
    {
      id: 'rack',
      hi: '#tabs [data-a="tab:rack"]',
      text: () => 'Open RIG to see every part on your robot and what it does.',
      done: t => t.noted('rack'),
    },
    {
      id: 'bench',
      hi: '#tabs [data-a="tab:bench"]',
      text: () => 'Open BENCH to strip, combine and repair parts.',
      done: t => t.noted('bench'),
    },
    {
      id: 'lift',
      hi: '#tabs [data-a="tab:map"]',
      text: () =>
        Game.canAscend()
          ? 'You found the lift. Tap ASCEND in the center of the dial.'
          : 'Now explore until you find the lift, the green arrow. MAP shows what you have seen.',
      done: t => G.depth > t.base.depth,
    },
  ],
  /** True if the player has visited screen k (noted earlier). */
  noted(k) {
    return !!CFG.seen['t_' + k];
  },
  /** Records that the player used feature k (a tab name or 'look'); ignored when not training. */
  note(k) {
    if (this.active) CFG.seen['t_' + k] = 1;
  },
  /** True if step s has been completed (and saved). */
  isDone(s) {
    return !!CFG.seen['t_step_' + s.id];
  },
  /** True if the tutorial already teaches hint k, so the coach toast should be skipped. */
  covers(k) {
    return this.active && ['firstEnemy', 'firstItem', 'lift', 'liftarrive'].includes(k);
  },
  /** Starts the tutorial for a new game, unless it was finished or switched off. */
  begin() {
    if (CFG.seen.trainDone || CFG.seen.trainOff) return;
    CFG.seen.trainOn = 1;
    saveCfg();
    this.sync();
    refresh();
  },
  /** Clears all tutorial progress in CFG.seen and starts again. */
  restart() {
    for (const k of Object.keys(CFG.seen)) if (k.startsWith('t_')) delete CFG.seen[k];
    delete CFG.seen.trainDone;
    delete CFG.seen.trainOff;
    CFG.seen.trainOn = 1;
    saveCfg();
    this.sync();
    refresh();
  },
  /** Re-derives `active` from CFG.seen and the current run, and takes a fresh progress baseline. */
  sync() {
    this.active = !!CFG.seen.trainOn && !CFG.seen.trainDone && !CFG.seen.trainOff && !!G;
    this.lastX = null;
    this.moved = 0;
    if (G)
      this.base = {
        gear: G.stats.attached + (G.stats.stripped || 0) + player().inv.length,
        depth: G.depth,
      };
    this.clear();
    if (!this.active) {
      $('train').hidden = true;
      $('app').classList.remove('training');
    }
  },
  /** Removes the highlight outline from every element. */
  clear() {
    document.querySelectorAll('.tut-hi').forEach(n => n.classList.remove('tut-hi'));
  },
  /**
   * Per-refresh update. Counts walking, marks newly completed steps (with a sound), finishes the
   * tutorial when every step without `when` is done or the player has reached a new level, and
   * otherwise shows the first conditional step that applies (only after the first step is done) or
   * else the first unfinished required step.
   */
  tick() {
    if (!this.active || !G || G.over) {
      if (this.active && G && G.over) this.hide();
      return;
    }
    const p = player();
    if (this.lastX !== null && (p.x !== this.lastX || p.y !== this.lastY)) this.moved++;
    this.lastX = p.x;
    this.lastY = p.y;
    let finished = 0;
    for (const s of this.steps)
      if (!this.isDone(s) && s.done(this)) {
        CFG.seen['t_step_' + s.id] = 1;
        finished++;
      }
    if (finished) {
      saveCfg();
      sfx('toggle');
    }
    const req = this.steps.filter(s => !s.when);
    if (req.every(s => this.isDone(s)) || G.depth > this.base.depth) {
      this.finish();
      return;
    }
    const urgent = this.steps.find(
      s => s.when && !this.isDone(s) && this.isDone(this.steps[0]) && s.when()
    );
    const cur = urgent || req.find(s => !this.isDone(s));
    this.show(cur, req.filter(s => this.isDone(s)).length + 1, req.length);
  },
  /**
   * Shows step s in the banner and highlights its target element (the map is never highlighted).
   * @param {object} s the step
   * @param {number} n 1-based position of the step among required steps
   * @param {number} total number of required steps
   */
  show(s, n, total) {
    const el = $('train');
    $('app').classList.add('training');
    el.hidden = false;
    const text = s.text();
    if (this.curKey !== s.id + text + n) {
      this.curKey = s.id + text + n;
      el.innerHTML = `<div class="tx"><small>TRAINING ${n} OF ${total}</small>${esc(text)}</div><button data-a="trainSkip">SKIP</button>`;
      this.clear();
      const t = document.querySelector(s.hi);
      if (t && s.hi !== '#map') t.classList.add('tut-hi');
    } else if (!document.querySelector(s.hi + '.tut-hi') && s.hi !== '#map') {
      const t = document.querySelector(s.hi);
      if (t) t.classList.add('tut-hi');
    }
  },
  /** Hides the banner and highlight. */
  hide() {
    $('train').hidden = true;
    $('app').classList.remove('training');
    this.clear();
    this.curKey = null;
  },
  /** Marks the tutorial complete, hides it and congratulates the player. */
  finish() {
    this.active = false;
    CFG.seen.trainDone = 1;
    saveCfg();
    this.hide();
    sfx('hackOk');
    toast('Training complete. The full manual is under DATA.');
  },
};

/** SKIP button on the training banner: turns the tutorial off until replayed from SET. */
ACT.trainSkip = () => {
  Training.active = false;
  CFG.seen.trainOff = 1;
  saveCfg();
  Training.hide();
  toast('Training off. You can replay it from SET.');
};
