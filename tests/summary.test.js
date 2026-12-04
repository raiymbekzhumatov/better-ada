// Node test for extension/src/summary.js: builds the summary text from a fake draft + sheet.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const draft = {
  names: { 1: 'raiymbekzmt', 2: 'Aerhenyu' },
  sheet: '_ADA 5',
  picks: {
    1: [{ name: 'Durin', c: 1, l: 90 }, { name: 'Furina', c: 2, l: 95 }, { name: 'Bennett', c: 6 }, { name: 'Xiangling', c: 6 }, { name: 'Escoffier', c: 1 }, { name: 'Skirk', c: 0, l: 100 }, { name: 'Citlali', c: 0 }, { name: 'Ineffa', c: 1 }],
    2: [{ name: 'Mavuika', c: 0 }, { name: 'Yelan', c: 6, l: 100 }],
  },
  bans: { 1: ['Zibai'], 2: ['Nahida'] },
  balancing: { 1: ['Arlecchino', 'Barbara'], 2: [] },
  joker: { 1: ['Chevreuse'], 2: [] },
};
const sheet = { characters: [{ character: { name: 'Durin' }, c1: 55, lvl95: 2, lvl100: 5 }, { character: { name: 'Furina' }, c2: 35, lvl95: 2, lvl100: 5 }, { character: { name: 'Skirk' }, c0: 50, lvl95: 2, lvl100: 5 }] };
let hook;
const g = {
  location: { pathname: '/draft' },
  document: { documentElement: { dataset: { badaDraft: JSON.stringify(draft) } }, querySelectorAll: () => [], querySelector: () => null },
  fetch: async (u) => ({ json: async () => (String(u).includes('/sheets') ? [{ id: 56 }] : sheet) }),
  globalThis: {},
  navigator: {},
};
g.globalThis = { fetch: g.fetch, BADA_HOOKS: [] };
const src = fs.readFileSync(path.join(__dirname, '../extension/src/summary.js'), 'utf8')
  .replace('(globalThis.BADA_HOOKS ??= []).push(update);', 'globalThis.__t = { summaryText, loadSheet, cost };');
new Function('location', 'document', 'globalThis', 'navigator', src)(g.location, g.document, g.globalThis, g.navigator);
(async () => {
  g.globalThis.__t.loadSheet();
  await new Promise((r) => setTimeout(r, 20));
  const text = g.globalThis.__t.summaryText();
  console.log(text);
  assert.ok(text.startsWith('ADA draft — raiymbekzmt vs Aerhenyu (_ADA 5)'));
  assert.ok(text.includes('Balancing bans (raiymbekzmt): Arlecchino, Barbara'));
  assert.ok(text.includes('Team 1 — cost 92: Durin C1 (55), Furina C2 lv95 (37), Bennett C6 (0), Xiangling C6 (0)'));
  assert.ok(text.includes('Skirk C0 lv100 (55)'));
  console.log('summary test passed');
})();
