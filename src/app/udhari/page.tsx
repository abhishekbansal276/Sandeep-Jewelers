// Udhari / Khata Page - Firestore-backed Customer Ledger, Dues & Payments
'use client';

import React, { startTransition, useEffect, useMemo, useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useForm } from 'react-hook-form';
import {
  Search,
  User,
  CreditCard,
  Calendar,
  AlertTriangle,
  ArrowDownLeft,
  ChevronDown,
  ChevronRight,
  Plus,
  Filter,
  MessageSquare,
  X,
  Loader2,
  Download,
  Eye,
  ReceiptText,
  Package,
} from 'lucide-react';
import { formatCurrency, formatDate, formatWeight } from '@/utils/format';
import { exportToExcel } from '@/utils/export';
import { toast } from 'react-hot-toast';
import { cn } from '@/utils/cn';
import { Customer, Product } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useConfirm } from '@/context/ConfirmContext';
import { addDocument, fetchCollection } from '@/lib/firestore-helpers';
import { Pagination, usePagination } from '@/components/ui/Pagination';
import { ProductPhotoThumb } from '@/components/products/ProductPhoto';
import { getPrimaryProductImage } from '@/lib/product-photo';

interface BillLineItem {
  productId?: string;
  productCode?: string;
  productImage?: {
    fileId: string;
    fileName: string;
    mimeType?: string;
  };
  huid?: string;
  category: string;
  metal: string;
  purity: string;
  grossWeight: number;
  stoneWeight: number;
  netWeight: number;
  rate: number;
  makingCharges: number;
  makingType: 'fixed' | 'percentage' | 'per_gram';
  otherCharges?: Array<{ id: string; name: string; amount: number; taxable?: boolean }>;
  discount?: number;
  discountType?: 'fixed' | 'percentage';
}

interface LinkedBillRecord {
  id: string;
  billNumber: string;
  type: 'gst_invoice' | 'rough_estimate';
  customerId: string;
  customerName?: string;
  items?: BillLineItem[];
  subtotal?: number;
  hallmarkCharges?: number;
  cadCharges?: number;
  totalDiscount?: number;
  totalTax?: number;
  totalAmount: number;
  paidAmount?: number;
  balanceDue?: number;
  notes?: string;
  driveFileId?: string;
  driveFileName?: string;
  createdAt: Date;
}

interface UdhariSubEntry {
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
  repaymentType?: string;
  durationMonths?: number;
  emiAmount?: number;
  dueDate?: Date;
  itemsSummary?: string;
  notes?: string;
}

interface EnrichedUdhariSubEntry extends UdhariSubEntry {
  linkedBill?: LinkedBillRecord;
  soldItems: string[];
}

interface LedgerEntry {
  id: string;
  customerId: string;
  customerName?: string;
  customerMobile?: string;
  customerAddress?: string;
  branchId?: string;
  type: 'credit' | 'debit' | 'adjustment';
  description?: string;
  itemsSummary?: string;
  notes?: string;
  principalAmount?: number;
  interestRate?: number;
  interestAmount?: number;
  repaymentType?: 'months' | 'fixed_date' | 'monthly_emi';
  durationMonths?: number;
  emiAmount?: number;
  amount: number;
  balance: number;
  referenceId: string;
  referenceType: string;
  billNumber?: string;
  udhariId?: string;
  udhariBreakdown?: UdhariSubEntry[];
  date: Date;
  dueDate?: Date;
  finalDueDate?: Date;
  status?: string;
  lastReminder?: Date;
}

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'card', label: 'Card' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
];

interface PaymentFormValues {
  customerId: string;
  udhariId?: string;
  amount: number;
  method: string;
  reference: string;
  date: string;
  notes: string;
}

interface AppliedUdhariPayment {
  id: string;
  date: Date;
  amount: number;
  description: string;
  notes?: string;
}

interface ComputedUdhariRecord {
  id: string;
  entry: LedgerEntry;
  linkedBill?: LinkedBillRecord;
  billNumber: string;
  customerName: string;
  customerMobile: string;
  customerAddress: string;
  soldItems: string[];
  subEntries: EnrichedUdhariSubEntry[];
  purpose: string;
  totalUdhari: number;
  paidAmount: number;
  remainingAmount: number;
  isPartiallyPaid: boolean;
  appliedPayments: AppliedUdhariPayment[];
  dueDate: Date;
  finalDueDate?: Date;
  daysOverdue: number;
  status: string;
}

export default function UdhariPage() {
  const { dataReady, user, firebaseUser, branchId, branches } = useAuth();
  const { confirm } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [bills, setBills] = useState<LinkedBillRecord[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const [activeTab, setActiveTab] = useState<'ledger' | 'dues' | 'customers'>('ledger');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [viewingEntry, setViewingEntry] = useState<LedgerEntry | null>(null);
  const [viewingCustomerId, setViewingCustomerId] = useState<string | null>(null);
  const [expandedUdhariIds, setExpandedUdhariIds] = useState<Set<string>>(() => new Set());
  const [filterStatus, setFilterStatus] = useState<'all' | 'overdue' | 'upcoming' | 'completed'>('all');
  const [dateRange, setDateRange] = useState<{ from: string; to: string }>({ from: '', to: '' });
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    startTransition(() => {
      setNowMs(Date.now());
    });
  }, []);

  const {
    register,
    watch,
    setValue,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<PaymentFormValues>({
    defaultValues: {
      customerId: '',
      udhariId: '',
      amount: 0,
      method: 'cash',
      reference: '',
      date: '',
      notes: '',
    },
  });

  const watchedPaymentCustomerId = watch('customerId');

  const toggleExpandUdhari = (id: string) => {
    setExpandedUdhariIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [ledgerData, custData, billsData, prodData] = await Promise.all([
        fetchCollection<LedgerEntry>('customerLedger'),
        fetchCollection<Customer>('customers'),
        fetchCollection<LinkedBillRecord>('bills'),
        fetchCollection<Product>('products'),
      ]);
      setLedgerEntries(ledgerData);
      setCustomers(custData);
      setBills(billsData);
      setProducts(prodData);
    } catch {
      toast.error('Failed to load ledger');
    } finally {
      setLoading(false);
    }
  };

  const billsById = useMemo(() => {
    const map = new Map<string, LinkedBillRecord>();
    for (const b of bills) {
      map.set(b.id, b);
    }
    return map;
  }, [bills]);

  const billsByNumber = useMemo(() => {
    const map = new Map<string, LinkedBillRecord>();
    for (const b of bills) {
      if (b.billNumber) map.set(b.billNumber, b);
    }
    return map;
  }, [bills]);

  const getLinkedBill = (entry: {
    referenceId?: string;
    billNumber?: string;
    referenceType?: string;
  }): LinkedBillRecord | undefined => {
    if (entry.referenceId && billsById.has(entry.referenceId)) {
      return billsById.get(entry.referenceId);
    }
    if (entry.billNumber && billsByNumber.has(entry.billNumber)) {
      return billsByNumber.get(entry.billNumber);
    }
    return undefined;
  };

  const computeLineItemMetrics = (item: BillLineItem) => {
    const netWt = Number(item.netWeight) || 0;
    const rate = Number(item.rate) || 0;
    const metalValue = netWt * rate;
    const makingAmount =
      item.makingType === 'percentage'
        ? metalValue * ((Number(item.makingCharges) || 0) / 100)
        : item.makingType === 'per_gram'
        ? netWt * (Number(item.makingCharges) || 0)
        : Number(item.makingCharges) || 0;
    const otherTotal = (item.otherCharges || []).reduce((s, c) => s + (Number(c.amount) || 0), 0);
    const grossSub = metalValue + makingAmount + otherTotal;
    const discountAmount =
      item.discountType === 'percentage'
        ? grossSub * ((Number(item.discount) || 0) / 100)
        : Number(item.discount) || 0;
    const lineTotal = Math.max(0, grossSub - discountAmount);
    return { netWt, metalValue, makingAmount, lineTotal };
  };

  const formatSoldItemsList = (bill?: LinkedBillRecord, fallbackSummary?: string) => {
    if (bill?.items && bill.items.length > 0) {
      return bill.items.map((it) => {
        const mp = [it.metal, it.purity].filter(Boolean).join(' ');
        const wt = Number(it.netWeight) || 0;
        const { lineTotal } = computeLineItemMetrics(it);
        return `${it.category || 'Item'}${mp ? ` (${mp}` : ' ('}${wt > 0 ? `${mp ? ', ' : ''}${formatWeight(wt)}` : ''}) • ${formatCurrency(lineTotal)}`;
      });
    }
    if (fallbackSummary) {
      return fallbackSummary.split(',').map((s) => s.trim()).filter(Boolean);
    }
    return [];
  };

  const getUdhariPurpose = (entry: LedgerEntry, linkedBill?: LinkedBillRecord) => {
    if (entry.type === 'debit') {
      return entry.description || 'Udhari Payment Received';
    }
    if (linkedBill) {
      const billLabel = linkedBill.type === 'gst_invoice' ? 'GST Invoice' : 'Rough Estimate';
      const paid = Number(linkedBill.paidAmount) || 0;
      const prin = Number(entry.principalAmount ?? linkedBill.balanceDue ?? entry.amount) || 0;
      return paid > 0
        ? `Unpaid balance on ${billLabel} #${linkedBill.billNumber} (Paid ${formatCurrency(paid)} of ${formatCurrency(linkedBill.totalAmount)}, Balance ${formatCurrency(prin)})`
        : `Full credit sale on ${billLabel} #${linkedBill.billNumber} (Total ${formatCurrency(linkedBill.totalAmount)})`;
    }
    return entry.description || entry.notes || 'Credit Udhari';
  };

  useEffect(() => {
    if (!dataReady) return;
    loadData();
  }, [dataReady]);

  const udhariRecords = useMemo<ComputedUdhariRecord[]>(() => {
    const now = nowMs ?? 0;
    const creditsByCustomer = new Map<string, LedgerEntry[]>();
    const debitsByCustomer = new Map<string, LedgerEntry[]>();

    for (const entry of ledgerEntries) {
      if (entry.type === 'credit') {
        const list = creditsByCustomer.get(entry.customerId) || [];
        list.push(entry);
        creditsByCustomer.set(entry.customerId, list);
      } else if (entry.type === 'debit') {
        const list = debitsByCustomer.get(entry.customerId) || [];
        list.push(entry);
        debitsByCustomer.set(entry.customerId, list);
      }
    }

    const result: ComputedUdhariRecord[] = [];

    for (const [custId, rawCredits] of creditsByCustomer.entries()) {
      const credits = [...rawCredits].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
      );
      const debits = [...(debitsByCustomer.get(custId) || [])].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
      );

      const stateByCreditId = new Map<
        string,
        { remaining: number; paid: number; payments: AppliedUdhariPayment[] }
      >();
      for (const c of credits) {
        stateByCreditId.set(c.id, {
          remaining: Math.max(0, Number(c.amount) || 0),
          paid: 0,
          payments: [],
        });
      }

      const unallocatedDebits: Array<{ debit: LedgerEntry; left: number }> = [];

      // Pass 1: Allocate payments explicitly linked to a specific udhariId or billNumber
      for (const debit of debits) {
        let left = Math.max(0, Number(debit.amount) || 0);
        if (left <= 0) continue;

        const targetCredit = credits.find(
          (c) =>
            (debit.udhariId && c.id === debit.udhariId) ||
            (!debit.udhariId && debit.billNumber && c.billNumber === debit.billNumber)
        );
        if (targetCredit) {
          const st = stateByCreditId.get(targetCredit.id)!;
          const applyAmt = Math.min(left, st.remaining);
          if (applyAmt > 0) {
            st.remaining = Math.max(0, st.remaining - applyAmt);
            st.paid += applyAmt;
            st.payments.push({
              id: debit.id,
              date: debit.date,
              amount: applyAmt,
              description: debit.description || 'Payment',
              notes: debit.notes,
            });
            left -= applyAmt;
          }
        }
        if (left > 0) {
          unallocatedDebits.push({ debit, left });
        }
      }

      // Pass 2: Allocate remaining unlinked payments FIFO across open udhari entries
      for (const item of unallocatedDebits) {
        let left = item.left;
        for (const c of credits) {
          if (left <= 0) break;
          const st = stateByCreditId.get(c.id)!;
          if (st.remaining <= 0) continue;
          const applyAmt = Math.min(left, st.remaining);
          st.remaining = Math.max(0, st.remaining - applyAmt);
          st.paid += applyAmt;
          st.payments.push({
            id: item.debit.id,
            date: item.debit.date,
            amount: applyAmt,
            description: item.debit.description || 'Payment',
            notes: item.debit.notes,
          });
          left -= applyAmt;
        }
      }

      const cust = customers.find((c) => c.id === custId);
      const formatCustomerAddress = (customer?: Customer, fallback?: string) => {
        const direct = (fallback || '').trim();
        if (direct) return direct;
        if (!customer) return '';
        const primary = (customer.address || '').trim();
        const rest = [customer.city, customer.state, customer.pincode].filter(Boolean).join(', ');
        if (primary && rest && !primary.toLowerCase().includes((customer.city || '').toLowerCase())) {
          return `${primary}, ${rest}`;
        }
        return primary || rest;
      };
      for (const c of credits) {
        const st = stateByCreditId.get(c.id)!;
        const linkedBill = getLinkedBill(c);
        const dueDateVal = c.dueDate || c.date;
        const dueMs = new Date(dueDateVal).getTime();
        const diffDays = nowMs !== null ? Math.floor((now - dueMs) / (1000 * 60 * 60 * 24)) : 0;
        const totalUdhari = Number(c.amount) || 0;
        const paidAmount = Math.round(st.paid);
        const remainingAmount = Math.max(0, Math.round(totalUdhari - paidAmount));
        const computedStatus =
          remainingAmount <= 0 || c.status === 'completed'
            ? 'completed'
            : diffDays > 0
            ? 'overdue'
            : 'upcoming';

        const rawBreakdown: UdhariSubEntry[] =
          c.udhariBreakdown && c.udhariBreakdown.length > 0
            ? c.udhariBreakdown
            : [
                {
                  id: c.referenceId || c.id,
                  billId: c.referenceId || '',
                  billNumber: c.billNumber || linkedBill?.billNumber || c.description || c.referenceId || '-',
                  billType: linkedBill?.type || 'gst_invoice',
                  date: c.date,
                  billTotal: Number(linkedBill?.totalAmount ?? c.principalAmount ?? c.amount) || 0,
                  paidAtBilling: Number(linkedBill?.paidAmount) || 0,
                  principalAmount: Number(c.principalAmount ?? c.amount) || 0,
                  interestRate: Number(c.interestRate) || 0,
                  interestAmount: Number(c.interestAmount) || 0,
                  amount: Number(c.amount) || 0,
                  repaymentType: c.repaymentType,
                  durationMonths: c.durationMonths,
                  emiAmount: c.emiAmount,
                  dueDate: c.dueDate,
                  itemsSummary: c.itemsSummary,
                  notes: c.notes,
                },
              ];

        const subEntries: EnrichedUdhariSubEntry[] = rawBreakdown.map((sub) => {
          const subBill =
            (sub.billId && billsById.get(sub.billId)) ||
            (sub.billNumber && billsByNumber.get(sub.billNumber)) ||
            undefined;
          return {
            ...sub,
            linkedBill: subBill,
            soldItems: formatSoldItemsList(subBill, sub.itemsSummary),
          };
        });

        const combinedSoldItems = subEntries.flatMap((s) => s.soldItems);

        result.push({
          id: c.id,
          entry: c,
          linkedBill,
          billNumber:
            subEntries.length > 1
              ? subEntries.map((s) => s.billNumber).filter(Boolean).join(', ')
              : c.billNumber || linkedBill?.billNumber || c.referenceId || '-',
          customerName: c.customerName || cust?.name || 'Customer',
          customerMobile: c.customerMobile || cust?.mobile || '',
          customerAddress: formatCustomerAddress(cust, c.customerAddress),
          soldItems: combinedSoldItems.length > 0 ? combinedSoldItems : formatSoldItemsList(linkedBill, c.itemsSummary),
          subEntries,
          purpose:
            subEntries.length > 1
              ? `Combined from ${subEntries.length} bills (${subEntries.map((s) => s.billNumber).join(', ')})`
              : getUdhariPurpose(c, linkedBill),
          totalUdhari,
          paidAmount,
          remainingAmount,
          isPartiallyPaid: paidAmount > 0 && remainingAmount > 0,
          appliedPayments: st.payments.sort(
            (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
          ),
          dueDate: dueDateVal,
          finalDueDate: c.finalDueDate,
          daysOverdue: remainingAmount > 0 ? Math.max(0, diffDays) : 0,
          status: computedStatus,
        });
      }
    }

    return result.sort(
      (a, b) => new Date(b.entry.date).getTime() - new Date(a.entry.date).getTime()
    );
  }, [ledgerEntries, customers, billsById, billsByNumber, nowMs]);

  const customerSummaries = useMemo(() => {
    return customers.map((c) => {
      const custUdhari = udhariRecords.filter((r) => r.entry.customerId === c.id);
      const entries = ledgerEntries.filter((l) => l.customerId === c.id);
      const creditSales = entries
        .filter((e) => e.type === 'credit')
        .reduce((s, e) => s + Number(e.amount), 0);
      const payments = entries
        .filter((e) => e.type === 'debit')
        .reduce((s, e) => s + Number(e.amount), 0);
      const overdue = custUdhari
        .filter((r) => r.status === 'overdue')
        .reduce((s, r) => s + r.remainingAmount, 0);
      const dueSoon = custUdhari
        .filter((r) => r.status === 'upcoming')
        .reduce((s, r) => s + r.remainingAmount, 0);
      const currentOutstanding = Math.max(0, creditSales - payments);
      const creditEntries = custUdhari.map((r) => r.entry);
      const itemsTextList = custUdhari.map((r) => {
        const billTag = r.billNumber || r.entry.description || 'Credit';
        return r.soldItems.length > 0 ? `${billTag}: ${r.soldItems.join('; ')}` : billTag;
      });
      const primaryAddr = (c.address || '').trim();
      const restAddr = [c.city, c.state, c.pincode].filter(Boolean).join(', ');
      const fullAddress =
        primaryAddr && restAddr && !primaryAddr.toLowerCase().includes((c.city || '').toLowerCase())
          ? `${primaryAddr}, ${restAddr}`
          : primaryAddr || restAddr;
      return {
        id: c.id,
        customer: c.name,
        mobile: c.mobile,
        address: fullAddress,
        creditSales,
        payments,
        currentOutstanding,
        overdue,
        dueSoon,
        creditEntries,
        itemsTextList,
      };
    });
  }, [customers, ledgerEntries, udhariRecords]);

  const dueEntries = useMemo(() => {
    return udhariRecords.map((r) => ({
      ...r,
      principalAmount: r.entry.principalAmount,
      interestRate: r.entry.interestRate,
      interestAmount: r.entry.interestAmount,
      repaymentType: r.entry.repaymentType,
      durationMonths: r.entry.durationMonths,
      emiAmount: r.entry.emiAmount,
      amount: r.totalUdhari,
    }));
  }, [udhariRecords]);

  const filteredDueEntries = useMemo(() => {
    return dueEntries.filter((entry) => {
      const matchesStatus = filterStatus === 'all' || entry.status === filterStatus;
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        entry.customerName.toLowerCase().includes(q) ||
        entry.customerAddress.toLowerCase().includes(q) ||
        entry.billNumber.toLowerCase().includes(q) ||
        entry.soldItems.some((s) => s.toLowerCase().includes(q)) ||
        entry.purpose.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [dueEntries, filterStatus, searchQuery]);

  const filteredLedgerEntries = useMemo(() => {
    return udhariRecords.filter((rec) => {
      const entry = rec.entry;
      const itemsText = rec.soldItems.join(' ');
      const label = `${entry.description || ''} ${rec.billNumber} ${entry.notes || ''} ${itemsText} ${rec.customerName} ${rec.customerAddress}`.toLowerCase();
      const matchesCustomer = !selectedCustomerId || entry.customerId === selectedCustomerId;
      const matchesSearch = !searchQuery || label.includes(searchQuery.toLowerCase());
      const dStr = new Date(entry.date).toISOString().split('T')[0];
      const matchesDate = (!dateRange.from || dStr >= dateRange.from) && (!dateRange.to || dStr <= dateRange.to);
      return matchesCustomer && matchesSearch && matchesDate;
    });
  }, [udhariRecords, selectedCustomerId, searchQuery, dateRange]);

  const filteredCustomerSummaries = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return customerSummaries.filter(
      (c) =>
        c.customer.toLowerCase().includes(q) ||
        c.mobile.includes(searchQuery) ||
        c.address.toLowerCase().includes(q)
    );
  }, [customerSummaries, searchQuery]);

  const ledgerPagination = usePagination(filteredLedgerEntries, 10);
  const duesPagination = usePagination(filteredDueEntries, 10);
  const custSummaryPagination = usePagination(filteredCustomerSummaries, 10);

  const handleDownloadLinkedBill = async (
    key: string,
    entry: LedgerEntry,
    linkedBill?: LinkedBillRecord
  ) => {
    if (downloadingKey) return;
    const billNumber = (linkedBill?.billNumber || entry.billNumber || '').trim();
    if (!linkedBill && !billNumber) {
      toast.error('No bill attached to this entry');
      return;
    }
    if (!firebaseUser) {
      toast.error('Sign in required before downloading');
      return;
    }
    setDownloadingKey(key);
    try {
      const idToken = await firebaseUser.getIdToken();
      const prefix = linkedBill?.type === 'rough_estimate' ? 'Rough-Estimate' : 'GST-Invoice';
      const expectedFileName =
        linkedBill?.driveFileName ||
        `${prefix}-${billNumber}.pdf`.replace(/[<>:"/\\|?*]+/g, '-');

      const res = await fetch('/api/bills/download-drive', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          fileId: linkedBill?.driveFileId || '',
          fileName: expectedFileName,
          billNumber,
        }),
      });

      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
        toast.error(errJson?.error || 'Bill PDF not found in archive');
        return;
      }

      const blob = await res.blob();
      const finalName = res.headers.get('X-Archive-File-Name') || expectedFileName;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = finalName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success(`Downloaded ${finalName}`);
    } catch {
      toast.error('Network error downloading bill PDF');
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleOpenPaymentModal = (
    customerId?: string,
    udhariId?: string,
    suggestedAmount?: number
  ) => {
    const targetCustId = customerId || customers[0]?.id || '';
    const openForCust = udhariRecords.filter(
      (r) => r.entry.customerId === targetCustId && r.remainingAmount > 0
    );
    const chosenUdhariId = udhariId || openForCust[0]?.id || '';
    const chosenRec = openForCust.find((r) => r.id === chosenUdhariId);
    const defaultAmount =
      suggestedAmount !== undefined
        ? suggestedAmount
        : chosenRec
        ? chosenRec.remainingAmount
        : 0;

    reset({
      customerId: targetCustId,
      udhariId: chosenUdhariId,
      amount: defaultAmount,
      method: 'cash',
      reference: '',
      date: new Date().toISOString().split('T')[0],
      notes: '',
    });
    setShowPaymentModal(true);
  };

  const openWhatsAppChat = (mobile: string, message: string) => {
    const digits = (mobile || '').replace(/\D/g, '');
    const phone = digits.length === 10 ? `91${digits}` : digits;
    const url = phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  };

  const handleRecordPayment = async (data: PaymentFormValues) => {
    if (saving) return;
    const custName = customers.find((c) => c.id === data.customerId)?.name || 'customer';
    const ok = await confirm({
      title: 'Confirm Record Payment',
      message: `Record ${formatCurrency(Number(data.amount) || 0)} (${data.method.toUpperCase()}) payment from ${custName}?`,
      confirmLabel: 'Record Payment',
    });
    if (!ok) return;

    let completedPayload: {
      customerName: string;
      customerMobile: string;
      amount: number;
      method: string;
      payDate: Date;
      branchName: string;
      reference: string;
    } | null = null;

    setSaving(true);
    try {
      const cust = customers.find((c) => c.id === data.customerId);
      const summary = customerSummaries.find((s) => s.id === data.customerId);
      const targetRec = data.udhariId
        ? udhariRecords.find((r) => r.id === data.udhariId)
        : undefined;
      const currentBal = summary?.currentOutstanding || 0;
      const amount = Number(data.amount);
      const newBalance = Math.max(0, currentBal - amount);
      const targetRemainingAfter = targetRec
        ? Math.max(0, targetRec.remainingAmount - amount)
        : newBalance;
      const now = new Date();
      const payDate = new Date(data.date);
      const activeBranchId = branchId || branches[0]?.id || 'branch_1';
      const activeBranchName = branches.find((b) => b.id === activeBranchId)?.name || 'Sandeep Jewellers';

      const paymentId = await addDocument('payments', {
        customerId: data.customerId,
        customerName: cust?.name || 'Customer',
        type: 'udhari',
        amount,
        method: data.method,
        reference: data.reference || '',
        referenceDoc: targetRec ? `Udhari (${targetRec.billNumber})` : 'Udhari Collection',
        date: payDate,
        branchId: activeBranchId,
        branchName: activeBranchName,
        receivedBy: user?.displayName || 'Owner',
        status: 'completed',
        notes: data.notes || '',
        createdAt: now,
      });

      await addDocument('customerLedger', {
        customerId: data.customerId,
        customerName: cust?.name || 'Customer',
        customerMobile: cust?.mobile || '',
        branchId: activeBranchId,
        type: 'debit',
        description: targetRec
          ? `Udhari Payment (${targetRec.billNumber}) - ${data.method.toUpperCase()}`
          : `Udhari Payment - ${data.method.toUpperCase()}`,
        udhariId: targetRec?.id || undefined,
        billNumber: targetRec?.billNumber || undefined,
        amount,
        balance: newBalance,
        referenceId: paymentId,
        referenceType: 'payment',
        date: payDate,
        status: 'completed',
        notes: data.notes || '',
        createdAt: now,
        createdBy: user?.uid || '',
      });

      toast.success('Udhari payment saved!');
      setShowPaymentModal(false);
      await loadData();

      const paidOffSpecific = Boolean(targetRec && targetRec.remainingAmount > 0 && targetRemainingAfter <= 0);
      const paidOffAll = currentBal > 0 && newBalance <= 0;
      if (paidOffSpecific || paidOffAll) {
        completedPayload = {
          customerName: cust?.name || 'Customer',
          customerMobile: cust?.mobile || '',
          amount,
          method: data.method.toUpperCase(),
          payDate,
          branchName: activeBranchName,
          reference: data.reference || '',
        };
      }
    } catch {
      toast.error('Failed to record payment');
    } finally {
      setSaving(false);
    }

    if (completedPayload) {
      const sendMsg = await confirm({
        title: 'Udhari Paid in Full',
        message: `${completedPayload.customerName} has completed their full Udhari payment (${formatCurrency(completedPayload.amount)}). Send a confirmation message to the customer?`,
        confirmLabel: 'Send WhatsApp Message',
        cancelLabel: 'Skip',
      });
      if (sendMsg) {
        const refLine = completedPayload.reference ? `\nReference: ${completedPayload.reference}` : '';
        const paidMessage = [
          `Namaste ${completedPayload.customerName},`,
          `Thank you! We confirm receipt of your complete Udhari payment.`,
          '',
          `Amount Received: *${formatCurrency(completedPayload.amount)}* (${completedPayload.method})`,
          `Date: ${formatDate(completedPayload.payDate)}${refLine}`,
          `Remaining Udhari Balance: *${formatCurrency(0)} (Paid in Full)*`,
          '',
          `Thank you for your business!`,
          `Regards, ${completedPayload.branchName}`,
        ].join('\n');
        openWhatsAppChat(completedPayload.customerMobile, paidMessage);
        toast.success('WhatsApp opened with Udhari paid confirmation');
      }
    }
  };

  const handleSendReminder = (dueEntry: (typeof dueEntries)[0]) => {
    const planDetail =
      dueEntry.entry.repaymentType === 'monthly_emi' && dueEntry.emiAmount
        ? ` (EMI: ${formatCurrency(dueEntry.emiAmount)}/mo for ${dueEntry.durationMonths || 1} mos)`
        : dueEntry.entry.repaymentType === 'months' && dueEntry.durationMonths
        ? ` (${dueEntry.durationMonths} months plan)`
        : '';
    const message = `Dear ${dueEntry.customerName}, your pending Udhari payment of ${formatCurrency(
      dueEntry.remainingAmount
    )}${planDetail} for ${dueEntry.billNumber} is ${
      dueEntry.daysOverdue > 0
        ? `${dueEntry.daysOverdue} days overdue`
        : `due on ${formatDate(dueEntry.dueDate)}`
    }. Please make the payment at the earliest. - Sandeep Jewellers`;
    openWhatsAppChat(dueEntry.customerMobile, message);
    toast.success('WhatsApp opened with reminder message');
  };

  const getStatusBadge = (status: string) => {
    const badges: Record<string, string> = {
      pending: 'badge-warning',
      completed: 'badge-success',
      overdue: 'badge-error',
      upcoming: 'badge-info',
    };
    return badges[status] || 'badge-neutral';
  };

  const getRepaymentSummary = (entry: {
    repaymentType?: string;
    durationMonths?: number;
    emiAmount?: number;
    interestRate?: number;
    interestAmount?: number;
  }) => {
    const plan =
      entry.repaymentType === 'monthly_emi'
        ? `Monthly EMI (${formatCurrency(entry.emiAmount || 0)}/mo × ${entry.durationMonths || 1}m)`
        : entry.repaymentType === 'fixed_date'
        ? 'Fixed Date'
        : entry.repaymentType === 'months'
        ? `${entry.durationMonths || 1} Months`
        : null;
    const biyaj =
      entry.interestRate && entry.interestRate > 0
        ? `Biyaj ${entry.interestRate}%${entry.repaymentType === 'fixed_date' ? '' : '/mo'} (+${formatCurrency(entry.interestAmount || 0)})`
        : null;
    return { plan, biyaj };
  };

  const totalOutstanding = customerSummaries.reduce((s, c) => s + c.currentOutstanding, 0);
  const totalOverdue = customerSummaries.reduce((s, c) => s + c.overdue, 0);
  const totalDueSoon = customerSummaries.reduce((s, c) => s + c.dueSoon, 0);
  const overdueCount = customerSummaries.filter((c) => c.overdue > 0).length;

  return (
    <MainLayout pageLoading={loading} loadingLabel="Udhari / Khata">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-heading font-semibold text-[var(--color-charcoal)]">
              Udhari / Khata
            </h1>
            <p className="text-[var(--color-charcoal-light)] mt-1">
              Customer credit ledger, due dates, and collection reminders
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const rows = filteredCustomerSummaries.map((c) => ({
                  Customer: c.customer,
                  Mobile: c.mobile,
                  Address: c.address,
                  'Total Credit': c.creditSales,
                  'Total Paid': c.payments,
                  'Current Outstanding': c.currentOutstanding,
                  'Overdue Amount': c.overdue,
                  'Bills & Items Sold': c.itemsTextList.join(' | '),
                }));
                const ok = await exportToExcel(
                  rows,
                  `udhari-summary-${new Date().toISOString().split('T')[0]}.xlsx`,
                  'Udhari Summary'
                );
                if (ok) toast.success('Udhari report exported to Excel!');
                else toast.error('No records to export');
              }}
              className="btn-secondary"
            >
              <Download className="w-4 h-4" />
              Export Excel
            </button>
            <button onClick={() => handleOpenPaymentModal()} className="btn-primary">
              <Plus className="w-4 h-4" />
              Record Payment
            </button>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="card p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">Total Outstanding</p>
                <p className="text-2xl font-bold text-[var(--color-charcoal)] mt-1">
                  {formatCurrency(totalOutstanding)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--color-champagne)]">
                <CreditCard className="w-6 h-6 text-[var(--color-primary)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">Overdue Amount</p>
                <p className="text-2xl font-bold text-[var(--color-error)] mt-1">
                  {formatCurrency(totalOverdue)}
                </p>
                <p className="text-sm text-[var(--color-error)]">{overdueCount} customers overdue</p>
              </div>
              <div className="p-3 rounded-xl bg-red-50">
                <AlertTriangle className="w-6 h-6 text-[var(--color-error)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">Due Soon</p>
                <p className="text-2xl font-bold text-[var(--color-warning)] mt-1">
                  {formatCurrency(totalDueSoon)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-amber-50">
                <Calendar className="w-6 h-6 text-[var(--color-warning)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">Customers with Credit</p>
                <p className="text-2xl font-bold text-[var(--color-primary)] mt-1">
                  {customerSummaries.filter((c) => c.currentOutstanding > 0).length}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--color-champagne)]">
                <User className="w-6 h-6 text-[var(--color-primary)]" />
              </div>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="card">
          <div className="border-b border-[var(--color-border)]">
            <nav className="flex gap-1 px-4 overflow-x-auto overflow-y-hidden" role="tablist">
              {[
                { id: 'ledger', label: 'Ledger', icon: CreditCard },
                { id: 'dues', label: 'Due Dates', icon: Calendar },
                { id: 'customers', label: 'Customer Summary', icon: User },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as typeof activeTab)}
                  className={cn(
                    'flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-all whitespace-nowrap',
                    activeTab === tab.id
                      ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
                      : 'border-transparent text-[var(--color-charcoal-light)] hover:text-[var(--color-charcoal)]'
                  )}
                  role="tab"
                  aria-selected={activeTab === tab.id}
                >
                  <tab.icon className="w-4 h-4" />
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="card-body p-0">
            {loading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-[var(--color-charcoal-light)]">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--color-antique-gold)]" />
                <span>Loading udhari ledger...</span>
              </div>
            ) : (
              <>
                {activeTab === 'ledger' && (
                  <div className="space-y-0">
                    <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)]">
                      <div className="flex flex-col xl:flex-row gap-4">
                        <div className="relative flex-1 min-w-0">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-charcoal-light)]" />
                          <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search transactions..."
                            className="input pl-10"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={selectedCustomerId}
                            onChange={(e) => setSelectedCustomerId(e.target.value)}
                            className="input w-full sm:w-auto max-w-full"
                          >
                            <option value="">All Customers</option>
                            {customerSummaries.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.customer} ({formatCurrency(c.currentOutstanding)})
                              </option>
                            ))}
                          </select>
                          <Filter className="w-5 h-5 text-[var(--color-charcoal-light)]" />
                          <input
                            type="date"
                            value={dateRange.from}
                            onChange={(e) => setDateRange((prev) => ({ ...prev, from: e.target.value }))}
                            className="input w-full sm:w-auto"
                          />
                          <span className="text-[var(--color-charcoal-light)]">to</span>
                          <input
                            type="date"
                            value={dateRange.to}
                            onChange={(e) => setDateRange((prev) => ({ ...prev, to: e.target.value }))}
                            className="input w-full sm:w-auto"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="table-container max-h-[600px] overflow-y-auto">
                      <table className="table">
                        <thead className="sticky top-0 z-10">
                          <tr>
                            <th className="w-10"></th>
                            <th>Date</th>
                            <th>Customer</th>
                            <th>Bill, Items Sold & Udhari For</th>
                            <th>Biyaj & Plan</th>
                            <th className="text-right">Total Udhari</th>
                            <th className="text-right">Paid</th>
                            <th className="text-right">Remaining</th>
                            <th>Due Date</th>
                            <th>Status</th>
                            <th className="text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ledgerPagination.paginatedItems.map((rec) => {
                            const entry = rec.entry;
                            const isExpanded = expandedUdhariIds.has(rec.id);
                            return (
                              <React.Fragment key={rec.id}>
                                <tr className={rec.status === 'completed' ? 'bg-green-50/30' : ''}>
                                  <td>
                                    <button
                                      type="button"
                                      onClick={() => toggleExpandUdhari(rec.id)}
                                      className="inline-flex items-center gap-1 p-1 rounded hover:bg-[var(--color-warm-gray)] text-[var(--color-charcoal-light)]"
                                      title={isExpanded ? 'Hide payments' : 'Show payments'}
                                    >
                                      {isExpanded ? (
                                        <ChevronDown className="w-4 h-4" />
                                      ) : (
                                        <ChevronRight className="w-4 h-4" />
                                      )}
                                      {rec.appliedPayments.length > 0 && (
                                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[var(--color-champagne)] text-[var(--color-antique-gold)]">
                                          {rec.appliedPayments.length}
                                        </span>
                                      )}
                                    </button>
                                  </td>
                                  <td>{formatDate(entry.date)}</td>
                                  <td>
                                    <div className="font-medium text-[var(--color-charcoal)]">{rec.customerName}</div>
                                    {rec.customerMobile && (
                                      <div className="text-xs text-[var(--color-charcoal-light)]">
                                        {rec.customerMobile}
                                      </div>
                                    )}
                                    {rec.customerAddress && (
                                      <div className="text-xs text-[var(--color-charcoal-light)] max-w-[220px] break-words">
                                        {rec.customerAddress}
                                      </div>
                                    )}
                                  </td>
                                  <td className="max-w-sm">
                                    <div className="space-y-1.5">
                                      {rec.subEntries.map((sub, subIdx) => (
                                        <div
                                          key={`${sub.id}-${subIdx}`}
                                          className={cn(
                                            'space-y-0.5',
                                            rec.subEntries.length > 1 &&
                                              'p-2 rounded bg-[var(--color-ivory)] border border-[var(--color-border)]/70'
                                          )}
                                        >
                                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() => setViewingEntry(entry)}
                                              className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[var(--color-antique-gold)] hover:underline"
                                            >
                                              <ReceiptText className="w-3.5 h-3.5" />
                                              {rec.subEntries.length > 1 ? `#${subIdx + 1} ` : ''}
                                              {sub.billNumber}
                                            </button>
                                            <span className="text-[11px] font-semibold text-[var(--color-charcoal)] tabular-nums">
                                              {formatCurrency(sub.amount)}
                                            </span>
                                          </div>
                                          {sub.soldItems.length > 0 && (
                                            <div className="text-xs text-[var(--color-charcoal)]">
                                              <span className="font-medium">Against: </span>
                                              {sub.soldItems.slice(0, 2).join(', ')}
                                              {sub.soldItems.length > 2 ? ` +${sub.soldItems.length - 2} more` : ''}
                                            </div>
                                          )}
                                        </div>
                                      ))}
                                      <button
                                        type="button"
                                        onClick={() => setViewingEntry(entry)}
                                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-primary)] hover:underline"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                        {rec.subEntries.length > 1
                                          ? `See all ${rec.subEntries.length} udharies & full details`
                                          : 'View against what & full details'}
                                      </button>
                                    </div>
                                  </td>
                                  <td>
                                    {(() => {
                                      const { plan, biyaj } = getRepaymentSummary(entry);
                                      if (!plan && !biyaj) {
                                        return <span className="text-xs text-[var(--color-charcoal-light)]">—</span>;
                                      }
                                      return (
                                        <div className="space-y-0.5 text-xs">
                                          {biyaj && (
                                            <div className="font-medium text-[var(--color-warning)]">{biyaj}</div>
                                          )}
                                          {plan && (
                                            <div className="text-[var(--color-charcoal)]">{plan}</div>
                                          )}
                                        </div>
                                      );
                                    })()}
                                  </td>
                                  <td className="text-right font-medium tabular-nums">
                                    <div>{formatCurrency(rec.totalUdhari)}</div>
                                    {entry.principalAmount && entry.interestAmount ? (
                                      <div className="text-[11px] text-[var(--color-charcoal-light)]">
                                        Prin: {formatCurrency(entry.principalAmount)}
                                      </div>
                                    ) : null}
                                  </td>
                                  <td className="text-right tabular-nums text-[var(--color-success)] font-medium">
                                    {rec.paidAmount > 0 ? `-${formatCurrency(rec.paidAmount)}` : '₹0'}
                                  </td>
                                  <td
                                    className={cn(
                                      'text-right font-bold tabular-nums',
                                      rec.remainingAmount > 0
                                        ? 'text-[var(--color-error)]'
                                        : 'text-[var(--color-success)]'
                                    )}
                                  >
                                    {formatCurrency(rec.remainingAmount)}
                                  </td>
                                  <td>{entry.dueDate ? formatDate(entry.dueDate) : '-'}</td>
                                  <td>
                                    <div className="flex flex-col gap-1 items-start">
                                      <span className={cn('badge', getStatusBadge(rec.status))}>
                                        {rec.status === 'completed' ? 'Paid' : rec.status}
                                      </span>
                                      {rec.isPartiallyPaid && (
                                        <span className="text-[10px] font-medium text-[var(--color-warning)]">
                                          Partially Paid
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td>
                                    <div className="flex items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => setViewingEntry(entry)}
                                        className="btn-secondary text-xs py-1 px-2"
                                        title="See all Udharies & Full Details"
                                      >
                                        <Eye className="w-3.5 h-3.5" />
                                        {rec.subEntries.length > 1 ? `Udharies (${rec.subEntries.length})` : 'Details'}
                                      </button>
                                      {(rec.linkedBill || entry.billNumber) && (
                                        <button
                                          type="button"
                                          disabled={downloadingKey === `ledger-${rec.id}`}
                                          onClick={() =>
                                            handleDownloadLinkedBill(
                                              `ledger-${rec.id}`,
                                              entry,
                                              rec.linkedBill
                                            )
                                          }
                                          className="btn-ghost p-1.5 text-[var(--color-antique-gold)]"
                                          title="Download Bill PDF"
                                        >
                                          {downloadingKey === `ledger-${rec.id}` ? (
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                          ) : (
                                            <Download className="w-4 h-4" />
                                          )}
                                        </button>
                                      )}
                                      {rec.remainingAmount > 0 && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleOpenPaymentModal(
                                              entry.customerId,
                                              rec.id,
                                              rec.remainingAmount
                                            )
                                          }
                                          className="text-[var(--color-primary)] hover:underline text-sm font-medium"
                                        >
                                          Pay
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                                {isExpanded && (
                                  <tr className="bg-[var(--color-ivory)]/80">
                                    <td colSpan={11} className="p-0">
                                      <div className="px-6 py-3 border-t border-b border-[var(--color-border)] space-y-2">
                                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                          <span className="font-semibold text-[var(--color-charcoal)] flex items-center gap-1.5">
                                            <ArrowDownLeft className="w-3.5 h-3.5 text-[var(--color-success)]" />
                                            Payments Made ({rec.appliedPayments.length})
                                          </span>
                                          <div className="flex flex-wrap gap-4">
                                            <span>
                                              Total: <strong>{formatCurrency(rec.totalUdhari)}</strong>
                                            </span>
                                            <span className="text-[var(--color-success)]">
                                              Paid: <strong>{formatCurrency(rec.paidAmount)}</strong>
                                            </span>
                                            <span
                                              className={
                                                rec.remainingAmount > 0
                                                  ? 'text-[var(--color-error)]'
                                                  : 'text-[var(--color-success)]'
                                              }
                                            >
                                              Remaining: <strong>{formatCurrency(rec.remainingAmount)}</strong>
                                            </span>
                                          </div>
                                        </div>
                                        {rec.appliedPayments.length === 0 ? (
                                          <p className="text-xs text-[var(--color-charcoal-light)] py-1">
                                            No payments recorded for this Udhari yet.
                                          </p>
                                        ) : (
                                          <div className="rounded-lg border border-[var(--color-border)] bg-white overflow-x-auto">
                                            <table className="w-full text-xs">
                                              <thead>
                                                <tr className="bg-[var(--color-cream)] text-[var(--color-charcoal-light)] border-b border-[var(--color-border)]">
                                                  <th className="text-left px-3 py-2">#</th>
                                                  <th className="text-left px-3 py-2">Payment Date</th>
                                                  <th className="text-left px-3 py-2">Method / Description</th>
                                                  <th className="text-left px-3 py-2">Notes</th>
                                                  <th className="text-right px-3 py-2">Amount Paid</th>
                                                </tr>
                                              </thead>
                                              <tbody>
                                                {rec.appliedPayments.map((pmt, idx) => (
                                                  <tr
                                                    key={`${pmt.id}-${idx}`}
                                                    className="border-b border-[var(--color-border)] last:border-0"
                                                  >
                                                    <td className="px-3 py-2">{idx + 1}</td>
                                                    <td className="px-3 py-2">{formatDate(pmt.date)}</td>
                                                    <td className="px-3 py-2 font-medium text-[var(--color-charcoal)]">
                                                      {pmt.description}
                                                    </td>
                                                    <td className="px-3 py-2 text-[var(--color-charcoal-light)]">
                                                      {pmt.notes || '—'}
                                                    </td>
                                                    <td className="px-3 py-2 text-right font-semibold text-[var(--color-success)] tabular-nums">
                                                      -{formatCurrency(pmt.amount)}
                                                    </td>
                                                  </tr>
                                                ))}
                                              </tbody>
                                            </table>
                                          </div>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                      <Pagination
                        currentPage={ledgerPagination.currentPage}
                        totalItems={ledgerPagination.totalItems}
                        pageSize={ledgerPagination.pageSize}
                        onPageChange={ledgerPagination.setCurrentPage}
                        onPageSizeChange={ledgerPagination.setPageSize}
                        itemLabel="entries"
                      />
                    </div>
                  </div>
                )}

                {activeTab === 'dues' && (
                  <div className="space-y-0">
                    <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)] flex flex-col sm:flex-row gap-4">
                      <div className="relative flex-1">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-charcoal-light)]" />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search by customer, bill..."
                          className="input pl-10"
                        />
                      </div>
                      <select
                        value={filterStatus}
                        onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)}
                        className="input w-auto"
                      >
                        <option value="all">All</option>
                        <option value="overdue">Overdue</option>
                        <option value="upcoming">Upcoming</option>
                        <option value="completed">Completed</option>
                      </select>
                    </div>

                    <div className="table-container">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Customer</th>
                            <th>Bill, What Sold & Udhari For</th>
                            <th>Biyaj & Schedule</th>
                            <th className="text-right">Amount</th>
                            <th>Due Date</th>
                            <th>Days</th>
                            <th>Status</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {duesPagination.paginatedItems.map((entry) => (
                            <tr key={entry.id} className={entry.status === 'overdue' ? 'bg-red-50/40' : ''}>
                              <td>
                                <p className="font-medium text-[var(--color-charcoal)]">{entry.customerName}</p>
                                <p className="text-sm text-[var(--color-charcoal-light)]">{entry.customerMobile}</p>
                                {entry.customerAddress && (
                                  <p className="text-xs text-[var(--color-charcoal-light)] max-w-[220px] break-words">
                                    {entry.customerAddress}
                                  </p>
                                )}
                              </td>
                              <td className="max-w-xs">
                                <div className="space-y-1">
                                  <button
                                    type="button"
                                    onClick={() => setViewingEntry(entry.entry)}
                                    className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-[var(--color-antique-gold)] hover:underline"
                                  >
                                    <ReceiptText className="w-3.5 h-3.5" />
                                    {entry.billNumber}
                                  </button>
                                  {entry.soldItems.length > 0 && (
                                    <p className="text-xs text-[var(--color-charcoal)]">
                                      <span className="font-medium">Sold: </span>
                                      {entry.soldItems.slice(0, 2).join(', ')}
                                      {entry.soldItems.length > 2 ? ` +${entry.soldItems.length - 2} more` : ''}
                                    </p>
                                  )}
                                  <p className="text-xs text-[var(--color-charcoal-light)]">
                                    {entry.purpose}
                                  </p>
                                </div>
                              </td>
                              <td>
                                {(() => {
                                  const { plan, biyaj } = getRepaymentSummary(entry);
                                  if (!plan && !biyaj) {
                                    return <span className="text-xs text-[var(--color-charcoal-light)]">Standard 30d</span>;
                                  }
                                  return (
                                    <div className="space-y-0.5 text-xs">
                                      {biyaj && (
                                        <div className="font-medium text-[var(--color-warning)]">{biyaj}</div>
                                      )}
                                      {plan && <div className="text-[var(--color-charcoal)]">{plan}</div>}
                                    </div>
                                  );
                                })()}
                              </td>
                              <td className="text-right font-semibold tabular-nums">
                                <div className={entry.remainingAmount > 0 ? 'text-[var(--color-error)]' : 'text-[var(--color-success)]'}>
                                  {formatCurrency(entry.remainingAmount)}
                                </div>
                                <div className="text-[11px] font-normal text-[var(--color-charcoal-light)]">
                                  Total: {formatCurrency(entry.amount)}
                                  {entry.paidAmount > 0 ? ` • Paid: ${formatCurrency(entry.paidAmount)}` : ''}
                                </div>
                              </td>
                              <td>{formatDate(entry.dueDate)}</td>
                              <td>
                                {entry.status === 'completed' ? (
                                  <span className="text-[var(--color-success)] font-medium">Paid</span>
                                ) : entry.daysOverdue > 0 ? (
                                  <span className="text-[var(--color-error)] font-medium">
                                    {entry.daysOverdue} days overdue
                                  </span>
                                ) : (
                                  <span className="text-[var(--color-charcoal-light)]">Upcoming</span>
                                )}
                              </td>
                              <td>
                                <span className={cn('badge', getStatusBadge(entry.status))}>
                                  {entry.status === 'completed' ? 'Paid' : entry.status}
                                </span>
                              </td>
                              <td>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setViewingEntry(entry.entry)}
                                    className="btn-ghost p-1.5 text-[var(--color-antique-gold)]"
                                    title="View Bill & Sold Items"
                                  >
                                    <Eye className="w-4 h-4" />
                                  </button>
                                  {(entry.linkedBill || entry.entry.billNumber) && (
                                    <button
                                      type="button"
                                      disabled={downloadingKey === `due-${entry.id}`}
                                      onClick={() =>
                                        handleDownloadLinkedBill(
                                          `due-${entry.id}`,
                                          entry.entry,
                                          entry.linkedBill
                                        )
                                      }
                                      className="btn-ghost p-1.5 text-[var(--color-antique-gold)]"
                                      title="Download Bill PDF"
                                    >
                                      {downloadingKey === `due-${entry.id}` ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                      ) : (
                                        <Download className="w-4 h-4" />
                                      )}
                                    </button>
                                  )}
                                  <button
                                    onClick={() => handleSendReminder(entry)}
                                    className="btn-secondary text-sm"
                                    disabled={entry.status === 'completed'}
                                  >
                                    <MessageSquare className="w-4 h-4" />
                                    Remind
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <Pagination
                        currentPage={duesPagination.currentPage}
                        totalItems={duesPagination.totalItems}
                        pageSize={duesPagination.pageSize}
                        onPageChange={duesPagination.setCurrentPage}
                        onPageSizeChange={duesPagination.setPageSize}
                        itemLabel="dues"
                      />
                    </div>
                  </div>
                )}

                {activeTab === 'customers' && (
                  <div className="table-container">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Customer</th>
                          <th>Linked Bills & What Sold</th>
                          <th className="text-right">Credit Sales</th>
                          <th className="text-right">Payments</th>
                          <th className="text-right font-semibold text-[var(--color-primary)]">
                            Current Outstanding
                          </th>
                          <th className="text-right text-[var(--color-error)]">Overdue</th>
                          <th className="text-right text-[var(--color-warning)]">Due Soon</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {custSummaryPagination.paginatedItems.map((cust) => (
                            <tr key={cust.id}>
                              <td>
                                <p className="font-medium text-[var(--color-charcoal)]">{cust.customer}</p>
                                <p className="text-sm text-[var(--color-charcoal-light)]">{cust.mobile}</p>
                                {cust.address && (
                                  <p className="text-xs text-[var(--color-charcoal-light)] max-w-[220px] break-words">
                                    {cust.address}
                                  </p>
                                )}
                              </td>
                              <td className="max-w-xs">
                                {cust.itemsTextList.length === 0 ? (
                                  <span className="text-xs text-[var(--color-charcoal-light)]">—</span>
                                ) : (
                                  <div className="space-y-0.5 text-xs text-[var(--color-charcoal)]">
                                    {cust.itemsTextList.slice(0, 2).map((line, i) => (
                                      <p key={i} className="truncate">{line}</p>
                                    ))}
                                    {cust.itemsTextList.length > 2 && (
                                      <p className="text-[var(--color-charcoal-light)]">
                                        +{cust.itemsTextList.length - 2} more bills
                                      </p>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="text-right text-[var(--color-error)]">
                                +{formatCurrency(cust.creditSales)}
                              </td>
                              <td className="text-right text-[var(--color-success)]">
                                -{formatCurrency(cust.payments)}
                              </td>
                              <td className="text-right font-semibold text-[var(--color-primary)]">
                                {formatCurrency(cust.currentOutstanding)}
                              </td>
                              <td className="text-right font-medium text-[var(--color-error)]">
                                {cust.overdue > 0 ? formatCurrency(cust.overdue) : '-'}
                              </td>
                              <td className="text-right font-medium text-[var(--color-warning)]">
                                {cust.dueSoon > 0 ? formatCurrency(cust.dueSoon) : '-'}
                              </td>
                              <td>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setViewingCustomerId(cust.id)}
                                    className="btn-ghost p-1.5 text-[var(--color-antique-gold)]"
                                    title="View Customer Bills & Sold Items"
                                  >
                                    <Eye className="w-4 h-4" />
                                  </button>
                                  <button
                                    className="btn-ghost p-1.5"
                                    onClick={() => handleOpenPaymentModal(cust.id)}
                                    aria-label="Record payment"
                                    title="Record Payment"
                                  >
                                    <CreditCard className="w-4 h-4" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                    <Pagination
                      currentPage={custSummaryPagination.currentPage}
                      totalItems={custSummaryPagination.totalItems}
                      pageSize={custSummaryPagination.pageSize}
                      onPageChange={custSummaryPagination.setCurrentPage}
                      onPageSizeChange={custSummaryPagination.setPageSize}
                      itemLabel="customers"
                    />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Record Payment Modal */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-md w-full max-h-[90vh] overflow-y-auto">
            <form onSubmit={handleSubmit(handleRecordPayment)} className="p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4">
                <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                  Record Payment
                </h2>
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(false)}
                  className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="label">Customer *</label>
                  <select
                    {...register('customerId', {
                      required: true,
                      onChange: (e) => {
                        const cid = e.target.value;
                        const firstOpen = udhariRecords.find(
                          (r) => r.entry.customerId === cid && r.remainingAmount > 0
                        );
                        setValue('udhariId', firstOpen?.id || '');
                        if (firstOpen) setValue('amount', firstOpen.remainingAmount);
                      },
                    })}
                    className="input"
                  >
                    <option value="">Select Customer</option>
                    {customerSummaries.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.customer} - Outstanding: {formatCurrency(c.currentOutstanding)}
                      </option>
                    ))}
                  </select>
                </div>

                {watchedPaymentCustomerId && (
                  <div>
                    <label className="label">Against Udhari / Bill</label>
                    <select
                      {...register('udhariId', {
                        onChange: (e) => {
                          const rec = udhariRecords.find((r) => r.id === e.target.value);
                          if (rec && rec.remainingAmount > 0) {
                            setValue('amount', rec.remainingAmount);
                          }
                        },
                      })}
                      className="input"
                    >
                      <option value="">Auto-allocate (Oldest Udhari first)</option>
                      {udhariRecords
                        .filter(
                          (r) => r.entry.customerId === watchedPaymentCustomerId && r.remainingAmount > 0
                        )
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.billNumber} • Remaining: {formatCurrency(r.remainingAmount)}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="label">Amount *</label>
                  <input
                    type="number"
                    step="0.01"
                    {...register('amount', {
                      required: 'Amount is required',
                      valueAsNumber: true,
                      min: { value: 0.01, message: 'Amount must be greater than 0' },
                    })}
                    className={cn('input', errors.amount && 'input-error')}
                  />
                  {errors.amount && (
                    <p className="text-sm text-[var(--color-error)] mt-1">{errors.amount.message}</p>
                  )}
                </div>

                <div>
                  <label className="label">Payment Method *</label>
                  <select {...register('method', { required: true })} className="input">
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="label">Date *</label>
                  <input type="date" {...register('date', { required: true })} className="input" />
                </div>

                <div>
                  <label className="label">Reference / UTR</label>
                  <input {...register('reference')} className="input" placeholder="UTR, cheque no." />
                </div>

                <div>
                  <label className="label">Notes</label>
                  <textarea {...register('notes')} className="input" rows={2} placeholder="Payment notes..." />
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-[var(--color-border)] pt-4">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setShowPaymentModal(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Recording...
                    </>
                  ) : (
                    'Record Payment'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Udhari Entry & Linked Bill Details Popup Sheet */}
      {viewingEntry && (() => {
        const udhariRec = udhariRecords.find((r) => r.id === viewingEntry.id);
        const linkedBill = udhariRec?.linkedBill || getLinkedBill(viewingEntry);
        const cust = customers.find((c) => c.id === viewingEntry.customerId);
        const { plan, biyaj } = getRepaymentSummary(viewingEntry);
        const paidSoFar = udhariRec?.paidAmount ?? 0;
        const remainingBal = udhariRec?.remainingAmount ?? viewingEntry.amount;
        const appliedPayments = udhariRec?.appliedPayments || [];
        const subEntries: EnrichedUdhariSubEntry[] = udhariRec?.subEntries || [
          {
            id: viewingEntry.referenceId || viewingEntry.id,
            billId: viewingEntry.referenceId || '',
            billNumber: viewingEntry.billNumber || linkedBill?.billNumber || viewingEntry.description || '-',
            billType: linkedBill?.type || 'gst_invoice',
            date: viewingEntry.date,
            billTotal: Number(linkedBill?.totalAmount ?? viewingEntry.principalAmount ?? viewingEntry.amount) || 0,
            paidAtBilling: Number(linkedBill?.paidAmount) || 0,
            principalAmount: Number(viewingEntry.principalAmount ?? viewingEntry.amount) || 0,
            interestRate: Number(viewingEntry.interestRate) || 0,
            interestAmount: Number(viewingEntry.interestAmount) || 0,
            amount: Number(viewingEntry.amount) || 0,
            repaymentType: viewingEntry.repaymentType,
            durationMonths: viewingEntry.durationMonths,
            emiAmount: viewingEntry.emiAmount,
            dueDate: viewingEntry.dueDate,
            itemsSummary: viewingEntry.itemsSummary,
            notes: viewingEntry.notes,
            linkedBill,
            soldItems: formatSoldItemsList(linkedBill, viewingEntry.itemsSummary),
          },
        ];
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
            <div className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] px-5 py-4 shrink-0">
                <div>
                  <h2 className="text-lg font-heading font-semibold text-[var(--color-charcoal)] flex items-center gap-2">
                    <ReceiptText className="w-5 h-5 text-[var(--color-antique-gold)]" />
                    {subEntries.length > 1
                      ? `All Udharies (${subEntries.length} Bills) — Full Details`
                      : linkedBill
                      ? `Bill #${linkedBill.billNumber} — Udhari Details`
                      : `${viewingEntry.description || 'Udhari Entry'} — Details`}
                  </h2>
                  <p className="text-xs text-[var(--color-charcoal-light)] mt-0.5">
                    {viewingEntry.customerName || cust?.name || 'Customer'}
                    {(viewingEntry.customerMobile || cust?.mobile)
                      ? ` • ${viewingEntry.customerMobile || cust?.mobile}`
                      : ''}
                    {' • '}
                    Started {formatDate(viewingEntry.date)}
                  </p>
                  {(viewingEntry.customerAddress || cust?.address || cust?.city) && (
                    <p className="text-xs text-[var(--color-charcoal-light)] mt-0.5">
                      Address:{' '}
                      {viewingEntry.customerAddress ||
                        [cust?.address, cust?.city, cust?.state, cust?.pincode]
                          .filter(Boolean)
                          .join(', ')}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setViewingEntry(null)}
                  className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto space-y-5 flex-1">
                {/* Combined Totals Summary */}
                <div className="p-4 rounded-lg bg-[var(--color-ivory)] border border-[var(--color-border)] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-charcoal-light)]">
                      Udhari Summary ({subEntries.length} {subEntries.length === 1 ? 'bill' : 'bills'})
                    </p>
                    <p className="text-xs text-[var(--color-charcoal-light)]">
                      Plan: {plan || 'Standard'}
                      {viewingEntry.dueDate ? ` • Due ${formatDate(viewingEntry.dueDate)}` : ''}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-[var(--color-border)] text-sm">
                    <div>
                      <p className="text-xs text-[var(--color-charcoal-light)]">Principal</p>
                      <p className="font-semibold text-[var(--color-charcoal)]">
                        {formatCurrency(viewingEntry.principalAmount ?? viewingEntry.amount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[var(--color-charcoal-light)]">Biyaj</p>
                      <p className="font-semibold text-[var(--color-warning)]">
                        {biyaj || 'None (0%)'}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[var(--color-charcoal-light)]">Total Udhari</p>
                      <p className="font-semibold text-[var(--color-charcoal)]">
                        {formatCurrency(viewingEntry.amount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[var(--color-charcoal-light)]">Paid So Far</p>
                      <p className="font-semibold text-[var(--color-success)]">
                        {formatCurrency(paidSoFar)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[var(--color-charcoal-light)]">Remaining</p>
                      <p
                        className={cn(
                          'font-bold',
                          remainingBal > 0 ? 'text-[var(--color-error)]' : 'text-[var(--color-success)]'
                        )}
                      >
                        {formatCurrency(remainingBal)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Every Udhari Separately Against What */}
                <div className="space-y-4">
                  <h3 className="text-sm font-semibold text-[var(--color-charcoal)] flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-[var(--color-antique-gold)]" />
                    Every Udhari &amp; Items Sold ({subEntries.length})
                  </h3>

                  {subEntries.map((sub, subIdx) => {
                    const subBill = sub.linkedBill;
                    const subItems = subBill?.items || [];
                    const subBillLabel = sub.billType === 'rough_estimate' ? 'Rough Estimate' : 'GST Invoice';
                    return (
                      <div
                        key={`${sub.id}-${subIdx}`}
                        className="rounded-lg border border-[var(--color-border)] bg-white overflow-hidden"
                      >
                        <div className="px-4 py-3 bg-[var(--color-cream)] border-b border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="badge badge-primary">Udhari #{subIdx + 1}</span>
                            <span className="font-mono font-semibold text-sm text-[var(--color-antique-gold)]">
                              {sub.billNumber}
                            </span>
                            <span className="badge badge-neutral">{subBillLabel}</span>
                            <span className="text-xs text-[var(--color-charcoal-light)]">
                              {formatDate(sub.date)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-[var(--color-error)] tabular-nums">
                              +{formatCurrency(sub.amount)}
                            </span>
                            {sub.billNumber && sub.billNumber !== '-' && (
                              <button
                                type="button"
                                disabled={downloadingKey === `sub-${sub.id}-${subIdx}`}
                                onClick={() =>
                                  handleDownloadLinkedBill(
                                    `sub-${sub.id}-${subIdx}`,
                                    { ...viewingEntry, billNumber: sub.billNumber },
                                    subBill
                                  )
                                }
                                className="btn-secondary text-xs py-1 px-2"
                              >
                                {downloadingKey === `sub-${sub.id}-${subIdx}` ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                                Download PDF
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="p-4 space-y-3">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                            <div>
                              <span className="text-[var(--color-charcoal-light)]">Bill Total: </span>
                              <strong>{formatCurrency(sub.billTotal)}</strong>
                            </div>
                            <div>
                              <span className="text-[var(--color-charcoal-light)]">Paid at Billing: </span>
                              <strong className="text-[var(--color-success)]">
                                {formatCurrency(sub.paidAtBilling)}
                              </strong>
                            </div>
                            <div>
                              <span className="text-[var(--color-charcoal-light)]">Udhari Principal: </span>
                              <strong>{formatCurrency(sub.principalAmount)}</strong>
                            </div>
                            <div>
                              <span className="text-[var(--color-charcoal-light)]">Biyaj: </span>
                              <strong className="text-[var(--color-warning)]">
                                {sub.interestRate > 0
                                  ? `${sub.interestRate}% (+${formatCurrency(sub.interestAmount)})`
                                  : '0%'}
                              </strong>
                            </div>
                          </div>
                          {sub.notes && (
                            <p className="text-xs text-[var(--color-charcoal-light)]">
                              Details: {sub.notes}
                            </p>
                          )}
                          {((Number(subBill?.hallmarkCharges) || 0) > 0 ||
                            (Number(subBill?.cadCharges) || 0) > 0) && (
                            <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--color-charcoal-light)]">
                              {(Number(subBill?.hallmarkCharges) || 0) > 0 && (
                                <span>
                                  Hallmark Charges:{' '}
                                  <strong className="text-[var(--color-charcoal)] tabular-nums">
                                    +{formatCurrency(Number(subBill?.hallmarkCharges) || 0)}
                                  </strong>
                                </span>
                              )}
                              {(Number(subBill?.cadCharges) || 0) > 0 && (
                                <span>
                                  CAD Charges:{' '}
                                  <strong className="text-[var(--color-charcoal)] tabular-nums">
                                    +{formatCurrency(Number(subBill?.cadCharges) || 0)}
                                  </strong>
                                </span>
                              )}
                            </div>
                          )}

                          {subItems.length > 0 ? (
                            <div className="table-container border border-[var(--color-border)] rounded-lg">
                              <table className="table">
                                <thead>
                                  <tr>
                                    <th>#</th>
                                    <th>Item Sold</th>
                                    <th>Metal / Purity</th>
                                    <th className="text-right">Gross Wt</th>
                                    <th className="text-right">Stone Wt</th>
                                    <th className="text-right">Net Wt</th>
                                    <th className="text-right">Rate/g</th>
                                    <th className="text-right">Making</th>
                                    <th className="text-right">Total</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {subItems.map((it, idx) => {
                                    const m = computeLineItemMetrics(it);
                                    return (
                                      <tr key={idx}>
                                        <td>{idx + 1}</td>
                                        <td>
                                          <div className="flex items-center gap-2">
                                            <ProductPhotoThumb
                                              image={
                                                it.productImage?.fileId
                                                  ? it.productImage
                                                  : getPrimaryProductImage(
                                                      products.find(
                                                        (p) =>
                                                          (it.productId && p.id === it.productId) ||
                                                          (it.productCode &&
                                                            p.code.toLowerCase() === it.productCode.trim().toLowerCase())
                                                      )
                                                    )
                                              }
                                              alt={it.productCode || it.category || `Item ${idx + 1}`}
                                              size="xs"
                                              showEmptyPlaceholder={false}
                                            />
                                            <div>
                                              <div className="font-medium text-[var(--color-charcoal)]">
                                                {it.category || 'Item'}
                                              </div>
                                              {it.productCode && (
                                                <div className="text-xs font-mono text-[var(--color-charcoal-light)]">
                                                  {it.productCode}{it.huid ? ` • HUID: ${it.huid}` : ''}
                                                </div>
                                              )}
                                            </div>
                                          </div>
                                        </td>
                                        <td>{[it.metal, it.purity].filter(Boolean).join(' ') || '-'}</td>
                                        <td className="text-right tabular-nums">{formatWeight(it.grossWeight || 0)}</td>
                                        <td className="text-right tabular-nums">{formatWeight(it.stoneWeight || 0)}</td>
                                        <td className="text-right tabular-nums font-medium">{formatWeight(m.netWt)}</td>
                                        <td className="text-right tabular-nums">{formatCurrency(it.rate || 0)}</td>
                                        <td className="text-right tabular-nums">{formatCurrency(m.makingAmount)}</td>
                                        <td className="text-right tabular-nums font-semibold">
                                          {formatCurrency(m.lineTotal)}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          ) : sub.itemsSummary ? (
                            <div className="p-2.5 rounded bg-[var(--color-ivory)] text-xs text-[var(--color-charcoal)]">
                              <strong>Items Sold: </strong>
                              {sub.itemsSummary}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {appliedPayments.length > 0 && (
                  <div className="space-y-2">
                    <h3 className="text-sm font-semibold text-[var(--color-charcoal)]">
                      Payments Made ({appliedPayments.length})
                    </h3>
                    <div className="rounded-lg border border-[var(--color-border)] overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-[var(--color-cream)] border-b border-[var(--color-border)] text-[var(--color-charcoal-light)]">
                            <th className="text-left px-3 py-2">Date</th>
                            <th className="text-left px-3 py-2">Method / Description</th>
                            <th className="text-left px-3 py-2">Notes</th>
                            <th className="text-right px-3 py-2">Amount Paid</th>
                          </tr>
                        </thead>
                        <tbody>
                          {appliedPayments.map((pmt, idx) => (
                            <tr key={`${pmt.id}-${idx}`} className="border-b border-[var(--color-border)] last:border-0">
                              <td className="px-3 py-2">{formatDate(pmt.date)}</td>
                              <td className="px-3 py-2 font-medium">{pmt.description}</td>
                              <td className="px-3 py-2 text-[var(--color-charcoal-light)]">{pmt.notes || '—'}</td>
                              <td className="px-3 py-2 text-right font-semibold text-[var(--color-success)] tabular-nums">
                                -{formatCurrency(pmt.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap justify-end gap-3 border-t border-[var(--color-border)] bg-[var(--color-ivory)]/60 px-5 py-3.5 shrink-0">
                <button type="button" onClick={() => setViewingEntry(null)} className="btn-secondary">
                  Close
                </button>
                {(linkedBill || viewingEntry.billNumber) && (
                  <button
                    type="button"
                    disabled={downloadingKey === `modal-${viewingEntry.id}`}
                    onClick={() =>
                      handleDownloadLinkedBill(
                        `modal-${viewingEntry.id}`,
                        viewingEntry,
                        linkedBill
                      )
                    }
                    className="btn-secondary"
                  >
                    {downloadingKey === `modal-${viewingEntry.id}` ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4 h-4" />
                    )}
                    Download Bill PDF
                  </button>
                )}
                {viewingEntry.type === 'credit' && remainingBal > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const cid = viewingEntry.customerId;
                      const uid = viewingEntry.id;
                      setViewingEntry(null);
                      handleOpenPaymentModal(cid, uid, remainingBal);
                    }}
                    className="btn-primary"
                  >
                    Record Payment
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Customer Khata & Bills Breakdown Modal */}
      {viewingCustomerId && (() => {
        const custSummary = customerSummaries.find((c) => c.id === viewingCustomerId);
        if (!custSummary) return null;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
            <div className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] px-5 py-4 shrink-0">
                <div>
                  <h2 className="text-lg font-heading font-semibold text-[var(--color-charcoal)]">
                    {custSummary.customer} — Bills & Sold Items
                  </h2>
                  <p className="text-xs text-[var(--color-charcoal-light)]">
                    {custSummary.mobile} • Current Outstanding: {formatCurrency(custSummary.currentOutstanding)}
                  </p>
                  {custSummary.address && (
                    <p className="text-xs text-[var(--color-charcoal-light)] mt-0.5">
                      Address: {custSummary.address}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setViewingCustomerId(null)}
                  className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-5 overflow-y-auto space-y-4 flex-1">
                {custSummary.creditEntries.length === 0 ? (
                  <p className="text-sm text-center py-6 text-[var(--color-charcoal-light)]">
                    No credit bills found for this customer.
                  </p>
                ) : (
                  custSummary.creditEntries.map((entry) => {
                    const bill = getLinkedBill(entry);
                    const sold = formatSoldItemsList(bill, entry.itemsSummary);
                    return (
                      <div
                        key={entry.id}
                        className="p-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-ivory)]/50 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-semibold text-sm text-[var(--color-antique-gold)]">
                              {bill?.billNumber || entry.billNumber || entry.description}
                            </span>
                            <span className="text-xs text-[var(--color-charcoal-light)]">
                              {formatDate(entry.date)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-[var(--color-error)]">
                              {formatCurrency(entry.amount)}
                            </span>
                            {(bill || entry.billNumber) && (
                              <button
                                type="button"
                                disabled={downloadingKey === `cust-${entry.id}`}
                                onClick={() =>
                                  handleDownloadLinkedBill(`cust-${entry.id}`, entry, bill)
                                }
                                className="btn-secondary text-xs py-1 px-2"
                              >
                                {downloadingKey === `cust-${entry.id}` ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                                Download PDF
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setViewingCustomerId(null);
                                setViewingEntry(entry);
                              }}
                              className="btn-secondary text-xs py-1 px-2"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Full Bill
                            </button>
                          </div>
                        </div>
                        <p className="text-xs text-[var(--color-charcoal-light)]">
                          {getUdhariPurpose(entry, bill)}
                        </p>
                        {sold.length > 0 && (
                          <ul className="list-disc list-inside text-xs text-[var(--color-charcoal)] space-y-0.5 pt-1">
                            {sold.map((line, i) => (
                              <li key={i}>{line}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
              <div className="flex justify-end gap-3 border-t border-[var(--color-border)] bg-[var(--color-ivory)]/60 px-5 py-3.5 shrink-0">
                <button type="button" onClick={() => setViewingCustomerId(null)} className="btn-secondary">
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const cid = custSummary.id;
                    setViewingCustomerId(null);
                    handleOpenPaymentModal(cid);
                  }}
                  className="btn-primary"
                >
                  Record Payment
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </MainLayout>
  );
}
