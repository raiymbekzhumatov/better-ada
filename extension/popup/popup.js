const api = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);

async function init() {
  const s = { ...BADA_DEFAULTS, ...(await api.storage.sync.get(BADA_DEFAULTS)) };

  for (const k of ['sort', 'colors', 'costLabel', 'portraits', 'draftFilter', 'rules', 'elo']) {
    $(k).checked = s[k];
    $(k).addEventListener('change', () => api.storage.sync.set({ [k]: $(k).checked }));
  }

  const showSize = (v) => ($('cardSizeValue').textContent = `${v}px`);
  $('cardSize').value = s.cardSize;
  showSize(s.cardSize);
  $('cardSize').addEventListener('input', () => {
    const v = Number($('cardSize').value);
    showSize(v);
    api.storage.sync.set({ cardSize: v });
  });
}

$('bg').addEventListener('click', () => api.runtime.openOptionsPage());

init().catch((e) => ($('status').textContent = String(e)));
