// Node test for extension/src/referee-calc.js (ADA 5 scoring rules).
const assert = require('assert');
const R = require('../extension/src/referee-calc.js');
const eq = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a} != ${b}`);
eq(R.parseTime('1:23.45'), 83.45, 'm:ss.cc');
eq(R.parseTime('1:05'), 65, 'm:ss');
eq(R.parseTime('83,4'), 83.4, 'comma');
eq(R.parseTime('1m23s'), 83, 'm s');
eq(R.parseTime('2m'), 120, 'm');
assert.strictEqual(R.parseTime(''), null);
assert.ok(Number.isNaN(R.parseTime('1:75')), 'seconds >= 60 invalid');
assert.ok(Number.isNaN(R.parseTime('abc')));
assert.strictEqual(R.formatTime(83.456), '1:23.46');
assert.strictEqual(R.formatTime(-5), '−0:05.00');
// rules' examples: 2 retries then 1:00 -> 1:00; 3 retries -> 1:10; 4 retries (failed 4th lasted 1:00) then 1:30 -> 2:40
eq(R.legTotal({ rooms: [{ time: 60 }, { time: 0 }, { time: 0 }], retries: 2 }).total, 60, '2 retries free');
eq(R.legTotal({ rooms: [{ time: 60 }, { time: 0 }, { time: 0 }], retries: 3 }).total, 70, '3rd retry +10s');
eq(R.legTotal({ rooms: [{ time: 90 }, { time: 0 }, { time: 0 }], retries: 4, failed: 60 }).total, 160, '4th retry adds its time');
// forfeit = 10 min
eq(R.legTotal({ rooms: [{ forfeit: true }, { time: 50 }, { time: 40 }] }).total, 690, 'forfeit');
assert.strictEqual(R.legTotal({ rooms: [{ time: 60 }, {}, { time: 1 }] }).complete, false);
const leg = (t, retries = 0, failed = 0) => ({ rooms: t.map((x) => ({ time: x })), retries, failed });
const m = R.matchResult({ legs: [{ a: leg([60, 70, 80]), b: leg([62, 70, 80]) }, { a: leg([60, 60, 60], 3), b: leg([61, 61, 61]) }] });
eq(m.a, 400, 'sum a'); // 210 + 180 + 10
eq(m.b, 395, 'sum b'); // 212 + 183
assert.strictEqual(m.winner, 'b');
assert.strictEqual(R.matchResult({ legs: [{ a: leg([60, 60]), b: leg([1, 1, 1]) }] }).winner, null, 'incomplete -> no winner');
console.log('referee tests passed');
