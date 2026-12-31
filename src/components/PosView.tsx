import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Layers,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ShoppingCart,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type {
  Contractor,
  CurrencyCode,
  PaymentMethod,
  Product,
  Sale,
  SaleItem,
  ShopSettings,
  SplitPaymentLine,
  TradeDocument,
  UserRole,
} from '../types';
import {
  buildSaleWhatsAppUrl,
  formatMoney,
  generateDocNumber,
  getBranchStock,
} from '../utils/format';

interface PosViewProps {
  settings: ShopSettings;
  displayCurrency: CurrencyCode;
  currentRole: UserRole;
  products: Product[];
  sales: Sale[];
  contractors: Contractor[];
  initialCart?: SaleItem[];
  onClearInitialCart?: () => void;
  onRecordSale: (
    sale: Omit<Sale, 'ownerId' | 'orgId' | 'id'>,
    stockAdjustments: { productId: string; branch: string; newQty: number }[],
    contractorBalanceUpdate?: { contractorId: string; newBalance: number }
  ) => Promise<boolean>;
  onVoidOrReturnSale: (
    sale: Sale,
    mode: 'void' | 'return',
    reason: string,
    restock: boolean,
    returnQtys?: Record<string, number>
  ) => Promise<boolean>;
  onCreateDeliveryNote: (
    doc: Omit<TradeDocument, 'ownerId' | 'orgId' | 'id'>
  ) => Promise<boolean>;
  onNotify: (msg: string) => void;
}

interface HeldCart {
  id: string;
  customerName: string;
  contractorId: string;
  items: SaleItem[];
  total: number;
  heldAt: string;
}

export const PosView: React.FC<PosViewProps> = ({
  settings,
  displayCurrency,
  currentRole,
  products,
  sales,
  contractors,
  initialCart,
  onClearInitialCart,
  onRecordSale,
  onVoidOrReturnSale,
  onCreateDeliveryNote,
  onNotify,
}) => {
  const money = (v: number) =>
    formatMoney(v, displayCurrency, settings.exchangeRate);

  const [branch, setBranch] = useState(settings.branches[0] || 'Main Yard');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [catalogDrawerOpen, setCatalogDrawerOpen] = useState(false);
  const [drawerSearch, setDrawerSearch] = useState('');
  const [drawerCat, setDrawerCat] = useState('All');
  const [cart, setCart] = useState<SaleItem[]>(() => initialCart || []);
  const [heldCarts, setHeldCarts] = useState<HeldCart[]>([]);
  const [customerName, setCustomerName] = useState('Walk-in Cash Customer');
  const [contractorId, setContractorId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash (USD)');
  const [submitting, setSubmitting] = useState(false);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);

  // Split Payment & Exact Change Modal (from PrinceBooks)
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [splitParts, setSplitParts] = useState<SplitPaymentLine[]>([]);
  const [payWay, setPayWay] = useState<'Cash (USD)' | 'Cash (ZWG)' | 'EcoCash / Mobile' | 'Bank Transfer'>('Cash (USD)');
  const [payAmt, setPayAmt] = useState('');
  const [payRef, setPayRef] = useState('');

  // Returns & Voids Modal (from PrinceBooks)
  const [returnTarget, setReturnTarget] = useState<Sale | null>(null);
  const [returnQtys, setReturnQtys] = useState<Record<string, number>>({});
  const [returnReason, setReturnReason] = useState('');
  const [restockOnReturn, setRestockOnReturn] = useState(true);

  const maxDiscountPct =
    currentRole === 'owner'
      ? 100
      : currentRole === 'cashier'
        ? settings.cashierMaxDiscount ?? 5
        : settings.managerMaxDiscount ?? 20;

  React.useEffect(() => {
    if (initialCart && initialCart.length > 0) {
      setCart(initialCart);
      onClearInitialCart?.();
    }
  }, [initialCart, onClearInitialCart]);

  const categories = useMemo(() => {
    const set = new Set(products.map((p) => p.category));
    return ['All', ...Array.from(set)];
  }, [products]);

  // Rank products by sales frequency (transactions + qty sold) so top 20 frequent items show on till
  const rankedProducts = useMemo(() => {
    const scoreMap = new Map<string, number>();
    for (const s of sales) {
      if (s.status === 'Void') continue;
      for (const it of s.items) {
        scoreMap.set(
          it.productId,
          (scoreMap.get(it.productId) || 0) + 10 + Math.min(it.qty, 50)
        );
      }
    }
    return [...products].sort((a, b) => {
      const diff = (scoreMap.get(b.id) || 0) - (scoreMap.get(a.id) || 0);
      return diff !== 0 ? diff : a.name.localeCompare(b.name);
    });
  }, [products, sales]);

  const top20Ids = useMemo(
    () => new Set(rankedProducts.slice(0, 20).map((p) => p.id)),
    [rankedProducts]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rankedProducts.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
    // Show only top 20 frequently used items by default; full search still finds any SKU/barcode
    if (!q && categoryFilter === 'All') {
      return list.slice(0, 20);
    }
    return list;
  }, [rankedProducts, search, categoryFilter]);

  const hiddenCount = Math.max(0, rankedProducts.length - 20);

  const drawerProducts = useMemo(() => {
    const q = drawerSearch.trim().toLowerCase();
    return rankedProducts.filter((p) => {
      if (drawerCat !== 'All' && p.category !== drawerCat) return false;
      if (!q) return !top20Ids.has(p.id) || rankedProducts.length <= 20;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode || '').toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
      );
    });
  }, [rankedProducts, drawerSearch, drawerCat, top20Ids]);

  const recalcLine = (item: SaleItem, qty: number, disc: number): SaleItem => ({
    ...item,
    qty,
    discountPct: disc,
    lineTotal: Number((qty * item.unitPrice * (1 - disc / 100)).toFixed(2)),
  });

  const addToCart = (prod: Product) => {
    setCart((prev) => {
      const existing = prev.find((x) => x.productId === prod.id);
      if (existing) {
        return prev.map((x) =>
          x.productId === prod.id
            ? recalcLine(x, x.qty + 1, x.discountPct || 0)
            : x
        );
      }
      return [
        ...prev,
        {
          productId: prod.id,
          sku: prod.sku,
          name: prod.name,
          category: prod.category,
          unit: prod.unit,
          qty: 1,
          discountPct: 0,
          unitPrice: prod.sellingPrice,
          costPrice: prod.costPrice,
          lineTotal: prod.sellingPrice,
        },
      ];
    });
  };

  const updateCartQty = (productId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((x) => x.productId !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((x) =>
        x.productId === productId
          ? recalcLine(x, qty, x.discountPct || 0)
          : x
      )
    );
  };

  const updateCartDiscount = (productId: string, rawDisc: number) => {
    const disc = Math.max(0, Math.min(100, rawDisc));
    if (disc > maxDiscountPct) {
      onNotify(
        `Discount limit for ${currentRole} is ${maxDiscountPct}%. Ask a manager to approve larger discounts.`
      );
      return;
    }
    setCart((prev) =>
      prev.map((x) =>
        x.productId === productId ? recalcLine(x, x.qty, disc) : x
      )
    );
  };

  const subtotal = useMemo(
    () => Number(cart.reduce((s, x) => s + x.lineTotal, 0).toFixed(2)),
    [cart]
  );
  const vatAmount = useMemo(
    () => Number(((subtotal * settings.vatRate) / 100).toFixed(2)),
    [subtotal, settings.vatRate]
  );
  const total = Number((subtotal + vatAmount).toFixed(2));
  const costTotal = useMemo(
    () => Number(cart.reduce((s, x) => s + x.costPrice * x.qty, 0).toFixed(2)),
    [cart]
  );

  const selectedContractor = contractors.find((c) => c.id === contractorId);

  const handleHoldOrResume = () => {
    if (cart.length > 0) {
      setHeldCarts((prev) => [
        ...prev,
        {
          id: `hold-${Date.now()}`,
          customerName,
          contractorId,
          items: cart,
          total,
          heldAt: new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
      setCart([]);
      setContractorId('');
      setCustomerName('Walk-in Cash Customer');
      onNotify('Sale placed on hold. You can serve the next customer.');
    } else if (heldCarts.length > 0) {
      const [first, ...rest] = heldCarts;
      setCart(first.items);
      setCustomerName(first.customerName);
      setContractorId(first.contractorId);
      setHeldCarts(rest);
      onNotify(`Resumed held sale for ${first.customerName}.`);
    }
  };

  const executeFinalizeSale = async (
    method: PaymentMethod,
    splits?: SplitPaymentLine[],
    changeUsd?: number
  ) => {
    if (cart.length === 0) return;

    if (settings.allowNegativeStock === false) {
      const short = cart.find((it) => {
        const prod = products.find((p) => p.id === it.productId);
        return prod && getBranchStock(prod, branch) < it.qty;
      });
      if (short) {
        onNotify(
          `Not enough stock for ${short.name} in ${branch} (negative stock blocked in Till Rules).`
        );
        return;
      }
    }

    if (method === 'Contractor Credit') {
      if (!selectedContractor) {
        onNotify('Select a Contractor Credit Account for credit invoicing.');
        return;
      }
      if (
        selectedContractor.currentBalance + total >
        selectedContractor.creditLimit
      ) {
        onNotify(
          `Credit limit exceeded for ${selectedContractor.companyName} (Available: ${money(
            selectedContractor.creditLimit - selectedContractor.currentBalance
          )}).`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const invNo = generateDocNumber('INV');
      const today = new Date().toISOString().slice(0, 10);
      const newSale: Omit<Sale, 'ownerId' | 'orgId' | 'id'> = {
        invoiceNumber: invNo,
        date: today,
        branch,
        customerName: selectedContractor
          ? selectedContractor.companyName
          : customerName.trim() || 'Walk-in Cash Customer',
        customerPhone: selectedContractor?.phone,
        contractorId: selectedContractor?.id,
        paymentMethod: method,
        splitPayments: splits && splits.length > 0 ? splits : undefined,
        changeGivenUsd: changeUsd && changeUsd > 0 ? changeUsd : undefined,
        currency: displayCurrency,
        items: cart,
        subtotal,
        vatAmount,
        total,
        costTotal,
        status: method === 'Contractor Credit' ? 'On Credit' : 'Paid',
      };

      const adjustments = cart
        .map((item) => {
          const prod = products.find((p) => p.id === item.productId);
          if (!prod) return null;
          const current = getBranchStock(prod, branch);
          return {
            productId: prod.id,
            branch,
            newQty: Math.max(0, current - item.qty),
          };
        })
        .filter(Boolean) as { productId: string; branch: string; newQty: number }[];

      const balanceUpdate =
        method === 'Contractor Credit' && selectedContractor
          ? {
              contractorId: selectedContractor.id,
              newBalance: Number(
                (selectedContractor.currentBalance + total).toFixed(2)
              ),
            }
          : undefined;

      const ok = await onRecordSale(newSale, adjustments, balanceUpdate);
      if (ok) {
        setPayModalOpen(false);
        setSplitParts([]);
        setReceiptSale({ ...newSale, id: invNo, ownerId: '', orgId: '' });
        setCart([]);
        onNotify(`Invoice ${invNo} completed and stock deducted from ${branch}.`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckoutClick = () => {
    if (cart.length === 0) {
      onNotify('Add at least one construction item to the cart.');
      return;
    }
    if (paymentMethod === 'Contractor Credit') {
      void executeFinalizeSale('Contractor Credit');
      return;
    }
    setSplitParts([]);
    setPayWay(
      paymentMethod === 'Split Payment' ? 'Cash (USD)' : paymentMethod
    );
    setPayAmt(
      paymentMethod === 'Cash (ZWG)'
        ? (total * settings.exchangeRate).toFixed(2)
        : total.toFixed(2)
    );
    setPayRef('');
    setPayModalOpen(true);
  };

  const paidSoFarUsd = splitParts.reduce((s, p) => s + p.baseUsd, 0);
  const remainingUsd = Math.max(0, Number((total - paidSoFarUsd).toFixed(2)));
  const isZwgPay = payWay === 'Cash (ZWG)';
  const currentDueInCurrency = isZwgPay
    ? Number((remainingUsd * settings.exchangeRate).toFixed(2))
    : remainingUsd;
  const enteredNum = Number(payAmt) || 0;
  const enteredUsd = isZwgPay
    ? Number((enteredNum / (settings.exchangeRate || 1)).toFixed(2))
    : enteredNum;
  const changeUsd = Number(Math.max(0, enteredUsd - remainingUsd).toFixed(2));

  const addSplitPart = () => {
    if (enteredNum <= 0) return;
    if (enteredUsd >= remainingUsd) {
      onNotify('That covers the remaining balance — click Confirm Payment.');
      return;
    }
    setSplitParts((prev) => [
      ...prev,
      {
        method: payWay,
        currency: isZwgPay ? 'ZWG' : 'USD',
        amount: enteredNum,
        baseUsd: enteredUsd,
        reference: payRef.trim() || undefined,
      },
    ]);
    setPayAmt('');
    setPayRef('');
  };

  const confirmSplitPayment = () => {
    if (enteredUsd + 0.01 < remainingUsd) {
      onNotify(
        'Not enough yet. Click "Take as Part Payment" to split with another method.'
      );
      return;
    }
    const finalParts: SplitPaymentLine[] = [
      ...splitParts,
      {
        method: payWay,
        currency: isZwgPay ? 'ZWG' : 'USD',
        amount: enteredNum,
        baseUsd: Math.min(remainingUsd, enteredUsd),
        reference: payRef.trim() || undefined,
      },
    ];
    const finalMethod: PaymentMethod =
      finalParts.length > 1 ? 'Split Payment' : payWay;
    void executeFinalizeSale(finalMethod, finalParts, changeUsd);
  };

  const handleGenerateDeliveryNote = async (sale: Sale) => {
    const ok = await onCreateDeliveryNote({
      docNumber: generateDocNumber('DN'),
      docType: 'delivery_note',
      date: sale.date,
      customerName: sale.customerName,
      customerPhone: sale.customerPhone,
      siteAddress:
        contractors.find((c) => c.id === sale.contractorId)?.activeSite ||
        'Customer Site Delivery',
      branch: sale.branch,
      driverVehicle: 'Dispatch Pending Assignment',
      status: 'Pending Dispatch',
      items: sale.items.map((it) => ({
        productId: it.productId,
        sku: it.sku,
        name: it.name,
        unit: it.unit,
        qty: it.qty,
        unitPrice: it.unitPrice,
        lineTotal: it.lineTotal,
      })),
      subtotal: sale.subtotal,
      vatAmount: sale.vatAmount,
      total: sale.total,
    });
    if (ok) {
      onNotify(`Delivery Note generated for ${sale.invoiceNumber}.`);
    }
  };

  const handleProcessReturnOrVoid = async (mode: 'return' | 'void') => {
    if (!returnTarget) return;
    if (!returnReason.trim()) {
      onNotify('Write the reason for this return or void.');
      return;
    }
    const ok = await onVoidOrReturnSale(
      returnTarget,
      mode,
      returnReason,
      restockOnReturn,
      returnQtys
    );
    if (ok) {
      setReturnTarget(null);
      setReturnReason('');
      setReturnQtys({});
      onNotify(
        mode === 'void'
          ? `Voided ${returnTarget.invoiceNumber} and reversed stock.`
          : `Saved return on ${returnTarget.invoiceNumber}.`
      );
    }
  };

  return (
    <div>
      <div className="pos-layout">
        {/* Left: Product Catalog */}
        <div className="panel" style={{ marginBottom: 0 }}>
          <div className="panel-header">
            <div className="toolbar" style={{ width: '100%' }}>
              <div className="search-wrap">
                <Search size={15} />
                <input
                  className="input"
                  placeholder="Search cement, rebar, SKU, or scan barcode..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && filteredProducts.length === 1) {
                      addToCart(filteredProducts[0]);
                      setSearch('');
                    }
                  }}
                />
              </div>
              <select
                className="select"
                style={{ width: 170 }}
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
              >
                {settings.branches.map((b) => (
                  <option key={b} value={b}>
                    Branch: {b}
                  </option>
                ))}
              </select>
              <select
                className="select"
                style={{ width: 185 }}
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setCatalogDrawerOpen(true)}
                style={{ whiteSpace: 'nowrap' }}
              >
                <Layers size={14} />{' '}
                {hiddenCount > 0
                  ? `More Products (+${hiddenCount})`
                  : `All Products Drawer (${products.length})`}
              </button>
            </div>
          </div>

          <div className="panel-body">
            {!search.trim() && categoryFilter === 'All' && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: 12,
                  color: 'var(--text-muted)',
                  marginBottom: 10,
                }}
              >
                <span>
                  Showing <strong>Top {Math.min(20, rankedProducts.length)}</strong> most frequently sold items
                  {hiddenCount > 0
                    ? ` (${hiddenCount} other items in drawer)`
                    : ''}
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setCatalogDrawerOpen(true)}
                  style={{ fontSize: 12, padding: '2px 8px' }}
                >
                  Open Product Drawer →
                </button>
              </div>
            )}
            <div className="pos-catalog-grid">
              {filteredProducts.map((p) => {
                const avail = getBranchStock(p, branch);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className="pos-item-card"
                    onClick={() => addToCart(p)}
                  >
                    <div>
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          marginBottom: 6,
                        }}
                      >
                        <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          {p.sku}
                        </span>
                        <span
                          className={`badge ${
                            avail <= 0
                              ? 'badge-danger'
                              : avail <= p.reorderLevel / 2
                                ? 'badge-warning'
                                : 'badge-success'
                          } mono`}
                        >
                          {avail} {p.unit}
                        </span>
                      </div>
                      <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3 }}>
                        {p.name}
                      </div>
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'baseline',
                        paddingTop: 6,
                        borderTop: '1px solid var(--border)',
                      }}
                    >
                      <span className="mono" style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--accent)' }}>
                        {money(p.sellingPrice)}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        per {p.unit}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Active Cart & Checkout */}
        <div className="panel" style={{ marginBottom: 0, position: 'sticky', top: 82 }}>
          <div className="panel-header">
            <h2 className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShoppingCart size={16} color="#d45d1e" />
              Counter Cart ({cart.length})
            </h2>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleHoldOrResume}
                disabled={cart.length === 0 && heldCarts.length === 0}
              >
                {cart.length === 0 && heldCarts.length > 0 ? (
                  <>
                    <PlayCircle size={13} /> Resume Held ({heldCarts.length})
                  </>
                ) : (
                  <>
                    <PauseCircle size={13} /> Hold
                  </>
                )}
              </button>
              {cart.length > 0 && (
                <button
                  className="btn btn-sm btn-danger-ghost"
                  onClick={() => setCart([])}
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="panel-body">
            <div className="form-grid" style={{ marginBottom: 14 }}>
              <div className="field">
                <label>Contractor Account</label>
                <select
                  className="select"
                  value={contractorId}
                  onChange={(e) => {
                    setContractorId(e.target.value);
                    const c = contractors.find((x) => x.id === e.target.value);
                    if (c) setCustomerName(c.companyName);
                    else setCustomerName('Walk-in Cash Customer');
                  }}
                >
                  <option value="">Walk-in / Cash Customer</option>
                  {contractors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName} (Bal: {money(c.currentBalance)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>Payment Method</label>
                <select
                  className="select"
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(e.target.value as PaymentMethod)
                  }
                >
                  <option value="Cash (USD)">Cash (USD)</option>
                  <option value="Cash (ZWG)">Cash (ZWG / ZiG)</option>
                  <option value="EcoCash / Mobile">EcoCash / Mobile</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Split Payment">Split USD + ZiG / EcoCash</option>
                  <option value="Contractor Credit">Contractor Credit</option>
                </select>
              </div>
            </div>

            {!contractorId && (
              <div className="field" style={{ marginBottom: 14 }}>
                <label>Customer / Site Reference</label>
                <input
                  className="input"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
            )}

            {cart.length === 0 ? (
              <div className="empty-state" style={{ padding: '26px 12px' }}>
                <p style={{ margin: 0 }}>Click materials on the left to build an invoice.</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 300, overflowY: 'auto', marginBottom: 14 }}>
                {cart.map((item) => (
                  <div
                    key={item.productId}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      paddingBottom: 9,
                      borderBottom: '1px solid var(--border)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{item.name}</div>
                        <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {money(item.unitPrice)} / {item.unit}
                          {item.discountPct ? ` · ${item.discountPct}% off` : ''}
                        </div>
                      </div>
                      <strong className="mono" style={{ fontSize: 13 }}>
                        {money(item.lineTotal)}
                      </strong>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Disc %</span>
                        <input
                          type="number"
                          min={0}
                          max={maxDiscountPct}
                          className="input mono num"
                          style={{ width: 52, padding: '3px 5px', fontSize: 12 }}
                          value={item.discountPct || 0}
                          onChange={(e) =>
                            updateCartDiscount(item.productId, Number(e.target.value))
                          }
                        />
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '4px 6px' }}
                          onClick={() => updateCartQty(item.productId, item.qty - 1)}
                        >
                          <Minus size={12} />
                        </button>
                        <input
                          type="number"
                          min={1}
                          className="input mono num"
                          style={{ width: 56, padding: '4px 6px' }}
                          value={item.qty}
                          onChange={(e) =>
                            updateCartQty(item.productId, Number(e.target.value))
                          }
                        />
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: '4px 6px' }}
                          onClick={() => updateCartQty(item.productId, item.qty + 1)}
                        >
                          <Plus size={12} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-danger-ghost"
                          style={{ padding: '4px 6px' }}
                          onClick={() => updateCartQty(item.productId, 0)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div
              style={{
                borderTop: '2px solid var(--border-strong)',
                paddingTop: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                fontSize: 13.5,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Subtotal</span>
                <span className="mono">{money(subtotal)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>VAT ({settings.vatRate}%)</span>
                <span className="mono">{money(vatAmount)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 17, fontWeight: 800, marginTop: 4 }}>
                <span>Total Due</span>
                <span className="mono" style={{ color: 'var(--accent)' }}>
                  {money(total)}
                </span>
              </div>
              <div className="mono" style={{ fontSize: 11.5, textAlign: 'right', color: 'var(--text-muted)' }}>
                ZWG {(total * settings.exchangeRate).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} @ {settings.exchangeRate}
              </div>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: 14, padding: '11px 16px' }}
              disabled={submitting || cart.length === 0}
              onClick={handleCheckoutClick}
            >
              <CheckCircle2 size={16} />
              {submitting
                ? 'Processing Invoice...'
                : paymentMethod === 'Contractor Credit'
                  ? `Put on Account · ${money(total)}`
                  : `Take Payment · ${money(total)}`}
            </button>
          </div>
        </div>
      </div>

      {/* Recent Invoices Table */}
      <div className="panel" style={{ marginTop: 18 }}>
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Recent Tax Invoices & Counter Sales</h2>
            <p className="panel-subtitle">Reprint receipts, share on WhatsApp, dispatch delivery notes, or process returns/voids</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="erp-table">
            <thead>
              <tr>
                <th>Invoice #</th>
                <th>Date</th>
                <th>Branch</th>
                <th>Customer</th>
                <th>Payment</th>
                <th className="num">Total</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {[...sales]
                .sort((a, b) => b.date.localeCompare(a.date))
                .map((s) => (
                  <tr key={s.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {s.invoiceNumber}
                    </td>
                    <td className="mono">{s.date}</td>
                    <td>{s.branch}</td>
                    <td style={{ fontWeight: 500 }}>
                      {s.customerName}
                      {s.voidReason && (
                        <div style={{ fontSize: 11, color: 'var(--danger)' }}>
                          Reason: {s.voidReason}
                        </div>
                      )}
                    </td>
                    <td>{s.paymentMethod}</td>
                    <td className="num" style={{ fontWeight: 700 }}>
                      {money(s.total)}
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          s.status === 'Paid'
                            ? 'badge-success'
                            : s.status === 'Void' || s.status === 'Returned'
                              ? 'badge-danger'
                              : 'badge-warning'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
                        <button
                          className="btn btn-sm"
                          onClick={() => setReceiptSale(s)}
                        >
                          <Printer size={13} /> Invoice
                        </button>
                        {s.status !== 'Void' && (
                          <button
                            className="btn btn-sm"
                            onClick={() => handleGenerateDeliveryNote(s)}
                          >
                            <Truck size={13} /> DN
                          </button>
                        )}
                        {s.status !== 'Void' && currentRole !== 'cashier' && (
                          <button
                            className="btn btn-sm btn-danger-ghost"
                            onClick={() => {
                              setReturnTarget(s);
                              setReturnQtys({});
                              setReturnReason('');
                              setRestockOnReturn(true);
                            }}
                          >
                            <RotateCcw size={13} /> Return/Void
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Split Payment & Change Calculator Modal */}
      {payModalOpen && (
        <div className="modal-backdrop" onClick={() => setPayModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>Take Payment — Split USD / ZiG & Change</h3>
              <button className="btn btn-sm" onClick={() => setPayModalOpen(false)}>
                Close
              </button>
            </div>
            <div className="modal-body">
              <div
                style={{
                  background: 'var(--bg-surface-alt)',
                  border: '1px solid var(--border)',
                  borderRadius: 9,
                  padding: 14,
                  marginBottom: 14,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Remaining Balance Due</div>
                  <div className="mono" style={{ fontSize: 22, fontWeight: 800 }}>
                    ${remainingUsd.toFixed(2)}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>In ZiG (@ {settings.exchangeRate})</div>
                  <div className="mono" style={{ fontSize: 16, fontWeight: 700, color: 'var(--accent)' }}>
                    ZWG {(remainingUsd * settings.exchangeRate).toFixed(2)}
                  </div>
                </div>
              </div>

              {splitParts.length > 0 && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Part Payments Added:</div>
                  {splitParts.map((sp, i) => (
                    <div
                      key={i}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 13,
                        padding: '6px 10px',
                        background: 'var(--success-soft)',
                        borderRadius: 6,
                        marginBottom: 5,
                      }}
                    >
                      <span>{sp.method} {sp.reference ? `(${sp.reference})` : ''}</span>
                      <strong className="mono">
                        ${sp.baseUsd.toFixed(2)} {sp.currency === 'ZWG' ? `(ZWG ${sp.amount.toFixed(2)})` : ''}
                      </strong>
                    </div>
                  ))}
                </div>
              )}

              <div className="form-grid" style={{ marginBottom: 12 }}>
                <div className="field">
                  <label>Payment Method</label>
                  <select
                    className="select"
                    value={payWay}
                    onChange={(e) => {
                      const next = e.target.value as typeof payWay;
                      setPayWay(next);
                      setPayAmt(
                        next === 'Cash (ZWG)'
                          ? (remainingUsd * settings.exchangeRate).toFixed(2)
                          : remainingUsd.toFixed(2)
                      );
                    }}
                  >
                    <option value="Cash (USD)">Cash (USD)</option>
                    <option value="Cash (ZWG)">Cash (ZWG / ZiG)</option>
                    <option value="EcoCash / Mobile">EcoCash / Mobile</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
                <div className="field">
                  <label>Amount Handed Over ({isZwgPay ? 'ZWG' : 'USD'})</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    className="input mono"
                    value={payAmt}
                    onChange={(e) => setPayAmt(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setPayAmt(currentDueInCurrency.toFixed(2))}
                >
                  Exact ({currentDueInCurrency.toFixed(2)})
                </button>
                {!isZwgPay &&
                  [10, 20, 50, 100, 200]
                    .filter((x) => x > remainingUsd)
                    .slice(0, 3)
                    .map((n) => (
                      <button
                        key={n}
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setPayAmt(String(n))}
                      >
                        ${n}
                      </button>
                    ))}
              </div>

              {changeUsd > 0 && (
                <div
                  style={{
                    background: 'var(--warning-soft)',
                    color: 'var(--warning)',
                    padding: '10px 14px',
                    borderRadius: 8,
                    fontWeight: 700,
                    marginBottom: 12,
                    display: 'flex',
                    justifyContent: 'space-between',
                  }}
                >
                  <span>Change to Give Back:</span>
                  <span className="mono">
                    ${changeUsd.toFixed(2)} (or ZWG {(changeUsd * settings.exchangeRate).toFixed(2)})
                  </span>
                </div>
              )}

              {payWay !== 'Cash (USD)' && payWay !== 'Cash (ZWG)' && (
                <div className="field" style={{ marginBottom: 12 }}>
                  <label>SMS / Bank Slip Reference (Optional)</label>
                  <input
                    className="input mono"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                  />
                </div>
              )}

              <button type="button" className="btn btn-sm" onClick={addSplitPart}>
                Take as Part Payment & Pay Rest Another Way
              </button>
            </div>
            <div className="modal-footer">
              <button className="btn" onClick={() => setPayModalOpen(false)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                disabled={submitting}
                onClick={confirmSplitPayment}
              >
                {submitting ? 'Saving...' : 'Confirm Payment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Returns & Voids Modal */}
      {returnTarget && (
        <div className="modal-backdrop" onClick={() => setReturnTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ margin: 0 }}>
                Return Items or Void — {returnTarget.invoiceNumber}
              </h3>
              <button className="btn btn-sm" onClick={() => setReturnTarget(null)}>
                Close
              </button>
            </div>
            <div className="modal-body">
              <table className="erp-table" style={{ border: '1px solid var(--border)', marginBottom: 14 }}>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="num">Sold</th>
                    <th className="num">Return Qty</th>
                  </tr>
                </thead>
                <tbody>
                  {returnTarget.items.map((it) => {
                    const maxLeft = Math.max(0, it.qty - (it.returnedQty || 0));
                    return (
                      <tr key={it.productId}>
                        <td>{it.name}</td>
                        <td className="num">
                          {it.qty} {it.unit}
                        </td>
                        <td className="num" style={{ width: 100 }}>
                          <input
                            type="number"
                            min={0}
                            max={maxLeft}
                            className="input mono num"
                            value={returnQtys[it.productId] || 0}
                            onChange={(e) =>
                              setReturnQtys((prev) => ({
                                ...prev,
                                [it.productId]: Number(e.target.value),
                              }))
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="field" style={{ marginBottom: 12 }}>
                <label>Reason (Required for Audit Trail)</label>
                <input
                  className="input"
                  placeholder="e.g., Customer returned unused lengths / wrong invoice"
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                />
              </div>

              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={restockOnReturn}
                  onChange={(e) => setRestockOnReturn(e.target.checked)}
                />
                Good to sell again (put items back into {returnTarget.branch} stock)
              </label>
            </div>
            <div className="modal-footer">
              <button
                className="btn btn-danger-ghost"
                onClick={() => handleProcessReturnOrVoid('void')}
              >
                Void Entire Sale
              </button>
              <button
                className="btn btn-primary"
                onClick={() => handleProcessReturnOrVoid('return')}
              >
                Save Partial Return
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receipt / Tax Invoice Modal */}
      {receiptSale && (
        <div className="modal-backdrop" onClick={() => setReceiptSale(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header no-print">
              <h3 style={{ margin: 0 }}>Tax Invoice — {receiptSale.invoiceNumber}</h3>
              <button className="btn btn-sm" onClick={() => setReceiptSale(null)}>
                Close
              </button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '2px solid #161d24', paddingBottom: 12, marginBottom: 14 }}>
                <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                  {settings.logoDataUrl && (
                    <img
                      src={settings.logoDataUrl}
                      alt="Shop logo"
                      style={{ height: 42, borderRadius: 6 }}
                    />
                  )}
                  <div>
                    <h2 style={{ margin: 0, fontSize: 17 }}>{settings.shopName}</h2>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{settings.address}</div>
                    <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                      TIN/VAT #: {settings.taxNumber} · {settings.phone}
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="mono" style={{ fontWeight: 700, fontSize: 15 }}>
                    {receiptSale.invoiceNumber}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    {receiptSale.date} · {receiptSale.branch}
                  </div>
                </div>
              </div>

              <div style={{ fontSize: 13, marginBottom: 14 }}>
                <strong>Bill To:</strong> {receiptSale.customerName}
                <br />
                <strong>Payment:</strong> {receiptSale.paymentMethod} ({receiptSale.status})
                {receiptSale.changeGivenUsd ? (
                  <> · Change: <span className="mono">${receiptSale.changeGivenUsd.toFixed(2)}</span></>
                ) : null}
              </div>

              <table className="erp-table" style={{ border: '1px solid var(--border)' }}>
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="num">Qty</th>
                    <th className="num">Rate</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {receiptSale.items.map((it, idx) => (
                    <tr key={idx}>
                      <td>
                        {it.name}
                        {it.discountPct ? ` (${it.discountPct}% off)` : ''}
                      </td>
                      <td className="num">
                        {it.qty} {it.unit}
                      </td>
                      <td className="num">{money(it.unitPrice)}</td>
                      <td className="num">{money(it.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ marginLeft: 'auto', maxWidth: 260, marginTop: 14, display: 'flex', flexDirection: 'column', gap: 5, fontSize: 13 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Subtotal</span>
                  <span className="mono">{money(receiptSale.subtotal)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>VAT ({settings.vatRate}%)</span>
                  <span className="mono">{money(receiptSale.vatAmount)}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, fontSize: 15, borderTop: '1px solid var(--border)', paddingTop: 6 }}>
                  <span>TOTAL</span>
                  <span className="mono">{money(receiptSale.total)}</span>
                </div>
              </div>

              {settings.returnsPolicy && (
                <div style={{ marginTop: 16, fontSize: 11.5, color: 'var(--text-muted)', textAlign: 'center', borderTop: '1px dashed var(--border)', paddingTop: 10 }}>
                  {settings.returnsPolicy}
                  {settings.receiptFooter && <div style={{ marginTop: 4, fontWeight: 600 }}>{settings.receiptFooter}</div>}
                </div>
              )}
              {settings.fiscalEnabled && (
                <div style={{ marginTop: 10, padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 6, textAlign: 'center', fontSize: 11 }} className="mono">
                  <div style={{ fontWeight: 700 }}>ZIMRA FISCAL TAX INVOICE (FDMS)</div>
                  <div>Device ID: {settings.fiscalDeviceId || 'FDMS-ZW-UNASSIGNED'}</div>
                  <div>Verification Code: ZW-{receiptSale.invoiceNumber.replace(/[^A-Z0-9]/g, '')}</div>
                </div>
              )}
            </div>
            <div className="modal-footer no-print">
              <button className="btn" onClick={() => setReceiptSale(null)}>
                Close
              </button>
              <a
                className="btn btn-success"
                href={buildSaleWhatsAppUrl(receiptSale, settings, displayCurrency)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Send by WhatsApp
              </a>
              <button className="btn btn-primary" onClick={() => window.print()}>
                <Printer size={14} /> Print Tax Invoice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over Product Catalog Drawer (Items outside Top 20) */}
      {catalogDrawerOpen && (
        <div
          className="modal-backdrop no-print"
          style={{ justifyContent: 'flex-end', padding: 0 }}
          onClick={() => setCatalogDrawerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(520px, 95vw)',
              height: '100vh',
              background: 'var(--bg-card)',
              borderLeft: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '-12px 0 36px rgba(0,0,0,0.28)',
            }}
          >
            <div
              className="modal-header"
              style={{
                borderBottom: '1px solid var(--border)',
                padding: '14px 18px',
              }}
            >
              <div>
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Layers size={16} color="#d45d1e" />
                  {hiddenCount > 0
                    ? `More Products (${hiddenCount} outside Top 20)`
                    : `Full Product Catalog (${products.length})`}
                </h3>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                  Tap any item to add directly to the counter cart ({branch})
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setCatalogDrawerOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                padding: '12px 18px',
                borderBottom: '1px solid var(--border)',
                display: 'flex',
                gap: 8,
              }}
            >
              <div className="search-wrap" style={{ flex: 1 }}>
                <Search size={14} />
                <input
                  className="input"
                  placeholder="Search all products, SKU, or barcode..."
                  value={drawerSearch}
                  onChange={(e) => setDrawerSearch(e.target.value)}
                />
              </div>
              <select
                className="select"
                style={{ width: 165 }}
                value={drawerCat}
                onChange={(e) => setDrawerCat(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: 16 }}>
              {drawerProducts.length === 0 ? (
                <div className="empty-state" style={{ padding: 32 }}>
                  <h3>No additional items match</h3>
                  <p>Try clearing the search or category filter to browse all stock.</p>
                </div>
              ) : (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
                    gap: 10,
                  }}
                >
                  {drawerProducts.map((p) => {
                    const avail = getBranchStock(p, branch);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className="pos-item-card"
                        onClick={() => {
                          addToCart(p);
                          onNotify(`Added ${p.name} to cart.`);
                        }}
                      >
                        <div>
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              marginBottom: 5,
                            }}
                          >
                            <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                              {p.sku}
                            </span>
                            <span
                              className={`badge ${
                                avail <= 0
                                  ? 'badge-danger'
                                  : avail <= p.reorderLevel / 2
                                    ? 'badge-warning'
                                    : 'badge-success'
                              } mono`}
                            >
                              {avail} {p.unit}
                            </span>
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.3 }}>
                            {p.name}
                          </div>
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'baseline',
                            paddingTop: 6,
                            borderTop: '1px solid var(--border)',
                          }}
                        >
                          <span className="mono" style={{ fontSize: 14, fontWeight: 700, color: 'var(--accent)' }}>
                            {money(p.sellingPrice)}
                          </span>
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                            per {p.unit}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
