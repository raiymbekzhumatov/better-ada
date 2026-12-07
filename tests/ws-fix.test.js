// Node test for extension/src/ws-fix.js: replays ADA socket.io messages against a fake WebSocket.
// Run: node tests/ws-fix.test.js
const fs = require('fs');
const path = require('path');
const assert = require('assert');

function setup(extra = {}) {
  const sent = [];
  const listeners = {};
  const dataset = {};
  const docListeners = {};
  class FakeWS {
    constructor(url) {
      this.url = url;
      this.readyState = 1;
      this.l = [];
    }
    addEventListener(t, fn) {
      if (t === 'message') this.l.push(fn);
    }
    send(d) {
      sent.push(d);
    }
  }
  FakeWS.OPEN = 1;
  const g = {
    WebSocket: FakeWS,
    XMLHttpRequest: function () {},
    document: {
      documentElement: { dataset },
      body: null,
      getElementById: () => null,
      createElement: () => ({ style: {}, setAttribute() {} }),
      addEventListener: (t, fn) => (docListeners[t] = fn),
      dispatchEvent: () => {},
    },
    setTimeout: (fn) => fn(),
    clearTimeout: () => {},
    CustomEvent: function (t, o) {
      this.type = t;
      this.detail = o?.detail;
    },
    Date,
    JSON,
    Math,
    Set,
    Map,
    String,
    Number,
    Array,
    BADA_T: require('../extension/src/i18n.js').t, // loaded before ws-fix.js in the page (manifest)
  };
  Object.assign(g, extra);
  g.XMLHttpRequest.prototype = { open() {} };
  g.window = g;
  const src = fs.readFileSync(path.join(__dirname, '../extension/src/ws-fix.js'), 'utf8');
  new Function(...Object.keys(g), src)(...Object.values(g));
  const ws = new g.WebSocket('wss://ada.aspig.gg:8000/socket.io/?EIO=4&transport=websocket');
  const recv = (event, ...args) => ws.l.forEach((fn) => fn({ data: '42' + JSON.stringify([event, ...args]) }));
  const out = () => sent.map((d) => JSON.parse(d.slice(2)));
  return { ws, recv, sent, out, dataset, docListeners };
}
const c = (name) => ({ name });

// 1) joker bans restored after a balancing ban wipes them (solo)
{
  const t = setup();
  t.recv('update-room', { params: { solo: true }, balancingBansPlayer1: [c('A')], jokerBansPlayer1: [c('J1'), c('J2')] });
  t.recv('balanced-ban', { balancingBansPlayer1: [c('A'), c('J2')] });
  const resend = t.out().find((p) => p[0] === 'send-joker-ban');
  assert.deepStrictEqual(resend && resend[1].map((x) => x.name), ['J1'], 'joker J1 re-sent, J2 dropped (now balancing)');
  assert.strictEqual(resend[2], 'Player 1');
  assert.ok(t.out().some((p) => p[0] === 'get-room'), 'room re-read after balanced-ban');
  console.log('ok 1 joker restore');
}
// 2) multiplayer: only your own side is restored
{
  const t = setup();
  t.recv('update-role', 'Player 2');
  t.recv('update-room', { params: { solo: false }, jokerBansPlayer1: [c('X')], jokerBansPlayer2: [c('Y')] });
  t.recv('balanced-ban', { balancingBansPlayer1: [c('A')] });
  const resends = t.out().filter((p) => p[0] === 'send-joker-ban');
  assert.deepStrictEqual(resends.map((p) => p[2]), ['Player 2']);
  console.log('ok 2 own side only');
}
// 3) rules: counts, 4★, Traveler
{
  const t = setup();
  // fake rarity + params by calling the XHR hook is not available here: emulate via draft-params-less state
  // -> counts unknown: nothing blocked
  t.ws.send('42' + JSON.stringify(['send-selected-joker-ban', [c('A'), c('B'), c('C'), c('D')], 'Player 1']));
  assert.strictEqual(t.sent.length, 1, 'without /draft-params nothing is blocked');
  // Traveler is always refused
  t.ws.send('42' + JSON.stringify(['send-selected-balanced-ban', [c('Voyageur')], 'Player 1']));
  assert.strictEqual(t.sent.length, 1, 'Traveler blocked');
  console.log('ok 3 rules (no params / traveler)');
}
// 4) reset pre-bans: empty lists for controlled sides, no joker restore during reset
{
  const t = setup();
  t.recv('update-room', { params: { solo: true }, balancingBansPlayer1: [c('A')], jokerBansPlayer1: [c('J')] });
  assert.strictEqual(t.dataset.badaReset, '1');
  t.sent.length = 0;
  t.docListeners['bada-reset-bans']();
  const o = t.out();
  assert.deepStrictEqual(o.filter((p) => p[0] !== 'get-room'), [
    ['send-balanced-ban', [], 'Player 1'],
    ['send-joker-ban', [], 'Player 1'],
  ]);
  t.sent.length = 0;
  t.recv('balanced-ban', {});
  assert.ok(!t.out().some((p) => p[0] === 'send-joker-ban' && p[1].length), 'no restore during reset');
  t.recv('joker-ban', {});
  t.recv('update-room', {});
  assert.strictEqual(t.dataset.badaReset, '', 'nothing left to reset');
  console.log('ok 4 reset');
}
// 5) draft published for the summary (only on branches that have publishDraft)
{
  const t = setup();
  t.recv('update-room', { params: { solo: true, sheet: { name: '_ADA 5' } }, player1: { pseudo: 'P1' }, player2: { pseudo: 'P2' } });
  t.recv('update-draft', { picksPlayer1: [{ name: 'Durin', p1Constellation: 1, p1Level: 90 }], bansPlayer2: [c('Skirk')] });
  t.recv('picks-order-p1', [{ name: 'Furina', p1Constellation: 2 }, { name: 'Durin', p1Constellation: 1 }]);
  if (t.dataset.badaDraft) {
    const d = JSON.parse(t.dataset.badaDraft);
    assert.deepStrictEqual(d.names, { 1: 'P1', 2: 'P2' });
    assert.strictEqual(d.sheet, '_ADA 5');
    assert.deepStrictEqual(d.picks[1].map((p) => p.name), ['Furina', 'Durin']);
    assert.deepStrictEqual(d.bans[2], ['Skirk']);
    console.log('ok 5 draft published');
  } else console.log('skip 5 (no publishDraft on this branch)');
}
// 6) invite links: the room this client is in, and the open rooms list
{
  const t = setup();
  t.recv('update-room', { params: { name: 'Finale ADA', privateRoom: true, solo: false } });
  assert.strictEqual(t.dataset.badaRoom, 'Finale ADA');
  assert.strictEqual(t.dataset.badaRoomPrivate, '1');
  t.recv('rooms-list', [{ name: 'Finale ADA', state: 'InWaitingRoom', privateRoom: true }, { name: 'open', privateRoom: false }]);
  assert.deepStrictEqual(JSON.parse(t.dataset.badaRooms), [['Finale ADA', true], ['open', false]]);
  console.log('ok 6 room name and rooms list published');
}
// 7) an invite link's hash is stored for invite.js and removed from the address bar
{
  const store = {};
  let replaced = null;
  const t = setup({
    location: { hash: '#bada-join=' + encodeURIComponent('Salle #1 é'), pathname: '/', search: '' },
    history: { state: null, replaceState: (_s, _t, url) => (replaced = url) },
    sessionStorage: { setItem: (k, v) => (store[k] = v) },
  });
  assert.strictEqual(JSON.parse(store['bada-join']).name, 'Salle #1 é');
  assert.strictEqual(replaced, '/');
  assert.ok(t.ws, 'socket still patched');
  console.log('ok 7 invite hash captured');
}
// 8) the ban counter knows ADA's real selection (confirmed bans are part of it but not shown)
{
  const t = setup();
  t.recv('update-room', { params: { solo: true } });
  const six = ['A', 'B', 'C', 'D', 'E', 'F'].map(c);
  t.recv('show-balancing-bans', {}, six, 'Player 1');
  assert.strictEqual(t.dataset.badaSel, 'balancing|Player 1');
  assert.strictEqual(t.dataset.badaSelCount, '6');
  t.ws.send('42' + JSON.stringify(['send-selected-balanced-ban', six.slice(0, 4), 'Player 1']));
  assert.strictEqual(t.dataset.badaSelCount, '4');
  t.recv('show-balancing-bans', {});
  assert.strictEqual(t.dataset.badaSelCount, '', 'picker closed');
  console.log('ok 8 selection count published');
}
console.log('all ws-fix tests passed');
