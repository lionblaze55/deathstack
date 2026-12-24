/**
 * HTML builders for part stats: integrity bars, the stat row list and the part detail card.
 *
 * Entry points: `intColor`, `ibar`, `statRows` and `partCard`. They return strings for innerHTML;
 * all dynamic text goes through `esc`. Used by the sheets in `src/ui/sheets/` (item, bench, swap,
 * gut, robot, machines), by the target chips in `play/targeting.js` and by `play/hud.js`.
 *
 * Reads part fields documented in `src/types.js` (`Part`) and the lookup tables SLOT_INFO,
 * DMG_INFO, DRIVE_INFO (`data/reference.js`) and AFFIXES. Part fields are short names:
 * e = energy per use, m = scrap cost per use (`scrap`), h = heat, me/mh = energy/heat per move.
 */
/**
 * Maps an integrity fraction to a CSS colour variable: green above 60%, amber above 30%, else red.
 * @param {number} f integrity as a fraction of max, 0 to 1
 * @returns {string} a `var(--good|--warn|--bad)` expression
 */
function intColor(f) {
  return f > 0.6 ? 'var(--good)' : f > 0.3 ? 'var(--warn)' : 'var(--bad)';
}

/**
 * Builds the thin integrity bar shown under a part's name.
 * @param {Part} p the part; uses integ and max
 * @returns {string} HTML for the bar
 */
function ibar(p) {
  const f = p.integ / p.max;
  return `<div class="ibar"><i style="width:${Math.round(f * 100)}%;background:${intColor(f)}"></i></div>`;
}

/**
 * Lists the stat lines a part card shows, in display order, depending on the part's slot.
 * Zero or absent optional stats are skipped.
 * @param {Part} p the part to describe
 * @returns {{l: string, v: (string|number), n: (number|undefined), better: (number|undefined)}[]}
 *   rows: l is the label, v the display value, n the number used when comparing two parts (absent
 *   for non-numeric rows), better is 1 if a higher n is better and -1 if lower is better
 */
function statRows(p) {
  const r = [];
  // a(label, shown value, comparable number, direction); see the return doc above.
  const a = (l, v, n, better) => r.push({ l, v, n, better });
  // Power: generates energy, stores it, and runs hot.
  if (p.kind === 'power') {
    a('Generates', '+' + p.gen + '/t', p.gen, 1);
    a('Stores', '+' + p.cap, p.cap, 1);
    a('Heat', '+' + p.heat + '/t', p.heat, -1);
  }
  // Drives: set move time.
  if (p.kind === 'drive') {
    a('Type', DRIVE_INFO[p.ptype].name);
    a('Move time', p.time, p.time, -1);
    a('Support', '+' + p.sup, p.sup, 1);
    a('Energy/move', p.me, p.me, -1);
    a('Heat/move', p.mh, p.mh, -1);
  }
  // Weapons. Damage compares as (min + max) * shots.
  if (p.kind === 'weapon') {
    a(
      'Damage',
      p.dmg[0] + '-' + p.dmg[1] + (p.shots > 1 ? ' x' + p.shots : ''),
      (p.dmg[0] + p.dmg[1]) * p.shots,
      1
    );
    a('Type', DMG_INFO[p.dt].name);
    if (p.wclass !== 'melee') a('Range', p.range, p.range, 1);
    a('Energy', p.e, p.e, -1);
    if (p.m) a('Scrap', p.m, p.m, -1);
    a('Heat', p.h, p.h, -1);
    if (p.acc) a('Accuracy', (p.acc > 0 ? '+' : '') + p.acc, p.acc, 1);
    if (p.rec) a('Recoil', p.rec, p.rec, -1);
    if (p.blast) a('Blast', p.blast, p.blast, 1);
    if (p.pen) a('Pierces', p.pen, p.pen, 1);
    if (p.crit) a('Sever', p.crit + '%', p.crit, 1);
  }
  // Gear: each optional stat key maps to a label and unit suffix.
  if (p.kind === 'gear') {
    const lbl = {
      diss: ['Heat vented', '/t'],
      acc: ['Accuracy', ''],
      scan: ['Scan', ' tiles'],
      sight: ['Sight', ''],
      inv: ['Bag', ' slots'],
      scrapCap: ['Scrap cap', ''],
      eCap: ['Energy cap', ''],
      hack: ['Hacking', ''],
      stealth: ['Quiet', ''],
      repair: ['Repair', '/t'],
      coreRepair: ['Core repair', ''],
      evade: ['Evasion', ''],
      recoilRed: ['Recoil cut', ''],
    };
    for (const k in lbl) if (p[k]) a(lbl[k][0], '+' + p[k] + lbl[k][1], p[k], 1);
    if (p.shield) a('Absorbs', Math.round(p.shield * 100) + '%', p.shield, 1);
    if (p.dmgMul) a('Ranged dmg', '+' + Math.round(p.dmgMul * 100) + '%', p.dmgMul, 1);
    if (p.meleeMul) a('Melee dmg', '+' + Math.round(p.meleeMul * 100) + '%', p.meleeMul, 1);
    if (p.fireTime) a('Volley time', p.fireTime, p.fireTime, -1);
    if (p.craft) a('Kitbash', '+' + p.craft + '%', p.craft, 1);
    if (p.salvage) a('Salvage', '+' + Math.round(p.salvage * 100) + '%', p.salvage, 1);
    if (p.coreAim) a('Core aim', '+' + Math.round(p.coreAim * 100) + '%', p.coreAim, 1);
    if (p.res)
      for (const k in p.res)
        a(DMG_INFO[k].name + ' res', Math.round(p.res[k] * 100) + '%', p.res[k], 1);
    if (p.armor) a('Armor', 'takes hits');
    if (p.droneBay) a('Deploys', '1 drone');
    if (p.upE) a('Power use', '-' + p.upE + '/t', p.upE, -1);
  }
  // Every part shows mass (lower is better) and bulk (how likely it is to be hit; no compare).
  a('Mass', p.mass, p.mass, -1);
  a('Bulk', p.bulk, undefined);
  return r;
}

/**
 * Builds the full detail card for a part: name, slot and tier, integrity, stats, flavour text,
 * damage-type note, affix notes, a wear warning and provenance.
 * @param {Part} p the part to show
 * @param {Part} [cmp] a part to compare against (usually what is attached in the same slot); when
 *   given, each numeric stat gets a green or red difference chip
 * @returns {string} HTML for the card
 */
function partCard(p, cmp) {
  const rows = statRows(p);
  const cr = cmp ? statRows(cmp) : null;
  const ki = KIND_INFO[p.kind];
  // One cell per stat, with the signed difference against cmp when it is better or worse.
  const cells = rows
    .map(r => {
      let d = '';
      if (cr && r.n != null) {
        const o = cr.find(x => x.l === r.l);
        const diff = r.n - (o && o.n != null ? o.n : 0);
        if (o && Math.abs(diff) > 0.001) {
          const good = diff > 0 === r.better > 0;
          d = `<em class="${good ? 'up' : 'down'}">${diff > 0 ? '+' : ''}${Math.round(diff * 100) / 100}</em>`;
        }
      }
      return `<div><small>${esc(r.l)}</small><b>${esc(r.v)}</b>${d}</div>`;
    })
    .join('');
  const dtTag = p.dt
    ? `<span class="tag" style="color:${DMG_INFO[p.dt].color}">${p.dt}</span>`
    : '';
  // affix and refit are both keys of AFFIXES; both may be present and both are listed.
  const af = p.affix || p.refit;
  return `<div class="card">
    <h3 style="color:${ki.color}">${esc(partName(p))}<small>${SLOT_INFO[p.slot].name} · ${ki.name} · Tier ${p.tier}${p.orig ? ' · Original part' : ''}</small></h3>
    <div>Integrity <b style="color:${intColor(p.integ / p.max)}">${p.integ}/${p.max}</b>${ibar(p)}</div>
    <div class="stats">${cells}</div>
    <div class="fl">${esc(partText(p))}</div>
    ${p.dt ? `<div class="note">${dtTag}${esc(DMG_INFO[p.dt].note)}</div>` : ''}
    ${
      af
        ? `<div class="note">${[p.affix, p.refit]
            .filter(Boolean)
            .map(k => esc(AFFIXES[k].name + ': ' + AFFIXES[k].note))
            .join(' ')}</div>`
        : ''
    }
    ${p.baseMax && p.baseMax > p.max ? `<div class="note lg-warn">Patched. Maximum integrity is down from ${p.baseMax} to ${p.max}. A Repair Bay overhaul or a matching donor part restores it.</div>` : ''}
    <div class="prov">Provenance: <b>${esc(p.prov)}</b></div>
  </div>`;
}
