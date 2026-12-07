/* Better ADA — "your turn" alert in the draft (multiplayer).
 *
 * ADA shows whose turn it is only by a pulsing slot; if you look away (another tab, Discord) while the
 * opponent thinks, your own timer starts without you noticing. When it's your turn this shows a banner
 * above the grid ("Твой ход: пик 2" style) and, while the tab is in the background, blinks the tab title.
 * The turn comes from content.js (globalThis.BADA_DRAFT_STEP, read from ADA's pulsing slot) and your role
 * from ws-fix.js (<html data-bada-role>). Solo rooms are always "your turn": no alert there.
 *
 * Runs from content.js's update pass through globalThis.BADA_HOOKS (no extra MutationObserver).
 */
(() => {
  const baseTitle = () => document.title.replace(/^▶ [^—]+ — /, '');
  let blink = 0;
  let myTurn = false;

  function setBlink(on) {
    if (on && !blink) {
      let flip = false;
      blink = setInterval(() => {
        flip = !flip;
        const t = baseTitle();
        document.title = flip ? `▶ ${BADA_T('turnTitle')} — ${t}` : t;
      }, 900);
    } else if (!on && blink) {
      clearInterval(blink);
      blink = 0;
      document.title = baseTitle();
    }
  }

  document.addEventListener('visibilitychange', () => setBlink(myTurn && document.hidden));

  function update() {
    const root = document.documentElement;
    const role = root.dataset.badaRole ?? '';
    const solo = root.dataset.badaSolo === '1';
    const step = location.pathname.startsWith('/draft') ? globalThis.BADA_DRAFT_STEP : null;
    const me = role === 'Player 1' ? 'p1' : role === 'Player 2' ? 'p2' : null;
    myTurn = !!(step && me && !solo && step.player === me);
    setBlink(myTurn && document.hidden);

    let banner = document.querySelector('.bada-turn');
    const grid = document.querySelector('.bada-pgrid');
    if (!myTurn || !grid) {
      banner?.remove();
      return;
    }
    if (!banner) {
      banner = document.createElement('div');
      banner.className = 'bada-turn';
      banner.setAttribute('role', 'status');
    }
    const text = BADA_T(step.action === 'Ban' ? 'turnBan' : 'turnPick');
    if (banner.textContent !== text) banner.textContent = text;
    banner.classList.toggle('bada-turn-ban', step.action === 'Ban');
    banner.classList.toggle('bada-turn-p2', me === 'p2');
    // Grid item with order -2 so it sits on top of the grid, before the counter (-1) and the cards.
    if (banner.parentElement !== grid) grid.appendChild(banner);
  }

  (globalThis.BADA_HOOKS ??= []).push(update);
})();
