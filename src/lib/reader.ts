// Reads a photo, PDF or list, and works out the lines on it. The person always checks the result before anything is saved.
import type { Product } from '../types';

export async function readFile(file: File, say: (t: string) => void): Promise<string> {
  if (/\.(csv|txt|tsv)$/i.test(file.name) || file.type.startsWith('text/')) return file.text();
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    say('Reading the PDF…'); const pdf = await import('pdfjs-dist'); pdf.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    const d = await pdf.getDocument({ data: await file.arrayBuffer() }).promise; const out: string[] = []; const n = Math.min(d.numPages, 10);
    for (let i = 1; i <= n; i++) { const page = await d.getPage(i); const rows = new Map<number, { x: number; s: string }[]>(); for (const t of (await page.getTextContent()).items as { str: string; transform: number[] }[]) { if (!t.str?.trim()) continue; const y = Math.round(t.transform[5] / 4); const k = [y, y - 1, y + 1].find((v) => rows.has(v)) ?? y; rows.set(k, [...(rows.get(k) || []), { x: t.transform[4], s: t.str.trim() }]); }
      const text = [...rows].sort((a, b) => b[0] - a[0]).map(([, r]) => r.sort((a, b) => a.x - b.x).map((c) => c.s).join('  ')).join('\n');
      if (text.replace(/\s/g, '').length > 25) out.push(text); else { const vp = page.getViewport({ scale: 2 }); const cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; await page.render({ canvas: cv, canvasContext: cv.getContext('2d')!, viewport: vp }).promise; out.push(await ocr(cv, say)); } }
    return out.join('\n');
  }
  if (file.type.startsWith('image/')) return ocr(file, say);
  throw new Error('Use a photo, a PDF, or a CSV or text list');
}
async function ocr(src: File | HTMLCanvasElement, say: (t: string) => void) {
  say('Getting ready to read the photo…'); const T = await import('tesseract.js');
  const at = (p: string) => new URL(p, document.baseURI).href;
  const w = await fetch(at('ocr/eng.wasm')); if (!w.ok) throw new Error('The photo reader did not load. Check the internet'); const eng = { code: 'eng', data: new Uint8Array(await w.arrayBuffer()) }; // the word list, under a name every web host will serve
  const r = await T.recognize(src, [eng] as unknown as string, { workerPath: at('ocr/worker.min.js'), corePath: at('ocr'), workerBlobURL: false, logger: (m) => { if (m.status === 'recognizing text') say(`Reading the photo… ${Math.round((m.progress || 0) * 100)}%`); } }); return r.data.text;
}

const words = (s: string) => s.toLowerCase().replace(/(\d)\s*(kg|mm|m|l|ml|g|w|cm)\b/g, '$1$2').replace(/[^a-z0-9.]+/g, ' ').split(/\s+/).filter((w) => (w.length > 1 || /\d/.test(w)) && !['the', 'and', 'for', 'with', 'pcs', 'qty', 'each', 'of'].includes(w)).map((w) => w.replace(/s$/, ''));
/** the closest stock item. Sizes must agree: a 10 mm bar is never matched to a 12 mm one */
export function matchProduct(text: string, products: Product[]): { product: Product | null; score: number } {
  const low = ` ${text.toLowerCase().replace(/\s+/g, ' ')} `; for (const p of products) if ((p.sku.length > 2 && low.includes(` ${p.sku.toLowerCase()} `)) || (p.barcode && p.barcode.length > 5 && low.includes(p.barcode.toLowerCase()))) return { product: p, score: 100 };
  const a = words(text); if (!a.length) return { product: null, score: 0 }; let best: Product | null = null; let top = 0;
  for (const p of products) { const b = words(p.name); const hit = a.reduce((n, w) => n + Math.max(0, ...b.map((x) => (x === w ? 1 : w.length > 3 && x.length > 3 && !/\d/.test(w) && (x.startsWith(w) || w.startsWith(x)) ? (Math.abs(x.length - w.length) < 3 ? 0.9 : 0.45) : 0))), 0); const da = a.filter((w) => /\d/.test(w)); const db = b.filter((w) => /\d/.test(w)); const clash = da.length > 0 && db.length > 0 && !da.some((w) => db.includes(w)); const score = Math.round(((hit / a.length) * 0.6 + (hit / Math.max(1, b.length)) * 0.4) * 100) - (clash ? 40 : 0); if (score > top) { top = score; best = p; } }
  return top >= 50 ? { product: best, score: top } : { product: null, score: Math.max(0, top) };
}

export interface ReadLine { raw: string; name: string; qty: number; unitCost: number; productId: string | null; score: number }
export interface ReadPaper { lines: ReadLine[]; total?: number; vat?: number; number?: string; supplier?: string }
const money = (s: string) => Number(s.replace(/[$,\s]|US\$?|USD|ZWG|ZiG/gi, ''));
const NUM = /(?:US\$|\$|USD\s?)?-?\d{1,3}(?:[, ]\d{3})+(?:\.\d+)?|(?:US\$|\$|USD\s?)?-?\d+(?:\.\d+)?/g;
/** a supplier's quotation or invoice: item, quantity, price, total */
export function readSupplierPaper(text: string, products: Product[], suppliers: string[]): ReadPaper {
  const out: ReadPaper = { lines: [] }; const low = text.toLowerCase(); out.supplier = suppliers.filter((s) => s.length > 2 && low.includes(s.toLowerCase())).sort((a, b) => b.length - a.length)[0];
  for (const rawLine of text.split(/\r?\n/)) { const raw = rawLine.replace(/[|"\t]/g, '  ').replace(/\s{3,}/g, '  ').trim(); if (raw.length < 3) continue; const l = raw.toLowerCase(); const nums = (raw.match(NUM) || []).map(money).filter((n) => Number.isFinite(n) && n >= 0);
    if (/\b(sub ?-?total|total|amount due|balance)\b/.test(l)) { if (!/sub/.test(l) && nums.length) out.total = nums[nums.length - 1]; continue; } if (/\bvat\b|\btax\b/.test(l) && !/(tax|vat) (invoice|no|reg)/.test(l)) { if (nums.length && nums[nums.length - 1] > 0 && !/%\s*$/.test(raw)) out.vat = nums[nums.length - 1]; continue; }
    const inv = raw.match(/\b(?:tax )?(?:invoice|inv|quote|quotation|ref)\s*(?:no\.?|number|#|:)*\s*[:#]?\s*([A-Z0-9][A-Z0-9/-]{2,})/i); if (inv && /\d/.test(inv[1]) && !out.number) { out.number = inv[1]; continue; } if (/\b(tel|phone|cell|date|tin|bp no|address|email|account|bank|page|thank|terms|branch)\b|www\.|@/.test(l) || !/[a-z]{3}/i.test(raw) || !nums.length) continue;
    let qty = 0, cost = 0, used: number[] = []; // three figures where the first two multiply to the third
    outer: for (let t = nums.length - 1; t >= 2; t--) for (let i = 0; i < t; i++) for (let j = 0; j < t; j++) { if (i === j || nums[i] <= 0 || nums[j] <= 0) continue; if (Math.abs(nums[i] * nums[j] - nums[t]) <= Math.max(0.02, nums[t] * 0.002)) { const [q, c] = i < j ? [nums[i], nums[j]] : [nums[j], nums[i]]; qty = q; cost = c; used = [q, c, nums[t]]; break outer; } }
    if (!qty) { const lead = raw.match(/^(\d+(?:\.\d+)?)\s*(?:x|×|bags?|lengths?|sheets?|rolls?|box(?:es)?|kg|m3|m2|litres?|pcs?|each)?\s+([a-z].*)$/i); if (lead) { qty = Number(lead[1]); used = [qty]; const rest = (lead[2].match(/(?:\$|US\$)?\d+\.\d{2}\b/g) || []).map(money); if (rest.length) { cost = rest.length > 1 && rest[rest.length - 1] > rest[0] ? rest[0] : rest[rest.length - 1]; used.push(...rest); } } else { const tail = nums.slice(-2); const dec = (raw.match(/\d+\.\d{2}\b/g) || []).map(money); if (tail.length === 2 && dec.length) { [qty, cost] = tail; used = tail; } else if (tail.length && /\b(x|qty)\b/.test(l)) { qty = tail[tail.length - 1]; used = [qty]; } else continue; } }
    if (!(qty > 0) || qty > 1e6) continue; let name = raw; for (const u of [...used].reverse()) { const s = [...name.matchAll(NUM)].reverse().find((m) => money(m[0]) === u); if (s) name = name.slice(0, s.index) + ' ' + name.slice(s.index! + s[0].length); } name = name.replace(/US\$|\$|USD/g, ' ').replace(/^\W*(\d{1,3}[.)]\s+)?/, '').replace(/\s+(x|×|@|=|bags?|each|pcs?|lengths?|sheets?|rolls?)\s*$/i, '').replace(/\s{2,}/g, ' ').replace(/[\s,;:@=x×-]+$/i, '').trim(); if (name.replace(/[^a-z]/gi, '').length < 3) continue;
    const m = matchProduct(name, products); out.lines.push({ raw, name: name.slice(0, 160), qty, unitCost: cost, productId: m.product?.id || null, score: m.score }); }
  return out;
}
