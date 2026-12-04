/* Better ADA — "draft summary" on ADA's end-of-draft screen.
 *
 * A button next to ADA's "Rejouer" copies a plain-text summary for Discord: players, sheet, balancing
 * and joker bans, draft bans, and both teams in their current order (team 1 = first 4 picks) with
 * constellation, level and sheet cost (c<constellation> + lvl95/lvl100, like the box page).
 * The draft itself comes from ws-fix.js (page context), which follows the server's "update-draft" and
 * "picks-order-pN" events and publishes them on <html data-bada-draft>. Nothing is sent anywhere.
 *
 * Runs from content.js's update pass through globalThis.BADA_HOOKS (no extra MutationObserver).
 */
(() => {
  const API = 'https://api.aspig.gg';
  const pageFetch = globalThis.content?.fetch ?? globalThis.fetch.bind(globalThis);
  let sheetRows = null; // name -> sheet row (active sheet)
  let sheetLoading = false;

  function loadSheet() {
    if (sheetRows || sheetLoading) return;
    sheetLoading = true;
    pageFetch(`${API}/sheets?available=true`, { credentials: 'include' })
      .then((r) => r.json())
      .then((list) => (Array.isArray(list) && list[0] ? pageFetch(`${API}/sheet/${list[0].id}`, { credentials: 'include' }) : null))
      .then((r) => r?.json())
      .then((sheet) => {
        if (sheet) sheetRows = new Map((sheet.characters ?? []).map((row) => [row.character?.name, row]));
      })
      .catch(() => {})
      .finally(() => (sheetLoading = false));
  }

  function cost(name, c, l) {
    if (!sheetRows || c === undefined || c === null) return null;
    const row = sheetRows.get(name);
    if (!row) return 0;
    let x = row[`c${c}`] ?? 0;
    if (l === 95) x += row.lvl95 ?? 0;
    if (l === 100) x += row.lvl100 ?? 0;
    return x;
  }

  function summaryText() {
    let d;
    try {
      d = JSON.parse(document.documentElement.dataset.badaDraft || 'null');
    } catch {
      d = null;
    }
    if (!d) return null;
    const name = (n) => d.names?.[n] || `Player ${n}`;
    const list = (a) => (a?.length ? a.join(', ') : '—');
    const lines = [`ADA draft — ${name(1)} vs ${name(2)}${d.sheet ? ` (${d.sheet})` : ''}`];
    for (const n of [1, 2]) {
      if (d.balancing?.[n]?.length) lines.push(`Balancing bans (${name(n)}): ${list(d.balancing[n])}`);
      if (d.joker?.[n]?.length) lines.push(`Joker bans (${name(n)}): ${list(d.joker[n])}`);
    }
    lines.push(`Bans: ${name(1)}: ${list(d.bans?.[1])} | ${name(2)}: ${list(d.bans?.[2])}`);
    for (const n of [1, 2]) {
      const picks = d.picks?.[n] ?? [];
      lines.push('', `${name(n)}`);
      [picks.slice(0, 4), picks.slice(4)].forEach((team, t) => {
        if (!team.length) return;
        const costs = team.map((p) => cost(p.name, p.c, p.l));
        const known = costs.every((c) => c !== null);
        const total = known ? costs.reduce((a, b) => a + b, 0) : null;
        const chars = team.map((p, i) => {
          const parts = [p.c !== undefined && p.c !== null ? `C${p.c}` : '', p.l && p.l > 90 ? `lv${p.l}` : ''].filter(Boolean).join(' ');
          return `${p.name}${parts ? ` ${parts}` : ''}${costs[i] !== null ? ` (${costs[i]})` : ''}`;
        });
        lines.push(`Team ${t + 1}${total !== null ? ` — cost ${total}` : ''}: ${chars.join(', ')}`);
      });
    }
    return lines.join('\n');
  }

  function update() {
    const onEnd =
      location.pathname.startsWith('/draft') && document.querySelectorAll('img[src*="/drip.png"]').length >= 2;
    let btn = document.querySelector('.bada-summary');
    if (!onEnd) {
      btn?.remove();
      return;
    }
    loadSheet();
    const replay = [...document.querySelectorAll('button')].find((b) => /^(Rejouer|Replay)$/.test(b.textContent.trim()));
    if (!replay) return;
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bada-summary';
      btn.textContent = 'Итог драфта';
      btn.title = 'Скопировать итог драфта (баны, команды, созвездия, косты) для Discord';
      btn.addEventListener('click', async () => {
        const text = summaryText();
        try {
          if (!text) throw new Error('no draft data');
          await navigator.clipboard.writeText(text);
          btn.textContent = 'Скопировано ✓';
        } catch {
          btn.textContent = 'Нет данных драфта';
        }
        setTimeout(() => (btn.textContent = 'Итог драфта'), 1600);
      });
    }
    if (btn.nextElementSibling !== replay) replay.before(btn);
  }

  (globalThis.BADA_HOOKS ??= []).push(update);
})();
