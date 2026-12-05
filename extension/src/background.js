/* Better ADA — background: gitv.xyz Elo list for elo.js.
 *
 * gitv.xyz's public player list (https://gitv.xyz/api/v1/players?scope=all) has no CORS header, so a
 * content script on ada.aspig.gg can't read it; the extension's own context can (host permission).
 * Only a GET of that public list: nothing about the user or ADA is sent. Kept compact in
 * storage.local for 6 hours, so it's fetched at most a few times a day.
 */
const ext = globalThis.browser ?? globalThis.chrome;
const URL_PLAYERS = 'https://gitv.xyz/api/v1/players?scope=all';
const TTL = 6 * 60 * 60 * 1000;
const KEY = 'gitvElo';

let pending = null;

async function loadList() {
  const { [KEY]: cached } = await ext.storage.local.get(KEY);
  if (cached && Date.now() - cached.at < TTL && Array.isArray(cached.players)) return cached.players;
  try {
    const res = await fetch(URL_PLAYERS, { credentials: 'omit' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = await res.json();
    const players = (Array.isArray(raw) ? raw : [])
      .filter((p) => p?.name && p.elo && typeof p.elo.rating === 'number')
      .map((p) => ({
        id: String(p.id ?? ''),
        n: String(p.name),
        o: Array.isArray(p.other_names) ? p.other_names.map(String) : [],
        r: Math.round(p.elo.rating),
        pk: typeof p.elo.peak === 'number' ? Math.round(p.elo.peak) : null,
        rk: p.elo.rank ?? null,
        a: !!p.elo.active,
        g: Number(p.games) || 0,
      }));
    await ext.storage.local.set({ [KEY]: { at: Date.now(), players } });
    return players;
  } catch (e) {
    // Offline / gitv down: an old list is better than none.
    if (cached?.players) return cached.players;
    throw e;
  }
}

ext.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type !== 'bada-gitv-elo') return false;
  pending ??= loadList().finally(() => (pending = null));
  pending.then(
    (players) => sendResponse({ players }),
    () => sendResponse({ players: null })
  );
  return true; // answer asynchronously
});
