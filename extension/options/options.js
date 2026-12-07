// Custom background for ada.aspig.gg: validated (widescreen only), downscaled, stored locally.
const api = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);

const MIN_RATIO = 1.5; // 3:2
const MAX_RATIO = 2.5; // a bit beyond 21:9 (2.37)
const MAX_WIDTH = 2560; // keep the stored image reasonably small

function status(text, kind = '') {
  $('status').textContent = text;
  $('status').className = `status ${kind}`;
}

// Same sizing rule as content.js: narrower than the screen -> fit width, repeat down;
// wider -> fit height, crop the sides.
function sizing(ratio, screenRatio) {
  return screenRatio > ratio ? { size: '100% auto', repeat: 'repeat-y' } : { size: 'auto 100%', repeat: 'no-repeat' };
}

function showPreview(bg) {
  if (!bg) {
    $('previewBox').hidden = true;
    return;
  }
  const { size, repeat } = sizing(bg.ratio, 16 / 9);
  const el = $('preview');
  el.style.backgroundImage = `linear-gradient(#000B, #000B), url("${bg.dataUrl}")`;
  el.style.backgroundSize = `auto, ${size}`;
  el.style.backgroundRepeat = `no-repeat, ${repeat}`;
  $('caption').textContent = BADA_T('oCaption', bg.width, bg.height, bg.ratio.toFixed(2));
  $('previewBox').hidden = false;
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(BADA_T('oOpenFailed')));
    };
    img.src = url;
  });
}

$('file').addEventListener('change', async () => {
  const file = $('file').files?.[0];
  $('file').value = '';
  if (!file) return;
  try {
    const { img, url } = await loadImage(file);
    const ratio = img.naturalWidth / img.naturalHeight;
    if (ratio < MIN_RATIO || ratio > MAX_RATIO) {
      URL.revokeObjectURL(url);
      const shape = BADA_T(ratio < 1 ? 'oShapeVertical' : ratio < MIN_RATIO ? 'oShapeSquare' : 'oShapeWide');
      status(
        BADA_T('oBadRatio', img.naturalWidth, img.naturalHeight, ratio.toFixed(2), shape, MIN_RATIO, MAX_RATIO),
        'error'
      );
      return;
    }
    const scale = Math.min(1, MAX_WIDTH / img.naturalWidth);
    const width = Math.round(img.naturalWidth * scale);
    const height = Math.round(img.naturalHeight * scale);
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    canvas.getContext('2d').drawImage(img, 0, 0, width, height);
    URL.revokeObjectURL(url);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    const bg = { dataUrl, ratio: width / height, width, height };
    await api.storage.local.set({ bgImage: bg });
    showPreview(bg);
    status(BADA_T('oSaved'), 'ok');
  } catch (e) {
    status(String(e.message ?? e), 'error');
  }
});

$('reset').addEventListener('click', async () => {
  await api.storage.local.remove('bgImage');
  showPreview(null);
  status(BADA_T('oResetDone'), 'ok');
});

function translate() {
  document.documentElement.lang = BADA_I18N.lang();
  document.title = BADA_T('oTitle');
  for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = BADA_T(node.dataset.i18n);
}

api.storage.sync.get({ lang: BADA_DEFAULTS.lang }).then(({ lang }) => {
  BADA_I18N.setLang(lang);
  translate();
  api.storage.local.get('bgImage').then(({ bgImage }) => showPreview(bgImage));
});
api.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync' || !('lang' in changes)) return;
  BADA_I18N.setLang(changes.lang.newValue);
  translate();
  api.storage.local.get('bgImage').then(({ bgImage }) => showPreview(bgImage));
});
