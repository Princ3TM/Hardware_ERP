import React, { useMemo, useState } from 'react';
import { useDirty } from '../lib/unsaved';
import {
  CheckCircle2,
  ClipboardCheck,
  Minus,
  Plus,
  Search,
} from 'lucide-react';
import type {
  CurrencyCode,
  Product,
  ShopSettings,
  StockAdjustment,
} from '../types';
import { formatMoney, getBranchStock } from '../utils/format';
import { useErp } from '../lib/erp';
import { ConfirmDialog } from './ConfirmDialog';
import { opens, useList } from './Kit';
import { FindBox, useFind } from './Find';
import { siftItems } from '../lib/find';

export const StockTakeView: React.FC = () => {
  const { store, s: settings, displayCurrency, notify: onNotify, can, open } = useErp();
  const products = useMemo(() => store.products.filter((p) => !p.kind || p.kind === 'stock'), [store.products]);
  const { stockAdjustments } = store;
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);

  const [branch, setBranch] = useState(settings.branches[0] || 'Main Yard');
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [variancesOnly, setVariancesOnly] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({}); useDirty(Object.keys(counts).length > 0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [posting, setPosting] = useState(false); const until = (settings as unknown as { firstDays?: string }).firstDays; const [what, setWhat] = useState<'' | 'opening' | 'count'>(''); const first = !!until && what === 'opening';

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(products.map((p) => p.category)))],
    [products]
  );

  const rows = useMemo(() => {
    return siftItems(products.filter((p) => category === 'All' || p.category === category), search)
      .map((p) => {
        const sysQty = getBranchStock(p, branch);
        const counted = counts[p.id];
        const hasCount = counted !== undefined;
        const delta = hasCount ? Number((counted - sysQty).toFixed(2)) : 0;
        const valueImpact = Number((delta * p.costPrice).toFixed(2));
        return { product: p, sysQty, counted, hasCount, delta, valueImpact };
      })
      .filter((r) => (!variancesOnly ? true : r.hasCount && r.delta !== 0));
  }, [products, branch, category, search, counts, variancesOnly]);

  const AF = useFind(stockAdjustments, { kind: 'adjustment', no: (a) => a.no, words: (a) => [a.sku, a.productName, a.reason, a.adjustedBy, a.branch], hint: 'Number, item or reason' }); const AL = useList(AF.rows, (a) => a.date, 15);
  const varianceEntries = useMemo(() => {
    return products
      .filter((p) => counts[p.id] !== undefined)
      .map((p) => {
        const sysQty = getBranchStock(p, branch);
        const countedQty = Math.max(0, Number(counts[p.id]));
        return {
          product: p,
          sysQty,
          countedQty,
          delta: Number((countedQty - sysQty).toFixed(2)),
          reason: reasons[p.id]?.trim() || (first ? 'Opening stock' : 'Physical stock take variance'),
        };
      })
      .filter((e) => e.delta !== 0);
  }, [products, branch, counts, reasons, first]);

  const stats = useMemo(() => {
    const countedTotal = Object.keys(counts).length;
    const shortages = varianceEntries.filter((e) => e.delta < 0).length;
    const surpluses = varianceEntries.filter((e) => e.delta > 0).length;
    const netImpact = varianceEntries.reduce(
      (s, e) => s + e.delta * e.product.costPrice,
      0
    );
    return { countedTotal, shortages, surpluses, netImpact };
  }, [counts, varianceEntries]);

  const setCountFor = (id: string, val: number) => {
    setCounts((prev) => ({ ...prev, [id]: Math.max(0, val) }));
  };

  const handleConfirmPost = async () => {
    setConfirmOpen(false);
    if (varianceEntries.length === 0) return;
    setPosting(true);
    const ok = await store.countStock(branch, varianceEntries.map((e) => ({ productId: e.product.id, countedQty: e.countedQty, systemQty: e.sysQty, reason: e.reason })), first);
    setPosting(false);
    if (ok) {
      setCounts({});
      setReasons({});
      const free = (ok as { noCost?: string[] }).noCost || [];
      onNotify(first ? `Opening stock saved for ${varianceEntries.length} item${varianceEntries.length === 1 ? '' : 's'}.${free.length ? ` No cost price, so counted as nothing: ${free.slice(0, 3).join(', ')}${free.length > 3 ? ` and ${free.length - 3} more` : ''}.` : ''}` :
        `Posted stock take for ${branch}: ${varianceEntries.length} variance adjustment${varianceEntries.length === 1 ? '' : 's'} recorded.`
      );
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Items Counted</div>
          <div className="kpi-value">{stats.countedTotal}</div>
          <div className="kpi-sub">out of {products.length} SKUs ({branch})</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Shortages Found</div>
          <div className="kpi-value" style={{ color: stats.shortages > 0 ? 'var(--danger)' : 'var(--text-primary)' }}>
            {stats.shortages}
          </div>
          <div className="kpi-sub">Counted lower than system</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Surpluses Found</div>
          <div className="kpi-value" style={{ color: stats.surpluses > 0 ? 'var(--success)' : 'var(--text-primary)' }}>
            {stats.surpluses}
          </div>
          <div className="kpi-sub">Counted higher than system</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Net Variance Impact</div>
          <div
            className="kpi-value mono"
            style={{
              color:
                stats.netImpact < 0
                  ? 'var(--danger)'
                  : stats.netImpact > 0
                    ? 'var(--success)'
                    : 'var(--text-primary)',
            }}
          >
            {stats.netImpact > 0 ? '+' : ''}
            {money(stats.netImpact)}
          </div>
          <div className="kpi-sub">Valued at cost price</div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ClipboardCheck size={18} color="#d45d1e" />
            <div>
              <h3 style={{ margin: 0 }}>Physical Stock Take — {branch}</h3>
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                Enter counted quantities, review variances, and post adjustments atomically to Inventory & Audit Log
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={posting || varianceEntries.length === 0 || (!!until && !what)} title={until && !what ? 'Choose what kind of count this is first' : undefined}
            onClick={() => setConfirmOpen(true)}
          >
            <CheckCircle2 size={15} />{' '}
            {posting
              ? 'Posting...'
              : first ? `Save Opening Stock (${varianceEntries.length})` : `Post ${varianceEntries.length} Variance Adjustment${varianceEntries.length === 1 ? '' : 's'}`}
          </button>
        </div>

        <div className="panel-body" style={{ paddingBottom: 10 }}>
          {until && <div className="first-count"><label htmlFor="what-count"><b>What kind of count is this?</b></label><select id="what-count" className="select" style={{ width: 340 }} value={what} onChange={(e) => setWhat(e.target.value as typeof what)}><option value="">Choose…</option><option value="opening">Opening stock: what we had on day one</option><option value="count">A normal stock count</option></select><span className="field-hint" style={{ margin: 0 }}>{what === 'count' ? 'A difference changes the profit.' : what === 'opening' ? 'It goes to the opening balances, not to profit.' : `Opening stock can be entered until ${until}.`}</span></div>}
          <div className="toolbar" style={{ flexWrap: 'wrap' }}>
            <select
              className="select"
              style={{ width: 175 }}
              value={branch}
              onChange={(e) => {
                setBranch(e.target.value);
                setCounts({});
              }}
            >
              {settings.branches.map((b) => (
                <option key={b} value={b}>
                  Branch: {b}
                </option>
              ))}
            </select>
            <FindBox q={search} set={setSearch} hint="Name, number or barcode" width={280} />
            <select
              className="select"
              style={{ width: 185 }}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={variancesOnly}
                onChange={(e) => setVariancesOnly(e.target.checked)}
              />
              Variances Only
            </label>
          </div>
        </div>

        <div className="table-wrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th>SKU / Item</th>
                <th className="num">System Qty</th>
                <th style={{ width: 250 }}>Counted Qty (Thumb-Friendly)</th>
                <th className="num">Variance</th>
                <th className="num">Cost Impact</th>
                <th>Reason / Note</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && <tr><td colSpan={6} style={{ textAlign: 'center', padding: 28 }}>{search.trim() ? <>No record found for “{search.trim()}” <button type="button" className="btn btn-sm" onClick={() => { setSearch(''); setCategory('All'); setVariancesOnly(false); }}>Clear search and filters</button></> : 'Nothing here'}</td></tr>}
              {rows.map(({ product: p, sysQty, counted, hasCount, delta, valueImpact }) => (
                <tr
                  key={p.id}
                  style={{
                    background:
                      hasCount && delta < 0
                        ? 'rgba(191, 52, 38, 0.06)'
                        : hasCount && delta > 0
                          ? 'rgba(27, 115, 78, 0.06)'
                          : undefined,
                  }}
                >
                  <td>
                    <div style={{ fontWeight: 600 }}>{p.name}</div>
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      {p.sku} · {p.category} · {p.unit}
                    </div>
                  </td>
                  <td className="num mono" style={{ fontWeight: 700 }}>
                    {sysQty}
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        style={{ minWidth: 34, minHeight: 34, padding: 0 }}
                        onClick={() => setCountFor(p.id, (hasCount ? counted : sysQty) - 1)}
                        aria-label={`Decrease count for ${p.name}`}
                      >
                        <Minus size={14} />
                      </button>
                      <input
                        type="number"
                        min={0}
                        step="any"
                        className="input mono"
                        style={{ width: 82, textAlign: 'center', minHeight: 34 }}
                        placeholder="—"
                        value={hasCount ? counted : ''}
                        onChange={(e) => {
                          if (e.target.value === '') {
                            setCounts((prev) => {
                              const next = { ...prev };
                              delete next[p.id];
                              return next;
                            });
                          } else {
                            setCountFor(p.id, Number(e.target.value));
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm btn-secondary"
                        style={{ minWidth: 34, minHeight: 34, padding: 0 }}
                        onClick={() => setCountFor(p.id, (hasCount ? counted : sysQty) + 1)}
                        aria-label={`Increase count for ${p.name}`}
                      >
                        <Plus size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ fontSize: 11.5, minHeight: 34 }}
                        onClick={() => setCountFor(p.id, sysQty)}
                      >
                        Match
                      </button>
                    </div>
                  </td>
                  <td className="num mono" style={{ fontWeight: 700 }}>
                    {!hasCount ? (
                      <span style={{ color: 'var(--text-muted)' }}>—</span>
                    ) : delta === 0 ? (
                      <span className="badge badge-success">0</span>
                    ) : (
                      <span className={`badge ${delta < 0 ? 'badge-danger' : 'badge-info'}`}>
                        {delta > 0 ? `+${delta}` : delta} {p.unit}
                      </span>
                    )}
                  </td>
                  <td className="num mono">
                    {!hasCount || delta === 0 ? (
                      '—'
                    ) : (
                      <span style={{ color: valueImpact < 0 ? 'var(--danger)' : 'var(--success)', fontWeight: 600 }}>
                        {valueImpact > 0 ? '+' : ''}
                        {money(valueImpact)}
                      </span>
                    )}
                  </td>
                  <td>
                    {hasCount && delta !== 0 ? (
                      <input
                        className="input"
                        style={{ fontSize: 12 }}
                        placeholder="e.g. Damaged / Recount"
                        value={reasons[p.id] || ''}
                        onChange={(e) =>
                          setReasons((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                      />
                    ) : (
                      <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>—</span>
                    )}
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: 26, color: 'var(--text-muted)' }}>
                    No inventory items match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Posted Adjustments */}
      {stockAdjustments.length > 0 && (
        <div className="panel">
          <div className="panel-header">
            <h3 style={{ margin: 0 }}>Stock Adjustments ({stockAdjustments.length})</h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{AF.box}{AL.dates}</div>
          </div>
          {AF.none(AL.kept.length, null, AL.any) || <div className="table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>No.</th>
                  <th>Branch</th>
                  <th>Item</th>
                  <th className="num">Prev → Counted</th>
                  <th className="num">Delta</th>
                  <th className="num">Value Impact</th>
                  <th>Reason / By</th>
                </tr>
              </thead>
              <tbody>
                {AL.rows.map((a) => (
                  <tr key={a.id} {...opens(() => open('adjustment', a.id))}>
                    <td className="mono"><b>{a.no || 'Count'}</b><div style={{ fontSize: 11 }}>{a.date}</div></td>
                    <td>{a.branch}</td>
                    <td>{a.sku} · {a.productName}</td>
                    <td className="num mono">{a.previousQty} → {a.countedQty}</td>
                    <td className="num mono" style={{ fontWeight: 700, color: a.deltaQty < 0 ? 'var(--danger)' : 'var(--success)' }}>
                      {a.deltaQty > 0 ? `+${a.deltaQty}` : a.deltaQty} {a.unit}
                    </td>
                    <td className="num mono">{money(a.valueImpact)}</td>
                    <td style={{ fontSize: 12 }}>{a.reason} ({a.adjustedBy})</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}{AL.pages}
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={first ? 'Save Opening Stock?' : 'Post Stock Take Adjustments?'}
        message={first ? `${varianceEntries.length} item${varianceEntries.length === 1 ? '' : 's'} in ${branch}, worth ${money(stats.netImpact)} at cost, will be saved as what the shop had when it started with BuildForge.` : `This will update ${varianceEntries.length} product balance${varianceEntries.length === 1 ? '' : 's'} in ${branch} with a net cost impact of ${money(stats.netImpact)}, and log every variance to the Audit Trail.`}
        confirmLabel={first ? 'Save Opening Stock' : 'Post Adjustments'}
        onConfirm={handleConfirmPost}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};
