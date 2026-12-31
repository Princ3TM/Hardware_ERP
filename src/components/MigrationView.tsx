import React, { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import type {
  ConstructionCategory,
  ConstructionUnit,
  Contractor,
  Product,
  ShopSettings,
  Supplier,
} from '../types';

type SourceSystem = 'zoho' | 'quickbooks' | 'pastel' | 'csv' | 'princebooks';
type ImportEntity = 'products' | 'contractors' | 'suppliers';

interface MigrationViewProps {
  settings: ShopSettings;
  products: Product[];
  contractors: Contractor[];
  suppliers: Supplier[];
  onBulkImport: (
    target: ImportEntity,
    records: Record<string, unknown>[]
  ) => Promise<number>;
  onNotify: (msg: string) => void;
}

const VALID_CATEGORIES: ConstructionCategory[] = [
  'Cement & Aggregates',
  'Steel & Rebar',
  'Timber & Roofing',
  'Plumbing & Drainage',
  'Electrical & Lighting',
  'Paint & Finishes',
  'Hardware & Tools',
];

const VALID_UNITS: ConstructionUnit[] = [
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

function parseDelimitedText(text: string): { headers: string[]; rows: string[][] } {
  const clean = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!clean) return { headers: [], rows: [] };
  const firstLine = clean.split('\n')[0] || '';
  const delimiter = firstLine.includes('\t') ? '\t' : ',';

  const parseLine = (line: string): string[] => {
    const cells: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  };

  const lines = clean.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const headers = parseLine(lines[0]);
  const rows = lines.slice(1).map(parseLine);
  return { headers, rows };
}

function guessMapping(
  headers: string[],
  entity: ImportEntity
): Record<string, string> {
  const find = (patterns: RegExp[]): string => {
    for (const pat of patterns) {
      const hit = headers.find((h) => pat.test(h.toLowerCase()));
      if (hit) return hit;
    }
    return '';
  };

  if (entity === 'products') {
    return {
      sku: find([/^sku$/, /item.?code/, /code/, /barcode/]),
      name: find([/item.?name/, /product/, /description/, /^name$/, /title/]),
      category: find([/category/, /group/, /department/]),
      unit: find([/^unit/, /uom/, /measure/]),
      sellingPrice: find([/rate/, /sell/, /sales.?price/, /price/]),
      costPrice: find([/purchase.?rate/, /cost/, /buy/]),
      stock: find([/stock/, /qty/, /quantity/, /on.?hand/]),
      reorderLevel: find([/reorder/, /min.?stock/]),
      supplierName: find([/vendor/, /supplier/]),
    };
  }
  if (entity === 'contractors') {
    return {
      companyName: find([/customer/, /company/, /account.?name/, /^name$/]),
      contactPerson: find([/contact/, /person/, /first.?name/]),
      phone: find([/phone/, /mobile/, /tel/, /whatsapp/]),
      activeSite: find([/site/, /address/, /billing/]),
      creditLimit: find([/credit.?limit/, /limit/]),
      currentBalance: find([/balance/, /owes/, /receivable/, /outstanding/]),
      paymentTermsDays: find([/terms/, /days/]),
    };
  }
  return {
    name: find([/vendor/, /supplier/, /company/, /^name$/]),
    category: find([/category/, /specialty/, /group/]),
    contactName: find([/contact/, /person/]),
    phone: find([/phone/, /mobile/, /tel/]),
    leadTimeDays: find([/lead/, /days/]),
  };
}

function normalizeCategory(raw: string): ConstructionCategory {
  const lower = (raw || '').toLowerCase();
  if (lower.includes('cement') || lower.includes('sand') || lower.includes('agg'))
    return 'Cement & Aggregates';
  if (lower.includes('steel') || lower.includes('rebar') || lower.includes('iron'))
    return 'Steel & Rebar';
  if (lower.includes('timber') || lower.includes('roof') || lower.includes('wood'))
    return 'Timber & Roofing';
  if (lower.includes('plumb') || lower.includes('pvc') || lower.includes('pipe'))
    return 'Plumbing & Drainage';
  if (lower.includes('elec') || lower.includes('cable') || lower.includes('light'))
    return 'Electrical & Lighting';
  if (lower.includes('paint') || lower.includes('pva') || lower.includes('finish'))
    return 'Paint & Finishes';
  const exact = VALID_CATEGORIES.find((c) => c.toLowerCase() === lower);
  return exact || 'Hardware & Tools';
}

function normalizeUnit(raw: string): ConstructionUnit {
  const lower = (raw || '').toLowerCase().trim();
  if (lower.includes('bag')) return 'bag';
  if (lower.includes('len') || lower === 'm') return 'length';
  if (lower.includes('sheet')) return 'sheet';
  if (lower.includes('m3') || lower.includes('m³') || lower.includes('cubic')) return 'm³';
  if (lower.includes('m2') || lower.includes('m²') || lower.includes('sqm')) return 'm²';
  if (lower.includes('box') || lower.includes('pack')) return 'box';
  if (lower.includes('kg')) return 'kg';
  if (lower.includes('lit') || lower === 'l') return 'litre';
  if (lower.includes('roll')) return 'roll';
  const exact = VALID_UNITS.find((u) => u === lower);
  return exact || 'each';
}

function toNum(v: string | undefined, fallback = 0): number {
  const cleaned = String(v || '').replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.max(0, n) : fallback;
}

const TEMPLATES: Record<ImportEntity, { filename: string; content: string }> = {
  products: {
    filename: 'buildforge-inventory-template.csv',
    content:
      'SKU,Item Name,Category Name,Unit,Purchase Rate,Rate,Stock On Hand,Reorder Level,Vendor Name\nCEM-325-50,Portland Cement 32.5N 50kg,Cement & Aggregates,bag,8.60,10.50,250,100,PPC Cement\nSTL-Y12-6M,Deformed Rebar Y12 x 6m,Steel & Rebar,length,6.40,8.90,140,80,SteelForce\nROF-IBR-36,IBR Sheet 0.4mm x 3.6m,Timber & Roofing,sheet,16.50,22.80,90,50,RoofTech\n',
  },
  contractors: {
    filename: 'buildforge-contractors-template.csv',
    content:
      'Customer Name,Contact Person,Phone,Site Address,Credit Limit,Opening Balance,Terms Days\nZimBuild Civil Contractors,T. Mupfumi,0772112233,Borrowdale Stand 112,10000,2450,30\nHighland Roofing Ltd,S. Ndlovu,0713445566,Msasa Park Plot 8,6000,0,14\n',
  },
  suppliers: {
    filename: 'buildforge-suppliers-template.csv',
    content:
      'Vendor Name,Category,Contact Person,Phone,Lead Time Days\nPPC Cement Zimbabwe,Cement & Aggregates,Farai Mutasa,+263 24 248 6100,2\nSteelForce Distributors,Steel & Rebar,Tendai Sibanda,+263 24 266 3201,3\n',
  },
};

export const MigrationView: React.FC<MigrationViewProps> = ({
  settings,
  products,
  contractors,
  suppliers,
  onBulkImport,
  onNotify,
}) => {
  const [source, setSource] = useState<SourceSystem>('zoho');
  const [entity, setEntity] = useState<ImportEntity>('products');
  const [targetBranch, setTargetBranch] = useState(
    settings.branches[0] || 'Main Yard'
  );
  const [rawText, setRawText] = useState('');
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [importing, setImporting] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);

  const parsed = useMemo(() => parseDelimitedText(rawText), [rawText]);

  const applyRawText = (text: string, targetEntity = entity) => {
    setRawText(text);
    const p = parseDelimitedText(text);
    setMapping(guessMapping(p.headers, targetEntity));
    setLastResult(null);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      if (file.name.toLowerCase().endsWith('.json')) {
        try {
          const json = JSON.parse(content);
          const list = Array.isArray(json)
            ? json
            : json.items || json.products || json.customers || json.contractors || [];
          if (Array.isArray(list) && list.length > 0) {
            const keys = Object.keys(list[0]);
            const csv = [
              keys.join(','),
              ...list.map((row: Record<string, unknown>) =>
                keys
                  .map((k) => `"${String(row[k] ?? '').replace(/"/g, '""')}"`)
                  .join(',')
              ),
            ].join('\n');
            applyRawText(csv);
            onNotify(`Loaded ${list.length} rows from ${file.name}.`);
            return;
          }
        } catch {
          onNotify('Could not parse JSON file. Please check the file format.');
          return;
        }
      }
      applyRawText(content);
      onNotify(`Loaded ${file.name}. Review column mapping below.`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const downloadTemplate = () => {
    const tpl = TEMPLATES[entity];
    const blob = new Blob([tpl.content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = tpl.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportBackupJson = () => {
    const backup = {
      exportedAt: new Date().toISOString(),
      shopName: settings.shopName,
      products,
      contractors,
      suppliers,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${settings.shopName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-backup.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('Exported full JSON backup of your shop data.');
  };

  const mappedRecords = useMemo(() => {
    const idx = (colName: string) =>
      colName ? parsed.headers.indexOf(colName) : -1;
    const cell = (row: string[], field: string) => {
      const i = idx(mapping[field]);
      return i >= 0 ? (row[i] || '').trim() : '';
    };

    const now = new Date().toISOString();
    if (entity === 'products') {
      return parsed.rows
        .map((row, i) => {
          const name = cell(row, 'name');
          if (!name) return null;
          const sku =
            cell(row, 'sku') ||
            `IMP-${String(i + 1).padStart(3, '0')}`;
          const stockQty = toNum(cell(row, 'stock'), 0);
          const branchStock: Record<string, number> = {};
          for (const b of settings.branches) branchStock[b] = 0;
          branchStock[targetBranch] = stockQty;
          return {
            sku: sku.slice(0, 40).toUpperCase(),
            name: name.slice(0, 140),
            category: normalizeCategory(cell(row, 'category')),
            unit: normalizeUnit(cell(row, 'unit')),
            costPrice: toNum(cell(row, 'costPrice'), 0),
            sellingPrice: toNum(cell(row, 'sellingPrice'), 0),
            reorderLevel: toNum(cell(row, 'reorderLevel'), 15),
            supplierName: (cell(row, 'supplierName') || 'Imported Supplier').slice(0, 120),
            branchStock,
            updatedAt: now,
          };
        })
        .filter(Boolean) as Record<string, unknown>[];
    }

    if (entity === 'contractors') {
      return parsed.rows
        .map((row) => {
          const companyName = cell(row, 'companyName');
          if (!companyName) return null;
          return {
            companyName: companyName.slice(0, 140),
            contactPerson: (cell(row, 'contactPerson') || companyName).slice(0, 100),
            phone: cell(row, 'phone').slice(0, 40),
            activeSite: (cell(row, 'activeSite') || 'Main Site').slice(0, 160),
            creditLimit: toNum(cell(row, 'creditLimit'), 5000),
            currentBalance: toNum(cell(row, 'currentBalance'), 0),
            paymentTermsDays: toNum(cell(row, 'paymentTermsDays'), 30),
            lastActivityDate: now.slice(0, 10),
            payments: [],
          };
        })
        .filter(Boolean) as Record<string, unknown>[];
    }

    return parsed.rows
      .map((row) => {
        const name = cell(row, 'name');
        if (!name) return null;
        return {
          name: name.slice(0, 140),
          category: normalizeCategory(cell(row, 'category')),
          contactName: (cell(row, 'contactName') || 'Sales Desk').slice(0, 100),
          phone: cell(row, 'phone').slice(0, 40),
          leadTimeDays: toNum(cell(row, 'leadTimeDays'), 3),
        };
      })
      .filter(Boolean) as Record<string, unknown>[];
  }, [parsed, mapping, entity, settings.branches, targetBranch]);

  const handleImport = async () => {
    if (mappedRecords.length === 0) {
      onNotify('No valid rows ready to import. Paste or upload CSV data first.');
      return;
    }
    setImporting(true);
    try {
      const count = await onBulkImport(entity, mappedRecords);
      if (count > 0) {
        const msg = `Successfully imported ${count} ${entity} into ${settings.shopName}.`;
        setLastResult(msg);
        onNotify(msg);
        setRawText('');
      }
    } finally {
      setImporting(false);
    }
  };

  const fieldsByEntity: Record<ImportEntity, [string, string][]> = {
    products: [
      ['sku', 'SKU / Item Code'],
      ['name', 'Item Name *'],
      ['category', 'Category'],
      ['unit', 'Unit (bag/length/m³)'],
      ['costPrice', 'Cost Price'],
      ['sellingPrice', 'Selling Price'],
      ['stock', 'Opening Stock Qty'],
      ['reorderLevel', 'Reorder Level'],
      ['supplierName', 'Supplier'],
    ],
    contractors: [
      ['companyName', 'Company / Customer *'],
      ['contactPerson', 'Contact Person'],
      ['phone', 'Phone'],
      ['activeSite', 'Site / Address'],
      ['creditLimit', 'Credit Limit'],
      ['currentBalance', 'Opening Balance Owed'],
      ['paymentTermsDays', 'Payment Terms (Days)'],
    ],
    suppliers: [
      ['name', 'Supplier Name *'],
      ['category', 'Category'],
      ['contactName', 'Contact Person'],
      ['phone', 'Phone'],
      ['leadTimeDays', 'Lead Time (Days)'],
    ],
  };

  return (
    <div>
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ArrowRightLeft size={17} color="#d45d1e" />
              Switch From Your Old System — Guided Migration Wizard
            </h2>
            <p className="panel-subtitle">
              Move items, opening stock, contractor balances, and suppliers from Zoho Books, QuickBooks, Sage Pastel, Excel, or PrinceBooks in minutes
            </p>
          </div>
          <button className="btn btn-sm" onClick={exportBackupJson}>
            <Download size={14} /> Export Shop Backup (JSON)
          </button>
        </div>

        <div className="panel-body">
          {/* Step 1: Source System & Target Entity */}
          <div className="form-grid" style={{ marginBottom: 18 }}>
            <div className="field">
              <label>1. Old System You Are Switching From</label>
              <select
                className="select"
                value={source}
                onChange={(e) => setSource(e.target.value as SourceSystem)}
              >
                <option value="zoho">Zoho Books / Zoho Inventory (CSV)</option>
                <option value="quickbooks">QuickBooks / Xero (CSV)</option>
                <option value="pastel">Sage Pastel / Tally (CSV)</option>
                <option value="princebooks">PrinceBooks Export (JSON / CSV)</option>
                <option value="csv">Excel / Google Sheets (CSV / Paste)</option>
              </select>
            </div>
            <div className="field">
              <label>2. Data Type to Import</label>
              <select
                className="select"
                value={entity}
                onChange={(e) => {
                  const next = e.target.value as ImportEntity;
                  setEntity(next);
                  setMapping(guessMapping(parsed.headers, next));
                }}
              >
                <option value="products">Inventory Items & Opening Stock</option>
                <option value="contractors">Customers / Contractors & Credit Balances</option>
                <option value="suppliers">Suppliers & Material Vendors</option>
              </select>
            </div>
            {entity === 'products' && (
              <div className="field">
                <label>3. Target Branch for Opening Stock</label>
                <select
                  className="select"
                  value={targetBranch}
                  onChange={(e) => setTargetBranch(e.target.value)}
                >
                  {settings.branches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Step 2: Upload, Template, or Paste */}
          <div
            style={{
              display: 'flex',
              gap: 10,
              flexWrap: 'wrap',
              alignItems: 'center',
              marginBottom: 12,
            }}
          >
            <label className="btn btn-dark" style={{ cursor: 'pointer' }}>
              <Upload size={14} /> Upload CSV or JSON File
              <input
                type="file"
                accept=".csv,.tsv,.txt,.json"
                hidden
                onChange={handleFileUpload}
              />
            </label>
            <button type="button" className="btn" onClick={downloadTemplate}>
              <FileSpreadsheet size={14} /> Download {entity} CSV Template
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => applyRawText(TEMPLATES[entity].content)}
            >
              Try With Sample {source.toUpperCase()} Rows
            </button>
          </div>

          <div className="field" style={{ marginBottom: 16 }}>
            <label>Or Paste Rows Directly From Excel / Zoho / QuickBooks Export</label>
            <textarea
              className="textarea mono"
              rows={5}
              placeholder="Paste CSV or tab-separated spreadsheet rows including the header row..."
              value={rawText}
              onChange={(e) => applyRawText(e.target.value)}
            />
          </div>

          {lastResult && (
            <div
              style={{
                background: 'var(--success-soft)',
                color: 'var(--success)',
                padding: '10px 14px',
                borderRadius: 8,
                fontSize: 13,
                fontWeight: 600,
                marginBottom: 14,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <CheckCircle2 size={16} /> {lastResult}
            </div>
          )}

          {/* Step 3: Auto Column Mapper */}
          {parsed.headers.length > 0 && (
            <div
              style={{
                border: '1px solid var(--border)',
                borderRadius: 10,
                padding: 16,
                background: 'var(--bg-surface-alt)',
                marginBottom: 16,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <strong style={{ fontSize: 14 }}>Smart Column Mapping</strong>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Detected {parsed.headers.length} columns and {mappedRecords.length} ready records
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={importing || mappedRecords.length === 0}
                  onClick={handleImport}
                >
                  <CheckCircle2 size={15} />
                  {importing
                    ? 'Importing...'
                    : `Import ${mappedRecords.length} Records into ${settings.shopName}`}
                </button>
              </div>

              <div className="form-grid" style={{ marginBottom: 14 }}>
                {fieldsByEntity[entity].map(([fieldKey, label]) => (
                  <div key={fieldKey} className="field">
                    <label>{label}</label>
                    <select
                      className="select"
                      value={mapping[fieldKey] || ''}
                      onChange={(e) =>
                        setMapping((prev) => ({
                          ...prev,
                          [fieldKey]: e.target.value,
                        }))
                      }
                    >
                      <option value="">-- Skip / Default --</option>
                      {parsed.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              {/* Preview First 5 Rows */}
              {mappedRecords.length > 0 && (
                <div className="table-wrap" style={{ background: '#fff', borderRadius: 8, border: '1px solid var(--border)' }}>
                  <table className="erp-table">
                    <thead>
                      <tr>
                        {entity === 'products' ? (
                          <>
                            <th>SKU</th>
                            <th>Material Name</th>
                            <th>Category</th>
                            <th>Unit</th>
                            <th className="num">Cost</th>
                            <th className="num">Selling</th>
                            <th className="num">Stock ({targetBranch})</th>
                          </>
                        ) : entity === 'contractors' ? (
                          <>
                            <th>Company</th>
                            <th>Contact</th>
                            <th>Phone</th>
                            <th className="num">Credit Limit</th>
                            <th className="num">Opening Balance</th>
                          </>
                        ) : (
                          <>
                            <th>Supplier</th>
                            <th>Category</th>
                            <th>Contact</th>
                            <th>Phone</th>
                          </>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {mappedRecords.slice(0, 5).map((rec, i) => (
                        <tr key={i}>
                          {entity === 'products' ? (
                            <>
                              <td className="mono">{String(rec.sku)}</td>
                              <td style={{ fontWeight: 600 }}>{String(rec.name)}</td>
                              <td>{String(rec.category)}</td>
                              <td className="mono">{String(rec.unit)}</td>
                              <td className="num">${Number(rec.costPrice).toFixed(2)}</td>
                              <td className="num">${Number(rec.sellingPrice).toFixed(2)}</td>
                              <td className="num">
                                {(rec.branchStock as Record<string, number>)[targetBranch] || 0}
                              </td>
                            </>
                          ) : entity === 'contractors' ? (
                            <>
                              <td style={{ fontWeight: 600 }}>{String(rec.companyName)}</td>
                              <td>{String(rec.contactPerson)}</td>
                              <td className="mono">{String(rec.phone)}</td>
                              <td className="num">${Number(rec.creditLimit).toFixed(2)}</td>
                              <td className="num">${Number(rec.currentBalance).toFixed(2)}</td>
                            </>
                          ) : (
                            <>
                              <td style={{ fontWeight: 600 }}>{String(rec.name)}</td>
                              <td>{String(rec.category)}</td>
                              <td>{String(rec.contactName)}</td>
                              <td className="mono">{String(rec.phone)}</td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
