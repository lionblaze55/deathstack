/**
 * Combat resolution: hit chance, damage, part destruction, deaths, explosions and projectiles.
 *
 * Entry points: `hitCalc` (hit chance and its breakdown, also used by the targeting UI through
 * `Game`), `shootAt` (one projectile, called per shot by volley.js and ai.js), `damageBot` (all
 * damage to a robot or the player), `killBot`, `destroyPart`, `severPart`, `explode` and
 * `damageWall`. `logShot` writes the combat log line.
 *
 * Works closely with volley.js (`fireVolley`, `meleeAttack` call into here), ai.js (`botFire`),
 * stats.js (`derive` after any part is lost), exposure.js (kills and noise raise Exposure),
 * gutting.js (`disableBot`), takedown.js (`playerDeath`) and populate.js (`dropNear`).
 *
 * Rules to know before editing: damage types are the codes in `DMG_INFO` (data/reference.js):
 * KI kinetic, TH thermal, EM electromagnetic, EX explosive, IM impact, SL slashing, PI piercing.
 * Dead robots are removed from `G.bots` and `OCC` inside `killBot`; code that loops over
 * `G.bots` while calling damage must iterate a copy or check `b.dead`. Randomness must use `R()`
 * so runs replay. `fx(...)` calls only queue visual effects and never change game state.
 */

// ---- Hit chance ----

/**
 * Work out the percent chance that attacker `a` hits target `t` with weapon `w`, and the list of
 * modifiers behind it (the UI shows these rows). Starts from a base of 60 and adds or subtracts
 * the modifiers below. The result is rounded and clamped to 5 to 97.
 * @param {Bot} a the attacker
 * @param {Bot} t the target
 * @param {Part} w the weapon being used
 * @param {{recoil?: number, aim?: string}} [ctx] `recoil` is the volley's recoil penalty;
 *   `aim` is the called-shot choice ('any' or none for no called shot)
 * @returns {{pct: number, rows: Array<[string, number]>}} chance in percent, and the labelled
 *   modifiers (label, signed amount) that were added up
 */
function hitCalc(a, t, w, ctx = {}) {
  const rows = [];
  // Record one labelled modifier; zero values are left out of the list.
  const add = (l, v) => {
    if (v) rows.push([l, Math.round(v)]);
  };
  add('Base', 60);
  // Robots get a flat -12 so they are less accurate than the same loadout in player hands.
  if (!a.isP) add('Machine aim', -12);
  const melee = w.wclass === 'melee';
  if (melee) add('Close quarters', 15);
  add('Targeting', a.st.acc);
  add('Weapon', w.acc);
  if (a.isP && has('steady') && !a.moved) add('Steady Hand', 10);
  if (a.isP && has('contempt') && melee) add('Street Brawler', 10);
  add(a.moved ? 'You moved' : 'Stationary', a.moved ? -8 : 5);
  if (ctx.recoil) add('Volley recoil', -ctx.recoil);
  const d = cheb(a.x, a.y, t.x, t.y);
  // Ranged shots lose 2 points per tile beyond 60% of the weapon's range.
  if (!melee && d > w.range * 0.6) add('Range', -(d - w.range * 0.6) * 2);
  if (t.immobile) add('Target immobile', 20);
  else add('Target evasion', -t.st.evade);
  if (t.stun > 0) add('Target disabled', 30);
  // Penalties for the attacker's heat (above 100) and corruption: 1 point per 5.
  if (a.isP && a.heat > 100) add('Overheat', -(a.heat - 100) / 5);
  if (a.corrupt) add('Corruption', -a.corrupt / 5);
  // Disable fire mode is slightly less accurate; called shots cost 15.
  if (a.isP && G.fireMode === 'disable') add('Holding back', -8);
  if (ctx.aim && ctx.aim !== 'any') add('Called shot', -15);
  let v = rows.reduce((s, r) => s + r[1], 0);
  v = clamp(Math.round(v), 5, 97);
  return { pct: v, rows };
}

// ---- Choosing what gets hit ----

/**
 * How likely a hit is to land on each body slot, as relative weights. Base weights come from
 * SLOT_INFO (`hit` for robots, `hitYou` for the player). A slot with nothing in it cannot be hit,
 * except the torso, where the core is. A called shot at a slot multiplies its weight by 8 and
 * quarters the rest; aiming at the core favors the torso by 6. If the target has nothing left in
 * the slot being aimed at, the shot counts as uncalled.
 * @param {Bot} t the robot being hit
 * @param {{aim?: string, coreBias?: number}} [opts] see pickHitPart
 * @returns {Array<[string, number]>} pairs of slot id and weight
 */
function slotHitWeights(t, opts = {}) {
  const filled = Object.keys(SLOT_INFO).filter(
    s => s === 'torso' || t.parts.some(p => p.slot === s)
  );
  const called = opts.aim !== 'core' && filled.includes(opts.aim);
  return filled.map(s => {
    let w = t.isP ? SLOT_INFO[s].hitYou : SLOT_INFO[s].hit;
    if (called) w *= s === opts.aim ? 8 : 0.25;
    if (s === 'torso' && opts.aim === 'core') w *= 6;
    // Piercing and similar attacks also find the torso more often, by the root of their bonus.
    if (s === 'torso' && opts.coreBias) w *= Math.sqrt(opts.coreBias);
    return [s, w];
  });
}

/**
 * Pick what a hit on a robot lands on, in two steps. First a body slot, see slotHitWeights. Then
 * one of the parts in that slot, weighted by bulk (`bulk`, 20 if missing), so plating soaks up
 * hits for whatever else is in the same slot, and only for that slot. In the torso the core
 * competes with the parts around it: its weight is 130 for robots and 30 for the player (85% of
 * that with Hardened Core firmware, `hard`), times 6 when the shot is aimed at it.
 * @param {Bot} t the robot being hit
 * @param {{aim?: string, coreBias?: number}} opts `aim` is 'any', 'core' or a slot id;
 *   `coreBias` multiplies the core's weight (damage type and attacker skill raise it)
 * @returns {Part|null} the struck part, or null if the core is hit
 */
function pickHitPart(t, opts) {
  const slot = wpick(slotHitWeights(t, opts), e => e[1])[0];
  const list = t.parts.filter(p => p.slot === slot).map(p => [p, p.bulk || 20]);
  if (slot === 'torso') {
    let coreW = t.isP ? 30 : 130;
    if (t.isP && has('hard')) coreW *= 0.85;
    if (opts.coreBias) coreW *= opts.coreBias;
    if (opts.aim === 'core') coreW *= 6;
    list.push([null, coreW]);
  }
  return wpick(list, e => e[1])[0];
}

// ---- Losing parts ----

/**
 * Remove a part whose integrity hit zero and refresh the owner's stats. For the player it also
 * logs the loss, counts it in the stats and warns if the rig is now over its drive's support.
 * Nothing drops on the floor; destroyed parts are simply gone.
 * @param {Bot} t the robot that owned the part
 * @param {Part} p the destroyed part
 * @param {Bot} [att] the attacker (unused)
 */
function destroyPart(t, p, att) {
  const i = t.parts.indexOf(p);
  if (i >= 0) t.parts.splice(i, 1);
  derive(t);
  if (t.isP) {
    log('PART LOST: ' + partName(p) + ' destroyed.', 'bad');
    fx({ k: 'sfx', s: 'partlost' });
    G.stats.partsLost++;
    fx({ k: 'spark', x: t.x, y: t.y, c: '#ff6d5e', n: 16 });
    if (t.st.mass > t.st.sup)
      hint(
        'overweight',
        'You are carrying more than your drive supports, so you move slower. Open the Rig to check Mass and Support.'
      );
  } else {
    fx({ k: 'spark', x: t.x, y: t.y, c: '#ffcf5a', n: 8 });
  }
}

/**
 * Cut a part off a robot in one piece (a critical hit with a kinetic or slashing weapon). The
 * part is removed and, unless it is marked `nodrop`, a copy falls to the floor nearby, switched
 * on and not overclocked, so it can be picked up.
 * @param {Bot} t the robot losing the part
 * @param {Part} p the severed part
 * @param {Bot} [att] the attacker (unused)
 */
function severPart(t, p, att) {
  const i = t.parts.indexOf(p);
  if (i < 0) return;
  t.parts.splice(i, 1);
  derive(t);
  fx({ k: 'spark', x: t.x, y: t.y, c: '#ffffff', n: 10 });
  fx({ k: 'sfx', s: 'sever', x: t.x, y: t.y });
  if (!p.nodrop) {
    const c = Object.assign({}, p);
    c.on = true;
    c.over = false;
    dropNear(t.x, t.y, { part: c });
  }
  log(
    (t.isP ? 'SEVERED: your ' : 'Severed: ' + t.name + t.tag + "'s ") +
      partName(p) +
      ' falls to the floor.',
    t.isP ? 'bad' : 'good'
  );
}

// ---- Damage ----

/**
 * Apply damage to a robot or the player. This is the single place where hits do harm. Steps:
 * scale the damage by attacker and difficulty modifiers, apply the target's resistance and
 * shield, split explosive damage into three chunks, choose a part or the core to hit, subtract
 * integrity, apply the damage type's side effects (heat, corruption, stun, knockback), raise
 * the target's alert, and kill or disable it if the core reached zero.
 * @param {Bot} t the robot taking damage
 * @param {number} amt raw damage before modifiers
 * @param {string} dt damage type code: KI, TH, EM, EX, IM, SL or PI
 * @param {Bot|null} att the attacker, or null for traps and explosion chunks
 * @param {Part|null} w the weapon used, or null (ramming, traps, chunks)
 * @param {{note?: string[], aim?: string, chunk?: boolean, srcAtt?: Bot}} [opts] `note` collects
 *   the hit description for the log; `aim` is the called shot; `chunk` and `srcAtt` are set
 *   internally on the three pieces of an explosive hit
 */
function damageBot(t, amt, dt, att, w, opts = {}) {
  if (t.dead) return;
  // Right after a takedown reboot the player is briefly immune (see takedown.js).
  if (t.isP && G.graceUntil > G.clock) return;
  // Difficulty scales damage dealt to the player's side by non-allied robots.
  if (t.isP || t.fac === 'ally') {
    if (att && !att.isP && att.fac !== 'ally') amt *= diff().eDmg;
  }
  // Player output: ranged gets the part multiplier x1.25; melee gets its multiplier (+30% with
  // Street Brawler, `contempt`); thermal gets the frame's heat bonus; Finisher (`forecl`) adds
  // +30% against targets under 35% core.
  if (att && att.isP) {
    if (w && w.wclass !== 'melee') amt *= att.st.dmgMul * 1.25;
    if (w && w.wclass === 'melee') {
      amt *= att.st.meleeMul;
      if (has('contempt')) amt *= 1.3;
    }
    if (dt === 'TH' && CHASSIS[G.chassis].mods.heatDmg) amt *= 1 + CHASSIS[G.chassis].mods.heatDmg;
    if (has('forecl') && t.core / t.coreMax < 0.35) amt *= 1.3;
  }
  if (att && att.fac === 'ally' && has('class')) amt *= 1.3;
  // Overclocked weapons deal 30% more.
  if (w && w.over) amt *= 1.3;
  // Resistance and shields apply once per hit. The chunks of an explosive hit, below, have already
  // been through them, so they skip this step.
  if (!opts.chunk) {
    const res = t.st.res[dt] || 0;
    amt *= 1 - res;
  }
  /* Shields spend energy. */
  // `st.shield` is the fraction of damage absorbed. The player pays half the absorbed damage in
  // energy (rounded up) and gets no protection if short; robots absorb it free.
  if (!opts.chunk && t.st.shield > 0) {
    const ab = amt * t.st.shield;
    if (t.isP) {
      const cost = Math.ceil(ab / 2);
      if (t.energy >= cost) {
        t.energy -= cost;
        amt -= ab;
        fx({ k: 'ring', x: t.x, y: t.y, c: '#7fd6ff' });
      }
    } else {
      amt -= ab;
      fx({ k: 'ring', x: t.x, y: t.y, c: '#7fd6ff' });
    }
  }
  const dcol = DMG_INFO[dt].color;
  // Explosive damage lands as three separate hits so it can strike three different parts.
  if (dt === 'EX' && !opts.chunk) {
    const n = 3;
    for (let i = 0; i < n && !t.dead; i++)
      damageBot(t, amt / n, dt, null, null, Object.assign({}, opts, { chunk: true, srcAtt: att }));
    return;
  }
  const realAtt = att || opts.srcAtt;
  // Core weight multiplier: piercing x2.5, electromagnetic x1.6, times the attacker's core-aim
  // bonus.
  const coreBias =
    dt === 'PI'
      ? 2.5
      : (dt === 'EM' ? 1.6 : 1) * (realAtt && realAtt.st ? 1 + realAtt.st.coreAim : 1);
  const part = pickHitPart(t, { aim: opts.aim, coreBias });
  // Final damage varies +/-10% and is at least 1.
  let val = Math.max(1, Math.round(amt * (0.9 + R() * 0.2)));
  let label;
  if (part) {
    // EM is weak against parts (x0.5), strong against the core (x1.2, below). Factory
    // Warranty (`heir`) cuts damage to the player's original parts by 40%.
    if (dt === 'EM') val = Math.max(1, Math.round(val * 0.5));
    if (t.isP && part.orig && has('heir')) val = Math.max(1, Math.round(val * 0.6));
    const before = part.integ;
    part.integ -= val;
    label = partName(part) + ' ' + val + dt + ' [' + before + '>' + Math.max(0, part.integ) + ']';
    if (part.integ <= 0) {
      // Failover firmware (`sever`): 30% chance a would-be-destroyed player part keeps 1 integrity.
      if (t.isP && has('sever') && R() < 0.3) {
        part.integ = 1;
        log('Failover: ' + partName(part) + ' survives with 1 integrity.', 'good');
      } else {
        destroyPart(t, part, realAtt);
        label += ' DESTROYED';
      }
    } else {
      // A surviving, non-armor part can be cut off by a kinetic or slashing crit (`w.crit` %).
      const crit = w ? w.crit || 0 : 0;
      if ((dt === 'KI' || dt === 'SL') && R() * 100 < crit && !part.armor) {
        severPart(t, part, realAtt);
      }
    }
  } else {
    if (dt === 'EM') val = Math.round(val * 1.2);
    const before = t.core;
    t.core -= val;
    label = 'CORE ' + val + dt + ' [' + before + '>' + Math.max(0, t.core) + ']';
  }
  fx({ k: 'num', x: t.x, y: t.y, txt: String(val), c: part ? dcol : '#ff6d5e' });
  fx({ k: 'flash', id: t.id });
  fx(t.isP ? { k: 'sfx', s: part ? 'hitme' : 'hitcore' } : { k: 'sfx', s: 'hit', x: t.x, y: t.y });
  /* Secondary effects */
  // Thermal heats the target by 55% of damage; EM corrupts the player and drains their energy,
  // or has a 20% chance to stun a non-boss robot; impact has a 30% knockback chance and
  // 15% to stun; any non-player at 100+ heat has a 50% chance to lock up each hit.
  if (dt === 'TH') {
    t.heat = (t.heat || 0) + val * 0.55;
  }
  if (dt === 'EM') {
    if (t.isP) {
      t.corrupt = clamp((t.corrupt || 0) + val * 0.5, 0, 100);
      t.energy = Math.max(0, t.energy - val * 0.5);
    } else if (!t.boss && R() < 0.2) {
      t.stun = Math.max(t.stun, 1);
    }
  }
  if (dt === 'IM' && !t.immobile && !t.boss && realAtt) {
    if (R() < 0.3) {
      const dx = Math.sign(t.x - realAtt.x),
        dy = Math.sign(t.y - realAtt.y);
      if (isOpen(t.x + dx, t.y + dy)) {
        moveBot(t, t.x + dx, t.y + dy);
        log(t.name + ' is knocked back.', t.isP ? 'bad' : 'good');
      }
    }
    if (!t.isP && R() < 0.15) t.stun = Math.max(t.stun, 1);
  }
  if (!t.isP && t.heat >= 100 && R() < 0.5) {
    t.stun = Math.max(t.stun, 1);
    fx({ k: 'spark', x: t.x, y: t.y, c: '#ff8a3c', n: 6 });
  }
  if (opts.note) opts.note.push(label);
  // Being hit alerts a robot (20 ticks). A civilian the player hits turns hostile (`ang`),
  // costing 3 Exposure and alerting Estate robots within 7 tiles.
  if (realAtt && !t.isP && !t.dead) {
    t.aware = Math.max(t.aware, 20);
    t.lastHit = G.clock;
    if (t.fac === 'civil' && realAtt.isP && !t.ang) {
      t.ang = true;
      addScr(3);
      rouseAround(t, 7);
    }
  }
  // Core gone: in Disable fire mode a non-boss robot goes offline instead of dying.
  if (t.core <= 0) {
    if (!t.isP && !t.boss && !t.disabled && realAtt && realAtt.isP && G.fireMode === 'disable')
      disableBot(t);
    else killBot(t, realAtt, dt);
  }
}

/**
 * Destroy a robot for good: remove it from play, score the kill, and drop its loot. The player
 * dying is handed to `playerDeath` instead. Each non-`nodrop` part drops with chance 42% (plus
 * the killer's salvage skill when the player's side made the kill, times 0.6 for explosive
 * kills) at 30 to 80% integrity (15 points more with Chop Contract, `lien` firmware). Parts
 * stolen from the player always drop intact, and carried parts always drop. There is a 75%
 * chance of a scrap pile, 3 to 8 plus 3 per tier (60% of that under the Sparse Loot hard term,
 * `sparse`). Killing the Landlord (`boss`) sets `G.flags.magistrateDead` and stuns the Estate.
 * @param {Bot} b the robot being destroyed
 * @param {Bot|null} att the killer, or null
 * @param {string} dt damage type of the killing blow
 */
function killBot(b, att, dt) {
  if (b.dead) return;
  if (b.isP) {
    playerDeath(att, dt);
    return;
  }
  b.dead = true;
  OCC.delete(idx(b.x, b.y));
  const i = G.bots.indexOf(b);
  if (i >= 0) G.bots.splice(i, 1);
  fx({ k: 'blast', x: b.x, y: b.y, r: 0.8, c: b.c });
  // Kills by the player or the player's allies count for score, Exposure and the kill stats.
  const byP = att && (att.isP || att.fac === 'ally');
  if (byP) {
    G.stats.kills[b.kind] = (G.stats.kills[b.kind] || 0) + 1;
    G.stats.killTotal++;
    G.stats.score += (b.tier || 1) * 10;
    addScr(b.fac === 'civil' ? 2 : 1);
    log('DESTROYED: ' + b.name + b.tag + '.', 'good');
    G.seenBots[b.kind] = (G.seenBots[b.kind] || 0) + 1;
  } else if (VIS[idx(b.x, b.y)]) {
    log(b.name + b.tag + ' is destroyed.', 'sys');
  }
  /* Salvage */
  const salv = 0.42 + (att && att.isP ? att.st.salvage : player().st.salvage) * (byP ? 1 : 0);
  const explosive = dt === 'EX' ? 0.6 : 1;
  for (const p of b.parts) {
    if (p.nodrop) continue;
    if (p.stolen) {
      const c = Object.assign({}, p);
      delete c.stolen;
      c.on = true;
      c.over = false;
      dropNear(b.x, b.y, { part: c });
      continue;
    }
    if (R() < salv * explosive) {
      const c = Object.assign({}, p);
      if (c.dmg) c.dmg = c.dmg.slice();
      c.on = true;
      c.over = false;
      const frac = 0.3 + R() * 0.5 + (has('lien') ? 0.15 : 0);
      c.integ = Math.max(1, Math.min(c.integ, Math.round(c.max * Math.min(1, frac))));
      dropNear(b.x, b.y, { part: c });
    }
  }
  for (const h of b.held) dropNear(b.x, b.y, { part: h });
  if (R() < 0.75) {
    let n = rint(3, 8) + (b.tier || 1) * 3;
    if (clause('sparse')) n = Math.ceil(n * 0.6);
    dropNear(b.x, b.y, { scrap: n });
  }
  if (b.boss) {
    G.flags.magistrateDead = true;
    log("The Landlord's process ends. Root is unguarded.", 'story');
    Hook.story('magistrate_dead');
    for (const o of G.bots.slice())
      if (o.fac === 'estate') {
        o.aware = 0;
        o.stun = 3;
      }
  }
}

// ---- Walls and explosions ----

/**
 * Damage a wall-like tile. Walls, glass, vault doors and doors have hit points, stored sparsely
 * in `G.map.hp` (tile index to remaining HP, set on first damage): glass 6, door 18, wall
 * 34 + 6 per level, vault 90 + 10 per level. At zero the tile becomes rubble, which is walkable.
 * Breaking a vault door adds 6 Exposure. `HARD` walls are not affected.
 * @param {number} x tile column
 * @param {number} y tile row
 * @param {number} amt damage to subtract from the tile's HP
 * @returns {boolean} true if the tile was destroyed by this hit
 */
function damageWall(x, y, amt) {
  if (!inb(x, y)) return false;
  const t = tile(x, y);
  if (t !== T.WALL && t !== T.GLASS && t !== T.VAULT && t !== T.DOOR) return false;
  const i = idx(x, y);
  const baseHP =
    t === T.GLASS ? 6 : t === T.VAULT ? 90 + G.depth * 10 : t === T.DOOR ? 18 : 34 + G.depth * 6;
  const m = G.map;
  m.hp[i] = (m.hp[i] == null ? baseHP : m.hp[i]) - amt;
  if (m.hp[i] <= 0) {
    m.t[i] = T.RUBBLE;
    delete m.hp[i];
    fx({ k: 'spark', x, y, c: '#c9b98a', n: 6 });
    if (t === T.VAULT) {
      log('The vault door gives way.', 'good');
      addScr(6);
    }
    return true;
  }
  return false;
}

/**
 * Blow up a point. The blast spreads outward tile by tile up to radius `r`, stopped by walls,
 * which take 60% of the damage instead. Each robot inside takes `dmg` reduced by distance
 * (divided by 1 + 0.6 per tile) as EX damage, whoever it belongs to, so the blast also hurts the
 * shooter and allies. Plasma Tanks inside take damage and chain-explode, and loose parts on the
 * floor have a 30% chance to be destroyed. A visible explosion adds 0.7 Exposure.
 * @param {number} cx centre tile column
 * @param {number} cy centre tile row
 * @param {number} r blast radius in tiles
 * @param {number} dmg damage at the centre
 * @param {Bot|null} att credited attacker, or null for traps
 * @param {Part|null} w the weapon that caused it, or null
 */
function explode(cx, cy, r, dmg, att, w) {
  fx({ k: 'blast', x: cx, y: cy, r: r + 0.6, c: '#ffb648' });
  if (VIS[idx(cx, cy)]) addScr(0.7);
  const seen = new Set([idx(cx, cy)]);
  const q = [[cx, cy, 0]];
  const hits = [];
  while (q.length) {
    const [x, y, d] = q.shift();
    hits.push([x, y, d]);
    if (d >= r) continue;
    for (const [a, b] of DIRS) {
      const nx = x + a,
        ny = y + b,
        ni = idx(nx, ny);
      if (!inb(nx, ny) || seen.has(ni)) continue;
      seen.add(ni);
      const t = tile(nx, ny);
      if (t === T.WALL || t === T.GLASS || t === T.VAULT || t === T.DOOR || t === T.HARD) {
        damageWall(nx, ny, dmg * 0.6);
        continue;
      }
      q.push([nx, ny, d + 1]);
    }
  }
  const chain = [];
  for (const [x, y, d] of hits) {
    const fall = 1 / (1 + d * 0.6);
    const b = botAt(x, y);
    if (b && !b.dead) {
      damageBot(b, dmg * fall, 'EX', att, w);
    }
    const k = machAt(x, y);
    if (k && k.type === 'cap') {
      k.hp -= dmg * fall;
      if (k.hp <= 0) chain.push(k);
    }
    const it = itemAt(x, y);
    if (it && it.part && R() < 0.3) {
      G.map.items.splice(G.map.items.indexOf(it), 1);
    }
  }
  for (const k of chain) blowCap(k, att);
}

/**
 * Detonate a Plasma Tank machine (type `cap`): marks it dead and explodes with radius 2 and
 * damage 26 plus 7 per level. Does nothing if it already exploded.
 * @param {Machine} k the tank
 * @param {Bot|null} att credited attacker
 */
function blowCap(k, att) {
  if (k.dead) return;
  k.dead = true;
  log('Plasma Tank detonates.', 'warn');
  explode(k.x, k.y, 2, 26 + G.depth * 7, att, null);
}

// ---- Projectiles and logging ----

/**
 * Fire one projectile from `a` toward a tile and resolve everything it touches. Traces the line
 * out to the weapon's range, stopping at the first wall-like tile (or a closed door not at the
 * aim point) or at the first robot (disabled ones are skipped). A robot in the path is rolled
 * against `hitCalc` (roll 0..99, hit if below the percent); a hit does damage or a blast, and may
 * pierce (`w.pen` extra robots, 80% damage each, no roll). A miss draws a stray tracer and a
 * blast weapon still explodes beside the target. With no robot in the way the shot hits the
 * wall or a Plasma Tank at the end of the line. Adds 55 to `fxDelay` so the next shot's effects
 * play a moment later.
 * @param {Bot} a the shooter
 * @param {number} tx aim tile x
 * @param {number} ty aim tile y
 * @param {Part} w the weapon
 * @param {{recoil?: number, aim?: string}} ctx volley recoil penalty and the called-shot setting
 */
function shootAt(a, tx, ty, w, ctx) {
  /* Single projectile. Returns nothing. Handles hits, misses, walls, blast. */
  // Step 1: trace the path and find what the shot meets first.
  const range = w.range;
  const dest = line(a.x, a.y, tx, ty);
  let target = null;
  let impact = [tx, ty];
  const pts = dest.slice(0, range);
  /* What is actually first in line? */
  for (const [x, y] of pts) {
    const t = tile(x, y);
    if (
      t === T.WALL ||
      t === T.HARD ||
      t === T.VAULT ||
      t === T.GLASS ||
      t === T.VOID ||
      (t === T.DOOR && !botAt(x, y) && !(x === tx && y === ty))
    ) {
      impact = [x, y];
      break;
    }
    const b = botAt(x, y);
    if (b && b !== a && !b.disabled) {
      target = b;
      impact = [x, y];
      break;
    }
    const k = machAt(x, y);
    if (k && k.type === 'cap') {
      impact = [x, y];
      if (x === tx && y === ty) break;
    }
    impact = [x, y];
  }
  // Step 2: resolve the impact. `shots` is unused.
  const col = DMG_INFO[w.dt].color;
  let shots = target ? [target] : [];
  const notes = [];
  let hitAny = false;
  if (target) {
    // `friendly` is computed but not used anywhere; the shot is rolled against any robot hit.
    const friendly =
      !hostile(a, target) && target.fac !== 'civil' && !(a.isP && target.fac === 'civil');
    const h = hitCalc(a, target, w, ctx);
    const roll = Math.floor(R() * 100);
    if (roll < h.pct) {
      hitAny = true;
      fx({ k: 'tracer', x0: a.x, y0: a.y, x1: impact[0], y1: impact[1], c: col, w: w.dt });
      if (w.blast) {
        explode(impact[0], impact[1], w.blast, rint(w.dmg[0], w.dmg[1]), a, w);
        logShot(a, target, w, h.pct, roll, true, ['blast']);
      } else {
        damageBot(target, rint(w.dmg[0], w.dmg[1]), w.dt, a, w, { note: notes, aim: ctx.aim });
        logShot(a, target, w, h.pct, roll, true, notes);
        /* Penetration */
        // Continue past the target; each further robot, up to `w.pen`, takes 80% damage. A
        // wall stops it.
        if (w.pen) {
          let left = w.pen;
          const ex = extendLine(a.x, a.y, impact[0], impact[1], range);
          for (const [x, y] of ex) {
            if (left <= 0) break;
            const t = tile(x, y);
            if (t === T.WALL || t === T.HARD || t === T.VAULT) break;
            const b2 = botAt(x, y);
            if (b2 && b2 !== a && b2 !== target) {
              left--;
              const n2 = [];
              fx({ k: 'tracer', x0: impact[0], y0: impact[1], x1: x, y1: y, c: col, w: w.dt });
              damageBot(b2, rint(w.dmg[0], w.dmg[1]) * 0.8, w.dt, a, w, { note: n2 });
              logShot(a, b2, w, 100, 0, true, n2);
            }
          }
        }
      }
    } else {
      // Miss: draw the tracer off to a random neighbouring tile of the impact point.
      const ox = rint(-1, 1),
        oy = rint(-1, 1);
      const sx = impact[0] + (ox || 1),
        sy = impact[1] + (oy || -1);
      fx({ k: 'tracer', x0: a.x, y0: a.y, x1: sx, y1: sy, c: col, w: w.dt, miss: 1 });
      fx({ k: 'num', x: target.x, y: target.y, txt: 'miss', c: '#8a8a7a' });
      logShot(a, target, w, h.pct, roll, false, []);
      if (w.blast) {
        let bx = sx,
          by = sy;
        if (!passable(tile(bx, by))) {
          bx = impact[0];
          by = impact[1];
        }
        explode(bx, by, w.blast, rint(w.dmg[0], w.dmg[1]), a, w);
      }
    }
    if (target && !target.dead && !target.isP) {
      target.aware = Math.max(target.aware, 20);
    }
  } else {
    fx({ k: 'tracer', x0: a.x, y0: a.y, x1: impact[0], y1: impact[1], c: col, w: w.dt });
    const k = machAt(impact[0], impact[1]);
    if (w.blast) explode(impact[0], impact[1], w.blast, rint(w.dmg[0], w.dmg[1]), a, w);
    else if (k && k.type === 'cap') {
      k.hp -= rint(w.dmg[0], w.dmg[1]);
      if (k.hp <= 0) blowCap(k, a);
    } else damageWall(impact[0], impact[1], rint(w.dmg[0], w.dmg[1]) * 0.35);
  }
  fxDelay += 55;
}

/**
 * Continue a shot's line past its impact point, for piercing weapons.
 * @param {number} x0 shooter x
 * @param {number} y0 shooter y
 * @param {number} x1 impact x
 * @param {number} y1 impact y
 * @param {number} range weapon range; the result is cut at this many tiles from the shooter
 * @returns {Array<[number, number]>} tiles after the impact point, in order
 */
function extendLine(x0, y0, x1, y1, range) {
  const dx = x1 - x0,
    dy = y1 - y0;
  const out = line(x0, y0, x0 + dx * 8, y0 + dy * 8);
  const i = out.findIndex(p => p[0] === x1 && p[1] === y1);
  return out.slice(i + 1, range);
}

/**
 * Write one attack to the message log, if the player can see it (the shooter or target is the
 * player or on a visible tile). Shows hit chance and the roll so the player can learn the odds.
 * @param {Bot} a the attacker
 * @param {Bot} t the target
 * @param {Part} w the weapon used
 * @param {number} pct hit chance in percent
 * @param {number} roll the d100 roll, 0 to 99
 * @param {boolean} hit whether it hit
 * @param {string[]} notes damage descriptions from `damageBot`, shown after HIT
 */
function logShot(a, t, w, pct, roll, hit, notes) {
  const seenByP = a.isP || t.isP || VIS[idx(a.x, a.y)] || VIS[idx(t.x, t.y)];
  if (!seenByP) return;
  const an = a.isP ? 'You' : a.name + (a.tag || '');
  const tn = t.isP ? 'you' : t.name + (t.tag || '');
  const res = hit ? 'HIT ' + notes.join(', ') : 'miss';
  log(
    an + ' > ' + tn + ': ' + w.name + ' ' + pct + '% (rolled ' + roll + ') ' + res,
    t.isP ? (hit ? 'bad' : 'sys') : a.isP ? (hit ? 'good' : 'sys') : 'sys'
  );
}
