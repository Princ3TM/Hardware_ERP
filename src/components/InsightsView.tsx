import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  ClipboardList,
  CreditCard,
  Package,
  TrendingUp,
} from 'lucide-react';
import type {
  BillOfQuantities,
  Contractor,
  CurrencyCode,
  NavTab,
  Product,
  PurchaseOrder,
  Sale,
  ShopSettings,
} from '../types';
import { formatMoney, getTotalStock } from '../utils/format';

interface InsightsViewProps {
  settings: ShopSettings;
  displayCurrency: CurrencyCode;
  products: Product[];
  sales: Sale[];
  boqs: BillOfQuantities[];
  contractors: Contractor[];
  purchaseOrders: PurchaseOrder[];
  onNavigate: (tab: NavTab) => void;
}

export const InsightsView: React.FC<InsightsViewProps> = ({
  settings,
  displayCurrency,
  products,
  sales,
  boqs,
  contractors,
  purchaseOrders,
  onNavigate,
}) => {
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);

  const metrics = useMemo(() => {
    const totalRevenue = sales.reduce((s, x) => s + (x.total || 0), 0);
    const totalSubtotal = sales.reduce((s, x) => s + (x.subtotal || 0), 0);
    const totalCost = sales.reduce((s, x) => s + (x.costTotal || 0), 0);
    const grossProfit = totalSubtotal - totalCost;
    const grossMarginPct =
      totalSubtotal > 0 ? (grossProfit / totalSubtotal) * 100 : 0;

    const stockValuationCost = products.reduce(
      (s, p) => s + getTotalStock(p) * p.costPrice,
      0
    );
    const stockValuationRetail = products.reduce(
      (s, p) => s + getTotalStock(p) * p.sellingPrice,
      0
    );

    const lowStockItems = products.filter(
      (p) => getTotalStock(p) <= p.reorderLevel
    );

    const totalReceivables = contractors.reduce(
      (s, c) => s + (c.currentBalance || 0),
      0
    );
    const totalCreditLimit = contractors.reduce(
      (s, c) => s + (c.creditLimit || 0),
      0
    );

    const boqPipelineValue = boqs.reduce((s, b) => s + (b.grandTotal || 0), 0);
    const openPoValue = purchaseOrders
      .filter((po) => po.status !== 'Received')
      .reduce((s, po) => s + po.totalCost, 0);

    return {
      totalRevenue,
      grossProfit,
      grossMarginPct,
      stockValuationCost,
      stockValuationRetail,
      lowStockItems,
      totalReceivables,
      totalCreditLimit,
      boqPipelineValue,
      openPoValue,
    };
  }, [sales, products, contractors, boqs, purchaseOrders]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, { revenue: number; profit: number; units: number }>();
    for (const sale of sales) {
      for (const item of sale.items) {
        const prev = map.get(item.category) || { revenue: 0, profit: 0, units: 0 };
        prev.revenue += item.lineTotal;
        prev.profit += item.lineTotal - item.costPrice * item.qty;
        prev.units += item.qty;
        map.set(item.category, prev);
      }
    }
    const entries = Array.from(map.entries())
      .map(([category, vals]) => ({ category, ...vals }))
      .sort((a, b) => b.revenue - a.revenue);
    const maxRev = entries[0]?.revenue || 1;
    return { entries, maxRev };
  }, [sales]);

  const branchPerformance = useMemo(() => {
    const branches = settings.branches.length > 0 ? settings.branches : ['Main Yard'];
    return branches.map((branch) => {
      const branchSales = sales.filter((s) => s.branch === branch);
      const revenue = branchSales.reduce((sum, s) => sum + s.total, 0);
      const stockValue = products.reduce(
        (sum, p) => sum + (p.branchStock[branch] || 0) * p.costPrice,
        0
      );
      return {
        branch,
        orders: branchSales.length,
        revenue,
        stockValue,
      };
    });
  }, [sales, products, settings.branches]);

  const dailyTrend = useMemo(() => {
    const map = new Map<string, { date: string; revenue: number; profit: number }>();
    for (const s of sales) {
      const prev = map.get(s.date) || { date: s.date, revenue: 0, profit: 0 };
      prev.revenue += s.total;
      prev.profit += Math.max(0, s.subtotal - s.costTotal);
      map.set(s.date, prev);
    }
    const list = Array.from(map.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    );
    const maxVal = Math.max(1, ...list.map((d) => d.revenue));
    return { list, maxVal };
  }, [sales]);

  const topMovers = useMemo(() => {
    const map = new Map<
      string,
      { name: string; sku: string; unit: string; qty: number; revenue: number }
    >();
    for (const s of sales) {
      for (const item of s.items) {
        const prev = map.get(item.sku) || {
          name: item.name,
          sku: item.sku,
          unit: item.unit,
          qty: 0,
          revenue: 0,
        };
        prev.qty += item.qty;
        prev.revenue += item.lineTotal;
        map.set(item.sku, prev);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 6);
  }, [sales]);

  return (
    <div>
      {/* Executive KPI Strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Total Sales Revenue</span>
            <TrendingUp size={15} color="#d45d1e" />
          </div>
          <div className="kpi-value">{money(metrics.totalRevenue)}</div>
          <div className="kpi-sub">
            {sales.length} invoices · Gross margin{' '}
            <strong className="mono">{metrics.grossMarginPct.toFixed(1)}%</strong>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Gross Profit (Ex-VAT)</span>
            <ArrowUpRight size={15} color="#1b734e" />
          </div>
          <div className="kpi-value">{money(metrics.grossProfit)}</div>
          <div className="kpi-sub">
            Retail stock potential: <span className="mono">{money(metrics.stockValuationRetail)}</span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Inventory Cost Value</span>
            <Package size={15} color="#1d5d8a" />
          </div>
          <div className="kpi-value">{money(metrics.stockValuationCost)}</div>
          <div className="kpi-sub">
            {products.length} SKUs across {settings.branches.length} branches ·{' '}
            <strong style={{ color: metrics.lowStockItems.length ? '#bf3426' : '#1b734e' }}>
              {metrics.lowStockItems.length} low stock
            </strong>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>BOQ Pipeline Value</span>
            <ClipboardList size={15} color="#d45d1e" />
          </div>
          <div className="kpi-value">{money(metrics.boqPipelineValue)}</div>
          <div className="kpi-sub">
            {boqs.length} active project schedules · Open POs{' '}
            <span className="mono">{money(metrics.openPoValue)}</span>
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Contractor Receivables</span>
            <CreditCard size={15} color="#b36b00" />
          </div>
          <div className="kpi-value">{money(metrics.totalReceivables)}</div>
          <div className="kpi-sub">
            {metrics.totalCreditLimit > 0
              ? `${((metrics.totalReceivables / metrics.totalCreditLimit) * 100).toFixed(0)}% of ${money(metrics.totalCreditLimit)} limit`
              : 'No credit accounts yet'}
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid-2">
        {/* Daily Sales & Margin Bar Chart */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Revenue & Gross Profit Trend</h2>
              <p className="panel-subtitle">
                Daily invoiced revenue vs gross margin across all branches
              </p>
            </div>
            <button
              className="btn btn-sm"
              onClick={() => onNavigate('pos')}
            >
              Open POS
            </button>
          </div>
          <div className="panel-body">
            {dailyTrend.list.length === 0 ? (
              <div className="empty-state">
                <p>No sales recorded yet. Complete a POS sale to see trends.</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-end',
                    gap: 14,
                    height: 190,
                    padding: '10px 6px 0',
                    borderBottom: '1px solid var(--border)',
                  }}
                >
                  {dailyTrend.list.map((d) => {
                    const revH = Math.max(12, (d.revenue / dailyTrend.maxVal) * 150);
                    const profH = Math.max(6, (d.profit / dailyTrend.maxVal) * 150);
                    return (
                      <div
                        key={d.date}
                        style={{
                          flex: 1,
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        <div
                          className="mono"
                          style={{ fontSize: 11, color: 'var(--text-secondary)' }}
                        >
                          {money(d.revenue)}
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'flex-end',
                            gap: 4,
                            height: 150,
                          }}
                        >
                          <div
                            title={`Revenue: ${money(d.revenue)}`}
                            style={{
                              width: 24,
                              height: revH,
                              background: '#161d24',
                              borderRadius: '5px 5px 0 0',
                            }}
                          />
                          <div
                            title={`Gross Profit: ${money(d.profit)}`}
                            style={{
                              width: 16,
                              height: profH,
                              background: '#d45d1e',
                              borderRadius: '5px 5px 0 0',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-around' }}>
                  {dailyTrend.list.map((d) => (
                    <span
                      key={d.date}
                      className="mono"
                      style={{ fontSize: 11, color: 'var(--text-muted)' }}
                    >
                      {d.date.slice(5)}
                    </span>
                  ))}
                </div>
                <div
                  style={{
                    display: 'flex',
                    gap: 16,
                    fontSize: 12,
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 2,
                        background: '#161d24',
                        display: 'inline-block',
                      }}
                    />
                    Invoiced Revenue
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 2,
                        background: '#d45d1e',
                        display: 'inline-block',
                      }}
                    />
                    Gross Profit
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sales by Construction Category */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Sales Mix by Material Category</h2>
              <p className="panel-subtitle">
                Revenue share and margin contribution by construction line
              </p>
            </div>
          </div>
          <div className="panel-body">
            {categoryBreakdown.entries.length === 0 ? (
              <div className="empty-state">
                <p>No category sales data yet.</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {categoryBreakdown.entries.map((row) => {
                  const pct = (row.revenue / categoryBreakdown.maxRev) * 100;
                  const margin =
                    row.revenue > 0 ? (row.profit / row.revenue) * 100 : 0;
                  return (
                    <div key={row.category}>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          marginBottom: 5,
                          fontSize: 13,
                        }}
                      >
                        <strong>{row.category}</strong>
                        <span className="mono">
                          {money(row.revenue)}{' '}
                          <span style={{ color: 'var(--success)', fontSize: 11.5 }}>
                            ({margin.toFixed(0)}% margin)
                          </span>
                        </span>
                      </div>
                      <div className="bar-track">
                        <div className="bar-fill" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Operational Insights Row */}
      <div className="grid-2">
        {/* Low Stock Action List */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertTriangle size={16} color="#bf3426" />
                Reorder & Stockout Alerts
              </h2>
              <p className="panel-subtitle">
                Items at or below reorder threshold across branches
              </p>
            </div>
            <button
              className="btn btn-sm btn-primary"
              onClick={() => onNavigate('purchase_orders')}
            >
              Raise Purchase Order
            </button>
          </div>
          <div className="table-wrap">
            {metrics.lowStockItems.length === 0 ? (
              <div className="empty-state">
                <p>All construction SKUs are above reorder thresholds.</p>
              </div>
            ) : (
              <table className="erp-table">
                <thead>
                  <tr>
                    <th>SKU / Item</th>
                    <th className="num">On Hand</th>
                    <th className="num">Reorder At</th>
                    <th>Supplier</th>
                  </tr>
                </thead>
                <tbody>
                  {metrics.lowStockItems.map((p) => {
                    const total = getTotalStock(p);
                    return (
                      <tr key={p.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{p.name}</div>
                          <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            {p.sku}
                          </div>
                        </td>
                        <td className="num">
                          <span className="badge badge-danger">
                            {total} {p.unit}
                          </span>
                        </td>
                        <td className="num">
                          {p.reorderLevel} {p.unit}
                        </td>
                        <td style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                          {p.supplierName}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Branch Comparison & Top Movers */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Building2 size={16} color="#1d5d8a" />
                Branch Performance & Stock Valuation
              </h2>
              <p className="panel-subtitle">
                Compare counter turnover against yard inventory capital
              </p>
            </div>
          </div>
          <div className="table-wrap">
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Branch / Yard</th>
                  <th className="num">Invoices</th>
                  <th className="num">Sales Revenue</th>
                  <th className="num">Stock Cost Value</th>
                </tr>
              </thead>
              <tbody>
                {branchPerformance.map((b) => (
                  <tr key={b.branch}>
                    <td style={{ fontWeight: 600 }}>{b.branch}</td>
                    <td className="num">{b.orders}</td>
                    <td className="num">{money(b.revenue)}</td>
                    <td className="num">{money(b.stockValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {topMovers.length > 0 && (
            <div style={{ borderTop: '1px solid var(--border)', padding: '14px 18px' }}>
              <div
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--text-muted)',
                  marginBottom: 10,
                }}
              >
                Fastest Moving Construction SKUs
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {topMovers.map((m) => (
                  <div
                    key={m.sku}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: 12.5,
                      gap: 10,
                    }}
                  >
                    <span style={{ color: 'var(--text-primary)' }}>
                      <span className="mono" style={{ color: 'var(--text-muted)', marginRight: 6 }}>
                        {m.sku}
                      </span>
                      {m.name}
                    </span>
                    <span className="mono" style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                      {m.qty} {m.unit} · {money(m.revenue)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
