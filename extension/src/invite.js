/* Better ADA — invite link for online rooms (private ones included).
 *
 * ADA lists private rooms as "Salon privé" and doesn't let other players click them; the only way in is
 * to type the exact room name in "Nom du salon" and press "Créer" (the server then joins the existing
 * room instead of creating one — checked on the live server). This makes that a link:
 *
 * - In the waiting room of an online room, a "Пригласить по ссылке" pill next to "Quitter" copies
 *   https://ada.aspig.gg/#bada-join=<room name>.
 * - Opening that link (with Better ADA): ws-fix.js stores the room in sessionStorage at document_start
 *   (so it survives ADA's router and the Discord login round trip), then, on ADA's menu, this script
 *   checks the room is still open (ADA's own "rooms-list", data-bada-rooms), fills the room name and
 *   ADA's "Privé" box as the room has it, and presses ADA's "Créer" — exactly what a player would do.
 *   If the room is gone it says so and creates nothing.
 *
 * Runs from content.js's update pass through globalThis.BADA_HOOKS (no extra MutationObserver).
 */
(() => {
  const KEY = 'bada-join';
  const MAX_AGE = 15 * 60 * 1000; // a link older than this (login took forever…) is dropped
  const MISSING_GRACE = 4000; // wait for a fresh rooms list before saying the room is gone

  const html = document.documentElement;
  const textIs = (el, re) => re.test(el.textContent.trim());
  const findButton = (re) => [...document.querySelectorAll('button')].find((b) => textIs(b, re)) ?? null;

  let toastTimer = 0;
  function toast(text, ok = true) {
    let el = document.getElementById('bada-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'bada-toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = `Better ADA — ${text}`;
    el.style.borderColor = ok ? 'var(--bada-ok)' : 'var(--bada-danger)';
    el.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (el.style.opacity = '0'), 4500);
  }

  // ---------- joining from a link ----------
  function readPending() {
    try {
      const p = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      if (!p || typeof p.name !== 'string' || !p.name) return null;
      if (Date.now() - (p.at ?? 0) > MAX_AGE) {
        sessionStorage.removeItem(KEY);
        return null;
      }
      return p;
    } catch {
      return null;
    }
  }
  const drop = () => sessionStorage.removeItem(KEY);

  const join = { missingSince: 0, hinted: false, busy: false };

  function setInput(input, value) {
    // React tracks the value itself: use the native setter, then a real input event.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function tryJoin() {
    if (location.pathname !== '/' || join.busy) return;
    const pending = readPending();
    if (!pending) return;

    let rooms = null;
    try {
      rooms = JSON.parse(html.dataset.badaRooms || 'null');
    } catch {
      rooms = null;
    }
    if (!Array.isArray(rooms)) return; // ADA hasn't received its rooms list yet
    const room = rooms.find((r) => r[0] === pending.name);
    if (!room) {
      join.missingSince ||= Date.now();
      if (Date.now() - join.missingSince < MISSING_GRACE) {
        setTimeout(update, MISSING_GRACE + 100);
        return;
      }
      drop();
      toast(`комнаты «${pending.name}» уже нет (закрыта или переименована).`, false);
      return;
    }
    join.missingSince = 0;

    const create = findButton(/^(Créer|Create)$/);
    if (!create) {
      // The "Solo" tab is open: switch to the online one, ADA renders "Créer" there.
      [...document.querySelectorAll('[role="tab"]')].find((t) => textIs(t, /^(Multijoueur|Multiplayer)$/))?.click();
      return;
    }
    const input = [...document.querySelectorAll('input[type="text"]')].find((i) =>
      /salon|room/i.test(i.closest('.MuiFormControl-root')?.querySelector('label')?.textContent ?? '')
    );
    if (!input) return;
    if (input.value !== pending.name) {
      // "Créer" stays disabled while the name is empty: fill it, look again once React has re-rendered.
      setInput(input, pending.name);
      setTimeout(update, 250);
      return;
    }
    if (create.disabled) {
      // With a name, ADA enables "Créer" once you're logged in with a box.
      if (!join.hinted) toast(`войди через Discord (и заполни бокс) — потом сам зайду в комнату «${pending.name}».`);
      join.hinted = true;
      return;
    }

    join.busy = true;
    drop(); // one attempt per link, whatever happens next
    const priv = [...document.querySelectorAll('input[type="checkbox"]')].find((c) =>
      /^Priv/i.test(c.closest('label')?.textContent.trim() ?? '')
    );
    if (priv && priv.checked !== room[1]) priv.click();
    // Let React apply the new name before "Créer" reads it.
    setTimeout(() => {
      join.busy = false;
      if (input.value !== pending.name) return;
      findButton(/^(Créer|Create)$/)?.click();
      toast(`захожу в комнату «${pending.name}» — потом займи место игрока.`);
    }, 200);
  }

  // ---------- the invite pill in the waiting room ----------
  let pill = null;
  function inviteUrl() {
    return `${location.origin}/#bada-join=${encodeURIComponent(html.dataset.badaRoom)}`;
  }

  function updatePill() {
    const show =
      location.pathname.startsWith('/waitingRoom') && html.dataset.badaSolo !== '1' && !!html.dataset.badaRoom;
    if (!show) {
      pill?.remove();
      pill = null;
      return;
    }
    if (!pill) {
      pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'bada-endbtn bada-invite';
      pill.textContent = 'Пригласить по ссылке';
      pill.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(inviteUrl());
          pill.textContent = 'Ссылка скопирована ✓';
        } catch {
          prompt('Ссылка-приглашение:', inviteUrl());
        }
        setTimeout(() => pill && (pill.textContent = 'Пригласить по ссылке'), 1800);
      });
    }
    const priv = html.dataset.badaRoomPrivate === '1';
    const title = `Скопировать ссылку: второй игрок с Better ADA откроет её и сразу зайдёт в эту ${
      priv ? 'приватную ' : ''
    }комнату. Без расширения — пусть впишет имя комнаты: «${html.dataset.badaRoom}».`;
    if (pill.title !== title) pill.title = title;
    if (!pill.isConnected) document.body.appendChild(pill);
    place();
  }

  // Next to ADA's "Quitter" (bottom left), vertically centred on it.
  function place() {
    if (!pill) return;
    const quit = findButton(/^(Quitter|Quit)$/);
    const r = quit?.getBoundingClientRect();
    const left = r && r.width ? `${Math.round(r.right + 10)}px` : '16px';
    const top = r && r.height ? `${Math.round(r.top + r.height / 2)}px` : '';
    if (pill.style.left !== left) pill.style.left = left;
    if (pill.style.top !== top) pill.style.top = top;
    pill.classList.toggle('bada-invite-free', !top);
  }
  window.addEventListener('resize', place);

  function update() {
    tryJoin();
    updatePill();
  }

  (globalThis.BADA_HOOKS ??= []).push(update);
})();
