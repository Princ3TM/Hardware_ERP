import React, { useMemo, useState } from 'react';
import { CheckCircle2, Upload } from 'lucide-react';
import { useErp } from '../lib/erp';

type ImportEntity = 'products' | 'contractors' | 'suppliers';

/** reads CSV or pasted rows, with commas and line breaks inside quotes left alone */
function parseDelimitedText(text: string): { headers: string[]; rows: string[][] } {
  const t = text.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n'); if (!t.trim()) return { headers: [], rows: [] }; const first = t.slice(0, t.indexOf('\n') < 0 ? undefined : t.indexOf('\n')); const sep = first.includes('\t') ? '\t' : (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const all: string[][] = []; let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"' && t[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; } else if (c === '"' && !cur.trim()) { q = true; cur = ''; } else if (c === sep) { row.push(cur.trim()); cur = ''; } else if (c === '\n') { row.push(cur.trim()); all.push(row); row = []; cur = ''; } else cur += c; }
  row.push(cur.trim()); all.push(row); const good = all.filter((r) => r.some((c) => c)); return { headers: good[0] || [], rows: good.slice(1) };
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
      sku: find([/^sku$/, /item.?code/, /^code$/]),
      barcode: find([/barcode/, /ean/, /upc/]),
      name: find([/item.?name/, /product/, /description/, /^name$/, /title/]),
      category: find([/category/, /group/, /department/]),
      unit: find([/^unit/, /uom/, /measure/]),
      sellingPrice: find([/^(selling.?|sales.?)?(rate|price)$/, /sell/, /sales.?price/, /^rate/]),
      tradePrice: find([/trade/, /wholesale/]),
      costPrice: find([/purchase.?(rate|price)/, /cost/, /buy/]),
      stock: find([/stock.?on.?hand/, /on.?hand/, /quantity/, /qty/, /^stock$/, /opening.?stock/]),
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
    openingBalance: find([/balance/, /payable/, /owe/]),
  };
}

/** a figure as it is in the file. Minus stays minus; something that is not a figure is reported, not guessed */
function toNum(v: string | undefined): number | string | undefined {
  const t = String(v ?? '').trim(); if (!t) return undefined; const m = /^\((.*)\)$/.test(t) ? `-${t.slice(1, -1)}` : t; const n = Number(m.replace(/^(USD|US\$|ZWG|ZWL|\$)\s*|\s*(USD|ZWG)$/i, '').replace(/^-\s*(USD|US\$|\$)\s*/i, '-').replace(/,/g, '')); return Number.isFinite(n) ? n : t;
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

export const MigrationView: React.FC = () => {
  const { store, s: settings, notify: onNotify } = useErp();
  const { products, contractors, suppliers } = store;
  const [entity, setEntity] = useState<ImportEntity>('products');
  const [targetBranch, setTargetBranch] = useState(
    settings.branches[0] || 'Main Yard'
  );
  const [rawText, setRawText] = useState('');
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [importing, setImporting] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const [leftOut, setLeftOut] = useState<{ row: number; name: string; why: string }[]>([]);
  const [sure, setSure] = useState(false);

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

  const mappedRecords = useMemo(() => {
    const idx = (colName: string) =>
      colName ? parsed.headers.indexOf(colName) : -1;
    const cell = (row: string[], field: string) => {
      const i = idx(mapping[field]);
      return i >= 0 ? (row[i] || '').trim() : '';
    };

    if (entity === 'products') return parsed.rows.map((row, i) => ({ row: i + 2, sku: cell(row, 'sku') || undefined, barcode: cell(row, 'barcode') || undefined, name: cell(row, 'name'), category: cell(row, 'category') || 'Hardware & Tools', unit: cell(row, 'unit').toLowerCase() || 'each', costPrice: toNum(cell(row, 'costPrice')), sellingPrice: toNum(cell(row, 'sellingPrice')), ...(cell(row, 'tradePrice') ? { tradePrice: toNum(cell(row, 'tradePrice')) } : {}), stock: toNum(cell(row, 'stock')), reorderLevel: toNum(cell(row, 'reorderLevel')), supplierName: cell(row, 'supplierName') })) as Record<string, unknown>[];
    if (entity === 'contractors') return parsed.rows.map((row, i) => ({ row: i + 2, companyName: cell(row, 'companyName'), contactPerson: cell(row, 'contactPerson'), phone: cell(row, 'phone'), activeSite: cell(row, 'activeSite'), creditLimit: toNum(cell(row, 'creditLimit')), openingBalance: toNum(cell(row, 'currentBalance')), paymentTermsDays: toNum(cell(row, 'paymentTermsDays')) ?? 30 })) as Record<string, unknown>[];
    return parsed.rows.map((row, i) => ({ row: i + 2, name: cell(row, 'name'), category: cell(row, 'category') || 'Hardware & Tools', contactName: cell(row, 'contactName'), phone: cell(row, 'phone'), leadTimeDays: toNum(cell(row, 'leadTimeDays')) ?? 3, openingBalance: toNum(cell(row, 'openingBalance')) })) as Record<string, unknown>[];
  }, [parsed, mapping, entity, settings.branches, targetBranch]);

  // what is wrong with the file, shown before anything is saved
  const problems = useMemo(() => { const out: { name: string; label: string }[] = []; const seen = new Map<string, number>(); const codes = new Map<string, number>(); const haveN = new Set((entity === 'products' ? products.map((p) => p.name) : entity === 'contractors' ? contractors.map((c) => c.companyName) : suppliers.map((x) => x.name)).map((x) => x.toLowerCase())); const haveC = new Set(products.map((p) => p.sku.toLowerCase()));
    for (const r of mappedRecords) { const n = String(r.name ?? r.companyName ?? '').trim(); const k = n.toLowerCase(); const at = `Row ${r.row}: ${n || '(no name)'}`; if (!n) { out.push({ name: at, label: 'No name' }); continue; } if (seen.has(k)) out.push({ name: at, label: `Same name as row ${seen.get(k)}` }); else seen.set(k, r.row as number); if (haveN.has(k)) out.push({ name: at, label: 'Already in BuildForge' }); if (entity === 'products') { const c = String(r.sku || '').toLowerCase(); if (c && codes.has(c)) out.push({ name: at, label: `Same code as row ${codes.get(c)}` }); else if (c) codes.set(c, r.row as number); if (c && haveC.has(c)) out.push({ name: at, label: 'Code already in BuildForge' }); if (!r.costPrice) out.push({ name: at, label: 'No cost price' }); if (!r.sellingPrice) out.push({ name: at, label: 'No selling price' }); if (typeof r.stock === 'number' && r.stock < 0) out.push({ name: at, label: `Stock below zero (${r.stock})` }); if (typeof r.costPrice === 'number' && typeof r.sellingPrice === 'number' && r.sellingPrice > 0 && r.sellingPrice < r.costPrice) out.push({ name: at, label: 'Sells below cost' }); } for (const f of ['costPrice', 'sellingPrice', 'stock', 'reorderLevel', 'creditLimit', 'openingBalance']) if (typeof r[f] === 'string') out.push({ name: at, label: `"${r[f]}" is not a figure` }); } return out; }, [mappedRecords, entity, products, contractors, suppliers]);
  const kinds = useMemo(() => { const m = new Map<string, number>(); for (const p of problems) { const k = p.label.replace(/ (as row|\().*$/, '').replace(/^".*" /, 'Something '); m.set(k, (m.get(k) || 0) + 1); } return [...m]; }, [problems]);
  const handleImport = async () => {
    if (mappedRecords.length === 0) { onNotify('Choose a file first.'); return; }
    setImporting(true);
    try { const r = await store.importRows(entity, mappedRecords, targetBranch); setLeftOut(r.left); setLastResult(`${r.added} added, ${r.left.length} left out.`); if (r.added) setRawText(''); setSure(false); } finally { setImporting(false); }
  };

  const fieldsByEntity: Record<ImportEntity, { name: string; label: string }[]> = {
    products: [
      { name: 'sku', label: 'SKU / Item Code' },
      { name: 'barcode', label: 'Barcode' },
      { name: 'name', label: 'Item Name *' },
      { name: 'category', label: 'Category' },
      { name: 'unit', label: 'Unit (bag/length/m³)' },
      { name: 'costPrice', label: 'Cost Price' },
      { name: 'sellingPrice', label: 'Selling Price' },
      { name: 'tradePrice', label: 'Trade Price' },
      { name: 'stock', label: 'Opening Stock Qty' },
      { name: 'reorderLevel', label: 'Reorder Level' },
      { name: 'supplierName', label: 'Supplier' },
    ],
    contractors: [
      { name: 'companyName', label: 'Company / Customer *' },
      { name: 'contactPerson', label: 'Contact Person' },
      { name: 'phone', label: 'Phone' },
      { name: 'activeSite', label: 'Site / Address' },
      { name: 'creditLimit', label: 'Credit Limit' },
      { name: 'currentBalance', label: 'Opening Balance Owed' },
      { name: 'paymentTermsDays', label: 'Payment Terms (Days)' },
    ],
    suppliers: [
      { name: 'name', label: 'Supplier Name *' },
      { name: 'category', label: 'Category' },
      { name: 'contactName', label: 'Contact Person' },
      { name: 'phone', label: 'Phone' },
      { name: 'leadTimeDays', label: 'Lead Time (Days)' },
      { name: 'openingBalance', label: 'We owe them' },
    ],
  };

  const show: { key: string; label: string }[] = entity === 'products' ? [{ key: 'sku', label: 'Code' }, { key: 'name', label: 'Item' }, { key: 'category', label: 'Category' }, { key: 'unit', label: 'Unit' }, { key: 'costPrice', label: 'Cost' }, { key: 'sellingPrice', label: 'Price' }, { key: 'stock', label: 'Stock' }] : entity === 'contractors' ? [{ key: 'companyName', label: 'Customer' }, { key: 'contactPerson', label: 'Contact' }, { key: 'phone', label: 'Phone' }, { key: 'creditLimit', label: 'Limit' }, { key: 'openingBalance', label: 'Owes' }] : [{ key: 'name', label: 'Supplier' }, { key: 'category', label: 'Category' }, { key: 'phone', label: 'Phone' }, { key: 'openingBalance', label: 'We owe' }];
  const steps = [{ id: 'products', label: 'Items and opening stock' }, { id: 'contractors', label: 'Customers and what they owe' }, { id: 'suppliers', label: 'Suppliers and what we owe' }] as const;
  return (
    <div>
      <div className="panel">
        <div className="panel-header"><div><h2 className="panel-title">Bring your data in</h2><p className="panel-subtitle">Export from Zoho Books, QuickBooks, Sage or Excel as CSV, then choose the file here. Your old system is not touched.</p></div></div>
        <div className="panel-body">
          <div className="tabs">{steps.map((x) => <button key={x.id} type="button" className={`tab-btn ${entity === x.id ? 'active' : ''}`} onClick={() => { setEntity(x.id); setMapping(guessMapping(parsed.headers, x.id)); setLeftOut([]); setLastResult(null); setSure(false); }}>{x.label}</button>)}</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end', margin: '14px 0' }}>
            <label className="btn btn-primary" style={{ cursor: 'pointer' }}><Upload size={14} /> Choose file<input type="file" accept=".csv,.tsv,.txt,.json" hidden onChange={handleFileUpload} /></label>
            <button type="button" className="btn" onClick={downloadTemplate}>Download an empty file to fill in</button>
            {entity === 'products' && <div className="field"><span className="field-name">Stock goes to</span><select className="select" aria-label="Stock goes to" value={targetBranch} onChange={(e) => setTargetBranch(e.target.value)}>{settings.branches.map((b) => <option key={b}>{b}</option>)}</select></div>}
          </div>
          <details><summary style={{ cursor: 'pointer', fontSize: 13 }}>Or paste rows from a spreadsheet, with the heading row</summary><textarea className="input mono" aria-label="Rows" rows={5} style={{ marginTop: 8 }} value={rawText} onChange={(e) => applyRawText(e.target.value)} /></details>
          {lastResult && <p style={{ fontWeight: 700 }}>{lastResult}</p>}
          {leftOut.length > 0 && <div className="table-wrap" style={{ maxHeight: 300 }}><table className="erp-table"><thead><tr><th>Row</th><th>Name</th><th>Why it was left out</th></tr></thead><tbody>{leftOut.map((l, i) => <tr key={i}><td>{l.row}</td><td>{l.name}</td><td>{l.why}</td></tr>)}</tbody></table></div>}
        </div>
      </div>
      {parsed.headers.length > 0 && <>
        <div className="panel"><div className="panel-header"><div><h2 className="panel-title">Which column is which</h2><p className="panel-subtitle">Check these. BuildForge guessed them from the headings.</p></div></div><div className="panel-body"><div className="form-grid">{fieldsByEntity[entity].map((x) => <div key={x.name} className="field"><span className="field-name">{x.label}</span><select className="select" aria-label={x.label} value={mapping[x.name] || ''} onChange={(e) => setMapping((prev) => ({ ...prev, [x.name]: e.target.value }))}><option value="">Not in the file</option>{parsed.headers.map((h) => <option key={h} value={h}>{h}</option>)}</select></div>)}</div></div></div>
        <div className="panel"><div className="panel-header"><h2 className="panel-title">{mappedRecords.length} rows to check</h2></div><div className="table-wrap" style={{ maxHeight: 280 }}><table className="erp-table"><thead><tr>{show.map((x) => <th key={x.key}>{x.label}</th>)}</tr></thead><tbody>{mappedRecords.slice(0, 50).map((r, i) => <tr key={i}>{show.map((x) => <td key={x.key}>{String(r[x.key] ?? '')}</td>)}</tr>)}</tbody></table></div>
          <div className="panel-body">{problems.length > 0 ? <><h4 style={{ margin: '0 0 8px' }}>Look at these first</h4><div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>{kinds.map(([k, n]) => <span key={k} className="badge badge-warning">{n} × {k}</span>)}</div><div className="table-wrap" style={{ maxHeight: 260 }}><table className="erp-table"><tbody>{problems.slice(0, 300).map((p, i) => <tr key={i}><td>{p.name}</td><td>{p.label}</td></tr>)}</tbody></table></div><p className="field-hint">Rows with the same code, no name, or something that is not a figure are left out. Missing costs and stock below zero come in as they are, so you can fix them after counting.</p><label className="tick"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} /><span><b>I have looked at these</b></span></label></> : <p style={{ margin: '0 0 10px' }}><CheckCircle2 size={15} color="var(--success)" style={{ verticalAlign: -3 }} /> No problems found in the file.</p>}<button type="button" className="btn btn-primary" disabled={importing || !mappedRecords.length || (problems.length > 0 && !sure)} onClick={handleImport}>{importing ? 'Bringing in…' : `Bring in ${mappedRecords.length} rows`}</button></div></div></>}
    </div>
  );
};
