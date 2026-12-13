/* 레트로 캠 — 모든 처리는 기기 안에서만 합니다. 네트워크 요청 없음. */
'use strict';

const APP_VERSION = 'v7';
const $ = (s) => document.querySelector(s);

/* ---------------- 설정 ---------------- */
const settings = (() => {
  const def = { stamp: true, sound: true, mic: true, ratio: '3:4', autosave: true };
  let v = def;
  try { v = Object.assign({}, def, JSON.parse(localStorage.getItem('retrocam.settings') || '{}')); } catch (e) {}
  return {
    get: (k) => v[k],
    set: (k, val) => { v[k] = val; try { localStorage.setItem('retrocam.settings', JSON.stringify(v)); } catch (e) {} }
  };
})();

/* ---------------- 도트 매트릭스 글꼴 (5x7) ---------------- */
const G = {
  '0': ['01110','10001','10011','10101','11001','10001','01110'],
  '1': ['00100','01100','00100','00100','00100','00100','01110'],
  '2': ['01110','10001','00001','00010','00100','01000','11111'],
  '3': ['11111','00010','00100','00010','00001','10001','01110'],
  '4': ['00010','00110','01010','10010','11111','00010','00010'],
  '5': ['11111','10000','11110','00001','00001','10001','01110'],
  '6': ['00110','01000','10000','11110','10001','10001','01110'],
  '7': ['11111','00001','00010','00100','01000','01000','01000'],
  '8': ['01110','10001','10001','01110','10001','10001','01110'],
  '9': ['01110','10001','10001','01111','00001','00010','01100'],
  "'": ['11','11','01','10','00','00','00'],
  ':': ['0','0','1','0','1','0','0'],
  '.': ['0','0','0','0','0','0','1'],
  '-': ['000','000','000','111','000','000','000'],
  ' ': ['000','000','000','000','000','000','000'],
  'A': ['01110','10001','10001','11111','10001','10001','10001'],
  'B': ['11110','10001','10001','11110','10001','10001','11110'],
  'C': ['01110','10001','10000','10000','10000','10001','01110'],
  'D': ['11100','10010','10001','10001','10001','10010','11100'],
  'E': ['11111','10000','10000','11110','10000','10000','11111'],
  'F': ['11111','10000','10000','11110','10000','10000','10000'],
  'G': ['01110','10001','10000','10111','10001','10001','01111'],
  'J': ['00111','00010','00010','00010','00010','10010','01100'],
  'L': ['10000','10000','10000','10000','10000','10000','11111'],
  'M': ['10001','11011','10101','10101','10001','10001','10001'],
  'N': ['10001','10001','11001','10101','10011','10001','10001'],
  'O': ['01110','10001','10001','10001','10001','10001','01110'],
  'P': ['11110','10001','10001','11110','10000','10000','10000'],
  'R': ['11110','10001','10001','11110','10100','10010','10001'],
  'S': ['01111','10000','10000','01110','00001','00001','11110'],
  'T': ['11111','00100','00100','00100','00100','00100','00100'],
  'U': ['10001','10001','10001','10001','10001','10001','01110'],
  'V': ['10001','10001','10001','10001','10001','01010','00100'],
  'Y': ['10001','10001','01010','00100','00100','00100','00100']
};

const STYLE_FILM = { name: 'film', r: 0.45, core: '#ffa94a', glow: 'rgba(255,118,24,0.95)', blur: 1.5, hot: 'rgba(255,226,165,0.92)' };
const STYLE_VHS  = { name: 'vhs',  r: 0.40, core: '#f6f6f6', glow: 'rgba(255,255,255,0.55)', blur: 0.7, drop: 'rgba(0,0,0,0.6)' };

const textCache = new Map();
function dotText(str, pitch, st) {
  const key = str + '|' + pitch.toFixed(2) + '|' + st.name;
  const cached = textCache.get(key);
  if (cached) return cached;
  if (textCache.size > 60) textCache.clear();

  const dots = [];
  let col = 0;
  for (const ch of str) {
    const g = G[ch] || G[' '];
    const w = g[0].length;
    for (let r = 0; r < 7; r++) for (let c = 0; c < w; c++) if (g[r][c] === '1') dots.push(col + c, r);
    col += w + 1;
  }
  const cols = Math.max(1, col - 1);
  const pad = Math.ceil(pitch * 2.4);
  const cv = document.createElement('canvas');
  cv.width = Math.ceil(cols * pitch + pad * 2);
  cv.height = Math.ceil(7 * pitch + pad * 2);
  const x = cv.getContext('2d');
  const R = pitch * st.r;

  const pass = (rad, fill, blur, shadow, ox, oy) => {
    x.save();
    x.fillStyle = fill;
    if (blur) { x.shadowColor = shadow; x.shadowBlur = blur; }
    x.beginPath();
    for (let i = 0; i < dots.length; i += 2) {
      const px = pad + dots[i] * pitch + pitch / 2 + (ox || 0);
      const py = pad + dots[i + 1] * pitch + pitch / 2 + (oy || 0);
      x.moveTo(px + rad, py);
      x.arc(px, py, rad, 0, Math.PI * 2);
    }
    x.fill();
    x.restore();
  };
  if (st.drop) pass(R * 1.05, st.drop, pitch * 0.7, st.drop, pitch * 0.28, pitch * 0.28);
  pass(R, st.core, pitch * st.blur, st.glow);
  if (st.name === 'film') pass(R * 0.92, st.core, pitch * 0.6, st.glow);
  if (st.hot) pass(R * 0.5, st.hot, pitch * 0.35, st.hot);

  const out = { cv, pad, w: cols * pitch, h: 7 * pitch };
  textCache.set(key, out);
  return out;
}

/* 이미지 안에서 날짜를 놓을 위치(오른쪽 아래) */
function drawFilmStamp(ctx, W, H, date) {
  const short = Math.min(W, H);
  const pitch = short * 0.0054;
  const t = dotText(filmDateText(date), pitch, STYLE_FILM);
  const mx = short * 0.055, my = short * 0.05;
  ctx.drawImage(t.cv, W - mx - t.w - t.pad, H - my - t.h - t.pad);
}
function filmDateText(d) {
  const yy = String(d.getFullYear()).slice(-2);
  const mm = String(d.getMonth() + 1).padStart(2, ' ');
  const dd = String(d.getDate()).padStart(2, ' ');
  return "'" + yy + ' ' + mm + ' ' + dd;
}
const MONTHS = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
function vhsLines(d) {
  const h = d.getHours();
  const ap = h < 12 ? 'AM' : 'PM';
  const h12 = (h % 12) || 12;
  const t = ap + ' ' + String(h12).padStart(2, ' ') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0');
  const dt = MONTHS[d.getMonth()] + '.' + String(d.getDate()).padStart(2, ' ') + ' ' + d.getFullYear();
  return [t, dt];
}
function drawVhsStamp(ctx, W, H, date) {
  const short = Math.min(W, H);
  const long = Math.max(W, H);
  const pitch = short * 0.0062;
  const [l1, l2] = vhsLines(date);
  const a = dotText(l1, pitch, STYLE_VHS);
  const b = dotText(l2, pitch, STYLE_VHS);
  const mx = long * 0.055, my = long * 0.05;
  const gap = pitch * 4;
  const yb = H - my - b.h;
  const ya = yb - gap - a.h;
  ctx.drawImage(a.cv, mx - a.pad, ya - a.pad);
  ctx.drawImage(b.cv, mx - b.pad, yb - b.pad);
}

/* ---------------- 노이즈 표 ---------------- */
const NOISE_N = 1 << 16;
const NOISE = new Float32Array(NOISE_N);
for (let i = 0; i < NOISE_N; i++) NOISE[i] = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; // -1..1, 가운데 몰림

/* ---------------- FILM 사진 색감 (LUT) ---------------- */
const LUT = (() => {
  const gains = [0.972, 1.0, 1.034]; // 누런 기를 살짝 걷어 냄
  const t = [new Uint8ClampedArray(256), new Uint8ClampedArray(256), new Uint8ClampedArray(256)];
  for (let ch = 0; ch < 3; ch++) {
    for (let i = 0; i < 256; i++) {
      let x = Math.min(1, (i / 255) * gains[ch] * 1.05);        // 살짝 밝게
      let y = 1 - Math.pow(1 - x, 1.22);                          // 중간톤을 뽀얗게
      y = 0.032 + 0.948 * y;                                      // 검정은 살짝 들고, 하이라이트는 부드럽게
      t[ch][i] = Math.round(y * 255);
    }
  }
  return t;
})();

function processFilm(img, W, H) {
  const d = img.data;
  const lr = LUT[0], lg = LUT[1], lb = LUT[2];
  const sat = 0.88;
  const cx = new Float32Array(W), cy = new Float32Array(H);
  for (let x = 0; x < W; x++) { const u = (x / W - 0.5) * 2; cx[x] = u * u; }
  for (let y = 0; y < H; y++) { const v = (y / H - 0.5) * 2; cy[y] = v * v; }
  let n = (Math.random() * NOISE_N) | 0;
  const mask = NOISE_N - 1;
  let i = 0;
  for (let y = 0; y < H; y++) {
    const vy = cy[y];
    for (let x = 0; x < W; x++, i += 4) {
      let r = lr[d[i]], g = lg[d[i + 1]], b = lb[d[i + 2]];
      const l = 0.299 * r + 0.587 * g + 0.114 * b;
      r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat;
      const vig = 1 - 0.055 * (cx[x] + vy);
      const amp = 4 + 7 * (1 - l / 255);
      const nz = NOISE[(n += 7) & mask] * amp;
      const cn = NOISE[(n += 13) & mask] * 1.6;
      d[i] = (r * vig + nz - cn);
      d[i + 1] = (g * vig + nz);
      d[i + 2] = (b * vig + nz + cn);
    }
  }
}

/* ---------------- VHS 프레임 처리 ---------------- */
function processVhs(img, W, H, tick) {
  const d = img.data;
  const Y = new Float32Array(W), I = new Float32Array(W), Q = new Float32Array(W);
  const I2 = new Float32Array(W), Q2 = new Float32Array(W);
  let n = (Math.random() * NOISE_N) | 0;
  const mask = NOISE_N - 1;
  const bleed = 3, shift = 2;
  const switchRows = Math.max(3, (H * 0.022) | 0);
  const band = (tick * 0.6) % (H * 2.2) - H * 0.6; // 천천히 움직이는 트래킹 띠
  for (let y = 0; y < H; y++) {
    const row = y * W * 4;
    for (let x = 0, i = row; x < W; x++, i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      Y[x] = 0.299 * r + 0.587 * g + 0.114 * b;
      I[x] = 0.596 * r - 0.274 * g - 0.322 * b;
      Q[x] = 0.211 * r - 0.523 * g + 0.312 * b;
    }
    // 색 번짐: 색 신호만 가로로 흐리고 오른쪽으로 밀기
    let si = 0, sq = 0;
    for (let x = 0; x < W; x++) {
      si += I[x]; sq += Q[x];
      if (x >= bleed * 2 + 1) { si -= I[x - bleed * 2 - 1]; sq -= Q[x - bleed * 2 - 1]; }
      const tx = Math.min(W - 1, x - bleed + shift);
      if (tx >= 0) { I2[tx] = si / (bleed * 2 + 1); Q2[tx] = sq / (bleed * 2 + 1); }
    }
    for (let x = 0; x < Math.min(W, shift + bleed); x++) { I2[x] = I[x]; Q2[x] = Q[x]; }

    // 줄 흔들림
    let off = 0;
    if (y >= H - switchRows) off = 4 + ((NOISE[(n += 31) & mask] + 1) * 5) | 0; // 헤드 스위칭 잡음
    const inBand = Math.abs(y - band) < H * 0.025;
    if (inBand) off += (NOISE[(n += 17) & mask] * 2) | 0;
    const lineNoise = NOISE[(n += 3) & mask] * 2.5 + (inBand ? 10 : 0);

    for (let x = 0, i = row; x < W; x++, i += 4) {
      const sx = Math.min(W - 1, Math.max(0, x - off));
      let yy = Y[sx];
      yy = 14 + yy * 0.9;                                   // 검정은 뜨고 대비는 낮게
      yy += NOISE[(n += 5) & mask] * 9 + lineNoise;
      const ii = I2[sx] * 1.08 + 2.5, qq = Q2[sx] * 1.05 + 1.2;
      d[i]     = yy + 0.956 * ii + 0.621 * qq;
      d[i + 1] = yy - 0.272 * ii - 0.647 * qq;
      d[i + 2] = yy - 1.106 * ii + 1.703 * qq;
    }
  }
}

/* ---------------- 보관함 (IndexedDB, 기기 안) ---------------- */
const Store = {
  db: null,
  open() {
    if (this.db) return Promise.resolve(this.db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('retrocam', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('shots', { keyPath: 'id' });
      r.onsuccess = () => { this.db = r.result; res(this.db); };
      r.onerror = () => rej(r.error);
    });
  },
  async tx(mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction('shots', mode);
      const out = fn(t.objectStore('shots'));
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  },
  add(item) { return this.tx('readwrite', (s) => s.put(item)); },
  del(id) { return this.tx('readwrite', (s) => s.delete(id)); },
  all() { return this.tx('readonly', (s) => s.getAll()); }
};

/* ---------------- 상태 ---------------- */
const state = {
  mode: 'film',
  facing: 'environment',
  stream: null,
  started: false,
  busy: false,
  recording: false,
  recorder: null,
  chunks: [],
  recStart: 0,
  recTimer: 0,
  recSize: null,
  shots: [],
  urls: new Map(),
  current: null,
  raf: 0,
  tick: 0,
  zoom: 1,
  ratio: RATIOS_DEFAULT()
};
function RATIOS_DEFAULT() { const r = settings.get('ratio'); return ['3:4', '9:16', '1:1'].indexOf(r) >= 0 ? r : '3:4'; }

const el = {
  app: $('#app'), video: $('#video'), vhs: $('#vhs'), stamp: $('#stampPreview'), grain: $('#grain'),
  finder: $('#finder'), wrap: $('#finderWrap'), hudL: $('#hudL'), hudR: $('#hudR'), flash: $('#flash'),
  shutter: $('#btnShutter'), flip: $('#btnFlip'), gallery: $('#btnGallery'), count: $('#count'),
  modeTitle: $('#modeTitle'), topInfo: $('#topInfo'), toast: $('#toast'),
  ratio: $('#btnRatio'), zoom: $('#zoomPill')
};

const vhsLow = document.createElement('canvas');
const vhsLowCtx = vhsLow.getContext('2d', { willReadFrequently: true });
const vhsCtx = el.vhs.getContext('2d');
let scanPattern = null;

/* ---------------- 공통 도우미 ---------------- */
function toast(msg, ms) {
  el.toast.textContent = msg;
  el.toast.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.toast.classList.remove('show'), ms || 2200);
}
function isStandalone() { return window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches; }
function sourceSize() {
  const v = el.video;
  return { w: v.videoWidth || 1440, h: v.videoHeight || 1920 };
}
function isPortrait() {
  const s = sourceSize();
  if (el.video.videoWidth) return s.h >= s.w;
  return innerHeight >= innerWidth;
}
/* 화면 비율: 짧은 변 / 긴 변 */
const RATIOS = { '3:4': 3 / 4, '9:16': 9 / 16, '1:1': 1 };
const RATIO_ORDER = ['3:4', '9:16', '1:1'];
function currentRatio() { return RATIOS[state.ratio] || RATIOS['3:4']; }
/* 지금 비율(가로/세로)에 맞는 W/H */
function targetAR(portrait, ratioKey) {
  const r = RATIOS[ratioKey || state.ratio] || RATIOS['3:4'];
  return portrait ? r : 1 / r;
}
/* 원본 영상에서 가운데를 잘라 낼 영역 (줌 제외) */
function cropRect(ar) {
  const { w, h } = sourceSize();
  let sw = w, sh = h;
  if (w / h > ar) sw = h * ar; else sh = w / ar;
  return { sx: (w - sw) / 2, sy: (h - sh) / 2, sw, sh };
}
/* 줌까지 반영해 원본을 캔버스에 그리기 */
function drawSource(ctx, W, H) {
  const c = cropRect(W / H);
  const z = state.zoom;
  const sw = c.sw / z, sh = c.sh / z;
  const sx = c.sx + (c.sw - sw) / 2, sy = c.sy + (c.sh - sh) / 2;
  ctx.save();
  if (state.facing === 'user') { ctx.translate(W, 0); ctx.scale(-1, 1); }
  ctx.drawImage(el.video, sx, sy, sw, sh, 0, 0, W, H);
  ctx.restore();
}

/* ---------------- 줌 (두 손가락) ---------------- */
const ZOOM_MAX = 5;
function applyPreviewTransform() {
  const z = state.zoom;
  const mx = state.facing === 'user' ? -z : z;
  el.video.style.transform = 'scale(' + mx + ',' + z + ')';
}
function setZoom(z, show) {
  state.zoom = Math.min(ZOOM_MAX, Math.max(1, z));
  applyPreviewTransform();
  el.zoom.textContent = state.zoom.toFixed(1) + '×';
  el.zoom.hidden = !(show || state.zoom > 1.01);
}
function bindPinch() {
  let pinch = null;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  el.finder.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) { pinch = { d: dist(e.touches) || 1, z: state.zoom }; e.preventDefault(); }
  }, { passive: false });
  el.finder.addEventListener('touchmove', (e) => {
    if (pinch && e.touches.length === 2) { e.preventDefault(); setZoom(pinch.z * dist(e.touches) / pinch.d, true); }
  }, { passive: false });
  const end = (e) => { if (e.touches.length < 2 && pinch) { pinch = null; setZoom(state.zoom); } };
  el.finder.addEventListener('touchend', end);
  el.finder.addEventListener('touchcancel', end);
  // 아이폰 Safari의 페이지 확대 제스처 막기
  ['gesturestart', 'gesturechange'].forEach((n) => document.addEventListener(n, (e) => e.preventDefault(), { passive: false }));
  // 컴퓨터에서 확인할 때: Ctrl+휠
  el.finder.addEventListener('wheel', (e) => { if (e.ctrlKey) { e.preventDefault(); setZoom(state.zoom * Math.exp(-e.deltaY * 0.01), true); } }, { passive: false });
  el.zoom.addEventListener('click', () => setZoom(1));
}

/* ---------------- 비율 전환 ---------------- */
function setRatio(key) {
  if (state.recording || !RATIOS[key]) return;
  state.ratio = key;
  settings.set('ratio', key);
  el.ratio.textContent = key;
  el.ratio.setAttribute('aria-label', '화면 비율 ' + key + ', 눌러서 바꾸기');
  layout();
}

/* ---------------- 화면 배치 ---------------- */
function layout() {
  const W = el.wrap.clientWidth - 24, H = el.wrap.clientHeight;
  const ar = targetAR(isPortrait());
  let w = W, h = W / ar;
  if (h > H) { h = H; w = H * ar; }
  w = Math.max(100, Math.floor(w)); h = Math.max(100, Math.floor(h));
  el.finder.style.width = w + 'px';
  el.finder.style.height = h + 'px';
  drawStampPreview();
}
function drawStampPreview() {
  const c = el.stamp;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const W = Math.round(el.finder.clientWidth * dpr), H = Math.round(el.finder.clientHeight * dpr);
  if (!W || !H) return;
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  if (settings.get('stamp')) drawFilmStamp(ctx, W, H, new Date());
}
function updateTopInfo() {
  const now = new Date();
  el.topInfo.textContent = state.mode === 'film'
    ? filmDateText(now).replace(/ +/g, '.').replace("'.", "'")
    : vhsLines(now)[0];
}

/* ---------------- 카메라 ---------------- */
function stopStream() {
  if (state.stream) state.stream.getTracks().forEach((t) => t.stop());
  state.stream = null;
}
/* 마이크는 카메라와 따로 한 번만 켜 두고 계속 씁니다. (모드를 바꿀 때마다 다시 허용을 묻지 않도록) */
function audioLive() { return state.audio && state.audio.getAudioTracks().some((t) => t.readyState === 'live'); }
async function ensureAudio() {
  if (!settings.get('mic') || audioLive()) return;
  try { state.audio = await navigator.mediaDevices.getUserMedia({ audio: true, video: false }); }
  catch (e) { state.audio = null; toast('마이크 없이 녹화합니다'); }
}
function stopAudio() {
  if (state.audio) state.audio.getTracks().forEach((t) => t.stop());
  state.audio = null;
}
async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw Object.assign(new Error('nomedia'), { name: 'NoMedia' });
  }
  stopStream();
  const video = { facingMode: { ideal: state.facing }, width: { ideal: 1920 }, height: { ideal: 1440 }, frameRate: { ideal: 30 } };
  const stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
  state.stream = stream;
  el.video.srcObject = stream;
  setZoom(state.zoom);
  try { await el.video.play(); } catch (e) {}
  await new Promise((r) => { if (el.video.videoWidth) r(); else el.video.addEventListener('loadedmetadata', r, { once: true }); setTimeout(r, 1500); });
  layout();
  startLoop();
}
function explainError(e) {
  const n = e && e.name;
  if (n === 'NoMedia') return '이 브라우저에서는 카메라를 쓸 수 없어요. 카카오톡 등 앱 안의 브라우저라면, 오른쪽 아래 메뉴에서 “Safari로 열기”를 눌러 주세요.';
  if (n === 'NotAllowedError' || n === 'SecurityError') return '카메라 사용이 허용되지 않았어요. 아이폰 설정 → 앱 → Safari → 카메라를 “확인” 또는 “허용”으로 바꾼 뒤 다시 눌러 주세요.';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return '사용할 수 있는 카메라를 찾지 못했어요.';
  if (n === 'NotReadableError' || n === 'AbortError') return '다른 앱이 카메라를 쓰고 있어요. 다른 카메라 앱을 닫고 다시 눌러 주세요.';
  return '카메라를 켜지 못했어요. (' + (n || 'error') + ')';
}

/* ---------------- 그리기 루프 (VHS 미리보기 + 녹화 화면) ---------------- */
function vhsSizes() {
  const portrait = state.recSize ? state.recSize.portrait : isPortrait();
  const r = RATIOS[state.recSize ? state.recSize.ratio : state.ratio] || RATIOS['3:4'];
  const short = 540, long = Math.round(short / r / 4) * 4;
  const ow = portrait ? short : long, oh = portrait ? long : short;
  return { lw: ow / 2, lh: oh / 2, ow, oh, portrait };
}
function makeScanPattern(ctx) {
  const p = document.createElement('canvas');
  p.width = 4; p.height = 4;
  const x = p.getContext('2d');
  x.fillStyle = 'rgba(0,0,0,0.13)';
  x.fillRect(0, 0, 4, 1);
  x.fillRect(0, 2, 4, 1);
  return ctx.createPattern(p, 'repeat');
}
function renderVhsFrame() {
  const s = vhsSizes();
  if (vhsLow.width !== s.lw || vhsLow.height !== s.lh) { vhsLow.width = s.lw; vhsLow.height = s.lh; }
  if (el.vhs.width !== s.ow || el.vhs.height !== s.oh) { el.vhs.width = s.ow; el.vhs.height = s.oh; scanPattern = null; }
  if (el.video.readyState < 2) return;
  drawSource(vhsLowCtx, s.lw, s.lh);
  const img = vhsLowCtx.getImageData(0, 0, s.lw, s.lh);
  processVhs(img, s.lw, s.lh, state.tick);
  vhsLowCtx.putImageData(img, 0, 0);

  const c = vhsCtx;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.drawImage(vhsLow, 0, 0, s.ow, s.oh);
  // 살짝 번지는 빛
  c.globalAlpha = 0.18;
  c.globalCompositeOperation = 'screen';
  c.drawImage(vhsLow, -2, 0, s.ow + 4, s.oh);
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
  if (!scanPattern) scanPattern = makeScanPattern(c);
  c.fillStyle = scanPattern;
  c.fillRect(0, 0, s.ow, s.oh);
  if (settings.get('stamp')) drawVhsStamp(c, s.ow, s.oh, new Date());
}
function loop() {
  state.raf = requestAnimationFrame(loop);
  state.tick++;
  if (state.mode === 'vhs' || state.recording) renderVhsFrame();
}
function startLoop() { if (!state.raf) state.raf = requestAnimationFrame(loop); }
function stopLoop() { cancelAnimationFrame(state.raf); state.raf = 0; }

/* ---------------- 소리 ---------------- */
let audioCtx = null;
function beep() {
  if (!settings.get('sound')) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t = audioCtx.currentTime;
    [[2400, 0], [1800, 0.07]].forEach(([f, dt]) => {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'square'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + dt);
      g.gain.exponentialRampToValueAtTime(0.06, t + dt + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dt + 0.055);
      o.connect(g).connect(audioCtx.destination);
      o.start(t + dt); o.stop(t + dt + 0.06);
    });
  } catch (e) {}
}

/* ---------------- 사진 촬영 (FILM) ---------------- */
async function capturePhoto() {
  if (state.busy || el.video.readyState < 2) return;
  state.busy = true;
  el.shutter.disabled = true;
  beep();
  el.flash.classList.remove('go'); void el.flash.offsetWidth; el.flash.classList.add('go');
  const when = new Date();
  try {
    const crop = cropRect(targetAR(isPortrait()));
    const cropLong = Math.max(crop.sw, crop.sh);
    const k = Math.max(1280, Math.min(2048, cropLong)) / cropLong;
    const W = Math.round(crop.sw * k), H = Math.round(crop.sh * k);

    // 1) 조금 작게 담았다가 키워서 옛 디카처럼 살짝 부드럽게
    const small = document.createElement('canvas');
    small.width = Math.round(W * 0.62); small.height = Math.round(H * 0.62);
    const sc = small.getContext('2d');
    sc.imageSmoothingQuality = 'high';
    drawSource(sc, small.width, small.height);

    const out = document.createElement('canvas');
    out.width = W; out.height = H;
    const oc = out.getContext('2d', { willReadFrequently: true });
    oc.imageSmoothingEnabled = true;
    oc.imageSmoothingQuality = 'high';
    oc.drawImage(small, 0, 0, W, H);

    // 2) 색감·노이즈
    await new Promise((r) => setTimeout(r, 0));
    const img = oc.getImageData(0, 0, W, H);
    processFilm(img, W, H);
    oc.putImageData(img, 0, 0);

    // 3) 날짜 새기기 (파일 자체에 합성)
    if (settings.get('stamp')) drawFilmStamp(oc, W, H, when);

    const blob = await new Promise((r) => out.toBlob(r, 'image/jpeg', 0.92));
    if (!blob) throw new Error('toBlob');
    const thumb = await makeThumb(out);
    await addShot({ id: 'p' + when.getTime(), type: 'photo', mime: 'image/jpeg', blob, thumb, ts: when.getTime() });
  } catch (e) {
    console.error(e);
    toast('사진을 저장하지 못했어요');
  } finally {
    state.busy = false;
    el.shutter.disabled = false;
  }
}
function makeThumb(src) {
  const s = 300;
  const c = document.createElement('canvas');
  const k = s / Math.max(src.width, src.height);
  c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
}

/* ---------------- 동영상 녹화 (VHS) ---------------- */
function pickMime() {
  if (!window.MediaRecorder) return null;
  const list = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  for (const m of list) { try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) {} }
  return '';
}
function startRecording() {
  const mime = pickMime();
  if (mime === null || !el.vhs.captureStream) { toast('이 기기에서는 동영상 녹화를 지원하지 않아요', 3500); return; }
  state.recSize = { portrait: isPortrait(), ratio: state.ratio };
  renderVhsFrame();
  const vs = el.vhs.captureStream(30);
  const tracks = [...vs.getVideoTracks()];
  if (settings.get('mic') && audioLive()) tracks.push(...state.audio.getAudioTracks());
  const stream = new MediaStream(tracks);
  let rec;
  try {
    rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 4000000 } : { videoBitsPerSecond: 4000000 });
  } catch (e) {
    try { rec = new MediaRecorder(stream); } catch (e2) { toast('녹화를 시작하지 못했어요'); state.recSize = null; return; }
  }
  state.chunks = [];
  state.recorder = rec;
  const started = new Date();
  rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) state.chunks.push(ev.data); };
  rec.onstop = async () => {
    const type = (rec.mimeType || mime || 'video/mp4').split(';')[0];
    const blob = new Blob(state.chunks, { type });
    state.chunks = [];
    vs.getTracks().forEach((t) => t.stop());
    let thumb = null;
    try { thumb = await makeThumb(el.vhs); } catch (e) {}
    state.recSize = null;
    if (blob.size > 0) await addShot({ id: 'v' + started.getTime(), type: 'video', mime: type, blob, thumb, ts: started.getTime() });
    else toast('녹화된 내용이 없어요');
  };
  rec.start(1000);
  state.recording = true;
  state.recStart = Date.now();
  el.app.classList.add('recording');
  setModeButtonsEnabled(false);
  el.flip.disabled = true;
  el.ratio.disabled = true;
  updateRecHud();
  state.recTimer = setInterval(updateRecHud, 250);
}
function stopRecording() {
  if (!state.recording) return;
  state.recording = false;
  clearInterval(state.recTimer);
  el.app.classList.remove('recording');
  setModeButtonsEnabled(true);
  el.flip.disabled = false;
  el.ratio.disabled = false;
  try { state.recorder.stop(); } catch (e) {}
  updateHud();
}
function updateRecHud() {
  const s = Math.floor((Date.now() - state.recStart) / 1000);
  el.hudL.textContent = '● REC';
  el.hudR.textContent = Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
function updateHud() {
  if (state.recording) return;
  if (state.mode === 'film') {
    el.hudL.textContent = 'AUTO';
    el.hudR.textContent = state.shots.filter((s) => s.type === 'photo').length + ' SHOTS';
  } else {
    el.hudL.textContent = 'STBY';
    el.hudR.textContent = 'SP';
  }
}

/* ---------------- 보관함 ---------------- */
function urlFor(item, key) {
  const k = item.id + ':' + key;
  if (!state.urls.has(k)) state.urls.set(k, URL.createObjectURL(item[key]));
  return state.urls.get(k);
}
async function addShot(item) {
  state.shots.unshift(item);
  refreshThumb();
  updateHud();
  if (settings.get('autosave')) saveItem(item, true);
  try { await Store.add(item); } catch (e) { console.warn('store', e); toast('앱 보관함에 담지 못했어요. 바로 사진 앱에 저장해 주세요.', 3500); }
}
function refreshThumb() {
  const first = state.shots[0];
  el.gallery.style.backgroundImage = first && first.thumb ? 'url("' + urlFor(first, 'thumb') + '")' : '';
  el.count.textContent = state.shots.length ? String(state.shots.length) : '';
}
async function loadShots() {
  try {
    const all = await Store.all();
    all.sort((a, b) => b.ts - a.ts);
    state.shots = all;
  } catch (e) { state.shots = []; }
  refreshThumb();
  updateHud();
}
function openGallery() {
  const grid = $('#grid');
  grid.textContent = '';
  for (const item of state.shots) {
    const b = document.createElement('button');
    b.className = 'cell';
    if (item.thumb) b.style.backgroundImage = 'url("' + urlFor(item, 'thumb') + '")';
    b.setAttribute('aria-label', (item.type === 'photo' ? '사진 ' : '동영상 ') + new Date(item.ts).toLocaleString('ko-KR'));
    if (item.type === 'video') { const s = document.createElement('span'); s.className = 'badge'; s.textContent = 'VHS'; b.appendChild(s); }
    b.addEventListener('click', () => openViewer(item));
    grid.appendChild(b);
  }
  $('#empty').hidden = state.shots.length > 0;
  show('#gallery');
}
function openViewer(item) {
  state.current = item;
  const media = $('#media');
  media.textContent = '';
  if (item.type === 'photo') {
    const img = document.createElement('img');
    img.src = urlFor(item, 'blob');
    img.alt = '찍은 사진';
    media.appendChild(img);
    $('#saveHint').innerHTML = '공유 화면이 뜨면 <b>이미지 저장</b>을 누르세요.';
  } else {
    const v = document.createElement('video');
    v.src = urlFor(item, 'blob');
    v.controls = true; v.playsInline = true; v.setAttribute('playsinline', '');
    media.appendChild(v);
    $('#saveHint').innerHTML = '공유 화면이 뜨면 <b>비디오 저장</b>을 누르세요.';
  }
  $('#viewerTitle').textContent = new Date(item.ts).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  show('#viewer');
}
function fileNameFor(item) {
  const d = new Date(item.ts);
  const p = (n) => String(n).padStart(2, '0');
  const base = (item.type === 'photo' ? 'FILM_' : 'VHS_') + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  const ext = item.type === 'photo' ? 'jpg' : (item.mime.indexOf('mp4') >= 0 ? 'mp4' : (item.mime.indexOf('quicktime') >= 0 ? 'mov' : 'webm'));
  return base + '.' + ext;
}
function saveCurrent() { return saveItem(state.current); }
/* 사진 앱(기기)에 저장: iOS는 웹이 사진 앱에 직접 쓰지 못해 공유 화면의 ‘이미지 저장’을 거칩니다. 인터넷 전송 없음. */
async function saveItem(item, auto) {
  if (!item) return;
  const file = new File([item.blob], fileNameFor(item), { type: item.mime });
  // 아이폰: 공유 화면 → ‘이미지 저장’/‘비디오 저장’으로 사진 앱에 넣습니다. (네트워크 전송 아님)
  if (navigator.canShare && navigator.share) {
    let ok = false;
    try { ok = navigator.canShare({ files: [file] }); } catch (e) {}
    if (ok) {
      try { await navigator.share({ files: [file] }); hideSaveBar(); return; }
      catch (e) {
        if (e && e.name === 'AbortError') return;
        if (auto) { showSaveBar(item); return; } // 손가락 터치가 아니라서 막힘 → 저장 버튼 띄우기
      }
    } else if (auto) { showSaveBar(item); return; }
  }
  if (auto) { showSaveBar(item); return; }
  // 대안: 파일로 내려받기 (파일 앱 → 다운로드 폴더)
  const a = document.createElement('a');
  a.href = urlFor(item, 'blob');
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  toast('파일로 저장했어요. 파일 앱의 다운로드 폴더를 확인하세요.', 3500);
}
async function deleteCurrent() {
  const item = state.current;
  if (!item) return;
  if (!confirm('이 ' + (item.type === 'photo' ? '사진' : '동영상') + '을 앱 보관함에서 지울까요?\n사진 앱에 이미 저장한 것은 지워지지 않아요.')) return;
  try { await Store.del(item.id); } catch (e) {}
  state.shots = state.shots.filter((s) => s.id !== item.id);
  for (const k of ['blob', 'thumb']) {
    const key = item.id + ':' + k;
    if (state.urls.has(key)) { URL.revokeObjectURL(state.urls.get(key)); state.urls.delete(key); }
  }
  state.current = null;
  refreshThumb();
  updateHud();
  hide('#viewer');
  if (!$('#gallery').hidden) openGallery();
}

/* ---------------- 바로 저장 버튼 ---------------- */
let saveBarItem = null, saveBarTimer = 0;
function showSaveBar(item) {
  saveBarItem = item;
  const bar = $('#saveBar');
  bar.querySelector('span').textContent = item.type === 'photo' ? '사진 앱에 저장' : '비디오를 사진 앱에 저장';
  bar.hidden = false;
  clearTimeout(saveBarTimer);
  saveBarTimer = setTimeout(hideSaveBar, 8000);
}
function hideSaveBar() { $('#saveBar').hidden = true; saveBarItem = null; clearTimeout(saveBarTimer); }

/* ---------------- 오버레이 ---------------- */
function show(sel) { $(sel).hidden = false; }
function hide(sel) {
  const node = $(sel);
  node.hidden = true;
  if (sel === '#viewer') { const v = node.querySelector('video'); if (v) v.pause(); }
}

/* ---------------- 모드 전환 ---------------- */
function setModeButtonsEnabled(on) { document.querySelectorAll('.mode').forEach((b) => { b.disabled = !on; }); }
async function setMode(mode) {
  if (mode === state.mode || state.recording) return;
  state.mode = mode;
  el.app.classList.toggle('mode-film', mode === 'film');
  el.app.classList.toggle('mode-vhs', mode === 'vhs');
  document.querySelectorAll('.mode').forEach((b) => {
    const on = b.dataset.mode === mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', String(on));
  });
  el.modeTitle.textContent = mode === 'film' ? 'FILM' : 'VHS';
  el.shutter.setAttribute('aria-label', mode === 'film' ? '사진 찍기' : '녹화 시작');
  updateTopInfo();
  updateHud();
  // 카메라는 다시 켜지 않습니다. VHS에서 처음 한 번만 마이크를 켭니다.
  if (mode === 'vhs' && state.started) await ensureAudio();
}

/* ---------------- 시작 ---------------- */
function makeGrain() {
  const c = document.createElement('canvas');
  c.width = c.height = 160;
  const x = c.getContext('2d');
  const img = x.createImageData(160, 160);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 128 + (Math.random() + Math.random() - 1) * 120;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  el.grain.style.backgroundImage = 'url("' + c.toDataURL('image/png') + '")';
}
function startScreenStamp() {
  const t = dotText(filmDateText(new Date()), 10, STYLE_FILM);
  const holder = $('#startStamp');
  holder.textContent = '';
  holder.appendChild(t.cv);
}

async function begin() {
  const btn = $('#btnStart');
  const err = $('#startErr');
  btn.disabled = true;
  btn.textContent = '카메라 켜는 중…';
  err.hidden = true;
  try {
    await startCamera();
    state.started = true;
    $('#start').hidden = true;
  } catch (e) {
    console.error(e);
    err.textContent = explainError(e);
    err.hidden = false;
    btn.textContent = '다시 시도';
  } finally {
    btn.disabled = false;
  }
}

function bind() {
  $('#btnStart').addEventListener('click', begin);
  el.ratio.addEventListener('click', () => setRatio(RATIO_ORDER[(RATIO_ORDER.indexOf(state.ratio) + 1) % RATIO_ORDER.length]));
  bindPinch();
  el.shutter.addEventListener('click', () => {
    if (!state.started) return;
    if (state.mode === 'film') capturePhoto();
    else if (state.recording) stopRecording();
    else startRecording();
  });
  el.flip.addEventListener('click', async () => {
    if (!state.started || state.recording) return;
    state.facing = state.facing === 'environment' ? 'user' : 'environment';
    state.zoom = 1;
    try { await startCamera(); } catch (e) { toast(explainError(e), 4000); }
  });
  document.querySelectorAll('.mode').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  el.gallery.addEventListener('click', () => { if (!state.recording) openGallery(); });
  $('#btnSettings').addEventListener('click', () => { if (!state.recording) show('#settings'); });
  $('#btnSave').addEventListener('click', saveCurrent);
  $('#saveBar').addEventListener('click', () => { const it = saveBarItem; hideSaveBar(); saveItem(it); });
  $('#btnDelete').addEventListener('click', deleteCurrent);
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => hide('#' + b.closest('.overlay').id)));
  $('#settings').addEventListener('click', (e) => { if (e.target.id === 'settings') hide('#settings'); });

  const optStamp = $('#optStamp'), optSound = $('#optSound'), optMic = $('#optMic'), optAuto = $('#optAuto');
  optAuto.checked = settings.get('autosave');
  optAuto.addEventListener('change', () => settings.set('autosave', optAuto.checked));
  optStamp.checked = settings.get('stamp');
  optSound.checked = settings.get('sound');
  optMic.checked = settings.get('mic');
  optStamp.addEventListener('change', () => { settings.set('stamp', optStamp.checked); drawStampPreview(); });
  optSound.addEventListener('change', () => settings.set('sound', optSound.checked));
  optMic.addEventListener('change', async () => {
    settings.set('mic', optMic.checked);
    if (!optMic.checked) stopAudio();
    else if (state.started && state.mode === 'vhs') await ensureAudio();
  });

  addEventListener('resize', layout);
  addEventListener('orientationchange', () => setTimeout(layout, 300));

  // 앱을 내리면 카메라를 끄고, 돌아오면 다시 켭니다. (아이폰은 백그라운드에서 카메라를 멈춥니다)
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) {
      if (state.recording) stopRecording();
      stopStream();
      stopAudio();
      stopLoop();
    } else if (state.started) {
      try { await startCamera(); if (state.mode === 'vhs') await ensureAudio(); } catch (e) {
        state.started = false;
        $('#start').hidden = false;
        $('#startErr').textContent = explainError(e);
        $('#startErr').hidden = false;
      }
    }
  });

  setInterval(() => { updateTopInfo(); if (state.mode === 'film') drawStampPreview(); }, 30000);
}

function init() {
  $('#verInfo').textContent = '레트로 캠 ' + APP_VERSION + ' · 외부 통신 없음';
  makeGrain();
  startScreenStamp();
  bind();
  setRatio(state.ratio);
  setZoom(1);
  updateTopInfo();
  layout();
  loadShots();
  if (!isStandalone() && /iPhone|iPad|iPod/.test(navigator.userAgent)) $('#installHint').hidden = false;
  if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') {
    navigator.serviceWorker && navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();

// 테스트용으로만 노출 (네트워크와 무관)
window.__retro = { state, capturePhoto, startRecording, stopRecording, setMode, Store };
