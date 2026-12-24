/**
 * Loads saves made by older versions and checks they still play.
 *
 * Usage: node test/engine/migrate.js
 *
 * test/fixtures/saves-v4.json has four runs from version 4 (when the game was called Deadstack):
 * a new run, a mid run with a full rig, one just after a takedown, and one on the top level.
 */
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const SRC = path.join(__dirname, '../../src');

const ctx = { console, module: {} };
vm.createContext(ctx);
// The engine, plus the two save files that need no page.
const files = ['ui/saves/slots.js', 'ui/saves/migrate.js'].map(f =>
  fs.readFileSync(path.join(SRC, f), 'utf8')
);
vm.runInContext([require('./engine_source'), ...files].join('\n'), ctx);
const run = code => vm.runInContext(code, ctx);
const { Game, Hook, DIRS } = ctx.module.exports;
for (const k of Object.keys(Hook)) Hook[k] = () => {};

const saves = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../fixtures/saves-v4.json'), 'utf8')
);
for (const [name, old] of Object.entries(saves)) {
  const before = old.bots[0];
  const total = Object.values(before.slots).reduce((a, b) => a + b, 0);
  const attached = before.parts.length;
  const scrap = before.matter;

  ctx.save = old;
  run('migrateState(save)');
  assert.strictEqual(old.v, run('STATE_VERSION'), name + ': version');
  run('loadState(save)');
  const p = Game.player();

  assert.strictEqual(p.parts.length, attached, name + ': no part is lost');
  assert.strictEqual(p.scrap, scrap, name + ': scrap is kept');
  assert.strictEqual(
    Object.values(p.slots).reduce((a, b) => a + b, 0),
    total,
    name + ': slot total is kept'
  );
  for (const slot of ['head', 'torso', 'arms', 'legs'])
    assert(Game.slotUse(p, slot) <= p.slots[slot], name + ': ' + slot + ' is not overfull');
  assert(
    !/"(matter|alert|cov|mCap)":/.test(run('saveState()').replace(/"text":"[^"]*"/g, '')),
    name + ': old field left'
  );

  if (run('G').pendingDown) Game.clearDown();
  for (let i = 0; i < 300 && !run('G').over; i++) {
    const [dx, dy] = DIRS[(i * 5) % 8];
    if (!Game.playerMove(dx, dy)) Game.playerWait();
    if (run('G').pendingDown) Game.clearDown();
  }
  console.log('ok  ', name, JSON.stringify(p.slots));
}
