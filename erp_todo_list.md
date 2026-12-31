# BuildForge Hardware ERP — Feature To-Do List

- [ ] **1. Units of Measure (Add & Edit)**
  - Allow adding new custom construction/hardware units (e.g., `pallet`, `tonne`, `bundle`, `drum`) and editing/removing existing units in **Settings → Units of measure**.
  - Sync custom units automatically to **Inventory**, **POS**, **Quotes**, **BOQ**, and **RFQ Matcher** dropdowns.

- [ ] **2. Daily Report Template (Add More Reports)**
  - Allow users to add custom report blocks/metrics to **Settings → Daily report template** (e.g., Cement Bags Sold, Top 5 SKUs, Cash vs. ZiG Split, Deliveries Dispatched, Credit Sales Issued).
  - Include all enabled default and custom report sections in the End-of-Day Cash-Up summary and WhatsApp manager report.

- [ ] **3. Payroll — Easy Add/Edit Tax & Statutory Deductions**
  - Allow easy creation, editing, and toggling of statutory/custom deductions (% of gross, % of PAYE, or fixed USD amount — e.g., `PAYE`, `AIDS Levy`, `NSSA`, `ZIMDEF`, `NEC Construction Levy`, `Medical Aid`, `Funeral Cover`).
  - Apply active deductions automatically in **Payroll** runs, payslips, and the monthly statutory remittance breakdown.

- [ ] **4. Users & Roles (Matching Attached Outline)**
  - Top summary KPI cards: **Active Logins**, **Roles** (permission groups), and **Overrides** (per-person permission changes).
  - Top action buttons: **+ Add login**, **+ Add role**, and **Download report** (CSV export).
  - 4 tabs:
    1. **Users** — Table with `Name`, `Login`, `Role`, `Status`, `Last Signed In`, plus `Edit`, `Overrides`, and `Remove` actions.
    2. **Roles** — Manage permission groups (Owner/MD, Accountant/Branch Manager, Till Operator, Stock Controller, Custom Roles).
    3. **Who can do what** — Interactive role-by-permission matrix.
    4. **Manager approval codes** — Generate and manage manager override PINs/codes for discounts, voids, and returns.

- [ ] **5. Customisation — Style, Theme, Density, Animations & Hardware Loaders**
  - **Style**: `Modern` (rounded cards, soft elevation, spacious) vs. `Classic` (sharp corners, flat crisp borders, utilitarian).
  - **This device display** (saved per device):
    - **Theme**: `Light` / `Dark` toggle.
    - **Density**: `Comfortable` / `Compact` (tightens back-office tables while keeping Till buttons large).
  - **Animations** (respecting `prefers-reduced-motion`):
    - Website / catalogue animations toggle.
    - Till & back-office micro-animations toggle.
    - Moving dashboards toggle (back-office screens only, never the till).
  - **Loading Animations** (with live preview, including 2 hardware/construction loaders):
    1. **Brick & Crane Builder** (animated stacking concrete blocks / bricks).
    2. **Blueprint Gear & Saw** (rotating hardware saw blade / construction gear).

- [ ] **6. Stock Take Menu**
  - Add a dedicated **Stock Take** menu item for full or category-filtered physical stock counts per branch.
  - Enter counted quantities side-by-side against system stock, review variance (qty & USD cost impact), and post approved adjustments atomically to **Inventory**, **Stock Adjustments**, and the **Audit Log**.

- [ ] **7. Cash Sent to HQ — Optional Signature Section**
  - Add an optional **Handover & Receiver Signature** pad (draw or type signature + receiver name) inside **Till Cash-Ups** whenever **Cash Sent to HQ** > 0.
  - Print the signature block cleanly on the shift cash-up handover slip.

- [ ] **8. Hide VAT on Receipts & Invoices for Non-VAT Companies**
  - Add a **Company is VAT Registered** toggle in **Settings → Business & website / Till & money** (also auto-hiding VAT when `vatRate === 0`).
  - When disabled, hide the VAT line, VAT %, and VAT registration label from **POS Receipts**, **Sales Invoices**, **Quotations**, **Delivery Notes**, and **BOQs** (changing "Tax Invoice" header to "Invoice" / "Cash Sale Receipt").

---

## Core Fixes & Wiring Gaps

- [ ] **9. Fix `VAT = 0%` Reset Bug (`SettingsView.tsx`)**
  - Replace `Number(vatRate) || 15` with `Number.isFinite(Number(vatRate)) ? Number(vatRate) : 15` so `0%` VAT persists cleanly.

- [ ] **10. Wire All 8 Active Modules Toggles to Sidebar (`App.tsx`)**
  - Respect all 8 toggles (`pos`, `inventory`, `sales`, `purchases`, `boq`, `banking`, `staff_payroll`, `accounting`) so disabling any module cleanly hides its sidebar section.

- [ ] **11. Fix Submenu Initial Tab Routing (`App.tsx`, `ProcurementView`, `CashUpsView`, `PosView`)**
  - **Purchases → Vendors** opens directly on the Vendors tab.
  - **Purchases → Expenses** opens directly on the Expenses tab.
  - **Sales → Sales Receipts** opens directly on the Receipts & Returns ledger view (with a button to jump to the Till).

- [ ] **12. Auto-Deduct Open Staff Advances on Payroll Runs (`PayrollView`, `useErpStore`)**
  - Pull each employee's open `monthlyDeduction` from `/staffAdvances` into Pay Run lines and atomically reduce `balanceRemaining` (marking `Repaid` when zero) when posting Payroll.

- [ ] **13. Apply Thermal Receipt Paper Width (`58mm` vs `80mm`) on Print (`PosView.tsx`)**
  - Dynamically format the printed receipt slip width based on `settings.receiptPaperMm`.

- [ ] **14. Wire Settings Alert Levels & Daily Report Template to Live Views**
  - Use `creditAlertPct` in **Customers**, `defaultReorderLevel` when creating new SKUs, and `reportSections` when generating the **End-of-Day Cash-Up & WhatsApp Manager Summary**.

- [ ] **15. Code-Split Heavy Views (`React.lazy`) for Faster Till Load**
  - Lazy-load `BooksView`, `BoqView`, `RfqMatcherView`, and `MigrationView` so the POS Till opens fast on shop Wi-Fi or mobile data.

---

## Hardware Yard & Zimbabwe Retail Workflows

- [ ] **16. Paid-Now, Collect-Later (Partial Yard Collections)**
  - Track *Qty Paid vs. Qty Collected* on customer orders so buyers can lock in prices (e.g., 200 bags of cement) and collect in batches with printable yard collection slips.

- [ ] **17. Trade / Wholesale Pricing Tiers**
  - Support separate **Retail Price** and **Contractor / Trade Price** (plus optional bulk qty threshold) per SKU, auto-applying trade pricing when selling to registered contractors or bulk quantities.

- [ ] **18. Live Manager PIN Enforcement at the Till**
  - Wire **Manager approval codes** directly into POS so any over-limit discount, void, or return prompts for a valid manager PIN and logs the approving manager in the Audit Log.

- [ ] **19. Customer Lay-Bys & Project Deposits**
  - Accept instalment deposits toward a quotation or material order, track remaining balance, reserve stock, and release goods once settled.

- [ ] **20. USD ↔ ZiG Exchange Rate History**
  - Stamp the exact FX rate used on each sale, bill, and payment, and keep a daily exchange rate history log so rate changes never distort past reports.

- [ ] **21. Cost Update on Receive PO (With Approval Confirmation)**
  - When receiving a PO with a different supplier unit cost, prompt for **explicit manager/owner confirmation** before updating the product's weighted average cost (and flag any SKU whose margin dropped below target).

- [ ] **22. Damaged / Breakage Write-Offs**
  - Quick write-off workflow for torn cement bags, broken tiles, or damaged stock that deducts branch inventory and posts the cost loss straight to `Breakage & Shrinkage` on the P&L.

---

## Innovative & Problem-Solving Features

- [ ] **23. Smart Construction Material Calculator → One-Click Quote / Cart**
  - Built-in calculators (**Brickwork / Durawall**, **Concrete Slab**, **Plastering**, **IBR Roofing**, **Tiling**) that compute exact material quantities + wastage % using live stock SKUs and send the list straight to **POS**, **Quote**, or **BOQ**.

- [ ] **24. Diaspora / Project Owner Verified WhatsApp Collection Alerts**
  - One-tap WhatsApp alert sent to remote/diaspora project owners whenever materials are collected from a Paid-Now/Collect-Later order (items collected today, remaining yard balance, timestamp, and receiver signature).

- [ ] **25. Price & Margin Shield (Inflation & FX Guard)**
  - Highlights SKUs whose gross margin dropped below target % after supplier cost or ZiG rate changes, with manager-approved category bulk repricing preview.

- [ ] **26. Stock Velocity & Dead-Stock Cash Finder**
  - Estimates **Days of Stock Left** from sales velocity (with 1-click Draft PO) and flags **Dead / Slow-Moving Stock** tying up working capital.

- [ ] **27. Offline-First Till Queue (Wi-Fi / ZESA Resilience)**
  - Queue cash till sales locally when internet drops, issue an offline receipt number, and automatically sync queued sales to Firestore when connectivity returns.

- [ ] **28. One-Tap WhatsApp Overdue Credit Reminders**
  - Send pre-filled WhatsApp payment reminders directly from **Customers** and **Invoices** for overdue credit accounts (with 30 / 60 / 90+ day aging badges).

- [ ] **29. Expired Quote Price-Revalidation Guard**
  - Flag expired quotations and offer a 1-click **"Refresh to Current Prices"** button before converting an old quote into an invoice.

- [ ] **30. Builder / Foreman Referral & Rebate Tracker**
  - Track local builders/foremen who bring clients to the yard and accrue configurable store-credit rebates (e.g., 1–2%) redeemable on future purchases.

- [ ] **31. Per-Branch Profit & Loss Filter**
  - Filter **Overview** and **Reports & Books (P&L)** by a single branch (e.g., *Main Yard*, *Msasa Depot*, *City Counter*) to compare depot profitability and expense/shrinkage leaks.

- [ ] **32. Hardware Kits / Product Bundles**
  - Define pre-packaged kits (e.g., *Toilet Installation Kit*, *Door Lock & Hinge Pack*) sold as a single till click that automatically deducts all component SKUs from branch stock.

- [ ] **33. One-Click Printable / WhatsApp Price List**
  - Generate and share a formatted Retail or Contractor Trade Price List by category (Print/PDF or WhatsApp text) whenever material prices update.

---

## Core Functionality & Usability

- [ ] **34. Safe Delete Confirmations**
  - Replace instant one-click deletes on SKUs, BOQs, and Employees with a clean confirmation dialog so staff never accidentally wipe live records.

- [ ] **35. Date-Range Presets & Table Pagination**
  - Add `Today / This Week / This Month / Custom` date filters and clean pagination across Invoices, Bills, Payments, and Audit Logs to keep large ledgers fast.

- [ ] **36. Direct Mobile Camera Capture & Yard Mode**
  - Enable `capture="environment"` on **Upload Quote Photo** for instant rear-camera scanning on phones/tablets, plus thumb-friendly controls on **Stock Take** and **Yard Collections**.

- [ ] **37. Installable App (PWA Manifest & Icon)**
  - Add `public/manifest.webmanifest`, `public/icon-192.svg`, and `<link rel="manifest">` + theme-color meta tags in `index.html`.

- [ ] **38. Duplicate / Clone Document Button**
  - One-click Duplicate on Quotations, BOQs, and Purchase Orders.







