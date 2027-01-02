/** three letters, such as USD, ZWG (ZiG) or ZAR. The company decides which are on. */
export type CurrencyCode = string;

/** the key of a role. The company can add its own. */
export type UserRole = string;

export interface OrgMember {
  id: string;
  name: string;
  email?: string;
  mobile?: string;
  role: UserRole;
  /** rights given to, or taken from, this one person */
  extra: string[];
  blocked: string[];
  active: boolean;
  joined: boolean;
  managed: boolean;
  hasPin: boolean;
  lastSeen?: string;
  tempUntil?: string;
}
export type DraftType = 'sale' | 'invoice' | 'quote' | 'po' | 'bill' | 'expense';
/** something started and not finished. No number, no stock, no money */
export interface Draft { id: string; type: DraftType; party?: string; note?: string; total?: number; lines?: number; branch?: string; by: string; byId?: string; at: string; changedBy?: string; form: Record<string, any> }
export interface RoleDef { key: string; name: string; perms: string[]; maxDiscount: number; builtIn: boolean }
export interface OrgInvite { id: string; orgId: string; orgName: string; role: string }
export interface Currency { code: string; name: string; symbol: string; active: boolean }
export interface PayMethod { name: string; type: 'cash' | 'mobile' | 'bank'; currency: string; accountId?: string; active: boolean }
export interface BankDetail { bank: string; name: string; number: string; branch?: string; currency?: string; swift?: string }
export type BankPlace = 'quote' | 'invoice' | 'receipt' | 'report';
export interface Company { id: string; name: string; role: string; logo?: string }
export interface Organization { id: string; name: string; members: OrgMember[]; roles: RoleDef[] }

export type ConstructionCategory = string;
export const DEFAULT_CATEGORIES: string[] = ['Cement & Aggregates', 'Steel & Rebar', 'Timber & Roofing', 'Plumbing & Drainage', 'Electrical & Lighting', 'Paint & Finishes', 'Hardware & Tools'];
export type ConstructionUnit = string;

export const DEFAULT_UNITS: ConstructionUnit[] = [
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

export interface ShopSettings {
  id?: string;
  /** only when a website is connected to this company */
  web?: { email?: string; remind: number; url?: string; shown: number; waiting: number };
  shopName: string;
  address: string;
  phone: string;
  email?: string;
  taxNumber: string;
  vatNumber?: string;
  baseCurrency: CurrencyCode;
  secondaryCurrency: CurrencyCode;
  /** how many of the second currency make one US dollar. 0 until it is set */
  exchangeRate: number;
  rates: Record<string, number>;
  rateHistory?: { code: string; rate: number; at: string; by?: string }[];
  currencies: Currency[];
  methods: PayMethod[];
  /** the rate that applies now: 0 when the company is not VAT registered */
  vatRate: number;
  /** the rate that is typed in Settings, on or off */
  vatRateSaved: number;
  vatRegistered: boolean;
  branches: string[];
  returnsPolicy?: string;
  receiptFooter?: string;
  brandColor?: string;
  logoDataUrl?: string;
  faviconDataUrl?: string;
  bankAccounts: BankDetail[];
  showBank: Partial<Record<BankPlace, boolean>>;
  lockDate?: string;
  cashierMaxDiscount?: number;
  managerMaxDiscount?: number;
  allowNegativeStock?: boolean;
  requireShift?: boolean;
  receiptPaperMm?: number;
  fiscalDeviceId?: string;
  fiscalEnabled?: boolean;
  website?: string;
  activeModules?: Record<string, boolean>;
  erpConfig?: Record<string, unknown>;
  texts?: Record<string, string>;
}

export interface Product {
  id: string;
  /** shows on the website. Missing when no website is connected */
  web?: boolean;
  /** a new price waits to be confirmed for the website */
  webWait?: boolean;
  pics?: { url: string; thumb?: string; path?: string; small?: string }[];
  sku: string;
  barcode?: string;
  name: string;
  category: ConstructionCategory;
  unit: string;
  bulkUnit?: string;
  packSize?: number;
  costPrice: number;
  sellingPrice: number;
  reorderLevel: number;
  supplierName: string;
  branchStock: Record<string, number>;
  /** stock: counted. service: delivery, cutting. deposit: money held and given back */
  kind?: 'stock' | 'service' | 'deposit' | 'kit';
  tradePrice?: number;
  bulkPrice?: number;
  bulkQty?: number;
  /** ZIMRA goods code */
  hsCode?: string;
  /** true when it may be sold, counted and moved in parts, such as 1.5 metres */
  split?: boolean;
  parts?: { productId: string; qty: number }[];
  /** paid for or on lay-by, still in the yard */
  held?: Record<string, number>;
  vatExempt?: boolean;
  openPrice?: boolean;
  bulkOf?: string;
  updatedAt?: string;
}

export interface SaleItem {
  productId: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  qty: number;
  discountPct?: number;
  /** the shop's own price at the time, when it was different */
  listPrice?: number;
  returnedQty?: number;
  collectedQty?: number;
  returnedHeld?: number;
  /** the price follows the quantity and the customer until someone types one */
  auto?: boolean;
  parts?: { productId: string; name: string; unit: string; qty: number }[];
  kind?: string;
  unitPrice: number;
  costPrice: number;
  lineTotal: number;
}

export type PaymentMethod = string;

export interface SplitPaymentLine {
  method: string;
  currency: CurrencyCode;
  amount: number;
  rate?: number;
  baseUsd: number;
  reference?: string;
  builderId?: string;
}

export interface Sale {
  id: string;
  invoiceNumber: string;
  date: string;
  branch: string;
  customerName: string;
  customerPhone?: string;
  contractorId?: string;
  servedBy?: string;
  paymentMethod: PaymentMethod;
  splitPayments?: SplitPaymentLine[];
  changeGivenUsd?: number;
  change?: { method: string; currency: string; amount: number; baseUsd: number };
  currency: CurrencyCode;
  items: SaleItem[];
  subtotal: number;
  vatAmount: number;
  total: number;
  costTotal: number;
  returnedTotal?: number;
  voidReason?: string;
  status: 'Paid' | 'On Credit' | 'Partial' | 'Void' | 'Returned';
  at?: string;
  vatRate?: number;
  amountPaid?: number;
  balanceDue?: number;
  dueDate?: string;
  source?: string;
  shiftId?: string;
  servedById?: string;
  customerTaxNumber?: string;
  approvedBy?: string;
  collect?: 'Waiting' | 'Done';
  ownerPhone?: string;
  builderId?: string;
  builderName?: string;
  rebate?: number;
  laybyNumber?: string;
  fiscal?: FiscalResult;
  warnings?: string[];
  /** made without internet and not sent yet */
  waiting?: boolean;
  flags?: Record<string, unknown>;
  returns?: { no: string; mode: string; date: string; by: string; approvedBy?: string; reason: string; total: number; refund?: { method: string; currency?: string; amount?: number; baseUsd: number } }[];
}

export interface BoqItem {
  id: string;
  productId?: string;
  sku?: string;
  description: string;
  unit: string;
  quantity: number;
  wastagePct: number;
  unitRate: number;
  costRate?: number;
}

export interface BoqSection {
  id: string;
  code: string;
  title: string;
  items: BoqItem[];
}

export type BoqStatus = 'Draft' | 'Issued' | 'Approved' | 'Converted';

export interface BillOfQuantities {
  id: string;
  boqNumber: string;
  projectTitle: string;
  clientName: string;
  contractorId?: string;
  siteLocation: string;
  status: BoqStatus;
  contingencyPct: number;
  vatRate: number;
  sections: BoqSection[];
  subtotal: number;
  contingencyAmount: number;
  vatAmount: number;
  grandTotal: number;
  createdAt: string;
  updatedAt: string;
}

export interface ContractorPayment {
  id: string;
  date: string;
  amount: number;
  method: string;
  reference: string;
}

export interface Contractor {
  id: string;
  companyName: string;
  contactPerson: string;
  phone: string;
  activeSite: string;
  creditLimit: number;
  currentBalance: number;
  paymentTermsDays: number;
  lastActivityDate: string;
  payments: ContractorPayment[];
  email?: string;
  taxNumber?: string;
  blocked?: boolean;
  priceTier?: 'retail' | 'trade';
  no?: string;
  address?: string;
  vatNumber?: string;
  notes?: string;
}

export interface FiscalResult { test?: boolean; qr?: string; code?: string; no?: number; day?: number; device?: number; at?: string }
export interface Collection { id: string; collectionNumber: string; at: string; date: string; saleId: string; invoiceNumber: string; customerName: string; ownerPhone?: string; branch: string; collectedBy: string; vehicle?: string; by: string; signatureDataUrl?: string; done?: boolean; items: { name: string; qty: number; unit?: string; left: number }[] }
export interface Layby { id: string; laybyNumber: string; date: string; dueDate: string; branch: string; customerName: string; customerPhone: string; total: number; paid: number; balance: number; status: string; invoiceNumber?: string; items: SaleItem[]; payments: { no: string; date: string; method: string; currency: string; amount: number; baseUsd: number }[] }
export interface Builder { id: string; no?: string; name: string; phone?: string; ratePct: number; active?: boolean; balance: number; earned: number }

/** a report or an alert that is sent by itself */
export interface ReportPlan { id: string; no?: string; name: string; size: 'simple' | 'executive' | 'comprehensive' | 'stock'; freq: 'now' | 'daily' | 'weekly' | 'monthly'; at?: string; days?: number[]; dow?: number; dom?: number; branch?: string; channels: string[]; people: string[]; emails?: string[]; phone?: string; profit?: boolean; parts?: string[]; note?: string; active: boolean; next?: string; lastAt?: string; lastState?: string; lastProblem?: string }
export interface Supplier {
  id: string;
  no?: string;
  address?: string;
  vatNumber?: string;
  notes?: string;
  name: string;
  category: ConstructionCategory;
  contactName: string;
  phone: string;
  leadTimeDays: number;
  email?: string;
  taxNumber?: string;
}

export interface PurchaseOrderItem {
  productId: string;
  receivedQty?: number;
  newItem?: { name: string; sku?: string; unit: string; category?: string; sellingPrice: number };
  sku: string;
  name: string;
  unit: string;
  qty: number;
  unitCost: number;
  lineTotal: number;
}

export type PoStatus = 'Draft' | 'Ordered' | 'Part received' | 'Received' | 'Cancelled';

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  supplierName: string;
  branch: string;
  orderDate: string;
  expectedDate: string;
  status: PoStatus;
  items: PurchaseOrderItem[];
  totalCost: number;
  vatMode?: 'none' | 'added' | 'included';
  supplierRef?: string;
  fromUpload?: boolean;
  billId?: string;
  billNumber?: string;
}

export interface TradeDocItem {
  discountPct?: number;
  /** the shop's own price at the time, when it was different */
  listPrice?: number;
  productId?: string;
  sku?: string;
  name: string;
  unit: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
}

export type TradeDocType = 'quotation' | 'delivery_note';

export interface TradeDocument {
  id: string;
  docNumber: string;
  docType: TradeDocType;
  date: string;
  validUntil?: string;
  customerName: string;
  customerPhone?: string;
  siteAddress: string;
  branch: string;
  driverVehicle?: string;
  status: string;
  items: TradeDocItem[];
  subtotal: number;
  vatAmount: number;
  total: number;
  vatRate?: number;
  contractorId?: string;
  invoiceId?: string;
  invoiceNumber?: string;
  note?: string;
  /** came from the website */
  online?: { order: string; pay: string; ful: string };
}

export interface ShiftMoney { blind?: boolean; expected: number; usd: number; float: number; in: number; out: number; toHq: number }
export interface HqCash { id: string; no: string; date: string; shiftId: string; shiftNumber: string; branch: string; currency: string; amount: number; carriedBy: string; sentBy: string; status: 'On the way' | 'Received'; received?: number; gap?: number; receivedBy?: string; receivedAt?: string; signatureDataUrl?: string; note?: string }
export interface TillShift {
  id: string;
  shiftNumber: string;
  branch: string;
  cashierName: string;
  openedAt: string;
  closedAt?: string;
  openingFloatUsd: number;
  openingFloatZwg: number;
  cashToHqUsd: number;
  expectedUsd: number;
  countedUsd?: number;
  gapUsd?: number;
  note?: string;
  hqSignatureName?: string;
  hqSignatureDataUrl?: string;
  hqHandoverSignedAt?: string;
  status: 'Open' | 'Closed';
  cashierId?: string;
  floats?: Record<string, number>;
  live?: Record<string, ShiftMoney>;
  summary?: Record<string, ShiftMoney>;
  expected?: Record<string, number>;
  counted?: Record<string, number>;
  gaps?: Record<string, number>;
  closedBy?: string;
  waiting?: boolean;
}

export interface Expense {
  id: string;
  expenseNumber: string;
  date: string;
  branch: string;
  category: string;
  description: string;
  paidFrom: string;
  amount: number;
  currency?: string;
  paidAmount?: number;
  vatAmount?: number;
  reference?: string;
  status?: string;
  cancelReason?: string;
  by?: string;
}

export interface JournalLine {
  accountCode: string;
  accountName: string;
  accountType: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  debit: number;
  credit: number;
}

export interface JournalEntry {
  id: string;
  journalNumber: string;
  date: string;
  memo: string;
  lines: JournalLine[];
  totalAmount: number;
  reversed?: boolean;
}

export interface StockAdjustment {
  id: string;
  no?: string;
  date: string;
  branch: string;
  productId: string;
  sku: string;
  productName: string;
  unit: string;
  previousQty: number;
  countedQty: number;
  deltaQty: number;
  valueImpact: number;
  reason: string;
  adjustedBy: string;
}

export interface ActivityLog {
  id: string;
  timestamp: string;
  actorName: string;
  action: string;
  reference: string;
  details: string;
}

export interface Employee {
  id: string;
  employeeCode: string;
  fullName: string;
  position: string;
  branch: string;
  phone?: string;
  payFrequency: 'Monthly' | 'Bi-Weekly';
  basicSalary: number;
  allowances: number;
  deductions: number;
  paye?: number;
  aidsLevy?: number;
  nssa?: number;
  zimdef?: number;
  active: boolean;
  nationalId?: string; dob?: string; email?: string; address?: string; kinName?: string; kinRelation?: string; kinPhone?: string; department?: string; startDate?: string; contractType?: string; contractEnd?: string;
  payMethod?: 'Bank' | 'Mobile money' | 'Cash'; bankName?: string; bankBranch?: string; accountName?: string; accountTail?: string; accountCurrency?: string; mobileTail?: string; nssaNumber?: string; taxNumber?: string;
  leftOn?: string; leftReason?: string; payOwing?: number; leaves?: { leftOn?: string; leftReason?: string; backOn?: string }[]; custom?: Record<string, string | number | boolean>;
}
/** a box the owner has added to every staff profile */
export interface StaffField { key: string; label: string; type: 'text' | 'number' | 'date' | 'dropdown' | 'yesno'; options?: string[]; section: string; required?: boolean; hidden?: boolean; private?: boolean }

export interface PayRunLine {
  employeeId: string;
  employeeCode: string;
  fullName: string;
  position: string;
  branch: string;
  basicSalary: number;
  allowances: number;
  deductions: number;
  paye?: number;
  aidsLevy?: number;
  nssa?: number;
  zimdef?: number;
  advanceDeduction?: number;
  customDeductions?: { name: string; amount: number; employer?: boolean }[];
  netPay: number;
  gross?: number;
  nssaEmployer?: number;
  otherDeductions?: number;
  payBy?: string;
  ownDeductions?: number;
}

export interface PayRun {
  id: string;
  runNumber: string;
  period: string;
  payDate: string;
  paidFrom: string;
  lines: PayRunLine[];
  grossTotal: number;
  deductionsTotal: number;
  payeTotal?: number;
  aidsLevyTotal?: number;
  nssaTotal?: number;
  zimdefTotal?: number;
  advanceDeductionsTotal?: number;
  netTotal: number;
  status: 'Posted' | 'Draft';
}

export interface VendorBill {
  id: string;
  billNumber: string;
  vendorName: string;
  billDate: string;
  dueDate: string;
  branch: string;
  reference?: string;
  description: string;
  vatAmount?: number;
  total: number;
  balanceDue: number;
  status: 'Open' | 'Partially Paid' | 'Paid' | 'Cancelled';
  vendorId?: string;
  category?: string;
  poId?: string;
  poNumber?: string;
  cancelReason?: string;
}

export interface CreditNote {
  id: string;
  noteNumber: string;
  kind: 'customer_credit' | 'vendor_credit';
  date: string;
  partyName: string;
  partyId?: string;
  reason: string;
  amount: number;
  remainingAmount: number;
  status: 'Open' | 'Applied' | 'Refunded';
}

export interface PaymentRecord {
  id: string;
  paymentNumber: string;
  direction: 'received' | 'made';
  date: string;
  partyName: string;
  partyId?: string;
  documentId?: string;
  documentNumber?: string;
  method: string;
  reference?: string;
  amount: number;
  currency?: string;
  paidAmount?: number;
  onAccount?: number;
  status?: 'Recorded' | 'Edited' | 'Cancelled';
  by?: string;
  history?: { at: string; by: string; reason: string; was: { date?: string; amount?: number; paidAmount?: number; currency?: string; method?: string; reference?: string } }[];
}

export interface RecurringTemplate {
  id: string;
  no?: string;
  profileName: string;
  kind: 'invoice' | 'expense' | 'bill';
  partyName: string;
  partyId?: string;
  category: string;
  branch: string;
  frequency: 'Weekly' | 'Monthly' | 'Quarterly';
  nextRunDate: string;
  lastRunDate?: string;
  amount: number;
  paidFrom?: string;
  status: 'Active' | 'Paused';
}

export interface BankAccount {
  id: string;
  accountName: string;
  accountType: 'Cash Till' | 'Bank' | 'Mobile Money';
  currency: CurrencyCode;
  accountNumber?: string;
  branch?: string;
  openingBalance: number;
  currentBalance: number;
  purpose?: string;
  bookUsd?: number;
  active: boolean;
}

export interface BankTransaction {
  id: string;
  txNumber: string;
  date: string;
  type: 'Deposit' | 'Withdrawal' | 'Transfer' | 'FX Conversion';
  accountId: string;
  accountName: string;
  toAccountId?: string;
  toAccountName?: string;
  amount: number;
  currency: CurrencyCode;
  fxRate?: number;
  convertedAmount?: number;
  reference?: string;
  description: string;
  against?: string;
  reconciled: boolean;
}

export interface StockTransfer {
  id: string;
  transferNumber: string;
  date: string;
  fromBranch: string;
  toBranch: string;
  productId: string;
  sku: string;
  productName: string;
  unit: string;
  qty: number;
  transferredBy: string;
  note?: string;
  status: 'Completed';
}

export interface ChartAccount {
  id: string;
  code: string;
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  description?: string;
  builtIn?: boolean;
  active: boolean;
}

/** a photo or document kept as proof */
export interface KeptFile { id: string; no?: string; path: string; name: string; mime: string; size: number; forId: string; forKind: string; by: string; at: string; docType?: string; docName?: string; expires?: string }

export interface CalcMaterial { name: string; unit: string; by: 'part' | 'unit' | 'per'; amount: number; packVolume?: number; of?: string; whole: boolean; productId?: string }
export interface Calculator { id: string; no?: string; name: string; measure: 'volume' | 'area' | 'length' | 'count'; note: string; dryFactor: number; wastagePct: number; openings: boolean; active: boolean; materials: CalcMaterial[] }

export interface AttendanceRecord {
  id: string;
  no?: string;
  date: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  branch: string;
  status: 'Present' | 'Late' | 'Half Day' | 'Absent' | 'Leave';
  clockIn?: string;
  clockOut?: string;
  note?: string;
}

export interface StaffAdvance {
  id: string;
  advanceNumber: string;
  date: string;
  employeeId: string;
  employeeName: string;
  kind: 'Salary Advance' | 'Staff Loan';
  amount: number;
  monthlyDeduction: number;
  balanceRemaining: number;
  paidFrom: string;
  reason: string;
  status: 'Open' | 'Repaid' | 'Cancelled';
  cancelReason?: string;
  repayments?: { id: string; date: string; method: string; amount: number; by: string; cancelled?: string }[];
}

export type NavTab =
  | 'pos'
  | 'inventory'
  | 'position'
  | 'capital'
  | 'old'
  | 'stock_take'
  | 'customers'
  | 'collections'
  | 'laybys'
  | 'builders'
  | 'prices'
  | 'quotes'
  | 'invoices'
  | 'sales_receipts'
  | 'recurring_invoices'
  | 'payments_received'
  | 'credit_notes'
  | 'vendors'
  | 'expenses'
  | 'recurring_expenses'
  | 'purchase_orders'
  | 'po_upload'
  | 'bills'
  | 'recurring_bills'
  | 'payments_made'
  | 'vendor_credits'
  | 'banking'
  | 'boq'
  | 'calculator'
  | 'rfq_matcher'
  | 'cashups'
  | 'staff'
  | 'daily_register'
  | 'advances_loans'
  | 'payroll'
  | 'books'
  | 'insights'
  | 'active_modules'
  | 'texts'
  | 'settings'
  | 'customisation'
  | 'users_roles'
  | 'audit_backup'
  | 'backups'
  | 'migration';
