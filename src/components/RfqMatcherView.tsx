import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  PackagePlus,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ConstructionCategory,
  ConstructionUnit,
  CurrencyCode,
  NavTab,
  Product,
  ShopSettings,
} from '../types';
import { formatMoney, getTotalStock } from '../utils/format';

interface RfqMatcherViewProps {
  products: Product[];
  settings: ShopSettings;
  displayCurrency: CurrencyCode;
  onApproveAndCreate: (params: {
    customerName: string;
    customerPhone?: string;
    projectTitle: string;
    branch: string;
    outputType: 'quotation' | 'boq';
    newStockItems: Array<{
      sku: string;
      name: string;
      category: ConstructionCategory;
      unit: ConstructionUnit;
      costPrice: number;
      sellingPrice: number;
    }>;
    quoteLines: Array<{
      productId?: string;
      sku: string;
      name: string;
      unit: ConstructionUnit;
      qty: number;
      unitPrice: number;
      isNewStock?: boolean;
    }>;
  }) => Promise<string | null>;
  onNavigate: (tab: NavTab) => void;
  onNotify: (msg: string) => void;
}

interface MatchedLine {
  id: string;
  rawText: string;
  requestedName: string;
  qty: number;
  unit: ConstructionUnit;
  matchedProductId: string | null;
  matchScore: number; // 0..100
  resolution: 'matched' | 'manual_match' | 'add_to_stock_on_approval' | 'quote_only';
  customSku: string;
  customCategory: ConstructionCategory;
  costPrice: number;
  sellingPrice: number;
}

const CATEGORIES: ConstructionCategory[] = [
  'Cement & Aggregates',
  'Steel & Rebar',
  'Timber & Roofing',
  'Plumbing & Drainage',
  'Electrical & Lighting',
  'Paint & Finishes',
  'Hardware & Tools',
];

const UNITS: ConstructionUnit[] = [
  'bag',
  'length',
  'sheet',
  'm³',
  'm²',
  'box',
  'kg',
  'litre',
  'roll',
  'each',
];

function normalizeTokens(str: string): string[] {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !['the', 'and', 'for', 'with', 'pcs', 'qty'].includes(w));
}

function inferUnit(text: string): ConstructionUnit {
  const lower = text.toLowerCase();
  if (/\bbags?\b/.test(lower)) return 'bag';
  if (/\blengths?\b|\b6m\b|\brebar\b|\bpipe\b/.test(lower)) return 'length';
  if (/\bsheets?\b|\bibr\b|\bplywood\b/.test(lower)) return 'sheet';
  if (/\bm3\b|\bm³\b|\bcubic\b|\bsand\b|\bstone\b/.test(lower)) return 'm³';
  if (/\bm2\b|\bm²\b|\btile\b/.test(lower)) return 'm²';
  if (/\bbox(es)?\b|\bcarton\b/.test(lower)) return 'box';
  if (/\bkg\b|\bkilos?\b/.test(lower)) return 'kg';
  if (/\blitres?\b|\bliters?\b|\b\d+l\b|\bpaint\b/.test(lower)) return 'litre';
  if (/\brolls?\b|\bcable\b|\bwire\b|\bdpc\b/.test(lower)) return 'roll';
  return 'each';
}

function inferCategory(text: string): ConstructionCategory {
  const lower = text.toLowerCase();
  if (/cement|pc15|sand|stone|brick|block|mortar/.test(lower)) return 'Cement & Aggregates';
  if (/rebar|y12|y10|y16|steel|angle|channel|weld|mesh|brickforce/.test(lower)) return 'Steel & Rebar';
  if (/ibr|roof|timber|truss|purlin|brandering|door|plywood|ceiling/.test(lower)) return 'Timber & Roofing';
  if (/pvc|pipe|elbow|valve|tap|geyser|toilet|sink|gutter|plumb/.test(lower)) return 'Plumbing & Drainage';
  if (/cable|wire|socket|switch|breaker|led|bulb|conduit|db box/.test(lower)) return 'Electrical & Lighting';
  if (/paint|primer|varnish|enamel|pva|thinners|putty|waterproof/.test(lower)) return 'Paint & Finishes';
  return 'Hardware & Tools';
}

function matchProduct(
  description: string,
  products: Product[]
): { product: Product | null; score: number } {
  const clean = description.trim().toLowerCase();
  if (!clean) return { product: null, score: 0 };

  // 1. Exact SKU or barcode match
  for (const p of products) {
    if (
      clean.includes(p.sku.toLowerCase()) ||
      (p.barcode && clean.includes(p.barcode.toLowerCase()))
    ) {
      return { product: p, score: 100 };
    }
  }

  // 2. Token overlap fuzzy matching
  const reqTokens = normalizeTokens(description);
  if (reqTokens.length === 0) return { product: null, score: 0 };

  let best: Product | null = null;
  let bestScore = 0;

  for (const p of products) {
    const pTokens = normalizeTokens(`${p.name} ${p.sku} ${p.category}`);
    let hits = 0;
    for (const rt of reqTokens) {
      if (pTokens.some((pt) => pt === rt || pt.includes(rt) || rt.includes(pt))) {
        hits += 1;
      }
    }
    const recall = hits / reqTokens.length;
    const precision = hits / Math.max(1, pTokens.length);
    const score = Math.round((recall * 0.72 + precision * 0.28) * 100);
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }

  if (best && bestScore >= 42) {
    return { product: best, score: bestScore };
  }
  return { product: null, score: bestScore };
}

function parseRawTextToLines(raw: string, products: Product[]): MatchedLine[] {
  const rawLines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 2 && !/^(item|description|qty|quantity|unit|#|no\.?)[,\t|]/i.test(l));

  return rawLines.map((line, idx) => {
    let qty = 1;
    let desc = line;
    let explicitUnit: ConstructionUnit | null = null;
    let explicitPrice: number | null = null;

    // Handle CSV / TSV / Pipe formatted BOQ lines
    const delim = line.includes('\t') ? '\t' : line.includes(',') ? ',' : line.includes('|') ? '|' : null;
    if (delim) {
      const cols = line.split(delim).map((c) => c.trim().replace(/^"|"$/g, ''));
      if (cols.length >= 2) {
        // Detect if first col is item number or qty
        const col0Num = Number(cols[0]);
        const col1Num = Number(cols[1]);
        const col2Num = Number(cols[2]);
        if (!Number.isNaN(col0Num) && col0Num > 0 && cols.length >= 2 && Number.isNaN(col1Num)) {
          // Format: qty, description, [unit], [rate]
          qty = col0Num;
          desc = cols[1];
          if (cols[2] && UNITS.includes(cols[2].toLowerCase() as ConstructionUnit)) {
            explicitUnit = cols[2].toLowerCase() as ConstructionUnit;
          }
          const lastNum = Number(cols[cols.length - 1]);
          if (cols.length >= 4 && !Number.isNaN(lastNum) && lastNum > 0) {
            explicitPrice = lastNum;
          }
        } else {
          // Format: description, qty, [unit], [rate] OR code, description, qty
          desc = cols[0];
          if (!Number.isNaN(col1Num) && col1Num > 0) {
            qty = col1Num;
            if (cols[2] && UNITS.includes(cols[2].toLowerCase() as ConstructionUnit)) {
              explicitUnit = cols[2].toLowerCase() as ConstructionUnit;
            }
          } else if (cols.length >= 3 && !Number.isNaN(col2Num) && col2Num > 0) {
            desc = `${cols[0]} ${cols[1]}`.trim();
            qty = col2Num;
          }
        }
      }
    } else {
      // Natural text / OCR line e.g. "50 bags PC15 cement", "30 x Y12 rebar 6m", "IBR sheets 0.4mm - 40"
      const leadQty = line.match(/^(\d+(?:\.\d+)?)\s*(?:x|×|bags?|lengths?|sheets?|rolls?|boxes?|kg|m3|m2|litres?|pcs?)?\s+(.+)$/i);
      const trailQty = line.match(/^(.+?)\s*[-–x×:]\s*(\d+(?:\.\d+)?)\s*(?:bags?|lengths?|sheets?|rolls?|boxes?|kg|pcs?)?$/i);
      if (leadQty) {
        qty = Math.max(1, Number(leadQty[1]));
        desc = leadQty[2].trim();
      } else if (trailQty) {
        desc = trailQty[1].trim();
        qty = Math.max(1, Number(trailQty[2]));
      }
    }

    const { product, score } = matchProduct(desc, products);
    const unit = product?.unit || explicitUnit || inferUnit(line);
    const autoSku = `NEW-${Math.floor(1000 + Math.random() * 9000)}`;

    return {
      id: `rfq-${idx}-${Date.now()}`,
      rawText: line,
      requestedName: desc,
      qty,
      unit,
      matchedProductId: product?.id || null,
      matchScore: score,
      resolution: product ? 'matched' : 'add_to_stock_on_approval',
      customSku: product?.sku || autoSku,
      customCategory: product?.category || inferCategory(desc),
      costPrice: product?.costPrice ?? Number(((explicitPrice || 12) * 0.72).toFixed(2)),
      sellingPrice: product?.sellingPrice ?? (explicitPrice || 12),
    };
  });
}

export const RfqMatcherView: React.FC<RfqMatcherViewProps> = ({
  products,
  settings,
  displayCurrency,
  onApproveAndCreate,
  onNavigate,
  onNotify,
}) => {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [branch, setBranch] = useState(settings.branches[0] || 'Main Yard');
  const [outputType, setOutputType] = useState<'quotation' | 'boq'>('quotation');

  const [rawInput, setRawInput] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [ocrProgress, setOcrProgress] = useState<number | null>(null);
  const [ocrStatus, setOcrStatus] = useState('');
  const [lines, setLines] = useState<MatchedLine[]>([]);
  const [saving, setSaving] = useState(false);

  const money = (usd: number) =>
    formatMoney(usd, displayCurrency, settings.exchangeRate);

  const runMatcher = (textToParse: string) => {
    const parsed = parseRawTextToLines(textToParse, products);
    setLines(parsed);
    const missing = parsed.filter((l) => !l.matchedProductId).length;
    onNotify(
      `Parsed ${parsed.length} items: ${parsed.length - missing} matched to stock, ${missing} missing (highlighted).`
    );
  };

  const handleBoqFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      setRawInput(text);
      runMatcher(text);
    };
    reader.readAsText(file);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setImagePreview(url);
    setOcrProgress(5);
    setOcrStatus('Loading OCR engine...');
    try {
      const Tesseract = await import('tesseract.js');
      const result = await Tesseract.recognize(file, 'eng', {
        logger: (m) => {
          if (m.status === 'recognizing text' && typeof m.progress === 'number') {
            setOcrProgress(Math.max(10, Math.round(m.progress * 100)));
            setOcrStatus(`Reading quotation photo... ${Math.round(m.progress * 100)}%`);
          }
        },
      });
      const extracted = result.data.text.trim();
      setRawInput(extracted);
      setOcrProgress(null);
      setOcrStatus('');
      if (extracted) {
        runMatcher(extracted);
      } else {
        onNotify('Could not read clear text from photo. You can type or edit items below.');
      }
    } catch {
      setOcrProgress(null);
      setOcrStatus('');
      onNotify('Photo scan failed. Please paste or type the material list below.');
    }
  };

  const loadSampleRfq = () => {
    const sample = [
      '120 bags Portland Cement 32.5N PC15',
      '45 lengths Deformed Rebar Y12 6m',
      '30 sheets IBR 0.4mm Chromadek Roof Sheets',
      '20 bags Waterproof Tile Adhesive 20kg',
      '15 each Solar Floodlight 200W IP66',
    ].join('\n');
    setCustomerName('Kudzai Civil & Structural Builders');
    setCustomerPhone('+263 77 248 9102');
    setProjectTitle('Borrowdale Cluster House — Phase 2');
    setRawInput(sample);
    runMatcher(sample);
  };

  const updateLine = (id: string, patch: Partial<MatchedLine>) => {
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const handleManualMatch = (lineId: string, productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) {
      updateLine(lineId, {
        matchedProductId: null,
        resolution: 'add_to_stock_on_approval',
      });
      return;
    }
    updateLine(lineId, {
      matchedProductId: prod.id,
      resolution: 'manual_match',
      unit: prod.unit,
      customSku: prod.sku,
      customCategory: prod.category,
      costPrice: prod.costPrice,
      sellingPrice: prod.sellingPrice,
    });
  };

  const stats = useMemo(() => {
    const matched = lines.filter((l) => l.matchedProductId).length;
    const toAdd = lines.filter(
      (l) => !l.matchedProductId && l.resolution === 'add_to_stock_on_approval'
    ).length;
    const quoteOnly = lines.filter(
      (l) => !l.matchedProductId && l.resolution === 'quote_only'
    ).length;
    const subtotal = lines.reduce((s, l) => s + l.qty * l.sellingPrice, 0);
    const vat = (subtotal * settings.vatRate) / 100;
    return { matched, toAdd, quoteOnly, subtotal, vat, total: subtotal + vat };
  }, [lines, settings.vatRate]);

  const handleSubmit = async (approveNewStock: boolean) => {
    if (lines.length === 0) return;
    if (!customerName.trim()) {
      onNotify('Enter the customer or contractor name first.');
      return;
    }
    setSaving(true);
    const newStockItems = approveNewStock
      ? lines
          .filter(
            (l) =>
              !l.matchedProductId && l.resolution === 'add_to_stock_on_approval'
          )
          .map((l) => ({
            sku: l.customSku.trim() || `NEW-${Math.floor(1000 + Math.random() * 9000)}`,
            name: l.requestedName.trim(),
            category: l.customCategory,
            unit: l.unit,
            costPrice: Math.max(0, Number(l.costPrice) || 0),
            sellingPrice: Math.max(0, Number(l.sellingPrice) || 0),
          }))
      : [];

    const quoteLines = lines.map((l) => {
      const prod = l.matchedProductId
        ? products.find((p) => p.id === l.matchedProductId)
        : undefined;
      return {
        productId: prod?.id,
        sku: prod?.sku || l.customSku,
        name: prod?.name || l.requestedName,
        unit: prod?.unit || l.unit,
        qty: l.qty,
        unitPrice: l.sellingPrice,
        isNewStock: !prod && approveNewStock && l.resolution === 'add_to_stock_on_approval',
      };
    });

    const createdNo = await onApproveAndCreate({
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim() || undefined,
      projectTitle: projectTitle.trim() || 'Uploaded Quotation Request',
      branch,
      outputType,
      newStockItems,
      quoteLines,
    });
    setSaving(false);
    if (createdNo) {
      onNotify(
        approveNewStock && newStockItems.length > 0
          ? `Approved! Added ${newStockItems.length} new items to Inventory and created ${createdNo}.`
          : `Created ${createdNo} with ${quoteLines.length} line items.`
      );
      onNavigate(outputType === 'quotation' ? 'quotes' : 'boq');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Upload & Scan Panel */}
      <div className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Sparkles size={18} style={{ color: 'var(--accent)' }} />
            <h3 style={{ margin: 0 }}>
              Upload BOQ or Photo of Quotation Request
            </h3>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={loadSampleRfq}
          >
            Load Sample Contractor RFQ
          </button>
        </div>
        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <label
              style={{
                border: '1.5px dashed var(--accent)',
                borderRadius: 10,
                padding: 16,
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                cursor: 'pointer',
                background: 'var(--bg-subtle)',
              }}
            >
              <Camera size={24} style={{ color: 'var(--accent)', flexShrink: 0 }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                  Upload Photo of Quote Request
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  JPG, PNG, WebP — OCR scans items automatically
                </div>
              </div>
              <input
                type="file"
                accept="image/*"
                style={{ display: 'none' }}
                onChange={handleImageUpload}
              />
            </label>

            <label
              style={{
                border: '1.5px dashed var(--border-strong)',
                borderRadius: 10,
                padding: 16,
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                cursor: 'pointer',
                background: 'var(--bg-subtle)',
              }}
            >
              <FileSpreadsheet size={24} style={{ color: 'var(--info)', flexShrink: 0 }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                  Upload BOQ File (CSV / TXT)
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                  Quantity, Description, Unit, optional Rate
                </div>
              </div>
              <input
                type="file"
                accept=".csv,.txt,.tsv"
                style={{ display: 'none' }}
                onChange={handleBoqFileUpload}
              />
            </label>
          </div>

          {ocrProgress !== null && (
            <div style={{ padding: 12, background: 'var(--bg-subtle)', borderRadius: 8 }}>
              <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
                {ocrStatus}
              </div>
              <div style={{ height: 6, background: 'var(--border)', borderRadius: 999, overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${ocrProgress}%`,
                    height: '100%',
                    background: 'var(--accent)',
                    transition: 'width 0.2s',
                  }}
                />
              </div>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: imagePreview ? '220px 1fr' : '1fr', gap: 12 }}>
            {imagePreview && (
              <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden', background: '#000' }}>
                <img
                  src={imagePreview}
                  alt="Uploaded quote request"
                  style={{ width: '100%', height: 150, objectFit: 'contain' }}
                />
              </div>
            )}
            <div>
              <label className="field-label">
                Extracted / Pasted Material List (one item per line — edit if needed)
              </label>
              <textarea
                className="input"
                rows={4}
                placeholder={'Example:\n120 bags PC15 Cement\n45 lengths Y12 Rebar 6m\n20 bags Waterproof Tile Adhesive 20kg'}
                value={rawInput}
                onChange={(e) => setRawInput(e.target.value)}
                style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5 }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!rawInput.trim()}
                  onClick={() => runMatcher(rawInput)}
                >
                  <Search size={14} /> Match Against Inventory Stock
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Customer & Output Details + Match Results */}
      {lines.length > 0 && (
        <div className="panel">
          <div className="panel-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0 }}>Stock Matching Review</h3>
              <span className="badge success">
                <CheckCircle2 size={12} /> {stats.matched} Matched
              </span>
              {stats.toAdd + stats.quoteOnly > 0 && (
                <span className="badge danger">
                  <AlertTriangle size={12} /> {stats.toAdd + stats.quoteOnly} Missing from Stock
                </span>
              )}
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  {
                    id: `manual-${Date.now()}`,
                    rawText: '',
                    requestedName: 'New Requested Item',
                    qty: 1,
                    unit: 'each',
                    matchedProductId: null,
                    matchScore: 0,
                    resolution: 'add_to_stock_on_approval',
                    customSku: `NEW-${Math.floor(1000 + Math.random() * 9000)}`,
                    customCategory: 'Hardware & Tools',
                    costPrice: 10,
                    sellingPrice: 15,
                  },
                ])
              }
            >
              <Plus size={14} /> Add Line
            </button>
          </div>

          <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {/* Customer details */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
              <div>
                <label className="field-label">Customer / Contractor Name *</label>
                <input
                  className="input"
                  placeholder="e.g. Kudzai Builders"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">WhatsApp / Phone</label>
                <input
                  className="input"
                  placeholder="+263 77 ..."
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">Project / Site Title</label>
                <input
                  className="input"
                  placeholder="e.g. Stand 418 Roofing"
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">Branch & Output</label>
                <div style={{ display: 'flex', gap: 6 }}>
                  <select
                    className="input"
                    value={branch}
                    onChange={(e) => setBranch(e.target.value)}
                  >
                    {settings.branches.map((b) => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                  <select
                    className="input"
                    value={outputType}
                    onChange={(e) => setOutputType(e.target.value as 'quotation' | 'boq')}
                  >
                    <option value="quotation">Quotation</option>
                    <option value="boq">BOQ</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Matching Table */}
            <div className="table-wrap">
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>Requested Item</th>
                    <th style={{ width: 78 }}>Qty</th>
                    <th>Stock Match / Missing Item Action</th>
                    <th className="num" style={{ width: 105 }}>Unit Price</th>
                    <th className="num" style={{ width: 105 }}>Line Total</th>
                    <th style={{ width: 42 }}></th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((line) => {
                    const isMissing = !line.matchedProductId;
                    const matchedProd = line.matchedProductId
                      ? products.find((p) => p.id === line.matchedProductId)
                      : undefined;
                    const availStock = matchedProd ? getTotalStock(matchedProd) : 0;

                    return (
                      <tr
                        key={line.id}
                        style={{
                          background: isMissing
                            ? 'rgba(220, 38, 38, 0.06)'
                            : undefined,
                        }}
                      >
                        <td>
                          <input
                            className="input"
                            style={{ fontWeight: 600, fontSize: 13 }}
                            value={line.requestedName}
                            onChange={(e) =>
                              updateLine(line.id, { requestedName: e.target.value })
                            }
                          />
                          <div style={{ display: 'flex', gap: 6, marginTop: 4, alignItems: 'center' }}>
                            {isMissing ? (
                              <span className="badge danger">
                                <AlertTriangle size={11} /> Missing from Stock
                              </span>
                            ) : (
                              <span className="badge success">
                                <CheckCircle2 size={11} />{' '}
                                {line.resolution === 'manual_match'
                                  ? 'Manually Matched'
                                  : `${line.matchScore}% Match`}{' '}
                                · {availStock} {matchedProd?.unit} in stock
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            className="input"
                            value={line.qty}
                            onChange={(e) =>
                              updateLine(line.id, {
                                qty: Math.max(1, Number(e.target.value) || 1),
                              })
                            }
                          />
                        </td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <select
                              className="input"
                              value={line.matchedProductId || ''}
                              onChange={(e) =>
                                handleManualMatch(line.id, e.target.value)
                              }
                            >
                              <option value="">
                                — Not in stock (choose manual match or add below) —
                              </option>
                              {products.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.sku} · {p.name} ({formatMoney(p.sellingPrice, 'USD', 1)}/{p.unit})
                                </option>
                              ))}
                            </select>

                            {isMissing && (
                              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                                <select
                                  className="input"
                                  style={{ maxWidth: 230, fontSize: 12 }}
                                  value={line.resolution}
                                  onChange={(e) =>
                                    updateLine(line.id, {
                                      resolution: e.target.value as MatchedLine['resolution'],
                                    })
                                  }
                                >
                                  <option value="add_to_stock_on_approval">
                                    + Add to Stock after Customer Approval
                                  </option>
                                  <option value="quote_only">
                                    Special Order (Quote Only)
                                  </option>
                                </select>
                                {line.resolution === 'add_to_stock_on_approval' && (
                                  <>
                                    <input
                                      className="input"
                                      style={{ width: 105, fontSize: 12 }}
                                      placeholder="SKU"
                                      value={line.customSku}
                                      onChange={(e) =>
                                        updateLine(line.id, { customSku: e.target.value })
                                      }
                                    />
                                    <select
                                      className="input"
                                      style={{ width: 150, fontSize: 12 }}
                                      value={line.customCategory}
                                      onChange={(e) =>
                                        updateLine(line.id, {
                                          customCategory: e.target.value as ConstructionCategory,
                                        })
                                      }
                                    >
                                      {CATEGORIES.map((c) => (
                                        <option key={c} value={c}>{c}</option>
                                      ))}
                                    </select>
                                    <select
                                      className="input"
                                      style={{ width: 82, fontSize: 12 }}
                                      value={line.unit}
                                      onChange={(e) =>
                                        updateLine(line.id, {
                                          unit: e.target.value as ConstructionUnit,
                                        })
                                      }
                                    >
                                      {UNITS.map((u) => (
                                        <option key={u} value={u}>{u}</option>
                                      ))}
                                    </select>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="num">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            className="input"
                            style={{ textAlign: 'right' }}
                            value={line.sellingPrice}
                            onChange={(e) =>
                              updateLine(line.id, {
                                sellingPrice: Math.max(0, Number(e.target.value) || 0),
                                costPrice: Number(
                                  (Math.max(0, Number(e.target.value) || 0) * 0.72).toFixed(2)
                                ),
                              })
                            }
                          />
                        </td>
                        <td className="num" style={{ fontWeight: 700 }}>
                          {money(line.qty * line.sellingPrice)}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() =>
                              setLines((prev) => prev.filter((x) => x.id !== line.id))
                            }
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Summary & Action Buttons */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 12,
                paddingTop: 10,
                borderTop: '1px solid var(--border)',
              }}
            >
              <div style={{ fontSize: 13 }}>
                Subtotal: <strong>{money(stats.subtotal)}</strong> · VAT ({settings.vatRate}%):{' '}
                <strong>{money(stats.vat)}</strong> · Total:{' '}
                <strong style={{ fontSize: 16, color: 'var(--accent)' }}>
                  {money(stats.total)}
                </strong>
              </div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={saving}
                  onClick={() => handleSubmit(false)}
                >
                  {outputType === 'quotation' ? <FileText size={15} /> : <ClipboardList size={15} />}{' '}
                  Save {outputType === 'quotation' ? 'Quotation' : 'BOQ'} Only
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={saving}
                  onClick={() => handleSubmit(true)}
                >
                  <PackagePlus size={15} />{' '}
                  {saving
                    ? 'Processing...'
                    : stats.toAdd > 0
                    ? `Customer Approved: Add ${stats.toAdd} New Item${stats.toAdd > 1 ? 's' : ''} to Stock & Create ${outputType === 'quotation' ? 'Quote' : 'BOQ'}`
                    : `Create ${outputType === 'quotation' ? 'Quotation' : 'BOQ'}`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {lines.length === 0 && (
        <div className="panel" style={{ padding: 28, textAlign: 'center', color: 'var(--text-muted)' }}>
          <Upload size={28} style={{ opacity: 0.45, marginBottom: 8 }} />
          <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: 4 }}>
            Upload a BOQ file, snap a photo of a quotation request, or paste items above
          </div>
          <div style={{ fontSize: 12.5 }}>
            Matched items pull your live shop prices and stock counts. Missing items are highlighted so you can manually match them or add them to Inventory upon customer approval.
          </div>
        </div>
      )}
    </div>
  );
};
