/* Better ADA — weapon points at the end of the draft (ADA 5 rules: "Weapon points").
 *
 * On ADA's end-of-draft screen each player has 8 picks in two rows (team 1 = first 4, team 2 =
 * last 4, reordered by drag & drop). An "Оружие" button (next to ADA's "Replay") opens a panel where each character gets a weapon
 * (filtered by the character's weapon type) and a refinement R1–R5; points come from the ADA 5
 * weapon points sheet (src/weapons-data.js, columns R1..R5 of "Configuration armes"). Totals per team
 * and per player are checked against the match limit (a number >= 16 or ∞, chosen by the player with
 * the lowest box score). Choices are saved per draft in storage.local. Nothing is sent anywhere.
 *
 * Runs from content.js's apply() through globalThis.BADA_HOOKS (no extra MutationObserver).
 */
(() => {
  const ext = globalThis.browser ?? globalThis.chrome;
  const API = 'https://api.aspig.gg';
  const DRIP_RE = /\/assets\/genshin\/characters\/([^/]+)\/drip\.png/;
  const TYPE_RU = { Sword: 'меч', Claymore: 'двуручник', Polearm: 'копьё', Bow: 'лук', Catalyst: 'катализатор' };
  const CAT_ORDER = ['5★ DPS', '5★ Support', '5★ Permanent', '4★ DPS', '4★ BP', 'Custom', '4★ Support', 'Gratuite'];

  const byName = new Map(BADA_WEAPONS.map((w) => [w.en, w]));
  let charTypes = null; // character name -> weapon type (from ADA's /genshin/characters)
  let charTypesLoading = false;

  const ui = { root: null, open: false, key: '', data: null, signature: '' };

  // ---------- data ----------
  function loadCharTypes() {
    if (charTypes || charTypesLoading) return;
    charTypesLoading = true;
    const pageFetch = globalThis.content?.fetch ?? globalThis.fetch.bind(globalThis);
    pageFetch(`${API}/genshin/characters`, { credentials: 'include' })
      .then((r) => r.json())
      .then((list) => {
        charTypes = new Map(list.map((c) => [c.name, c.weaponType]));
        ui.signature = '';
        refresh();
      })
      .catch(() => (charTypesLoading = false));
  }

  // The two pick rows of the end screen, in order: [[names of P1], [names of P2]].
  function readEndScreen() {
    const rows = new Map();
    for (const img of document.querySelectorAll('img[src*="/drip.png"]')) {
      const m = img.src.match(DRIP_RE);
      // img -> card (motion.div) -> the player's row
      const row = img.parentElement?.parentElement ?? null;
      if (!m || !row) continue;
      if (!rows.has(row)) rows.set(row, []);
      rows.get(row).push(img.title || decodeURIComponent(m[1]));
    }
    const lists = [...rows.values()].filter((l) => l.length >= 2);
    return lists.length >= 2 ? lists.slice(0, 2) : null;
  }

  function draftKey(teams) {
    return 'weapons:' + teams.map((t) => [...t].sort().join(',')).join('|');
  }

  function pointsOf(slot) {
    const w = byName.get(slot?.weapon);
    const r = Math.min(Math.max(parseInt(slot?.ref, 10) || 1, 1), 5);
    return w ? w.pts[r - 1] : 0;
  }

  function save() {
    if (ui.key && ui.data) ext.storage.local.set({ [ui.key]: ui.data });
  }

  function fmt(n) {
    return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
  }

  // ---------- UI ----------
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  // ADA's "Replay"/"Rejouer" button: our end-screen buttons sit just before it, in this order:
  // Оружие, Судья, Итог драфта.
  function replayButton() {
    for (const b of document.querySelectorAll('button')) if (/^(Rejouer|Replay)$/.test(b.textContent.trim())) return b;
    return null;
  }

  function ensureTab(show) {
    if (!show) {
      ui.root?.remove();
      ui.root = null;
      ui.open = false;
      setPanelFlag('wp', false);
      ui.signature = '';
      ui.tab?.remove();
      ui.tab = null;
      return false;
    }
    if (!ui.root?.isConnected) {
      const root = el('div', 'bada-wp-root');
      root.append(el('aside', 'bada-wp-panel'));
      document.body.appendChild(root);
      ui.root = root;
    }
    if (!ui.tab) {
      const tab = el('button', 'bada-endbtn bada-wp-btn', 'Оружие');
      tab.type = 'button';
      tab.addEventListener('click', () => {
        ui.open = !ui.open;
        if (ui.open) document.dispatchEvent(new CustomEvent('bada-panel', { detail: 'wp' }));
        ui.signature = '';
        refresh();
      });
      ui.tab = tab;
    }
    const replay = replayButton();
    if (replay) {
      const anchor = replay.parentElement.querySelector(':scope > .bada-rf-btn, :scope > .bada-summary') ?? replay;
      if (ui.tab.nextElementSibling !== anchor) anchor.before(ui.tab);
    } else ui.tab.remove();
    return true;
  }


  function weaponSelect(type, value, onChange) {
    const select = el('select', 'bada-wp-weapon');
    select.append(new Option('— оружие —', ''));
    const groups = new Map();
    for (const w of BADA_WEAPONS) {
      if (type && w.type !== type) continue;
      if (!groups.has(w.cat)) groups.set(w.cat, []);
      groups.get(w.cat).push(w);
    }
    const cats = [...groups.keys()].sort((a, b) => (CAT_ORDER.indexOf(a) + 99) % 99 - (CAT_ORDER.indexOf(b) + 99) % 99);
    for (const cat of cats) {
      const list = groups.get(cat);
      const og = document.createElement('optgroup');
      og.label = `${cat} · ${list[0].pts.map(fmt).join(' / ')}`;
      for (const w of list) {
        const label = w.fr && w.fr !== w.en ? `${w.en} — ${w.fr}` : w.en;
        og.append(new Option(w.reserved ? `${label} (саппорт: ${w.reserved})` : label, w.en));
      }
      select.append(og);
    }
    select.value = value && byName.has(value) ? value : '';
    select.addEventListener('change', () => onChange(select.value));
    return select;
  }

  function refSelect(value, onChange) {
    const select = el('select', 'bada-wp-ref');
    for (let r = 1; r <= 5; r++) select.append(new Option(`R${r}`, String(r)));
    select.value = String(value || 1);
    select.addEventListener('change', () => onChange(Number(select.value)));
    return select;
  }

  function limitValue() {
    const v = ui.data?.limit;
    return v === 'inf' ? Infinity : Number(v) || null;
  }

  // Players' pseudos from the end screen's avatars (player 1 first), like the referee sheet.
  function playerName(p) {
    const names = [];
    for (const img of document.querySelectorAll('img.MuiAvatar-img')) {
      const text = img.closest('.MuiAvatar-root')?.parentElement?.textContent.trim();
      if (text && !names.includes(text)) names.push(text);
      if (names.length === 2) break;
    }
    return names.length === 2 ? names[p] : `Игрок ${p + 1}`;
  }

  function summaryText(teams) {
    const limit = limitValue();
    const lines = [`Очки оружия ADA 5 — лимит ${limit === Infinity ? '∞' : limit ?? '?'}`];
    teams.forEach((picks, p) => {
      const slots = ui.data.players[p];
      const total = picks.reduce((n, name) => n + pointsOf(slots[name]), 0);
      lines.push('', `${playerName(p)}: ${fmt(total)}${limit && limit !== Infinity ? ` / ${limit}${total > limit ? ' — ПРЕВЫШЕНИЕ' : ' — OK'}` : ''}`);
      picks.forEach((name, i) => {
        const s = slots[name];
        const w = s?.weapon ? `${s.weapon} R${s.ref || 1} — ${fmt(pointsOf(s))}` : '—';
        lines.push(`${i < 4 ? 'T1' : 'T2'} ${name}: ${w}`);
      });
    });
    return lines.join('\n');
  }

  // Totals, team totals, points and warnings are updated in place (no rebuild): focus and Tab order
  // survive while filling the 8 rows.
  function updateTotals(teams) {
    const refs = ui.refs;
    if (!refs) return;
    const limit = limitValue();
    refs.limitWarn.hidden = !(limit !== null && limit !== Infinity && limit < 16);
    teams.forEach((picks, p) => {
      const slots = ui.data.players[p] ?? {};
      const r = refs.players[p];
      const total = picks.reduce((n, name) => n + pointsOf(slots[name]), 0);
      const over = limit !== null && limit !== Infinity && total > limit;
      r.total.textContent = `${fmt(total)}${limit === null ? '' : limit === Infinity ? ' / ∞' : ` / ${limit}`}`;
      r.total.classList.toggle('bada-wp-over', over);
      r.total.classList.toggle('bada-wp-ok', !over && limit !== null);
      r.warn.textContent = over ? `превышение на ${fmt(total - limit)}` : '';
      r.teams.forEach((t) => {
        t.label.textContent = `Команда ${t.index + 1} · ${fmt(t.names.reduce((n, name) => n + pointsOf(slots[name]), 0))}`;
      });
      for (const [name, el] of r.pts) el.textContent = slots[name]?.weapon ? fmt(pointsOf(slots[name])) : '–';
    });
  }

  function render(teams) {
    const panel = ui.root.querySelector('.bada-wp-panel');
    const scroll = panel.querySelector('.bada-wp-body')?.scrollTop ?? 0;
    panel.replaceChildren();
    const refs = { players: [], limitWarn: null };

    const head = el('div', 'bada-wp-head');
    head.append(el('div', 'bada-wp-title', 'Очки оружия'));
    const close = el('button', 'bada-wp-close', '×');
    close.type = 'button';
    close.addEventListener('click', () => {
      ui.open = false;
      refresh();
    });
    head.append(close);
    panel.append(head);

    // Limit (shared by both players).
    const limitRow = el('div', 'bada-wp-limit');
    limitRow.append(el('span', '', 'Лимит матча'));
    const limitInput = el('input', 'bada-wp-limit-input');
    limitInput.type = 'number';
    limitInput.min = '16';
    limitInput.step = '0.5';
    limitInput.placeholder = '≥ 16';
    limitInput.value = ui.data.limit && ui.data.limit !== 'inf' ? ui.data.limit : '';
    limitInput.disabled = ui.data.limit === 'inf';
    const infLabel = el('label', 'bada-wp-inf');
    const inf = el('input');
    inf.type = 'checkbox';
    inf.checked = ui.data.limit === 'inf';
    infLabel.append(inf, document.createTextNode(' ∞'));
    const onLimit = () => {
      ui.data.limit = limitInput.value;
      save();
      updateTotals(teams);
    };
    limitInput.addEventListener('input', onLimit);
    limitInput.addEventListener('change', onLimit);
    inf.addEventListener('change', () => {
      ui.data.limit = inf.checked ? 'inf' : limitInput.value;
      limitInput.disabled = inf.checked;
      save();
      updateTotals(teams);
    });
    refs.limitWarn = el('span', 'bada-wp-warn', 'по регламенту не меньше 16');
    limitRow.append(limitInput, infLabel, refs.limitWarn);
    panel.append(limitRow);

    const body = el('div', 'bada-wp-body');
    teams.forEach((picks, p) => {
      const slots = (ui.data.players[p] ??= {});
      const pref = { total: null, warn: null, teams: [], pts: new Map() };
      const section = el('section', `bada-wp-player bada-wp-p${p + 1}`);
      const head2 = el('div', 'bada-wp-phead');
      head2.append(el('span', 'bada-wp-pname', playerName(p)));
      pref.total = el('span', 'bada-wp-total');
      pref.warn = el('span', 'bada-wp-warn');
      head2.append(pref.total, pref.warn);
      section.append(head2);

      [picks.slice(0, 4), picks.slice(4)].forEach((team, t) => {
        if (!team.length) return;
        const label = el('div', 'bada-wp-team');
        pref.teams.push({ label, names: team, index: t });
        section.append(label);
        for (const name of team) {
          const slot = (slots[name] ??= { weapon: '', ref: 1 });
          const type = charTypes?.get(name) ?? null;
          const row = el('div', 'bada-wp-row');
          const img = el('img', 'bada-wp-face');
          img.src = `${API}/assets/genshin/characters/${encodeURIComponent(name)}/thumb.png`;
          img.alt = '';
          img.loading = 'lazy';
          const who = el('div', 'bada-wp-who');
          who.append(el('div', 'bada-wp-name', name), el('div', 'bada-wp-type', type ? TYPE_RU[type] ?? type : ''));
          const pts = el('div', 'bada-wp-pts');
          pref.pts.set(name, pts);
          const onChange = () => {
            save();
            updateTotals(teams);
          };
          row.append(
            img,
            who,
            weaponSelect(type, slot.weapon, (v) => {
              slot.weapon = v;
              onChange();
            }),
            refSelect(slot.ref, (v) => {
              slot.ref = v;
              onChange();
            }),
            pts
          );
          section.append(row);
        }
      });
      refs.players[p] = pref;
      body.append(section);
    });
    panel.append(body);
    body.scrollTop = scroll;

    const foot = el('div', 'bada-wp-foot');
    const copy = el('button', 'bada-wp-copy', 'Скопировать для Discord');
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(summaryText(teams));
        copy.textContent = 'Скопировано ✓';
      } catch {
        copy.textContent = 'Не удалось скопировать';
      }
      setTimeout(() => (copy.textContent = 'Скопировать для Discord'), 1500);
    });
    const reset = el('button', 'bada-wp-reset', 'Очистить');
    reset.type = 'button';
    reset.addEventListener('click', () => {
      ui.data = { limit: ui.data.limit, players: [{}, {}] };
      save();
      ui.signature = '';
      refresh();
    });
    foot.append(copy, reset);
    panel.append(foot);
    ui.refs = refs;
    updateTotals(teams);
  }

  // ---------- main ----------
  let pendingLoad = '';

  // Only one side panel open at a time (Оружие / Судья): opening another closes this one, and
  // <html data-bada-panel> lets CSS move the other tabs to the open panel's edge.
  function setPanelFlag(id, open) {
    const html = document.documentElement;
    if (open) {
      if (html.dataset.badaPanel !== id) html.dataset.badaPanel = id;
    } else if (html.dataset.badaPanel === id) delete html.dataset.badaPanel;
  }
  document.addEventListener('bada-panel', (e) => {
    if (e.detail === 'wp' || !ui.open) return;
    ui.open = false;
    refresh();
  });

  function refresh() {
    const teams = location.pathname.startsWith('/draft') ? readEndScreen() : null;
    if (!ensureTab(!!teams)) return;
    ui.root.classList.toggle('bada-wp-open', ui.open);
    ui.tab?.classList.toggle('bada-on', ui.open);
    setPanelFlag('wp', ui.open);
    if (!ui.open) return;
    loadCharTypes();

    const key = draftKey(teams);
    if (key !== ui.key) {
      ui.key = key;
      ui.data = null;
      ui.signature = '';
      if (pendingLoad !== key) {
        pendingLoad = key;
        ext.storage.local.get(key).then((r) => {
          if (ui.key !== key) return;
          ui.data = r[key] ?? { limit: '', players: [{}, {}] };
          ui.signature = '';
          refresh();
        });
      }
      return;
    }
    if (!ui.data) return;
    // Rebuild only when the picks or their order change (or weapon types arrive); edits update in place.
    const signature = JSON.stringify([teams, !!charTypes]);
    if (signature === ui.signature) return;
    ui.signature = signature;
    render(teams);
  }

  (globalThis.BADA_HOOKS ??= []).push(refresh);
})();
