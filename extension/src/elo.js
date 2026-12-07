/* Better ADA — gitv.xyz Elo next to the players' pseudos (waiting room and draft).
 *
 * Many of ADA's strongest players also play the tournaments tracked on gitv.xyz. When a player's ADA
 * pseudo matches a gitv.xyz player at 90 % or more (elo-match.js: decoration, accents and case ignored,
 * former names included, ambiguous or 0-game matches skipped), a small "Эло 1964" pill links to their
 * gitv.xyz profile; the tooltip gives rank, peak, games and how close the nick match is.
 * The list comes from the background script (gitv.xyz has no CORS header), cached 6 h.
 * Switch: popup "Эло игроков с gitv.xyz" (settings.elo); when off nothing is requested.
 *
 * Runs from content.js's update pass through globalThis.BADA_HOOKS (no extra MutationObserver).
 */
(() => {
  const ext = globalThis.browser ?? globalThis.chrome;
  const M = BADA_ELO_MATCH;
  let enabled = BADA_DEFAULTS.elo;
  let index = null; // built once per page from the background's list
  let loading = false;
  const cache = new Map(); // pseudo -> match | null

  ext.storage.sync.get({ elo: BADA_DEFAULTS.elo }).then((s) => {
    enabled = s.elo;
    update();
  });
  ext.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync' || !changes.elo) return;
    enabled = changes.elo.newValue !== false;
    if (!enabled) document.querySelectorAll('.bada-elo').forEach((e) => e.remove());
    update();
  });

  function load() {
    if (index || loading) return;
    loading = true;
    Promise.resolve(ext.runtime.sendMessage({ type: 'bada-gitv-elo' }))
      .then((res) => {
        if (!Array.isArray(res?.players)) return;
        index = M.buildIndex(res.players);
        update();
      })
      .catch(() => {})
      .finally(() => (loading = false));
  }

  function lookup(pseudo) {
    if (!cache.has(pseudo)) cache.set(pseudo, M.match(pseudo, index));
    return cache.get(pseudo);
  }

  function pill(pseudo, m) {
    const p = m.player;
    const a = document.createElement('a');
    a.className = 'bada-elo' + (p.a ? '' : ' bada-elo-inactive');
    a.href = `https://gitv.xyz/player/${encodeURIComponent(p.id)}`;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = BADA_T('eloPill', p.r);
    const bits = [`gitv.xyz: ${p.n}`, BADA_T('eloLine', p.r, p.pk)];
    if (p.rk) bits.push(`#${p.rk}`);
    bits.push(BADA_T('eloGames', p.g));
    if (!p.a) bits.push(BADA_T('eloInactive'));
    bits.push(BADA_T('eloMatch', Math.round(m.score * 100)));
    a.title = bits.join(' · ');
    a.dataset.badaFor = pseudo;
    return a;
  }

  // Put (or refresh) the pill right after `anchor`, for `pseudo`.
  function place(anchor, pseudo) {
    const next = anchor.nextElementSibling;
    const have = next?.classList.contains('bada-elo') ? next : null;
    const m = pseudo ? lookup(pseudo) : null;
    if (!m) {
      have?.remove();
      return;
    }
    if (have && have.dataset.badaFor === pseudo) return;
    have?.remove();
    anchor.after(pill(pseudo, m));
  }

  const leafText = (el) => (el.children.length ? '' : el.textContent.trim());

  function update() {
    const room = location.pathname.startsWith('/waitingRoom');
    const draft = location.pathname.startsWith('/draft');
    if (!enabled || (!room && !draft)) return;
    if (!index) return load();

    if (room) {
      // Player cards: "<pseudo>" then "Box score : 915" — the pill goes under the score line.
      for (const p of document.querySelectorAll('p')) {
        if (!/^(Box score|Score de (la )?box)\s*:/i.test(leafText(p))) continue;
        const name = [...p.parentElement.querySelectorAll('p')].find((x) => x !== p && leafText(x));
        place(p, name ? leafText(name) : '');
      }
      return;
    }

    // Draft and end screen: the pseudos ADA prints over the pick columns / under the avatars.
    let names = [];
    try {
      const n = JSON.parse(document.documentElement.dataset.badaDraft || '{}').names ?? {};
      names = [n[1], n[2]].filter(Boolean);
    } catch {
      names = [];
    }
    if (!names.length) return;
    for (const p of document.querySelectorAll('p, span')) {
      const t = leafText(p);
      if (!t || !names.includes(t) || p.closest('button, [role="listbox"], [role="menu"], .bada-wp-root, .bada-rf-root')) continue;
      place(p, t);
    }
  }

  (globalThis.BADA_HOOKS ??= []).push(update);
})();
