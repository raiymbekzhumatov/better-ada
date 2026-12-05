/* Better ADA — unsaved box guard (ADA's "Ma box" page).
 *
 * ADA lets you change constellations/levels in "Ma box" and leave the page (or close the tab) without
 * saving: the changes are silently lost, and ADA only flags "(Modifié)" when a sheet is selected.
 * This compares the box on screen (read by content.js, globalThis.BADA_BOX) with the saved one
 * (ADA's own GET /player) and, when they differ: highlights "Sauvegarder" with the number of changes,
 * asks before closing/reloading the tab, and asks before following ADA's menu links.
 * A missing level counts as 90 (ADA shows 90 by default).
 *
 * Runs from content.js's update pass through globalThis.BADA_HOOKS (no extra MutationObserver).
 */
(() => {
  const API = 'https://api.aspig.gg';
  const pageFetch = globalThis.content?.fetch ?? globalThis.fetch.bind(globalThis);
  let saved = null; // Map name -> { c, l } (the box saved on the server)
  let loading = false;
  let dirty = 0; // number of differing characters

  function loadSaved() {
    if (loading) return;
    loading = true;
    pageFetch(`${API}/player`, { credentials: 'include' })
      .then((r) => r.json())
      .then((p) => {
        saved = new Map((p?.characters ?? []).map((c) => [c.name, { c: c.constellation, l: c.lvl ?? 90 }]));
        update(); // the page may be idle now: compare right away
      })
      .catch(() => {})
      .finally(() => (loading = false));
  }

  function countChanges(box) {
    if (!saved || !box) return 0;
    let n = 0;
    const seen = new Set();
    for (const c of box) {
      seen.add(c.name);
      const s = saved.get(c.name);
      if (!c.owned) {
        if (s) n++;
      } else if (!s || s.c !== c.constellation || (s.l ?? 90) !== (c.level ?? 90)) n++;
    }
    // Saved characters that aren't on screen at all are ignored (filters/search hide cards).
    return n;
  }

  // Cached: the box page has ~1000 buttons (7 constellation toggles per card), don't scan them every pass.
  let saveBtn = null;
  function saveButton() {
    if (saveBtn?.isConnected && /^(Sauvegarder|Save)$/.test(saveBtn.textContent.trim())) return saveBtn;
    saveBtn = null;
    for (const b of document.querySelectorAll('button:not(.MuiToggleButton-root)')) {
      if (b.closest('.bada-grid')) continue;
      if (/^(Sauvegarder|Save)$/.test(b.textContent.trim())) {
        saveBtn = b;
        break;
      }
    }
    return saveBtn;
  }

  // Ask before leaving with unsaved changes: tab close/reload…
  window.addEventListener('beforeunload', (e) => {
    if (!dirty || !location.pathname.startsWith('/box')) return;
    e.preventDefault();
    e.returnValue = '';
  });
  // …and ADA's in-app links (menu, header). Capture phase, before React Router handles the click.
  document.addEventListener(
    'click',
    (e) => {
      if (!dirty || !location.pathname.startsWith('/box')) return;
      const a = e.target.closest?.('a[href]');
      if (!a) return;
      const url = new URL(a.href, location.href);
      if (url.origin === location.origin && url.pathname === location.pathname) return;
      if (!confirm(`В боксе ${dirty} несохранённ${dirty === 1 ? 'ое изменение' : 'ых изменений'}. Уйти без сохранения?`)) {
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true
  );
  // After "Sauvegarder", re-read the saved box.
  document.addEventListener(
    'click',
    (e) => {
      const b = e.target.closest?.('button');
      if (b && /^(Sauvegarder|Save)$/.test(b.textContent.trim())) setTimeout(loadSaved, 1500);
    },
    true
  );

  function update() {
    const onBox = location.pathname.startsWith('/box');
    if (!onBox) {
      dirty = 0;
      document.querySelector('.bada-unsaved')?.remove();
      return;
    }
    if (!saved) loadSaved();
    // Only "Ma box" can be edited; with a sheet selected the cards show the saved box.
    const editing = !!globalThis.BADA_BOX_EDITING;
    dirty = editing ? countChanges(globalThis.BADA_BOX) : 0;
    const btn = saveButton();
    if (btn) {
      btn.classList.toggle('bada-dirty', dirty > 0);
      btn.title = dirty ? `Не сохранено: ${dirty}` : '';
    }
    let chip = document.querySelector('.bada-unsaved');
    if (!dirty || !btn) {
      chip?.remove();
      return;
    }
    if (!chip) {
      chip = document.createElement('div');
      chip.className = 'bada-unsaved';
      chip.setAttribute('role', 'status');
      document.body.appendChild(chip); // fixed above ADA's save button, outside its layout
    }
    const text = `Не сохранено: ${dirty} изм.`;
    if (chip.textContent !== text) chip.textContent = text;
  }

  (globalThis.BADA_HOOKS ??= []).push(update);
})();
