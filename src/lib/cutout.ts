// Takes the plain background off a logo or icon, on this device. The picture is not sent anywhere.
// It works from the edges inwards, so the same colour inside the logo stays unless the person asks for it to go too.
export interface Cut { ok: boolean; why?: string; canvas: HTMLCanvasElement; already?: boolean }
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
export async function openPicture(src: File | string): Promise<HTMLCanvasElement> {
  if (typeof src !== 'string' && !/^image\/(png|jpeg|webp)$/.test(src.type)) throw new Error('Use a PNG or JPG picture');
  const url = typeof src === 'string' ? src : URL.createObjectURL(src); const i = new Image(); i.src = url; try { await i.decode(); } catch { throw new Error('That picture could not be opened'); } finally { if (typeof src !== 'string') setTimeout(() => URL.revokeObjectURL(url), 1000); }
  const k = Math.min(1, 720 / Math.max(i.naturalWidth, i.naturalHeight)); const c = canvas(i.naturalWidth * k, i.naturalHeight * k); const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height); return c;
}
/** `reach`: how far from the background colour still counts as background, 5 to 120. `inside`: also clear that colour where the logo closes around it, as in the hole of an O */
export function cutOut(src: HTMLCanvasElement, reach = 36, inside = false): Cut {
  const w = src.width, h = src.height, n = w * h; const out = canvas(w, h); const g = out.getContext('2d', { willReadFrequently: true })!; g.drawImage(src, 0, 0); const im = g.getImageData(0, 0, w, h), d = im.data; const edge: number[] = []; for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x); for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  if (edge.filter((i) => d[i * 4 + 3] < 40).length > edge.length * 0.5) return { ok: true, already: true, canvas: trim(out) };
  // the background is the colour most of the edge has
  const bins = new Map<number, [number, number, number, number]>(); for (const i of edge) { const r = d[i * 4], q = d[i * 4 + 1], b = d[i * 4 + 2]; const k = ((r >> 4) << 8) | ((q >> 4) << 4) | (b >> 4); const t = bins.get(k) || [0, 0, 0, 0]; t[0]++; t[1] += r; t[2] += q; t[3] += b; bins.set(k, t); }
  const top = [...bins.values()].sort((a, b) => b[0] - a[0])[0]; let B = [top[1] / top[0], top[2] / top[0], top[3] / top[0]]; const far = (i: number, c = B) => Math.hypot(d[i * 4] - c[0], d[i * 4 + 1] - c[1], d[i * 4 + 2] - c[2]);
  const near = edge.filter((i) => far(i) < 40); B = [0, 1, 2].map((c) => near.reduce((s, i) => s + d[i * 4 + c], 0) / Math.max(1, near.length)); if (near.length < edge.length * 0.55) return { ok: false, why: 'The background is not one plain colour, so it was left as it is. Use a picture with a plain background.', canvas: src };
  const gone = new Uint8Array(n); const queue = new Int32Array(n); let head = 0, tail = 0; const add = (i: number) => { if (!gone[i] && (far(i) <= reach || d[i * 4 + 3] < 40)) { gone[i] = 1; queue[tail++] = i; } }; edge.forEach(add); if (inside) for (let i = 0; i < n; i++) add(i);
  while (head < tail) { const i = queue[head++], x = i % w; if (x) add(i - 1); if (x < w - 1) add(i + 1); if (i >= w) add(i - w); if (i < n - w) add(i + w); }
  // the thin line where logo and background are mixed: let the background part of the colour out, so no pale rim is left
  const rim = new Uint8Array(n); for (let round = 1; round <= 2; round++) for (let i = 0; i < n; i++) { if (gone[i] || rim[i]) continue; const x = i % w; const by = (j: number) => gone[j] || (rim[j] && rim[j] < round); if ((x && by(i - 1)) || (x < w - 1 && by(i + 1)) || (i >= w && by(i - w)) || (i < n - w && by(i + w))) rim[i] = round; }
  const away = new Float32Array(n); for (let i = 0; i < n; i++) away[i] = far(i); let left = 0; for (let i = 0; i < n; i++) { const p = i * 4; if (gone[i]) { d[p + 3] = 0; continue; } if (rim[i]) { const x = i % w, y = (i - x) / w; let most = 0; for (let yy = Math.max(0, y - 2); yy <= Math.min(h - 1, y + 2); yy++) for (let xx = Math.max(0, x - 2); xx <= Math.min(w - 1, x + 2); xx++) { const j = yy * w + xx; if (!gone[j] && away[j] > most) most = away[j]; } const a = Math.max(0.04, Math.min(1, away[i] / (most || 1))); if (a < 0.97) { for (let c = 0; c < 3; c++) d[p + c] = Math.max(0, Math.min(255, (d[p + c] - (1 - a) * B[c]) / a)); d[p + 3] = Math.round(d[p + 3] * a); } } left += d[p + 3] / 255; }
  if (left < n * 0.004) return { ok: false, why: 'Nothing would be left, because the whole picture is one colour. It was left as it is.', canvas: src };
  g.putImageData(im, 0, 0); return { ok: true, canvas: trim(out) };
}
/** cuts the empty space around it, so the logo fills its place */
function trim(c: HTMLCanvasElement): HTMLCanvasElement {
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height).data; let a = c.width, b = c.height, x1 = -1, y1 = -1; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 24) { if (x < a) a = x; if (x > x1) x1 = x; if (y < b) b = y; if (y > y1) y1 = y; }
  if (x1 < 0) return c; const pad = Math.round(Math.max(x1 - a, y1 - b) * 0.02) + 1; a = Math.max(0, a - pad); b = Math.max(0, b - pad); x1 = Math.min(c.width - 1, x1 + pad); y1 = Math.min(c.height - 1, y1 + pad); const o = canvas(x1 - a + 1, y1 - b + 1); o.getContext('2d')!.drawImage(c, a, b, o.width, o.height, 0, 0, o.width, o.height); return o;
}
/** the finished picture as a small PNG. The icon is square; the logo keeps its shape */
export function toPng(c: HTMLCanvasElement, kind: 'logo' | 'icon'): string {
  if (kind === 'icon') { const o = canvas(64, 64); const g = o.getContext('2d')!; g.imageSmoothingQuality = 'high'; const k = Math.min(64 / c.width, 64 / c.height); g.drawImage(c, (64 - c.width * k) / 2, (64 - c.height * k) / 2, c.width * k, c.height * k); return o.toDataURL('image/png'); }
  let k = Math.min(1, 320 / Math.max(c.width, c.height)); for (;;) { const o = canvas(c.width * k, c.height * k); const g = o.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height); const u = o.toDataURL('image/png'); if (u.length <= 95000 || k < 0.1) return u; k *= 0.8; }
}
