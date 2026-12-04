const api = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);

async function init() {
  const s = { ...BADA_DEFAULTS, ...(await api.storage.sync.get(BADA_DEFAULTS)) };

  for (const k of ['sort', 'colors', 'costLabel', 'portraits']) {
    $(k).checked = s[k];
    $(k).addEventListener('change', () => api.storage.sync.set({ [k]: $(k).checked }));
  }

  const showScale = (v) => ($('scaleValue').textContent = `${Math.round(v * 100)}%`);
  $('scale').value = s.scale;
  showScale(s.scale);
  $('scale').addEventListener('input', () => {
    const v = Number($('scale').value);
    showScale(v);
    api.storage.sync.set({ scale: v });
  });
}

init().catch((e) => ($('status').textContent = String(e)));
