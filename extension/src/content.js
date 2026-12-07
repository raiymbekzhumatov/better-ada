/* Better ADA — box page enhancements for ada.aspig.gg/box.
 *
 * Costs come from ADA's own balancing sheets (api.aspig.gg/sheet/:id), using the
 * sheet picked in the box page's dropdown (or the first active sheet on "Ma box").
 *  - order: cost (desc) → rarity (desc) → element → name; no cost counts as -1
 *  - base = c<constellation> + lvl95 (level 95) / lvl100 (level 100)
 *  - synergy: when both characters are in the box (and not marked unavailable) at or above their
 *    constellation thresholds, the box score gets valueA + valueB (same as ADA's /box/score)
 *  - card cost = base + every active synergy it's part of = what toggling it changes in the score
 *  - cost label under every owned card
 */
(() => {
  const ext = globalThis.browser ?? globalThis.chrome;
  const API = 'https://api.aspig.gg';
  // Firefox: content.fetch runs as the page (cookies + page CORS); Chrome's fetch already does.
  const pageFetch = globalThis.content?.fetch ?? globalThis.fetch.bind(globalThis);

  const ELEMENT_RANK = { Pyro: 7, Hydro: 6, Geo: 5, Electro: 4, Dendro: 3, Cryo: 2, Anemo: 1 };

  let settings = { ...BADA_DEFAULTS };
  let adaChars = new Map(); // name -> { rarity, element }
  let sheets = []; // [{ id, name }]
  const sheetCache = new Map(); // id -> Promise<{ rows: Map<name, row>, synergies: [] }>
  let activeSheetId = null;
  let activeSheet = null; // { rows, synergies } | null
  let scheduled = false;

  async function getJson(path) {
    const res = await pageFetch(API + path, { credentials: 'include' });
    if (!res.ok) throw new Error(`${res.status} ${path}`);
    return res.json();
  }

  function loadSheet(id) {
    if (!sheetCache.has(id)) {
      sheetCache.set(
        id,
        getJson(`/sheet/${id}`).then((s) => ({
          name: String(s.name ?? ''),
          rows: new Map((s.characters ?? []).map((row) => [row.character?.name, row])),
          synergies: (s.synergies ?? []).filter((x) => x.available !== false && x.characterA && x.characterB),
        }))
      );
    }
    return sheetCache.get(id);
  }

  // Which sheet the page's dropdown shows; falls back to the first active sheet ("Ma box").
  function pickSheetId() {
    const byName = new Map(sheets.map((s) => [s.name.trim(), s.id]));
    for (const el of document.querySelectorAll('.MuiSelect-select')) {
      if (el.closest('.bada-grid')) continue;
      const id = byName.get(el.textContent.trim());
      if (id !== undefined) return id;
    }
    return sheets[0]?.id ?? null;
  }

  function syncSheet() {
    const id = pickSheetId();
    if (id === activeSheetId) return;
    activeSheetId = id;
    activeSheet = null;
    if (id === null) return;
    loadSheet(id)
      .then((map) => {
        if (activeSheetId === id) {
          activeSheet = map;
          schedule();
        }
      })
      .catch((e) => console.warn('[Better ADA] sheet:', e));
  }

  function costOf(name, constellation, level) {
    if (!activeSheet || constellation === undefined) return undefined;
    const row = activeSheet.rows.get(name);
    if (!row) return 0; // ADA stores only non-zero rows
    let cost = row[`c${constellation}`] ?? 0;
    if (level === 95) cost += row.lvl95 ?? 0;
    if (level === 100) cost += row.lvl100 ?? 0;
    return cost;
  }

  // Card images: ADA renders .../<name>/profile.png (splash art); we may swap it for
  // .../<name>/thumb.png (ADA's own square portrait, also used on its balancing page).
  const CARD_IMG_RE = /\/assets\/genshin\/characters\/([^/]+)\/(profile|thumb)\.png/;
  const isProfileImg = (img) => CARD_IMG_RE.test(img.src) && !img.closest('.bada-syn-root');

  function updatePortrait(img) {
    const [, , kind] = img.src.match(CARD_IMG_RE) ?? [];
    const want = settings.portraits ? 'thumb' : 'profile';
    if (kind && kind !== want) img.src = img.src.replace(`/${kind}.png`, `/${want}.png`);
  }

  // ---------- cheap reads (performance) ----------
  // Computed styles are only read when an element's class or inline style changed since last time:
  // ADA's styles come from class names (emotion), so the same classes mean the same computed values.
  const styleCache = new WeakMap(); // element -> { key, value }
  function cachedStyle(el, prop, pseudo) {
    const key = `${el.getAttribute('class') ?? ''}|${el.getAttribute('style') ?? ''}|${prop}|${pseudo ?? ''}`;
    const hit = styleCache.get(el);
    if (hit && hit.key === key) return hit.value;
    const value = getComputedStyle(el, pseudo)[prop];
    styleCache.set(el, { key, value });
    return value;
  }

  const gridCache = new WeakMap(); // img -> grid item (the grid's direct child holding it)
  function gridItemOf(img) {
    const hit = gridCache.get(img);
    if (hit && hit.isConnected && hit.contains(img) && hit.parentElement) {
      const parent = hit.parentElement;
      if (parent.matches('.bada-grid, .bada-pgrid') || cachedStyle(parent, 'display') === 'grid') return hit;
    }
    let el = img;
    while (el.parentElement && el.parentElement !== document.body) {
      if (cachedStyle(el.parentElement, 'display') === 'grid') {
        gridCache.set(img, el);
        return el;
      }
      el = el.parentElement;
    }
    return null;
  }

  function readCard(item, img) {
    const name = img.title || decodeURIComponent(img.src.match(CARD_IMG_RE)?.[1] ?? '');
    const owned = !/grayscale/.test(cachedStyle(img, 'filter'));
    let constellation;
    if (owned) {
      const selected = item.querySelectorAll('.MuiToggleButton-root.Mui-selected').length;
      constellation = Math.max(0, selected - 1);
    }
    const level = parseInt(item.querySelector('.MuiSelect-select')?.textContent ?? '', 10) || 90;
    // Red "do not disturb" mark = excluded from the selected sheet's box.
    const unavailable = !!item.querySelector('svg[data-testid="DoNotDisturbIcon"]');
    return { name, owned, constellation, level, unavailable };
  }

  // Adds to each card's cost the synergies it takes part in. A card's own "unavailable" mark is
  // ignored for its label (so it shows what re-enabling it adds); partners must be available.
  function addSynergies(cards) {
    if (!activeSheet) return;
    const byName = new Map(cards.map((c) => [c.name, c]));
    const meets = (c, side) => c?.owned && c.constellation >= (side.constellationThreshold ?? 0);
    for (const s of activeSheet.synergies) {
      const a = byName.get(s.characterA.name);
      const b = byName.get(s.characterB.name);
      if (!meets(a, s.characterA) || !meets(b, s.characterB)) continue;
      const bonus = (s.characterA.value ?? 0) + (s.characterB.value ?? 0);
      if (!bonus) continue;
      if (!b.unavailable) a.synergy += bonus;
      if (!a.unavailable) b.synergy += bonus;
    }
    for (const c of cards) if (c.cost !== undefined) c.cost += c.synergy;
  }

  // Box score as ADA's server computes it (/box/score): base cost of every character in the box (not
  // marked unavailable) + each active synergy once (valueA + valueB). Card costs include synergies for
  // both partners, so summing cards would count them twice.
  function boxScore(cards) {
    if (!activeSheet) return null;
    let base = 0;
    for (const c of cards) if (c.owned && !c.unavailable && c.cost !== undefined) base += c.cost - c.synergy;
    const byName = new Map(cards.map((c) => [c.name, c]));
    const active = (c, side) => c?.owned && !c.unavailable && c.constellation >= (side.constellationThreshold ?? 0);
    let syn = 0;
    for (const s of activeSheet.synergies) {
      if (active(byName.get(s.characterA.name), s.characterA) && active(byName.get(s.characterB.name), s.characterB))
        syn += (s.characterA.value ?? 0) + (s.characterB.value ?? 0);
    }
    return { base, syn, total: base + syn };
  }

  // Live box score next to ADA's sheet dropdown in "Ma box" (ADA only shows a score with a sheet selected).
  function updateBoxScore(cards) {
    let chip = document.querySelector('.bada-score');
    const editing = cards.length > 0 && cards[0].item.querySelector('.MuiToggleButton-root')?.disabled === false;
    const score = editing ? boxScore(cards) : null;
    const select = [...document.querySelectorAll('.MuiSelect-select')].find((e) => !e.closest('.bada-grid'));
    const anchor = select?.closest('.MuiInputBase-root');
    if (!score || !anchor) {
      chip?.remove();
      return;
    }
    if (!chip) {
      chip = document.createElement('div');
      chip.className = 'bada-score';
    }
    const text = BADA_T('boxScore', score.total);
    if (chip.textContent !== text) chip.textContent = text;
    const title = BADA_T('boxScoreTitle', activeSheet?.name, score.base, score.syn);
    if (chip.title !== title) chip.title = title;
    if (chip.previousElementSibling !== anchor) anchor.after(chip);
  }

  function setClass(el, cls, on) {
    if (el && el.classList.contains(cls) !== on) el.classList.toggle(cls, on);
  }

  // Under each card, like abyss.darte.gg: a "C1 | 90" pill and a cost pill.
  //  - C1 is our own <select>; picking a value clicks ADA's matching (hidden) C0–C6 toggle, so
  //    React state, saving and the box score work exactly as before.
  //  - 90 is ADA's own level select, moved by CSS onto the right half of the pill.
  function updateMeta(c) {
    let meta = c.item.querySelector(':scope > .bada-meta');
    if (!meta) {
      meta = document.createElement('div');
      meta.className = 'bada-meta';

      const params = document.createElement('div');
      params.className = 'bada-params';
      const select = document.createElement('select');
      select.className = 'bada-cons';
      select.title = BADA_T('constellation');
      for (let i = 0; i <= 6; i++) select.append(new Option(`C${i}`, String(i)));
      select.addEventListener('change', () => {
        const item = select.closest('.bada-grid > *');
        const target = [...item.querySelectorAll('.MuiToggleButton-root')].find((b) => b.textContent.trim() === select.value);
        // ADA removes the character when its current constellation is clicked again, so only click a different one.
        if (target && Number(select.value) !== currentConstellation(item)) target.click();
      });
      params.append(select, document.createElement('i'), Object.assign(document.createElement('span'), { className: 'bada-level-slot' }));

      const cost = document.createElement('div');
      cost.className = 'bada-cost';
      meta.append(params, cost);
      c.item.appendChild(meta);
    }

    const params = meta.querySelector('.bada-params');
    const select = meta.querySelector('.bada-cons');
    setClass(params, 'bada-hidden', !c.owned);
    if (c.owned) {
      const value = String(c.constellation);
      if (select.value !== value) select.value = value;
      const toggles = [...c.item.querySelectorAll('.MuiToggleButton-root')];
      const disabled = toggles.length > 0 && toggles.every((b) => b.disabled);
      if (select.disabled !== disabled) select.disabled = disabled;
    }

    const costEl = meta.querySelector('.bada-cost');
    const showCost = settings.costLabel && c.cost !== undefined;
    setClass(costEl, 'bada-hidden', !showCost);
    // Characters not in the box get no pills at all, so their rows stay compact.
    setClass(meta, 'bada-empty', !c.owned && !showCost);
    if (showCost) {
      // "55" or "55 +5" (character cost + synergies); the total is in the tooltip.
      const main = String(c.cost - c.synergy);
      const sub = c.synergy ? `+${c.synergy}` : '';
      if (costEl.textContent !== main + sub) {
        const parts = [main];
        if (sub) parts.push(Object.assign(document.createElement('span'), { className: 'bada-cost-sub', textContent: sub }));
        costEl.replaceChildren(...parts);
      }
      const title = c.synergy ? BADA_T('costWithSyn', c.cost, main, c.synergy) : BADA_T('cost', c.cost);
      if (costEl.title !== title) costEl.title = title;
    }
  }

  function currentConstellation(item) {
    return Math.max(0, item.querySelectorAll('.MuiToggleButton-root.Mui-selected').length - 1);
  }

  // ---------- Synergies tab ----------
  // A button on the right edge of /box opens a panel listing the selected sheet's synergies,
  // with each one's state in the current (unsaved) box.

  const syn = { root: null, open: false, filter: 'all', signature: '' };
  const IMG_BASE = `${API}/assets/genshin/characters/`;

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  function ensureSynergyTab(show) {
    if (!show) {
      syn.root?.remove();
      syn.root = null;
      syn.signature = '';
      return false;
    }
    if (syn.root?.isConnected) return true;
    const root = el('div', 'bada-syn-root');
    const tab = el('button', 'bada-syn-tab', BADA_T('synTab'));
    tab.type = 'button';
    tab.addEventListener('click', () => {
      syn.open = !syn.open;
      syn.signature = '';
      schedule();
    });
    const panel = el('aside', 'bada-syn-panel');
    root.append(tab, panel);
    document.body.appendChild(root);
    syn.root = root;
    syn.signature = '';
    return true;
  }

  // State of one synergy in the box: { active, reason }.
  function synergyState(s, byName) {
    const reasons = [];
    for (const side of [s.characterA, s.characterB]) {
      const c = byName.get(side.name);
      const need = side.constellationThreshold ?? 0;
      if (!c?.owned) reasons.push(BADA_T('synMissing', side.name));
      else if (c.constellation < need) reasons.push(BADA_T('synNeed', side.name, need, c.constellation));
      else if (c.unavailable) reasons.push(BADA_T('synOff', side.name));
    }
    return { active: reasons.length === 0, reason: reasons.join(', ') };
  }

  function renderSynergyPanel(cards) {
    if (!ensureSynergyTab(true)) return;
    syn.root.classList.toggle('bada-syn-open', syn.open);
    const panel = syn.root.querySelector('.bada-syn-panel');
    if (!syn.open) return;

    const byName = new Map(cards.map((c) => [c.name, c]));
    const list = (activeSheet?.synergies ?? []).map((s) => ({
      s,
      bonus: (s.characterA.value ?? 0) + (s.characterB.value ?? 0),
      mine: !!(byName.get(s.characterA.name)?.owned || byName.get(s.characterB.name)?.owned),
      ...synergyState(s, byName),
    }));
    const shown = list
      .filter((x) => syn.filter === 'all' || (syn.filter === 'active' ? x.active : x.mine))
      .sort((a, b) => b.active - a.active || b.bonus - a.bonus || a.s.characterA.name.localeCompare(b.s.characterA.name));
    const activeSum = list.filter((x) => x.active).reduce((n, x) => n + x.bonus, 0);

    // Re-render only when something visible changed (keeps the observer quiet and scroll intact).
    const signature = JSON.stringify([activeSheetId, syn.filter, shown.map((x) => [x.s.id, x.active, x.reason])]);
    if (signature === syn.signature) return;
    syn.signature = signature;

    const scroll = panel.querySelector('.bada-syn-list')?.scrollTop ?? 0;
    panel.replaceChildren();

    const head = el('div', 'bada-syn-head');
    head.append(el('div', 'bada-syn-title', BADA_T('synTab')));
    const close = el('button', 'bada-syn-close', '×');
    close.type = 'button';
    close.title = BADA_T('close');
    close.addEventListener('click', () => {
      syn.open = false;
      syn.signature = '';
      schedule();
    });
    head.append(close);
    panel.append(head);

    if (!activeSheet) {
      panel.append(el('div', 'bada-syn-empty', BADA_T('synLoading')));
      return;
    }

    const activeCount = list.filter((x) => x.active).length;
    panel.append(
      el('div', 'bada-syn-sub', BADA_T('synSub', activeSheet.name, activeCount, list.length, activeSum))
    );

    const filters = el('div', 'bada-syn-filters');
    for (const [value, label] of [
      ['all', BADA_T('synAll')],
      ['mine', BADA_T('synMine')],
      ['active', BADA_T('synActiveFilter')],
    ]) {
      const b = el('button', 'bada-syn-filter' + (syn.filter === value ? ' bada-on' : ''), label);
      b.type = 'button';
      b.addEventListener('click', () => {
        syn.filter = value;
        syn.signature = '';
        schedule();
      });
      filters.append(b);
    }
    panel.append(filters);

    const ul = el('div', 'bada-syn-list');
    if (!shown.length) ul.append(el('div', 'bada-syn-empty', BADA_T('synNothing')));
    for (const x of shown) {
      const row = el('div', 'bada-syn-row' + (x.active ? ' bada-active' : ''));
      const pair = el('div', 'bada-syn-pair');
      [x.s.characterA, x.s.characterB].forEach((side, i) => {
        if (i) pair.append(el('span', 'bada-syn-plus', '+'));
        const who = el('div', 'bada-syn-char');
        const c = byName.get(side.name);
        if (!c?.owned) who.classList.add('bada-missing');
        const img = el('img');
        img.src = `${IMG_BASE}${encodeURIComponent(side.name)}/thumb.png`;
        img.alt = '';
        img.loading = 'lazy';
        const meta = el('div', 'bada-syn-meta');
        meta.append(el('div', 'bada-syn-name', side.name));
        const need = side.constellationThreshold ?? 0;
        meta.append(el('div', 'bada-syn-detail', `${need ? `C${need}+` : BADA_T('synAnyC')} · +${side.value ?? 0}`));
        who.append(img, meta);
        pair.append(who);
      });
      row.append(pair);
      const right = el('div', 'bada-syn-right');
      right.append(el('div', 'bada-syn-bonus', `+${x.bonus}`));
      right.append(el('div', 'bada-syn-state', x.active ? BADA_T('synIsActive') : BADA_T('synNotActive')));
      row.append(right);
      if (!x.active) row.append(el('div', 'bada-syn-reason', x.reason));
      ul.append(row);
    }
    panel.append(ul);
    ul.scrollTop = scroll;
  }

  // Card width in px (default 80, the abyss.darte.gg card size); the CSS sizes cards from it.
  function applyCardSize() {
    const root = document.documentElement;
    const px = `${Number(settings.cardSize) || BADA_DEFAULTS.cardSize}px`;
    if (root.style.getPropertyValue('--bada-card') !== px) root.style.setProperty('--bada-card', px);
  }

  // ---------- Waiting room: the ban picker grid ----------
  // ADA's picker card: motion.div > button > Stack > [P1 badge][P2 badge] img(profile.png).
  // Badges are told apart by ADA's player colours (blue = player 1, red = player 2). They show a
  // constellation, or the sheet cost when ADA's "C0 / Pts" switch is on "Pts". Constellations are
  // remembered while they're shown (the default), so both can be shown under the card.
  const P1_BADGE = 'rgb(12, 107, 159)';
  const P2_BADGE = 'rgb(167, 53, 27)';
  const roomCons = new Map(); // name -> { p1, p2 } constellations seen in this room

  // The room's sheet isn't in the page; ADA has one active sheet in practice, so use the active one.
  function syncRoomSheet() {
    const id = sheets[0]?.id ?? null;
    if (id === activeSheetId) return;
    activeSheetId = id;
    activeSheet = null;
    if (id === null) return;
    loadSheet(id)
      .then((s) => {
        if (activeSheetId === id) {
          activeSheet = s;
          schedule();
        }
      })
      .catch((e) => console.warn('[Better ADA] sheet:', e));
  }

  // ADA's "C0 / Pts" switch: the labels are CSS content on its track (::before "C0", ::after "Pts");
  // checked = costs ("Pts").
  function pickerShowsCosts() {
    for (const sw of document.querySelectorAll('.MuiSwitch-root')) {
      const track = sw.querySelector('.MuiSwitch-track');
      if (!track || cachedStyle(track, 'content', '::before') !== '"C0"') continue;
      return !!sw.querySelector('input[type="checkbox"]')?.checked;
    }
    return false;
  }

  // Sheet cost like on the box page: c<constellation> + lvl95 / lvl100.
  function sheetCost(name, constellation, level = 90) {
    if (!activeSheet || constellation === null || constellation === undefined || Number.isNaN(constellation)) return null;
    const row = activeSheet.rows.get(name);
    if (!row) return 0;
    let cost = row[`c${constellation}`] ?? 0;
    if (level === 95) cost += row.lvl95 ?? 0;
    if (level === 100) cost += row.lvl100 ?? 0;
    return cost;
  }

  // ADA's per-player badges on a draft card: the first is the constellation (or the cost in "Pts"
  // mode), a second one of the same colour is the level when it's above 90.
  function readPlayerBadges(container, skip, cls) {
    const bySide = { p1: [], p2: [] };
    for (const badge of container.children) {
      if (badge === skip || badge.tagName !== 'DIV') continue;
      setClass(badge, cls, true);
      const bg = cachedStyle(badge, 'backgroundColor');
      const side = bg === P1_BADGE ? 'p1' : bg === P2_BADGE ? 'p2' : null;
      if (side) bySide[side].push(badge.textContent.trim());
    }
    const level = (k) => parseInt(bySide[k][1], 10) || 90;
    return { first: { p1: bySide.p1[0] ?? null, p2: bySide.p2[0] ?? null }, level: { p1: level('p1'), p2: level('p2') } };
  }

  // Whose turn it is in the draft: ADA pulses the empty slot being filled ("pulse-ban" in the
  // ban row, "pulse-pick" in a pick column) on the active player's side. Both sides = both play.
  function draftStep() {
    if (!location.pathname.startsWith('/draft')) return null;
    let action = null;
    const sides = new Set();
    for (const el of document.querySelectorAll('.MuiPaper-root')) {
      const anim = cachedStyle(el, 'animationName');
      if (anim !== 'pulse-ban' && anim !== 'pulse-pick') continue;
      action = anim === 'pulse-ban' ? 'Ban' : 'Pick';
      const r = el.getBoundingClientRect();
      sides.add(r.left + r.width / 2 < innerWidth / 2 ? 'p1' : 'p2');
    }
    if (!action || sides.size !== 1) return null;
    return { action, player: [...sides][0] };
  }

  // ---------- Custom background (set on the options page) ----------
  // Stored in storage.local as { dataUrl, ratio }. Applied to #root and to any large element that
  // carries ADA's own background art (e.g. the waiting room's), keeping ADA's dark overlay on top.
  // Narrower than the screen -> fit width, repeat down; wider -> fit height, crop the sides.
  let customBg = null;
  let lastBgScan = 0;

  function applyBackground() {
    const root = document.documentElement;
    setClass(root, 'bada-has-bg', !!customBg);
    if (!customBg) return;
    const url = `url("${customBg.dataUrl}")`;
    if (root.style.getPropertyValue('--bada-bg') !== url) root.style.setProperty('--bada-bg', url);
    const screenRatio = innerWidth / innerHeight;
    const wide = screenRatio > customBg.ratio;
    const size = wide ? '100% auto' : 'auto 100%';
    const repeat = wide ? 'repeat-y' : 'no-repeat';
    if (root.style.getPropertyValue('--bada-bg-size') !== size) root.style.setProperty('--bada-bg-size', size);
    if (root.style.getPropertyValue('--bada-bg-repeat') !== repeat) root.style.setProperty('--bada-bg-repeat', repeat);

    // Find ADA's own full-page background layers (throttled: needs computed styles).
    const now = Date.now();
    if (now - lastBgScan < 1500) return;
    lastBgScan = now;
    const area = innerWidth * innerHeight;
    for (const el of document.querySelectorAll('#root, #root div')) {
      if (el.closest('.bada-pgrid, .bada-grid, .bada-syn-root')) continue;
      const bg = cachedStyle(el, 'backgroundImage');
      const isArt = /url\(/.test(bg) && !/data:/.test(bg) && !el.querySelector(':scope > img');
      if (!isArt && !el.classList.contains('bada-bg-target')) continue;
      const r = el.getBoundingClientRect();
      setClass(el, 'bada-bg-target', el.id === 'root' || (isArt && r.width * r.height >= area * 0.5) || el.classList.contains('bada-bg-target'));
    }
  }

  ext.storage.local.get('bgImage').then(({ bgImage }) => {
    customBg = bgImage ?? null;
    applyBackground();
  });
  ext.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && 'bgImage' in changes) {
      customBg = changes.bgImage.newValue ?? null;
      lastBgScan = 0;
      applyBackground();
    }
  });
  window.addEventListener('resize', () => applyBackground());

  // ---------- Waiting room: visual limits for bans (ADA 5 rules) ----------
  // ws-fix.js (page context) publishes the open picker and its limit on <html>:
  // data-bada-sel="balancing|Player 1", data-bada-max="10". Cards that can't be added any more are
  // locked (dimmed, lock, "not-allowed" cursor) and a counter sits on top of the grid.
  function updateBanLimits(cards) {
    const root = document.documentElement;
    const grid = cards[0]?.item.parentElement;
    const [kind, side] = (root.dataset.badaSel ?? '').split('|');
    const maxText = root.dataset.badaMax ?? '';
    const active = settings.rules && location.pathname.startsWith('/waitingRoom') && kind && side && maxText !== '';
    const max = active ? Number(maxText) : Infinity;
    // ADA's selection also holds the bans confirmed earlier, which it no longer shows in the grid:
    // ws-fix.js counts the real selection (data-bada-sel-count).
    const known = Number(root.dataset.badaSelCount || 0);
    const count = Math.max(cards.filter((c) => c.selected).length, Number.isFinite(known) ? known : 0);
    for (const c of cards) setClass(c.btn, 'bada-locked', active && !c.selected && count >= max);

    let chip = grid?.querySelector(':scope > .bada-limit');
    if (!active) {
      chip?.remove();
      return;
    }
    if (!chip) {
      chip = document.createElement('div');
      chip.className = 'bada-limit';
      grid.appendChild(chip);
    }
    const label = BADA_T(kind === 'joker' ? 'jokerBans' : 'balancingBans');
    const n = side === 'Player 1' ? 1 : 2;
    const text = max === 0 ? BADA_T('limitNone', label, n) : BADA_T('limitCount', label, n, count, max);
    if (chip.textContent !== text) chip.textContent = text;
    setClass(chip, 'bada-limit-none', max === 0);
    setClass(chip, 'bada-limit-full', max > 0 && count >= max);
  }

  // "Reset pre-bans": one click clears the balancing and joker bans of the side(s) this user controls.
  // ws-fix.js knows them (data-bada-reset="1,2") and does the sending + the check with the server.
  // ADA keeps a ban section's title ("Bans joker :") when the server sends an empty list (e.g. after a
  // reset); hide titles whose list is empty, so the screen shows exactly what the server holds.
  function hideEmptyBanTitles() {
    if (!location.pathname.startsWith('/waitingRoom')) return;
    for (const el of document.querySelectorAll('p, span, h6')) {
      if (!/^(Bans d'équilibrage|Bans joker|Balancing bans|Joker bans) :$/.test(el.textContent.trim())) continue;
      const list = el.nextElementSibling;
      const empty = !!list && list.children.length === 0;
      setClass(el, 'bada-hide', empty);
      if (list) setClass(list, 'bada-hide', empty);
    }
  }

  function updateResetButton() {
    if (!location.pathname.startsWith('/waitingRoom')) {
      document.querySelector('.bada-reset')?.remove();
      return;
    }
    hideEmptyBanTitles();
    const root = document.documentElement;
    const sides = root.dataset.badaReset ?? '';
    const pickerOpen = !!root.dataset.badaSel;
    let btn = document.querySelector('.bada-reset');
    const banButtons = [...document.querySelectorAll('button')].filter((b) =>
      /^(Bans d'équilibrage|Bans joker|Balancing bans|Joker bans)$/.test(b.textContent.trim())
    );
    const show = location.pathname.startsWith('/waitingRoom') && sides !== '' && !pickerOpen && banButtons.length > 0;
    if (!show) {
      btn?.remove();
      return;
    }
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bada-reset';
      btn.addEventListener('click', () => {
        btn.disabled = true;
        document.dispatchEvent(new CustomEvent('bada-reset-bans'));
        setTimeout(() => (btn.disabled = false), 1500);
      });
    }
    const label = BADA_T(sides.includes(',') ? 'resetAll' : 'resetMine');
    if (btn.textContent !== label) btn.textContent = label;
    btn.title = BADA_T('resetTitle');
    // Right under ADA's ban buttons: their row stretches down to make room for the picker, so the
    // button is placed absolutely inside that row, just below the buttons.
    let col = banButtons[0];
    while (col.parentElement && !banButtons.every((b) => col.parentElement.contains(b))) col = col.parentElement;
    const row = banButtons.length > 1 ? col.parentElement : col.parentElement ?? col;
    if (cachedStyle(row, 'position') === 'static') row.style.position = 'relative';
    if (btn.parentElement !== row) row.appendChild(btn);
    const rowTop = row.getBoundingClientRect().top;
    const bottom = Math.max(...banButtons.map((b) => b.getBoundingClientRect().bottom));
    const top = `${Math.round(bottom - rowTop + 10)}px`;
    if (btn.style.top !== top) btn.style.top = top;
  }

  // A blocked click (ws-fix.js refused to send it): shake the card concerned.
  document.addEventListener('bada-blocked', (e) => {
    const name = e.detail?.name;
    const btn = [...document.querySelectorAll('.bada-pcard')].find((b) => b.querySelector('img')?.title === name);
    if (!btn) return;
    btn.classList.remove('bada-shake');
    void btn.offsetWidth; // restart the animation
    btn.classList.add('bada-shake');
    setTimeout(() => btn.classList.remove('bada-shake'), 600);
  });

  function applyPicker() {
    const showsCosts = pickerShowsCosts();
    // Draft: show only the characters that can be played on this turn: your pick -> your own,
    // your ban -> the opponent's (and the same for the opponent's turns); sort by that player's cost.
    const step = draftStep();
    globalThis.BADA_DRAFT_STEP = step; // shared with turn-alert.js
    const target = step ? (step.action === 'Pick' ? step.player : step.player === 'p1' ? 'p2' : 'p1') : null;
    const filter = settings.draftFilter && location.pathname.startsWith('/draft');
    const cards = [];

    // Waiting room: characters already in a ban list (balancing or joker, shown under each player
    // as small portraits) aren't offered again in the ban picker.
    const banned = new Set();
    const waiting = location.pathname.startsWith('/waitingRoom');
    if (waiting) {
      for (const img of document.querySelectorAll('img')) {
        if (img.closest('.bada-pgrid')) continue;
        const m = img.src.match(CARD_IMG_RE);
        if (m && m[2] === 'thumb') banned.add(decodeURIComponent(m[1]));
      }
    }

    for (const img of document.querySelectorAll('img')) {
      if (!isProfileImg(img)) continue;
      const stack = img.parentElement;
      const btn = stack?.parentElement;
      if (btn?.tagName !== 'BUTTON') continue;
      const item = gridItemOf(img);
      if (!item || !item.contains(btn)) continue;

      const name = img.title || decodeURIComponent(img.src.match(CARD_IMG_RE)?.[1] ?? '');
      const meta = adaChars.get(name);
      const rarity = settings.colors ? meta?.rarity ?? 0 : 0;
      setClass(item.parentElement, 'bada-pgrid', true);
      setClass(btn, 'bada-pcard', true);
      setClass(stack, 'bada-pinner', true);
      setClass(btn, 'bada-r5', rarity === 5);
      setClass(btn, 'bada-r4', rarity === 4);

      // ADA marks a selected card with a coloured button background, an unselectable one with grayscale.
      const btnStyle = { backgroundColor: cachedStyle(btn, 'backgroundColor'), filter: cachedStyle(btn, 'filter') };
      const selColor = btnStyle.backgroundColor;
      const selected = selColor !== 'rgba(0, 0, 0, 0)' && selColor !== 'transparent';
      setClass(btn, 'bada-selected', selected);
      if (selected && btn.style.getPropertyValue('--bada-sel') !== selColor) btn.style.setProperty('--bada-sel', selColor);
      const disabled = /grayscale\(1\)/.test(btnStyle.filter) || btn.disabled;
      setClass(btn, 'bada-pdisabled', disabled);

      const { first, level } = readPlayerBadges(stack, img, 'bada-pbadge');
      let cons;
      if (showsCosts) {
        cons = roomCons.get(name) ?? { p1: null, p2: null };
      } else {
        cons = first;
        roomCons.set(name, first);
      }
      // Cost with the level surcharge when the constellation is known; in "Pts" mode without a
      // remembered constellation, ADA's own (level-less) number.
      const costs = {};
      for (const k of ['p1', 'p2']) {
        if (cons[k] !== null) costs[k] = sheetCost(name, Number(cons[k]), level[k]);
        else costs[k] = showsCosts && first[k] !== null ? Number(first[k]) : null;
      }

      // Hidden: not owned by the player this turn is about, or not selectable (selected stays).
      // ADA 5 rules: balancing and joker bans are 5★ only, never the Traveler (ws-fix.js blocks them too).
      const notBannable = waiting && settings.rules && ((meta && meta.rarity !== 5) || /^Voyageur/i.test(name));
      const hidden =
        !selected &&
        ((filter && (disabled || (target !== null && first[target] === null))) || banned.has(name) || notBannable);
      setClass(item, 'bada-hide', hidden);

      const key = target ? costs[target] : Math.max(costs.p1 ?? -1, costs.p2 ?? -1);
      cards.push({
        item,
        btn,
        selected,
        hidden,
        name,
        key: key ?? -1,
        rarity: meta?.rarity ?? 0,
        element: typeof meta?.element === 'string' ? meta.element : null,
      });

      updatePortrait(img);
      updatePickerMeta(item, cons, costs);
    }

    updateBanLimits(cards);

    if (settings.sort) {
      const collator = new Intl.Collator();
      cards
        .sort(
          (a, b) =>
            b.key - a.key ||
            b.rarity - a.rarity ||
            (ELEMENT_RANK[b.element] ?? 0) - (ELEMENT_RANK[a.element] ?? 0) ||
            collator.compare(a.name, b.name)
        )
        .forEach((c, i) => {
          if (c.item.style.order !== String(i)) c.item.style.order = String(i);
        });
    } else {
      for (const c of cards) if (c.item.style.order) c.item.style.order = '';
    }
  }

  function pillHalves(cls) {
    const pill = document.createElement('div');
    pill.className = `bada-params ${cls}`;
    pill.append(
      Object.assign(document.createElement('span'), { className: 'bada-pv bada-pv1' }),
      document.createElement('i'),
      Object.assign(document.createElement('span'), { className: 'bada-pv bada-pv2' })
    );
    return pill;
  }

  // Two pills under a picker card, like the box: "C2 | C6" and the costs "30 | 100".
  // Blue half = player 1, red half = player 2, "–" when that player doesn't have the character.
  function updatePickerMeta(item, cons, costs) {
    let meta = item.querySelector(':scope > .bada-meta');
    if (!meta || !meta.querySelector('.bada-pcost')) {
      meta?.remove();
      meta = document.createElement('div');
      meta.className = 'bada-meta bada-pmeta';
      meta.append(pillHalves('bada-pcons'), pillHalves('bada-pcost'));
      item.appendChild(meta);
    }
    const fill = (pillCls, vals, fmt) => {
      for (const [key, cls] of [
        ['p1', '.bada-pv1'],
        ['p2', '.bada-pv2'],
      ]) {
        const el = meta.querySelector(`${pillCls} ${cls}`);
        const v = vals[key];
        const text = v === null || v === undefined ? '–' : fmt(v);
        if (el.textContent !== text) el.textContent = text;
        setClass(el, 'bada-absent', v === null || v === undefined);
      }
    };
    fill('.bada-pcons', cons, (v) => `C${v}`);
    setClass(meta.querySelector('.bada-pcost'), 'bada-hidden', !settings.costLabel);
    fill('.bada-pcost', costs, (v) => String(v));
  }

  // ---------- Draft: pick columns and ban slots ----------
  // Pick slot: column Stack > slot div > Paper > [constellation badge] img(splash.png, zoomed 2x).
  // Ban slot: small Paper > [P1/P2 badges] img(thumb.png).
  const SPLASH_RE = /\/assets\/genshin\/characters\/([^/]+)\/splash\.png/;

  function rarityOf(name) {
    return settings.colors ? adaChars.get(name)?.rarity ?? 0 : 0;
  }

  function markRarity(el, name) {
    const r = rarityOf(name);
    setClass(el, 'bada-r5', r === 5);
    setClass(el, 'bada-r4', r === 4);
  }

  function applyDraftSlots() {
    for (const img of document.querySelectorAll('img')) {
      if (img.closest('.bada-pgrid, .bada-syn-root')) continue;
      const splash = img.src.match(SPLASH_RE);
      const thumb = !splash && img.src.match(CARD_IMG_RE);
      if (!splash && !(thumb && thumb[2] === 'thumb')) continue;
      const name = decodeURIComponent((splash ?? thumb)[1]);
      const paper = img.parentElement;
      if (!paper) continue;

      if (splash || paper.classList.contains('bada-dcard')) {
        // Pick: portrait card + our "C6 · 100" and cost pills in the player's colour, mirrored for
        // player 2. ADA's own badges (constellation, then level above 90) are read and hidden.
        const slot = paper.parentElement;
        setClass(slot, 'bada-pslot', true);
        setClass(slot?.parentElement, 'bada-pickcol', true);
        setClass(paper, 'bada-dcard', true);
        markRarity(paper, name);
        const { first, level } = readPlayerBadges(paper, img, 'bada-dbadge');
        let side = first.p1 !== null ? 1 : first.p2 !== null ? 2 : 0;
        // No badge (or ADA's own colours changed): fall back to which half of the screen it's on.
        if (!side) side = paper.getBoundingClientRect().left < innerWidth / 2 ? 1 : 2;
        setClass(slot, 'bada-p1', side === 1);
        setClass(slot, 'bada-p2', side === 2);
        const key = side === 1 ? 'p1' : 'p2';
        const constellation = first[key] === null ? null : parseInt(first[key], 10);
        const lvl = level[key];
        const cost = sheetCost(name, constellation, lvl);

        let info = slot.querySelector(':scope > .bada-dcost');
        if (!info) {
          info = document.createElement('div');
          info.className = 'bada-dcost';
          info.append(
            Object.assign(document.createElement('span'), { className: 'bada-dpill bada-dcons' }),
            Object.assign(document.createElement('span'), { className: 'bada-dpill bada-dprice' })
          );
          slot.appendChild(info);
        }
        const consText = constellation === null || Number.isNaN(constellation) ? '' : `C${constellation}${lvl > 90 ? ` · ${lvl}` : ''}`;
        const consEl = info.querySelector('.bada-dcons');
        if (consEl.textContent !== consText) consEl.textContent = consText;
        setClass(consEl, 'bada-hidden', !consText);
        const priceEl = info.querySelector('.bada-dprice');
        const showCost = settings.costLabel && cost !== null;
        const priceText = showCost ? String(cost) : '';
        if (priceEl.textContent !== priceText) priceEl.textContent = priceText;
        setClass(priceEl, 'bada-hidden', !showCost);
        if (settings.portraits && splash) img.src = img.src.replace('/splash.png', '/thumb.png');
      } else {
        // Ban slot (small square with a portrait).
        setClass(paper, 'bada-bslot', true);
        markRarity(paper, name);
        for (const badge of paper.children) if (badge !== img && badge.tagName === 'DIV') setClass(badge, 'bada-bbadge', true);
      }
    }
    // A pick/ban card whose portrait went away (selection undone, slot reused): drop our card look so
    // no empty rarity-coloured square stays behind, and hide its pills.
    for (const paper of document.querySelectorAll('.bada-dcard, .bada-bslot')) {
      if (paper.querySelector(':scope > img')) continue;
      for (const cls of ['bada-dcard', 'bada-bslot', 'bada-r4', 'bada-r5']) setClass(paper, cls, false);
      const info = paper.parentElement?.querySelector(':scope > .bada-dcost');
      if (info) for (const pill of info.children) setClass(pill, 'bada-hidden', true);
    }
    // Mark the empty pick slots of known pick columns too (they have no image yet).
    for (const col of document.querySelectorAll('.bada-pickcol')) {
      // (the <hr> between the two pick phases is not a slot)
      for (const slot of col.children) setClass(slot, 'bada-pslot', slot.tagName !== 'HR');
    }
  }

  // ---------- "Better ADA" + the gitv.xyz logo in ADA's top bar ----------
  // Appended after ADA's social links (the row that starts with the aspig.gg logo). Small, muted and
  // in the system font, so it reads as an add-on without competing with ADA's own header.
  let navLabel = null;
  function ensureNavLabel() {
    if (navLabel?.isConnected) return;
    const row = document.querySelector('a[href="https://aspig.gg/"]')?.parentElement;
    if (!row) return;
    navLabel = el('span', 'bada-nav');
    navLabel.title = BADA_T('navTitle');
    const link = document.createElement('a');
    link.href = 'https://gitv.xyz';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.className = 'bada-nav-gitv';
    link.title = BADA_T('navBy');
    link.setAttribute('aria-label', BADA_T('navBy'));
    navLabel.append(el('i', 'bada-nav-mark'), el('b', '', 'Better ADA'), link);
    row.appendChild(navLabel);
  }

  function apply() {
    scheduled = false;
    applyCardSize();
    // Tell the page-context script (ws-fix.js) whether to enforce the ADA 5 ban rules.
    const rulesFlag = settings.rules ? '1' : '0';
    if (document.documentElement.dataset.badaRules !== rulesFlag) document.documentElement.dataset.badaRules = rulesFlag;
    // Language for the page-context script too (it has no extension storage).
    const lang = BADA_I18N.setLang(settings.lang);
    if (document.documentElement.dataset.badaLang !== lang) document.documentElement.dataset.badaLang = lang;
    applyBackground();
    updateResetButton();
    ensureNavLabel();
    if (location.pathname.startsWith('/waitingRoom') || location.pathname.startsWith('/draft')) {
      ensureSynergyTab(false);
      syncRoomSheet();
      applyPicker();
      if (location.pathname.startsWith('/draft')) applyDraftSlots();
      return;
    }
    if (!location.pathname.startsWith('/box')) {
      ensureSynergyTab(false);
      return;
    }
    syncSheet();

    const cards = [];
    for (const img of document.querySelectorAll('img')) {
      if (!isProfileImg(img)) continue;
      const item = gridItemOf(img);
      if (!item) continue;
      const info = readCard(item, img);
      const meta = adaChars.get(info.name);
      cards.push({
        item,
        img,
        ...info,
        rarity: meta?.rarity ?? 0,
        element: typeof meta?.element === 'string' ? meta.element : null,
        cost: costOf(info.name, info.constellation, info.level),
        synergy: 0,
      });
    }
    addSynergies(cards);
    // Shared with box-guard.js (unsaved changes): the box as shown, and whether it's editable ("Ma box").
    globalThis.BADA_BOX = cards.map((c) => ({ name: c.name, owned: c.owned, constellation: c.constellation, level: c.level }));
    globalThis.BADA_BOX_EDITING = cards.length > 0 && cards[0].item.querySelector('.MuiToggleButton-root')?.disabled === false;

    for (const c of cards) {
      setClass(c.item.parentElement, 'bada-grid', true);
      const card = c.item.firstElementChild; // ADA's MUI card
      const inner = c.img.closest('button')?.parentElement; // box inside it
      setClass(card, 'bada-card', true);
      setClass(inner, 'bada-inner', true);
      const rarity = settings.colors ? (c.rarity === 5 ? 5 : c.rarity === 4 ? 4 : 0) : 0;
      setClass(card, 'bada-r5', rarity === 5);
      setClass(card, 'bada-r4', rarity === 4);
      setClass(card, 'bada-unowned', !c.owned);
      setClass(card, 'bada-unavail', c.unavailable);
      updatePortrait(c.img);
      updateMeta(c);
    }

    if (settings.sort) {
      const collator = new Intl.Collator();
      [...cards]
        .sort(
          (a, b) =>
            (b.cost ?? -1) - (a.cost ?? -1) ||
            b.rarity - a.rarity ||
            (ELEMENT_RANK[b.element] ?? 0) - (ELEMENT_RANK[a.element] ?? 0) ||
            collator.compare(a.name, b.name)
        )
        .forEach((c, i) => {
          if (c.item.style.order !== String(i)) c.item.style.order = String(i);
        });
    } else {
      for (const c of cards) if (c.item.style.order) c.item.style.order = '';
    }

    updateBoxScore(cards);
    if (cards.length) renderSynergyPanel(cards);
  }

  // Other feature scripts (e.g. weapons.js) hook into the same update pass instead of observing the page.
  function runHooks() {
    for (const fn of globalThis.BADA_HOOKS ?? []) {
      try {
        fn();
      } catch (e) {
        console.warn('[Better ADA] hook:', e);
      }
    }
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      apply();
      runHooks();
    }, 60);
  }

  new MutationObserver((mutations) => {
    // Skip mutations caused only by our own elements (meta pills, synergy panel) and order writes.
    const OURS = '#bada-toast, .bada-elo, .bada-syn-root, .bada-nav, .bada-meta, .bada-dcost, .bada-limit, .bada-reset, .bada-wp-root, .bada-summary, .bada-endbtn, .bada-rf-root, .bada-score, .bada-turn';
    const relevant = mutations.some((m) => {
      const t = m.target;
      // Text changes (characterData) only matter inside ADA's selects (a card's level, the sheet
      // dropdown); the draft and preparation timers tick every second and must not trigger a pass.
      if (m.type === 'characterData') return !!t.parentElement?.closest('.MuiSelect-select') && !t.parentElement.closest(OURS);
      if (!(t instanceof Element)) return !t.parentElement?.closest(OURS);
      if (t.closest(OURS)) return false;
      if (m.type === 'childList' && [...m.addedNodes, ...m.removedNodes].every((n) => n.matches?.(OURS)))
        return false;
      if (m.type === 'attributes' && m.attributeName === 'style' && t.parentElement?.matches('.bada-grid, .bada-pgrid')) return false;
      return true;
    });
    if (relevant) schedule();
  }).observe(document.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'src', 'data-bada-sel', 'data-bada-max', 'data-bada-sel-count', 'data-bada-reset'],
  });

  ext.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    for (const [k, { newValue }] of Object.entries(changes)) if (k in BADA_DEFAULTS) settings[k] = newValue ?? BADA_DEFAULTS[k];
    if ('lang' in changes) BADA_I18N.setLang(settings.lang);
    schedule();
  });

  (async () => {
    settings = { ...BADA_DEFAULTS, ...(await ext.storage.sync.get(BADA_DEFAULTS)) };
    BADA_I18N.setLang(settings.lang);
    schedule();
    await Promise.all([
      getJson('/genshin/characters')
        .then((list) => (adaChars = new Map(list.map((c) => [c.name, c]))))
        .catch((e) => console.warn('[Better ADA] characters:', e)),
      getJson('/sheets?available=true')
        .then((list) => (sheets = (Array.isArray(list) ? list : list.items ?? []).map((s) => ({ id: s.id, name: String(s.name) }))))
        .catch((e) => console.warn('[Better ADA] sheets:', e)),
    ]);
    activeSheetId = undefined; // force sheet sync now that the list is known
    schedule();
  })();
})();
