/* Better ADA — referee sheet on ADA's end-of-draft screen ("Судья" button next to ADA's "Replay").
 *
 * Replaces the ADA 5 referee spreadsheet: for both legs (drafts) and both players, the time of each
 * chamber (12-1, 12-2, 12-3, or "not cleared" = 10 min), the number of retries and, from the 4th one,
 * the time of the failed attempts. Totals follow the rules (BADA_REF in referee-calc.js), with the
 * difference and the winner over both legs, and a text summary to copy for Discord.
 * Data is saved per match (the two pseudos) in storage.local, so leg 2 (after "Rejouer") continues the
 * same sheet. The panel is built once; typing only updates the totals (focus/Tab order are kept).
 *
 * Runs from content.js's update pass through globalThis.BADA_HOOKS (no extra MutationObserver).
 */
(() => {
  const ext = globalThis.browser ?? globalThis.chrome;
  const R = BADA_REF;
  const ROOMS = ['12-1', '12-2', '12-3'];
  const ui = { root: null, open: false, key: '', data: null, built: '', refs: null };

  // Players' pseudos from the end screen (next to their avatars); P1 first.
  function readNames() {
    const names = [];
    for (const img of document.querySelectorAll('img.MuiAvatar-img')) {
      const row = img.closest('.MuiAvatar-root')?.parentElement;
      const text = row?.textContent.trim();
      if (text && !names.includes(text)) names.push(text);
      if (names.length === 2) break;
    }
    return names.length === 2 ? names : ['Игрок 1', 'Игрок 2'];
  }

  const onEndScreen = () =>
    location.pathname.startsWith('/draft') && document.querySelectorAll('img[src*="/drip.png"]').length >= 2;

  function emptyLeg() {
    return { rooms: ROOMS.map(() => ({ raw: '', time: null, forfeit: false })), retries: '', failedRaw: '', failed: null };
  }

  function save() {
    if (ui.key && ui.data) ext.storage.local.set({ [ui.key]: ui.data });
  }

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
      setPanelFlag('rf', false);
      ui.built = '';
      ui.tab?.remove();
      ui.tab = null;
      return false;
    }
    if (!ui.root?.isConnected) {
      const root = el('div', 'bada-rf-root');
      root.append(el('aside', 'bada-rf-panel'));
      document.body.appendChild(root);
      ui.root = root;
    }
    if (!ui.tab) {
      const tab = el('button', 'bada-endbtn bada-rf-btn', 'Судья');
      tab.type = 'button';
      tab.addEventListener('click', () => {
        ui.open = !ui.open;
        if (ui.open) document.dispatchEvent(new CustomEvent('bada-panel', { detail: 'rf' }));
        refresh();
      });
      ui.tab = tab;
    }
    const replay = replayButton();
    if (replay) {
      const anchor = replay.parentElement.querySelector(':scope > .bada-summary') ?? replay;
      if (ui.tab.nextElementSibling !== anchor) anchor.before(ui.tab);
    } else ui.tab.remove();
    return true;
  }


  // Who is P1 in each leg: leg 1 = the P1 of the draft where the sheet was started, leg 2 = swapped.
  function legRoles(leg) {
    const [a, b] = ui.data.players;
    const p1 = leg === 0 ? ui.data.firstP1 : ui.data.firstP1 === a ? b : a;
    return { p1, p2: p1 === a ? b : a };
  }

  function playerLeg(leg, who) {
    const L = ui.data.legs[leg][who];
    return { rooms: L.rooms.map((r) => ({ time: r.time, forfeit: r.forfeit })), retries: L.retries, failed: L.failed };
  }

  function updateTotals() {
    const { refs, data } = ui;
    if (!refs) return;
    data.legs.forEach((_, leg) => {
      for (const who of ['a', 'b']) {
        const L = playerLeg(leg, who);
        const t = R.legTotal(L);
        refs.legTotal[leg][who].textContent = R.formatTime(t.total);
        refs.legTotal[leg][who].classList.toggle('bada-rf-incomplete', !t.complete);
        const n = Number(data.legs[leg][who].retries) || 0;
        const pen = R.retryPenalty(n, data.legs[leg][who].failed);
        refs.penalty[leg][who].textContent = n >= 3 ? `+${R.formatTime(pen)}` : n > 0 ? 'бесплатно' : '';
        refs.failed[leg][who].disabled = n < 4;
      }
      const ta = R.legTotal(playerLeg(leg, 'a')).total;
      const tb = R.legTotal(playerLeg(leg, 'b')).total;
      refs.legDiff[leg].textContent = R.formatTime(ta - tb);
    });
    const m = R.matchResult({ legs: data.legs.map((_, leg) => ({ a: playerLeg(leg, 'a'), b: playerLeg(leg, 'b') })) });
    refs.total.a.textContent = R.formatTime(m.a);
    refs.total.b.textContent = R.formatTime(m.b);
    refs.total.diff.textContent = R.formatTime(m.diff);
    const [na, nb] = data.players;
    refs.winner.textContent = m.winner
      ? `Победа: ${m.winner === 'a' ? na : nb} (на ${R.formatTime(Math.abs(m.diff))})`
      : m.complete
        ? 'Ничья'
        : 'Заполни все комнаты обоих драфтов';
    refs.winner.classList.toggle('bada-rf-done', !!m.winner || m.complete);
  }

  function timeInput(value, onValue) {
    const input = el('input', 'bada-rf-time');
    input.type = 'text';
    input.inputMode = 'decimal';
    input.placeholder = '0:00.00';
    input.value = value ?? '';
    const apply = () => {
      const t = R.parseTime(input.value);
      input.classList.toggle('bada-rf-bad', Number.isNaN(t));
      onValue(input.value, Number.isNaN(t) ? null : t);
    };
    input.addEventListener('input', apply);
    input.addEventListener('change', () => {
      const t = R.parseTime(input.value);
      if (typeof t === 'number' && !Number.isNaN(t)) input.value = R.formatTime(t);
      apply();
    });
    if (value) input.classList.toggle('bada-rf-bad', Number.isNaN(R.parseTime(value)));
    return input;
  }

  function summaryText() {
    const d = ui.data;
    const [na, nb] = d.players;
    const lines = [`ADA match — ${na} vs ${nb}`];
    d.legs.forEach((_, leg) => {
      const { p1 } = legRoles(leg);
      lines.push('', `Draft ${leg + 1} (P1: ${p1})`);
      ROOMS.forEach((room, i) => {
        const cell = (who) => {
          const r = d.legs[leg][who].rooms[i];
          return r.forfeit ? 'not cleared (10:00)' : R.formatTime(r.time);
        };
        lines.push(`${room}: ${na} ${cell('a')} | ${nb} ${cell('b')}`);
      });
      const ret = (who) => {
        const L = d.legs[leg][who];
        const n = Number(L.retries) || 0;
        return n ? `${n} (${n >= 3 ? '+' + R.formatTime(R.retryPenalty(n, L.failed)) : 'free'})` : '0';
      };
      lines.push(`Retries: ${na} ${ret('a')} | ${nb} ${ret('b')}`);
      lines.push(`Total: ${na} ${R.formatTime(R.legTotal(playerLeg(leg, 'a')).total)} | ${nb} ${R.formatTime(R.legTotal(playerLeg(leg, 'b')).total)}`);
    });
    const m = R.matchResult({ legs: d.legs.map((_, leg) => ({ a: playerLeg(leg, 'a'), b: playerLeg(leg, 'b') })) });
    lines.push('', `Match: ${na} ${R.formatTime(m.a)} | ${nb} ${R.formatTime(m.b)}`);
    lines.push(m.winner ? `Winner: ${m.winner === 'a' ? na : nb} by ${R.formatTime(Math.abs(m.diff))}` : m.complete ? 'Draw' : 'Incomplete');
    return lines.join('\n');
  }

  function build() {
    const panel = ui.root.querySelector('.bada-rf-panel');
    panel.replaceChildren();
    const d = ui.data;
    const [na, nb] = d.players;
    const refs = { legTotal: [], legDiff: [], penalty: [], failed: [], total: {}, winner: null };

    const head = el('div', 'bada-rf-head');
    head.append(el('div', 'bada-rf-title', 'Судейский лист'));
    const close = el('button', 'bada-rf-close', '×');
    close.type = 'button';
    close.addEventListener('click', () => {
      ui.open = false;
      refresh();
    });
    head.append(close);
    panel.append(head);
    panel.append(el('div', 'bada-rf-sub', 'Ретраи за драфт: 1–2 бесплатно, 3-й +10 с, с 4-го прибавляется время проваленной попытки. Непройденная комната — 10:00.'));

    const body = el('div', 'bada-rf-body');
    d.legs.forEach((legData, leg) => {
      const { p1, p2 } = legRoles(leg);
      const sec = el('section', 'bada-rf-leg');
      sec.append(el('div', 'bada-rf-legtitle', `Драфт ${leg + 1}`));
      sec.append(el('div', 'bada-rf-order', `Порядок: ${p1} 12-1 → ${p2} 12-1, 12-2 → ${p1} 12-2, 12-3 → ${p2} 12-3`));
      const table = el('div', 'bada-rf-table');
      table.append(el('div', 'bada-rf-th', ''), el('div', 'bada-rf-th', na), el('div', 'bada-rf-th', nb));
      ROOMS.forEach((room, i) => {
        table.append(el('div', 'bada-rf-room', room));
        for (const who of ['a', 'b']) {
          const r = legData[who].rooms[i];
          const cell = el('div', 'bada-rf-cell');
          const input = timeInput(r.raw, (raw, t) => {
            r.raw = raw;
            r.time = t;
            save();
            updateTotals();
          });
          input.disabled = r.forfeit;
          const ff = el('label', 'bada-rf-ff');
          const cb = el('input');
          cb.type = 'checkbox';
          cb.checked = r.forfeit;
          cb.title = 'Не прошёл / сдался — 10:00';
          cb.addEventListener('change', () => {
            r.forfeit = cb.checked;
            input.disabled = cb.checked;
            save();
            updateTotals();
          });
          ff.append(cb, document.createTextNode(' 10:00'));
          cell.append(input, ff);
          table.append(cell);
        }
      });
      // retries
      table.append(el('div', 'bada-rf-room', 'Ретраи'));
      refs.penalty[leg] = {};
      refs.failed[leg] = {};
      for (const who of ['a', 'b']) {
        const L = legData[who];
        const cell = el('div', 'bada-rf-cell bada-rf-retries');
        const n = el('input', 'bada-rf-n');
        n.type = 'number';
        n.min = '0';
        n.step = '1';
        n.placeholder = '0';
        n.value = L.retries;
        n.addEventListener('input', () => {
          L.retries = n.value;
          save();
          updateTotals();
        });
        const failed = timeInput(L.failedRaw, (raw, t) => {
          L.failedRaw = raw;
          L.failed = t;
          save();
          updateTotals();
        });
        failed.classList.add('bada-rf-failed');
        failed.placeholder = 'с 4-го';
        failed.title = 'Суммарное время проваленных попыток, начиная с 4-го ретрая';
        const pen = el('span', 'bada-rf-pen');
        refs.penalty[leg][who] = pen;
        refs.failed[leg][who] = failed;
        cell.append(n, failed, pen);
        table.append(cell);
      }
      // leg totals
      table.append(el('div', 'bada-rf-room', 'Итого'));
      refs.legTotal[leg] = { a: el('div', 'bada-rf-total'), b: el('div', 'bada-rf-total') };
      table.append(refs.legTotal[leg].a, refs.legTotal[leg].b);
      sec.append(table);
      const diff = el('div', 'bada-rf-diff');
      diff.append(document.createTextNode(`Разница (${na} − ${nb}): `));
      refs.legDiff[leg] = el('b');
      diff.append(refs.legDiff[leg]);
      sec.append(diff);
      body.append(sec);
    });

    const result = el('section', 'bada-rf-result');
    result.append(el('div', 'bada-rf-legtitle', 'Матч (оба драфта)'));
    const rt = el('div', 'bada-rf-table');
    refs.total = { a: el('div', 'bada-rf-total'), b: el('div', 'bada-rf-total'), diff: el('b') };
    rt.append(el('div', 'bada-rf-th', ''), el('div', 'bada-rf-th', na), el('div', 'bada-rf-th', nb));
    rt.append(el('div', 'bada-rf-room', 'Время'), refs.total.a, refs.total.b);
    result.append(rt);
    const diff = el('div', 'bada-rf-diff');
    diff.append(document.createTextNode('Разница: '), refs.total.diff);
    refs.winner = el('div', 'bada-rf-winner');
    result.append(diff, refs.winner);
    body.append(result);
    panel.append(body);

    const foot = el('div', 'bada-rf-foot');
    const copy = el('button', 'bada-rf-copy', 'Скопировать для Discord');
    copy.type = 'button';
    copy.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(summaryText());
        copy.textContent = 'Скопировано ✓';
      } catch {
        copy.textContent = 'Не удалось скопировать';
      }
      setTimeout(() => (copy.textContent = 'Скопировать для Discord'), 1500);
    });
    const swap = el('button', 'bada-rf-reset', 'Поменять P1 драфта 1');
    swap.type = 'button';
    swap.title = 'Если лист начат во втором драфте: кто был P1 в первом';
    swap.addEventListener('click', () => {
      const [a, b] = ui.data.players;
      ui.data.firstP1 = ui.data.firstP1 === a ? b : a;
      save();
      ui.built = '';
      refresh();
    });
    const reset = el('button', 'bada-rf-reset', 'Очистить');
    reset.type = 'button';
    reset.addEventListener('click', () => {
      if (!confirm('Очистить судейский лист этого матча?')) return;
      ui.data = newMatch(ui.data.players, ui.data.firstP1);
      save();
      ui.built = '';
      refresh();
    });
    foot.append(copy, swap, reset);
    panel.append(foot);

    ui.refs = refs;
    updateTotals();
  }

  function newMatch(players, firstP1) {
    return { players, firstP1, legs: [{ a: emptyLeg(), b: emptyLeg() }, { a: emptyLeg(), b: emptyLeg() }] };
  }

  let loadingKey = '';
  // Only one side panel open at a time (Оружие / Судья): opening another closes this one, and
  // <html data-bada-panel> lets CSS move the other tabs to the open panel's edge.
  function setPanelFlag(id, open) {
    const html = document.documentElement;
    if (open) {
      if (html.dataset.badaPanel !== id) html.dataset.badaPanel = id;
    } else if (html.dataset.badaPanel === id) delete html.dataset.badaPanel;
  }
  document.addEventListener('bada-panel', (e) => {
    if (e.detail === 'rf' || !ui.open) return;
    ui.open = false;
    refresh();
  });

  function refresh() {
    if (!ensureTab(onEndScreen())) return;
    ui.root.classList.toggle('bada-rf-open', ui.open);
    ui.tab?.classList.toggle('bada-on', ui.open);
    setPanelFlag('rf', ui.open);
    if (!ui.open) return;
    const names = readNames();
    const players = [...names].sort((x, y) => x.localeCompare(y));
    const key = 'referee:' + players.join('|');
    if (key !== ui.key) {
      ui.key = key;
      ui.data = null;
      ui.built = '';
      if (loadingKey !== key) {
        loadingKey = key;
        ext.storage.local.get(key).then((r) => {
          if (ui.key !== key) return;
          ui.data = r[key] ?? newMatch(players, names[0]);
          refresh();
        });
      }
      return;
    }
    if (!ui.data || ui.built === key) return;
    ui.built = key;
    build();
  }

  (globalThis.BADA_HOOKS ??= []).push(refresh);
})();
