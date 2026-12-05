// Node test for extension/src/elo-match.js (ADA pseudo → gitv.xyz player at ≥ 90 %).
// Run: node tests/elo.test.js
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '../extension/src/elo-match.js'), 'utf8');
const M = new Function(src + '\nreturn BADA_ELO_MATCH;')();

const players = [
  { id: '1', n: 'Dzen', o: [], r: 1733, g: 202 },
  { id: '2', n: 'Divizor', o: [], r: 1644, g: 183 },
  { id: '3', n: 'raiymbek', o: ['raiymbekzmt'], r: 1543, g: 12 },
  { id: '4', n: 'TacticalNuke', o: [], r: 1528, g: 0 }, // never played: starting rating only
  { id: '5', n: 'nina', o: [], r: 1500, g: 3 },
  { id: '6', n: 'Twin', o: [], r: 1400, g: 5 },
  { id: '7', n: 'twín', o: [], r: 1600, g: 5 }, // same after normalisation as "Twin": ambiguous
  { id: '8', n: 'Northwar', o: [], r: 1830, g: 263 },
  { id: '9', n: 'abcdefghij', o: [], r: 1500, g: 9 },
];
const idx = M.buildIndex(players);
const who = (pseudo) => M.match(pseudo, idx)?.player.n ?? null;

assert.strictEqual(who('DzeN'), 'Dzen', 'case ignored');
assert.strictEqual(who('Divizorⁱˢᵃˢⁱᵐᵖ'), 'Divizor', 'superscript tag ignored');
assert.strictEqual(who('raiymbekzmt'), 'raiymbek', 'former gitv name counts');
assert.strictEqual(who('TacticalNuke'), null, '0 games is skipped');
assert.strictEqual(who('𝔫𝔦𝔫𝔞'), 'nina', 'fancy alphabet normalised');
assert.strictEqual(who('Twin'), null, 'two equally close players: no guess');
assert.strictEqual(who('L'), null, 'too short to trust');
assert.strictEqual(who('Northwarr'), null, '8/9 = 89 % is below the threshold');
assert.strictEqual(who('abcdefghiX'), 'abcdefghij', '9/10 = 90 % is enough');
assert.strictEqual(who('Smertikk'), null, 'unknown player');
console.log('elo match tests passed');
