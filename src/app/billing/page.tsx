// Billing Page - GST Invoice & Rough Estimate
'use client';

import React, { startTransition, useState, useEffect, useMemo } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useForm, useFieldArray, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  Plus,
  Minus,
  Trash2,
  Edit,
  Search,
  UserPlus,
  Save,
  Printer,
  Download,
  Share2,
  CreditCard,
  Zap,
  Calculator,
  Eye,
  RotateCcw,
  AlertCircle,
  AlertTriangle,
  CheckCircle,
  X,
  Loader2,
  FileText,
  Receipt,
  UploadCloud,
} from 'lucide-react';
import { formatCurrency, formatDate, formatNumber, formatWeight, numberToWords } from '@/utils/format';
import { BillPdfBankDetails, BillPdfPayload, BillPdfTemplate, exportToExcel, getBillPDFBase64, getBillPDFBlob } from '@/utils/export';
import { formatSequentialBillNumber } from '@/lib/billing-helpers';
import { toast } from 'react-hot-toast';
import { cn } from '@/utils/cn';
import { useAuth } from '@/context/AuthContext';
import { useConfirm } from '@/context/ConfirmContext';
import { addDocument, fetchCollection, fetchDoc, updateDocument } from '@/lib/firestore-helpers';
import { Customer, GoldRate, NumberSequence, Product } from '@/types';
import { Pagination, usePagination } from '@/components/ui/Pagination';
import { ProductPhotoThumb } from '@/components/products/ProductPhoto';
import { getPrimaryProductImage, toBillItemProductImage } from '@/lib/product-photo';

// Validation Schemas
const billItemSchema = z.object({
  productCode: z.string().optional(),
  productId: z.string().optional(),
  category: z.string().min(1, 'Category is required'),
  metal: z.string().min(1, 'Metal is required'),
  purity: z.string().min(1, 'Purity is required'),
  grossWeight: z.number().min(0, 'Gross weight must be positive'),
  stoneWeight: z.number().min(0),
  netWeight: z.number().min(0, 'Net weight must be positive'),
  rate: z.number().min(0, 'Rate must be positive'),
  makingCharges: z.number().min(0),
  makingType: z.enum(['fixed', 'per_gram', 'percentage']),
  otherCharges: z.array(z.object({
    id: z.string(),
    name: z.string(),
    amount: z.number().min(0),
    taxable: z.boolean(),
  })),
  discount: z.number().min(0),
  discountType: z.enum(['fixed', 'percentage']),
  huid: z.string().optional(),
  description: z.string().optional(),
  productImage: z.object({
    fileId: z.string(),
    fileName: z.string(),
    mimeType: z.string().optional(),
  }).optional(),
}).refine((item) => item.discountType !== 'percentage' || item.discount <= 10, {
  message: 'Discount percentage cannot be greater than 10%',
  path: ['discount'],
});

const paymentSchema = z.object({
  method: z.enum(['cash', 'upi', 'bank_transfer', 'card', 'cheque', 'credit', 'other']),
  amount: z.number().min(0.01, 'Amount must be greater than 0'),
  reference: z.string().optional(),
  notes: z.string().optional(),
});

const billingSchema = z.object({
  billType: z.enum(['gst_invoice', 'rough_estimate']),
  customerId: z.string().optional(),
  customerName: z.string().min(1, 'Customer name is required'),
  customerMobile: z.string().min(10, 'Valid mobile number required'),
  customerAddress: z.string().optional(),
  customerPan: z.string().optional(),
  customerGstin: z.string().optional(),
  items: z.array(billItemSchema).min(1, 'At least one item is required'),
  payments: z.array(paymentSchema),
  hallmarkCharges: z.number().min(0, 'Hallmark charges must be 0 or more'),
  cadCharges: z.number().min(0, 'CAD charges must be 0 or more'),
  billDiscount: z.number().min(0),
  billDiscountType: z.enum(['fixed', 'percentage']),
  notes: z.string().optional(),
}).refine((data) => data.billDiscountType !== 'percentage' || data.billDiscount <= 10, {
  message: 'Discount percentage cannot be greater than 10%',
  path: ['billDiscount'],
});

const MAX_DISCOUNT_PERCENT = 10;

type BillingFormData = z.infer<typeof billingSchema>;
type BillItemFormData = z.infer<typeof billItemSchema>;
type PaymentFormData = z.infer<typeof paymentSchema>;

interface SavedBillRecord {
  id: string;
  billNumber: string;
  type: 'gst_invoice' | 'rough_estimate';
  billTemplate?: BillPdfTemplate;
  branchId: string;
  customerId: string;
  customerName: string;
  customerMobile: string;
  customerAddress?: string;
  items?: BillItemFormData[];
  subtotal: number;
  hallmarkCharges?: number;
  cadCharges?: number;
  totalDiscount: number;
  billDiscount?: number;
  billDiscountType?: 'fixed' | 'percentage';
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  payments?: PaymentFormData[];
  previousUdhari?: number;
  puraniUdhariPaid?: number;
  status: string;
  notes?: string;
  terms?: string;
  invoiceFooter?: string;
  driveFileId?: string;
  driveFileName?: string;
  createdAt: Date;
}

interface BillingUdhariSubEntry {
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

interface BillingLedgerRecord {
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
  udhariBreakdown?: BillingUdhariSubEntry[];
}

const PURITIES = ['24K', '22K', '20K', '18K', '999', '950', '925', '916', '833', '750', '700', 'NA'];
const CATEGORIES = ['Ring', 'Chain', 'Necklace', 'Earrings', 'Bracelet', 'Bangle', 'Pendant', 'Anklet', 'Coin', 'Other'];
const METALS = ['Gold', 'Silver', 'Platinum', 'Diamond', 'Other'];
const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash', icon: CreditCard },
  { value: 'upi', label: 'UPI', icon: Zap },
  { value: 'bank_transfer', label: 'Bank Transfer', icon: CreditCard },
  { value: 'card', label: 'Card', icon: CreditCard },
  { value: 'cheque', label: 'Cheque', icon: CreditCard },
  { value: 'credit', label: 'Credit/Udhari', icon: CreditCard },
  { value: 'other', label: 'Other', icon: CreditCard },
];

export default function BillingPage() {
  const { dataReady, user, firebaseUser, branchId, branches } = useAuth();
  const { confirm: askConfirm } = useConfirm();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [goldRates, setGoldRates] = useState<GoldRate[]>([]);
  const [sequences, setSequences] = useState<NumberSequence[]>([]);
  const [billsList, setBillsList] = useState<SavedBillRecord[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<BillingLedgerRecord[]>([]);
  const [shopTerms, setShopTerms] = useState('');
  const [shopFooter, setShopFooter] = useState('');
  const [shopInfo, setShopInfo] = useState<{
    name?: string;
    tagline?: string;
    address?: string;
    phone?: string;
    bankDetails?: BillPdfBankDetails;
  }>({});
  const [defaultBillTemplate, setDefaultBillTemplate] = useState<BillPdfTemplate>('midnight_navy');
  const [billTemplate, setBillTemplate] = useState<BillPdfTemplate>('midnight_navy');
  const [pendingFinalizeData, setPendingFinalizeData] = useState<BillingFormData | null>(null);
  const [finalizingSubmit, setFinalizingSubmit] = useState(false);
  const [previewingTemplate, setPreviewingTemplate] = useState<BillPdfTemplate | null>(null);
  const [templatePreviewModal, setTemplatePreviewModal] = useState<{
    template: BillPdfTemplate;
    url: string;
    fileName: string;
  } | null>(null);

  const [activeBillingTab, setActiveBillingTab] = useState<'create' | 'bills'>('create');
  const [billsSearchQuery, setBillsSearchQuery] = useState('');
  const [billsTypeFilter, setBillsTypeFilter] = useState<'all' | 'gst_invoice' | 'rough_estimate'>('all');
  const [viewingBill, setViewingBill] = useState<SavedBillRecord | null>(null);
  const [editingBill, setEditingBill] = useState<SavedBillRecord | null>(null);
  const [printingBillId, setPrintingBillId] = useState<string | null>(null);
  const [uploadingBillId, setUploadingBillId] = useState<string | null>(null);
  const [downloadingBillId, setDownloadingBillId] = useState<string | null>(null);
  const [sharingBillId, setSharingBillId] = useState<string | null>(null);
  const [billType, setBillType] = useState<'gst_invoice' | 'rough_estimate'>('gst_invoice');
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showNewCustomerModal, setShowNewCustomerModal] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showProductModal, setShowProductModal] = useState(-1);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [isFinalized, setIsFinalized] = useState(false);
  const [savedBillNumber, setSavedBillNumber] = useState('');
  const [customerQuery, setCustomerQuery] = useState('');
  const [productQuery, setProductQuery] = useState('');
  const [udhariInterestRate, setUdhariInterestRate] = useState<number>(0);
  const [udhariRepaymentType, setUdhariRepaymentType] = useState<'fixed_date' | 'monthly_emi'>('fixed_date');
  const [udhariMonths, setUdhariMonths] = useState<number>(3);
  const [udhariFixedDate, setUdhariFixedDate] = useState<string>('');
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    startTransition(() => {
      const now = Date.now();
      setNowMs(now);
      const defaultDue = new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      setUdhariFixedDate((prev) => prev || defaultDue);
    });
  }, []);

  const formatCustomerAddressText = (c?: Customer) => {
    if (!c) return '';
    const primary = (c.address || '').trim();
    const rest = [c.city, c.state, c.pincode].filter(Boolean).join(', ');
    if (primary && rest && !primary.toLowerCase().includes((c.city || '').toLowerCase())) {
      return `${primary}, ${rest}`;
    }
    return primary || rest;
  };

  const getSavedBillCustomerAddress = (b: SavedBillRecord) => {
    const direct = (b.customerAddress || '').trim();
    if (direct) return direct;
    const cust = customers.find((c) => c.id === b.customerId);
    return formatCustomerAddressText(cust);
  };

  const filteredModalCustomers = customers.filter((c) => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      c.name.toLowerCase().includes(q) ||
      c.mobile.toLowerCase().includes(q) ||
      (c.address && c.address.toLowerCase().includes(q)) ||
      (c.city && c.city.toLowerCase().includes(q)) ||
      (c.state && c.state.toLowerCase().includes(q)) ||
      (c.pan && c.pan.toLowerCase().includes(q)) ||
      (c.gstin && c.gstin.toLowerCase().includes(q))
    );
  });

  const filteredModalProducts = products.filter((p) => {
    const q = productQuery.trim().toLowerCase();
    if (!q) return true;
    return p.code.toLowerCase().includes(q) || p.name.toLowerCase().includes(q);
  });

  const filteredSavedBills = billsList.filter((b) => {
    const matchesType = billsTypeFilter === 'all' || b.type === billsTypeFilter;
    const q = billsSearchQuery.trim().toLowerCase();
    const addr = getSavedBillCustomerAddress(b).toLowerCase();
    const matchesSearch =
      !q ||
      (b.billNumber || '').toLowerCase().includes(q) ||
      (b.customerName || '').toLowerCase().includes(q) ||
      (b.customerMobile || '').toLowerCase().includes(q) ||
      addr.includes(q);
    return matchesType && matchesSearch;
  });

  const customerPickerPagination = usePagination(filteredModalCustomers, 8);
  const productPickerPagination = usePagination(filteredModalProducts, 8);
  const billsPagination = usePagination(filteredSavedBills, 10);

  useEffect(() => {
    if (!dataReady) return;
    let active = true;
    async function loadBillingData() {
      setLoading(true);
      try {
        const [custData, prodData, ratesData, seqData, savedBillsData, ledgerData, shopDoc] = await Promise.all([
          fetchCollection<Customer>('customers'),
          fetchCollection<Product>('products'),
          fetchCollection<GoldRate>('goldRates'),
          fetchCollection<NumberSequence>('numberSequences'),
          fetchCollection<SavedBillRecord>('bills'),
          fetchCollection<BillingLedgerRecord>('customerLedger'),
          fetchDoc<{
            name?: string;
            tagline?: string;
            defaultBillTemplate?: BillPdfTemplate;
            address?: string;
            phone?: string;
            bankDetails?: BillPdfBankDetails;
            terms?: string;
            invoiceFooter?: string;
          }>('shops', 'shop_1'),
        ]);
        if (!active) return;
        savedBillsData.sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        setCustomers(custData);
        setProducts(prodData);
        setGoldRates(ratesData);
        setSequences(seqData);
        setBillsList(savedBillsData);
        setLedgerEntries(ledgerData);
        setShopTerms((shopDoc?.terms || '').trim());
        setShopFooter((shopDoc?.invoiceFooter || '').trim());
        const resolvedDefaultTpl: BillPdfTemplate =
          shopDoc?.defaultBillTemplate === 'royal_maroon' ? 'royal_maroon' : 'midnight_navy';
        setDefaultBillTemplate(resolvedDefaultTpl);
        setBillTemplate((prev) => prev || resolvedDefaultTpl);
        setShopInfo({
          name: (shopDoc?.name || '').trim(),
          tagline: (shopDoc?.tagline || '').trim(),
          address: (shopDoc?.address || '').trim(),
          phone: (shopDoc?.phone || '').trim(),
          bankDetails: shopDoc?.bankDetails,
        });
      } catch {
        toast.error('Failed to load billing data');
      } finally {
        if (active) setLoading(false);
      }
    }
    loadBillingData();
    return () => {
      active = false;
    };
  }, [dataReady]);

  const {
    register,
    control,
    watch,
    setValue,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<BillingFormData>({
    resolver: zodResolver(billingSchema),
    defaultValues: {
      billType: 'gst_invoice',
      customerName: '',
      customerMobile: '',
      customerAddress: '',
      customerPan: '',
      customerGstin: '',
      items: [{
        productCode: '',
        category: '',
        metal: '',
        purity: '',
        grossWeight: 0,
        stoneWeight: 0,
        netWeight: 0,
        rate: 0,
        makingCharges: 0,
        makingType: 'fixed',
        otherCharges: [],
        discount: 0,
        discountType: 'fixed',
      }],
      payments: [],
      hallmarkCharges: 0,
      cadCharges: 0,
      billDiscount: 0,
      billDiscountType: 'fixed',
      notes: '',
    },
    mode: 'onChange',
  });

  const { fields: itemFields, append: appendItem, remove: removeItem } = useFieldArray({ control, name: 'items' });
  const { fields: paymentFields, append: appendPayment, remove: removePayment } = useFieldArray({ control, name: 'payments' });

  const {
    register: custRegister,
    handleSubmit: custHandleSubmit,
    reset: custReset,
    formState: { errors: custErrors },
  } = useForm<Partial<Customer>>({
    defaultValues: {
      name: '',
      mobile: '',
      email: '',
      pan: '',
      aadhaar: '',
      gstin: '',
      originatingBranchId: 'branch_1',
      address: '',
      city: '',
      state: '',
      pincode: '',
      notes: '',
    },
  });

  const handleOpenNewCustomerModal = () => {
    setSelectedCustomer(null);
    setValue('customerId', '');
    setValue('customerName', '');
    setValue('customerMobile', '');
    setValue('customerAddress', '');
    setValue('customerPan', '');
    setValue('customerGstin', '');
    custReset({
      name: '',
      mobile: '',
      email: '',
      pan: '',
      aadhaar: '',
      gstin: '',
      originatingBranchId: branchId || branches[0]?.id || 'branch_1',
      address: '',
      city: '',
      state: '',
      pincode: '',
      notes: '',
    });
    setShowNewCustomerModal(true);
  };

  const handleCreateCustomer = async (data: Partial<Customer>) => {
    if (savingCustomer) return;
    const ok = await askConfirm({
      title: 'Confirm Create Customer',
      message: `Add new customer "${data.name}" (${data.mobile})?`,
      confirmLabel: 'Create Customer',
    });
    if (!ok) return;
    setSavingCustomer(true);
    try {
      const now = new Date();
      const newCustomerPayload = {
        name: data.name || '',
        mobile: data.mobile || '',
        email: data.email || '',
        pan: data.pan || '',
        aadhaar: data.aadhaar || '',
        gstin: data.gstin || '',
        address: data.address || '',
        city: data.city || '',
        state: data.state || '',
        pincode: data.pincode || '',
        originatingBranchId: data.originatingBranchId || branchId || branches[0]?.id || 'branch_1',
        notes: data.notes || '',
        createdAt: now,
        updatedAt: now,
        createdBy: user?.uid || '',
      };
      const newId = await addDocument('customers', newCustomerPayload);
      const createdCustomer: Customer = {
        id: newId,
        ...newCustomerPayload,
      };
      setCustomers((prev) => [createdCustomer, ...prev]);
      selectCustomerRecord(createdCustomer);
      setShowNewCustomerModal(false);
      toast.success('Customer created!');
    } catch {
      toast.error('Failed to save customer');
    } finally {
      setSavingCustomer(false);
    }
  };

  const items = watch('items');
  const payments = watch('payments');
  const hallmarkChargesVal = watch('hallmarkCharges');
  const cadChargesVal = watch('cadCharges');
  const billDiscount = watch('billDiscount');
  const billDiscountType = watch('billDiscountType');

  const clampDiscountValue = (raw: number, type: 'fixed' | 'percentage') => {
    const num = Number.isFinite(raw) ? Math.max(0, raw) : 0;
    if (type === 'percentage' && num > MAX_DISCOUNT_PERCENT) {
      toast.error(`Discount percentage cannot be greater than ${MAX_DISCOUNT_PERCENT}%`, {
        id: 'max-discount-percent',
      });
      return MAX_DISCOUNT_PERCENT;
    }
    return num;
  };

  const isGstBill = billType === 'gst_invoice';

  // Calculate item totals
  const calculateItemTotals = (item: BillItemFormData) => {
    const netWeight = Math.max(0, (Number(item.grossWeight) || 0) - (Number(item.stoneWeight) || 0));
    const metalValue = netWeight * (Number(item.rate) || 0);
    const rawMaking = Number(item.makingCharges) || 0;
    let makingAmount = rawMaking;
    if (item.makingType === 'percentage') {
      makingAmount = (metalValue * rawMaking) / 100;
    } else if (item.makingType === 'per_gram') {
      makingAmount = netWeight * rawMaking;
    }
    const otherChargesTotal = item.otherCharges.reduce((sum, c) => sum + c.amount, 0);
    const subtotal = metalValue + makingAmount + otherChargesTotal;
    let discountAmount = item.discount;
    if (item.discountType === 'percentage') {
      const cappedPct = Math.min(MAX_DISCOUNT_PERCENT, Math.max(0, item.discount || 0));
      discountAmount = (subtotal * cappedPct) / 100;
    }
    const taxableValue = Math.max(0, subtotal - discountAmount);

    // GST Calculation (3% only for GST Tax Invoice; 0 for non-GST Rough Estimate)
    const cgstRate = isGstBill ? 1.5 : 0;
    const sgstRate = isGstBill ? 1.5 : 0;
    const igstRate = isGstBill ? 3 : 0;
    const isInterstate = false; // Would be determined by customer state vs branch state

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
  };

  // Calculate bill totals
  const calculateBillTotals = () => {
    let subtotal = 0;
    let itemDiscountTotal = 0;
    let taxableValue = 0;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    let totalTax = 0;
    let totalGrossWeight = 0;
    let totalStoneWeight = 0;
    let totalNetWeight = 0;
    let totalMetalValue = 0;
    let totalMakingCharges = 0;
    let totalOtherCharges = 0;

    items.forEach((item) => {
      const t = calculateItemTotals(item);
      subtotal += t.subtotal;
      itemDiscountTotal += t.discountAmount;
      taxableValue += t.taxableValue;
      cgst += t.cgstAmount;
      sgst += t.sgstAmount;
      igst += t.igstAmount;
      totalTax += t.totalTax;
      totalGrossWeight += Number(item.grossWeight) || 0;
      totalStoneWeight += Number(item.stoneWeight) || 0;
      totalNetWeight += Math.max(0, t.netWeight);
      totalMetalValue += t.metalValue;
      totalMakingCharges += t.makingAmount;
      totalOtherCharges += t.otherChargesTotal;
    });

    // Bill level charges & discount
    const hallmarkCharges = Number.isFinite(Number(hallmarkChargesVal))
      ? Math.max(0, Number(hallmarkChargesVal))
      : 0;
    const cadCharges = Number.isFinite(Number(cadChargesVal))
      ? Math.max(0, Number(cadChargesVal))
      : 0;
    const rawBillDiscount = Number.isFinite(billDiscount) ? Math.max(0, billDiscount) : 0;
    let billDiscountAmount = rawBillDiscount;
    if (billDiscountType === 'percentage') {
      const cappedPct = Math.min(MAX_DISCOUNT_PERCENT, rawBillDiscount);
      billDiscountAmount = (taxableValue * cappedPct) / 100;
    }

    taxableValue = Math.max(0, taxableValue - billDiscountAmount) + hallmarkCharges + cadCharges;
    const totalDiscount = itemDiscountTotal + billDiscountAmount;

    // Recalculate tax on discounted taxable value
    const cgstRate = isGstBill ? 1.5 : 0;
    const sgstRate = isGstBill ? 1.5 : 0;
    const igstRate = isGstBill ? 3 : 0;
    const isInterstate = false;

    cgst = isInterstate ? 0 : (taxableValue * cgstRate) / 100;
    sgst = isInterstate ? 0 : (taxableValue * sgstRate) / 100;
    igst = isInterstate ? (taxableValue * igstRate) / 100 : 0;
    totalTax = cgst + sgst + igst;

    const totalAmount = taxableValue + totalTax;
    const rawPaidTotal = payments
      .filter((p) => p.method !== 'credit')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const paidAmount = Math.min(totalAmount, rawPaidTotal);
    const balanceDue = Math.max(0, totalAmount - paidAmount);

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
      rawPaidTotal,
      paidAmount,
      balanceDue,
      totalGrossWeight,
      totalStoneWeight,
      totalNetWeight,
      totalMetalValue,
      totalMakingCharges,
      totalOtherCharges,
    };
  };

  const totals = calculateBillTotals();

  const calculateUdhariSchedule = (principalRaw: number, baseMs: number | null) => {
    const principal = Math.max(0, Math.round(principalRaw));
    const ratePct = Math.max(0, Number(udhariInterestRate) || 0);
    const monthsCount = Math.max(1, Math.round(Number(udhariMonths) || 1));
    const baseDate = baseMs !== null ? new Date(baseMs) : null;

    if (udhariRepaymentType === 'fixed_date') {
      const targetDate = udhariFixedDate
        ? new Date(udhariFixedDate)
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
  };

  const udhariPreview = calculateUdhariSchedule(!isGstBill ? totals.balanceDue : 0, nowMs);

  const handleRemovePayment = async (index: number) => {
    const p = payments[index];
    const methodLabel = PAYMENT_METHODS.find((m) => m.value === p?.method)?.label || 'Payment';
    const amountSuffix = p?.amount ? ` of ${formatCurrency(p.amount)}` : '';
    const ok = await askConfirm({
      title: 'Remove Payment',
      message: `Are you sure you want to remove this ${methodLabel} entry${amountSuffix}?`,
      confirmLabel: 'Remove',
      variant: 'danger',
    });
    if (ok) removePayment(index);
  };
  const activeBranch = branches.find((b) => b.id === (branchId || branches[0]?.id));
  const customerIdVal = watch('customerId') || '';
  const customerNameVal = watch('customerName') || '';
  const customerMobileVal = watch('customerMobile') || '';
  const customerPanVal = watch('customerPan') || '';
  const customerGstinVal = watch('customerGstin') || '';
  const customerAddressVal = watch('customerAddress') || '';
  const billNotesVal = watch('notes') || '';

  const puraniUdhari = useMemo(() => {
    const cleanMobile = customerMobileVal.trim();
    const matchedCust =
      selectedCustomer ||
      (customerIdVal ? customers.find((c) => c.id === customerIdVal) : undefined) ||
      (cleanMobile ? customers.find((c) => c.mobile.trim() === cleanMobile) : undefined);

    type PuraniUdhariDetailRow = {
      key: string;
      ledgerId: string;
      billNumber: string;
      date: Date;
      regarding: string;
      totalAmount: number;
      remaining: number;
    };

    if (isGstBill) {
      return {
        customerId: '',
        total: 0,
        openItems: [] as Array<{ id: string; billNumber: string; remaining: number; date: Date }>,
        detailRows: [] as PuraniUdhariDetailRow[],
      };
    }

    if (!matchedCust) {
      return {
        customerId: '',
        total: 0,
        openItems: [] as Array<{ id: string; billNumber: string; remaining: number; date: Date }>,
        detailRows: [] as PuraniUdhariDetailRow[],
      };
    }

    const formatBillItemsText = (bill?: SavedBillRecord) => {
      if (!bill?.items || bill.items.length === 0) return '';
      return bill.items
        .map((it) => {
          const mp = [it.metal, it.purity].filter(Boolean).join(' ');
          const wt = Math.max(0, (Number(it.grossWeight) || 0) - (Number(it.stoneWeight) || 0));
          return `${it.category || 'Item'}${mp ? ` (${mp}, ${wt.toFixed(3)}g)` : ` (${wt.toFixed(3)}g)`}`;
        })
        .join(', ');
    };

    const custEntries = ledgerEntries.filter((l) => l.customerId === matchedCust.id);
    const credits = custEntries
      .filter((e) => e.type === 'credit')
      .filter((e) => {
        if (!editingBill) return true;
        const isStandaloneThisBill =
          (e.referenceId === editingBill.id ||
            (editingBill.billNumber && e.billNumber === editingBill.billNumber)) &&
          (!e.udhariBreakdown || e.udhariBreakdown.length <= 1);
        return !isStandaloneThisBill;
      })
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    const debits = custEntries
      .filter((e) => e.type === 'debit')
      .filter((d) => {
        if (!editingBill) return true;
        return !credits.every((c) => c.id !== d.udhariId) || !d.udhariId;
      })
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    const remByCredit = new Map<string, number>();
    for (const c of credits) {
      if (editingBill && c.udhariBreakdown && c.udhariBreakdown.length > 1) {
        const ownSubAmt = c.udhariBreakdown
          .filter(
            (sub) =>
              sub.billId === editingBill.id ||
              (editingBill.billNumber && sub.billNumber === editingBill.billNumber)
          )
          .reduce((s, sub) => s + (Number(sub.amount) || 0), 0);
        remByCredit.set(c.id, Math.max(0, (Number(c.amount) || 0) - ownSubAmt));
      } else {
        remByCredit.set(c.id, Math.max(0, Number(c.amount) || 0));
      }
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

    const detailRows: PuraniUdhariDetailRow[] = [];
    for (const c of credits) {
      const creditRem = Math.round(remByCredit.get(c.id) || 0);
      if (creditRem <= 0) continue;

      if (c.udhariBreakdown && c.udhariBreakdown.length > 0) {
        const filteredBreakdown = editingBill
          ? c.udhariBreakdown.filter(
              (sub) =>
                sub.billId !== editingBill.id &&
                (!editingBill.billNumber || sub.billNumber !== editingBill.billNumber)
            )
          : c.udhariBreakdown;
        const sortedSubs = [...filteredBreakdown].sort(
          (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
        );
        const effectiveCreditTotal = editingBill
          ? filteredBreakdown.reduce((s, sub) => s + (Number(sub.amount) || 0), 0)
          : Number(c.amount) || 0;
        let paidOnCredit = Math.max(0, effectiveCreditTotal - creditRem);
        const subRows: PuraniUdhariDetailRow[] = [];
        for (const sub of sortedSubs) {
          const subTotal = Math.round(Number(sub.amount) || 0);
          const paidOnSub = Math.min(subTotal, paidOnCredit);
          paidOnCredit = Math.max(0, paidOnCredit - paidOnSub);
          const subRem = Math.max(0, subTotal - paidOnSub);
          if (subRem <= 0) continue;
          const linkedBill = billsList.find(
            (b) => b.id === sub.billId || (sub.billNumber && b.billNumber === sub.billNumber)
          );
          const regardingText =
            sub.itemsSummary ||
            formatBillItemsText(linkedBill) ||
            sub.notes ||
            c.description ||
            'Previous Udhari';
          subRows.push({
            key: `${c.id}-${sub.id}`,
            ledgerId: c.id,
            billNumber: sub.billNumber || c.billNumber || 'Udhari',
            date: sub.date || c.date,
            regarding: regardingText,
            totalAmount: subTotal,
            remaining: subRem,
          });
        }
        const subSum = subRows.reduce((s, r) => s + r.remaining, 0);
        if (subRows.length > 0 && Math.abs(subSum - creditRem) <= 2) {
          detailRows.push(...subRows);
          continue;
        }
      }

      const linkedBill = billsList.find(
        (b) => b.id === c.referenceId || (c.billNumber && b.billNumber === c.billNumber)
      );
      detailRows.push({
        key: c.id,
        ledgerId: c.id,
        billNumber: c.billNumber || c.description || 'Udhari',
        date: c.date,
        regarding:
          c.itemsSummary ||
          formatBillItemsText(linkedBill) ||
          c.description ||
          c.notes ||
          'Previous Udhari',
        totalAmount: Math.round(Number(c.amount) || 0),
        remaining: creditRem,
      });
    }

    const total = Math.max(
      0,
      openItems.reduce((s, item) => s + item.remaining, 0)
    );

    return { customerId: matchedCust.id, total, openItems, detailRows };
  }, [isGstBill, selectedCustomer, customerIdVal, customerMobileVal, customers, ledgerEntries, billsList, editingBill]);

  const billTotalRounded = Math.round(totals.totalAmount);
  const rawPaidRounded = Math.round(totals.rawPaidTotal);
  const extraPaidTowardsUdhari =
    !isGstBill && puraniUdhari.total > 0
      ? Math.min(puraniUdhari.total, Math.max(0, rawPaidRounded - billTotalRounded))
      : 0;
  const updatedPuraniUdhari = !isGstBill
    ? Math.max(0, puraniUdhari.total - extraPaidTowardsUdhari)
    : 0;
  const paymentOverLimit = Math.max(
    0,
    rawPaidRounded - (billTotalRounded + (!isGstBill ? puraniUdhari.total : 0))
  );

  const puraniUdhariDisplayRows = useMemo(() => {
    let leftToApply = extraPaidTowardsUdhari;
    return puraniUdhari.detailRows.map((row) => {
      const appliedNow = Math.min(row.remaining, Math.max(0, leftToApply));
      leftToApply = Math.max(0, leftToApply - appliedNow);
      const updatedRemaining = Math.max(0, row.remaining - appliedNow);
      return {
        ...row,
        appliedNow,
        updatedRemaining,
      };
    });
  }, [puraniUdhari.detailRows, extraPaidTowardsUdhari]);

  const selectCustomerRecord = (customer: Customer) => {
    setSelectedCustomer(customer);
    setValue('customerId', customer.id, { shouldValidate: true });
    setValue('customerName', customer.name, { shouldValidate: true });
    setValue('customerMobile', customer.mobile, { shouldValidate: true });
    const fullAddress =
      customer.address ||
      [customer.city, customer.state, customer.pincode].filter(Boolean).join(', ');
    setValue('customerAddress', fullAddress || '');
    setValue('customerPan', customer.pan || '');
    setValue('customerGstin', customer.gstin || '');
  };

  // Handle customer mobile lookup on blur
  const handleCustomerSearch = (mobile: string) => {
    const clean = mobile.trim();
    if (!clean) return;
    const customer = customers.find((c) => c.mobile === clean);
    if (customer) {
      selectCustomerRecord(customer);
      toast.success(`Customer found: ${customer.name}`);
    } else {
      setSelectedCustomer(null);
      setValue('customerId', '');
    }
  };

  // Handle Find button click - always open customer list modal (clearing query when switching an already selected customer)
  const handleFindCustomer = () => {
    const nameQuery = (watch('customerName') || '').trim();
    const mobileQuery = (watch('customerMobile') || '').trim();
    const isSameAsSelected =
      selectedCustomer &&
      (!nameQuery || nameQuery.toLowerCase() === selectedCustomer.name.trim().toLowerCase()) &&
      (!mobileQuery || mobileQuery === selectedCustomer.mobile.trim());

    setCustomerQuery(isSameAsSelected ? '' : nameQuery || mobileQuery);
    customerPickerPagination.setCurrentPage(1);
    setShowCustomerModal(true);
  };

  const findMatchedOption = (options: string[], raw?: string) => {
    const val = (raw || '').trim();
    if (!val) return '';
    return options.find((o) => o.toLowerCase() === val.toLowerCase()) || val;
  };

  const applyActiveRateForMetalPurity = (index: number, metalVal: string, purityVal: string) => {
    if (!metalVal || !purityVal) return;
    const currentRate = Number(watch(`items.${index}.rate`)) || 0;
    if (currentRate > 0) return;
    const match = goldRates.find(
      (r) =>
        r.isActive &&
        r.metal.toLowerCase() === metalVal.toLowerCase() &&
        r.purity.toLowerCase() === purityVal.toLowerCase()
    );
    if (match?.rate) {
      setValue(`items.${index}.rate`, match.rate, { shouldValidate: true });
    }
  };

  const showStockWarningToast = (message: string) => {
    toast(
      () => (
        <div className="flex items-start gap-2.5 text-sm text-orange-900">
          <AlertTriangle className="w-5 h-5 text-orange-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-orange-950">Stock Warning</p>
            <p className="text-xs text-orange-800 mt-0.5">{message}</p>
          </div>
        </div>
      ),
      {
        duration: 5000,
        style: {
          background: '#fff7ed',
          border: '1px solid #fb923c',
          borderLeft: '4px solid #ea580c',
        },
      }
    );
  };

  const getItemStockWarning = (item: BillItemFormData, index: number): string | null => {
    const code = (item.productCode || '').trim();
    const hasDetails = Boolean(
      code || item.productId || item.category || item.metal || item.purity
    );
    if (!hasDetails) return null;

    if (item.productId) {
      const prod = products.find((p) => p.id === item.productId);
      if (!prod) return 'Selected product was not found in inventory stock';
      if (prod.status !== 'available') {
        return `Product "${prod.code}" is marked "${prod.status}" (not in available stock)`;
      }
      const duplicateEarlier = items.some(
        (other, idx) => idx < index && other?.productId && other.productId === item.productId
      );
      if (duplicateEarlier) {
        return `Product "${prod.code}" is already assigned to another row`;
      }
      return null;
    }

    if (code) {
      const prod = products.find((p) => p.code.toLowerCase() === code.toLowerCase());
      if (!prod) return `Product code "${code}" is not in stock`;
      if (prod.status !== 'available') {
        return `Product "${prod.code}" is marked "${prod.status}" (not in available stock)`;
      }
      return null;
    }

    if (item.category || item.metal || item.purity) {
      const hasMatchingAvailable = products.some(
        (p) =>
          p.status === 'available' &&
          (!item.category || p.category.toLowerCase() === item.category.toLowerCase()) &&
          (!item.metal || p.metal.toLowerCase() === item.metal.toLowerCase()) &&
          (!item.purity || p.purity.toLowerCase() === item.purity.toLowerCase())
      );
      if (!hasMatchingAvailable) {
        const label = [item.metal, item.purity, item.category].filter(Boolean).join(' ') || 'Item';
        return `No matching "${label}" item available in stock`;
      }
    }

    return null;
  };

  const outOfStockWarnings = items
    .map((item, idx) => ({
      idx,
      message: getItemStockWarning(item, idx),
    }))
    .filter((entry): entry is { idx: number; message: string } => Boolean(entry.message));

  // Resolve product photo from saved item snapshot or matching inventory product
  const resolveBillItemPhoto = (
    item?: Pick<BillItemFormData, 'productImage' | 'productId' | 'productCode'>
  ) => {
    if (item?.productImage?.fileId) return item.productImage;
    const prod =
      (item?.productId ? products.find((p) => p.id === item.productId) : undefined) ||
      (item?.productCode
        ? products.find((p) => p.code.toLowerCase() === item.productCode!.trim().toLowerCase())
        : undefined);
    return getPrimaryProductImage(prod);
  };

  // Handle product code search
  const handleProductSearch = (index: number, code: string) => {
    const clean = code.trim();
    if (!clean) {
      setValue(`items.${index}.productId`, '');
      setValue(`items.${index}.productImage`, undefined);
      return;
    }
    const product =
      products.find((p) => p.code.toLowerCase() === clean.toLowerCase() && p.status === 'available') ||
      products.find((p) => p.code.toLowerCase() === clean.toLowerCase());
    if (product) {
      const matchedCategory = findMatchedOption(CATEGORIES, product.category);
      const matchedMetal = findMatchedOption(METALS, product.metal);
      const matchedPurity = findMatchedOption(PURITIES, product.purity);
      const activeRate =
        goldRates.find(
          (r) =>
            r.isActive &&
            r.metal.toLowerCase() === product.metal.toLowerCase() &&
            r.purity.toLowerCase() === product.purity.toLowerCase()
        )?.rate || product.purchaseRate;

      setValue(`items.${index}.productCode`, product.code, { shouldValidate: true });
      setValue(`items.${index}.productId`, product.id);
      setValue(`items.${index}.productImage`, toBillItemProductImage(product));
      setValue(`items.${index}.category`, matchedCategory, { shouldValidate: true });
      setValue(`items.${index}.metal`, matchedMetal, { shouldValidate: true });
      setValue(`items.${index}.purity`, matchedPurity, { shouldValidate: true });
      setValue(`items.${index}.grossWeight`, product.grossWeight, { shouldValidate: true });
      setValue(`items.${index}.stoneWeight`, product.stoneWeight, { shouldValidate: true });
      setValue(`items.${index}.netWeight`, product.netWeight, { shouldValidate: true });
      setValue(`items.${index}.huid`, product.huid || '');
      setValue(`items.${index}.rate`, activeRate, { shouldValidate: true });
      if (product.status !== 'available') {
        showStockWarningToast(
          `Item #${index + 1}: "${product.code}" is marked "${product.status}" (not available in stock). You can still continue billing.`
        );
      } else {
        toast.success('Product loaded!');
      }
    } else {
      setValue(`items.${index}.productId`, '');
      setValue(`items.${index}.productImage`, undefined);
      showStockWarningToast(
        `Item #${index + 1}: Product code "${clean}" is not in stock. You can still continue billing.`
      );
    }
  };

  const onSubmit = async (data: BillingFormData) => {
    if (isFinalized && savedBillNumber) {
      toast.success(`Bill #${savedBillNumber} is already finalized. Click "New Bill" to create another.`);
      return;
    }
    const previewTotals = calculateBillTotals();
    const previewTotalRounded = Math.round(previewTotals.totalAmount);
    const previewRawPaidRounded = Math.round(previewTotals.rawPaidTotal);
    const effectivePreviewType = editingBill ? 'rough_estimate' : data.billType;
    const allowPuraniUdhariOnBill = effectivePreviewType === 'rough_estimate';
    const previewOverLimit = Math.max(
      0,
      previewRawPaidRounded -
        (previewTotalRounded + (allowPuraniUdhariOnBill ? puraniUdhari.total : 0))
    );
    if (previewOverLimit > 0) {
      toast.error(
        allowPuraniUdhariOnBill && puraniUdhari.total > 0
          ? `Payment exceeds Current Bill + Purani Udhari by ${formatCurrency(previewOverLimit)}. Please adjust payment amount.`
          : `Payment exceeds Current Bill total by ${formatCurrency(previewOverLimit)}. Please adjust payment amount.`
      );
      return;
    }
    if (allowPuraniUdhariOnBill && previewTotals.balanceDue > 0 && udhariRepaymentType === 'fixed_date' && !udhariFixedDate) {
      toast.error('Please select a fixed due date for remaining Udhari balance');
      return;
    }

    if (editingBill && editingBill.type !== 'rough_estimate') {
      toast.error('Only Rough Estimates can be edited');
      return;
    }
    setPendingFinalizeData(data);
  };

  const closeTemplatePreview = () => {
    setTemplatePreviewModal((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  };

  const handleOpenTemplatePreview = async (tpl: BillPdfTemplate) => {
    if (previewingTemplate) return;
    setPreviewingTemplate(tpl);
    setBillTemplate(tpl);
    try {
      const previewNumber = editingBill?.billNumber || savedBillNumber || 'PREVIEW';
      const payload = buildCurrentBillPdfPayload(previewNumber, true, tpl);
      const { blob, fileName } = await getBillPDFBlob(payload);
      const url = URL.createObjectURL(blob);
      setTemplatePreviewModal((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return { template: tpl, url, fileName };
      });
    } catch {
      toast.error('Unable to generate template preview');
    } finally {
      setPreviewingTemplate(null);
    }
  };

  const executeFinalizeBill = async (data: BillingFormData, chosenTemplate: BillPdfTemplate) => {
    if (finalizingSubmit) return;
    setFinalizingSubmit(true);
    try {
      const now = new Date();
      const activeBranchId = editingBill?.branchId || branchId || branches[0]?.id || 'branch_1';
      const activeBranchName = branches.find(b => b.id === activeBranchId)?.name || 'Main Branch';

      let customerId = data.customerId || selectedCustomer?.id || '';
      if (!customerId) {
        const newCustPayload = {
          name: data.customerName,
          mobile: data.customerMobile,
          address: data.customerAddress || '',
          pan: data.customerPan || '',
          gstin: data.customerGstin || '',
          originatingBranchId: activeBranchId,
          createdAt: now,
          updatedAt: now,
          createdBy: user?.uid || '',
        };
        customerId = await addDocument('customers', newCustPayload);
        setCustomers((prev) => [{ id: customerId, ...newCustPayload }, ...prev]);
      }

      const effectiveBillType = editingBill ? 'rough_estimate' : data.billType;
      let billNumber = editingBill?.billNumber || '';
      if (!editingBill) {
        const seq = sequences.find(s => s.branchId === activeBranchId && s.series === effectiveBillType);
        const branchObj = branches.find((b) => b.id === activeBranchId);
        const nextNum = seq
          ? (Number(seq.lastNumber) || 0) + 1
          : billsList.filter((b) => b.branchId === activeBranchId && b.type === effectiveBillType).length + 1;
        const rawPrefix = seq
          ? seq.prefix ?? ''
          : effectiveBillType === 'gst_invoice'
          ? branchObj?.invoicePrefix ?? ''
          : branchObj?.estimatePrefix ?? '';
        billNumber = formatSequentialBillNumber(rawPrefix, nextNum);

        if (seq) {
          await updateDocument('numberSequences', seq.id, { lastNumber: nextNum, updatedAt: now });
          setSequences((prev) => prev.map((s) => (s.id === seq.id ? { ...s, lastNumber: nextNum } : s)));
        } else {
          const newSeqId = await addDocument('numberSequences', {
            branchId: activeBranchId,
            series: effectiveBillType,
            prefix: rawPrefix.trim(),
            lastNumber: nextNum,
            updatedAt: now,
          });
          setSequences((prev) => [
            ...prev,
            {
              id: newSeqId,
              branchId: activeBranchId,
              series: effectiveBillType,
              prefix: rawPrefix.trim(),
              lastNumber: nextNum,
              updatedAt: now,
            },
          ]);
        }
      }

      const billTotals = calculateBillTotals();
      const billTotalFinalRounded = Math.round(billTotals.totalAmount);
      const rawPaidFinal = data.payments
        .filter((p) => p.method !== 'credit')
        .reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const rawPaidFinalRounded = Math.round(rawPaidFinal);
      const paidForBill = Math.min(billTotalFinalRounded, rawPaidFinalRounded);
      const balanceDue = Math.max(0, billTotalFinalRounded - paidForBill);
      const isRoughFinal = effectiveBillType === 'rough_estimate';
      const extraPaidForUdhari =
        isRoughFinal && puraniUdhari.total > 0
          ? Math.min(puraniUdhari.total, Math.max(0, rawPaidFinalRounded - billTotalFinalRounded))
          : 0;
      const remainingPuraniAfterExtra = isRoughFinal
        ? Math.max(0, puraniUdhari.total - extraPaidForUdhari)
        : 0;
      const prevUdhariSnapshot = isRoughFinal ? remainingPuraniAfterExtra : 0;

      const uploadResult = await uploadBillPdfToArchive(
        buildCurrentBillPdfPayload(billNumber, true, chosenTemplate),
        billNumber,
        data.customerName
      );

      const billDocPayload = {
        billNumber,
        type: effectiveBillType,
        branchId: activeBranchId,
        customerId,
        customerName: data.customerName,
        customerMobile: data.customerMobile,
        customerAddress: data.customerAddress || '',
        items: data.items,
        subtotal: Math.round(billTotals.subtotal),
        hallmarkCharges: Number(billTotals.hallmarkCharges.toFixed(2)),
        cadCharges: Number(billTotals.cadCharges.toFixed(2)),
        totalDiscount: Math.round(billTotals.totalDiscount),
        billDiscount: Number(data.billDiscount) || 0,
        billDiscountType: data.billDiscountType,
        taxableValue: Math.round(billTotals.taxableValue),
        cgst: Number(billTotals.cgst.toFixed(2)),
        sgst: Number(billTotals.sgst.toFixed(2)),
        igst: Number(billTotals.igst.toFixed(2)),
        totalTax: Number(billTotals.totalTax.toFixed(2)),
        totalAmount: billTotalFinalRounded,
        amountInWords: numberToWords(billTotalFinalRounded),
        paidAmount: paidForBill,
        balanceDue,
        payments: data.payments,
        ...(prevUdhariSnapshot > 0 ? { previousUdhari: prevUdhariSnapshot } : {}),
        ...(extraPaidForUdhari > 0 ? { puraniUdhariPaid: extraPaidForUdhari } : {}),
        status: 'finalized',
        notes: data.notes || '',
        terms: shopTerms,
        invoiceFooter: shopFooter,
        billTemplate: chosenTemplate,
        driveFileId: uploadResult.fileId || editingBill?.driveFileId || '',
        driveFileName: uploadResult.fileName || editingBill?.driveFileName || '',
        updatedAt: now,
      };

      let billId = editingBill?.id || '';
      if (editingBill) {
        await updateDocument('bills', editingBill.id, billDocPayload);
      } else {
        billId = await addDocument('bills', {
          ...billDocPayload,
          createdAt: now,
          finalizedAt: now,
          finalizedBy: user?.uid || '',
        });
      }

      const oldProductIds = new Set<string>(
        (editingBill?.items || []).map((it) => it.productId || '').filter(Boolean)
      );
      const newProductIds = new Set<string>();
      for (const item of data.items) {
        if (item.productId) newProductIds.add(item.productId);
      }

      const restoredProductIds = new Set<string>();
      if (editingBill) {
        for (const oldId of oldProductIds) {
          if (newProductIds.has(oldId)) continue;
          const oldProd = products.find((p) => p.id === oldId);
          if (!oldProd || oldProd.status !== 'sold') continue;
          restoredProductIds.add(oldId);
          await updateDocument('products', oldId, {
            status: 'available',
            updatedAt: now,
          });
          await addDocument('stockMovements', {
            productId: oldId,
            type: 'return',
            quantity: 1,
            weight: Number(oldProd.netWeight) || 0,
            toBranchId: activeBranchId,
            status: 'completed',
            notes: `Restored via edit of Rough Estimate #${billNumber}`,
            createdAt: now,
            createdBy: user?.uid || '',
          });
        }
      }

      const soldProductIds = new Set<string>();
      for (const item of data.items) {
        if (!item.productId || soldProductIds.has(item.productId)) continue;
        if (editingBill && oldProductIds.has(item.productId)) continue;
        const invProd = products.find((p) => p.id === item.productId);
        if (!invProd || invProd.status !== 'available') continue;
        soldProductIds.add(item.productId);
        await updateDocument('products', item.productId, {
          status: 'sold',
          updatedAt: now,
        });
        await addDocument('stockMovements', {
          productId: item.productId,
          type: 'sale',
          quantity: 1,
          weight: Number(item.netWeight) || 0,
          fromBranchId: activeBranchId,
          status: 'completed',
          notes: `Sold via ${effectiveBillType === 'gst_invoice' ? 'GST Invoice' : 'Rough Estimate'} #${billNumber}`,
          createdAt: now,
          createdBy: user?.uid || '',
        });
      }
      if (soldProductIds.size > 0 || restoredProductIds.size > 0) {
        setProducts((prev) =>
          prev.map((prod) => {
            if (soldProductIds.has(prod.id)) return { ...prod, status: 'sold', updatedAt: now };
            if (restoredProductIds.has(prod.id)) return { ...prod, status: 'available', updatedAt: now };
            return prod;
          })
        );
      }

      let remToAllocateBill = editingBill
        ? Math.max(0, paidForBill - (Number(editingBill.paidAmount) || 0))
        : paidForBill;
      let remToAllocateUdhari = extraPaidForUdhari;
      let lastUdhariPaymentId = '';

      for (const p of data.payments) {
        if (p.method === 'credit') continue;
        let rowAmt = Math.max(0, Number(p.amount) || 0);
        if (rowAmt <= 0) continue;

        const billSlice = Math.min(rowAmt, remToAllocateBill);
        if (billSlice > 0) {
          await addDocument('payments', {
            billId,
            customerId,
            customerName: data.customerName,
            type: 'sale',
            amount: billSlice,
            method: p.method,
            reference: p.reference || '',
            referenceDoc: billNumber,
            date: now,
            branchId: activeBranchId,
            branchName: activeBranchName,
            receivedBy: user?.displayName || 'Owner',
            status: 'completed',
            notes: editingBill
              ? p.notes || `Additional payment on edit of #${billNumber}`
              : p.notes || '',
            createdAt: now,
          });
          remToAllocateBill = Math.max(0, remToAllocateBill - billSlice);
          rowAmt -= billSlice;
        }

        const udhariSlice = Math.min(rowAmt, remToAllocateUdhari);
        if (udhariSlice > 0) {
          lastUdhariPaymentId = await addDocument('payments', {
            billId,
            customerId,
            customerName: data.customerName,
            type: 'udhari',
            amount: udhariSlice,
            method: p.method,
            reference: p.reference || '',
            referenceDoc: `Purani Udhari via ${billNumber}`,
            date: now,
            branchId: activeBranchId,
            branchName: activeBranchName,
            receivedBy: user?.displayName || 'Owner',
            status: 'completed',
            notes: p.notes || `Extra paid toward Purani Udhari during billing #${billNumber}`,
            createdAt: now,
          });
          remToAllocateUdhari = Math.max(0, remToAllocateUdhari - udhariSlice);
        }
      }

      if (isRoughFinal && extraPaidForUdhari > 0) {
        let leftToApplyDebit = extraPaidForUdhari;
        let runningBalance = puraniUdhari.total;
        const addedDebits: BillingLedgerRecord[] = [];

        for (const op of puraniUdhari.openItems) {
          if (leftToApplyDebit <= 0) break;
          const applyAmt = Math.min(op.remaining, leftToApplyDebit);
          if (applyAmt <= 0) continue;
          runningBalance = Math.max(0, runningBalance - applyAmt);
          leftToApplyDebit = Math.max(0, leftToApplyDebit - applyAmt);

          const debitDesc = `Purani Udhari Payment (${op.billNumber}) via ${billNumber}`;
          const debitId = await addDocument('customerLedger', {
            customerId,
            customerName: data.customerName,
            customerMobile: data.customerMobile,
            customerAddress: data.customerAddress || '',
            branchId: activeBranchId,
            type: 'debit',
            description: debitDesc,
            udhariId: op.id,
            billNumber: op.billNumber,
            amount: applyAmt,
            balance: runningBalance,
            referenceId: lastUdhariPaymentId || billId,
            referenceType: 'payment',
            date: now,
            status: 'completed',
            notes: `Extra payment received with bill #${billNumber}`,
            createdAt: now,
            createdBy: user?.uid || '',
          });

          addedDebits.push({
            id: debitId,
            customerId,
            type: 'debit',
            billNumber: op.billNumber,
            udhariId: op.id,
            referenceId: lastUdhariPaymentId || billId,
            description: debitDesc,
            amount: applyAmt,
            balance: runningBalance,
            date: now,
            notes: `Extra payment received with bill #${billNumber}`,
            status: 'completed',
          });
        }

        if (addedDebits.length > 0) {
          setLedgerEntries((prev) => [...addedDebits, ...prev]);
        }
      }

      const existingCreditForEditedBill = editingBill
        ? ledgerEntries.find(
            (l) =>
              l.type === 'credit' &&
              (l.referenceId === editingBill.id ||
                (editingBill.billNumber && l.billNumber === editingBill.billNumber) ||
                (l.udhariBreakdown || []).some(
                  (sub) =>
                    sub.billId === editingBill.id ||
                    (editingBill.billNumber && sub.billNumber === editingBill.billNumber)
                ))
          )
        : undefined;

      if (editingBill && existingCreditForEditedBill && balanceDue <= 0) {
        const isCombined =
          existingCreditForEditedBill.udhariBreakdown &&
          existingCreditForEditedBill.udhariBreakdown.length > 1;
        if (isCombined) {
          const remainingBreakdown = (existingCreditForEditedBill.udhariBreakdown || []).filter(
            (sub) =>
              sub.billId !== editingBill.id &&
              (!editingBill.billNumber || sub.billNumber !== editingBill.billNumber)
          );
          const mergedAmount = remainingBreakdown.reduce((s, b) => s + (Number(b.amount) || 0), 0);
          const mergedPrincipal = remainingBreakdown.reduce(
            (s, b) => s + (Number(b.principalAmount ?? b.amount) || 0),
            0
          );
          const mergedInterest = remainingBreakdown.reduce(
            (s, b) => s + (Number(b.interestAmount) || 0),
            0
          );
          const mergedItemsSummary = remainingBreakdown
            .map((b) => b.itemsSummary)
            .filter(Boolean)
            .join(' | ');
          const billListLabel = remainingBreakdown.map((b) => b.billNumber).filter(Boolean).join(', ');
          const mergedDescription =
            remainingBreakdown.length > 1
              ? `Combined Udhari (${remainingBreakdown.length} bills: ${billListLabel})`
              : remainingBreakdown[0]
              ? `Estimate #${remainingBreakdown[0].billNumber}`
              : existingCreditForEditedBill.description;

          await updateDocument('customerLedger', existingCreditForEditedBill.id, {
            description: mergedDescription,
            itemsSummary: mergedItemsSummary,
            principalAmount: mergedPrincipal,
            interestAmount: mergedInterest,
            amount: mergedAmount,
            balance: mergedAmount,
            udhariBreakdown: remainingBreakdown,
            updatedAt: now,
          });
          setLedgerEntries((prev) =>
            prev.map((l) =>
              l.id === existingCreditForEditedBill.id
                ? {
                    ...l,
                    description: mergedDescription,
                    itemsSummary: mergedItemsSummary,
                    principalAmount: mergedPrincipal,
                    interestAmount: mergedInterest,
                    amount: mergedAmount,
                    balance: mergedAmount,
                    udhariBreakdown: remainingBreakdown,
                  }
                : l
            )
          );
        } else {
          await updateDocument('customerLedger', existingCreditForEditedBill.id, {
            principalAmount: 0,
            interestAmount: 0,
            amount: 0,
            balance: 0,
            status: 'completed',
            notes: `Cleared on edit of Rough Estimate #${billNumber}`,
            udhariBreakdown: [],
            updatedAt: now,
          });
          setLedgerEntries((prev) =>
            prev.map((l) =>
              l.id === existingCreditForEditedBill.id
                ? {
                    ...l,
                    principalAmount: 0,
                    interestAmount: 0,
                    amount: 0,
                    balance: 0,
                    status: 'completed',
                    notes: `Cleared on edit of Rough Estimate #${billNumber}`,
                    udhariBreakdown: [],
                  }
                : l
            )
          );
        }
      } else if (isRoughFinal && balanceDue > 0) {
        const schedule = calculateUdhariSchedule(balanceDue, now.getTime());
        const dueDate = schedule.dueDate || new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        const scheduleSummary =
          udhariRepaymentType === 'monthly_emi'
            ? `Monthly EMI ${formatCurrency(schedule.emiAmount)} × ${schedule.monthsCount} mos`
            : `Fixed Date (${formatDate(dueDate)})`;
        const biyajNote =
          schedule.ratePct > 0
            ? `Biyaj ${schedule.ratePct}%${udhariRepaymentType === 'fixed_date' ? '' : '/mo'} (+${formatCurrency(schedule.interestAmount)}) • ${scheduleSummary}`
            : scheduleSummary;

        const itemsSummary = data.items
          .map((it) => {
            const mp = [it.metal, it.purity].filter(Boolean).join(' ');
            const wt = Number(it.netWeight) || 0;
            return `${it.category || 'Item'}${mp ? ` (${mp}, ${wt.toFixed(3)}g)` : ` (${wt.toFixed(3)}g)`}`;
          })
          .join(', ');

        const newSubEntry: BillingUdhariSubEntry = {
          id: billId,
          billId,
          billNumber,
          billType: effectiveBillType,
          date: editingBill?.createdAt || now,
          billTotal: billTotalFinalRounded,
          paidAtBilling: paidForBill,
          principalAmount: balanceDue,
          interestRate: schedule.ratePct,
          interestAmount: schedule.interestAmount,
          amount: schedule.totalPayable,
          repaymentType: udhariRepaymentType,
          ...(udhariRepaymentType === 'fixed_date' ? {} : { durationMonths: schedule.monthsCount }),
          ...(schedule.emiAmount ? { emiAmount: schedule.emiAmount } : {}),
          dueDate,
          itemsSummary,
          notes: biyajNote,
        };

        if (editingBill && existingCreditForEditedBill) {
          const isCombined =
            existingCreditForEditedBill.udhariBreakdown &&
            existingCreditForEditedBill.udhariBreakdown.length > 1;
          if (isCombined) {
            const updatedBreakdown = (existingCreditForEditedBill.udhariBreakdown || []).map((sub) =>
              sub.billId === editingBill.id ||
              (editingBill.billNumber && sub.billNumber === editingBill.billNumber)
                ? newSubEntry
                : sub
            );
            const mergedAmount = updatedBreakdown.reduce((s, b) => s + (Number(b.amount) || 0), 0);
            const mergedPrincipal = updatedBreakdown.reduce(
              (s, b) => s + (Number(b.principalAmount ?? b.amount) || 0),
              0
            );
            const mergedInterest = updatedBreakdown.reduce(
              (s, b) => s + (Number(b.interestAmount) || 0),
              0
            );
            const mergedItemsSummary = updatedBreakdown
              .map((b) => b.itemsSummary)
              .filter(Boolean)
              .join(' | ');
            await updateDocument('customerLedger', existingCreditForEditedBill.id, {
              itemsSummary: mergedItemsSummary,
              principalAmount: mergedPrincipal,
              interestAmount: mergedInterest,
              amount: mergedAmount,
              balance: mergedAmount,
              dueDate,
              udhariBreakdown: updatedBreakdown,
              updatedAt: now,
            });
            setLedgerEntries((prev) =>
              prev.map((l) =>
                l.id === existingCreditForEditedBill.id
                  ? {
                      ...l,
                      itemsSummary: mergedItemsSummary,
                      principalAmount: mergedPrincipal,
                      interestAmount: mergedInterest,
                      amount: mergedAmount,
                      balance: mergedAmount,
                      dueDate,
                      udhariBreakdown: updatedBreakdown,
                    }
                  : l
              )
            );
          } else {
            await updateDocument('customerLedger', existingCreditForEditedBill.id, {
              customerId,
              customerName: data.customerName,
              customerMobile: data.customerMobile,
              customerAddress: data.customerAddress || '',
              itemsSummary,
              principalAmount: balanceDue,
              interestRate: schedule.ratePct,
              interestAmount: schedule.interestAmount,
              repaymentType: udhariRepaymentType,
              durationMonths: udhariRepaymentType === 'fixed_date' ? undefined : schedule.monthsCount,
              emiAmount: schedule.emiAmount || undefined,
              amount: schedule.totalPayable,
              balance: schedule.totalPayable,
              dueDate,
              finalDueDate: schedule.finalDueDate || dueDate,
              notes: biyajNote,
              udhariBreakdown: [newSubEntry],
              status: 'upcoming',
              updatedAt: now,
            });
            setLedgerEntries((prev) =>
              prev.map((l) =>
                l.id === existingCreditForEditedBill.id
                  ? {
                      ...l,
                      customerId,
                      itemsSummary,
                      principalAmount: balanceDue,
                      interestRate: schedule.ratePct,
                      interestAmount: schedule.interestAmount,
                      repaymentType: udhariRepaymentType,
                      durationMonths:
                        udhariRepaymentType === 'fixed_date' ? undefined : schedule.monthsCount,
                      emiAmount: schedule.emiAmount || undefined,
                      amount: schedule.totalPayable,
                      balance: schedule.totalPayable,
                      dueDate,
                      notes: biyajNote,
                      udhariBreakdown: [newSubEntry],
                      status: 'upcoming',
                    }
                  : l
              )
            );
          }
        } else {
          // For Rough Estimates: if customer already has an open Udhari, add this amount into it instead of creating a new entry
          const existingOpenRef =
            effectiveBillType === 'rough_estimate' && puraniUdhari.openItems.length > 0
              ? puraniUdhari.openItems[0]
              : undefined;
          const existingOpenCredit = existingOpenRef
            ? ledgerEntries.find((l) => l.id === existingOpenRef.id)
            : undefined;

          if (existingOpenCredit) {
            const existingOrigBill = billsList.find(
              (b) =>
                b.id === existingOpenCredit.referenceId ||
                (existingOpenCredit.billNumber && b.billNumber === existingOpenCredit.billNumber)
            );
            const seedBreakdown: BillingUdhariSubEntry[] =
              existingOpenCredit.udhariBreakdown && existingOpenCredit.udhariBreakdown.length > 0
                ? existingOpenCredit.udhariBreakdown
                : [
                    {
                      id: existingOpenCredit.referenceId || existingOpenCredit.id,
                      billId: existingOpenCredit.referenceId || '',
                      billNumber: existingOpenCredit.billNumber || existingOpenCredit.description || 'Udhari',
                      billType: existingOrigBill?.type || 'gst_invoice',
                      date: existingOpenCredit.date || now,
                      billTotal: Number(existingOrigBill?.totalAmount ?? existingOpenCredit.principalAmount ?? existingOpenCredit.amount) || 0,
                      paidAtBilling: Number(existingOrigBill?.paidAmount) || 0,
                      principalAmount: Number(existingOpenCredit.principalAmount ?? existingOpenCredit.amount) || 0,
                      interestRate: Number(existingOpenCredit.interestRate) || 0,
                      interestAmount: Number(existingOpenCredit.interestAmount) || 0,
                      amount: Number(existingOpenCredit.amount) || 0,
                      repaymentType:
                        existingOpenCredit.repaymentType === 'monthly_emi' ? 'monthly_emi' : 'fixed_date',
                      ...(existingOpenCredit.durationMonths ? { durationMonths: existingOpenCredit.durationMonths } : {}),
                      ...(existingOpenCredit.emiAmount ? { emiAmount: existingOpenCredit.emiAmount } : {}),
                      dueDate: existingOpenCredit.dueDate || existingOpenCredit.date || now,
                      itemsSummary: existingOpenCredit.itemsSummary || '',
                      notes: existingOpenCredit.notes || '',
                    },
                  ];

            const mergedBreakdown = [...seedBreakdown, newSubEntry];
            const mergedAmount = (Number(existingOpenCredit.amount) || 0) + schedule.totalPayable;
            const mergedPrincipal =
              (Number(existingOpenCredit.principalAmount ?? existingOpenCredit.amount) || 0) + balanceDue;
            const mergedInterest =
              (Number(existingOpenCredit.interestAmount) || 0) + schedule.interestAmount;
            const mergedBalance =
              (Number(existingOpenCredit.balance ?? existingOpenCredit.amount) || 0) + schedule.totalPayable;
            const mergedItemsSummary = [existingOpenCredit.itemsSummary, itemsSummary]
              .filter(Boolean)
              .join(' | ');
            const billListLabel = mergedBreakdown.map((b) => b.billNumber).filter(Boolean).join(', ');
            const mergedDescription = `Combined Udhari (${mergedBreakdown.length} bills: ${billListLabel})`;
            const mergedNotes = [existingOpenCredit.notes, `+${billNumber}: ${biyajNote}`]
              .filter(Boolean)
              .join(' | ');

            await updateDocument('customerLedger', existingOpenCredit.id, {
              description: mergedDescription,
              itemsSummary: mergedItemsSummary,
              principalAmount: mergedPrincipal,
              interestAmount: mergedInterest,
              amount: mergedAmount,
              balance: mergedBalance,
              dueDate,
              notes: mergedNotes,
              udhariBreakdown: mergedBreakdown,
              updatedAt: now,
            });

            setLedgerEntries((prev) =>
              prev.map((l) =>
                l.id === existingOpenCredit.id
                  ? {
                      ...l,
                      description: mergedDescription,
                      itemsSummary: mergedItemsSummary,
                      principalAmount: mergedPrincipal,
                      interestAmount: mergedInterest,
                      amount: mergedAmount,
                      balance: mergedBalance,
                      dueDate,
                      notes: mergedNotes,
                      udhariBreakdown: mergedBreakdown,
                    }
                  : l
              )
            );
          } else {
            const newLedgerId = await addDocument('customerLedger', {
              customerId,
              customerName: data.customerName,
              customerMobile: data.customerMobile,
              customerAddress: data.customerAddress || '',
              branchId: activeBranchId,
              type: 'credit',
              description: `Estimate #${billNumber}`,
              itemsSummary,
              principalAmount: balanceDue,
              interestRate: schedule.ratePct,
              interestAmount: schedule.interestAmount,
              repaymentType: udhariRepaymentType,
              durationMonths: udhariRepaymentType === 'fixed_date' ? undefined : schedule.monthsCount,
              emiAmount: schedule.emiAmount || undefined,
              amount: schedule.totalPayable,
              balance: schedule.totalPayable,
              referenceId: billId,
              referenceType: 'bill',
              billNumber,
              date: now,
              dueDate,
              finalDueDate: schedule.finalDueDate || dueDate,
              notes: biyajNote,
              udhariBreakdown: [newSubEntry],
              status: 'upcoming',
              createdAt: now,
              createdBy: user?.uid || '',
            });
            setLedgerEntries((prev) => [
              {
                id: newLedgerId,
                customerId,
                type: 'credit',
                billNumber,
                referenceId: billId,
                description: `Estimate #${billNumber}`,
                itemsSummary,
                principalAmount: balanceDue,
                interestRate: schedule.ratePct,
                interestAmount: schedule.interestAmount,
                repaymentType: udhariRepaymentType,
                durationMonths: udhariRepaymentType === 'fixed_date' ? undefined : schedule.monthsCount,
                emiAmount: schedule.emiAmount || undefined,
                amount: schedule.totalPayable,
                balance: schedule.totalPayable,
                date: now,
                dueDate,
                notes: biyajNote,
                udhariBreakdown: [newSubEntry],
                status: 'upcoming',
              },
              ...prev,
            ]);
          }
        }
      }

      setSavedBillNumber(billNumber);
      setIsFinalized(true);

      const newSavedBill: SavedBillRecord = {
        id: billId,
        billNumber,
        type: effectiveBillType,
        branchId: activeBranchId,
        customerId,
        customerName: data.customerName,
        customerMobile: data.customerMobile,
        customerAddress: data.customerAddress || '',
        items: data.items,
        subtotal: Math.round(billTotals.subtotal),
        hallmarkCharges: Number(billTotals.hallmarkCharges.toFixed(2)),
        cadCharges: Number(billTotals.cadCharges.toFixed(2)),
        totalDiscount: Math.round(billTotals.totalDiscount),
        billDiscount: Number(data.billDiscount) || 0,
        billDiscountType: data.billDiscountType,
        taxableValue: Math.round(billTotals.taxableValue),
        cgst: Number(billTotals.cgst.toFixed(2)),
        sgst: Number(billTotals.sgst.toFixed(2)),
        igst: Number(billTotals.igst.toFixed(2)),
        totalTax: Number(billTotals.totalTax.toFixed(2)),
        totalAmount: billTotalFinalRounded,
        paidAmount: paidForBill,
        balanceDue,
        payments: data.payments,
        ...(prevUdhariSnapshot > 0 ? { previousUdhari: prevUdhariSnapshot } : {}),
        ...(extraPaidForUdhari > 0 ? { puraniUdhariPaid: extraPaidForUdhari } : {}),
        status: 'finalized',
        notes: data.notes || '',
        terms: shopTerms,
        invoiceFooter: shopFooter,
        billTemplate: chosenTemplate,
        driveFileId: uploadResult.fileId || editingBill?.driveFileId || '',
        driveFileName: uploadResult.fileName || editingBill?.driveFileName || '',
        createdAt: editingBill?.createdAt || now,
      };
      if (editingBill) {
        setBillsList((prev) => prev.map((b) => (b.id === editingBill.id ? newSavedBill : b)));
        setEditingBill(null);
      } else {
        setBillsList((prev) => [newSavedBill, ...prev]);
      }

      const wasEditing = Boolean(editingBill);
      const billLabel = effectiveBillType === 'gst_invoice' ? 'GST Invoice' : 'Rough Estimate';

      closeTemplatePreview();
      setPendingFinalizeData(null);
      resetForm();
      setBillsTypeFilter('all');
      setBillsSearchQuery('');
      billsPagination.setCurrentPage(1);
      setActiveBillingTab('bills');

      if (wasEditing) {
        toast.success(`${billLabel} #${billNumber} updated!`);
      } else {
        toast.success(`${billLabel} #${billNumber} created!`);
      }
      if (!uploadResult.ok && uploadResult.error) {
        toast.error(`PDF upload failed: ${uploadResult.error}`);
      }
    } catch {
      toast.error('Failed to save bill');
    } finally {
      setFinalizingSubmit(false);
    }
  };

  const uploadBillPdfToArchive = async (
    payload: BillPdfPayload,
    billNumber: string,
    customerName: string
  ): Promise<{ ok: boolean; fileId?: string; fileName?: string; error?: string }> => {
    try {
      if (!firebaseUser) {
        return { ok: false, error: 'Sign in required before uploading' };
      }
      const idToken = await firebaseUser.getIdToken();
      const { fileName, base64 } = await getBillPDFBase64(payload);
      const uploadRes = await fetch('/api/bills/upload-drive', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          fileName,
          pdfBase64: base64,
          billNumber,
          customerName,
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
  };

  const persistBillArchiveMetadata = async (
    billId: string,
    fileId?: string,
    fileName?: string
  ) => {
    if (!fileId && !fileName) return;
    const patch = {
      driveFileId: fileId || '',
      driveFileName: fileName || '',
      updatedAt: new Date(),
    };
    await updateDocument('bills', billId, patch).catch(() => {});
    setBillsList((prev) =>
      prev.map((item) =>
        item.id === billId
          ? {
              ...item,
              driveFileId: patch.driveFileId || item.driveFileId,
              driveFileName: patch.driveFileName || item.driveFileName,
            }
          : item
      )
    );
    setViewingBill((prev) =>
      prev && prev.id === billId
        ? {
            ...prev,
            driveFileId: patch.driveFileId || prev.driveFileId,
            driveFileName: patch.driveFileName || prev.driveFileName,
          }
        : prev
    );
  };

  const handleUploadSavedBill = async (b: SavedBillRecord) => {
    if (uploadingBillId) return;
    setUploadingBillId(b.id);
    try {
      const result = await uploadBillPdfToArchive(
        buildSavedBillPdfPayload(b),
        b.billNumber,
        b.customerName
      );
      if (result.ok) {
        await persistBillArchiveMetadata(
          b.id,
          result.fileId || b.driveFileId,
          result.fileName || b.driveFileName
        );
        toast.success(`Uploaded ${b.billNumber}.pdf to archive!`);
      } else {
        toast.error(result.error || 'Failed to upload bill PDF');
      }
    } finally {
      setUploadingBillId(null);
    }
  };

  const buildSavedBillPdfPayload = (saved: SavedBillRecord): BillPdfPayload => {
    const cust = customers.find((c) => c.id === saved.customerId);
    const branch = branches.find((b) => b.id === saved.branchId);
    const bState = branch?.state || activeBranch?.state || '';
    const bStateCode = branch?.stateCode || activeBranch?.stateCode || '';
    const fullBranchAddr = [
      branch?.address || activeBranch?.address || shopInfo.address,
      branch?.city || activeBranch?.city,
      bState,
    ]
      .filter(Boolean)
      .join(', ');
    const savedItems = (saved.items || []).map((item) => {
      const calc = calculateItemTotals(item);
      const otherAmt = (item.otherCharges || []).reduce(
        (s, oc) => s + (Number(oc.amount) || 0),
        0
      );
      return {
        productCode: item.productCode,
        huid: item.huid,
        category: item.category || 'Item',
        metal: item.metal || '',
        purity: item.purity || '',
        grossWeight: Number(item.grossWeight) || 0,
        stoneWeight: Number(item.stoneWeight) || 0,
        netWeight: calc.netWeight,
        rate: Number(item.rate) || 0,
        metalValue: calc.metalValue,
        makingAmount: calc.makingAmount,
        makingCharges: item.makingCharges,
        makingType: item.makingType,
        otherChargesAmount: otherAmt,
        discountAmount: calc.discountAmount,
        taxableValue: calc.taxableValue,
        totalAmount: calc.totalAmount,
      };
    });
    return {
      billType: saved.type,
      template: saved.billTemplate || defaultBillTemplate,
      billNumber: saved.billNumber,
      dateStr: formatDate(saved.createdAt),
      statusLabel: saved.status === 'finalized' ? 'Finalized' : saved.status,
      shopName: shopInfo.name || branch?.name || activeBranch?.name || 'Sandeep Jewellers',
      shopTagline: shopInfo.tagline || undefined,
      branchName: branch?.name || activeBranch?.name || 'Sandeep Jewellers',
      branchAddress: fullBranchAddr || undefined,
      branchState: bState || undefined,
      branchStateCode: bStateCode || undefined,
      placeOfSupply: bState
        ? `${bState}${bStateCode ? ` (${bStateCode})` : ''}`
        : bStateCode || undefined,
      branchPhone: branch?.phone || activeBranch?.phone || shopInfo.phone || undefined,
      branchGstin: branch?.gstin || activeBranch?.gstin,
      bankDetails: shopInfo.bankDetails,
      customerName: saved.customerName || cust?.name || '-',
      customerMobile: saved.customerMobile || cust?.mobile || '-',
      customerAddress: getSavedBillCustomerAddress(saved) || undefined,
      customerPan: cust?.pan,
      customerGstin: cust?.gstin,
      items: savedItems,
      payments: [
        ...(saved.paidAmount > 0 ? [{ method: 'PAID', amount: saved.paidAmount }] : []),
        ...(saved.type === 'rough_estimate' && (saved.puraniUdhariPaid || 0) > 0
          ? [{ method: 'PURANI UDHARI PAID', amount: saved.puraniUdhariPaid || 0 }]
          : []),
      ],
      subtotal: saved.subtotal,
      hallmarkCharges: Number(saved.hallmarkCharges) || 0,
      cadCharges: Number(saved.cadCharges) || 0,
      totalDiscount: saved.totalDiscount,
      taxableValue: saved.taxableValue,
      cgst: saved.cgst,
      sgst: saved.sgst,
      igst: saved.igst,
      totalTax: saved.totalTax,
      totalAmount: saved.totalAmount,
      paidAmount: saved.paidAmount,
      balanceDue: saved.balanceDue,
      previousUdhari: saved.type === 'rough_estimate' ? saved.previousUdhari : undefined,
      puraniUdhariPaid: saved.type === 'rough_estimate' ? saved.puraniUdhariPaid : undefined,
      notes: saved.notes,
      terms: (saved.terms || shopTerms || '').trim() || undefined,
      invoiceFooter: (saved.invoiceFooter || shopFooter || '').trim() || undefined,
    };
  };

  const triggerBlobDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const getExpectedArchiveFileName = (saved: SavedBillRecord) => {
    if (saved.driveFileName) return saved.driveFileName;
    const prefix = saved.type === 'gst_invoice' ? 'GST-Invoice' : 'Rough-Estimate';
    return `${prefix}-${saved.billNumber}.pdf`.replace(/[<>:"/\\|?*]+/g, '-');
  };

  const fetchArchivedBillBlob = async (
    saved: SavedBillRecord
  ): Promise<
    { ok: true; blob: Blob; fileName: string } | { ok: false; status: number; error: string }
  > => {
    try {
      if (!firebaseUser) {
        return { ok: false, status: 401, error: 'Sign in required before downloading' };
      }
      const idToken = await firebaseUser.getIdToken();
      const expectedFileName = getExpectedArchiveFileName(saved);
      const res = await fetch('/api/bills/download-drive', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          fileId: saved.driveFileId || '',
          fileName: expectedFileName,
          billNumber: saved.billNumber,
        }),
      });

      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
        return { ok: false, status: res.status, error: errJson?.error || `HTTP ${res.status}` };
      }

      const blob = await res.blob();
      const serverName = res.headers.get('X-Archive-File-Name') || expectedFileName;
      return { ok: true, blob, fileName: serverName };
    } catch {
      return { ok: false, status: 0, error: 'Network error downloading PDF' };
    }
  };

  // Fetch stored PDF from cloud archive; if an older bill isn't archived yet (404), upload it first then download from archive
  const ensureAndFetchArchivedBillBlob = async (
    saved: SavedBillRecord
  ): Promise<{ ok: true; blob: Blob; fileName: string } | { ok: false; error: string }> => {
    const firstTry = await fetchArchivedBillBlob(saved);
    if (firstTry.ok || firstTry.status !== 404) {
      return firstTry;
    }

    const uploadRes = await uploadBillPdfToArchive(
      buildSavedBillPdfPayload(saved),
      saved.billNumber,
      saved.customerName
    );
    if (!uploadRes.ok) {
      return { ok: false, error: uploadRes.error || firstTry.error };
    }

    await persistBillArchiveMetadata(saved.id, uploadRes.fileId, uploadRes.fileName);
    return fetchArchivedBillBlob({
      ...saved,
      driveFileId: uploadRes.fileId || saved.driveFileId,
      driveFileName: uploadRes.fileName || saved.driveFileName,
    });
  };

  const handleDownloadSavedBill = async (saved: SavedBillRecord) => {
    if (downloadingBillId) return;
    setDownloadingBillId(saved.id);
    try {
      const result = await ensureAndFetchArchivedBillBlob(saved);
      if (!result.ok) {
        toast.error(result.error || 'Failed to download bill PDF from archive');
        return;
      }
      triggerBlobDownload(result.blob, result.fileName);
      toast.success(`Downloaded ${result.fileName}`);
    } finally {
      setDownloadingBillId(null);
    }
  };

  const printSavedBill = async (saved: SavedBillRecord) => {
    if (printingBillId) return;
    setPrintingBillId(saved.id);
    try {
      const result = await fetchArchivedBillBlob(saved);
      if (!result.ok) {
        toast.error(result.error || 'Bill PDF not found in archive. Click Upload PDF first.');
        return;
      }

      const pdfUrl = URL.createObjectURL(result.blob);
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.style.visibility = 'hidden';

      const cleanup = () => {
        iframe.remove();
        URL.revokeObjectURL(pdfUrl);
      };

      iframe.onload = () => {
        setTimeout(() => {
          try {
            const win = iframe.contentWindow;
            if (!win) {
              window.open(pdfUrl, '_blank');
              setTimeout(() => cleanup(), 60000);
              return;
            }
            win.addEventListener('afterprint', () => setTimeout(cleanup, 500), { once: true });
            win.focus();
            win.print();
            setTimeout(cleanup, 60000);
          } catch {
            window.open(pdfUrl, '_blank');
            setTimeout(cleanup, 60000);
          }
        }, 250);
      };

      iframe.src = pdfUrl;
      document.body.appendChild(iframe);
    } finally {
      setPrintingBillId(null);
    }
  };

  const shareSavedBillWhatsApp = async (saved: SavedBillRecord) => {
    if (sharingBillId) return;
    setSharingBillId(saved.id);
    try {
      const branch = branches.find((b) => b.id === saved.branchId);
      const shopName = branch?.name || activeBranch?.name || 'Sandeep Jewellers';
      const billLabel = saved.type === 'gst_invoice' ? 'GST Tax Invoice' : 'Rough Estimate';
      const itemLines = (saved.items || [])
        .map((it, idx) => {
          const calc = calculateItemTotals(it);
          return `${idx + 1}. ${it.category || 'Item'} (${[it.metal, it.purity].filter(Boolean).join(' ') || '-'}) • Net ${formatWeight(calc.netWeight)} • ${formatCurrency(calc.totalAmount)}`;
        })
        .join('\n');

      const paymentSummary =
        saved.balanceDue > 0
          ? `Amount Received: ${formatCurrency(saved.paidAmount)}\nRemaining Amount: ${formatCurrency(saved.balanceDue)} (${saved.paidAmount > 0 ? 'Partially Paid' : 'Balance Due'})`
          : `Amount Received: ${formatCurrency(saved.paidAmount)} (Paid in Full)`;

      const message = [
        `Namaste ${saved.customerName || 'Customer'},`,
        `Thank you for shopping with *${shopName}*!`,
        '',
        `*${billLabel}*`,
        `Bill No: *${saved.billNumber}*`,
        `Date: ${formatDate(saved.createdAt)}`,
        ...(itemLines ? ['', '*Items:*', itemLines] : []),
        '',
        `*Grand Total: ${formatCurrency(saved.totalAmount)}*`,
        paymentSummary,
        '',
        `For any queries, please reply to this message.`,
        `Regards, ${shopName}`,
      ].join('\n');

      // Retrieve the stored PDF from archive (uploading first if missing on an older bill)
      let pdfBlob: Blob;
      let pdfFileName: string;
      const archiveRes = await ensureAndFetchArchivedBillBlob(saved);
      if (archiveRes.ok) {
        pdfBlob = archiveRes.blob;
        pdfFileName = archiveRes.fileName;
      } else {
        const localFallback = await getBillPDFBlob(buildSavedBillPdfPayload(saved));
        pdfBlob = localFallback.blob;
        pdfFileName = localFallback.fileName;
      }

      const pdfFile = new File([pdfBlob], pdfFileName, { type: 'application/pdf' });
      const nav = typeof navigator !== 'undefined' ? navigator : null;
      if (nav && typeof nav.canShare === 'function' && nav.canShare({ files: [pdfFile] })) {
        try {
          await nav.share({
            files: [pdfFile],
            title: `${billLabel} ${saved.billNumber}`,
            text: message,
          });
          toast.success(`Shared ${pdfFileName}`);
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
          // Fall through to desktop flow if native share fails
        }
      }

      // Desktop fallback: download archived PDF so user can drop/attach it directly into the opened WhatsApp chat
      triggerBlobDownload(pdfBlob, pdfFileName);
      if (nav?.clipboard?.writeText) {
        await nav.clipboard.writeText(message).catch(() => {});
      }

      const digits = (saved.customerMobile || '').replace(/\D/g, '');
      const phone = digits.length === 10 ? `91${digits}` : digits;
      const url = phone
        ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
        : `https://wa.me/?text=${encodeURIComponent(message)}`;
      window.open(url, '_blank');
      toast.success(`PDF downloaded (${pdfFileName}) — attach it in the WhatsApp chat!`);
    } finally {
      setSharingBillId(null);
    }
  };

  const buildCurrentBillPdfPayload = (
    billNumberOverride?: string,
    forceFinalized?: boolean,
    templateOverride?: BillPdfTemplate
  ): BillPdfPayload => {
    const bState = activeBranch?.state || '';
    const bStateCode = activeBranch?.stateCode || '';
    const fullBranchAddr = [
      activeBranch?.address || shopInfo.address,
      activeBranch?.city,
      bState,
    ]
      .filter(Boolean)
      .join(', ');
    const pdfItems = items.map((item) => {
      const calc = calculateItemTotals(item);
      const otherAmt = (item.otherCharges || []).reduce(
        (s, oc) => s + (Number(oc.amount) || 0),
        0
      );
      return {
        productCode: item.productCode,
        huid: item.huid,
        category: item.category || 'Item',
        metal: item.metal || '',
        purity: item.purity || '',
        grossWeight: Number(item.grossWeight) || 0,
        stoneWeight: Number(item.stoneWeight) || 0,
        netWeight: calc.netWeight,
        rate: Number(item.rate) || 0,
        metalValue: calc.metalValue,
        makingAmount: calc.makingAmount,
        makingCharges: item.makingCharges,
        makingType: item.makingType,
        otherChargesAmount: otherAmt,
        discountAmount: calc.discountAmount,
        taxableValue: calc.taxableValue,
        totalAmount: calc.totalAmount,
      };
    });

    const pdfPayments = payments
      .filter((p) => p.method !== 'credit')
      .map((p) => ({
        method: p.method,
        amount: Number(p.amount) || 0,
        reference: p.reference,
      }));

    const udhariSummaryText =
      !isGstBill && totals.balanceDue > 0
        ? udhariRepaymentType === 'monthly_emi'
          ? `Balance Rs. ${Math.round(totals.balanceDue).toLocaleString('en-IN')} | Biyaj ${udhariPreview.ratePct}%/mo | EMI Rs. ${udhariPreview.emiAmount.toLocaleString('en-IN')} x ${udhariPreview.monthsCount} mos (Payable Rs. ${udhariPreview.totalPayable.toLocaleString('en-IN')})`
          : `Balance Rs. ${Math.round(totals.balanceDue).toLocaleString('en-IN')} | Biyaj ${udhariPreview.ratePct}% | Due ${udhariFixedDate || '30 days'} (Payable Rs. ${udhariPreview.totalPayable.toLocaleString('en-IN')})`
        : undefined;

    return {
      billType,
      template: templateOverride || billTemplate,
      billNumber: billNumberOverride || savedBillNumber || undefined,
      dateStr: new Date().toLocaleDateString('en-IN'),
      statusLabel: forceFinalized || isFinalized ? 'Finalized' : 'Draft',
      shopName: shopInfo.name || activeBranch?.name || 'Sandeep Jewellers',
      shopTagline: shopInfo.tagline || undefined,
      branchName: activeBranch?.name || 'Sandeep Jewellers',
      branchAddress: fullBranchAddr || undefined,
      branchState: bState || undefined,
      branchStateCode: bStateCode || undefined,
      placeOfSupply: bState
        ? `${bState}${bStateCode ? ` (${bStateCode})` : ''}`
        : bStateCode || undefined,
      branchPhone: activeBranch?.phone || shopInfo.phone || undefined,
      branchGstin: activeBranch?.gstin,
      bankDetails: shopInfo.bankDetails,
      customerName: customerNameVal,
      customerMobile: customerMobileVal,
      customerAddress: customerAddressVal,
      customerPan: customerPanVal,
      customerGstin: customerGstinVal,
      items: pdfItems,
      payments: pdfPayments,
      subtotal: totals.subtotal,
      hallmarkCharges: totals.hallmarkCharges,
      cadCharges: totals.cadCharges,
      totalDiscount: totals.totalDiscount,
      taxableValue: totals.taxableValue,
      cgst: totals.cgst,
      sgst: totals.sgst,
      igst: totals.igst,
      totalTax: totals.totalTax,
      totalAmount: totals.totalAmount,
      paidAmount: totals.paidAmount,
      balanceDue: totals.balanceDue,
      previousUdhari: !isGstBill && updatedPuraniUdhari > 0 ? updatedPuraniUdhari : undefined,
      puraniUdhariPaid: !isGstBill && extraPaidTowardsUdhari > 0 ? extraPaidTowardsUdhari : undefined,
      udhariSummary: udhariSummaryText,
      notes: billNotesVal,
      terms: shopTerms || undefined,
      invoiceFooter: shopFooter || undefined,
    };
  };

  const resetForm = () => {
    reset({
      billType,
      customerId: '',
      customerName: '',
      customerMobile: '',
      customerAddress: '',
      customerPan: '',
      customerGstin: '',
      items: [{
        productCode: '',
        productId: '',
        category: '',
        metal: '',
        purity: '',
        grossWeight: 0,
        stoneWeight: 0,
        netWeight: 0,
        rate: 0,
        makingCharges: 0,
        makingType: 'fixed',
        otherCharges: [],
        discount: 0,
        discountType: 'fixed',
        huid: '',
        description: '',
        productImage: undefined,
      }],
      payments: [],
      hallmarkCharges: 0,
      cadCharges: 0,
      billDiscount: 0,
      billDiscountType: 'fixed',
      notes: '',
    });
    setSelectedCustomer(null);
    setEditingBill(null);
    setBillTemplate(defaultBillTemplate);
    setIsFinalized(false);
    setSavedBillNumber('');
    setCustomerQuery('');
    setProductQuery('');
    setUdhariInterestRate(0);
    setUdhariRepaymentType('fixed_date');
    setUdhariMonths(3);
    setUdhariFixedDate(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
  };

  const handleStartEditRoughBill = (bill: SavedBillRecord) => {
    if (bill.type !== 'rough_estimate') {
      toast.error('Only Rough Bills (Rough Estimates) can be edited');
      return;
    }

    const cust =
      customers.find((c) => c.id === bill.customerId) ||
      (bill.customerMobile
        ? customers.find((c) => c.mobile.trim() === bill.customerMobile.trim())
        : undefined);

    const restoredItems: BillItemFormData[] =
      bill.items && bill.items.length > 0
        ? bill.items.map((it) => ({
            productCode: it.productCode || '',
            productId: it.productId || '',
            category: it.category || '',
            metal: it.metal || '',
            purity: it.purity || '',
            grossWeight: Number(it.grossWeight) || 0,
            stoneWeight: Number(it.stoneWeight) || 0,
            netWeight: Number(it.netWeight) || 0,
            rate: Number(it.rate) || 0,
            makingCharges: Number(it.makingCharges) || 0,
            makingType: it.makingType || 'fixed',
            otherCharges: it.otherCharges || [],
            discount: Number(it.discount) || 0,
            discountType: it.discountType || 'fixed',
            huid: it.huid || '',
            description: it.description || '',
            ...(it.productImage ? { productImage: it.productImage } : {}),
          }))
        : [
            {
              productCode: '',
              category: '',
              metal: '',
              purity: '',
              grossWeight: 0,
              stoneWeight: 0,
              netWeight: 0,
              rate: 0,
              makingCharges: 0,
              makingType: 'fixed',
              otherCharges: [],
              discount: 0,
              discountType: 'fixed',
            },
          ];

    const itemDiscSum = restoredItems.reduce((sum, it) => {
      const gross = Math.max(0, Number(it.grossWeight) || 0);
      const stone = Math.max(0, Number(it.stoneWeight) || 0);
      const net = Math.max(0, gross - stone);
      const metalVal = net * (Number(it.rate) || 0);
      const makingAmt =
        it.makingType === 'percentage'
          ? (metalVal * (Number(it.makingCharges) || 0)) / 100
          : it.makingType === 'per_gram'
          ? net * (Number(it.makingCharges) || 0)
          : Number(it.makingCharges) || 0;
      const otherAmt = (it.otherCharges || []).reduce((s, c) => s + (Number(c.amount) || 0), 0);
      const sub = metalVal + makingAmt + otherAmt;
      const disc =
        it.discountType === 'percentage'
          ? (sub * Math.min(MAX_DISCOUNT_PERCENT, Math.max(0, Number(it.discount) || 0))) / 100
          : Number(it.discount) || 0;
      return sum + disc;
    }, 0);

    const restoredBillDiscount =
      bill.billDiscount !== undefined
        ? Number(bill.billDiscount) || 0
        : Math.max(0, Math.round((Number(bill.totalDiscount) || 0) - itemDiscSum));
    const restoredBillDiscountType: 'fixed' | 'percentage' =
      bill.billDiscountType === 'percentage' ? 'percentage' : 'fixed';

    const restoredPayments: PaymentFormData[] =
      bill.payments && bill.payments.length > 0
        ? bill.payments.map((p) => ({
            method: p.method || 'cash',
            amount: Number(p.amount) || 0,
            reference: p.reference || '',
            notes: p.notes || '',
          }))
        : (Number(bill.paidAmount) || 0) > 0
        ? [{ method: 'cash', amount: Number(bill.paidAmount) || 0, reference: '', notes: '' }]
        : [];

    const matchedCredit = ledgerEntries.find(
      (l) =>
        l.type === 'credit' &&
        (l.referenceId === bill.id ||
          (bill.billNumber && l.billNumber === bill.billNumber) ||
          (l.udhariBreakdown || []).some(
            (sub) => sub.billId === bill.id || (bill.billNumber && sub.billNumber === bill.billNumber)
          ))
    );
    const matchedSub = matchedCredit?.udhariBreakdown?.find(
      (sub) => sub.billId === bill.id || (bill.billNumber && sub.billNumber === bill.billNumber)
    );

    setBillType('rough_estimate');
    setBillTemplate(bill.billTemplate || defaultBillTemplate);
    setEditingBill(bill);
    setSelectedCustomer(cust || null);
    setIsFinalized(false);
    setSavedBillNumber('');
    setViewingBill(null);
    setActiveBillingTab('create');

    reset({
      billType: 'rough_estimate',
      customerId: bill.customerId || cust?.id || '',
      customerName: bill.customerName || cust?.name || '',
      customerMobile: bill.customerMobile || cust?.mobile || '',
      customerAddress: getSavedBillCustomerAddress(bill),
      customerPan: cust?.pan || '',
      customerGstin: cust?.gstin || '',
      items: restoredItems,
      payments: restoredPayments,
      hallmarkCharges: Number(bill.hallmarkCharges) || 0,
      cadCharges: Number(bill.cadCharges) || 0,
      billDiscount: restoredBillDiscount,
      billDiscountType: restoredBillDiscountType,
      notes: bill.notes || '',
    });

    setUdhariInterestRate(Number(matchedSub?.interestRate ?? matchedCredit?.interestRate) || 0);
    const repType = matchedSub?.repaymentType ?? matchedCredit?.repaymentType;
    setUdhariRepaymentType(repType === 'monthly_emi' ? 'monthly_emi' : 'fixed_date');
    setUdhariMonths(Number(matchedSub?.durationMonths ?? matchedCredit?.durationMonths) || 3);
    const dueVal = matchedSub?.dueDate ?? matchedCredit?.dueDate;
    if (dueVal) {
      const d = new Date(dueVal);
      if (!Number.isNaN(d.getTime())) {
        setUdhariFixedDate(d.toISOString().split('T')[0]);
      }
    }
    toast.success(`Editing Rough Estimate #${bill.billNumber}`);
  };

  return (
    <MainLayout pageLoading={loading} loadingLabel="Billing">
      <div className="space-y-6">
        {/* Header & Page Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-heading font-semibold text-[var(--color-charcoal)]">
              {activeBillingTab === 'bills'
                ? 'All Bills'
                : editingBill
                ? `Edit Rough Estimate #${editingBill.billNumber}`
                : billType === 'gst_invoice'
                ? 'GST Tax Invoice'
                : 'Rough Estimate'}
            </h1>
            <p className="text-[var(--color-charcoal-light)] mt-1">
              {activeBillingTab === 'bills'
                ? 'View all finalized bills, customer amounts, and download PDFs'
                : editingBill
                ? 'Editing an existing Rough Estimate (GST Invoices cannot be edited)'
                : billType === 'gst_invoice'
                ? 'Create official GST tax invoice'
                : 'Create non-GST rough estimate'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
            {activeBillingTab === 'create' && editingBill && (
              <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg text-xs font-medium text-amber-900">
                <span>Editing #{editingBill.billNumber}</span>
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-[var(--color-error)] hover:underline font-semibold"
                >
                  Cancel Edit
                </button>
              </div>
            )}
            {activeBillingTab === 'create' && (
              <div className="flex flex-wrap items-center gap-2">
                {!editingBill && (
                  <div className="inline-flex flex-wrap items-center gap-1 bg-white p-1 rounded-xl border border-[var(--color-border)] shadow-2xs">
                    <label
                      className={cn(
                        'flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-semibold cursor-pointer transition-all',
                        billType === 'gst_invoice'
                          ? 'bg-[var(--color-sunshine)] text-[var(--color-graphite-deep)] shadow-2xs'
                          : 'text-[var(--color-charcoal-light)] hover:text-[var(--color-graphite)]'
                      )}
                    >
                      <input
                        type="radio"
                        value="gst_invoice"
                        checked={billType === 'gst_invoice'}
                        onChange={() => {
                          setBillType('gst_invoice');
                          setValue('billType', 'gst_invoice');
                          payments.forEach((p, idx) => {
                            if (p.method === 'credit') {
                              setValue(`payments.${idx}.method`, 'cash');
                            }
                          });
                        }}
                        className="sr-only"
                      />
                      GST Invoice
                    </label>
                    <label
                      className={cn(
                        'flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-semibold cursor-pointer transition-all',
                        billType === 'rough_estimate'
                          ? 'bg-[var(--color-sunshine)] text-[var(--color-graphite-deep)] shadow-2xs'
                          : 'text-[var(--color-charcoal-light)] hover:text-[var(--color-graphite)]'
                      )}
                    >
                      <input
                        type="radio"
                        value="rough_estimate"
                        checked={billType === 'rough_estimate'}
                        onChange={() => { setBillType('rough_estimate'); setValue('billType', 'rough_estimate'); }}
                        className="sr-only"
                      />
                      Rough Estimate
                    </label>
                  </div>
                )}

                <div className="inline-flex items-center gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-[var(--color-border)]">
                  <span className="text-xs font-medium text-[var(--color-charcoal-light)] whitespace-nowrap">
                    Bill Template:
                  </span>
                  <select
                    value={billTemplate}
                    onChange={(e) => setBillTemplate(e.target.value as BillPdfTemplate)}
                    className="text-sm font-medium text-[var(--color-charcoal)] bg-transparent focus:outline-none cursor-pointer"
                    aria-label="Select Bill PDF Template"
                  >
                    <option value="midnight_navy">Midnight Navy</option>
                    <option value="royal_maroon">Royal Maroon</option>
                  </select>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Billing Tabs */}
        <div className="border-b border-[var(--color-border)] bg-white rounded-t-xl px-4">
          <nav className="flex gap-2 overflow-x-auto overflow-y-hidden" role="tablist">
            <button
              type="button"
              onClick={() => setActiveBillingTab('create')}
              className={cn(
                'flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-all whitespace-nowrap',
                activeBillingTab === 'create'
                  ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
                  : 'border-transparent text-[var(--color-charcoal-light)] hover:text-[var(--color-charcoal)]'
              )}
            >
              <Receipt className="w-4 h-4" />
              Create Bill
            </button>
            <button
              type="button"
              onClick={() => setActiveBillingTab('bills')}
              className={cn(
                'flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-all whitespace-nowrap',
                activeBillingTab === 'bills'
                  ? 'border-[var(--color-primary)] text-[var(--color-primary)]'
                  : 'border-transparent text-[var(--color-charcoal-light)] hover:text-[var(--color-charcoal)]'
              )}
            >
              <FileText className="w-4 h-4" />
              Bills ({billsList.length})
            </button>
          </nav>
        </div>

        {activeBillingTab === 'bills' ? (
          <div className="space-y-4">
            <div className="card p-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-charcoal-light)] pointer-events-none" />
                  <input
                    type="search"
                    value={billsSearchQuery}
                    onChange={(e) => {
                      setBillsSearchQuery(e.target.value);
                      billsPagination.setCurrentPage(1);
                    }}
                    placeholder="Search by bill #, customer name, or mobile..."
                    className="input pl-10"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={billsTypeFilter}
                    onChange={(e) => {
                      setBillsTypeFilter(e.target.value as 'all' | 'gst_invoice' | 'rough_estimate');
                      billsPagination.setCurrentPage(1);
                    }}
                    className="input w-full sm:w-auto"
                  >
                    <option value="all">All Bill Types</option>
                    <option value="gst_invoice">GST Invoice</option>
                    <option value="rough_estimate">Rough Estimate</option>
                  </select>
                  <button
                    type="button"
                    onClick={async () => {
                      const rows = filteredSavedBills.map((b) => ({
                        'Bill #': b.billNumber,
                        Date: formatDate(b.createdAt),
                        Type: b.type === 'gst_invoice' ? 'GST Invoice' : 'Rough Estimate',
                        'Customer Name': b.customerName,
                        Mobile: b.customerMobile,
                        Address: getSavedBillCustomerAddress(b),
                        Items: (b.items || []).length,
                        'Hallmark Charges': Number(b.hallmarkCharges) || 0,
                        'CAD Charges': Number(b.cadCharges) || 0,
                        'Total Amount': b.totalAmount,
                        'Amount Received': b.paidAmount,
                        'Remaining Amount': b.balanceDue,
                        'Payment Status': b.balanceDue > 0 ? (b.paidAmount > 0 ? 'Partially Paid' : 'Unpaid') : 'Paid',
                        Status: b.status,
                      }));
                      const ok = await exportToExcel(
                        rows,
                        `bills-${new Date().toISOString().split('T')[0]}.xlsx`,
                        'Bills'
                      );
                      if (ok) toast.success('Bills exported to Excel!');
                      else toast.error('No bills to export');
                    }}
                    className="btn-secondary w-full sm:w-auto"
                  >
                    <Download className="w-4 h-4" />
                    Export Excel
                  </button>
                </div>
              </div>
            </div>

            <div className="card p-0 overflow-hidden">
              {filteredSavedBills.length === 0 ? (
                <div className="p-12 text-center space-y-3">
                  <FileText className="w-10 h-10 mx-auto text-[var(--color-antique-gold)] opacity-70" />
                  <p className="font-medium text-[var(--color-charcoal)]">No bills found</p>
                  <p className="text-sm text-[var(--color-charcoal-light)]">
                    Finalized bills and estimates will appear here with customer details and amounts.
                  </p>
                </div>
              ) : (
                <>
                  <div className="table-container border-0">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Bill #</th>
                          <th>Date</th>
                          <th>Customer Name</th>
                          <th>Type</th>
                          <th className="text-center">Items</th>
                          <th className="text-right">Total Amount</th>
                          <th className="text-right">Amount Received</th>
                          <th className="text-right">Remaining Amount</th>
                          <th>Status</th>
                          <th className="text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {billsPagination.paginatedItems.map((b) => (
                          <tr key={b.id}>
                            <td className="font-mono font-semibold text-[var(--color-antique-gold)]">
                              {b.billNumber}
                            </td>
                            <td className="text-sm">{formatDate(b.createdAt)}</td>
                            <td>
                              <div className="font-medium text-[var(--color-charcoal)]">{b.customerName}</div>
                              <div className="text-xs text-[var(--color-charcoal-light)]">{b.customerMobile}</div>
                              {getSavedBillCustomerAddress(b) && (
                                <div className="text-xs text-[var(--color-charcoal-light)] max-w-[220px] break-words">
                                  {getSavedBillCustomerAddress(b)}
                                </div>
                              )}
                            </td>
                            <td>
                              <span className={cn('badge', b.type === 'gst_invoice' ? 'badge-primary' : 'badge-neutral')}>
                                {b.type === 'gst_invoice' ? 'GST Invoice' : 'Rough Estimate'}
                              </span>
                            </td>
                            <td className="text-center">{(b.items || []).length}</td>
                            <td className="text-right font-semibold text-[var(--color-charcoal)] tabular-nums">
                              {formatCurrency(b.totalAmount)}
                            </td>
                            <td className="text-right text-[var(--color-success)] font-medium tabular-nums">
                              {formatCurrency(b.paidAmount)}
                            </td>
                            <td
                              className={cn(
                                'text-right font-semibold tabular-nums',
                                b.balanceDue > 0 ? 'text-[var(--color-error)]' : 'text-[var(--color-success)]'
                              )}
                            >
                              {formatCurrency(b.balanceDue)}
                            </td>
                            <td>
                              {b.balanceDue > 0 ? (
                                <span className="badge badge-warning">
                                  {b.paidAmount > 0 ? 'Partially Paid' : 'Unpaid'}
                                </span>
                              ) : (
                                <span className="badge badge-success capitalize">Paid</span>
                              )}
                            </td>
                            <td>
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => setViewingBill(b)}
                                  className="btn-ghost p-1.5"
                                  title="View Bill Details"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                                {b.type === 'rough_estimate' && (
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditRoughBill(b)}
                                    className="btn-ghost p-1.5 text-[var(--color-primary)]"
                                    title="Edit Rough Estimate"
                                  >
                                    <Edit className="w-4 h-4" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={uploadingBillId === b.id}
                                  onClick={() => handleUploadSavedBill(b)}
                                  className="btn-ghost p-1.5 text-[var(--color-info)]"
                                  title="Upload PDF"
                                >
                                  {uploadingBillId === b.id ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <UploadCloud className="w-4 h-4" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={downloadingBillId === b.id}
                                  onClick={() => handleDownloadSavedBill(b)}
                                  className="btn-ghost p-1.5 text-[var(--color-antique-gold)]"
                                  title="Download PDF"
                                >
                                  {downloadingBillId === b.id ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Download className="w-4 h-4" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={printingBillId === b.id}
                                  onClick={() => printSavedBill(b)}
                                  className="btn-ghost p-1.5 text-[var(--color-charcoal)]"
                                  title="Print Bill"
                                >
                                  {printingBillId === b.id ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Printer className="w-4 h-4" />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={sharingBillId === b.id}
                                  onClick={() => shareSavedBillWhatsApp(b)}
                                  className="btn-ghost p-1.5 text-[var(--color-success)]"
                                  title="Share on WhatsApp"
                                >
                                  {sharingBillId === b.id ? (
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                  ) : (
                                    <Share2 className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <Pagination
                    currentPage={billsPagination.currentPage}
                    totalItems={billsPagination.totalItems}
                    pageSize={billsPagination.pageSize}
                    onPageChange={billsPagination.setCurrentPage}
                    onPageSizeChange={billsPagination.setPageSize}
                    itemLabel="bills"
                  />
                </>
              )}
            </div>
          </div>
        ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">

        {/* Customer Section */}
        <div className="card">
          <div className="card-header flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">Customer Details</h2>
            <button
              type="button"
              onClick={handleOpenNewCustomerModal}
              className="btn-secondary text-sm"
            >
              <UserPlus className="w-4 h-4" />
              New Customer
            </button>
          </div>
          <div className="card-body">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="md:col-span-2 min-w-0">
                <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Customer Name *</label>
                <div className="flex gap-2">
                  <input
                    {...register('customerName')}
                    className={cn('input flex-1 min-w-0', errors.customerName && 'input-error')}
                    placeholder="Enter customer name"
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleFindCustomer();
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={handleFindCustomer}
                    className="btn-secondary flex-shrink-0"
                    title="Find customer by name or mobile"
                  >
                    <Search className="w-4 h-4" />
                    <span className="hidden sm:inline">Find</span>
                  </button>
                </div>
                {errors.customerName && <p className="text-sm text-[var(--color-error)] mt-1">{errors.customerName.message}</p>}
              </div>
              <div className="min-w-0">
                <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Mobile *</label>
                <input
                  {...register('customerMobile')}
                  className={cn('input', errors.customerMobile && 'input-error')}
                  placeholder="9876543210"
                  onBlur={(e) => handleCustomerSearch(e.target.value)}
                />
                {errors.customerMobile && <p className="text-sm text-[var(--color-error)] mt-1">{errors.customerMobile.message}</p>}
              </div>
              <div className="min-w-0">
                <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">PAN</label>
                <input {...register('customerPan')} className="input" placeholder="ABCDE1234F" />
              </div>
            </div>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className={cn('min-w-0', isGstBill ? 'md:col-span-2' : 'md:col-span-3')}>
                <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Address</label>
                <textarea {...register('customerAddress')} className="input" rows={2} placeholder="Full address" />
              </div>
              {isGstBill && (
                <div className="min-w-0">
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">GSTIN</label>
                  <input {...register('customerGstin')} className="input" placeholder="27ABCDE1234F1Z5" />
                </div>
              )}
            </div>
            {!isGstBill && puraniUdhari.total > 0 && (
              <div className="mt-4 rounded-lg bg-amber-50/90 border border-amber-200 overflow-hidden">
                <div className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-amber-200/80">
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-amber-900 flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                      Purani Udhari Exists: {formatCurrency(puraniUdhari.total)}
                      {extraPaidTowardsUdhari > 0 && (
                        <span className="ml-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-green-100 text-green-800">
                          -{formatCurrency(extraPaidTowardsUdhari)} Paid → Bal. {formatCurrency(updatedPuraniUdhari)}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-amber-800">
                      Paying above the current bill total automatically adjusts Purani Udhari (oldest first).
                    </p>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <p className="text-xs text-amber-800">Total Payable (With Purani Udhari)</p>
                    <p className="text-base font-bold text-[var(--color-error)] tabular-nums">
                      {formatCurrency(Math.max(0, Math.round(totals.balanceDue)) + updatedPuraniUdhari)}
                    </p>
                  </div>
                </div>

                {puraniUdhariDisplayRows.length > 0 && (
                  <div className="overflow-x-auto bg-white/80">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-amber-100/70 text-amber-950 border-b border-amber-200">
                          <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">Date Taken</th>
                          <th className="text-left px-3 py-2 font-semibold whitespace-nowrap">Bill / Ref #</th>
                          <th className="text-left px-3 py-2 font-semibold">Regarding (Items / Purpose)</th>
                          <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">Purani Udhari</th>
                          {extraPaidTowardsUdhari > 0 && (
                            <>
                              <th className="text-right px-3 py-2 font-semibold whitespace-nowrap text-green-800">
                                Extra Paid Now
                              </th>
                              <th className="text-right px-3 py-2 font-semibold whitespace-nowrap">
                                Updated Bal.
                              </th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-amber-100">
                        {puraniUdhariDisplayRows.map((row) => (
                          <tr key={row.key} className="hover:bg-amber-50/50">
                            <td className="px-3 py-2 whitespace-nowrap text-[var(--color-charcoal-light)]">
                              {formatDate(row.date)}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap font-mono font-semibold text-[var(--color-antique-gold)]">
                              {row.billNumber}
                            </td>
                            <td className="px-3 py-2 text-[var(--color-charcoal)]">{row.regarding}</td>
                            <td className="px-3 py-2 text-right font-semibold text-amber-900 tabular-nums whitespace-nowrap">
                              {formatCurrency(row.remaining)}
                            </td>
                            {extraPaidTowardsUdhari > 0 && (
                              <>
                                <td className="px-3 py-2 text-right font-semibold text-[var(--color-success)] tabular-nums whitespace-nowrap">
                                  {row.appliedNow > 0 ? `-${formatCurrency(row.appliedNow)}` : '₹0'}
                                </td>
                                <td className="px-3 py-2 text-right font-bold tabular-nums whitespace-nowrap">
                                  {row.updatedRemaining > 0 ? (
                                    <span className="text-[var(--color-error)]">
                                      {formatCurrency(row.updatedRemaining)}
                                    </span>
                                  ) : (
                                    <span className="text-[var(--color-success)]">Cleared</span>
                                  )}
                                </td>
                              </>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Items Section */}
        <div className="card">
          <div className="card-header flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">Items ({itemFields.length})</h2>
            <button
              type="button"
              onClick={() => appendItem({
                productCode: '',
                category: '',
                metal: '',
                purity: '',
                grossWeight: 0,
                stoneWeight: 0,
                netWeight: 0,
                rate: 0,
                makingCharges: 0,
                makingType: 'fixed',
                otherCharges: [],
                discount: 0,
                discountType: 'fixed',
              })}
              className="btn-primary text-sm"
            >
              <Plus className="w-4 h-4" />
              Add Item
            </button>
          </div>
          <div className="card-body p-0">
            {/* Responsive Card Layout for Mobile, Tablet & Laptop (< xl) */}
            <div className="xl:hidden divide-y divide-[var(--color-border)]">
              {itemFields.map((field, index) => {
                const item = items[index];
                const itemTotals = item ? calculateItemTotals(item) : null;
                return (
                  <div key={field.id} className="p-4 space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="badge-primary">Item #{index + 1}</span>
                        <ProductPhotoThumb
                          image={resolveBillItemPhoto(item)}
                          alt={item?.productCode || item?.category || `Item ${index + 1}`}
                          size="xs"
                          showEmptyPlaceholder={false}
                        />
                      </div>
                      <div className="flex items-center gap-3">
                        {itemTotals && (
                          <span className="text-sm font-semibold text-[var(--color-primary)]">
                            Total: {formatCurrency(itemTotals.totalAmount)}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => removeItem(index)}
                          className="btn-ghost p-1.5 text-[var(--color-error)]"
                          disabled={itemFields.length <= 1}
                          aria-label="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="label">Product Code</label>
                        <div className="flex gap-1">
                          <input
                            value={watch(`items.${index}.productCode`) || ''}
                            onChange={(e) => {
                              setValue(`items.${index}.productCode`, e.target.value);
                              if (!e.target.value.trim()) {
                                setValue(`items.${index}.productId`, '');
                                setValue(`items.${index}.productImage`, undefined);
                              }
                            }}
                            onBlur={(e) => handleProductSearch(index, e.target.value)}
                            className="input text-sm flex-1 min-w-0"
                            placeholder="GRC-001"
                          />
                          <button
                            type="button"
                            onClick={() => setShowProductModal(index)}
                            className="btn-secondary px-2.5 flex-shrink-0"
                            aria-label="Search products"
                          >
                            <Search className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="label">Category *</label>
                        <select
                          value={watch(`items.${index}.category`) || ''}
                          onChange={(e) => setValue(`items.${index}.category`, e.target.value, { shouldValidate: true })}
                          className="input text-sm"
                        >
                          <option value="">Select</option>
                          {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                          {watch(`items.${index}.category`) &&
                            !CATEGORIES.includes(watch(`items.${index}.category`)) && (
                              <option value={watch(`items.${index}.category`)}>
                                {watch(`items.${index}.category`)}
                              </option>
                            )}
                        </select>
                      </div>
                      <div>
                        <label className="label">Metal *</label>
                        <select
                          value={watch(`items.${index}.metal`) || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setValue(`items.${index}.metal`, val, { shouldValidate: true });
                            applyActiveRateForMetalPurity(index, val, watch(`items.${index}.purity`) || '');
                          }}
                          className="input text-sm"
                        >
                          <option value="">Metal</option>
                          {METALS.map(m => <option key={m} value={m}>{m}</option>)}
                          {watch(`items.${index}.metal`) &&
                            !METALS.includes(watch(`items.${index}.metal`)) && (
                              <option value={watch(`items.${index}.metal`)}>
                                {watch(`items.${index}.metal`)}
                              </option>
                            )}
                        </select>
                      </div>
                      <div>
                        <label className="label">Purity *</label>
                        <select
                          value={watch(`items.${index}.purity`) || ''}
                          onChange={(e) => {
                            const val = e.target.value;
                            setValue(`items.${index}.purity`, val, { shouldValidate: true });
                            applyActiveRateForMetalPurity(index, watch(`items.${index}.metal`) || '', val);
                          }}
                          className="input text-sm"
                        >
                          <option value="">Purity</option>
                          {PURITIES.map(p => <option key={p} value={p}>{p}</option>)}
                          {watch(`items.${index}.purity`) &&
                            !PURITIES.includes(watch(`items.${index}.purity`)) && (
                              <option value={watch(`items.${index}.purity`)}>
                                {watch(`items.${index}.purity`)}
                              </option>
                            )}
                        </select>
                      </div>

                      <div>
                        <label className="label">Gross Wt (g)</label>
                        <input
                          type="number"
                          step="0.001"
                          value={watch(`items.${index}.grossWeight`) ?? 0}
                          onChange={(e) => {
                            const gross = parseFloat(e.target.value) || 0;
                            const stone = Number(watch(`items.${index}.stoneWeight`)) || 0;
                            setValue(`items.${index}.grossWeight`, gross);
                            setValue(`items.${index}.netWeight`, Math.max(0, gross - stone));
                          }}
                          className="input text-sm text-right"
                        />
                      </div>
                      <div>
                        <label className="label">Stone Wt (g)</label>
                        <input
                          type="number"
                          step="0.001"
                          value={watch(`items.${index}.stoneWeight`) ?? 0}
                          onChange={(e) => {
                            const stone = parseFloat(e.target.value) || 0;
                            const gross = Number(watch(`items.${index}.grossWeight`)) || 0;
                            setValue(`items.${index}.stoneWeight`, stone);
                            setValue(`items.${index}.netWeight`, Math.max(0, gross - stone));
                          }}
                          className="input text-sm text-right"
                        />
                      </div>
                      <div>
                        <label className="label">Net Wt (g)</label>
                        <input
                          type="number"
                          step="0.001"
                          value={watch(`items.${index}.netWeight`) ?? 0}
                          className="input text-sm text-right bg-[var(--color-ivory)] font-medium"
                          readOnly
                        />
                      </div>
                      <div>
                        <label className="label">Rate / g</label>
                        <input
                          type="number"
                          step="0.01"
                          value={watch(`items.${index}.rate`) ?? 0}
                          onChange={(e) => setValue(`items.${index}.rate`, parseFloat(e.target.value) || 0)}
                          className="input text-sm text-right"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="label">Making Charges</label>
                        <div className="flex gap-2">
                          <input
                            type="number"
                            step="0.01"
                            value={watch(`items.${index}.makingCharges`) ?? 0}
                            onChange={(e) => setValue(`items.${index}.makingCharges`, parseFloat(e.target.value) || 0)}
                            className="input text-sm text-right flex-1 min-w-0"
                          />
                          <select
                            value={watch(`items.${index}.makingType`) || 'fixed'}
                            onChange={(e) =>
                              setValue(
                                `items.${index}.makingType`,
                                e.target.value as 'fixed' | 'per_gram' | 'percentage'
                              )
                            }
                            className="input text-sm w-24 flex-shrink-0"
                          >
                            <option value="fixed">Fixed</option>
                            <option value="per_gram">₹/g</option>
                            <option value="percentage">%</option>
                          </select>
                        </div>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="label">Discount</label>
                        <div className="flex gap-2">
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            max={(watch(`items.${index}.discountType`) || 'fixed') === 'percentage' ? MAX_DISCOUNT_PERCENT : undefined}
                            value={watch(`items.${index}.discount`) ?? 0}
                            onChange={(e) => {
                              const type = (watch(`items.${index}.discountType`) || 'fixed') as 'fixed' | 'percentage';
                              setValue(
                                `items.${index}.discount`,
                                clampDiscountValue(parseFloat(e.target.value) || 0, type),
                                { shouldValidate: true }
                              );
                            }}
                            className="input text-sm text-right flex-1 min-w-0"
                          />
                          <select
                            value={watch(`items.${index}.discountType`) || 'fixed'}
                            onChange={(e) => {
                              const nextType = e.target.value as 'fixed' | 'percentage';
                              setValue(`items.${index}.discountType`, nextType, { shouldValidate: true });
                              const currentVal = Number(watch(`items.${index}.discount`)) || 0;
                              setValue(
                                `items.${index}.discount`,
                                clampDiscountValue(currentVal, nextType),
                                { shouldValidate: true }
                              );
                            }}
                            className="input text-sm w-24 flex-shrink-0"
                          >
                            <option value="fixed">Fixed</option>
                            <option value="percentage">%</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View (xl+) */}
            <div className="hidden xl:block table-container border-0 rounded-t-none">
              <table className="table min-w-[1440px]">
                <thead>
                  <tr>
                    <th className="w-10 text-center">#</th>
                    <th className="min-w-[155px]">Product Code</th>
                    <th className="min-w-[138px]">Category</th>
                    <th className="min-w-[216px]">Metal / Purity</th>
                    <th className="min-w-[104px] text-right">Gross Wt (g)</th>
                    <th className="min-w-[104px] text-right">Stone Wt (g)</th>
                    <th className="min-w-[104px] text-right">Net Wt (g)</th>
                    <th className="min-w-[114px] text-right">Rate/g</th>
                    <th className="min-w-[172px] text-right">Making</th>
                    <th className="min-w-[172px] text-right">Discount</th>
                    <th className="min-w-[108px] text-right">{isGstBill ? 'Taxable' : 'Net Amount'}</th>
                    <th className="min-w-[108px] text-right">Total</th>
                    <th className="w-12 text-center"></th>
                  </tr>
                </thead>
                <tbody>
                  {itemFields.map((field, index) => {
                    const rowStockWarning = items[index]
                      ? getItemStockWarning(items[index], index)
                      : null;
                    return (
                    <tr key={field.id} className={rowStockWarning ? 'bg-orange-50/50' : undefined}>
                      <td className="font-medium text-center">{index + 1}</td>
                      <td>
                        <Controller
                          name={`items.${index}.productCode`}
                          control={control}
                          rules={{ required: false }}
                          render={({ field }) => (
                            <div className="flex items-center gap-1.5">
                              <ProductPhotoThumb
                                image={resolveBillItemPhoto(items[index])}
                                alt={items[index]?.productCode || items[index]?.category || `Item ${index + 1}`}
                                size="xs"
                                showEmptyPlaceholder={false}
                              />
                              <input
                                {...field}
                                value={field.value ?? ''}
                                onChange={(e) => {
                                  field.onChange(e.target.value);
                                  if (!e.target.value.trim()) {
                                    setValue(`items.${index}.productId`, '');
                                    setValue(`items.${index}.productImage`, undefined);
                                  }
                                }}
                                className="input text-sm flex-1 min-w-[100px] !px-2.5 !py-1.5"
                                placeholder="GRC-001"
                                onBlur={(e) => {
                                  field.onBlur();
                                  handleProductSearch(index, e.target.value);
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => setShowProductModal(index)}
                                className="btn-ghost p-1.5 shrink-0"
                                aria-label="Search products"
                              >
                                <Search className="w-4 h-4" />
                              </button>
                            </div>
                          )}
                        />
                      </td>
                      <td>
                        <Controller
                          name={`items.${index}.category`}
                          control={control}
                          rules={{ required: true }}
                          render={({ field }) => (
                            <select {...field} className="input text-sm w-full min-w-[118px] !px-2.5 !py-1.5">
                              <option value="">Select</option>
                              {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                              {field.value && !CATEGORIES.includes(field.value) && (
                                <option value={field.value}>{field.value}</option>
                              )}
                            </select>
                          )}
                        />
                      </td>
                      <td>
                        <div className="flex items-center gap-1.5">
                          <Controller
                            name={`items.${index}.metal`}
                            control={control}
                            rules={{ required: true }}
                            render={({ field }) => (
                              <select
                                {...field}
                                onChange={(e) => {
                                  field.onChange(e.target.value);
                                  applyActiveRateForMetalPurity(index, e.target.value, watch(`items.${index}.purity`) || '');
                                }}
                                className="input text-sm w-[114px] shrink-0 !px-2 !py-1.5"
                              >
                                <option value="">Metal</option>
                                {METALS.map(m => <option key={m} value={m}>{m}</option>)}
                                {field.value && !METALS.includes(field.value) && (
                                  <option value={field.value}>{field.value}</option>
                                )}
                              </select>
                            )}
                          />
                          <Controller
                            name={`items.${index}.purity`}
                            control={control}
                            rules={{ required: true }}
                            render={({ field }) => (
                              <select
                                {...field}
                                onChange={(e) => {
                                  field.onChange(e.target.value);
                                  applyActiveRateForMetalPurity(index, watch(`items.${index}.metal`) || '', e.target.value);
                                }}
                                className="input text-sm w-[82px] shrink-0 !px-2 !py-1.5"
                              >
                                <option value="">Purity</option>
                                {PURITIES.map(p => <option key={p} value={p}>{p}</option>)}
                                {field.value && !PURITIES.includes(field.value) && (
                                  <option value={field.value}>{field.value}</option>
                                )}
                              </select>
                            )}
                          />
                        </div>
                      </td>
                      <td>
                        <Controller
                          name={`items.${index}.grossWeight`}
                          control={control}
                          rules={{ required: true, min: 0 }}
                          render={({ field }) => (
                            <input
                              type="number"
                              step="0.001"
                              {...field}
                              className="input text-sm text-right tabular-nums w-full !px-2 !py-1.5"
                              placeholder="0.000"
                              onChange={(e) => {
                                const gross = parseFloat(e.target.value) || 0;
                                field.onChange(gross);
                                const stone = Number(watch(`items.${index}.stoneWeight`)) || 0;
                                setValue(`items.${index}.netWeight`, Math.max(0, gross - stone));
                              }}
                            />
                          )}
                        />
                      </td>
                      <td>
                        <Controller
                          name={`items.${index}.stoneWeight`}
                          control={control}
                          render={({ field }) => (
                            <input
                              type="number"
                              step="0.001"
                              {...field}
                              className="input text-sm text-right tabular-nums w-full !px-2 !py-1.5"
                              placeholder="0.000"
                              onChange={(e) => {
                                const stone = parseFloat(e.target.value) || 0;
                                field.onChange(stone);
                                const gross = Number(watch(`items.${index}.grossWeight`)) || 0;
                                setValue(`items.${index}.netWeight`, Math.max(0, gross - stone));
                              }}
                            />
                          )}
                        />
                      </td>
                      <td>
                        <Controller
                          name={`items.${index}.netWeight`}
                          control={control}
                          render={({ field }) => (
                            <input
                              type="number"
                              step="0.001"
                              {...field}
                              className="input text-sm text-right tabular-nums w-full font-medium bg-[var(--color-ivory)] !px-2 !py-1.5"
                              placeholder="0.000"
                              readOnly
                            />
                          )}
                        />
                      </td>
                      <td>
                        <Controller
                          name={`items.${index}.rate`}
                          control={control}
                          rules={{ required: true, min: 0 }}
                          render={({ field }) => (
                            <input
                              type="number"
                              step="0.01"
                              value={field.value ?? 0}
                              onChange={(e) => field.onChange(parseFloat(e.target.value) || 0)}
                              className="input text-sm text-right tabular-nums w-full !px-2 !py-1.5"
                              placeholder="0.00"
                            />
                          )}
                        />
                      </td>
                      <td>
                        <div className="flex items-center gap-1.5">
                          <Controller
                            name={`items.${index}.makingCharges`}
                            control={control}
                            render={({ field }) => (
                              <input
                                type="number"
                                step="0.01"
                                value={field.value ?? 0}
                                onChange={(e) => field.onChange(parseFloat(e.target.value) || 0)}
                                className="input text-sm text-right tabular-nums flex-1 min-w-[74px] !px-2 !py-1.5"
                                placeholder="0.00"
                              />
                            )}
                          />
                          <Controller
                            name={`items.${index}.makingType`}
                            control={control}
                            render={({ field }) => (
                              <select {...field} className="input text-sm w-[82px] shrink-0 !px-2 !py-1.5">
                                <option value="fixed">Fixed</option>
                                <option value="per_gram">₹/g</option>
                                <option value="percentage">%</option>
                              </select>
                            )}
                          />
                        </div>
                      </td>
                      <td>
                        <div className="flex items-center gap-1.5">
                          <Controller
                            name={`items.${index}.discount`}
                            control={control}
                            render={({ field }) => {
                              const itemDiscountType = (watch(`items.${index}.discountType`) || 'fixed') as 'fixed' | 'percentage';
                              return (
                                <input
                                  type="number"
                                  step="0.01"
                                  min={0}
                                  max={itemDiscountType === 'percentage' ? MAX_DISCOUNT_PERCENT : undefined}
                                  value={field.value ?? 0}
                                  onChange={(e) =>
                                    field.onChange(
                                      clampDiscountValue(parseFloat(e.target.value) || 0, itemDiscountType)
                                    )
                                  }
                                  className="input text-sm text-right tabular-nums flex-1 min-w-[74px] !px-2 !py-1.5"
                                  placeholder="0.00"
                                />
                              );
                            }}
                          />
                          <Controller
                            name={`items.${index}.discountType`}
                            control={control}
                            render={({ field }) => (
                              <select
                                {...field}
                                onChange={(e) => {
                                  const nextType = e.target.value as 'fixed' | 'percentage';
                                  field.onChange(nextType);
                                  const currentVal = Number(watch(`items.${index}.discount`)) || 0;
                                  setValue(
                                    `items.${index}.discount`,
                                    clampDiscountValue(currentVal, nextType),
                                    { shouldValidate: true }
                                  );
                                }}
                                className="input text-sm w-[78px] shrink-0 !px-2 !py-1.5"
                              >
                                <option value="fixed">Fixed</option>
                                <option value="percentage">%</option>
                              </select>
                            )}
                          />
                        </div>
                      </td>
                      <td className="text-right font-medium tabular-nums whitespace-nowrap">
                        {(() => {
                          const item = items[index];
                          if (!item) return '-';
                          const t = calculateItemTotals(item);
                          return formatCurrency(t.taxableValue);
                        })()}
                      </td>
                      <td className="text-right font-semibold text-[var(--color-primary)] tabular-nums whitespace-nowrap">
                        {(() => {
                          const item = items[index];
                          if (!item) return '-';
                          const t = calculateItemTotals(item);
                          return formatCurrency(t.totalAmount);
                        })()}
                      </td>
                      <td className="text-center">
                        <button
                          type="button"
                          onClick={() => removeItem(index)}
                          className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)] p-1.5 rounded-lg"
                          disabled={itemFields.length <= 1}
                          aria-label="Remove item"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {outOfStockWarnings.length > 0 && (
              <div className="border-t border-orange-200 bg-orange-50 px-4 py-3 space-y-1.5">
                {outOfStockWarnings.map((w) => (
                  <div
                    key={w.idx}
                    className="flex items-center gap-2 text-xs sm:text-sm font-medium text-orange-800 border-l-4 border-orange-500 pl-3 py-0.5"
                  >
                    <AlertTriangle className="w-4 h-4 text-orange-600 shrink-0" />
                    <span>
                      <strong>Item #{w.idx + 1}:</strong> {w.message} (you can still proceed with billing)
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Bill Summary & Full Detailed Bill */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Detailed Itemized Breakdown & Bill Discount */}
          <div className="lg:col-span-2 space-y-6">
            <div className="card">
              <div className="card-header flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">
                    Detailed Bill Preview
                  </h2>
                  <p className="text-xs text-[var(--color-charcoal-light)]">
                    Complete breakdown of every item, weight, rate, charges{isGstBill ? ', discount, and tax' : ', and discount'} selected
                  </p>
                </div>
                <span className="badge-primary">
                  {billType === 'gst_invoice' ? 'GST Tax Invoice' : 'Rough Estimate'}
                </span>
              </div>
              <div className="card-body p-0">
                <div className="px-4 py-3 bg-[var(--color-ivory)] border-b border-[var(--color-border-light)] grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="space-y-0.5">
                    <p>
                      <span className="text-[var(--color-charcoal-light)]">Customer:</span>{' '}
                      <strong className="text-[var(--color-charcoal)]">{customerNameVal || 'Not selected'}</strong>
                    </p>
                    <p>
                      <span className="text-[var(--color-charcoal-light)]">Mobile:</span>{' '}
                      <span className="font-medium text-[var(--color-charcoal)]">{customerMobileVal || '-'}</span>
                      {customerPanVal ? ` • PAN: ${customerPanVal}` : ''}
                      {isGstBill && customerGstinVal ? ` • GSTIN: ${customerGstinVal}` : ''}
                    </p>
                  </div>
                  <div className="sm:text-right space-y-0.5">
                    <p>
                      <span className="text-[var(--color-charcoal-light)]">Branch:</span>{' '}
                      <strong className="text-[var(--color-charcoal)]">{activeBranch?.name || 'Main Branch'}</strong>
                    </p>
                    {customerAddressVal && (
                      <p className="text-[var(--color-charcoal-light)] break-words">Address: {customerAddressVal}</p>
                    )}
                  </div>
                </div>

                <div className="table-container border-0 rounded-none rounded-b-xl">
                  <table className="table min-w-[780px]">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Item & Specs</th>
                        <th className="text-right">Weights (g)</th>
                        <th className="text-right">Metal Value</th>
                        <th className="text-right">Making</th>
                        <th className="text-right">Discount</th>
                        <th className="text-right">{isGstBill ? 'Taxable' : 'Net Amount'}</th>
                        {isGstBill && <th className="text-right">GST (3%)</th>}
                        <th className="text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item, idx) => {
                        const t = calculateItemTotals(item);
                        return (
                          <tr key={idx}>
                            <td className="font-medium">{idx + 1}</td>
                            <td>
                              <div className="flex items-center gap-2.5">
                                <ProductPhotoThumb
                                  image={resolveBillItemPhoto(item)}
                                  alt={item.productCode || item.category || `Item ${idx + 1}`}
                                  size="sm"
                                  showEmptyPlaceholder={false}
                                />
                                <div>
                                  <div className="font-medium text-[var(--color-charcoal)]">
                                    {item.category || 'Unspecified'}{' '}
                                    {(item.metal || item.purity) && (
                                      <span className="text-xs font-normal text-[var(--color-charcoal-light)]">
                                        ({[item.metal, item.purity].filter(Boolean).join(' ')})
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-[var(--color-charcoal-light)]">
                                    {item.productCode ? `Code: ${item.productCode}` : 'Custom item'}
                                    {item.huid ? ` • HUID: ${item.huid}` : ''}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="text-right text-xs tabular-nums whitespace-nowrap">
                              <div>Gross: {formatWeight(item.grossWeight || 0)}</div>
                              <div>Stone: {formatWeight(item.stoneWeight || 0)}</div>
                              <div className="font-semibold text-[var(--color-charcoal)]">
                                Net: {formatWeight(Math.max(0, t.netWeight))}
                              </div>
                            </td>
                            <td className="text-right text-xs tabular-nums whitespace-nowrap">
                              <div className="font-medium text-[var(--color-charcoal)]">
                                {formatCurrency(t.metalValue)}
                              </div>
                              <div className="text-[var(--color-charcoal-light)]">
                                @ {formatCurrency(item.rate || 0)}/g
                              </div>
                            </td>
                            <td className="text-right text-xs tabular-nums whitespace-nowrap">
                              <div>{formatCurrency(t.makingAmount)}</div>
                              <div className="text-[var(--color-charcoal-light)]">
                                {item.makingType === 'percentage'
                                  ? `${item.makingCharges || 0}%`
                                  : item.makingType === 'per_gram'
                                  ? `${formatCurrency(item.makingCharges || 0)}/g`
                                  : 'Fixed'}
                              </div>
                            </td>
                            <td className="text-right text-xs tabular-nums whitespace-nowrap text-[var(--color-error)]">
                              <div>{t.discountAmount > 0 ? `-${formatCurrency(t.discountAmount)}` : '₹0'}</div>
                              {t.discountAmount > 0 && (
                                <div className="text-[var(--color-charcoal-light)]">
                                  {item.discountType === 'percentage' ? `${item.discount || 0}%` : 'Fixed'}
                                </div>
                              )}
                            </td>
                            <td className="text-right tabular-nums whitespace-nowrap font-medium">
                              {formatCurrency(t.taxableValue)}
                            </td>
                            {isGstBill && (
                              <td className="text-right tabular-nums whitespace-nowrap text-xs">
                                {formatCurrency(t.totalTax)}
                              </td>
                            )}
                            <td className="text-right tabular-nums whitespace-nowrap font-semibold text-[var(--color-primary)]">
                              {formatCurrency(t.totalAmount)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {(shopTerms || shopFooter) && (
                  <div className="px-4 py-3 border-t border-[var(--color-border-light)] bg-[var(--color-ivory)]/40 space-y-1.5 text-xs">
                    {shopTerms && (
                      <div>
                        <p className="font-semibold text-[var(--color-charcoal)]">Terms &amp; Conditions:</p>
                        <p className="whitespace-pre-line text-[var(--color-charcoal-light)] leading-relaxed">
                          {shopTerms}
                        </p>
                      </div>
                    )}
                    {shopFooter && (
                      <p className="text-[var(--color-primary)] font-medium italic pt-0.5">
                        {shopFooter}
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="card">
              <div className="card-header">
                <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">Bill Level Charges &amp; Discount</h2>
              </div>
              <div className="card-body">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                  <div>
                    <label className="label">Hallmark Charges (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={Number.isFinite(Number(hallmarkChargesVal)) ? hallmarkChargesVal : 0}
                      onChange={(e) =>
                        setValue(
                          'hallmarkCharges',
                          Math.max(0, parseFloat(e.target.value) || 0),
                          { shouldValidate: true }
                        )
                      }
                      className={cn('input text-right tabular-nums', errors.hallmarkCharges && 'input-error')}
                      placeholder="0.00"
                    />
                    {errors.hallmarkCharges && (
                      <p className="text-sm text-[var(--color-error)] mt-1">{errors.hallmarkCharges.message}</p>
                    )}
                  </div>
                  <div>
                    <label className="label">CAD Charges (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={Number.isFinite(Number(cadChargesVal)) ? cadChargesVal : 0}
                      onChange={(e) =>
                        setValue(
                          'cadCharges',
                          Math.max(0, parseFloat(e.target.value) || 0),
                          { shouldValidate: true }
                        )
                      }
                      className={cn('input text-right tabular-nums', errors.cadCharges && 'input-error')}
                      placeholder="0.00"
                    />
                    {errors.cadCharges && (
                      <p className="text-sm text-[var(--color-error)] mt-1">{errors.cadCharges.message}</p>
                    )}
                  </div>
                  <div>
                    <label className="label">Bill Discount</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        max={billDiscountType === 'percentage' ? MAX_DISCOUNT_PERCENT : undefined}
                        value={Number.isFinite(billDiscount) ? billDiscount : 0}
                        onChange={(e) =>
                          setValue(
                            'billDiscount',
                            clampDiscountValue(parseFloat(e.target.value) || 0, billDiscountType),
                            { shouldValidate: true }
                          )
                        }
                        className={cn('input flex-1 min-w-0 text-right tabular-nums', errors.billDiscount && 'input-error')}
                        placeholder="0.00"
                      />
                      <select
                        value={billDiscountType}
                        onChange={(e) => {
                          const nextType = e.target.value as 'fixed' | 'percentage';
                          setValue('billDiscountType', nextType, { shouldValidate: true });
                          setValue(
                            'billDiscount',
                            clampDiscountValue(Number(billDiscount) || 0, nextType),
                            { shouldValidate: true }
                          );
                        }}
                        className="input w-24 shrink-0"
                      >
                        <option value="fixed">Fixed</option>
                        <option value="percentage">%</option>
                      </select>
                    </div>
                    {billDiscountType === 'percentage' && (
                      <p className="text-xs text-[var(--color-charcoal-light)] mt-1.5">
                        Maximum {MAX_DISCOUNT_PERCENT}% allowed for percentage discounts.
                      </p>
                    )}
                    {errors.billDiscount && (
                      <p className="text-sm text-[var(--color-error)] mt-1">{errors.billDiscount.message}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Detailed Bill Summary Panel */}
          <div className="lg:col-span-1">
            <div className="card sticky top-24">
              <div className="card-header flex items-center justify-between">
                <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">Bill Summary</h2>
                <span className="text-xs font-medium text-[var(--color-charcoal-light)]">
                  {items.length} {items.length === 1 ? 'item' : 'items'}
                </span>
              </div>
              <div className="card-body space-y-3">
                {/* Itemized Quick Recap */}
                <div className="space-y-2 pb-3 border-b border-[var(--color-border-light)] max-h-60 overflow-y-auto pr-1">
                  {items.map((item, idx) => {
                    const t = calculateItemTotals(item);
                    return (
                      <div key={idx} className="p-2.5 rounded-lg bg-[var(--color-ivory)] border border-[var(--color-border-light)] text-xs space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-semibold text-[var(--color-charcoal)]">
                            #{idx + 1} {item.category || 'Item'}{' '}
                            {[item.metal, item.purity].filter(Boolean).length > 0 &&
                              `(${[item.metal, item.purity].filter(Boolean).join(' ')})`}
                          </span>
                          <span className="font-semibold text-[var(--color-primary)] tabular-nums shrink-0">
                            {formatCurrency(t.totalAmount)}
                          </span>
                        </div>
                        <div className="text-[var(--color-charcoal-light)] flex flex-wrap gap-x-2 gap-y-0.5">
                          {item.productCode && <span className="font-mono">{item.productCode}</span>}
                          <span>Net {formatWeight(Math.max(0, t.netWeight))}</span>
                          <span>@ {formatCurrency(item.rate || 0)}/g</span>
                          {t.makingAmount > 0 && <span>+ Making {formatCurrency(t.makingAmount)}</span>}
                          {t.discountAmount > 0 && (
                            <span className="text-[var(--color-error)]">
                              - Disc {formatCurrency(t.discountAmount)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Weights & Value Breakdown */}
                <div className="space-y-1.5 text-xs text-[var(--color-charcoal-light)] pb-3 border-b border-[var(--color-border-light)]">
                  <div className="flex justify-between">
                    <span>Total Weights (Gross / Stone / Net)</span>
                    <span className="font-medium text-[var(--color-charcoal)] tabular-nums">
                      {formatWeight(totals.totalGrossWeight)} / {formatWeight(totals.totalStoneWeight)} /{' '}
                      {formatWeight(totals.totalNetWeight)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Metal Value</span>
                    <span className="font-medium text-[var(--color-charcoal)] tabular-nums">
                      {formatCurrency(totals.totalMetalValue)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Making Charges</span>
                    <span className="font-medium text-[var(--color-charcoal)] tabular-nums">
                      {formatCurrency(totals.totalMakingCharges)}
                    </span>
                  </div>
                  {totals.totalOtherCharges > 0 && (
                    <div className="flex justify-between">
                      <span>Other Charges</span>
                      <span className="font-medium text-[var(--color-charcoal)] tabular-nums">
                        {formatCurrency(totals.totalOtherCharges)}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex justify-between text-sm">
                  <span className="text-[var(--color-charcoal-light)]">Subtotal</span>
                  <span className="font-medium tabular-nums">{formatCurrency(totals.subtotal)}</span>
                </div>
                {totals.hallmarkCharges > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-[var(--color-charcoal-light)]">Hallmark Charges</span>
                    <span className="font-medium tabular-nums">+{formatCurrency(totals.hallmarkCharges)}</span>
                  </div>
                )}
                {totals.cadCharges > 0 && (
                  <div className="flex justify-between text-sm">
                    <span className="text-[var(--color-charcoal-light)]">CAD Charges</span>
                    <span className="font-medium tabular-nums">+{formatCurrency(totals.cadCharges)}</span>
                  </div>
                )}
                {totals.itemDiscountTotal > 0 && (
                  <div className="flex justify-between text-xs text-[var(--color-error)]">
                    <span>Item Discounts</span>
                    <span className="tabular-nums">-{formatCurrency(totals.itemDiscountTotal)}</span>
                  </div>
                )}
                {totals.billDiscountAmount > 0 && (
                  <div className="flex justify-between text-xs text-[var(--color-error)]">
                    <span>
                      Bill Discount{' '}
                      {billDiscountType === 'percentage'
                        ? `(${Math.min(MAX_DISCOUNT_PERCENT, Number(billDiscount) || 0)}%)`
                        : '(Fixed)'}
                    </span>
                    <span className="tabular-nums">-{formatCurrency(totals.billDiscountAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm text-[var(--color-error)]">
                  <span>Total Discount</span>
                  <span className="font-medium tabular-nums">-{formatCurrency(totals.totalDiscount)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-[var(--color-charcoal-light)]">{isGstBill ? 'Taxable Value' : 'Net Total'}</span>
                  <span className="font-medium tabular-nums">{formatCurrency(totals.taxableValue)}</span>
                </div>
                {isGstBill && (
                  <>
                    <div className="border-t border-[var(--color-border)] pt-3 space-y-1">
                      <div className="flex justify-between text-sm">
                        <span className="text-[var(--color-charcoal-light)]">CGST (1.5%)</span>
                        <span className="tabular-nums">{formatCurrency(totals.cgst)}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-[var(--color-charcoal-light)]">SGST (1.5%)</span>
                        <span className="tabular-nums">{formatCurrency(totals.sgst)}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-[var(--color-charcoal-light)]">IGST (3%)</span>
                        <span className="tabular-nums">{formatCurrency(totals.igst)}</span>
                      </div>
                    </div>
                    <div className="flex justify-between text-sm font-medium border-t border-[var(--color-border)] pt-3">
                      <span>Total Tax</span>
                      <span className="tabular-nums">{formatCurrency(totals.totalTax)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between text-lg font-bold text-[var(--color-primary)] border-t-2 border-[var(--color-border)] pt-3">
                  <span>Grand Total</span>
                  <span className="tabular-nums">{formatCurrency(totals.totalAmount)}</span>
                </div>
                <p className="text-xs text-[var(--color-charcoal-light)] text-center">
                  {numberToWords(Math.round(totals.totalAmount))}
                </p>

                <div className="border-t border-[var(--color-border-light)] pt-3 space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[var(--color-charcoal-light)]">Amount Received</span>
                    <span className="font-semibold text-[var(--color-success)] tabular-nums">
                      {formatCurrency(totals.paidAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--color-charcoal-light)]">Remaining Amount</span>
                    <span
                      className={cn(
                        'font-semibold tabular-nums',
                        totals.balanceDue > 0 ? 'text-[var(--color-error)]' : 'text-[var(--color-success)]'
                      )}
                    >
                      {formatCurrency(Math.max(0, totals.balanceDue))}
                    </span>
                  </div>
                  {!isGstBill && puraniUdhari.total > 0 && (
                    <>
                      <div className="flex justify-between text-amber-800 pt-1">
                        <span>Purani Udhari (Prev.)</span>
                        <span className="font-semibold tabular-nums">
                          +{formatCurrency(puraniUdhari.total)}
                        </span>
                      </div>
                      {extraPaidTowardsUdhari > 0 && (
                        <>
                          <div className="flex justify-between text-[var(--color-success)]">
                            <span>Extra Paid (Purani Udhari)</span>
                            <span className="font-semibold tabular-nums">
                              -{formatCurrency(extraPaidTowardsUdhari)}
                            </span>
                          </div>
                          <div className="flex justify-between text-amber-900">
                            <span>Updated Purani Udhari</span>
                            <span className="font-semibold tabular-nums">
                              {formatCurrency(updatedPuraniUdhari)}
                            </span>
                          </div>
                        </>
                      )}
                      <div className="flex justify-between font-bold text-[var(--color-error)] border-t border-amber-200 pt-1.5">
                        <span>Kul Baaki (Total Due)</span>
                        <span className="tabular-nums">
                          {formatCurrency(Math.max(0, Math.round(totals.balanceDue)) + updatedPuraniUdhari)}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Payments Section */}
        <div className="card">
          <div className="card-header flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">Payments</h2>
            <div className="flex flex-wrap items-center gap-2">
              {!isGstBill &&
                puraniUdhari.total > 0 &&
                billTotalRounded + puraniUdhari.total - rawPaidRounded > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      appendPayment({
                        method: 'cash',
                        amount: billTotalRounded + puraniUdhari.total - rawPaidRounded,
                        reference: '',
                        notes: 'Bill + Purani Udhari settlement',
                      })
                    }
                    className="btn-secondary text-sm"
                  >
                    Pay Bill + Purani Udhari (
                    {formatCurrency(billTotalRounded + puraniUdhari.total - rawPaidRounded)})
                  </button>
                )}
              <button
                type="button"
                onClick={() => appendPayment({ method: 'cash', amount: 0, reference: '', notes: '' })}
                className="btn-primary text-sm"
              >
                <Plus className="w-4 h-4" />
                Add Payment
              </button>
            </div>
          </div>
          <div className="card-body">
            {paymentFields.length === 0 ? (
              <p className="text-[var(--color-charcoal-light)] text-center py-4">No payments added yet</p>
            ) : (
              <div className="space-y-3">
                {paymentFields.map((field, index) => (
                  <div key={field.id} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 p-3 bg-[var(--color-ivory)] rounded-lg items-center">
                    <div className="lg:col-span-2">
                      <Controller
                        name={`payments.${index}.method`}
                        control={control}
                        rules={{ required: true }}
                        render={({ field }) => (
                          <select {...field} className="input w-full">
                            {PAYMENT_METHODS.filter((m) => !isGstBill || m.value !== 'credit').map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                          </select>
                        )}
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <Controller
                        name={`payments.${index}.amount`}
                        control={control}
                        rules={{ required: true, min: 0.01 }}
                        render={({ field }) => (
                          <input
                            type="number"
                            step="0.01"
                            value={field.value ?? 0}
                            onChange={(e) => field.onChange(parseFloat(e.target.value) || 0)}
                            className="input w-full text-right"
                            placeholder="0.00"
                          />
                        )}
                      />
                    </div>
                    <div className="lg:col-span-3">
                      <Controller
                        name={`payments.${index}.reference`}
                        control={control}
                        render={({ field }) => (
                          <input {...field} value={field.value ?? ''} className="input w-full" placeholder="UTR/Ref #" />
                        )}
                      />
                    </div>
                    <div className="lg:col-span-4">
                      <Controller
                        name={`payments.${index}.notes`}
                        control={control}
                        render={({ field }) => (
                          <input {...field} value={field.value ?? ''} className="input w-full" placeholder="Notes" />
                        )}
                      />
                    </div>
                    <div className="lg:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleRemovePayment(index)}
                        className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)] p-1.5"
                        aria-label="Remove payment"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Payment Summary */}
            <div className="mt-4 p-4 bg-[var(--color-cream)] rounded-lg space-y-2">
              <div className="flex justify-between">
                <span className="text-[var(--color-charcoal-light)]">Total Amount</span>
                <span className="font-semibold">{formatCurrency(totals.totalAmount)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--color-charcoal-light)]">
                  {extraPaidTowardsUdhari > 0 ? 'Paid Towards Current Bill' : 'Paid Amount'}
                </span>
                <span className="font-semibold text-[var(--color-success)]">{formatCurrency(totals.paidAmount)}</span>
              </div>
              {extraPaidTowardsUdhari > 0 && (
                <div className="flex justify-between text-sm">
                  <span className="text-[var(--color-charcoal-light)]">Total Cash/Bank Received Now</span>
                  <span className="font-bold text-[var(--color-success)] tabular-nums">
                    {formatCurrency(totals.rawPaidTotal)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-lg font-bold border-t border-[var(--color-border)] pt-2">
                <span>Balance Due (Current Bill)</span>
                <span className={cn(totals.balanceDue > 0 ? 'text-[var(--color-error)]' : 'text-[var(--color-success)]')}>
                  {formatCurrency(Math.max(0, totals.balanceDue))}
                </span>
              </div>
              {!isGstBill && puraniUdhari.total > 0 && (
                <div className="pt-2 border-t border-amber-200 space-y-1 text-sm">
                  <div className="flex justify-between text-amber-900">
                    <span>Purani Udhari (Previous Balance)</span>
                    <span className="font-semibold tabular-nums">+{formatCurrency(puraniUdhari.total)}</span>
                  </div>
                  {extraPaidTowardsUdhari > 0 && (
                    <>
                      <div className="flex justify-between text-[var(--color-success)] font-medium">
                        <span>Extra Paid Towards Purani Udhari</span>
                        <span className="tabular-nums">-{formatCurrency(extraPaidTowardsUdhari)}</span>
                      </div>
                      <div className="flex justify-between text-amber-950 font-semibold">
                        <span>Updated Purani Udhari Balance</span>
                        <span className="tabular-nums">{formatCurrency(updatedPuraniUdhari)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between font-bold text-[var(--color-error)]">
                    <span>Kul Baaki (Current Bill + Purani Udhari)</span>
                    <span className="tabular-nums">
                      {formatCurrency(Math.max(0, Math.round(totals.balanceDue)) + updatedPuraniUdhari)}
                    </span>
                  </div>
                </div>
              )}
              {paymentOverLimit > 0 && (
                <div className="p-2.5 rounded bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {!isGstBill && puraniUdhari.total > 0
                    ? `Payment exceeds Current Bill + Purani Udhari by ${formatCurrency(paymentOverLimit)}. Please adjust before finalizing.`
                    : `Payment exceeds Current Bill total by ${formatCurrency(paymentOverLimit)}. Please adjust before finalizing.`}
                </div>
              )}
              {!isGstBill && totals.balanceDue > 0 && (
                <div className="mt-3 pt-3 border-t border-[var(--color-border)] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-[var(--color-warning)] flex items-center gap-1.5">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      {!isGstBill && puraniUdhari.total > 0
                        ? `Remaining balance (${formatCurrency(Math.round(totals.balanceDue))}) will be added into existing Udhari (${formatCurrency(puraniUdhari.total)}) — combined total ${formatCurrency(Math.round(totals.balanceDue) + puraniUdhari.total)}`
                        : `Remaining balance (${formatCurrency(Math.round(totals.balanceDue))}) will be added to Udhari / Khata`}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 rounded-lg bg-white border border-[var(--color-border)]">
                    <div>
                      <label className="label">
                        {udhariRepaymentType === 'fixed_date'
                          ? 'Biyaj % (Flat on Fixed Date)'
                          : 'Biyaj % (Monthly Interest)'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.1"
                        value={udhariInterestRate}
                        onChange={(e) => setUdhariInterestRate(Math.max(0, parseFloat(e.target.value) || 0))}
                        className="input text-right tabular-nums"
                        placeholder="e.g. 2"
                      />
                    </div>

                    <div>
                      <label className="label">Repayment Plan</label>
                      <select
                        value={udhariRepaymentType}
                        onChange={(e) =>
                          setUdhariRepaymentType(e.target.value as 'fixed_date' | 'monthly_emi')
                        }
                        className="input"
                      >
                        <option value="fixed_date">Fixed Date</option>
                        <option value="monthly_emi">Monthly EMI</option>
                      </select>
                    </div>

                    {udhariRepaymentType === 'fixed_date' ? (
                      <div>
                        <label className="label">Fixed Due Date *</label>
                        <input
                          type="date"
                          value={udhariFixedDate}
                          onChange={(e) => setUdhariFixedDate(e.target.value)}
                          className="input"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="label">EMI Duration (Months) *</label>
                        <input
                          type="number"
                          min={1}
                          max={120}
                          value={udhariMonths}
                          onChange={(e) => setUdhariMonths(Math.max(1, parseInt(e.target.value, 10) || 1))}
                          className="input text-right tabular-nums"
                          placeholder="e.g. 3"
                        />
                      </div>
                    )}
                  </div>

                  <div className="p-3 rounded-lg bg-[var(--color-brand-lighter)] border border-[var(--color-border)] flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[var(--color-charcoal)]">
                      <span>
                        Principal: <strong className="tabular-nums">{formatCurrency(udhariPreview.principal)}</strong>
                      </span>
                      <span>
                        Biyaj (
                        {udhariRepaymentType === 'fixed_date'
                          ? `${udhariPreview.ratePct}%`
                          : `${udhariPreview.ratePct}%/mo × ${udhariPreview.monthsCount}m`}
                        ):{' '}
                        <strong className="tabular-nums text-[var(--color-warning)]">
                          +{formatCurrency(udhariPreview.interestAmount)}
                        </strong>
                      </span>
                      <span>
                        Total Udhari Payable:{' '}
                        <strong className="tabular-nums text-[var(--color-primary)]">
                          {formatCurrency(udhariPreview.totalPayable)}
                        </strong>
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 font-medium text-[var(--color-charcoal)]">
                      {udhariRepaymentType === 'monthly_emi' && (
                        <span className="badge-primary">
                          EMI: {formatCurrency(udhariPreview.emiAmount)}/mo × {udhariPreview.monthsCount}m
                        </span>
                      )}
                      {udhariPreview.dueDate && (
                        <span className="text-[var(--color-charcoal-light)]">
                          {udhariRepaymentType === 'monthly_emi' ? '1st EMI Due: ' : 'Due Date: '}
                          <strong className="text-[var(--color-charcoal)]">{formatDate(udhariPreview.dueDate)}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Notes */}
        <div className="card">
          <div className="card-header">
            <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">Notes</h2>
          </div>
          <div className="card-body">
            <textarea
              {...register('notes')}
              className="input"
              rows={3}
              placeholder="Additional notes, terms & conditions..."
            />
          </div>
        </div>

        {/* Actions */}
        {outOfStockWarnings.length > 0 && !isFinalized && (
          <div className="rounded-lg border border-orange-200 border-l-4 border-l-orange-500 bg-orange-50 px-4 py-2.5 flex items-center gap-2 text-xs sm:text-sm font-medium text-orange-800">
            <AlertTriangle className="w-4 h-4 text-orange-600 shrink-0" />
            <span>
              {outOfStockWarnings.length}{' '}
              {outOfStockWarnings.length === 1 ? 'item is' : 'items are'} not in available stock — billing is allowed and will proceed with warning confirmation.
            </span>
          </div>
        )}
        <div className="flex flex-wrap gap-3 justify-end pt-4 border-t border-[var(--color-border)]">
          <button
            type="button"
            onClick={resetForm}
            className="btn-ghost"
            disabled={isSubmitting}
          >
            <RotateCcw className="w-4 h-4" />
            New Bill
          </button>
          {!isFinalized ? (
            <button
              type="submit"
              className="btn-primary"
              disabled={isSubmitting || items.length === 0}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {editingBill ? 'Saving & Updating...' : 'Finalizing & Uploading...'}
                </>
              ) : (
                <>
                  <CheckCircle className="w-4 h-4" />
                  {editingBill ? `Update Rough Estimate #${editingBill.billNumber}` : 'Finalize Bill'}
                </>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveBillingTab('bills')}
              className="btn-primary"
            >
              <CheckCircle className="w-4 h-4" />
              Finalized {savedBillNumber ? `(#${savedBillNumber})` : ''} — View in Bills
            </button>
          )}
        </div>
      </form>
        )}
      </div>

      {/* View Saved Bill Modal */}
      {viewingBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
          <div className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 sm:px-6 py-4 shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-sm text-[var(--color-antique-gold)]">
                    {viewingBill.billNumber}
                  </span>
                  <span className={cn('badge', viewingBill.type === 'gst_invoice' ? 'badge-primary' : 'badge-neutral')}>
                    {viewingBill.type === 'gst_invoice' ? 'GST Invoice' : 'Rough Estimate'}
                  </span>
                </div>
                <p className="text-xs text-[var(--color-charcoal-light)] mt-0.5">
                  {formatDate(viewingBill.createdAt)} • {viewingBill.customerName} ({viewingBill.customerMobile})
                </p>
                {getSavedBillCustomerAddress(viewingBill) && (
                  <p className="text-xs text-[var(--color-charcoal-light)] mt-0.5">
                    Address: {getSavedBillCustomerAddress(viewingBill)}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setViewingBill(null)}
                className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)] p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 sm:px-6 py-4 space-y-4 overflow-y-auto flex-1 min-h-0">
              <div className="table-container">
                <table className="table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Item</th>
                      <th className="text-right">Net Wt</th>
                      <th className="text-right">Rate/g</th>
                      <th className="text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(viewingBill.items || []).map((item, idx) => {
                      const calc = calculateItemTotals(item);
                      return (
                        <tr key={idx}>
                          <td>{idx + 1}</td>
                          <td>
                            <div className="flex items-center gap-2.5">
                              <ProductPhotoThumb
                                image={resolveBillItemPhoto(item)}
                                alt={item.productCode || item.category || `Item ${idx + 1}`}
                                size="sm"
                                showEmptyPlaceholder={false}
                              />
                              <div>
                                <div className="font-medium text-[var(--color-charcoal)]">
                                  {item.category} ({[item.metal, item.purity].filter(Boolean).join(' ')})
                                </div>
                                {item.productCode && (
                                  <div className="text-xs text-[var(--color-charcoal-light)] font-mono">
                                    {item.productCode}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="text-right tabular-nums">{formatWeight(calc.netWeight)}</td>
                          <td className="text-right tabular-nums">{formatCurrency(item.rate || 0)}</td>
                          <td className="text-right font-semibold tabular-nums">
                            {formatCurrency(calc.totalAmount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 rounded-lg bg-[var(--color-ivory)] border border-[var(--color-border)] text-sm">
                <div>
                  <p className="text-xs text-[var(--color-charcoal-light)]">Total Amount</p>
                  <p className="font-bold text-[var(--color-charcoal)] text-base tabular-nums">
                    {formatCurrency(viewingBill.totalAmount)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--color-charcoal-light)]">Amount Received</p>
                  <p className="font-bold text-[var(--color-success)] text-base tabular-nums">
                    {formatCurrency(viewingBill.paidAmount)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--color-charcoal-light)]">Remaining Amount</p>
                  <p
                    className={cn(
                      'font-bold text-base tabular-nums',
                      viewingBill.balanceDue > 0 ? 'text-[var(--color-error)]' : 'text-[var(--color-success)]'
                    )}
                  >
                    {formatCurrency(viewingBill.balanceDue)}
                  </p>
                </div>
              </div>
              {((Number(viewingBill.hallmarkCharges) || 0) > 0 || (Number(viewingBill.cadCharges) || 0) > 0) && (
                <div className="flex flex-wrap items-center gap-4 px-4 py-2.5 rounded-lg bg-[var(--color-cream)] border border-[var(--color-border)] text-xs">
                  {(Number(viewingBill.hallmarkCharges) || 0) > 0 && (
                    <span>
                      Hallmark Charges:{' '}
                      <strong className="tabular-nums text-[var(--color-charcoal)]">
                        +{formatCurrency(Number(viewingBill.hallmarkCharges) || 0)}
                      </strong>
                    </span>
                  )}
                  {(Number(viewingBill.cadCharges) || 0) > 0 && (
                    <span>
                      CAD Charges:{' '}
                      <strong className="tabular-nums text-[var(--color-charcoal)]">
                        +{formatCurrency(Number(viewingBill.cadCharges) || 0)}
                      </strong>
                    </span>
                  )}
                </div>
              )}
              {viewingBill.type === 'rough_estimate' &&
                ((viewingBill.puraniUdhariPaid || 0) > 0 ||
                  (viewingBill.previousUdhari && viewingBill.previousUdhari > 0)) && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  {(viewingBill.puraniUdhariPaid || 0) > 0 && (
                    <span className="font-medium text-[var(--color-success)]">
                      Extra Paid (Purani Udhari): <strong>-{formatCurrency(viewingBill.puraniUdhariPaid || 0)}</strong>
                    </span>
                  )}
                  {viewingBill.type === 'rough_estimate' &&
                    viewingBill.previousUdhari &&
                    viewingBill.previousUdhari > 0 && (
                      <>
                        <span className="font-medium text-amber-900">
                          Purani Udhari (Balance): <strong>+{formatCurrency(viewingBill.previousUdhari)}</strong>
                        </span>
                        <span className="font-bold text-[var(--color-error)]">
                          Kul Baaki (With Purani Udhari):{' '}
                          {formatCurrency(Math.max(0, viewingBill.balanceDue) + viewingBill.previousUdhari)}
                        </span>
                      </>
                    )}
                </div>
              )}
              {viewingBill.notes && (
                <p className="text-xs text-[var(--color-charcoal-light)]">Notes: {viewingBill.notes}</p>
              )}
              {(viewingBill.terms || shopTerms || viewingBill.invoiceFooter || shopFooter) && (
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-ivory)]/50 p-3 space-y-1.5 text-xs">
                  {(viewingBill.terms || shopTerms) && (
                    <div>
                      <p className="font-semibold text-[var(--color-charcoal)]">Terms &amp; Conditions</p>
                      <p className="whitespace-pre-line text-[var(--color-charcoal-light)] leading-relaxed mt-0.5">
                        {viewingBill.terms || shopTerms}
                      </p>
                    </div>
                  )}
                  {(viewingBill.invoiceFooter || shopFooter) && (
                    <p className="text-[var(--color-primary)] font-medium italic">
                      {viewingBill.invoiceFooter || shopFooter}
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2.5 sm:gap-3 border-t border-[var(--color-border)] bg-[var(--color-ivory)]/60 px-4 sm:px-6 py-3.5 shrink-0">
              <button type="button" onClick={() => setViewingBill(null)} className="btn-secondary">
                Close
              </button>
              {viewingBill.type === 'rough_estimate' && (
                <button
                  type="button"
                  onClick={() => handleStartEditRoughBill(viewingBill)}
                  className="btn-secondary"
                >
                  <Edit className="w-4 h-4" />
                  Edit Rough Bill
                </button>
              )}
              <button
                type="button"
                disabled={sharingBillId === viewingBill.id}
                onClick={() => shareSavedBillWhatsApp(viewingBill)}
                className="btn-secondary"
              >
                {sharingBillId === viewingBill.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Share2 className="w-4 h-4" />
                )}
                WhatsApp
              </button>
              <button
                type="button"
                disabled={printingBillId === viewingBill.id}
                onClick={() => printSavedBill(viewingBill)}
                className="btn-secondary"
              >
                {printingBillId === viewingBill.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Printer className="w-4 h-4" />
                )}
                Print
              </button>
              <button
                type="button"
                disabled={downloadingBillId === viewingBill.id}
                onClick={() => handleDownloadSavedBill(viewingBill)}
                className="btn-primary"
              >
                {downloadingBillId === viewingBill.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                Download PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customer Picker Modal */}
      {showCustomerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-2xl w-full max-h-[80vh] flex flex-col">
            <div className="p-4 border-b border-[var(--color-border)] flex items-center justify-between">
              <div>
                <h3 className="text-lg font-heading font-semibold text-[var(--color-charcoal)]">
                  Find Customer
                </h3>
                <p className="text-xs text-[var(--color-charcoal-light)]">
                  Select an existing customer to auto-fill billing details
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCustomerModal(false)}
                className="btn-ghost p-1"
                aria-label="Close customer finder"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 border-b border-[var(--color-border)]">
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-charcoal-light)]" />
                <input
                  type="search"
                  autoFocus
                  value={customerQuery}
                  onChange={(e) => {
                    setCustomerQuery(e.target.value);
                    customerPickerPagination.setCurrentPage(1);
                  }}
                  placeholder="Search by name, mobile, city, PAN, or GSTIN..."
                  className="input pl-10"
                />
              </div>
            </div>
            <div className="overflow-y-auto p-4 space-y-2">
              {filteredModalCustomers.length === 0 ? (
                <div className="text-center py-8 space-y-2">
                  <p className="text-sm text-[var(--color-charcoal-light)]">
                    No matching customers found{customerQuery.trim() ? ` for "${customerQuery.trim()}"` : ''}.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowCustomerModal(false)}
                    className="btn-secondary btn-sm"
                  >
                    Continue as New Customer
                  </button>
                </div>
              ) : (
                customerPickerPagination.paginatedItems.map((c) => {
                  const fullAddress = formatCustomerAddressText(c);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        selectCustomerRecord(c);
                        setShowCustomerModal(false);
                        setCustomerQuery('');
                        toast.success(`Customer selected: ${c.name}`);
                      }}
                      className="w-full text-left p-3 rounded-lg border border-[var(--color-border)] hover:bg-[var(--color-brand-lighter)] hover:border-[var(--color-antique-gold)] flex items-center justify-between gap-4 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--color-charcoal)] truncate">
                          {c.name}
                        </p>
                        <p className="text-xs text-[var(--color-charcoal-light)] mt-0.5">
                          {c.mobile}
                          {fullAddress ? ` • ${fullAddress}` : ''}
                          {c.pan ? ` • PAN: ${c.pan}` : ''}
                        </p>
                      </div>
                      <span className="btn-secondary btn-sm shrink-0">Select</span>
                    </button>
                  );
                })
              )}
            </div>
            <Pagination
              currentPage={customerPickerPagination.currentPage}
              totalItems={customerPickerPagination.totalItems}
              pageSize={customerPickerPagination.pageSize}
              onPageChange={customerPickerPagination.setCurrentPage}
              itemLabel="customers"
              compact
            />
          </div>
        </div>
      )}

      {/* Product Picker Modal */}
      {showProductModal >= 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-2xl w-full max-h-[80vh] flex flex-col">
            <div className="p-4 border-b border-[var(--color-border)] flex items-center justify-between">
              <h3 className="text-lg font-heading font-semibold text-[var(--color-charcoal)]">
                Select Product from Inventory
              </h3>
              <button
                type="button"
                onClick={() => setShowProductModal(-1)}
                className="btn-ghost p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 border-b border-[var(--color-border)]">
              <input
                type="search"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                placeholder="Search by code, name, purity..."
                className="input"
              />
            </div>
            <div className="overflow-y-auto p-4 space-y-2">
              {productPickerPagination.paginatedItems.map((p) => (
                  <div
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      handleProductSearch(showProductModal, p.code);
                      setShowProductModal(-1);
                      setProductQuery('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleProductSearch(showProductModal, p.code);
                        setShowProductModal(-1);
                        setProductQuery('');
                      }
                    }}
                    className="w-full text-left p-3 rounded-lg border border-[var(--color-border)] hover:bg-[var(--color-ivory)] flex items-center justify-between gap-4 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ProductPhotoThumb
                        image={getPrimaryProductImage(p)}
                        alt={`${p.code} - ${p.name}`}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--color-charcoal)] truncate">
                          {p.code} — {p.name}
                        </p>
                        <p className="text-xs text-[var(--color-charcoal-light)]">
                          {p.category} • {p.metal.toUpperCase()} {p.purity} • Net {formatWeight(p.netWeight)}
                        </p>
                      </div>
                    </div>
                    <span className="badge-primary flex-shrink-0">{p.status}</span>
                  </div>
                ))}
            </div>
            <Pagination
              currentPage={productPickerPagination.currentPage}
              totalItems={productPickerPagination.totalItems}
              pageSize={productPickerPagination.pageSize}
              onPageChange={productPickerPagination.setCurrentPage}
              itemLabel="products"
              compact
            />
          </div>
        </div>
      )}
      {/* Finalize Bill — Select Template & Preview Modal */}
      {pendingFinalizeData && (() => {
        const confirmTotals = calculateBillTotals();
        const confirmTotalRounded = Math.round(confirmTotals.totalAmount);
        const confirmRawPaidRounded = Math.round(confirmTotals.rawPaidTotal);
        const isRoughEdit = Boolean(editingBill);
        const isRoughConfirm = isRoughEdit || pendingFinalizeData.billType === 'rough_estimate';
        const confirmExtraUdhari =
          isRoughConfirm && puraniUdhari.total > 0
            ? Math.min(puraniUdhari.total, Math.max(0, confirmRawPaidRounded - confirmTotalRounded))
            : 0;
        const confirmUpdatedPurani = isRoughConfirm
          ? Math.max(0, puraniUdhari.total - confirmExtraUdhari)
          : 0;

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-4">
            <div className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] px-5 py-4 shrink-0">
                <div>
                  <h2 className="text-lg sm:text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                    {isRoughEdit
                      ? `Select Template & Update #${editingBill?.billNumber}`
                      : `Select Bill Template & Finalize`}
                  </h2>
                  <p className="text-xs text-[var(--color-charcoal-light)] mt-0.5">
                    {pendingFinalizeData.billType === 'gst_invoice' ? 'GST Tax Invoice' : 'Rough Estimate'} •{' '}
                    {pendingFinalizeData.customerName} ({formatCurrency(confirmTotalRounded)})
                  </p>
                </div>
                <button
                  type="button"
                  disabled={finalizingSubmit}
                  onClick={() => {
                    closeTemplatePreview();
                    setPendingFinalizeData(null);
                  }}
                  className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)] p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-5 py-4 overflow-y-auto space-y-4 flex-1 min-h-0">
                {outOfStockWarnings.length > 0 && (
                  <div className="rounded-lg border border-orange-300 bg-orange-50 px-3.5 py-2.5 text-xs text-orange-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Stock Warning</p>
                      <p>
                        {outOfStockWarnings.map((w) => `Item #${w.idx + 1}: ${w.message}`).join(' • ')}
                      </p>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-ivory)]/60 p-3 text-xs">
                  <div>
                    <span className="text-[var(--color-charcoal-light)]">Total Amount</span>
                    <p className="text-sm font-bold text-[var(--color-charcoal)] tabular-nums">
                      {formatCurrency(confirmTotalRounded)}
                    </p>
                  </div>
                  <div>
                    <span className="text-[var(--color-charcoal-light)]">Paid Now</span>
                    <p className="text-sm font-bold text-[var(--color-success)] tabular-nums">
                      {formatCurrency(confirmRawPaidRounded)}
                    </p>
                  </div>
                  <div>
                    <span className="text-[var(--color-charcoal-light)]">
                      {!isRoughConfirm
                        ? 'Balance Due'
                        : confirmExtraUdhari > 0
                        ? 'Updated Purani Udhari'
                        : 'Balance / Udhari'}
                    </span>
                    <p className="text-sm font-bold text-[var(--color-primary)] tabular-nums">
                      {!isRoughConfirm
                        ? formatCurrency(Math.max(0, Math.round(confirmTotals.balanceDue)))
                        : confirmExtraUdhari > 0
                        ? formatCurrency(confirmUpdatedPurani)
                        : confirmTotals.balanceDue > 0
                        ? `${formatCurrency(Math.round(confirmTotals.balanceDue))} (${udhariPreview.ratePct}%${udhariRepaymentType === 'fixed_date' ? '' : '/mo'})`
                        : formatCurrency(0)}
                    </p>
                  </div>
                </div>

                <div>
                  <p className="text-sm font-semibold text-[var(--color-charcoal)] mb-2.5">
                    Choose which template to generate this bill in:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Option 1: Midnight Navy & Gold */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setBillTemplate('midnight_navy')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setBillTemplate('midnight_navy');
                        }
                      }}
                      className={cn(
                        'rounded-xl border-2 p-3 text-left transition-all cursor-pointer flex flex-col gap-2.5',
                        billTemplate === 'midnight_navy'
                          ? 'border-[#13203B] bg-[#13203B]/[0.03] shadow-sm'
                          : 'border-[var(--color-border)] hover:border-[#13203B]/50'
                      )}
                    >
                      <div className="rounded-lg border border-slate-300 bg-white overflow-hidden shadow-xs">
                        <div className="bg-[#13203B] px-2.5 py-2 border-b-2 border-[#C99A3B] flex items-center justify-between">
                          <div>
                            <div className="h-1 w-14 bg-[#C99A3B] rounded-full mb-1" />
                            <div className="h-2 w-20 bg-white rounded-sm" />
                          </div>
                          <div className="text-[9px] font-bold text-[#C99A3B] tracking-wide">
                            TAX INVOICE
                          </div>
                        </div>
                        <div className="p-2 space-y-1.5">
                          <div className="grid grid-cols-2 gap-1.5">
                            <div className="h-4 rounded bg-slate-100 border border-slate-200" />
                            <div className="h-4 rounded bg-slate-100 border border-slate-200" />
                          </div>
                          <div className="h-2 rounded-sm bg-[#13203B]" />
                          <div className="h-3 rounded-sm bg-slate-50 border border-slate-200" />
                          <div className="flex justify-end">
                            <div className="h-2.5 w-16 rounded-sm bg-[#13203B]" />
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-sm text-[var(--color-charcoal)]">
                            Midnight Navy &amp; Gold
                          </p>
                          <p className="text-[11px] text-[var(--color-charcoal-light)]">
                            Dark navy header, gold accents
                          </p>
                        </div>
                        {billTemplate === 'midnight_navy' && (
                          <CheckCircle className="w-5 h-5 text-[#13203B] shrink-0" />
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={previewingTemplate !== null}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenTemplatePreview('midnight_navy');
                        }}
                        className="btn-secondary text-xs py-1.5 w-full justify-center"
                      >
                        {previewingTemplate === 'midnight_navy' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                        Preview Bill PDF
                      </button>
                    </div>

                    {/* Option 2: Royal Maroon & Ivory */}
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => setBillTemplate('royal_maroon')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setBillTemplate('royal_maroon');
                        }
                      }}
                      className={cn(
                        'rounded-xl border-2 p-3 text-left transition-all cursor-pointer flex flex-col gap-2.5',
                        billTemplate === 'royal_maroon'
                          ? 'border-[#6B1222] bg-[#6B1222]/[0.03] shadow-sm'
                          : 'border-[var(--color-border)] hover:border-[#6B1222]/50'
                      )}
                    >
                      <div className="rounded-lg border-2 border-[#6B1222] bg-[#FFFDF7] p-1 shadow-xs">
                        <div className="border border-[#B8862E] overflow-hidden">
                          <div className="bg-[#6B1222] px-2 py-0.5 flex items-center justify-between text-[7px] font-bold text-white">
                            <span>BIS HALLMARKED</span>
                            <span>INVOICE</span>
                          </div>
                          <div className="py-1.5 px-2 text-center border-b border-[#B8862E]/40">
                            <div className="h-1 w-14 bg-[#B8862E] rounded-full mx-auto mb-1" />
                            <div className="h-2 w-24 bg-[#6B1222] rounded-sm mx-auto" />
                          </div>
                          <div className="p-1.5 space-y-1">
                            <div className="h-2 rounded-sm bg-[#6B1222]" />
                            <div className="h-3 rounded-sm bg-[#FAF4E8] border border-[#CEB288]" />
                            <div className="flex justify-end">
                              <div className="h-2.5 w-16 rounded-sm bg-[#6B1222]" />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-sm text-[var(--color-charcoal)]">
                            Royal Maroon &amp; Ivory
                          </p>
                          <p className="text-[11px] text-[var(--color-charcoal-light)]">
                            Double border, maroon &amp; cream
                          </p>
                        </div>
                        {billTemplate === 'royal_maroon' && (
                          <CheckCircle className="w-5 h-5 text-[#6B1222] shrink-0" />
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={previewingTemplate !== null}
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenTemplatePreview('royal_maroon');
                        }}
                        className="btn-secondary text-xs py-1.5 w-full justify-center"
                      >
                        {previewingTemplate === 'royal_maroon' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                        Preview Bill PDF
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[var(--color-border)] bg-[var(--color-ivory)]/60 px-5 py-3.5 shrink-0">
                <button
                  type="button"
                  disabled={finalizingSubmit}
                  onClick={() => {
                    closeTemplatePreview();
                    setPendingFinalizeData(null);
                  }}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={finalizingSubmit}
                  onClick={() => executeFinalizeBill(pendingFinalizeData, billTemplate)}
                  className={cn(
                    'btn-primary',
                    outOfStockWarnings.length > 0 && 'bg-amber-600 hover:bg-amber-700'
                  )}
                >
                  {finalizingSubmit ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {isRoughEdit ? 'Updating Bill...' : 'Finalizing Bill...'}
                    </>
                  ) : (
                    <>
                      <CheckCircle className="w-4 h-4" />
                      {isRoughEdit ? 'Confirm & Update Bill' : 'Confirm & Finalize Bill'}
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Live PDF Template Preview Modal */}
      {templatePreviewModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-3 sm:p-5"
          onClick={closeTemplatePreview}
        >
          <div
            className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-4xl w-full h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[var(--color-border)] shrink-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-heading font-semibold text-[var(--color-charcoal)]">
                  Bill Template Preview
                </h3>
                <div className="inline-flex rounded-lg border border-[var(--color-border)] bg-[var(--color-ivory)] p-0.5">
                  <button
                    type="button"
                    disabled={previewingTemplate !== null}
                    onClick={() => handleOpenTemplatePreview('midnight_navy')}
                    className={cn(
                      'px-2.5 py-1 rounded-md text-xs font-medium transition-colors',
                      templatePreviewModal.template === 'midnight_navy'
                        ? 'bg-[#13203B] text-white'
                        : 'text-[var(--color-charcoal-light)] hover:text-[var(--color-charcoal)]'
                    )}
                  >
                    Midnight Navy
                  </button>
                  <button
                    type="button"
                    disabled={previewingTemplate !== null}
                    onClick={() => handleOpenTemplatePreview('royal_maroon')}
                    className={cn(
                      'px-2.5 py-1 rounded-md text-xs font-medium transition-colors',
                      templatePreviewModal.template === 'royal_maroon'
                        ? 'bg-[#6B1222] text-white'
                        : 'text-[var(--color-charcoal-light)] hover:text-[var(--color-charcoal)]'
                    )}
                  >
                    Royal Maroon
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={templatePreviewModal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary text-xs px-2.5 py-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Open PDF
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setBillTemplate(templatePreviewModal.template);
                    closeTemplatePreview();
                  }}
                  className="btn-primary text-xs px-3 py-1.5"
                >
                  <CheckCircle className="w-3.5 h-3.5" />
                  Use This Template
                </button>
                <button
                  type="button"
                  onClick={closeTemplatePreview}
                  className="btn-ghost p-1"
                  aria-label="Close preview"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 min-h-0 bg-slate-100">
              <iframe
                src={templatePreviewModal.url}
                title="Bill Template PDF Preview"
                className="w-full h-full border-0"
              />
            </div>
          </div>
        </div>
      )}

      {/* New Customer Modal */}
      {showNewCustomerModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
          <div className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <form onSubmit={custHandleSubmit(handleCreateCustomer)} className="flex flex-col min-h-0 max-h-[90vh]">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 sm:px-6 py-4 shrink-0">
                <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                  New Customer
                </h2>
                <button
                  type="button"
                  disabled={savingCustomer}
                  onClick={() => setShowNewCustomerModal(false)}
                  className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)] p-1"
                  aria-label="Close new customer form"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-4 sm:px-6 py-5 overflow-y-auto flex-1 min-h-0">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="label">Name *</label>
                    <input
                      {...custRegister('name', { required: 'Name is required' })}
                      className={cn('input', custErrors.name && 'input-error')}
                      placeholder="Customer full name"
                    />
                    {custErrors.name && (
                      <p className="text-sm text-[var(--color-error)] mt-1">{custErrors.name.message}</p>
                    )}
                  </div>
                  <div>
                    <label className="label">Mobile *</label>
                    <input
                      {...custRegister('mobile', {
                        required: 'Mobile is required',
                        minLength: { value: 10, message: 'Invalid mobile' },
                      })}
                      className={cn('input', custErrors.mobile && 'input-error')}
                      placeholder="9876543210"
                    />
                    {custErrors.mobile && (
                      <p className="text-sm text-[var(--color-error)] mt-1">{custErrors.mobile.message}</p>
                    )}
                  </div>
                  <div>
                    <label className="label">Email</label>
                    <input
                      {...custRegister('email', {
                        pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Invalid email' },
                      })}
                      className={cn('input', custErrors.email && 'input-error')}
                      placeholder="customer@email.com"
                    />
                    {custErrors.email && (
                      <p className="text-sm text-[var(--color-error)] mt-1">{custErrors.email.message}</p>
                    )}
                  </div>
                  <div>
                    <label className="label">PAN</label>
                    <input {...custRegister('pan')} className="input" placeholder="ABCDE1234F" />
                  </div>
                  <div>
                    <label className="label">Aadhaar (Masked)</label>
                    <input {...custRegister('aadhaar')} className="input" placeholder="XXXX XXXX 1234" />
                  </div>
                  <div>
                    <label className="label">GSTIN</label>
                    <input {...custRegister('gstin')} className="input" placeholder="27ABCDE1234F1Z5" />
                  </div>
                  <div>
                    <label className="label">Branch</label>
                    <select {...custRegister('originatingBranchId')} className="input">
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label">Address</label>
                    <textarea {...custRegister('address')} className="input" rows={2} placeholder="Full address" />
                  </div>
                  <div>
                    <label className="label">City</label>
                    <input {...custRegister('city')} className="input" placeholder="Mumbai" />
                  </div>
                  <div>
                    <label className="label">State</label>
                    <input {...custRegister('state')} className="input" placeholder="Maharashtra" />
                  </div>
                  <div>
                    <label className="label">Pincode</label>
                    <input {...custRegister('pincode')} className="input" placeholder="400001" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="label">Notes</label>
                    <textarea {...custRegister('notes')} className="input" rows={3} placeholder="Additional notes..." />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-3 border-t border-[var(--color-border)] bg-[var(--color-ivory)]/60 px-4 sm:px-6 py-3.5 shrink-0">
                <button
                  type="button"
                  disabled={savingCustomer}
                  onClick={() => setShowNewCustomerModal(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={savingCustomer} className="btn-primary">
                  {savingCustomer ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    'Create Customer'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </MainLayout>
  );
}