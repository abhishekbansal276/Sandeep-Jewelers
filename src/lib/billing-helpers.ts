// Shared billing, tax, Udhari, and archive upload helpers used by Billing and Kitty Redemption
import type { User as FirebaseUser } from 'firebase/auth';
import type { BillPdfPayload } from '@/utils/export';
import { getBillPDFBase64 } from '@/utils/export';

export const BILL_PURITIES = [
  '24K',
  '22K',
  '20K',
  '18K',
  '999',
  '950',
  '925',
  '916',
  '833',
  '750',
  '700',
  'NA',
];

export const BILL_CATEGORIES = [
  'Ring',
  'Chain',
  'Necklace',
  'Earrings',
  'Bracelet',
  'Bangle',
  'Pendant',
  'Anklet',
  'Coin',
  'Other',
];

export const BILL_METALS = ['Gold', 'Silver', 'Platinum', 'Diamond', 'Other'];

export const MAX_DISCOUNT_PERCENT = 10;

export interface BillItemCalcInput {
  productCode?: string;
  productId?: string;
  category: string;
  metal: string;
  purity: string;
  grossWeight: number;
  stoneWeight: number;
  netWeight: number;
  rate: number;
  makingCharges: number;
  makingType: 'fixed' | 'per_gram' | 'percentage';
  otherCharges?: Array<{
    id: string;
    name: string;
    amount: number;
    taxable: boolean;
  }>;
  discount: number;
  discountType: 'fixed' | 'percentage';
  huid?: string;
  description?: string;
  productImage?: {
    fileId: string;
    fileName: string;
    mimeType?: string;
  };
}

export interface BillItemCalcResult {
  netWeight: number;
  metalValue: number;
  makingAmount: number;
  otherChargesTotal: number;
  subtotal: number;
  discountAmount: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTax: number;
  totalAmount: number;
}

/**
 * Compute weights, metal value, making charges, discount, and GST for a single bill item.
 */
export function calculateBillItemTotals(
  item: BillItemCalcInput,
  isGstBill: boolean
): BillItemCalcResult {
  const netWeight = Math.max(
    0,
    (Number(item.grossWeight) || 0) - (Number(item.stoneWeight) || 0)
  );
  const metalValue = netWeight * (Number(item.rate) || 0);
  const rawMaking = Number(item.makingCharges) || 0;
  let makingAmount = rawMaking;
  if (item.makingType === 'percentage') {
    makingAmount = (metalValue * rawMaking) / 100;
  } else if (item.makingType === 'per_gram') {
    makingAmount = netWeight * rawMaking;
  }

  const otherChargesTotal = (item.otherCharges || []).reduce(
    (sum, c) => sum + (Number(c.amount) || 0),
    0
  );
  const subtotal = metalValue + makingAmount + otherChargesTotal;

  let discountAmount = Number(item.discount) || 0;
  if (item.discountType === 'percentage') {
    const cappedPct = Math.min(MAX_DISCOUNT_PERCENT, Math.max(0, discountAmount));
    discountAmount = (subtotal * cappedPct) / 100;
  }
  const taxableValue = Math.max(0, subtotal - discountAmount);

  const cgstRate = isGstBill ? 1.5 : 0;
  const sgstRate = isGstBill ? 1.5 : 0;
  const igstRate = isGstBill ? 3 : 0;
  const isInterstate = false;

  const cgstAmount = isInterstate ? 0 : (taxableValue * cgstRate) / 100;
  const sgstAmount = isInterstate ? 0 : (taxableValue * sgstRate) / 100;
  const igstAmount = isInterstate ? (taxableValue * igstRate) / 100 : 0;
  const totalTax = cgstAmount + sgstAmount + igstAmount;
  const totalAmount = taxableValue + totalTax;

  return {
    netWeight,
    metalValue,
    makingAmount,
    otherChargesTotal,
    subtotal,
    discountAmount,
    taxableValue,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalTax,
    totalAmount,
  };
}

export interface BillTotalsInput {
  items: BillItemCalcInput[];
  isGstBill: boolean;
  hallmarkCharges?: number;
  cadCharges?: number;
  billDiscount?: number;
  billDiscountType?: 'fixed' | 'percentage';
  paidAmount?: number;
}

export interface BillTotalsResult {
  subtotal: number;
  hallmarkCharges: number;
  cadCharges: number;
  itemDiscountTotal: number;
  billDiscountAmount: number;
  totalDiscount: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  totalGrossWeight: number;
  totalStoneWeight: number;
  totalNetWeight: number;
  totalMetalValue: number;
  totalMakingCharges: number;
  totalOtherCharges: number;
}

/**
 * Compute aggregate bill totals including bill-level Hallmark/CAD charges, discounts, and GST.
 */
export function calculateBillSummaryTotals(input: BillTotalsInput): BillTotalsResult {
  const {
    items,
    isGstBill,
    hallmarkCharges: rawHallmark = 0,
    cadCharges: rawCad = 0,
    billDiscount = 0,
    billDiscountType = 'fixed',
    paidAmount = 0,
  } = input;

  let subtotal = 0;
  let itemDiscountTotal = 0;
  let itemTaxableSum = 0;
  let totalGrossWeight = 0;
  let totalStoneWeight = 0;
  let totalNetWeight = 0;
  let totalMetalValue = 0;
  let totalMakingCharges = 0;
  let totalOtherCharges = 0;

  items.forEach((item) => {
    const t = calculateBillItemTotals(item, isGstBill);
    subtotal += t.subtotal;
    itemDiscountTotal += t.discountAmount;
    itemTaxableSum += t.taxableValue;
    totalGrossWeight += Number(item.grossWeight) || 0;
    totalStoneWeight += Number(item.stoneWeight) || 0;
    totalNetWeight += Math.max(0, t.netWeight);
    totalMetalValue += t.metalValue;
    totalMakingCharges += t.makingAmount;
    totalOtherCharges += t.otherChargesTotal;
  });

  const hallmarkCharges = Number.isFinite(Number(rawHallmark))
    ? Math.max(0, Number(rawHallmark))
    : 0;
  const cadCharges = Number.isFinite(Number(rawCad)) ? Math.max(0, Number(rawCad)) : 0;

  const cleanBillDisc = Number.isFinite(Number(billDiscount))
    ? Math.max(0, Number(billDiscount))
    : 0;
  let billDiscountAmount = cleanBillDisc;
  if (billDiscountType === 'percentage') {
    const cappedPct = Math.min(MAX_DISCOUNT_PERCENT, cleanBillDisc);
    billDiscountAmount = (itemTaxableSum * cappedPct) / 100;
  }

  const taxableValue = Math.max(0, itemTaxableSum - billDiscountAmount) + hallmarkCharges + cadCharges;
  const totalDiscount = itemDiscountTotal + billDiscountAmount;

  const cgstRate = isGstBill ? 1.5 : 0;
  const sgstRate = isGstBill ? 1.5 : 0;
  const igstRate = isGstBill ? 3 : 0;
  const isInterstate = false;

  const cgst = isInterstate ? 0 : (taxableValue * cgstRate) / 100;
  const sgst = isInterstate ? 0 : (taxableValue * sgstRate) / 100;
  const igst = isInterstate ? (taxableValue * igstRate) / 100 : 0;
  const totalTax = cgst + sgst + igst;

  const totalAmount = taxableValue + totalTax;
  const balanceDue = Math.max(0, totalAmount - (Number(paidAmount) || 0));

  return {
    subtotal,
    hallmarkCharges,
    cadCharges,
    itemDiscountTotal,
    billDiscountAmount,
    totalDiscount,
    taxableValue,
    cgst,
    sgst,
    igst,
    totalTax,
    totalAmount,
    paidAmount: Number(paidAmount) || 0,
    balanceDue,
    totalGrossWeight,
    totalStoneWeight,
    totalNetWeight,
    totalMetalValue,
    totalMakingCharges,
    totalOtherCharges,
  };
}

export interface UdhariSubEntryRecord {
  id: string;
  billId: string;
  billNumber: string;
  billType: 'gst_invoice' | 'rough_estimate';
  date: Date;
  billTotal: number;
  paidAtBilling: number;
  principalAmount: number;
  interestRate: number;
  interestAmount: number;
  amount: number;
  repaymentType: 'fixed_date' | 'monthly_emi';
  durationMonths?: number;
  emiAmount?: number;
  dueDate: Date;
  itemsSummary: string;
  notes?: string;
}

export interface LedgerEntryLike {
  id: string;
  customerId: string;
  type: 'credit' | 'debit' | 'adjustment';
  billNumber?: string;
  udhariId?: string;
  referenceId?: string;
  description?: string;
  itemsSummary?: string;
  principalAmount?: number;
  interestRate?: number;
  interestAmount?: number;
  repaymentType?: 'months' | 'fixed_date' | 'monthly_emi';
  durationMonths?: number;
  emiAmount?: number;
  amount: number;
  balance?: number;
  date: Date;
  dueDate?: Date;
  notes?: string;
  status?: string;
  udhariBreakdown?: UdhariSubEntryRecord[];
}

export interface OpenUdhariSummary {
  customerId: string;
  total: number;
  openItems: Array<{ id: string; billNumber: string; remaining: number; date: Date }>;
}

/**
 * Compute remaining open Udhari balance and open entries for a customer from ledger records.
 */
export function computeCustomerOpenUdhari(
  customerId: string,
  ledgerEntries: LedgerEntryLike[]
): OpenUdhariSummary {
  if (!customerId) {
    return { customerId: '', total: 0, openItems: [] };
  }

  const custEntries = ledgerEntries.filter((l) => l.customerId === customerId);
  const credits = custEntries
    .filter((e) => e.type === 'credit')
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const debits = custEntries
    .filter((e) => e.type === 'debit')
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const remByCredit = new Map<string, number>();
  for (const c of credits) {
    remByCredit.set(c.id, Math.max(0, Number(c.amount) || 0));
  }

  const unallocated: number[] = [];
  for (const d of debits) {
    let left = Math.max(0, Number(d.amount) || 0);
    if (left <= 0) continue;
    const target = credits.find(
      (c) =>
        (d.udhariId && c.id === d.udhariId) ||
        (!d.udhariId && d.billNumber && c.billNumber === d.billNumber)
    );
    if (target) {
      const curRem = remByCredit.get(target.id) || 0;
      const apply = Math.min(left, curRem);
      remByCredit.set(target.id, Math.max(0, curRem - apply));
      left -= apply;
    }
    if (left > 0) unallocated.push(left);
  }

  for (const amt of unallocated) {
    let left = amt;
    for (const c of credits) {
      if (left <= 0) break;
      const curRem = remByCredit.get(c.id) || 0;
      if (curRem <= 0) continue;
      const apply = Math.min(left, curRem);
      remByCredit.set(c.id, Math.max(0, curRem - apply));
      left -= apply;
    }
  }

  const openItems = credits
    .map((c) => ({
      id: c.id,
      billNumber: c.billNumber || c.description || 'Udhari',
      remaining: Math.round(remByCredit.get(c.id) || 0),
      date: c.date,
    }))
    .filter((item) => item.remaining > 0);

  const total = Math.max(
    0,
    Math.round(
      credits.reduce((s, c) => s + (Number(c.amount) || 0), 0) -
        debits.reduce((s, d) => s + (Number(d.amount) || 0), 0)
    )
  );

  return { customerId, total, openItems };
}

export interface UdhariScheduleResult {
  principal: number;
  ratePct: number;
  monthsCount: number;
  interestAmount: number;
  totalPayable: number;
  emiAmount: number;
  dueDate: Date | null;
  finalDueDate: Date | null;
}

/**
 * Calculate Udhari/Biyaj schedule for Fixed Date or Monthly EMI repayment plans.
 */
export function calculateUdhariPlanSchedule(params: {
  principalRaw: number;
  interestRate: number;
  repaymentType: 'fixed_date' | 'monthly_emi';
  months: number;
  fixedDate?: string;
  baseMs: number | null;
}): UdhariScheduleResult {
  const principal = Math.max(0, Math.round(params.principalRaw));
  const ratePct = Math.max(0, Number(params.interestRate) || 0);
  const monthsCount = Math.max(1, Math.round(Number(params.months) || 1));
  const baseDate = params.baseMs !== null ? new Date(params.baseMs) : null;

  if (params.repaymentType === 'fixed_date') {
    const targetDate = params.fixedDate
      ? new Date(params.fixedDate)
      : baseDate
      ? new Date(baseDate.getTime() + 30 * 24 * 60 * 60 * 1000)
      : null;
    const interestAmount = Math.round(principal * (ratePct / 100));
    const totalPayable = principal + interestAmount;
    return {
      principal,
      ratePct,
      monthsCount: 1,
      interestAmount,
      totalPayable,
      emiAmount: 0,
      dueDate: targetDate,
      finalDueDate: targetDate,
    };
  }

  const interestAmount = Math.round(principal * (ratePct / 100) * monthsCount);
  const totalPayable = principal + interestAmount;
  const finalDueDate = baseDate ? new Date(baseDate) : null;
  if (finalDueDate) {
    finalDueDate.setMonth(finalDueDate.getMonth() + monthsCount);
  }

  const nextEmiDate = baseDate ? new Date(baseDate) : null;
  if (nextEmiDate) {
    nextEmiDate.setMonth(nextEmiDate.getMonth() + 1);
  }
  const emiAmount = Math.round(totalPayable / monthsCount);
  return {
    principal,
    ratePct,
    monthsCount,
    interestAmount,
    totalPayable,
    emiAmount,
    dueDate: nextEmiDate,
    finalDueDate,
  };
}

/**
 * Upload a generated Bill PDF to the authenticated server archive endpoint.
 */
export async function uploadBillPdfToServerArchive(params: {
  firebaseUser: FirebaseUser | null;
  payload: BillPdfPayload;
  billNumber: string;
  customerName: string;
}): Promise<{ ok: boolean; fileId?: string; fileName?: string; error?: string }> {
  try {
    if (!params.firebaseUser) {
      return { ok: false, error: 'Sign in required before uploading' };
    }
    const idToken = await params.firebaseUser.getIdToken();
    const { fileName, base64 } = await getBillPDFBase64(params.payload);
    const uploadRes = await fetch('/api/bills/upload-drive', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        fileName,
        pdfBase64: base64,
        billNumber: params.billNumber,
        customerName: params.customerName,
      }),
    });
    const resJson = (await uploadRes.json().catch(() => null)) as {
      ok?: boolean;
      fileId?: string;
      fileName?: string;
      error?: string;
    } | null;
    if (!uploadRes.ok || !resJson?.ok) {
      return { ok: false, error: resJson?.error || `HTTP ${uploadRes.status}` };
    }
    return {
      ok: true,
      fileId: resJson.fileId || '',
      fileName: resJson.fileName || fileName,
    };
  } catch {
    return { ok: false, error: 'Network error uploading PDF' };
  }
}

/**
 * Format a sequential document/bill number as "PREFIX-NUMBER" when prefix is provided,
 * or "NUMBER" only when prefix is empty/omitted.
 */
export function formatSequentialBillNumber(
  prefix: string | undefined | null,
  numberValue: number
): string {
  const cleanPrefix = (prefix || '').trim();
  const cleanNum = Math.max(1, Math.floor(Number(numberValue) || 1));
  return cleanPrefix ? `${cleanPrefix}-${cleanNum}` : String(cleanNum);
}
