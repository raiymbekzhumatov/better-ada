const api = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);

function translate() {
  document.documentElement.lang = BADA_I18N.lang();
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = BADA_T(node.dataset.i18n);
  $('lang').options[0].textContent = BADA_T('pAuto');
}

async function init() {
  const s = { ...BADA_DEFAULTS, ...(await api.storage.sync.get(BADA_DEFAULTS)) };

  $('lang').append(new Option('', 'auto'), ...BADA_I18N.LANGS.map((l) => new Option(BADA_I18N.NAMES[l], l)));
  $('lang').value = s.lang;
  BADA_I18N.setLang(s.lang);
  translate();
  $('lang').addEventListener('change', () => {
    BADA_I18N.setLang($('lang').value);
    translate();
    $('status').textContent = BADA_T('pReloadNote');
    api.storage.sync.set({ lang: $('lang').value });
  });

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
