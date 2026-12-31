export type CurrencyCode = 'USD' | 'ZWG';

export type UserRole = 'owner' | 'manager' | 'accountant' | 'cashier';

export interface OrgMember {
  uid?: string;
  email: string;
  name: string;
  role: UserRole;
  active: boolean;
}

export interface OrgInvite {
  id: string;
  orgId: string;
  orgName: string;
  email: string;
  name: string;
  role: UserRole;
  invitedBy: string;
  createdAt: string;
}

export interface Organization {
  id: string;
  ownerId: string;
  memberIds: string[];
  memberRoles: Record<string, UserRole>;
  members: OrgMember[];
  name: string;
  address: string;
  phone: string;
  taxNumber: string;
  baseCurrency: CurrencyCode;
  secondaryCurrency: CurrencyCode;
  exchangeRate: number;
  vatRate: number;
  vatRegistered?: boolean;
  branches: string[];
  returnsPolicy?: string;
  receiptFooter?: string;
  brandColor?: string;
  logoDataUrl?: string;
  lockDate?: string;
  cashierMaxDiscount?: number;
  managerMaxDiscount?: number;
  allowNegativeStock?: boolean;
  receiptPaperMm?: number;
  fiscalDeviceId?: string;
  fiscalEnabled?: boolean;
  website?: string;
  activeModules?: Record<string, boolean>;
  erpConfig?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export type ConstructionCategory =
  | 'Cement & Aggregates'
  | 'Steel & Rebar'
  | 'Timber & Roofing'
  | 'Plumbing & Drainage'
  | 'Electrical & Lighting'
  | 'Paint & Finishes'
  | 'Hardware & Tools';

export type ConstructionUnit =
  | 'bag'
  | 'length'
  | 'sheet'
  | 'm³'
  | 'm²'
  | 'box'
  | 'kg'
  | 'litre'
  | 'roll'
  | 'each';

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
  ownerId: string;
  shopName: string;
  address: string;
  phone: string;
  taxNumber: string;
  baseCurrency: CurrencyCode;
  secondaryCurrency: CurrencyCode;
  exchangeRate: number;
  vatRate: number;
  vatRegistered?: boolean;
  branches: string[];
  returnsPolicy?: string;
  receiptFooter?: string;
  brandColor?: string;
  logoDataUrl?: string;
  lockDate?: string;
  cashierMaxDiscount?: number;
  managerMaxDiscount?: number;
  allowNegativeStock?: boolean;
  receiptPaperMm?: number;
  fiscalDeviceId?: string;
  fiscalEnabled?: boolean;
  website?: string;
  activeModules?: Record<string, boolean>;
  erpConfig?: Record<string, unknown>;
  updatedAt?: string;
}

export interface Product {
  id: string;
  orgId: string;
  ownerId: string;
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
  returnedQty?: number;
  unitPrice: number;
  costPrice: number;
  lineTotal: number;
}

export type PaymentMethod =
  | 'Cash (USD)'
  | 'Cash (ZWG)'
  | 'EcoCash / Mobile'
  | 'Bank Transfer'
  | 'Contractor Credit'
  | 'Split Payment';

export interface SplitPaymentLine {
  method: string;
  currency: CurrencyCode;
  amount: number;
  baseUsd: number;
  reference?: string;
}

export interface Sale {
  id: string;
  orgId: string;
  ownerId: string;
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
  currency: CurrencyCode;
  items: SaleItem[];
  subtotal: number;
  vatAmount: number;
  total: number;
  costTotal: number;
  returnedTotal?: number;
  voidReason?: string;
  status: 'Paid' | 'On Credit' | 'Partial' | 'Void' | 'Returned';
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
  orgId: string;
  ownerId: string;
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
  orgId: string;
  ownerId: string;
  companyName: string;
  contactPerson: string;
  phone: string;
  activeSite: string;
  creditLimit: number;
  currentBalance: number;
  paymentTermsDays: number;
  lastActivityDate: string;
  payments: ContractorPayment[];
}

export interface Supplier {
  id: string;
  orgId: string;
  ownerId: string;
  name: string;
  category: ConstructionCategory;
  contactName: string;
  phone: string;
  leadTimeDays: number;
}

export interface PurchaseOrderItem {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  qty: number;
  unitCost: number;
  lineTotal: number;
}

export type PoStatus = 'Draft' | 'Ordered' | 'Received';

export interface PurchaseOrder {
  id: string;
  orgId: string;
  ownerId: string;
  poNumber: string;
  supplierName: string;
  branch: string;
  orderDate: string;
  expectedDate: string;
  status: PoStatus;
  items: PurchaseOrderItem[];
  totalCost: number;
}

export interface TradeDocItem {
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
  orgId: string;
  ownerId: string;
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
}

export interface TillShift {
  id: string;
  orgId: string;
  ownerId: string;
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
}

export interface Expense {
  id: string;
  orgId: string;
  ownerId: string;
  expenseNumber: string;
  date: string;
  branch: string;
  category: string;
  description: string;
  paidFrom: string;
  amount: number;
  vatAmount?: number;
  reference?: string;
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
  orgId: string;
  ownerId: string;
  journalNumber: string;
  date: string;
  memo: string;
  lines: JournalLine[];
  totalAmount: number;
  reversed?: boolean;
}

export interface StockAdjustment {
  id: string;
  orgId: string;
  ownerId: string;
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
  orgId: string;
  ownerId: string;
  timestamp: string;
  actorName: string;
  action: string;
  reference: string;
  details: string;
}

export interface Employee {
  id: string;
  orgId: string;
  ownerId: string;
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
}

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
  customDeductions?: { name: string; amount: number }[];
  netPay: number;
}

export interface PayRun {
  id: string;
  orgId: string;
  ownerId: string;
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
  orgId: string;
  ownerId: string;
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
  status: 'Open' | 'Partially Paid' | 'Paid';
}

export interface CreditNote {
  id: string;
  orgId: string;
  ownerId: string;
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
  orgId: string;
  ownerId: string;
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
}

export interface RecurringTemplate {
  id: string;
  orgId: string;
  ownerId: string;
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
  status: 'Active' | 'Paused';
}

export interface BankAccount {
  id: string;
  orgId: string;
  ownerId: string;
  accountName: string;
  accountType: 'Cash Till' | 'Bank' | 'Mobile Money';
  currency: CurrencyCode;
  accountNumber?: string;
  branch?: string;
  openingBalance: number;
  currentBalance: number;
  active: boolean;
}

export interface BankTransaction {
  id: string;
  orgId: string;
  ownerId: string;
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
  reconciled: boolean;
}

export interface StockTransfer {
  id: string;
  orgId: string;
  ownerId: string;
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
  orgId: string;
  ownerId: string;
  code: string;
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  description?: string;
  active: boolean;
}

export interface AttendanceRecord {
  id: string;
  orgId: string;
  ownerId: string;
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
  orgId: string;
  ownerId: string;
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
  status: 'Open' | 'Repaid';
}

export type NavTab =
  | 'pos'
  | 'inventory'
  | 'stock_take'
  | 'customers'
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
  | 'bills'
  | 'recurring_bills'
  | 'payments_made'
  | 'vendor_credits'
  | 'banking'
  | 'boq'
  | 'rfq_matcher'
  | 'cashups'
  | 'staff'
  | 'daily_register'
  | 'advances_loans'
  | 'payroll'
  | 'books'
  | 'insights'
  | 'active_modules'
  | 'settings'
  | 'customisation'
  | 'users_roles'
  | 'audit_backup'
  | 'migration';
