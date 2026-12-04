/* Better ADA — joker bans fix (runs in the page's own context, before ADA starts).
 *
 * ADA bug: confirming balancing bans ("send-balanced-ban") makes the server drop the joker bans
 * already confirmed in the waiting room; the server's "balanced-ban" event no longer carries them.
 * This watches ADA's socket.io messages, remembers the confirmed joker bans and, when a
 * "balanced-ban" arrives without them, sends them again with the same message ADA's "Bannir" button
 * sends ("send-joker-ban", list, "Player N"). Characters that are now balancing bans are left out.
 * In a multiplayer room each player re-sends only their own joker bans; in a solo room both.
 */
(() => {
  const Native = window.WebSocket;
  if (!Native || Native.__badaPatched) return;

  const state = {
    role: null, // "Player 1" | "Player 2" | "Spectator" …
    solo: false,
    joker: { 1: [], 2: [] }, // last confirmed joker bans per player
  };

  const names = (list) => new Set((list ?? []).map((c) => c?.name));

  function parse(data) {
    // socket.io event packet on the default namespace: 42["event", ...args]
    if (typeof data !== 'string' || !data.startsWith('42')) return null;
    const json = data.slice(data.indexOf('['));
    try {
      const arr = JSON.parse(json);
      return Array.isArray(arr) ? arr : null;
    } catch {
      return null;
    }
  }

  function canSendFor(n) {
    return state.solo || state.role === `Player ${n}`;
  }

  function onMessage(ws, data) {
    const packet = parse(data);
    if (!packet) return;
    const [event, payload] = packet;

    if (event === 'update-role' && typeof payload === 'string') state.role = payload;
    if (!payload || typeof payload !== 'object') return;
    if (payload.params && typeof payload.params === 'object') state.solo = !!payload.params.solo;

    const hasJoker = 'jokerBansPlayer1' in payload || 'jokerBansPlayer2' in payload;
    const hasBalancing = 'balancingBansPlayer1' in payload || 'balancingBansPlayer2' in payload;

    if (event === 'joker-ban') {
      state.joker[1] = payload.jokerBansPlayer1 ?? [];
      state.joker[2] = payload.jokerBansPlayer2 ?? [];
      return;
    }

    if (event === 'update-room') {
      if (hasJoker) {
        state.joker[1] = payload.jokerBansPlayer1 ?? [];
        state.joker[2] = payload.jokerBansPlayer2 ?? [];
      } else if (!hasBalancing) {
        // No bans of either kind: the room was reset (players changed, new room…).
        state.joker[1] = [];
        state.joker[2] = [];
      }
      return;
    }

    if (event === 'balanced-ban' && !hasJoker && ws) {
      const banned = new Set([...names(payload.balancingBansPlayer1), ...names(payload.balancingBansPlayer2)]);
      for (const n of [1, 2]) {
        const keep = state.joker[n].filter((c) => !banned.has(c?.name));
        if (!keep.length || !canSendFor(n)) continue;
        // Let ADA finish handling the server's message first, then restore.
        setTimeout(() => {
          if (ws.readyState === Native.OPEN) ws.send('42' + JSON.stringify(['send-joker-ban', keep, `Player ${n}`]));
        }, 150);
      }
    }
  }

  // Before upgrading to WebSocket, socket.io talks over HTTP long-polling (XHR); read those
  // responses too so the role/room events sent early aren't missed. Packets are \x1e-separated.
  const NativeOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    try {
      if (/aspig\.gg.*\/socket\.io\/.*transport=polling/.test(String(url))) {
        this.addEventListener('load', () => {
          if (typeof this.responseText !== 'string') return;
          for (const part of this.responseText.split('\x1e')) onMessage(null, part);
        });
      }
    } catch {
      /* never break ADA */
    }
    return NativeOpen.call(this, method, url, ...rest);
  };

  class BadaWebSocket extends Native {
    constructor(...args) {
      super(...args);
      try {
        const url = String(args[0] ?? '');
        if (/aspig\.gg/.test(url)) this.addEventListener('message', (e) => onMessage(this, e.data));
      } catch {
        /* never break ADA's socket */
      }
    }
  }
  BadaWebSocket.__badaPatched = true;
  window.WebSocket = BadaWebSocket;
})();
