// Core Types for Jewellery Store ERP

export interface Branch {
  id: string;
  name: string;
  address: string;
  city: string;
  state: string;
  stateCode: string;
  phone: string;
  email: string;
  gstin: string;
  invoicePrefix: string;
  estimatePrefix: string;
  goldRates?: GoldRate[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export type BillTemplateId = 'midnight_navy' | 'royal_maroon';

export interface Shop {
  id: string;
  name: string;
  tagline?: string;
  defaultBillTemplate?: BillTemplateId;
  logoUrl?: string;
  address: string;
  phone: string;
  email: string;
  website?: string;
  bankDetails?: BankDetails;
  invoiceFooter?: string;
  terms?: string;
  branches: Branch[];
  createdAt: Date;
  updatedAt: Date;
}

export interface BankDetails {
  bankName: string;
  accountName?: string;
  accountNumber: string;
  ifsc: string;
  branch: string;
  upiId?: string;
}

export interface User {
  uid: string;
  email: string;
  displayName?: string;
  role: 'owner' | 'manager' | 'accountant' | 'sales' | 'inventory' | 'collection';
  branchIds: string[];
  isActive: boolean;
  createdAt: Date;
  updatedAt?: Date;
}

export interface Customer {
  id: string;
  name: string;
  mobile: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
  pan?: string;
  aadhaar?: string;
  email?: string;
  gstin?: string;
  originatingBranchId: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
}

export interface Product {
  id: string;
  code: string;
  name: string;
  category: string;
  metal: 'gold' | 'silver' | 'platinum' | 'diamond' | 'other';
  purity: string;
  grossWeight: number;
  stoneWeight: number;
  netWeight: number;
  huid?: string;
  hallmarkStatus?: 'verified' | 'pending' | 'not_applicable';
  purchaseDate: Date;
  purchaseRate: number;
  purchaseValue: number;
  supplierId?: string;
  sourceBranchId: string;
  images: ProductImage[];
  status: 'available' | 'reserved' | 'sold' | 'returned' | 'damaged' | 'transferred';
  currentBranchId: string;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
}

export interface ProductImage {
  id: string;
  fileName: string;
  driveFileId: string;
  driveUrl: string;
  mimeType: string;
  size: number;
  isPrimary: boolean;
  uploadedAt: Date;
  uploadedBy: string;
}

export interface Karigar {
  id: string;
  name: string;
  role?: 'karigar' | 'supplier' | 'both';
  contact: string;
  address?: string;
  itemsSupplied: string[];
  purchaseHistory: PurchaseRecord[];
  weightSummary: number;
  valueSummary: number;
  outstanding?: number;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PurchaseRecord {
  id: string;
  productId: string;
  date: Date;
  weight: number;
  value: number;
  rate: number;
}

export interface StockMovement {
  id: string;
  productId: string;
  type: 'purchase' | 'sale' | 'return' | 'reservation' | 'release' | 'damage' | 'adjustment' | 'transfer_out' | 'transfer_in';
  quantity: number;
  weight: number;
  referenceId?: string;
  referenceType?: 'bill' | 'estimate' | 'order' | 'transfer';
  fromBranchId?: string;
  toBranchId?: string;
  status: 'pending' | 'completed' | 'cancelled';
  notes?: string;
  createdAt: Date;
  createdBy: string;
}

export interface Bill {
  id: string;
  billNumber: string;
  type: 'gst_invoice' | 'rough_estimate';
  branchId: string;
  customerId: string;
  customerSnapshot: Customer;
  items: BillItem[];
  subtotal: number;
  hallmarkCharges?: number;
  cadCharges?: number;
  totalDiscount: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  totalAmount: number;
  amountInWords: string;
  payments: Payment[];
  balanceDue: number;
  status: 'draft' | 'finalized' | 'cancelled';
  estimateId?: string;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
  finalizedAt?: Date;
  finalizedBy?: string;
}

export interface BillItem {
  id: string;
  productId?: string;
  productCode?: string;
  productSnapshot: Partial<Product>;
  category: string;
  metal: string;
  purity: string;
  grossWeight: number;
  stoneWeight: number;
  netWeight: number;
  rate: number;
  makingCharges: number;
  makingType: 'fixed' | 'per_gram' | 'percentage';
  otherCharges: OtherCharge[];
  discount: number;
  discountType: 'fixed' | 'percentage';
  huid?: string;
  description?: string;
  taxableValue: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
}

export interface OtherCharge {
  id: string;
  name: string;
  amount: number;
  taxable: boolean;
  taxRate?: number;
}

export interface Payment {
  id: string;
  billId?: string;
  customerId?: string;
  type: 'sale' | 'udhari' | 'kitty' | 'kitty_redemption' | 'girvi_principal' | 'girvi_interest' | 'order_advance' | 'customer_advance';
  amount: number;
  method: 'cash' | 'upi' | 'bank_transfer' | 'card' | 'cheque' | 'credit' | 'kitty_adjustment' | 'udhari_adjustment' | 'other';
  reference?: string;
  date: Date;
  branchId: string;
  receivedBy: string;
  notes?: string;
  allocations?: PaymentAllocation[];
  createdAt: Date;
}

export interface PaymentAllocation {
  id: string;
  paymentId: string;
  billId?: string;
  ledgerEntryId?: string;
  amount: number;
}

export interface CustomerLedgerEntry {
  id: string;
  customerId: string;
  type: 'credit' | 'debit' | 'adjustment';
  amount: number;
  balance: number;
  referenceId: string;
  referenceType: 'bill' | 'payment' | 'credit_note' | 'adjustment' | 'kitty_redemption';
  date: Date;
  dueDate?: Date;
  notes?: string;
  createdAt: Date;
  createdBy: string;
}

export interface GoldRate {
  id: string;
  metal: 'gold' | 'silver';
  purity: string;
  rate: number;
  unit: 'gram' | 'kg';
  effectiveDate: Date;
  source: 'manual' | 'auto';
  provider?: string;
  fetchedAt?: Date;
  branchId?: string;
  isActive: boolean;
  overrideReason?: string;
  createdAt: Date;
  createdBy: string;
}

export interface KittyScheme {
  id: string;
  name: string;
  durationMonths: number;
  installmentAmount: number;
  installmentFrequency: 'weekly' | 'biweekly' | 'monthly';
  startDate: Date;
  endDate: Date;
  eligibilityRules?: string;
  maturityRules: string;
  benefitPolicy: string;
  bonusType?: 'percent' | 'fixed';
  bonusValue?: number;
  terms: string;
  branchId: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface KittyMember {
  id: string;
  schemeId: string;
  customerId: string;
  tokenNumber: string;
  joiningDate: Date;
  expectedInstallments: number;
  paidInstallments: number;
  missedInstallments: number;
  totalExpected: number;
  totalPaid: number;
  maturityDate: Date;
  status: 'active' | 'matured' | 'closed' | 'defaulted';
  createdAt: Date;
  updatedAt: Date;
}

export interface KittyTransaction {
  id: string;
  schemeId: string;
  memberId: string;
  type: 'installment' | 'adjustment' | 'refund' | 'redemption';
  amount: number;
  installmentNumber?: number;
  date: Date;
  method: 'cash' | 'upi' | 'bank_transfer' | 'card' | 'cheque' | 'kitty_adjustment' | 'udhari_adjustment' | 'other';
  reference?: string;
  notes?: string;
  billId?: string;
  billNumber?: string;
  redemptionMode?: 'purchase_item' | 'reduce_udhari' | 'udhari_and_purchase';
  udhariAdjustedAmount?: number;
  purchaseAppliedAmount?: number;
  createdAt: Date;
  createdBy: string;
}

export interface GirviRecord {
  id: string;
  customerId: string;
  branchId: string;
  items: GirviItem[];
  images?: ProductImage[];
  totalValuation: number;
  principalAmount: number;
  depositDate: Date;
  dueDate: Date;
  terms: string;
  interestMethod: 'monthly' | 'annual' | 'daily';
  interestRate: number;
  calculationMethod: 'simple' | 'compound';
  calculationBasis: 'principal' | 'reducing';
  compounding: boolean;
  gracePeriodDays: number;
  rounding: 'none' | 'nearest' | 'up' | 'down';
  paymentAllocation: 'interest_first' | 'principal_first' | 'proportional';
  status: 'active' | 'partially_paid' | 'overdue' | 'closed' | 'redeemed';
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
}

export interface GirviItem {
  id: string;
  description: string;
  metal: string;
  purity: string;
  grossWeight: number;
  netWeight: number;
  huid?: string;
  images: ProductImage[];
  valuation: number;
}

export interface GirviTransaction {
  id: string;
  recordId: string;
  type: 'principal' | 'interest';
  amount: number;
  date: Date;
  method: 'cash' | 'upi' | 'bank_transfer' | 'card' | 'cheque' | 'other';
  reference?: string;
  notes?: string;
  createdAt: Date;
  createdBy: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  branchId: string;
  bookingDate: Date;
  expectedDeliveryDate: Date;
  items: OrderItem[];
  agreedRate: number;
  makingCharges: number;
  makingType?: 'fixed' | 'per_gram' | 'percentage';
  makingAmount?: number;
  estimatedAmount: number;
  advancePaid: number;
  additionalPayments: number;
  balanceAmount: number;
  karigarId?: string;
  status: 'received' | 'design_confirmed' | 'advance_received' | 'in_production' | 'quality_check' | 'ready_for_delivery' | 'delivered' | 'cancelled' | 'on_hold';
  statusHistory: OrderStatusHistory[];
  notes?: string;
  customerInstructions?: string;
  designApproval?: boolean;
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
}

export interface OrderItem {
  id: string;
  name: string;
  category: string;
  purity: string;
  estimatedWeight: number;
  images: OrderImage[];
  designNotes?: string;
}

export interface OrderImage {
  id: string;
  fileName: string;
  driveFileId: string;
  driveUrl: string;
  mimeType: string;
  size: number;
  uploadedAt: Date;
  uploadedBy: string;
}

export interface OrderStatusHistory {
  id: string;
  status: Order['status'];
  date: Date;
  notes?: string;
  updatedBy: string;
}

export interface RepairJob {
  id: string;
  ticketNumber: string;
  customerId: string;
  customerName: string;
  customerMobile: string;
  branchId: string;
  itemName: string;
  category: string;
  metal: 'gold' | 'silver' | 'platinum' | 'diamond' | 'other';
  purity: string;
  grossWeight: number;
  netWeight: number;
  issueDescription: string;
  karigarId?: string;
  karigarName?: string;
  receivedDate: Date;
  expectedDeliveryDate: Date;
  estimatedCost: number;
  advancePaid: number;
  balanceAmount: number;
  status: 'received' | 'in_repair' | 'ready' | 'delivered' | 'cancelled';
  notes?: string;
  images?: ProductImage[];
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
}

export interface Notification {
  id: string;
  type: 'udhari_due' | 'kitty_installment' | 'kitty_maturity' | 'girvi_due' | 'order_due' | 'low_stock' | 'gold_rate_stale' | 'drive_upload_failed';
  title: string;
  message: string;
  referenceId?: string;
  referenceType?: string;
  branchId?: string;
  isRead: boolean;
  createdAt: Date;
}

export interface AuditLog {
  id: string;
  action: 'create' | 'update' | 'finalize' | 'cancel' | 'reverse' | 'export' | 'access';
  entityType: string;
  entityId: string;
  userId: string;
  branchId: string;
  oldData?: Record<string, unknown>;
  newData?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
  createdAt: Date;
}

export interface NumberSequence {
  id: string;
  branchId: string;
  series: 'gst_invoice' | 'rough_estimate' | 'order' | 'kitty_token' | 'girvi' | 'payment';
  prefix: string;
  lastNumber: number;
  updatedAt: Date;
}

export interface DashboardStats {
  todaySales: number;
  gstBillCount: number;
  estimateCount: number;
  totalOutstanding: number;
  overdueAccounts: number;
  availableStock: number;
  goldWeightByPurity: Record<string, number>;
  kittyCollections: number;
  kittyMaturities: number;
  activeGirviRecords: number;
  ordersDueSoon: number;
  branchComparison: BranchComparison[];
}

export interface BranchComparison {
  branchId: string;
  branchName: string;
  sales: number;
  collections: number;
  outstanding: number;
  stockValue: number;
}