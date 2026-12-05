/* Better ADA — type anywhere to search (box, waiting room, draft).
 *
 * ADA's character grids have a "Chercher" field you must click first; in a timed draft that costs
 * seconds. Here, typing a letter anywhere (not in a field, no dialog open) focuses ADA's own search
 * field so the browser types the letter into it — ADA handles the input exactly as if you had clicked.
 * Escape clears the search with ADA's own clear button. In the draft and the waiting room, Enter in the
 * search picks the character when exactly one selectable card is left (selection only: you still
 * confirm with ADA's "Verrouiller" / "Bannir").
 */
(() => {
  const LABELS = /^(Chercher|Search|Rechercher)$/;

  function searchInput() {
    for (const label of document.querySelectorAll('label')) {
      if (!LABELS.test(label.textContent.trim())) continue;
      const input = label.closest('.MuiFormControl-root')?.querySelector('input');
      if (input && input.offsetParent !== null) return input;
    }
    return null;
  }

  function clearButton(input) {
    return input.closest('.MuiInputBase-root')?.querySelector('button');
  }

  const isField = (el) =>
    !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.closest?.('[role="listbox"],[role="menu"]'));

  const dialogOpen = () => !!document.querySelector('[role="dialog"], .MuiPopover-root, .MuiMenu-paper');

  // Selectable picker cards left on screen (draft / waiting room).
  function visibleCards() {
    return [...document.querySelectorAll('img[src*="/assets/genshin/characters/"]')]
      .map((img) => img.closest('button'))
      .filter((b, i, a) => b && a.indexOf(b) === i && !b.disabled && b.offsetParent !== null && !b.closest('.bada-hide'))
      .filter((b) => !/grayscale\(1\)/.test(getComputedStyle(b).filter) && !b.classList.contains('bada-locked'));
  }

  document.addEventListener(
    'keydown',
    (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const input = searchInput();
      if (!input) return;
      const inSearch = e.target === input;

      if (e.key === 'Escape') {
        if (inSearch || (!isField(e.target) && input.value)) {
          clearButton(input)?.click();
          if (inSearch) input.blur();
        }
        return;
      }

      if (e.key === 'Enter' && inSearch && /^\/(draft|waitingRoom)/.test(location.pathname)) {
        const cards = visibleCards();
        if (cards.length === 1) {
          e.preventDefault();
          cards[0].click();
        }
        return;
      }

      if (inSearch || isField(e.target) || dialogOpen()) return;
      if (e.key.length !== 1 || e.key === ' ') return; // printable characters only
      input.focus();
      input.select(); // typing replaces the previous search
      // no preventDefault: the browser types the key into the now-focused field (React sees a real input)
    },
    true
  );
})();
