/** The game's data and engine files as one script, in build order, for loading into Node's `vm`. */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '../../src');
const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));

module.exports = manifest.engine.map(f => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n');
