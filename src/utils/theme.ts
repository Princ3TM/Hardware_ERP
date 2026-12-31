// OKLCH logo colour extraction with WCAG contrast guarantee
export type ThemeColors = {
  primary: string;
  primaryHover: string;
  sidebar: string;
  soft: string;
  border: string;
};

type RGB = [number, number, number];

const lin = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const gam = (v: number) =>
  v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;

function toLch([r, g, b]: RGB) {
  const [R, G, B] = [r, g, b].map((v) => lin(v / 255));
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const C = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return {
    L: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    C: Math.hypot(A, C),
    h: Math.atan2(C, A),
  };
}

function rgbOf(L: number, C: number, h: number): RGB {
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const toHex = (L: number, C: number, h: number): string => {
  let c = C;
  let v = rgbOf(L, c, h);
  while (c > 0 && v.some((x) => x < -0.0005 || x > 1.0005)) {
    c = Math.max(0, c - 0.004);
    v = rgbOf(L, c, h);
  }
  return (
    '#' +
    v
      .map((x) =>
        Math.round(gam(Math.min(1, Math.max(0, x))) * 255)
          .toString(16)
          .padStart(2, '0')
      )
      .join('')
  );
};

export const hexRgb = (h: string): RGB =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;

const lum = (h: string): number => {
  const [r, g, b] = hexRgb(h).map((v) => lin(v / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export const contrastRatio = (a: string, b: string): number => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const carriesWhite = (L: number, C: number, h: number, need: number): string => {
  let curL = L;
  let v = toHex(curL, C, h);
  while (contrastRatio(v, '#ffffff') < need && curL > 0.1) {
    curL -= 0.01;
    v = toHex(curL, C, h);
  }
  return v;
};

export function buildThemeFromHex(mainHex: string): ThemeColors {
  const m = toLch(hexRgb(mainHex));
  const c = m.C < 0.025 ? m.C : Math.min(Math.max(m.C, 0.06), 0.15);
  return {
    primary: carriesWhite(0.5, c, m.h, 4.6),
    primaryHover: carriesWhite(0.42, c, m.h, 6.0),
    sidebar: carriesWhite(0.24, c * 0.45, m.h, 12.0),
    soft: toHex(0.955, c * 0.22, m.h),
    border: toHex(0.84, c * 0.45, m.h),
  };
}

export function pickDominantColor(px: Uint8ClampedArray): string | null {
  const bins = Array.from({ length: 24 }, () => ({ w: 0, r: 0, g: 0, b: 0 }));
  let seen = 0;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 128) continue;
    const v: RGB = [px[i], px[i + 1], px[i + 2]];
    const { L, C, h } = toLch(v);
    if (L > 0.96 && C < 0.03) continue;
    seen++;
    if (C < 0.04) continue;
    const idx = Math.floor(((h + Math.PI) / (2 * Math.PI)) * 24) % 24;
    bins[idx].w += C;
    bins[idx].r += v[0] * C;
    bins[idx].g += v[1] * C;
    bins[idx].b += v[2] * C;
  }
  if (!seen) return null;
  const best = bins.sort((a, b) => b.w - a.w)[0];
  if (!best || best.w <= 0) return null;
  return (
    '#' +
    [best.r, best.g, best.b]
      .map((x) => Math.round(x / best.w).toString(16).padStart(2, '0'))
      .join('')
  );
}

/** Shrinks uploaded logo to compact PNG (< 80KB) and extracts its dominant brand colour */
export async function processShopLogo(
  file: File
): Promise<{ logoDataUrl: string; extractedHex: string | null }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a PNG or JPG image.');
  }
  const url = await new Promise<string>((ok, bad) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => bad(new Error('Could not read logo file.'));
    r.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((ok, bad) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => bad(new Error('Could not decode logo image.'));
    i.src = url;
  });
  const W = img.naturalWidth || 200;
  const H = img.naturalHeight || 200;
  let k = Math.min(1, 220 / Math.max(W, H));
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');
  let logoDataUrl = '';
  do {
    cv.width = Math.max(1, Math.round(W * k));
    cv.height = Math.max(1, Math.round(H * k));
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    logoDataUrl = cv.toDataURL('image/png');
    k *= 0.72;
  } while (logoDataUrl.length > 95000 && k > 0.15);

  const extractedHex = pickDominantColor(
    ctx.getImageData(0, 0, cv.width, cv.height).data
  );
  return { logoDataUrl, extractedHex };
}

/** a square 64 px icon for the browser tab */
export async function processFavicon(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error('Use a PNG or JPG picture');
  const bmp = await createImageBitmap(file); const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!; g.imageSmoothingQuality = 'high';
  const k = Math.min(64 / bmp.width, 64 / bmp.height); g.drawImage(bmp, (64 - bmp.width * k) / 2, (64 - bmp.height * k) / 2, bmp.width * k, bmp.height * k); return cv.toDataURL('image/png');
}
/** the browser tab: the company's own name and icon */
export function applyTab(name: string, icon?: string, page?: string) {
  document.title = [page, name || 'BuildForge'].filter(Boolean).join(' · ');
  const l = document.querySelector<HTMLLinkElement>('link[rel="icon"]'); const href = icon || './icon-192.svg'; if (l && l.getAttribute('href') !== href) { l.type = icon ? 'image/png' : 'image/svg+xml'; l.href = href; }
}

export function applyBrandColor(hex?: string) {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return;
  const t = buildThemeFromHex(hex);
  const root = document.documentElement;
  root.style.setProperty('--accent', t.primary);
  root.style.setProperty('--accent-hover', t.primaryHover);
  root.style.setProperty('--accent-soft', t.soft);
  root.style.setProperty('--accent-border', t.border);
  root.style.setProperty('--bg-sidebar', t.sidebar);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.sidebar);
}

export interface DeviceDisplayPrefs {
  theme: 'light' | 'dark';
  density: 'comfortable' | 'compact';
}

const DEVICE_PREFS_KEY = 'buildforge_device_prefs';

export function loadDevicePrefs(): DeviceDisplayPrefs {
  try {
    const raw = localStorage.getItem(DEVICE_PREFS_KEY);
    if (!raw) return { theme: 'light', density: 'comfortable' };
    const parsed = JSON.parse(raw) as Partial<DeviceDisplayPrefs>;
    return {
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
      density: parsed.density === 'compact' ? 'compact' : 'comfortable',
    };
  } catch {
    return { theme: 'light', density: 'comfortable' };
  }
}

export function saveDevicePrefs(prefs: DeviceDisplayPrefs) {
  try {
    localStorage.setItem(DEVICE_PREFS_KEY, JSON.stringify(prefs));
    window.dispatchEvent(new CustomEvent('buildforge-prefs-changed', { detail: prefs }));
  } catch {
    // ignore storage errors
  }
}

export function applyUiCustomisation(
  settings: { erpConfig?: Record<string, unknown>; brandColor?: string },
  devicePrefs: DeviceDisplayPrefs
) {
  const root = document.documentElement;
  const cfg = (settings.erpConfig || {}) as Record<string, unknown>;
  const style = cfg.uiStyle === 'classic' ? 'classic' : 'modern';
  const anim = (cfg.animations || {}) as {
    website?: boolean;
    tillAndBackoffice?: boolean;
    movingDashboards?: boolean;
  };
  const loader =
    cfg.loadingAnimation === 'saw_gear' || cfg.loadingAnimation === 'classic_spinner'
      ? cfg.loadingAnimation
      : 'brick_crane';

  root.dataset.theme = devicePrefs.theme;
  root.dataset.density = devicePrefs.density;
  root.dataset.style = style;
  root.dataset.animUi = anim.tillAndBackoffice === false ? 'off' : 'on';
  root.dataset.animDash = anim.movingDashboards === false ? 'off' : 'on';
  root.dataset.animWeb = anim.website === false ? 'off' : 'on';
  root.dataset.loader = loader;

  if (settings.brandColor) applyBrandColor(settings.brandColor);
}

