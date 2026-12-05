/* Better ADA — page-context fixes for ADA's waiting room (runs before ADA starts, world: MAIN).
 *
 * 1. Joker bans fix. ADA bug: confirming balancing bans ("send-balanced-ban") makes the server drop
 *    the joker bans already confirmed; its "balanced-ban" event no longer carries them. We remember
 *    the confirmed joker bans and, when a "balanced-ban" arrives without them, send them again with
 *    the message ADA's "Bannir" button sends ("send-joker-ban", list, "Player N"), minus characters
 *    that just became balancing bans. In multiplayer each player re-sends only their own; solo, both.
 *
 * 2. ADA 5 rules ADA doesn't enforce in the waiting room (only rules that leave no room for doubt):
 *    - no more balancing / joker bans than the balancing system grants (ADA's /draft-params:
 *      |balancingBans| and |jokerBans|, the sign says who gets them: < 0 player 1, else player 2;
 *      the other player gets none);
 *    - balancing bans: 5★ only, never the Traveler ("any 5-star character except the Traveler");
 *    - joker bans: never a 4★ nor the Traveler ("forbidden to place a joker ban on a 4★ character,
 *      Traveler included").
 *    A selection that breaks one of them isn't sent to the server (so ADA doesn't take it) and a short
 *    message says why. Turn order and per-turn counts in the draft are already enforced by ADA.
 *    The content script can switch this off (popup), via <html data-bada-rules="0">.
 */
(() => {
  // Invite links (https://ada.aspig.gg/#bada-join=<room name>, made by invite.js in the waiting room):
  // remember the room for invite.js before ADA's router can drop the hash, and clean the address bar.
  // sessionStorage survives the Discord login round trip in the same tab.
  try {
    const m = location.hash.match(/^#bada-join=(.+)$/);
    if (m) {
      sessionStorage.setItem('bada-join', JSON.stringify({ name: decodeURIComponent(m[1]), at: Date.now() }));
      history.replaceState(history.state, '', location.pathname + location.search);
    }
  } catch {
    /* malformed link: ignore */
  }

  const Native = window.WebSocket;
  if (!Native || Native.__badaPatched) return;

  const state = {
    role: null, // "Player 1" | "Player 2" | "Spectator" …
    solo: false,
    joker: { 1: [], 2: [] }, // last confirmed joker bans per player
    params: null, // ADA's /draft-params answer: { balancingBans, jokerBans, … }
    rarity: new Map(), // character name -> rarity (from ADA's /genshin/characters)
    selCount: 0, // length of ADA's current selection in the open ban picker
    sel: null, // ban picker open in the waiting room: { kind: 'balancing' | 'joker', side: 'Player N' }
    bans: { 1: { b: [], j: [] }, 2: { b: [], j: [] } }, // bans on the server, per player (b = balancing, j = joker)
    ws: null, // ADA's socket
    resetting: null, // { sides, at } while a "reset pre-bans" is in progress
    draft: { picks: { 1: [], 2: [] }, bans: { 1: [], 2: [] } }, // from "update-draft" / "picks-order-pN"
    names: { 1: '', 2: '' }, // players' pseudos
    sheetName: '',
  };

  // The draft as the server has it, for the content script's "draft summary" (data-bada-draft on <html>).
  let draftJson = '';
  function publishDraft() {
    const pick = (c, n) => ({ name: c?.name, c: c?.[`p${n}Constellation`], l: c?.[`p${n}Level`] });
    const data = {
      names: state.names,
      sheet: state.sheetName,
      picks: { 1: state.draft.picks[1].map((c) => pick(c, 1)), 2: state.draft.picks[2].map((c) => pick(c, 2)) },
      bans: { 1: state.draft.bans[1].map((c) => c?.name), 2: state.draft.bans[2].map((c) => c?.name) },
      balancing: { 1: state.bans[1].b.map((c) => c?.name), 2: state.bans[2].b.map((c) => c?.name) },
      joker: { 1: state.bans[1].j.map((c) => c?.name), 2: state.bans[2].j.map((c) => c?.name) },
    };
    const json = JSON.stringify(data);
    if (json === draftJson || !document.documentElement) return;
    draftJson = json;
    document.documentElement.dataset.badaDraft = json;
  }

  // Share what the content script needs for its visual hints, on <html>:
  // data-bada-sel="balancing|Player 1" (picker open) and data-bada-max="10" (allowed bans, '' = unknown).
  function publish() {
    const root = document.documentElement;
    if (!root) return;
    const sel = state.sel ? `${state.sel.kind}|${state.sel.side}` : '';
    const max = state.sel ? allowed(state.sel.kind, state.sel.side) : null;
    if ((root.dataset.badaSel ?? '') !== sel) root.dataset.badaSel = sel;
    const maxText = max === null ? '' : String(max);
    if ((root.dataset.badaMax ?? '') !== maxText) root.dataset.badaMax = maxText;
    const countText = state.sel ? String(state.selCount) : '';
    if ((root.dataset.badaSelCount ?? '') !== countText) root.dataset.badaSelCount = countText;
    // Sides whose pre-bans this user may reset and that have some: data-bada-reset="1,2".
    const reset = resettableSides().join(',');
    if ((root.dataset.badaReset ?? '') !== reset) root.dataset.badaReset = reset;
  }

  function resettableSides() {
    return [1, 2].filter((n) => canSendFor(n) && (state.bans[n].b.length || state.bans[n].j.length));
  }

  const names = (list) => new Set((list ?? []).map((c) => c?.name));
  const isTraveler = (name) => /^Voyageur/i.test(String(name ?? ''));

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

  // ---------- incoming ----------
  function onMessage(ws, data) {
    const packet = parse(data);
    if (!packet) return;
    const [event, payload] = packet;

    if (event === 'update-role' && typeof payload === 'string') {
      state.role = payload;
      if (document.documentElement) document.documentElement.dataset.badaRole = payload;
    }
    // "show-balancing-bans" / "show-joker-bans": (room, selected, side) — side undefined = closed.
    if (event === 'show-balancing-bans' || event === 'show-joker-bans') {
      const side = packet[3];
      state.sel = typeof side === 'string' ? { kind: event === 'show-joker-bans' ? 'joker' : 'balancing', side } : null;
      if (state.sel && !state.rarity.size) loadRarity();
      // ADA's selection includes the bans already confirmed (they're no longer shown in the grid).
      state.selCount = Array.isArray(packet[2]) ? packet[2].length : 0;
      publish();
    }
    if (event === 'balanced-ban' || event === 'joker-ban') {
      state.sel = null;
      publish();
    }
    // Open rooms (the server sends them to every client, private ones included) for invite.js:
    // data-bada-rooms='[["name", isPrivate], …]'.
    if (event === 'rooms-list' && Array.isArray(payload)) {
      const json = JSON.stringify(payload.map((r) => [String(r?.name ?? ''), !!r?.privateRoom]));
      if (document.documentElement && document.documentElement.dataset.badaRooms !== json) document.documentElement.dataset.badaRooms = json;
      return;
    }
    if ((event === 'picks-order-p1' || event === 'picks-order-p2') && Array.isArray(payload)) {
      state.draft.picks[event.endsWith('1') ? 1 : 2] = payload;
      publishDraft();
      return;
    }
    if (!payload || typeof payload !== 'object') return;
    if (payload.params && typeof payload.params === 'object') {
      state.solo = !!payload.params.solo;
      if (document.documentElement) document.documentElement.dataset.badaSolo = state.solo ? '1' : '0';
      if (payload.params.sheet?.name) state.sheetName = payload.params.sheet.name;
      // The room this client is in, for invite.js's link: data-bada-room / data-bada-room-private.
      const root = document.documentElement;
      if (root && typeof payload.params.name === 'string') {
        if (root.dataset.badaRoom !== payload.params.name) root.dataset.badaRoom = payload.params.name;
        const priv = payload.params.privateRoom ? '1' : '0';
        if (root.dataset.badaRoomPrivate !== priv) root.dataset.badaRoomPrivate = priv;
      }
    }
    for (const n of [1, 2]) {
      const p = payload[`player${n}`];
      if (p && typeof p === 'object' && p.pseudo) state.names[n] = p.pseudo;
    }
    if (event === 'update-draft') {
      for (const n of [1, 2]) {
        if (Array.isArray(payload[`picksPlayer${n}`])) state.draft.picks[n] = payload[`picksPlayer${n}`];
        if (Array.isArray(payload[`bansPlayer${n}`])) state.draft.bans[n] = payload[`bansPlayer${n}`];
      }
      publishDraft();
    }

    const hasJoker = 'jokerBansPlayer1' in payload || 'jokerBansPlayer2' in payload;
    const hasBalancing = 'balancingBansPlayer1' in payload || 'balancingBansPlayer2' in payload;

    // These three carry the server's full room state: a missing list means "none" on the server.
    if (event === 'update-room' || event === 'balanced-ban' || event === 'joker-ban') {
      for (const n of [1, 2]) {
        state.bans[n].b = payload[`balancingBansPlayer${n}`] ?? [];
        state.bans[n].j = payload[`jokerBansPlayer${n}`] ?? [];
      }
      if (event === 'update-room' && state.resetting && Date.now() - state.resetting.at < 10000) checkReset();
      publish();
      publishDraft();
    }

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
      // Re-read the room afterwards so ADA's screen ends up exactly as the server has it (ADA's own
      // "balanced-ban" handler wipes the joker bans on screen whatever the server keeps).
      setTimeout(() => sendRaw(ws, ['get-room']), 700);
      if (state.resetting) {
        // A reset in progress: the joker bans are meant to go, don't bring them back.
        for (const n of state.resetting.sides) state.joker[n] = [];
        return;
      }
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

  function sendRaw(ws, packet) {
    if (ws && ws.readyState === Native.OPEN) ws.send('42' + JSON.stringify(packet));
  }

  // ---------- "Reset pre-bans" (button drawn by the content script) ----------
  // Sends empty balancing and joker ban lists for each side this user controls (ADA's own messages),
  // then re-reads the room and checks the server really has none left.
  function resetPreBans() {
    const ws = state.ws;
    const sides = resettableSides();
    if (!ws || !sides.length) return;
    state.resetting = { sides, at: Date.now() };
    for (const n of sides) {
      state.joker[n] = [];
      sendRaw(ws, ['send-balanced-ban', [], `Player ${n}`]);
      sendRaw(ws, ['send-joker-ban', [], `Player ${n}`]);
    }
    setTimeout(() => sendRaw(ws, ['get-room']), 900);
    // Give up waiting after a while.
    setTimeout(() => {
      if (state.resetting) {
        state.resetting = null;
        toast('Сервер не подтвердил сброс — обнови страницу и проверь баны.');
      }
    }, 6000);
  }

  function checkReset() {
    const { sides } = state.resetting;
    const left = sides.filter((n) => state.bans[n].b.length || state.bans[n].j.length);
    state.resetting = null;
    if (left.length) toast(`Сервер оставил баны у ${left.map((n) => `игрока ${n}`).join(' и ')} — попробуй ещё раз.`);
    else toast('Пребаны сброшены.', true);
  }

  document.addEventListener('bada-reset-bans', () => resetPreBans());

  // ---------- outgoing: rule checks ----------
  const BAN_EVENTS = {
    'send-selected-balanced-ban': 'balancing',
    'send-balanced-ban': 'balancing',
    'send-selected-joker-ban': 'joker',
    'send-joker-ban': 'joker',
  };

  // How many bans of a kind a side may place, or null when unknown (then counts aren't checked).
  function allowed(kind, side) {
    const raw = state.params?.[kind === 'balancing' ? 'balancingBans' : 'jokerBans'];
    if (typeof raw !== 'number') return null;
    const who = raw < 0 ? 'Player 1' : 'Player 2';
    return side === who ? Math.abs(raw) : 0;
  }

  // Returns { text, name } when the packet breaks a rule (name = the character concerned), else null.
  function violation(data) {
    if (document.documentElement.dataset.badaRules === '0') return null;
    const packet = parse(data);
    if (!packet) return null;
    const [event, list, side] = packet;
    const kind = BAN_EVENTS[event];
    if (!kind || !Array.isArray(list)) return null;

    for (const c of list) {
      const name = c?.name;
      const rarity = state.rarity.get(name);
      if (isTraveler(name)) {
        const text =
          kind === 'balancing'
            ? 'Бан балансировки: Путешественника банить нельзя (правила ADA 5).'
            : 'Джокер-бан: на Путешественника нельзя (правила ADA 5).';
        return { text, name };
      }
      if (rarity !== undefined && rarity !== 5) {
        const text =
          kind === 'balancing' ? `Бан балансировки: только 5★ (${name} — ${rarity}★).` : `Джокер-бан: на 4★ нельзя (${name}).`;
        return { text, name };
      }
    }

    const max = allowed(kind, side);
    if (max !== null && list.length > max) {
      const label = kind === 'balancing' ? 'банов балансировки' : 'джокер-банов';
      const who = side === 'Player 1' ? 'игрока 1' : 'игрока 2';
      // ADA appends the character just clicked at the end of the list.
      return { text: max === 0 ? `У ${who} нет ${label}.` : `У ${who} только ${max} ${label}.`, name: list.at(-1)?.name };
    }
    return null;
  }

  // A selection that goes through: remember its size for the counter (data-bada-sel-count).
  function noteSent(data) {
    try {
      const p = parse(data);
      if (p && /^send-selected-(balanced|joker)-ban$/.test(p[0]) && Array.isArray(p[1])) {
        state.selCount = p[1].length;
        publish();
      }
    } catch {
      /* counter only */
    }
  }

  let toastTimer = 0;
  function toast(text, ok = false) {
    // A hint must never break the caller.
    try {
      let el = document.getElementById('bada-toast');
      if (!el) {
        el = document.createElement('div');
        el.id = 'bada-toast';
        el.setAttribute('role', 'status');
        Object.assign(el.style, {
          position: 'fixed',
          left: '50%',
          bottom: '72px',
          transform: 'translateX(-50%)',
          zIndex: '2147483647',
          maxWidth: 'min(90vw, 520px)',
          padding: '8px 14px',
          border: '1px solid #ff8181',
          borderRadius: '10px',
          background: 'rgba(12, 15, 20, 0.95)',
          color: '#f2f0eb',
          font: '500 13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif',
          boxShadow: '0 4px 18px rgba(0,0,0,.5)',
          pointerEvents: 'none',
          transition: 'opacity .2s',
        });
        (document.body ?? document.documentElement).appendChild(el);
      }
      el.textContent = `Better ADA — ${text}`;
      el.style.borderColor = ok ? '#7fd18b' : '#ff8181';
      el.style.opacity = '1';
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => (el.style.opacity = '0'), 3500);
    } catch {
      /* no hint */
    }
  }


  // Rarities normally come from ADA's own /genshin/characters call (XHR hook below). If that was
  // missed (ADA switching to fetch, a cached answer…), load them ourselves when a ban picker opens,
  // well before anyone can pick: without them the 5★-only rules can't be checked.
  let rarityLoading = false;
  function loadRarity() {
    if (rarityLoading || typeof fetch !== 'function') return;
    rarityLoading = true;
    fetch('https://api.aspig.gg/genshin/characters', { credentials: 'include' })
      .then((r) => r.json())
      .then((list) => {
        if (Array.isArray(list)) for (const c of list) state.rarity.set(c.name, c.rarity);
      })
      .catch(() => {})
      .finally(() => (rarityLoading = false));
  }

  // ---------- network hooks ----------
  // XHR: socket.io's long-polling (before the WebSocket upgrade) and ADA's own API calls whose answers
  // we need (/draft-params for the ban counts, /genshin/characters for rarities).
  const NativeOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    try {
      const u = String(url);
      if (/aspig\.gg.*\/socket\.io\/.*transport=polling/.test(u)) {
        this.addEventListener('load', () => {
          if (typeof this.responseText !== 'string') return;
          for (const part of this.responseText.split('\x1e')) onMessage(null, part);
        });
      } else if (/api\.aspig\.gg\/(draft-params|genshin\/characters)/.test(u)) {
        this.addEventListener('load', () => {
          try {
            const body = typeof this.response === 'object' && this.response ? this.response : JSON.parse(this.responseText);
            if (/draft-params/.test(u)) {
              state.params = body;
              publish();
            }
            else if (Array.isArray(body)) for (const c of body) state.rarity.set(c.name, c.rarity);
          } catch {
            /* not JSON */
          }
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
      this.__bada = false;
      try {
        const url = String(args[0] ?? '');
        if (/aspig\.gg/.test(url)) {
          this.__bada = true;
          state.ws = this;
          this.addEventListener('message', (e) => onMessage(this, e.data));
        }
      } catch {
        /* never break ADA's socket */
      }
    }

    send(data) {
      if (this.__bada) {
        let reason = null;
        try {
          reason = violation(data);
        } catch {
          reason = null; // the check itself failed: let the message through
        }
        if (reason) {
          // Blocked whatever happens next: a failing hint must never let a forbidden ban through.
          try {
            toast(reason.text);
            // Let the content script shake the card concerned.
            document.dispatchEvent(new CustomEvent('bada-blocked', { detail: { name: reason.name ?? null } }));
          } catch {
            /* hint only */
          }
          return; // not sent: ADA never sees the selection
        }
        noteSent(data);
      }
      return super.send(data);
    }
  }
  BadaWebSocket.__badaPatched = true;
  window.WebSocket = BadaWebSocket;
})();
