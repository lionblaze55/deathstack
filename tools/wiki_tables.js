#!/usr/bin/env node
/**
 * Writes the part and robot tables in the wiki (docs/Parts.md, docs/Robots.md) from the game's own
 * data, so they always match it. Run it after changing data/parts.js or data/robots.js:
 *
 *   node tools/wiki_tables.js           update the pages
 *   node tools/wiki_tables.js --check   only fail if they are out of date (used by the tests)
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const engineSource = require('../test/engine/engine_source.js');

const sandbox = { console, Math, module: { exports: {} } };
vm.createContext(sandbox);
vm.runInContext(
  engineSource + '\n;this.tables = { PART_DEFS, SLOT_INFO, KIND_INFO, DMG_INFO, BOTS };',
  sandbox
);
const { PART_DEFS, SLOT_INFO, KIND_INFO, DMG_INFO, BOTS } = sandbox.tables;

const table = (head, rows) =>
  [head, head.map(() => '---'), ...rows].map(r => '| ' + r.join(' | ') + ' |').join('\n');
const percent = x => Math.round(x * 100) + '%';
const signed = n => (n > 0 ? '+' : '') + n;

/** The few numbers that set a part apart, as one line. */
function partNumbers(p) {
  if (p.kind === 'power') return `+${p.gen} energy a turn, stores ${p.cap}, ${p.heat} heat`;
  if (p.kind === 'drive') return `${p.time} ticks a step, supports ${p.sup}`;
  if (p.kind === 'weapon') {
    const cost = [p.e && p.e + ' energy', p.m && p.m + ' scrap', p.h && p.h + ' heat'];
    const reach = p.wclass === 'melee' ? 'melee' : 'range ' + p.range;
    const shots = p.shots > 1 ? ' x' + p.shots : '';
    return [
      `${p.dmg.join('-')}${shots} ${DMG_INFO[p.dt].name}`,
      reach,
      ...cost.filter(Boolean),
    ].join(', ');
  }
  const label = {
    diss: 'cooling', acc: 'accuracy', scan: 'scan range', sight: 'sight', inv: 'bag slots',
    scrapCap: 'scrap storage', eCap: 'energy storage', hack: 'hacking', stealth: 'quiet',
    repair: 'part repair', coreRepair: 'core repair', evade: 'evasion',
  }; // prettier-ignore
  const share = {
    shield: 'damage absorbed', dmgMul: 'ranged damage', meleeMul: 'melee damage',
    salvage: 'salvage', coreAim: 'core hits',
  }; // prettier-ignore
  const out = [];
  if (p.armor) out.push('plating');
  for (const k in label) if (p[k]) out.push(signed(p[k]) + ' ' + label[k]);
  for (const k in share) if (p[k]) out.push('+' + percent(p[k]) + ' ' + share[k]);
  for (const k in p.res || {}) out.push(`${percent(p.res[k])} ${DMG_INFO[k].name} resistance`);
  if (p.recoilRed) out.push(`-${p.recoilRed} recoil`);
  if (p.fireTime) out.push(`${p.fireTime} ticks a volley`);
  if (p.craft) out.push(`+${p.craft}% kitbash chance`);
  if (p.droneBay) out.push('carries a drone');
  if (p.upE) out.push(`uses ${p.upE} energy`);
  return out.join(', ');
}

function partTables() {
  // Parts marked nodrop belong to one robot and can't be taken.
  const parts = Object.values(PART_DEFS).filter(p => !p.nodrop);
  return Object.entries(SLOT_INFO)
    .map(([slot, info]) => {
      const kinds = Object.keys(KIND_INFO);
      const rows = parts
        .filter(p => p.slot === slot)
        .sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind) || a.tier - b.tier)
        // makePart multiplies integrity by 1.5, so show what the player sees.
        .map(p => [
          p.name,
          KIND_INFO[p.kind].name,
          p.tier,
          partNumbers(p),
          p.mass,
          Math.round(p.integ * 1.5),
        ]);
      const name = info.name[0] + info.name.slice(1).toLowerCase();
      return (
        `### ${name}\n\n` +
        table(['Part', 'Kind', 'Tier', 'What it does', 'Mass', 'Integrity'], rows)
      );
    })
    .join('\n\n');
}

function robotTable() {
  const side = { civil: 'Resident', estate: 'Halcyon', feral: 'Feral', ally: 'Hired' };
  const rows = Object.values(BOTS)
    .sort((a, b) => a.tier - b.tier)
    .map(b => [b.name, side[b.fac], b.tier, b.core, b.desc]);
  return table(['Robot', 'Side', 'Tier', 'Core', 'About'], rows);
}

let stale = false;
for (const [file, name, text] of [
  ['docs/Parts.md', 'parts', partTables()],
  ['docs/Robots.md', 'robots', robotTable()],
]) {
  const full = path.join(ROOT, file);
  const before = fs.readFileSync(full, 'utf8');
  const after = before.replace(
    new RegExp(`(<!-- ${name} -->\\n)[^]*?(<!-- /${name} -->)`),
    (_, open, close) => open + '\n' + text + '\n\n' + close
  );
  if (after === before) continue;
  stale = true;
  if (!process.argv.includes('--check')) fs.writeFileSync(full, after);
}
if (stale && process.argv.includes('--check')) {
  console.error('The wiki tables are out of date. Run: node tools/wiki_tables.js');
  process.exit(1);
}
