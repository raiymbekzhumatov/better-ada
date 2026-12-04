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
  $('caption').textContent = `${bg.width}×${bg.height}, соотношение ${bg.ratio.toFixed(2)} — так он ляжет на экран 16:9`;
  $('previewBox').hidden = false;
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Не удалось открыть файл как картинку.'));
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
      const shape = ratio < 1 ? 'вертикальная' : ratio < MIN_RATIO ? 'слишком квадратная' : 'слишком вытянутая';
      status(
        `Картинка ${img.naturalWidth}×${img.naturalHeight} (${ratio.toFixed(2)}) ${shape}: нужна широкоформатная, от ${MIN_RATIO} до ${MAX_RATIO} (например 16:9 = 1.78).`,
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
    status('Фон сохранён. Открытые вкладки ada обновятся сами.', 'ok');
  } catch (e) {
    status(String(e.message ?? e), 'error');
  }
});

$('reset').addEventListener('click', async () => {
  await api.storage.local.remove('bgImage');
  showPreview(null);
  status('Вернул фон сайта.', 'ok');
});

api.storage.local.get('bgImage').then(({ bgImage }) => showPreview(bgImage));
