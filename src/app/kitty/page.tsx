// Kitty Management Page - Schemes, Members, Collections, Redemption
'use client';

import React, { useEffect, useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useForm } from 'react-hook-form';
import {
  Plus,
  Edit,
  Trash2,
  Download,
  Eye,
  UserPlus,
  Calendar,
  Coins,
  ArrowRight,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Clock,
  Filter,
  Search,
  User,
  DollarSign,
  Award,
  ChevronLeft,
  ChevronRight,
  X,
  Loader2,
  Receipt,
  CreditCard,
  Package,
  AlertCircle,
} from 'lucide-react';
import { formatCurrency, formatDate, formatNumber, formatWeight, numberToWords } from '@/utils/format';
import { BillPdfBankDetails, BillPdfPayload, BillPdfTemplate, exportToExcel } from '@/utils/export';
import { toast } from 'react-hot-toast';
import { cn } from '@/utils/cn';
import {
  Customer,
  GoldRate,
  KittyMember,
  KittyScheme,
  KittyTransaction,
  NumberSequence,
  Product,
} from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useConfirm } from '@/context/ConfirmContext';
import { addDocument, fetchCollection, fetchDoc, updateDocument } from '@/lib/firestore-helpers';
import {
  BILL_CATEGORIES,
  BILL_METALS,
  BILL_PURITIES,
  BillItemCalcInput,
  LedgerEntryLike,
  MAX_DISCOUNT_PERCENT,
  UdhariSubEntryRecord,
  calculateBillItemTotals,
  calculateBillSummaryTotals,
  calculateUdhariPlanSchedule,
  computeCustomerOpenUdhari,
  formatSequentialBillNumber,
  uploadBillPdfToServerArchive,
} from '@/lib/billing-helpers';
import { Pagination, usePagination } from '@/components/ui/Pagination';

const EXTRA_PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'card', label: 'Card' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
] as const;

type RedemptionMode = 'purchase_item' | 'reduce_udhari' | 'udhari_and_purchase';

interface KittyLinkedBill {
  id: string;
  billNumber: string;
  type: 'gst_invoice' | 'rough_estimate';
  branchId: string;
  totalAmount: number;
  paidAmount: number;
}

interface RedemptionExtraPaymentRow {
  method: 'cash' | 'upi' | 'bank_transfer' | 'card' | 'cheque' | 'other';
  amount: number;
  reference: string;
  notes: string;
}

const createEmptyRedemptionItem = (): BillItemCalcInput => ({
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
});

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'card', label: 'Card' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
];

export default function KittyPage() {
  const { dataReady, user, firebaseUser, branchId, branches } = useAuth();
  const { confirm } = useConfirm();
  const [schemes, setSchemes] = useState<KittyScheme[]>([]);
  const [members, setMembers] = useState<KittyMember[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<KittyTransaction[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [goldRates, setGoldRates] = useState<GoldRate[]>([]);
  const [sequences, setSequences] = useState<NumberSequence[]>([]);
  const [billsList, setBillsList] = useState<KittyLinkedBill[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntryLike[]>([]);
  const [shopTerms, setShopTerms] = useState('');
  const [shopFooter, setShopFooter] = useState('');
  const [shopInfo, setShopInfo] = useState<{
    name?: string;
    tagline?: string;
    defaultBillTemplate?: BillPdfTemplate;
    address?: string;
    phone?: string;
    bankDetails?: BillPdfBankDetails;
  }>({});
  const [loading, setLoading] = useState(true);

  const loadKittyData = async () => {
    setLoading(true);
    try {
      const [sData, mData, cData, tData, prodData, ratesData, seqData, billsData, ledgerData, shopDoc] =
        await Promise.all([
          fetchCollection<KittyScheme>('kittySchemes'),
          fetchCollection<KittyMember>('kittyMembers'),
          fetchCollection<Customer>('customers'),
          fetchCollection<KittyTransaction>('kittyTransactions'),
          fetchCollection<Product>('products'),
          fetchCollection<GoldRate>('goldRates'),
          fetchCollection<NumberSequence>('numberSequences'),
          fetchCollection<KittyLinkedBill>('bills'),
          fetchCollection<LedgerEntryLike>('customerLedger'),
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
      setSchemes(sData);
      setMembers(mData);
      setCustomers(cData);
      setTransactions(tData);
      setProducts(prodData);
      setGoldRates(ratesData);
      setSequences(seqData);
      setBillsList(billsData);
      setLedgerEntries(ledgerData);
      setShopTerms((shopDoc?.terms || '').trim());
      setShopFooter((shopDoc?.invoiceFooter || '').trim());
      setShopInfo({
        name: (shopDoc?.name || '').trim(),
        tagline: (shopDoc?.tagline || '').trim(),
        defaultBillTemplate:
          shopDoc?.defaultBillTemplate === 'royal_maroon' ? 'royal_maroon' : 'midnight_navy',
        address: (shopDoc?.address || '').trim(),
        phone: (shopDoc?.phone || '').trim(),
        bankDetails: shopDoc?.bankDetails,
      });
    } catch {
      toast.error('Failed to load kitty data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!dataReady) return;
    loadKittyData();
  }, [dataReady]);
  const [activeTab, setActiveTab] = useState<'schemes' | 'members' | 'collections' | 'redemptions'>('schemes');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedScheme, setSelectedScheme] = useState<KittyScheme | null>(null);
  const [showSchemeModal, setShowSchemeModal] = useState(false);
  const [editingScheme, setEditingScheme] = useState<KittyScheme | null>(null);
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [editingMember, setEditingMember] = useState<KittyMember | null>(null);
  const [showCollectionModal, setShowCollectionModal] = useState(false);
  const [collectionMember, setCollectionMember] = useState<KittyMember | null>(null);
  const [showRedemptionModal, setShowRedemptionModal] = useState(false);
  const [redemptionMember, setRedemptionMember] = useState<KittyMember | null>(null);
  const [redemptionMode, setRedemptionMode] = useState<RedemptionMode>('purchase_item');
  const [redemptionBillType, setRedemptionBillType] = useState<'gst_invoice' | 'rough_estimate'>('gst_invoice');
  const [redemptionItems, setRedemptionItems] = useState<BillItemCalcInput[]>([createEmptyRedemptionItem()]);
  const [redHallmarkCharges, setRedHallmarkCharges] = useState<number>(0);
  const [redCadCharges, setRedCadCharges] = useState<number>(0);
  const [redBillDiscount, setRedBillDiscount] = useState<number>(0);
  const [redBillDiscountType, setRedBillDiscountType] = useState<'fixed' | 'percentage'>('fixed');
  const [redExtraPayments, setRedExtraPayments] = useState<RedemptionExtraPaymentRow[]>([]);
  const [redTargetUdhariId, setRedTargetUdhariId] = useState<string>('');
  const [redUdhariAdjustAmount, setRedUdhariAdjustAmount] = useState<number>(0);
  const [redUdhariInterestRate, setRedUdhariInterestRate] = useState<number>(0);
  const [redUdhariRepaymentType, setRedUdhariRepaymentType] = useState<'fixed_date' | 'monthly_emi'>('fixed_date');
  const [redUdhariMonths, setRedUdhariMonths] = useState<number>(3);
  const [redUdhariFixedDate, setRedUdhariFixedDate] = useState<string>('');
  const [redProductPickerIndex, setRedProductPickerIndex] = useState<number>(-1);
  const [redProductSearch, setRedProductSearch] = useState<string>('');
  const [redemptionNowMs, setRedemptionNowMs] = useState<number | null>(null);
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'matured' | 'closed'>('all');
  const [saving, setSaving] = useState(false);

  const { register: schemeRegister, handleSubmit: schemeHandleSubmit, reset: schemeReset, setValue: schemeSetValue, watch: schemeWatch, formState: { errors: schemeErrors } } = useForm<any>({
    defaultValues: {
      name: '',
      durationMonths: 15,
      installmentAmount: 0,
      installmentFrequency: 'monthly',
      startDate: '',
      endDate: '',
      eligibilityRules: '',
      maturityRules: '',
      benefitPolicy: '',
      bonusType: 'percent',
      bonusValue: 5,
      terms: '',
      branchId: 'branch_1',
      isActive: true,
    },
  });

  const { register: memberRegister, handleSubmit: memberHandleSubmit, reset: memberReset, setValue: memberSetValue, formState: { errors: memberErrors } } = useForm<any>({
    defaultValues: {
      schemeId: '',
      customerId: '',
      tokenNumber: '',
      joiningDate: '',
      expectedInstallments: 15,
      paidInstallments: 0,
      missedInstallments: 0,
      totalExpected: 0,
      totalPaid: 0,
      maturityDate: '',
      status: 'active',
    },
  });

  const { register: collRegister, handleSubmit: collHandleSubmit, reset: collReset, setValue: collSetValue, formState: { errors: collErrors } } = useForm({
    defaultValues: {
      memberId: '',
      amount: 0,
      method: 'cash',
      reference: '',
      installmentNumber: 1,
      notes: '',
    },
  });

  const {
    register: redRegister,
    handleSubmit: redHandleSubmit,
    reset: redReset,
    watch: redWatch,
    formState: { errors: redErrors },
  } = useForm({
    defaultValues: {
      memberId: '',
      amount: 0,
      notes: '',
    },
  });

  const handleNewScheme = () => {
    setEditingScheme(null);
    schemeReset({
      name: '',
      durationMonths: 15,
      installmentAmount: 0,
      installmentFrequency: 'monthly',
      startDate: '',
      endDate: '',
      eligibilityRules: '',
      maturityRules: '',
      benefitPolicy: '',
      bonusType: 'percent',
      bonusValue: 5,
      terms: '',
      branchId: branchId || branches[0]?.id || 'branch_1',
      isActive: true,
    });
    setShowSchemeModal(true);
  };

  const handleEditScheme = (scheme: KittyScheme) => {
    setEditingScheme(scheme);
    schemeReset({
      ...scheme,
      bonusType: scheme.bonusType || 'percent',
      bonusValue: scheme.bonusValue ?? 5,
      startDate: new Date(scheme.startDate).toISOString().split('T')[0],
      endDate: new Date(scheme.endDate).toISOString().split('T')[0],
    });
    setShowSchemeModal(true);
  };

  const calculateSchemeBonus = (member: KittyMember, scheme?: KittyScheme | null) => {
    const bonusType: 'percent' | 'fixed' = scheme?.bonusType === 'fixed' ? 'fixed' : 'percent';
    const rawVal =
      scheme?.bonusValue !== undefined && scheme?.bonusValue !== null && !Number.isNaN(Number(scheme.bonusValue))
        ? Number(scheme.bonusValue)
        : 5;
    const bonusValue = Math.max(0, rawVal);

    if (bonusType === 'fixed') {
      const bonus = Math.round(bonusValue);
      return {
        bonusType,
        bonusValue,
        bonus,
        label: 'Fixed Bonus',
      };
    }

    const baseAmount = Number(member.totalPaid || member.totalExpected || 0);
    const bonus = Math.round((baseAmount * bonusValue) / 100);
    return {
      bonusType,
      bonusValue,
      bonus,
      label: `Bonus (${bonusValue}%)`,
    };
  };

  const watchedDuration = Number(schemeWatch('durationMonths')) || 0;
  const watchedInstallment = Number(schemeWatch('installmentAmount')) || 0;
  const watchedBonusType = (schemeWatch('bonusType') as 'percent' | 'fixed') || 'percent';
  const watchedBonusValue = Math.max(0, Number(schemeWatch('bonusValue')) || 0);
  const schemePreviewDeposit = Math.max(0, Math.round(watchedDuration * watchedInstallment));
  const schemePreviewBonus =
    watchedBonusType === 'fixed'
      ? Math.round(watchedBonusValue)
      : Math.round((schemePreviewDeposit * watchedBonusValue) / 100);
  const schemePreviewTotalReceive = schemePreviewDeposit + schemePreviewBonus;

  const onSchemeSubmit = async (data: any) => {
    if (saving) return;
    const ok = await confirm({
      title: editingScheme ? 'Confirm Update Scheme' : 'Confirm Create Scheme',
      message: `${editingScheme ? 'Update' : 'Create'} kitty scheme "${data.name}" (${data.durationMonths} months × ${formatCurrency(Number(data.installmentAmount) || 0)})?`,
      confirmLabel: editingScheme ? 'Update Scheme' : 'Create Scheme',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const now = new Date();
      const payload = {
        ...data,
        durationMonths: Number(data.durationMonths),
        installmentAmount: Number(data.installmentAmount),
        bonusType: data.bonusType === 'fixed' ? 'fixed' : 'percent',
        bonusValue: Math.max(0, Number(data.bonusValue) || 0),
        startDate: new Date(data.startDate),
        endDate: new Date(data.endDate),
        updatedAt: now,
      };
      if (editingScheme) {
        await updateDocument('kittySchemes', editingScheme.id, payload);
        toast.success('Scheme updated!');
      } else {
        await addDocument('kittySchemes', { ...payload, createdAt: now });
        toast.success('Scheme created!');
      }
      setShowSchemeModal(false);
      setEditingScheme(null);
      await loadKittyData();
    } catch {
      toast.error('Failed to save scheme');
    } finally {
      setSaving(false);
    }
  };

  const handleNewMember = (scheme: KittyScheme) => {
    setSelectedScheme(scheme);
    setEditingMember(null);
    memberReset({
      schemeId: scheme.id,
      customerId: '',
      tokenNumber: `${scheme.name.substring(0, 3).toUpperCase()}-${new Date().getFullYear()}-${String(members.filter(m => m.schemeId === scheme.id).length + 1).padStart(3, '0')}`,
      joiningDate: new Date().toISOString().split('T')[0],
      expectedInstallments: scheme.durationMonths,
      paidInstallments: 0,
      missedInstallments: 0,
      totalExpected: scheme.durationMonths * scheme.installmentAmount,
      totalPaid: 0,
      maturityDate: new Date(scheme.endDate).toISOString().split('T')[0],
      status: 'active',
    });
    setShowMemberModal(true);
  };

  const handleEditMember = (member: KittyMember) => {
    setEditingMember(member);
    memberReset({
      ...member,
      joiningDate: new Date(member.joiningDate).toISOString().split('T')[0],
      maturityDate: new Date(member.maturityDate).toISOString().split('T')[0],
    });
    setShowMemberModal(true);
  };

  const onMemberSubmit = async (data: any) => {
    if (saving) return;
    if (data.status === 'closed' && editingMember?.status !== 'closed') {
      toast.error('Members can only be closed by processing redemption on the Redemptions tab');
      return;
    }
    const custName = customers.find((c) => c.id === data.customerId)?.name || 'member';
    const ok = await confirm({
      title: editingMember ? 'Confirm Update Member' : 'Confirm Add Member',
      message: `${editingMember ? 'Update' : 'Enroll'} "${custName}" (Token ${data.tokenNumber})?`,
      confirmLabel: editingMember ? 'Update Member' : 'Add Member',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const now = new Date();
      const payload = {
        ...data,
        expectedInstallments: Number(data.expectedInstallments),
        paidInstallments: Number(data.paidInstallments || 0),
        missedInstallments: Number(data.missedInstallments || 0),
        totalExpected: Number(data.totalExpected),
        totalPaid: Number(data.totalPaid || 0),
        joiningDate: new Date(data.joiningDate),
        maturityDate: new Date(data.maturityDate),
        updatedAt: now,
      };
      if (editingMember) {
        await updateDocument('kittyMembers', editingMember.id, payload);
        toast.success('Member updated!');
      } else {
        await addDocument('kittyMembers', { ...payload, createdAt: now });
        toast.success('Member added!');
      }
      setShowMemberModal(false);
      setEditingMember(null);
      await loadKittyData();
    } catch {
      toast.error('Failed to save member');
    } finally {
      setSaving(false);
    }
  };

  const handleCollection = (member: KittyMember) => {
    setCollectionMember(member);
    const scheme = schemes.find(s => s.id === member.schemeId);
    collReset({
      memberId: member.id,
      amount: scheme?.installmentAmount || 5000,
      method: 'cash',
      reference: '',
      installmentNumber: member.paidInstallments + 1,
      notes: '',
    });
    setShowCollectionModal(true);
  };

  const onCollectionSubmit = async (data: any) => {
    if (!collectionMember || saving) return;
    const custName = customers.find((c) => c.id === collectionMember.customerId)?.name || 'member';
    const ok = await confirm({
      title: 'Confirm Record Collection',
      message: `Record installment #${data.installmentNumber} of ${formatCurrency(Number(data.amount) || 0)} from ${custName}?`,
      confirmLabel: 'Record Collection',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const now = new Date();
      const amount = Number(data.amount);
      const newPaidInst = collectionMember.paidInstallments + 1;
      const newTotalPaid = collectionMember.totalPaid + amount;
      const newStatus = newPaidInst >= collectionMember.expectedInstallments ? 'matured' : collectionMember.status;
      const cust = customers.find(c => c.id === collectionMember.customerId);
      const activeBranchId = branchId || branches[0]?.id || 'branch_1';

      await addDocument('kittyTransactions', {
        schemeId: collectionMember.schemeId,
        memberId: collectionMember.id,
        type: 'installment',
        amount,
        installmentNumber: Number(data.installmentNumber),
        date: now,
        method: data.method,
        reference: data.reference || '',
        notes: data.notes || '',
        createdAt: now,
        createdBy: user?.uid || '',
      });

      await updateDocument('kittyMembers', collectionMember.id, {
        paidInstallments: newPaidInst,
        totalPaid: newTotalPaid,
        status: newStatus,
        updatedAt: now,
      });

      await addDocument('payments', {
        customerId: collectionMember.customerId,
        customerName: cust?.name || 'Customer',
        type: 'kitty',
        amount,
        method: data.method,
        reference: data.reference || '',
        referenceDoc: collectionMember.tokenNumber,
        date: now,
        branchId: activeBranchId,
        branchName: branches.find(b => b.id === activeBranchId)?.name || 'Main Branch',
        receivedBy: user?.displayName || 'Owner',
        status: 'completed',
        createdAt: now,
      });

      toast.success('Collection recorded!');
      setShowCollectionModal(false);
      setCollectionMember(null);
      await loadKittyData();
    } catch {
      toast.error('Failed to record collection');
    } finally {
      setSaving(false);
    }
  };

  const findMatchedOption = (options: string[], raw?: string) => {
    const val = (raw || '').trim();
    if (!val) return '';
    return options.find((o) => o.toLowerCase() === val.toLowerCase()) || val;
  };

  const updateRedemptionItem = (index: number, patch: Partial<BillItemCalcInput>) => {
    setRedemptionItems((prev) =>
      prev.map((it, idx) => {
        if (idx !== index) return it;
        const next = { ...it, ...patch };
        next.netWeight = Math.max(
          0,
          (Number(next.grossWeight) || 0) - (Number(next.stoneWeight) || 0)
        );
        return next;
      })
    );
  };

  const applyRedRateIfEmpty = (
    index: number,
    metalVal: string,
    purityVal: string,
    currentRate: number
  ) => {
    if (!metalVal || !purityVal || (Number(currentRate) || 0) > 0) return;
    const match = goldRates.find(
      (r) =>
        r.isActive &&
        r.metal.toLowerCase() === metalVal.toLowerCase() &&
        r.purity.toLowerCase() === purityVal.toLowerCase()
    );
    if (match?.rate) {
      updateRedemptionItem(index, { rate: match.rate });
    }
  };

  const selectRedemptionProduct = (index: number, product: Product) => {
    const matchedCategory = findMatchedOption(BILL_CATEGORIES, product.category);
    const matchedMetal = findMatchedOption(BILL_METALS, product.metal);
    const matchedPurity = findMatchedOption(BILL_PURITIES, product.purity);
    const activeRate =
      goldRates.find(
        (r) =>
          r.isActive &&
          r.metal.toLowerCase() === product.metal.toLowerCase() &&
          r.purity.toLowerCase() === product.purity.toLowerCase()
      )?.rate || product.purchaseRate || 0;

    updateRedemptionItem(index, {
      productCode: product.code,
      productId: product.id,
      category: matchedCategory,
      metal: matchedMetal,
      purity: matchedPurity,
      grossWeight: Number(product.grossWeight) || 0,
      stoneWeight: Number(product.stoneWeight) || 0,
      netWeight: Number(product.netWeight) || 0,
      huid: product.huid || '',
      rate: Number(activeRate) || 0,
    });
    toast.success(`Loaded ${product.code}`);
  };

  const handleRedProductCodeBlur = (index: number, code: string) => {
    const clean = code.trim();
    if (!clean) return;
    const product =
      products.find((p) => p.code.toLowerCase() === clean.toLowerCase() && p.status === 'available') ||
      products.find((p) => p.code.toLowerCase() === clean.toLowerCase());
    if (product) {
      selectRedemptionProduct(index, product);
    } else {
      toast.error('Product not found in inventory');
    }
  };

  const handleRedemption = (member: KittyMember) => {
    setRedemptionMember(member);
    const scheme = schemes.find((s) => s.id === member.schemeId);
    const { bonus } = calculateSchemeBonus(member, scheme);
    const defaultTotal = Math.round((Number(member.totalPaid) || 0) + bonus);
    const openUdhari = computeCustomerOpenUdhari(member.customerId, ledgerEntries);
    const now = Date.now();
    const defaultDue = new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    redReset({
      memberId: member.id,
      amount: defaultTotal,
      notes: 'Maturity redemption with bonus',
    });
    setRedemptionMode('purchase_item');
    setRedemptionBillType('gst_invoice');
    setRedemptionItems([createEmptyRedemptionItem()]);
    setRedHallmarkCharges(0);
    setRedCadCharges(0);
    setRedBillDiscount(0);
    setRedBillDiscountType('fixed');
    setRedExtraPayments([]);
    setRedTargetUdhariId(openUdhari.openItems[0]?.id || '');
    setRedUdhariAdjustAmount(Math.min(defaultTotal, openUdhari.total));
    setRedUdhariInterestRate(0);
    setRedUdhariRepaymentType('fixed_date');
    setRedUdhariMonths(3);
    setRedUdhariFixedDate(defaultDue);
    setRedemptionNowMs(now);
    setRedProductPickerIndex(-1);
    setRedProductSearch('');
    setShowRedemptionModal(true);
  };

  const watchedRedAmount = Math.max(0, Math.round(Number(redWatch('amount')) || 0));
  const redOpenUdhari = redemptionMember
    ? computeCustomerOpenUdhari(redemptionMember.customerId, ledgerEntries)
    : { customerId: '', total: 0, openItems: [] };
  const effectiveUdhariAdjust =
    redemptionMode === 'reduce_udhari'
      ? Math.min(watchedRedAmount, redOpenUdhari.total)
      : redemptionMode === 'udhari_and_purchase'
      ? Math.min(
          Math.max(0, Math.round(Number(redUdhariAdjustAmount) || 0)),
          watchedRedAmount,
          redOpenUdhari.total
        )
      : 0;
  const kittyItemCredit =
    redemptionMode === 'reduce_udhari'
      ? 0
      : Math.max(0, watchedRedAmount - effectiveUdhariAdjust);
  const isRedGstBill = redemptionBillType === 'gst_invoice';
  const redExtraPaidTotal = redExtraPayments.reduce(
    (sum, p) => sum + (Number(p.amount) || 0),
    0
  );
  const redBillTotals = calculateBillSummaryTotals({
    items: redemptionItems,
    isGstBill: isRedGstBill,
    hallmarkCharges: redHallmarkCharges,
    cadCharges: redCadCharges,
    billDiscount: redBillDiscount,
    billDiscountType: redBillDiscountType,
    paidAmount: kittyItemCredit + redExtraPaidTotal,
  });
  const redBillTotalRounded = Math.round(redBillTotals.totalAmount);
  const kittyAppliedToBill =
    redemptionMode === 'reduce_udhari' ? 0 : Math.min(redBillTotalRounded, kittyItemCredit);
  const redRemainingAfterKitty = Math.max(0, redBillTotalRounded - kittyAppliedToBill);
  const redBillBalanceDue =
    redemptionMode === 'reduce_udhari'
      ? 0
      : Math.max(0, Math.round(redBillTotalRounded - kittyAppliedToBill - redExtraPaidTotal));
  const effectivePuraniUdhariAfterAdjust = Math.max(
    0,
    redOpenUdhari.total - effectiveUdhariAdjust
  );
  const redUdhariPreview = calculateUdhariPlanSchedule({
    principalRaw: redBillBalanceDue,
    interestRate: redUdhariInterestRate,
    repaymentType: redUdhariRepaymentType,
    months: redUdhariMonths,
    fixedDate: redUdhariFixedDate,
    baseMs: redemptionNowMs,
  });

  const onRedemptionSubmit = async (data: {
    memberId: string;
    amount: number;
    notes: string;
  }) => {
    if (!redemptionMember || saving) return;
    const cust = customers.find((c) => c.id === redemptionMember.customerId);
    const custName = cust?.name || 'Member';
    const redAmount = Math.max(0, Math.round(Number(data.amount) || 0));
    if (redAmount <= 0) {
      toast.error('Redemption amount must be greater than 0');
      return;
    }

    if (redemptionMode === 'reduce_udhari') {
      if (redOpenUdhari.total <= 0) {
        toast.error('This customer has no open Udhari to reduce');
        return;
      }
      if (redAmount > redOpenUdhari.total) {
        toast.error(
          'Open Udhari is less than Redemption Amount. Use "Reduce Udhari + Purchase Item" so remaining value is given via a shop item.'
        );
        return;
      }
    }

    if (redemptionMode === 'udhari_and_purchase') {
      if (redOpenUdhari.total <= 0) {
        toast.error('This customer has no open Udhari');
        return;
      }
      if (effectiveUdhariAdjust <= 0) {
        toast.error('Enter Udhari adjustment amount greater than 0');
        return;
      }
      if (kittyItemCredit <= 0) {
        toast.error('Remaining amount for shop purchase is ₹0. Choose "Reduce Current Udhari" instead.');
        return;
      }
    }

    const includesPurchase = redemptionMode !== 'reduce_udhari';
    if (includesPurchase) {
      if (redemptionItems.length === 0) {
        toast.error('Add at least one item from the shop');
        return;
      }
      for (let i = 0; i < redemptionItems.length; i++) {
        const it = redemptionItems[i];
        if (!it.category || !it.metal || !it.purity) {
          toast.error(`Item #${i + 1}: Category, Metal, and Purity are required`);
          return;
        }
        if ((Number(it.grossWeight) || 0) <= 0 && (Number(it.rate) || 0) <= 0) {
          toast.error(`Item #${i + 1}: Enter weight or rate`);
          return;
        }
      }
      if (redBillTotalRounded < kittyItemCredit) {
        toast.error(
          `Item bill total (${formatCurrency(redBillTotalRounded)}) must be at least ${formatCurrency(kittyItemCredit)} — cash cannot be refunded in Kitty redemption.`
        );
        return;
      }
      if (redExtraPayments.some((p) => (Number(p.amount) || 0) <= 0)) {
        toast.error('Each extra payment row must be greater than 0');
        return;
      }
      if (redExtraPaidTotal > redRemainingAfterKitty + 0.01) {
        toast.error('Extra payment cannot exceed the remaining balance after Kitty adjustment');
        return;
      }
      if (redBillBalanceDue > 0 && redUdhariRepaymentType === 'fixed_date' && !redUdhariFixedDate) {
        toast.error('Please select a fixed due date for remaining Udhari balance');
        return;
      }
    }

    const confirmMsg =
      redemptionMode === 'reduce_udhari'
        ? `Adjust ${formatCurrency(redAmount)} from ${custName}'s open Udhari (${redemptionMember.tokenNumber})? No cash will be paid out.`
        : redemptionMode === 'udhari_and_purchase'
        ? `Adjust ${formatCurrency(effectiveUdhariAdjust)} against Udhari and apply ${formatCurrency(kittyItemCredit)} toward a ${isRedGstBill ? 'GST Invoice' : 'Rough Estimate'} (${formatCurrency(redBillTotalRounded)}) for ${custName}?`
        : redBillBalanceDue > 0
        ? `Redeem ${formatCurrency(kittyItemCredit)} toward ${isRedGstBill ? 'GST Invoice' : 'Rough Estimate'} (${formatCurrency(redBillTotalRounded)}) for ${custName}? Remaining ${formatCurrency(redBillBalanceDue)} will be added to Udhari.`
        : `Redeem ${formatCurrency(kittyItemCredit)} toward ${isRedGstBill ? 'GST Invoice' : 'Rough Estimate'} (${formatCurrency(redBillTotalRounded)}) for ${custName}?`;

    const ok = await confirm({
      title: 'Confirm Process Redemption',
      message: confirmMsg,
      confirmLabel: 'Process Redemption',
    });
    if (!ok) return;

    setSaving(true);
    try {
      const now = new Date();
      const memberScheme = schemes.find((s) => s.id === redemptionMember.schemeId);
      const activeBranchId = memberScheme?.branchId || branchId || branches[0]?.id || 'branch_1';
      const activeBranch = branches.find((b) => b.id === activeBranchId) || branches[0];
      const activeBranchName = activeBranch?.name || 'Main Branch';

      let createdBillId = '';
      let createdBillNumber = '';
      let uploadResult: { ok: boolean; fileId?: string; fileName?: string; error?: string } = {
        ok: true,
      };

      // Simulate remaining balances on existing open credits after applying effectiveUdhariAdjust
      const remainingCreditMap = new Map<string, number>();
      for (const item of redOpenUdhari.openItems) {
        remainingCreditMap.set(item.id, item.remaining);
      }
      let targetOpen = redTargetUdhariId
        ? redOpenUdhari.openItems.find((o) => o.id === redTargetUdhariId)
        : redOpenUdhari.openItems[0];
      if (!targetOpen && redOpenUdhari.openItems.length > 0) {
        targetOpen = redOpenUdhari.openItems[0];
      }

      if (effectiveUdhariAdjust > 0) {
        let leftToApply = effectiveUdhariAdjust;
        if (targetOpen) {
          const cur = remainingCreditMap.get(targetOpen.id) || 0;
          const used = Math.min(leftToApply, cur);
          remainingCreditMap.set(targetOpen.id, Math.max(0, cur - used));
          leftToApply -= used;
        }
        for (const item of redOpenUdhari.openItems) {
          if (leftToApply <= 0) break;
          const cur = remainingCreditMap.get(item.id) || 0;
          if (cur <= 0) continue;
          const used = Math.min(leftToApply, cur);
          remainingCreditMap.set(item.id, Math.max(0, cur - used));
          leftToApply -= used;
        }
      }

      const stillOpenItemsAfterAdjust = redOpenUdhari.openItems.filter(
        (item) => (remainingCreditMap.get(item.id) || 0) > 0
      );
      const effectivePuraniAfterAdjust = stillOpenItemsAfterAdjust.reduce(
        (s, item) => s + (remainingCreditMap.get(item.id) || 0),
        0
      );

      if (includesPurchase) {
        const seq = sequences.find(
          (s) => s.branchId === activeBranchId && s.series === redemptionBillType
        );
        const nextNum = seq
          ? (Number(seq.lastNumber) || 0) + 1
          : billsList.filter((b) => b.branchId === activeBranchId && b.type === redemptionBillType)
              .length + 1;
        const rawPrefix = seq
          ? seq.prefix ?? ''
          : isRedGstBill
          ? activeBranch?.invoicePrefix ?? ''
          : activeBranch?.estimatePrefix ?? '';
        createdBillNumber = formatSequentialBillNumber(rawPrefix, nextNum);

        if (seq) {
          await updateDocument('numberSequences', seq.id, { lastNumber: nextNum, updatedAt: now });
        } else {
          await addDocument('numberSequences', {
            branchId: activeBranchId,
            series: redemptionBillType,
            prefix: rawPrefix.trim(),
            lastNumber: nextNum,
            updatedAt: now,
          });
        }

        const totalPaidOnBill = Math.round(kittyAppliedToBill + redExtraPaidTotal);
        const billNotesCombined = [
          `Kitty Redemption (${redemptionMember.tokenNumber})`,
          data.notes?.trim() || '',
        ]
          .filter(Boolean)
          .join(' • ');

        const udhariSummaryText =
          redBillBalanceDue > 0
            ? redUdhariRepaymentType === 'monthly_emi'
              ? `Balance Rs. ${redBillBalanceDue.toLocaleString('en-IN')} | Biyaj ${redUdhariPreview.ratePct}%/mo | EMI Rs. ${redUdhariPreview.emiAmount.toLocaleString('en-IN')} x ${redUdhariPreview.monthsCount} mos (Payable Rs. ${redUdhariPreview.totalPayable.toLocaleString('en-IN')})`
              : `Balance Rs. ${redBillBalanceDue.toLocaleString('en-IN')} | Biyaj ${redUdhariPreview.ratePct}% | Due ${redUdhariFixedDate || '30 days'} (Payable Rs. ${redUdhariPreview.totalPayable.toLocaleString('en-IN')})`
            : undefined;

        const redState = activeBranch?.state || '';
        const redStateCode = activeBranch?.stateCode || '';
        const redAddress = [
          activeBranch?.address || shopInfo.address,
          activeBranch?.city,
          redState,
        ]
          .filter(Boolean)
          .join(', ');

        const pdfPayload: BillPdfPayload = {
          billType: redemptionBillType,
          template: shopInfo.defaultBillTemplate || 'midnight_navy',
          billNumber: createdBillNumber,
          dateStr: now.toLocaleDateString('en-IN'),
          statusLabel: 'Finalized',
          shopName: shopInfo.name || activeBranchName,
          shopTagline: shopInfo.tagline || undefined,
          branchName: activeBranchName,
          branchAddress: redAddress || undefined,
          branchState: redState || undefined,
          branchStateCode: redStateCode || undefined,
          placeOfSupply: redState
            ? `${redState}${redStateCode ? ` (${redStateCode})` : ''}`
            : redStateCode || undefined,
          branchPhone: activeBranch?.phone || shopInfo.phone || undefined,
          branchGstin: activeBranch?.gstin,
          bankDetails: shopInfo.bankDetails,
          customerName: cust?.name || custName,
          customerMobile: cust?.mobile || '',
          customerAddress: cust?.address,
          customerPan: cust?.pan,
          customerGstin: cust?.gstin,
          items: redemptionItems.map((it) => {
            const calc = calculateBillItemTotals(it, isRedGstBill);
            const otherAmt = (it.otherCharges || []).reduce(
              (s, oc) => s + (Number(oc.amount) || 0),
              0
            );
            return {
              productCode: it.productCode,
              huid: it.huid,
              category: it.category || 'Item',
              metal: it.metal || '',
              purity: it.purity || '',
              grossWeight: Number(it.grossWeight) || 0,
              stoneWeight: Number(it.stoneWeight) || 0,
              netWeight: calc.netWeight,
              rate: Number(it.rate) || 0,
              metalValue: calc.metalValue,
              makingAmount: calc.makingAmount,
              makingCharges: it.makingCharges,
              makingType: it.makingType,
              otherChargesAmount: otherAmt,
              discountAmount: calc.discountAmount,
              taxableValue: calc.taxableValue,
              totalAmount: calc.totalAmount,
            };
          }),
          payments: [
            {
              method: 'KITTY REDEMPTION',
              amount: kittyAppliedToBill,
              reference: redemptionMember.tokenNumber,
            },
            ...redExtraPayments.map((p) => ({
              method: p.method,
              amount: Number(p.amount) || 0,
              reference: p.reference,
            })),
          ],
          subtotal: redBillTotals.subtotal,
          hallmarkCharges: redBillTotals.hallmarkCharges,
          cadCharges: redBillTotals.cadCharges,
          totalDiscount: redBillTotals.totalDiscount,
          taxableValue: redBillTotals.taxableValue,
          cgst: redBillTotals.cgst,
          sgst: redBillTotals.sgst,
          igst: redBillTotals.igst,
          totalTax: redBillTotals.totalTax,
          totalAmount: redBillTotals.totalAmount,
          paidAmount: totalPaidOnBill,
          balanceDue: redBillBalanceDue,
          previousUdhari:
            !isRedGstBill && effectivePuraniAfterAdjust > 0
              ? effectivePuraniAfterAdjust
              : undefined,
          udhariSummary: udhariSummaryText,
          notes: billNotesCombined,
          terms: shopTerms || undefined,
          invoiceFooter: shopFooter || undefined,
        };

        uploadResult = await uploadBillPdfToServerArchive({
          firebaseUser,
          payload: pdfPayload,
          billNumber: createdBillNumber,
          customerName: cust?.name || custName,
        });

        createdBillId = await addDocument('bills', {
          billNumber: createdBillNumber,
          type: redemptionBillType,
          branchId: activeBranchId,
          customerId: redemptionMember.customerId,
          customerName: cust?.name || custName,
          customerMobile: cust?.mobile || '',
          items: redemptionItems,
          subtotal: Math.round(redBillTotals.subtotal),
          hallmarkCharges: Number(redBillTotals.hallmarkCharges.toFixed(2)),
          cadCharges: Number(redBillTotals.cadCharges.toFixed(2)),
          totalDiscount: Math.round(redBillTotals.totalDiscount),
          taxableValue: Math.round(redBillTotals.taxableValue),
          cgst: Number(redBillTotals.cgst.toFixed(2)),
          sgst: Number(redBillTotals.sgst.toFixed(2)),
          igst: Number(redBillTotals.igst.toFixed(2)),
          totalTax: Number(redBillTotals.totalTax.toFixed(2)),
          totalAmount: redBillTotalRounded,
          amountInWords: numberToWords(redBillTotalRounded),
          paidAmount: totalPaidOnBill,
          balanceDue: redBillBalanceDue,
          ...(effectivePuraniAfterAdjust > 0 && !isRedGstBill
            ? { previousUdhari: effectivePuraniAfterAdjust }
            : {}),
          kittyRedemptionAmount: kittyAppliedToBill,
          kittyTokenNumber: redemptionMember.tokenNumber,
          status: 'finalized',
          notes: billNotesCombined,
          terms: shopTerms,
          invoiceFooter: shopFooter,
          billTemplate: shopInfo.defaultBillTemplate || 'midnight_navy',
          driveFileId: uploadResult.fileId || '',
          driveFileName: uploadResult.fileName || '',
          createdAt: now,
          updatedAt: now,
          finalizedAt: now,
          finalizedBy: user?.uid || '',
        });

        for (const item of redemptionItems) {
          if (!item.productId) continue;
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
            notes: `Sold via Kitty Redemption #${createdBillNumber} (${redemptionMember.tokenNumber})`,
            createdAt: now,
            createdBy: user?.uid || '',
          });
        }

        await addDocument('payments', {
          billId: createdBillId,
          customerId: redemptionMember.customerId,
          customerName: cust?.name || custName,
          type: 'kitty_redemption',
          amount: kittyAppliedToBill,
          method: 'kitty_adjustment',
          reference: redemptionMember.tokenNumber,
          referenceDoc: createdBillNumber,
          date: now,
          branchId: activeBranchId,
          branchName: activeBranchName,
          receivedBy: user?.displayName || 'Owner',
          status: 'completed',
          notes: `Kitty maturity credit applied to ${createdBillNumber}`,
          createdAt: now,
        });

        for (const p of redExtraPayments) {
          await addDocument('payments', {
            billId: createdBillId,
            customerId: redemptionMember.customerId,
            customerName: cust?.name || custName,
            type: 'sale',
            amount: Number(p.amount),
            method: p.method,
            reference: p.reference || '',
            referenceDoc: createdBillNumber,
            date: now,
            branchId: activeBranchId,
            branchName: activeBranchName,
            receivedBy: user?.displayName || 'Owner',
            status: 'completed',
            notes: p.notes || `Extra payment on Kitty Redemption #${createdBillNumber}`,
            createdAt: now,
          });
        }
      }

      if (effectiveUdhariAdjust > 0) {
        const balanceAfterAdjust = Math.max(0, redOpenUdhari.total - effectiveUdhariAdjust);
        await addDocument('payments', {
          customerId: redemptionMember.customerId,
          customerName: cust?.name || custName,
          type: 'kitty_redemption',
          amount: effectiveUdhariAdjust,
          method: 'udhari_adjustment',
          reference: redemptionMember.tokenNumber,
          referenceDoc: targetOpen
            ? `Udhari (${targetOpen.billNumber})`
            : `Kitty ${redemptionMember.tokenNumber}`,
          date: now,
          branchId: activeBranchId,
          branchName: activeBranchName,
          receivedBy: user?.displayName || 'Owner',
          status: 'completed',
          notes: data.notes || `Udhari reduced via Kitty Redemption (${redemptionMember.tokenNumber})`,
          createdAt: now,
        });

        await addDocument('customerLedger', {
          customerId: redemptionMember.customerId,
          customerName: cust?.name || custName,
          customerMobile: cust?.mobile || '',
          branchId: activeBranchId,
          type: 'debit',
          description: targetOpen
            ? `Kitty Redemption (${redemptionMember.tokenNumber}) - Udhari Adjusted (${targetOpen.billNumber})`
            : `Kitty Redemption (${redemptionMember.tokenNumber}) - Udhari Adjusted`,
          udhariId: targetOpen?.id || undefined,
          billNumber: targetOpen?.billNumber || undefined,
          amount: effectiveUdhariAdjust,
          balance: balanceAfterAdjust,
          referenceId: createdBillId || redemptionMember.id,
          referenceType: 'kitty_redemption',
          date: now,
          status: 'completed',
          notes: data.notes || '',
          createdAt: now,
          createdBy: user?.uid || '',
        });
      }

      if (includesPurchase && redBillBalanceDue > 0) {
        const dueDate =
          redUdhariPreview.dueDate || new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        const scheduleSummary =
          redUdhariRepaymentType === 'monthly_emi'
            ? `Monthly EMI ${formatCurrency(redUdhariPreview.emiAmount)} × ${redUdhariPreview.monthsCount} mos`
            : `Fixed Date (${formatDate(dueDate)})`;
        const biyajNote =
          redUdhariPreview.ratePct > 0
            ? `Biyaj ${redUdhariPreview.ratePct}%${
                redUdhariRepaymentType === 'fixed_date' ? '' : '/mo'
              } (+${formatCurrency(redUdhariPreview.interestAmount)}) • ${scheduleSummary}`
            : scheduleSummary;

        const itemsSummary = redemptionItems
          .map((it) => {
            const mp = [it.metal, it.purity].filter(Boolean).join(' ');
            const wt = Number(it.netWeight) || 0;
            return `${it.category || 'Item'}${
              mp ? ` (${mp}, ${wt.toFixed(3)}g)` : ` (${wt.toFixed(3)}g)`
            }`;
          })
          .join(', ');

        const totalPaidOnBill = Math.round(kittyAppliedToBill + redExtraPaidTotal);
        const newSubEntry: UdhariSubEntryRecord = {
          id: createdBillId,
          billId: createdBillId,
          billNumber: createdBillNumber,
          billType: redemptionBillType,
          date: now,
          billTotal: redBillTotalRounded,
          paidAtBilling: totalPaidOnBill,
          principalAmount: redBillBalanceDue,
          interestRate: redUdhariPreview.ratePct,
          interestAmount: redUdhariPreview.interestAmount,
          amount: redUdhariPreview.totalPayable,
          repaymentType: redUdhariRepaymentType,
          ...(redUdhariRepaymentType === 'fixed_date'
            ? {}
            : { durationMonths: redUdhariPreview.monthsCount }),
          ...(redUdhariPreview.emiAmount ? { emiAmount: redUdhariPreview.emiAmount } : {}),
          dueDate,
          itemsSummary,
          notes: `Kitty ${redemptionMember.tokenNumber} • ${biyajNote}`,
        };

        const existingOpenCredit =
          !isRedGstBill && stillOpenItemsAfterAdjust.length > 0
            ? ledgerEntries.find((l) => l.id === stillOpenItemsAfterAdjust[0].id)
            : undefined;

        if (existingOpenCredit) {
          const existingOrigBill = billsList.find(
            (b) =>
              b.id === existingOpenCredit.referenceId ||
              (existingOpenCredit.billNumber && b.billNumber === existingOpenCredit.billNumber)
          );
          const seedBreakdown: UdhariSubEntryRecord[] =
            existingOpenCredit.udhariBreakdown && existingOpenCredit.udhariBreakdown.length > 0
              ? existingOpenCredit.udhariBreakdown
              : [
                  {
                    id: existingOpenCredit.referenceId || existingOpenCredit.id,
                    billId: existingOpenCredit.referenceId || '',
                    billNumber:
                      existingOpenCredit.billNumber ||
                      existingOpenCredit.description ||
                      'Udhari',
                    billType: existingOrigBill?.type || 'gst_invoice',
                    date: existingOpenCredit.date || now,
                    billTotal:
                      Number(
                        existingOrigBill?.totalAmount ??
                          existingOpenCredit.principalAmount ??
                          existingOpenCredit.amount
                      ) || 0,
                    paidAtBilling: Number(existingOrigBill?.paidAmount) || 0,
                    principalAmount:
                      Number(existingOpenCredit.principalAmount ?? existingOpenCredit.amount) || 0,
                    interestRate: Number(existingOpenCredit.interestRate) || 0,
                    interestAmount: Number(existingOpenCredit.interestAmount) || 0,
                    amount: Number(existingOpenCredit.amount) || 0,
                    repaymentType:
                      existingOpenCredit.repaymentType === 'monthly_emi'
                        ? 'monthly_emi'
                        : 'fixed_date',
                    ...(existingOpenCredit.durationMonths
                      ? { durationMonths: existingOpenCredit.durationMonths }
                      : {}),
                    ...(existingOpenCredit.emiAmount
                      ? { emiAmount: existingOpenCredit.emiAmount }
                      : {}),
                    dueDate: existingOpenCredit.dueDate || existingOpenCredit.date || now,
                    itemsSummary: existingOpenCredit.itemsSummary || '',
                    notes: existingOpenCredit.notes || '',
                  },
                ];

          const mergedBreakdown = [...seedBreakdown, newSubEntry];
          const mergedAmount = (Number(existingOpenCredit.amount) || 0) + redUdhariPreview.totalPayable;
          const mergedPrincipal =
            (Number(existingOpenCredit.principalAmount ?? existingOpenCredit.amount) || 0) +
            redBillBalanceDue;
          const mergedInterest =
            (Number(existingOpenCredit.interestAmount) || 0) + redUdhariPreview.interestAmount;
          const mergedBalance =
            (Number(existingOpenCredit.balance ?? existingOpenCredit.amount) || 0) +
            redUdhariPreview.totalPayable;
          const mergedItemsSummary = [existingOpenCredit.itemsSummary, itemsSummary]
            .filter(Boolean)
            .join(' | ');
          const billListLabel = mergedBreakdown
            .map((b) => b.billNumber)
            .filter(Boolean)
            .join(', ');
          const mergedDescription = `Combined Udhari (${mergedBreakdown.length} bills: ${billListLabel})`;
          const mergedNotes = [existingOpenCredit.notes, `+${createdBillNumber}: ${biyajNote}`]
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
        } else {
          await addDocument('customerLedger', {
            customerId: redemptionMember.customerId,
            customerName: cust?.name || custName,
            customerMobile: cust?.mobile || '',
            branchId: activeBranchId,
            type: 'credit',
            description: `${isRedGstBill ? 'GST Bill' : 'Estimate'} #${createdBillNumber} (Kitty ${
              redemptionMember.tokenNumber
            })`,
            itemsSummary,
            principalAmount: redBillBalanceDue,
            interestRate: redUdhariPreview.ratePct,
            interestAmount: redUdhariPreview.interestAmount,
            repaymentType: redUdhariRepaymentType,
            durationMonths:
              redUdhariRepaymentType === 'fixed_date' ? undefined : redUdhariPreview.monthsCount,
            emiAmount: redUdhariPreview.emiAmount || undefined,
            amount: redUdhariPreview.totalPayable,
            balance: redUdhariPreview.totalPayable,
            referenceId: createdBillId,
            referenceType: 'bill',
            billNumber: createdBillNumber,
            date: now,
            dueDate,
            finalDueDate: redUdhariPreview.finalDueDate || dueDate,
            notes: `Kitty Redemption ${redemptionMember.tokenNumber} • ${biyajNote}`,
            udhariBreakdown: [newSubEntry],
            status: 'upcoming',
            createdAt: now,
            createdBy: user?.uid || '',
          });
        }
      }

      await addDocument('kittyTransactions', {
        schemeId: redemptionMember.schemeId,
        memberId: redemptionMember.id,
        type: 'redemption',
        amount: redAmount,
        date: now,
        method: redemptionMode === 'reduce_udhari' ? 'udhari_adjustment' : 'kitty_adjustment',
        reference: redemptionMember.tokenNumber,
        billId: createdBillId,
        billNumber: createdBillNumber,
        redemptionMode,
        udhariAdjustedAmount: effectiveUdhariAdjust,
        purchaseAppliedAmount: kittyAppliedToBill,
        notes: data.notes || '',
        createdAt: now,
        createdBy: user?.uid || '',
      });

      await updateDocument('kittyMembers', redemptionMember.id, {
        status: 'closed',
        updatedAt: now,
      });

      if (includesPurchase) {
        if (uploadResult.ok) {
          toast.success(`Redemption processed & Bill #${createdBillNumber} created!`);
        } else {
          toast.success(`Redemption processed & Bill #${createdBillNumber} saved!`);
          if (uploadResult.error) {
            toast.error(`PDF upload failed: ${uploadResult.error}`);
          }
        }
      } else {
        toast.success(`Redemption processed — Udhari reduced by ${formatCurrency(effectiveUdhariAdjust)}!`);
      }

      setShowRedemptionModal(false);
      setRedemptionMember(null);
      await loadKittyData();
    } catch {
      toast.error('Failed to process redemption');
    } finally {
      setSaving(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const badges: Record<string, string> = {
      active: 'badge-primary',
      matured: 'badge-success',
      closed: 'badge-neutral',
      defaulted: 'badge-error',
    };
    return badges[status] || 'badge-neutral';
  };

  const getMemberCount = (schemeId: string) => members.filter(m => m.schemeId === schemeId).length;
  const getTotalCollected = (schemeId: string) => members.filter(m => m.schemeId === schemeId).reduce((sum, m) => sum + m.totalPaid, 0);

  const filteredSchemes = schemes.filter(s =>
    s.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const filteredMembers = members.filter(m => {
    const cust = customers.find(c => c.id === m.customerId);
    return (filterStatus === 'all' || m.status === filterStatus) &&
      (!searchQuery || cust?.name.toLowerCase().includes(searchQuery.toLowerCase()) || m.tokenNumber.toLowerCase().includes(searchQuery.toLowerCase()));
  });

  const schemeMembersList = selectedScheme
    ? filteredMembers.filter((m) => m.schemeId === selectedScheme.id)
    : [];
  const installmentTransactions = transactions
    .filter((t) => t.type === 'installment')
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const maturedMembersList = members.filter((m) => m.status === 'matured');
  const closedMembersList = members.filter((m) => m.status === 'closed');

  const schemesPagination = usePagination(filteredSchemes, 10);
  const membersPagination = usePagination(schemeMembersList, 10);
  const collectionsPagination = usePagination(installmentTransactions, 10);
  const redemptionsPagination = usePagination(maturedMembersList, 10);
  const closedRedemptionsPagination = usePagination(closedMembersList, 10);

  // Summary stats
  const stats = {
    activeSchemes: schemes.filter(s => s.isActive).length,
    totalMembers: members.filter(m => m.status === 'active').length,
    totalCollected: members.reduce((sum, m) => sum + m.totalPaid, 0),
    maturedMembers: members.filter(m => m.status === 'matured').length,
    pendingCollections: members.filter(m => m.status === 'active' && m.paidInstallments < m.expectedInstallments).length,
  };

  return (
    <MainLayout pageLoading={loading} loadingLabel="Kitty">
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-heading font-semibold text-[var(--color-charcoal)]">Kitty Management</h1>
            <p className="text-[var(--color-charcoal-light)] mt-1">Schemes, members, collections, and maturity redemptions</p>
          </div>
          <div className="flex items-center gap-3">
            {activeTab === 'schemes' && (
              <button onClick={handleNewScheme} className="btn-primary">
                <Plus className="w-4 h-4" />
                New Scheme
              </button>
            )}
            {activeTab === 'members' && selectedScheme && (
              <button onClick={() => handleNewMember(selectedScheme)} className="btn-primary">
                <UserPlus className="w-4 h-4" />
                Add Member
              </button>
            )}
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 gap-4">
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Active Schemes</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-charcoal)] mt-1 tabular-nums whitespace-nowrap">{stats.activeSchemes}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--color-champagne)] shrink-0">
                <Award className="w-5 h-5 text-[var(--color-primary)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Active Members</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-primary)] mt-1 tabular-nums whitespace-nowrap">{stats.totalMembers}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--color-champagne)] shrink-0">
                <User className="w-5 h-5 text-[var(--color-primary)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Total Collected</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-success)] mt-1 tabular-nums whitespace-nowrap">{formatCurrency(stats.totalCollected)}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-green-50 shrink-0">
                <Coins className="w-5 h-5 text-[var(--color-success)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Matured Members</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-success)] mt-1 tabular-nums whitespace-nowrap">{stats.maturedMembers}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-green-50 shrink-0">
                <CheckCircle className="w-5 h-5 text-[var(--color-success)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Pending Collections</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-warning)] mt-1 tabular-nums whitespace-nowrap">{stats.pendingCollections}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50 shrink-0">
                <Clock className="w-5 h-5 text-[var(--color-warning)]" />
              </div>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="card">
          <div className="border-b border-[var(--color-border)]">
            <nav className="flex gap-1 px-4 overflow-x-auto overflow-y-hidden" role="tablist">
              {[
                { id: 'schemes', label: 'Schemes', icon: Award },
                { id: 'members', label: 'Members', icon: User },
                { id: 'collections', label: 'Collections', icon: Coins },
                { id: 'redemptions', label: 'Redemptions', icon: ArrowRight },
              ].map(tab => (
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
            {/* Schemes Tab */}
            {activeTab === 'schemes' && (
              <div className="space-y-0">
                {/* Scheme List */}
                <div className="table-container">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Scheme Name</th>
                        <th>Duration</th>
                        <th>Installment</th>
                        <th>Maturity Benefit</th>
                        <th>Frequency</th>
                        <th>Period</th>
                        <th className="text-right">Members</th>
                        <th className="text-right">Collected</th>
                        <th>Status</th>
                        <th className="w-24">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {schemesPagination.paginatedItems.map((scheme) => (
                        <tr key={scheme.id}>
                          <td>
                            <div>
                              <p className="font-medium">{scheme.name}</p>
                              <p className="text-sm text-[var(--color-charcoal-light)]">{scheme.benefitPolicy}</p>
                            </div>
                          </td>
                          <td>{scheme.durationMonths} months</td>
                          <td>{formatCurrency(scheme.installmentAmount)}</td>
                          <td>
                            <span className="font-medium text-[var(--color-primary)]">
                              {scheme.bonusType === 'fixed'
                                ? `+${formatCurrency(scheme.bonusValue ?? 0)} fixed`
                                : `+${scheme.bonusValue ?? 5}% bonus`}
                            </span>
                            <div className="text-xs text-[var(--color-charcoal-light)]">
                              Total:{' '}
                              {formatCurrency(
                                scheme.durationMonths * scheme.installmentAmount +
                                  (scheme.bonusType === 'fixed'
                                    ? Number(scheme.bonusValue ?? 0)
                                    : Math.round(
                                        (scheme.durationMonths *
                                          scheme.installmentAmount *
                                          Number(scheme.bonusValue ?? 5)) /
                                          100
                                      ))
                              )}
                            </div>
                          </td>
                          <td><span className="badge-primary">{scheme.installmentFrequency}</span></td>
                          <td>{formatDate(scheme.startDate)} - {formatDate(scheme.endDate)}</td>
                          <td className="text-right font-medium">{getMemberCount(scheme.id)}</td>
                          <td className="text-right font-medium">{formatCurrency(getTotalCollected(scheme.id))}</td>
                          <td><span className={cn('badge', scheme.isActive ? 'badge-success' : 'badge-neutral')}>{scheme.isActive ? 'Active' : 'Inactive'}</span></td>
                          <td>
                            <div className="flex items-center gap-1">
                              <button onClick={() => handleEditScheme(scheme)} className="btn-ghost p-1.5" aria-label="Edit">
                                <Edit className="w-4 h-4" />
                              </button>
                              <button onClick={() => { setSelectedScheme(scheme); setActiveTab('members'); }} className="btn-ghost p-1.5" aria-label="View members">
                                <User className="w-4 h-4" />
                              </button>
                              <button onClick={() => { setSelectedScheme(scheme); setActiveTab('collections'); }} className="btn-ghost p-1.5" aria-label="Collections">
                                <Coins className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <Pagination
                    currentPage={schemesPagination.currentPage}
                    totalItems={schemesPagination.totalItems}
                    pageSize={schemesPagination.pageSize}
                    onPageChange={schemesPagination.setCurrentPage}
                    onPageSizeChange={schemesPagination.setPageSize}
                    itemLabel="schemes"
                  />
                </div>

                {filteredSchemes.length === 0 && (
                  <div className="text-center py-12">
                    <Award className="w-12 h-12 text-[var(--color-border)] mx-auto mb-4" />
                    <p className="text-[var(--color-charcoal-light)]">No schemes found</p>
                  </div>
                )}
              </div>
            )}

            {/* Members Tab */}
            {activeTab === 'members' && (
              <div className="space-y-0">
                {/* Scheme Selector */}
                <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)]">
                  <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
                    <div className="flex items-center gap-4">
                      <Award className="w-6 h-6 text-[var(--color-primary)]" />
                      <div>
                        <p className="font-semibold text-[var(--color-charcoal)]">{selectedScheme?.name || 'Select a scheme'}</p>
                        <p className="text-sm text-[var(--color-charcoal-light)]">{selectedScheme ? `${getMemberCount(selectedScheme.id)} members • ${formatCurrency(getTotalCollected(selectedScheme.id))} collected` : ''}</p>
                      </div>
                    </div>
                    {selectedScheme && (
                      <button onClick={() => handleNewMember(selectedScheme)} className="btn-primary">
                        <UserPlus className="w-4 h-4" />
                        Add Member
                      </button>
                    )}
                  </div>
                </div>

                {!selectedScheme ? (
                  <div className="text-center py-12">
                    <User className="w-12 h-12 text-[var(--color-border)] mx-auto mb-4" />
                    <p className="text-[var(--color-charcoal-light)]">Select a scheme from the Schemes tab to view members</p>
                  </div>
                ) : (
                  <>
                    {/* Filters */}
                    <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)] flex flex-col sm:flex-row gap-4">
                      <div className="relative flex-1">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-charcoal-light)]" />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search by customer name, token..."
                          className="input pl-10"
                        />
                      </div>
                      <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)} className="input w-auto">
                        <option value="all">All Status</option>
                        <option value="active">Active</option>
                        <option value="matured">Matured</option>
                        <option value="closed">Closed</option>
                        <option value="defaulted">Defaulted</option>
                      </select>
                    </div>

                    {/* Members Table */}
                    <div className="table-container max-h-[500px] overflow-y-auto">
                      <table className="table">
                        <thead className="sticky top-0 z-10">
                          <tr>
                            <th>Token #</th>
                            <th>Customer</th>
                            <th>Joining Date</th>
                            <th className="text-right">Expected</th>
                            <th className="text-right">Paid</th>
                            <th className="text-right">Missed</th>
                            <th className="text-right">Balance</th>
                            <th>Maturity Date</th>
                            <th>Status</th>
                            <th className="w-24">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {membersPagination.paginatedItems.map((member) => {
                              const customer = customers.find(c => c.id === member.customerId);
                              const balance = member.totalExpected - member.totalPaid;
                              return (
                                <tr key={member.id}>
                                  <td className="font-mono font-medium">{member.tokenNumber}</td>
                                  <td>
                                    <p className="font-medium">{customer?.name || 'Unknown'}</p>
                                    <p className="text-sm text-[var(--color-charcoal-light)]">{customer?.mobile}</p>
                                  </td>
                                  <td>{formatDate(member.joiningDate)}</td>
                                  <td className="text-right">{formatCurrency(member.totalExpected)}</td>
                                  <td className="text-right font-medium text-[var(--color-success)]">{formatCurrency(member.totalPaid)}</td>
                                  <td className="text-right text-[var(--color-error)]">{member.missedInstallments}</td>
                                  <td className="text-right font-semibold">{formatCurrency(balance)}</td>
                                  <td>{formatDate(member.maturityDate)}</td>
                                  <td><span className={cn('badge', getStatusBadge(member.status))}>{member.status}</span></td>
                                  <td>
                                    <div className="flex items-center gap-1">
                                      {member.status === 'active' && (
                                        <button onClick={() => handleCollection(member)} className="btn-ghost p-1.5" aria-label="Collect installment" title="Collect installment">
                                          <Coins className="w-4 h-4" />
                                        </button>
                                      )}
                                      <button onClick={() => handleEditMember(member)} className="btn-ghost p-1.5" aria-label="Edit" title="Edit member">
                                        <Edit className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                      <Pagination
                        currentPage={membersPagination.currentPage}
                        totalItems={membersPagination.totalItems}
                        pageSize={membersPagination.pageSize}
                        onPageChange={membersPagination.setCurrentPage}
                        onPageSizeChange={membersPagination.setPageSize}
                        itemLabel="members"
                      />
                    </div>

                    {filteredMembers.filter(m => m.schemeId === selectedScheme?.id).length === 0 && (
                      <div className="text-center py-12">
                        <User className="w-12 h-12 text-[var(--color-border)] mx-auto mb-4" />
                        <p className="text-[var(--color-charcoal-light)]">No members in this scheme</p>
                        <button onClick={() => handleNewMember(selectedScheme!)} className="btn-primary mt-4">
                          <UserPlus className="w-4 h-4" />
                          Add First Member
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Collections Tab */}
            {activeTab === 'collections' && (
              <div className="space-y-0">
                {/* Scheme Selector */}
                <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)]">
                  <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
                    <div className="flex items-center gap-4">
                      <Coins className="w-6 h-6 text-[var(--color-primary)]" />
                      <div>
                        <p className="font-semibold text-[var(--color-charcoal)]">Record Collection</p>
                        <p className="text-sm text-[var(--color-charcoal-light)]">Select scheme and member to record installment payment</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Recent Collections */}
                <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)] flex flex-col sm:flex-row gap-4 justify-between">
                  <h3 className="font-semibold text-[var(--color-charcoal)]">Recent Collections</h3>
                  <button
                    type="button"
                    onClick={async () => {
                      const rows = transactions.map((txn) => {
                        const member = members.find((m) => m.id === txn.memberId);
                        const scheme = member ? schemes.find((s) => s.id === member.schemeId) : null;
                        const cust = member ? customers.find((c) => c.id === member.customerId) : null;
                        return {
                          Date: formatDate(txn.date),
                          Scheme: scheme?.name || '-',
                          Member: cust?.name || '-',
                          'Token #': member?.tokenNumber || '-',
                          'Installment #': txn.installmentNumber,
                          Amount: Number(txn.amount) || 0,
                          Method: txn.method.toUpperCase(),
                          Reference: txn.reference || '-',
                          Notes: txn.notes || '',
                        };
                      });
                      const ok = await exportToExcel(
                        rows,
                        `kitty-collections-${new Date().toISOString().split('T')[0]}.xlsx`,
                        'Kitty Collections'
                      );
                      if (ok) toast.success('Kitty collections exported to Excel!');
                      else toast.error('No collections to export');
                    }}
                    className="btn-secondary"
                  >
                    <Download className="w-4 h-4 mr-1" />
                    Export Excel
                  </button>
                </div>

                <div className="table-container">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Scheme</th>
                        <th>Member</th>
                        <th>Token #</th>
                        <th>Installment #</th>
                        <th className="text-right">Amount</th>
                        <th>Method</th>
                        <th>Reference</th>
                        <th>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {collectionsPagination.paginatedItems.map((txn) => {
                          const member = members.find(m => m.id === txn.memberId);
                          const scheme = member ? schemes.find(s => s.id === member.schemeId) : null;
                          const customer = member ? customers.find(c => c.id === member.customerId) : null;
                          return (
                            <tr key={txn.id}>
                              <td>{formatDate(txn.date)}</td>
                              <td>{scheme?.name}</td>
                              <td>{customer?.name}</td>
                              <td className="font-mono">{member?.tokenNumber}</td>
                              <td className="text-center">{txn.installmentNumber}</td>
                              <td className="text-right font-semibold">{formatCurrency(txn.amount)}</td>
                              <td><span className="badge-primary">{txn.method}</span></td>
                              <td>{txn.reference || '-'}</td>
                              <td>{txn.notes || '-'}</td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                  <Pagination
                    currentPage={collectionsPagination.currentPage}
                    totalItems={collectionsPagination.totalItems}
                    pageSize={collectionsPagination.pageSize}
                    onPageChange={collectionsPagination.setCurrentPage}
                    onPageSizeChange={collectionsPagination.setPageSize}
                    itemLabel="collections"
                  />
                </div>
              </div>
            )}

            {/* Redemptions Tab */}
            {activeTab === 'redemptions' && (
              <div className="space-y-6">
                <div>
                  <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)]">
                    <h3 className="font-semibold text-[var(--color-charcoal)]">Matured Members Ready for Redemption</h3>
                  </div>

                  <div className="table-container">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Member</th>
                          <th>Token #</th>
                          <th>Scheme</th>
                          <th className="text-right">Total Deposited</th>
                          <th className="text-right">Bonus</th>
                          <th className="text-right">Redemption Amount</th>
                          <th>Maturity Date</th>
                          <th className="w-24">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {redemptionsPagination.paginatedItems.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="text-center py-8 text-sm text-[var(--color-charcoal-light)]">
                              No matured members waiting for redemption.
                            </td>
                          </tr>
                        ) : (
                          redemptionsPagination.paginatedItems.map((member) => {
                            const customer = customers.find(c => c.id === member.customerId);
                            const scheme = schemes.find(s => s.id === member.schemeId);
                            const { bonus, label } = calculateSchemeBonus(member, scheme);
                            const redemptionAmount = member.totalPaid + bonus;
                            return (
                              <tr key={member.id}>
                                <td>{customer?.name}</td>
                                <td className="font-mono">{member.tokenNumber}</td>
                                <td>{scheme?.name}</td>
                                <td className="text-right">{formatCurrency(member.totalPaid)}</td>
                                <td className="text-right text-[var(--color-primary)]">
                                  +{formatCurrency(bonus)}
                                  <div className="text-[11px] text-[var(--color-charcoal-light)]">{label}</div>
                                </td>
                                <td className="text-right font-bold text-[var(--color-success)]">{formatCurrency(redemptionAmount)}</td>
                                <td>{formatDate(member.maturityDate)}</td>
                                <td>
                                  <button onClick={() => handleRedemption(member)} className="btn-primary text-sm">
                                    <ArrowRight className="w-4 h-4 mr-1" />
                                    Redeem
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                    <Pagination
                      currentPage={redemptionsPagination.currentPage}
                      totalItems={redemptionsPagination.totalItems}
                      pageSize={redemptionsPagination.pageSize}
                      onPageChange={redemptionsPagination.setCurrentPage}
                      onPageSizeChange={redemptionsPagination.setPageSize}
                      itemLabel="matured members"
                    />
                  </div>
                </div>

                {/* Closed / Redeemed Accounts */}
                <div>
                  <div className="p-4 border-y border-[var(--color-border)] bg-[var(--color-ivory)]">
                    <h3 className="font-semibold text-[var(--color-charcoal)]">Closed / Redeemed Accounts</h3>
                  </div>
                  <div className="table-container">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Member</th>
                          <th>Token #</th>
                          <th>Scheme</th>
                          <th>Redemption Type</th>
                          <th className="text-right">Total Deposited</th>
                          <th className="text-right">Redeemed Amount</th>
                          <th>Redeemed Date</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {closedRedemptionsPagination.paginatedItems.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="text-center py-8 text-sm text-[var(--color-charcoal-light)]">
                              No closed / redeemed kitty accounts yet.
                            </td>
                          </tr>
                        ) : (
                          closedRedemptionsPagination.paginatedItems.map((member) => {
                            const customer = customers.find((c) => c.id === member.customerId);
                            const scheme = schemes.find((s) => s.id === member.schemeId);
                            const redTxn = transactions.find(
                              (t) => t.memberId === member.id && t.type === 'redemption'
                            );
                            const modeLabel =
                              redTxn?.redemptionMode === 'reduce_udhari'
                                ? 'Udhari Reduced'
                                : redTxn?.redemptionMode === 'udhari_and_purchase'
                                ? `Udhari + Item${redTxn.billNumber ? ` (${redTxn.billNumber})` : ''}`
                                : redTxn?.billNumber
                                ? `Shop Item (${redTxn.billNumber})`
                                : redTxn?.billId
                                ? `Bill (${redTxn.billId})`
                                : 'Redeemed';
                            return (
                              <tr key={member.id}>
                                <td>{customer?.name || 'Unknown'}</td>
                                <td className="font-mono">{member.tokenNumber}</td>
                                <td>{scheme?.name || '-'}</td>
                                <td>
                                  <span className="badge badge-primary">{modeLabel}</span>
                                </td>
                                <td className="text-right">{formatCurrency(member.totalPaid)}</td>
                                <td className="text-right font-semibold text-[var(--color-success)]">
                                  {formatCurrency(redTxn?.amount ?? member.totalPaid)}
                                </td>
                                <td>{redTxn ? formatDate(redTxn.date) : formatDate(member.updatedAt)}</td>
                                <td>
                                  <span className="badge badge-neutral">Closed</span>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                    <Pagination
                      currentPage={closedRedemptionsPagination.currentPage}
                      totalItems={closedRedemptionsPagination.totalItems}
                      pageSize={closedRedemptionsPagination.pageSize}
                      onPageChange={closedRedemptionsPagination.setCurrentPage}
                      onPageSizeChange={closedRedemptionsPagination.setPageSize}
                      itemLabel="closed accounts"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Scheme Modal */}
      {showSchemeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <form onSubmit={schemeHandleSubmit(onSchemeSubmit)} className="p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4">
                <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                  {editingScheme ? 'Edit Scheme' : 'New Kitty Scheme'}
                </h2>
                <button type="button" onClick={() => { setShowSchemeModal(false); setEditingScheme(null); }} className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]">
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Scheme Name *</label>
                  <input {...schemeRegister('name', { required: 'Name is required' })} className={cn('input', schemeErrors.name && 'input-error')} placeholder="Diwali 2024 Gold Scheme" />
                  {schemeErrors.name && <p className="text-sm text-[var(--color-error)] mt-1">{String(schemeErrors.name.message || 'Name is required')}</p>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Duration (Months) *</label>
                    <input type="number" {...schemeRegister('durationMonths', { required: true, min: 1 })} className="input" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Installment Amount *</label>
                    <input type="number" step="0.01" {...schemeRegister('installmentAmount', { required: true, min: 1 })} className={cn('input', schemeErrors.installmentAmount && 'input-error')} />
                    {schemeErrors.installmentAmount && <p className="text-sm text-[var(--color-error)] mt-1">{String(schemeErrors.installmentAmount.message || 'Installment amount is required')}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Frequency</label>
                    <select {...schemeRegister('installmentFrequency')} className="input">
                      <option value="weekly">Weekly</option>
                      <option value="biweekly">Bi-weekly</option>
                      <option value="monthly">Monthly</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Branch</label>
                    <select {...schemeRegister('branchId')} className="input">
                      {branches.length > 0 ? (
                        branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))
                      ) : (
                        <option value="branch_1">Main Branch</option>
                      )}
                    </select>
                  </div>
                </div>

                {/* Maturity Benefit / What Member Receives */}
                <div className="p-4 rounded-lg bg-[var(--color-ivory)] border border-[var(--color-border)] space-y-3">
                  <p className="text-sm font-semibold text-[var(--color-charcoal)]">
                    Maturity Benefit (What Member Receives)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">
                        Benefit Type *
                      </label>
                      <select {...schemeRegister('bonusType')} className="input bg-white">
                        <option value="percent">Percentage (%) Bonus</option>
                        <option value="fixed">Fixed Bonus Amount (₹)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">
                        {watchedBonusType === 'fixed' ? 'Fixed Bonus Amount (₹) *' : 'Bonus Percentage (%) *'}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        {...schemeRegister('bonusValue', { min: 0, valueAsNumber: true })}
                        className="input bg-white"
                        placeholder={watchedBonusType === 'fixed' ? '5000' : '5'}
                      />
                    </div>
                  </div>
                  <div className="text-xs text-[var(--color-charcoal-light)] flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--color-border)]">
                    <span>
                      Expected Deposit: <strong className="text-[var(--color-charcoal)]">{formatCurrency(schemePreviewDeposit)}</strong>{' '}
                      + Bonus:{' '}
                      <strong className="text-[var(--color-primary)]">+{formatCurrency(schemePreviewBonus)}</strong>
                    </span>
                    <span>
                      Member Receives:{' '}
                      <strong className="text-[var(--color-success)] text-sm">
                        {formatCurrency(schemePreviewTotalReceive)}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Start Date *</label>
                    <input type="date" {...schemeRegister('startDate', { required: true })} className="input" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">End Date *</label>
                    <input type="date" {...schemeRegister('endDate', { required: true })} className="input" />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Eligibility Rules</label>
                  <textarea {...schemeRegister('eligibilityRules')} className="input" rows={2} placeholder="Minimum 18 years, KYC required..." />
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Maturity Rules</label>
                  <textarea {...schemeRegister('maturityRules')} className="input" rows={2} placeholder="Complete all installments to receive bonus..." />
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Benefit Policy</label>
                  <textarea {...schemeRegister('benefitPolicy')} className="input" rows={2} placeholder="1g gold coin on maturity + 5% discount..." />
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Terms & Conditions</label>
                  <textarea {...schemeRegister('terms')} className="input" rows={3} placeholder="Late payment penalties, early closure rules..." />
                </div>

                <div className="flex items-center gap-2">
                  <input type="checkbox" {...schemeRegister('isActive')} className="w-4 h-4 text-[var(--color-primary)] border-[var(--color-border)] rounded" defaultChecked />
                  <span className="text-sm text-[var(--color-charcoal)]">Active Scheme</span>
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-[var(--color-border)] pt-4">
                <button type="button" disabled={saving} onClick={() => { setShowSchemeModal(false); setEditingScheme(null); }} className="btn-secondary">Cancel</button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {editingScheme ? 'Updating...' : 'Creating...'}
                    </>
                  ) : (
                    `${editingScheme ? 'Update' : 'Create'} Scheme`
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Member Modal */}
      {showMemberModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
          <div className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden">
            <form onSubmit={memberHandleSubmit(onMemberSubmit)} className="flex flex-col min-h-0 max-h-[90vh]">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 sm:px-6 py-4 shrink-0">
                <h2 className="text-lg sm:text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                  {editingMember ? 'Edit Member' : 'Add Member'}
                </h2>
                <button type="button" onClick={() => { setShowMemberModal(false); setEditingMember(null); }} className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)] p-1">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-4 sm:px-6 py-4 space-y-4 overflow-y-auto flex-1 min-h-0">
                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Customer *</label>
                  <select {...memberRegister('customerId', { required: true })} className={cn('input', memberErrors.customerId && 'input-error')}>
                    <option value="">Select Customer</option>
                    {customers.map(c => <option key={c.id} value={c.id}>{c.name} ({c.mobile})</option>)}
                  </select>
                  {memberErrors.customerId && <p className="text-sm text-[var(--color-error)] mt-1">{String(memberErrors.customerId.message || 'Customer is required')}</p>}
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Token Number *</label>
                  <input {...memberRegister('tokenNumber', { required: true })} className={cn('input font-mono', memberErrors.tokenNumber && 'input-error')} />
                  {memberErrors.tokenNumber && <p className="text-sm text-[var(--color-error)] mt-1">{String(memberErrors.tokenNumber.message || 'Token number is required')}</p>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Joining Date</label>
                    <input type="date" {...memberRegister('joiningDate')} className="input" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Expected Installments</label>
                    <input type="number" {...memberRegister('expectedInstallments')} className="input" readOnly />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Total Expected</label>
                    <input type="number" step="0.01" {...memberRegister('totalExpected')} className="input bg-[var(--color-ivory)]" readOnly />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Total Paid</label>
                    <input type="number" step="0.01" {...memberRegister('totalPaid')} className="input bg-[var(--color-ivory)] text-[var(--color-success)]" readOnly />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Maturity Date</label>
                  <input type="date" {...memberRegister('maturityDate')} className="input" readOnly />
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Status</label>
                  <select
                    {...memberRegister('status')}
                    disabled={editingMember?.status === 'closed'}
                    className={cn('input', editingMember?.status === 'closed' && 'bg-[var(--color-ivory)]')}
                  >
                    <option value="active">Active</option>
                    <option value="matured">Matured</option>
                    {editingMember?.status === 'closed' && <option value="closed">Closed</option>}
                    <option value="defaulted">Defaulted</option>
                  </select>
                  <p className="text-xs text-[var(--color-charcoal-light)] mt-1">
                    Members are marked Closed automatically when redeemed from the Redemptions tab.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-3 border-t border-[var(--color-border)] bg-[var(--color-ivory)]/60 px-4 sm:px-6 py-3.5 shrink-0">
                <button type="button" disabled={saving} onClick={() => { setShowMemberModal(false); setEditingMember(null); }} className="btn-secondary">Cancel</button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {editingMember ? 'Updating...' : 'Adding...'}
                    </>
                  ) : (
                    `${editingMember ? 'Update' : 'Add'} Member`
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Collection Modal */}
      {showCollectionModal && collectionMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
          <div className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden">
            <form onSubmit={collHandleSubmit(onCollectionSubmit)} className="flex flex-col min-h-0 max-h-[90vh]">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 sm:px-6 py-4 shrink-0">
                <h2 className="text-lg sm:text-xl font-heading font-semibold text-[var(--color-charcoal)]">Record Collection</h2>
                <button type="button" onClick={() => { setShowCollectionModal(false); setCollectionMember(null); }} className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)] p-1">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-4 sm:px-6 py-4 space-y-4 overflow-y-auto flex-1 min-h-0">
                <div className="p-3.5 bg-[var(--color-ivory)] rounded-lg border border-[var(--color-border-light)] space-y-0.5">
                  <p className="text-xs uppercase tracking-wide text-[var(--color-charcoal-light)]">Member</p>
                  <p className="font-semibold text-[var(--color-charcoal)]">{customers.find(c => c.id === collectionMember.customerId)?.name}</p>
                  <p className="text-sm text-[var(--color-charcoal-light)]">Token: {collectionMember.tokenNumber}</p>
                  <p className="text-sm text-[var(--color-charcoal-light)]">Paid: {collectionMember.paidInstallments}/{collectionMember.expectedInstallments} installments</p>
                  <p className="font-semibold text-[var(--color-primary)] pt-0.5">Next Installment: #{collectionMember.paidInstallments + 1}</p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Amount *</label>
                  <input type="number" step="0.01" {...collRegister('amount', { required: true, min: 1 })} className={cn('input', collErrors.amount && 'input-error')} />
                  {collErrors.amount && <p className="text-sm text-[var(--color-error)] mt-1">{collErrors.amount.message}</p>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Method *</label>
                    <select {...collRegister('method', { required: true })} className="input">
                      {PAYMENT_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Installment #</label>
                    <input type="number" {...collRegister('installmentNumber')} className="input" readOnly />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Reference / UTR</label>
                  <input {...collRegister('reference')} className="input" placeholder="Transaction reference" />
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Notes</label>
                  <textarea {...collRegister('notes')} className="input" rows={2} placeholder="Collection notes..." />
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-3 border-t border-[var(--color-border)] bg-[var(--color-ivory)]/60 px-4 sm:px-6 py-3.5 shrink-0">
                <button type="button" disabled={saving} onClick={() => { setShowCollectionModal(false); setCollectionMember(null); }} className="btn-secondary">Cancel</button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Coins className="w-4 h-4" />}
                  {saving ? 'Recording...' : 'Record Collection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Redemption Modal */}
      {showRedemptionModal && redemptionMember && (() => {
        const redCust = customers.find((c) => c.id === redemptionMember.customerId);
        const redScheme = schemes.find((s) => s.id === redemptionMember.schemeId);
        const { bonus, label } = calculateSchemeBonus(redemptionMember, redScheme);
        const defaultTotalRedeem = redemptionMember.totalPaid + bonus;
        const includesPurchase = redemptionMode !== 'reduce_udhari';
        const filteredModalProducts = products.filter((p) => {
          const q = redProductSearch.trim().toLowerCase();
          if (!q) return true;
          return p.code.toLowerCase().includes(q) || p.name.toLowerCase().includes(q);
        });

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
            <div
              className={cn(
                'bg-white rounded-xl shadow-[var(--shadow-strong)] w-full max-h-[92vh] flex flex-col overflow-hidden',
                includesPurchase ? 'max-w-4xl' : 'max-w-xl'
              )}
            >
              <form onSubmit={redHandleSubmit(onRedemptionSubmit)} className="flex flex-col min-h-0 max-h-[92vh]">
                <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 sm:px-6 py-4 shrink-0">
                  <div>
                    <h2 className="text-lg sm:text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                      Process Kitty Redemption
                    </h2>
                    <p className="text-xs text-[var(--color-charcoal-light)] mt-0.5">
                      {redCust?.name || 'Customer'} ({redCust?.mobile || '-'}) • Token {redemptionMember.tokenNumber} • {redScheme?.name || 'Scheme'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setShowRedemptionModal(false);
                      setRedemptionMember(null);
                    }}
                    className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)] p-1"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="px-4 sm:px-6 py-4 space-y-5 overflow-y-auto flex-1 min-h-0">
                  {/* Top Summary */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 bg-[var(--color-ivory)] rounded-lg border border-[var(--color-border)]">
                      <h4 className="font-medium text-[var(--color-charcoal)] mb-2 text-sm">Kitty Maturity Value</h4>
                      <div className="grid grid-cols-2 gap-1.5 text-sm">
                        <span className="text-[var(--color-charcoal-light)]">Total Deposited</span>
                        <span className="font-medium text-right tabular-nums">{formatCurrency(redemptionMember.totalPaid)}</span>
                        <span className="text-[var(--color-charcoal-light)]">{label}</span>
                        <span className="font-medium text-[var(--color-primary)] text-right tabular-nums">+{formatCurrency(bonus)}</span>
                        <span className="text-[var(--color-charcoal-light)]">Default Redemption</span>
                        <span className="font-bold text-[var(--color-success)] text-right tabular-nums">{formatCurrency(defaultTotalRedeem)}</span>
                      </div>
                    </div>

                    <div className="p-4 bg-white rounded-lg border border-[var(--color-border)] space-y-2.5">
                      <div>
                        <label className="block text-xs font-medium text-[var(--color-charcoal)] mb-1">
                          Redemption Credit Value (₹) *
                        </label>
                        <input
                          type="number"
                          step="1"
                          {...redRegister('amount', { required: true, min: 1 })}
                          className={cn('input font-semibold text-[var(--color-success)] text-right tabular-nums', redErrors.amount && 'input-error')}
                        />
                      </div>
                      <div className="flex items-center justify-between text-xs pt-1 border-t border-[var(--color-border-light)]">
                        <span className="text-[var(--color-charcoal-light)]">Customer Current Open Udhari:</span>
                        <span className={cn('font-bold tabular-nums', redOpenUdhari.total > 0 ? 'text-[var(--color-error)]' : 'text-[var(--color-success)]')}>
                          {formatCurrency(redOpenUdhari.total)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Redemption Options (No Cash Payout) */}
                  <div>
                    <label className="block text-sm font-semibold text-[var(--color-charcoal)] mb-2">
                      Redemption Option (Item / Udhari Adjustment — No Cash Payout)
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <button
                        type="button"
                        onClick={() => setRedemptionMode('purchase_item')}
                        className={cn(
                          'p-3 rounded-lg border text-left transition-all',
                          redemptionMode === 'purchase_item'
                            ? 'border-[var(--color-antique-gold)] bg-[var(--color-champagne)]/40 ring-1 ring-[var(--color-antique-gold)]'
                            : 'border-[var(--color-border)] bg-white hover:bg-[var(--color-ivory)]'
                        )}
                      >
                        <div className="flex items-center gap-2 font-semibold text-sm text-[var(--color-charcoal)]">
                          <Package className="w-4 h-4 text-[var(--color-antique-gold)] shrink-0" />
                          Purchase Item(s)
                        </div>
                        <p className="text-xs text-[var(--color-charcoal-light)] mt-1">
                          Give shop jewellery &amp; create bill (adjust full {formatCurrency(watchedRedAmount)})
                        </p>
                      </button>

                      <button
                        type="button"
                        disabled={redOpenUdhari.total <= 0}
                        onClick={() => {
                          setRedemptionMode('reduce_udhari');
                          setRedUdhariAdjustAmount(Math.min(watchedRedAmount, redOpenUdhari.total));
                        }}
                        className={cn(
                          'p-3 rounded-lg border text-left transition-all',
                          redOpenUdhari.total <= 0
                            ? 'opacity-50 cursor-not-allowed border-[var(--color-border)] bg-[var(--color-ivory)]'
                            : redemptionMode === 'reduce_udhari'
                            ? 'border-[var(--color-antique-gold)] bg-[var(--color-champagne)]/40 ring-1 ring-[var(--color-antique-gold)]'
                            : 'border-[var(--color-border)] bg-white hover:bg-[var(--color-ivory)]'
                        )}
                      >
                        <div className="flex items-center gap-2 font-semibold text-sm text-[var(--color-charcoal)]">
                          <CreditCard className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                          Reduce Udhari
                        </div>
                        <p className="text-xs text-[var(--color-charcoal-light)] mt-1">
                          {redOpenUdhari.total > 0
                            ? `Deduct from open Udhari (${formatCurrency(redOpenUdhari.total)})`
                            : 'No open Udhari for this customer'}
                        </p>
                      </button>

                      <button
                        type="button"
                        disabled={redOpenUdhari.total <= 0}
                        onClick={() => {
                          setRedemptionMode('udhari_and_purchase');
                          const autoUdhari = Math.min(watchedRedAmount, redOpenUdhari.total);
                          setRedUdhariAdjustAmount(
                            autoUdhari >= watchedRedAmount ? Math.max(0, watchedRedAmount - 1) : autoUdhari
                          );
                        }}
                        className={cn(
                          'p-3 rounded-lg border text-left transition-all',
                          redOpenUdhari.total <= 0
                            ? 'opacity-50 cursor-not-allowed border-[var(--color-border)] bg-[var(--color-ivory)]'
                            : redemptionMode === 'udhari_and_purchase'
                            ? 'border-[var(--color-antique-gold)] bg-[var(--color-champagne)]/40 ring-1 ring-[var(--color-antique-gold)]'
                            : 'border-[var(--color-border)] bg-white hover:bg-[var(--color-ivory)]'
                        )}
                      >
                        <div className="flex items-center gap-2 font-semibold text-sm text-[var(--color-charcoal)]">
                          <Receipt className="w-4 h-4 text-[var(--color-success)] shrink-0" />
                          Reduce Udhari + Item
                        </div>
                        <p className="text-xs text-[var(--color-charcoal-light)] mt-1">
                          {redOpenUdhari.total > 0
                            ? 'Settle Udhari & use balance to buy shop item(s)'
                            : 'Requires open Udhari'}
                        </p>
                      </button>
                    </div>
                  </div>

                  {/* Udhari Adjustment Controls */}
                  {(redemptionMode === 'reduce_udhari' || redemptionMode === 'udhari_and_purchase') && (
                    <div className="p-4 rounded-lg border border-amber-200 bg-amber-50/70 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-semibold text-sm text-amber-900">Udhari Reduction Details</h4>
                        <span className="text-xs font-medium text-amber-800">
                          Open Balance: {formatCurrency(redOpenUdhari.total)} → After:{' '}
                          <strong>{formatCurrency(effectivePuraniUdhariAfterAdjust)}</strong>
                        </span>
                      </div>

                      {redemptionMode === 'reduce_udhari' && watchedRedAmount > redOpenUdhari.total && (
                        <div className="p-3 rounded-lg bg-white border border-amber-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                          <span className="text-amber-900">
                            Redemption ({formatCurrency(watchedRedAmount)}) exceeds open Udhari ({formatCurrency(redOpenUdhari.total)}). Remaining{' '}
                            <strong>{formatCurrency(watchedRedAmount - redOpenUdhari.total)}</strong> cannot be paid in cash.
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setRedemptionMode('udhari_and_purchase');
                              setRedUdhariAdjustAmount(redOpenUdhari.total);
                            }}
                            className="btn-primary text-xs shrink-0 py-1.5 px-3"
                          >
                            Use Balance for Item
                          </button>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="label">Target Udhari Account</label>
                          <select
                            value={redTargetUdhariId}
                            onChange={(e) => setRedTargetUdhariId(e.target.value)}
                            className="input text-sm bg-white"
                          >
                            {redOpenUdhari.openItems.map((op) => (
                              <option key={op.id} value={op.id}>
                                {op.billNumber} (Due {formatCurrency(op.remaining)})
                              </option>
                            ))}
                          </select>
                        </div>
                        {redemptionMode === 'udhari_and_purchase' && (
                          <div>
                            <label className="label">
                              Amount to Deduct from Udhari (Max {formatCurrency(Math.min(watchedRedAmount, redOpenUdhari.total))})
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={Math.min(watchedRedAmount, redOpenUdhari.total)}
                              value={redUdhariAdjustAmount}
                              onChange={(e) =>
                                setRedUdhariAdjustAmount(
                                  Math.min(
                                    watchedRedAmount,
                                    redOpenUdhari.total,
                                    Math.max(0, parseFloat(e.target.value) || 0)
                                  )
                                )
                              }
                              className="input text-sm text-right tabular-nums bg-white"
                            />
                          </div>
                        )}
                      </div>

                      {redemptionMode === 'udhari_and_purchase' && (
                        <p className="text-xs text-amber-900">
                          Applied to Udhari: <strong>{formatCurrency(effectiveUdhariAdjust)}</strong> • Remaining Kitty Credit for Shop Item(s):{' '}
                          <strong className="text-[var(--color-success)]">{formatCurrency(kittyItemCredit)}</strong>
                        </p>
                      )}
                    </div>
                  )}

                  {/* Shop Item Purchase & Bill Creation Section */}
                  {includesPurchase && (
                    <div className="space-y-4 border-t border-[var(--color-border)] pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-base font-semibold text-[var(--color-charcoal)]">
                            Shop Item(s) &amp; Bill Details
                          </h3>
                          <p className="text-xs text-[var(--color-charcoal-light)]">
                            Kitty Credit of <strong className="text-[var(--color-success)]">{formatCurrency(kittyItemCredit)}</strong> will be adjusted on the generated bill
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="inline-flex bg-[var(--color-ivory)] p-1 rounded-lg border border-[var(--color-border)]">
                            <button
                              type="button"
                              onClick={() => setRedemptionBillType('gst_invoice')}
                              className={cn(
                                'px-2.5 py-1 rounded text-xs font-medium transition-colors',
                                redemptionBillType === 'gst_invoice'
                                  ? 'bg-[var(--color-champagne)] text-[var(--color-antique-gold)]'
                                  : 'text-[var(--color-charcoal-light)]'
                              )}
                            >
                              GST Invoice
                            </button>
                            <button
                              type="button"
                              onClick={() => setRedemptionBillType('rough_estimate')}
                              className={cn(
                                'px-2.5 py-1 rounded text-xs font-medium transition-colors',
                                redemptionBillType === 'rough_estimate'
                                  ? 'bg-[var(--color-champagne)] text-[var(--color-antique-gold)]'
                                  : 'text-[var(--color-charcoal-light)]'
                              )}
                            >
                              Rough Estimate
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              setRedemptionItems((prev) => [...prev, createEmptyRedemptionItem()])
                            }
                            className="btn-secondary text-xs py-1.5 px-2.5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Add Item
                          </button>
                        </div>
                      </div>

                      {/* Item Cards */}
                      <div className="space-y-3">
                        {redemptionItems.map((item, idx) => {
                          const calc = calculateBillItemTotals(item, isRedGstBill);
                          return (
                            <div
                              key={idx}
                              className="p-3.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-ivory)]/50 space-y-3"
                            >
                              <div className="flex items-center justify-between">
                                <span className="badge-primary">Item #{idx + 1}</span>
                                <div className="flex items-center gap-3">
                                  <span className="text-xs font-semibold text-[var(--color-primary)] tabular-nums">
                                    Total: {formatCurrency(calc.totalAmount)}
                                  </span>
                                  {redemptionItems.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRedemptionItems((prev) => prev.filter((_, i) => i !== idx))
                                      }
                                      className="text-[var(--color-error)] p-1"
                                      title="Remove item"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                                <div>
                                  <label className="label text-xs">Product Code</label>
                                  <div className="flex gap-1">
                                    <input
                                      value={item.productCode || ''}
                                      onChange={(e) =>
                                        updateRedemptionItem(idx, { productCode: e.target.value })
                                      }
                                      onBlur={(e) => handleRedProductCodeBlur(idx, e.target.value)}
                                      className="input text-xs flex-1 min-w-0 bg-white"
                                      placeholder="GRC-001"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRedProductSearch('');
                                        setRedProductPickerIndex(idx);
                                      }}
                                      className="btn-secondary px-2 shrink-0"
                                      title="Pick from shop inventory"
                                    >
                                      <Search className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>

                                <div>
                                  <label className="label text-xs">Category *</label>
                                  <select
                                    value={item.category}
                                    onChange={(e) =>
                                      updateRedemptionItem(idx, { category: e.target.value })
                                    }
                                    className="input text-xs bg-white"
                                  >
                                    <option value="">Select</option>
                                    {BILL_CATEGORIES.map((c) => (
                                      <option key={c} value={c}>{c}</option>
                                    ))}
                                    {item.category && !BILL_CATEGORIES.includes(item.category) && (
                                      <option value={item.category}>{item.category}</option>
                                    )}
                                  </select>
                                </div>

                                <div>
                                  <label className="label text-xs">Metal *</label>
                                  <select
                                    value={item.metal}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateRedemptionItem(idx, { metal: val });
                                      applyRedRateIfEmpty(idx, val, item.purity, item.rate);
                                    }}
                                    className="input text-xs bg-white"
                                  >
                                    <option value="">Metal</option>
                                    {BILL_METALS.map((m) => (
                                      <option key={m} value={m}>{m}</option>
                                    ))}
                                    {item.metal && !BILL_METALS.includes(item.metal) && (
                                      <option value={item.metal}>{item.metal}</option>
                                    )}
                                  </select>
                                </div>

                                <div>
                                  <label className="label text-xs">Purity *</label>
                                  <select
                                    value={item.purity}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateRedemptionItem(idx, { purity: val });
                                      applyRedRateIfEmpty(idx, item.metal, val, item.rate);
                                    }}
                                    className="input text-xs bg-white"
                                  >
                                    <option value="">Purity</option>
                                    {BILL_PURITIES.map((p) => (
                                      <option key={p} value={p}>{p}</option>
                                    ))}
                                    {item.purity && !BILL_PURITIES.includes(item.purity) && (
                                      <option value={item.purity}>{item.purity}</option>
                                    )}
                                  </select>
                                </div>

                                <div>
                                  <label className="label text-xs">Gross Wt (g)</label>
                                  <input
                                    type="number"
                                    step="0.001"
                                    min={0}
                                    value={item.grossWeight}
                                    onChange={(e) =>
                                      updateRedemptionItem(idx, {
                                        grossWeight: parseFloat(e.target.value) || 0,
                                      })
                                    }
                                    className="input text-xs text-right tabular-nums bg-white"
                                  />
                                </div>

                                <div>
                                  <label className="label text-xs">Stone Wt (g)</label>
                                  <input
                                    type="number"
                                    step="0.001"
                                    min={0}
                                    value={item.stoneWeight}
                                    onChange={(e) =>
                                      updateRedemptionItem(idx, {
                                        stoneWeight: parseFloat(e.target.value) || 0,
                                      })
                                    }
                                    className="input text-xs text-right tabular-nums bg-white"
                                  />
                                </div>

                                <div>
                                  <label className="label text-xs">Net Wt (g)</label>
                                  <input
                                    type="number"
                                    step="0.001"
                                    value={item.netWeight}
                                    readOnly
                                    className="input text-xs text-right tabular-nums bg-[var(--color-ivory)] font-medium"
                                  />
                                </div>

                                <div>
                                  <label className="label text-xs">Rate / g (₹)</label>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min={0}
                                    value={item.rate}
                                    onChange={(e) =>
                                      updateRedemptionItem(idx, {
                                        rate: parseFloat(e.target.value) || 0,
                                      })
                                    }
                                    className="input text-xs text-right tabular-nums bg-white"
                                  />
                                </div>

                                <div className="sm:col-span-2">
                                  <label className="label text-xs">Making Charges</label>
                                  <div className="flex gap-1.5">
                                    <input
                                      type="number"
                                      step="0.01"
                                      min={0}
                                      value={item.makingCharges}
                                      onChange={(e) =>
                                        updateRedemptionItem(idx, {
                                          makingCharges: parseFloat(e.target.value) || 0,
                                        })
                                      }
                                      className="input text-xs text-right tabular-nums flex-1 min-w-0 bg-white"
                                    />
                                    <select
                                      value={item.makingType}
                                      onChange={(e) =>
                                        updateRedemptionItem(idx, {
                                          makingType: e.target.value as 'fixed' | 'per_gram' | 'percentage',
                                        })
                                      }
                                      className="input text-xs w-20 shrink-0 bg-white"
                                    >
                                      <option value="fixed">Fixed</option>
                                      <option value="per_gram">₹/g</option>
                                      <option value="percentage">%</option>
                                    </select>
                                  </div>
                                </div>

                                <div className="sm:col-span-2">
                                  <label className="label text-xs">Discount</label>
                                  <div className="flex gap-1.5">
                                    <input
                                      type="number"
                                      step="0.01"
                                      min={0}
                                      max={item.discountType === 'percentage' ? MAX_DISCOUNT_PERCENT : undefined}
                                      value={item.discount}
                                      onChange={(e) => {
                                        let val = Math.max(0, parseFloat(e.target.value) || 0);
                                        if (item.discountType === 'percentage' && val > MAX_DISCOUNT_PERCENT) {
                                          val = MAX_DISCOUNT_PERCENT;
                                        }
                                        updateRedemptionItem(idx, { discount: val });
                                      }}
                                      className="input text-xs text-right tabular-nums flex-1 min-w-0 bg-white"
                                    />
                                    <select
                                      value={item.discountType}
                                      onChange={(e) => {
                                        const nextType = e.target.value as 'fixed' | 'percentage';
                                        const nextVal =
                                          nextType === 'percentage'
                                            ? Math.min(MAX_DISCOUNT_PERCENT, item.discount)
                                            : item.discount;
                                        updateRedemptionItem(idx, {
                                          discountType: nextType,
                                          discount: nextVal,
                                        });
                                      }}
                                      className="input text-xs w-20 shrink-0 bg-white"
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

                      {/* Bill Level Charges & Discount */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-lg border border-[var(--color-border)] bg-white">
                        <div>
                          <label className="label text-xs">Hallmark Charges (₹)</label>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={redHallmarkCharges}
                            onChange={(e) =>
                              setRedHallmarkCharges(Math.max(0, parseFloat(e.target.value) || 0))
                            }
                            className="input text-xs text-right tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="label text-xs">CAD Charges (₹)</label>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={redCadCharges}
                            onChange={(e) =>
                              setRedCadCharges(Math.max(0, parseFloat(e.target.value) || 0))
                            }
                            className="input text-xs text-right tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="label text-xs">Bill Discount</label>
                          <div className="flex gap-1.5">
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              max={redBillDiscountType === 'percentage' ? MAX_DISCOUNT_PERCENT : undefined}
                              value={redBillDiscount}
                              onChange={(e) => {
                                let val = Math.max(0, parseFloat(e.target.value) || 0);
                                if (redBillDiscountType === 'percentage' && val > MAX_DISCOUNT_PERCENT) {
                                  val = MAX_DISCOUNT_PERCENT;
                                }
                                setRedBillDiscount(val);
                              }}
                              className="input text-xs text-right tabular-nums flex-1 min-w-0"
                            />
                            <select
                              value={redBillDiscountType}
                              onChange={(e) => {
                                const nextType = e.target.value as 'fixed' | 'percentage';
                                setRedBillDiscountType(nextType);
                                if (nextType === 'percentage') {
                                  setRedBillDiscount((prev) => Math.min(MAX_DISCOUNT_PERCENT, prev));
                                }
                              }}
                              className="input text-xs w-20 shrink-0"
                            >
                              <option value="fixed">Fixed</option>
                              <option value="percentage">%</option>
                            </select>
                          </div>
                        </div>
                      </div>

                      {/* Bill Adjustment Summary */}
                      <div className="p-4 rounded-lg bg-[var(--color-cream)] border border-[var(--color-border)] space-y-2 text-sm">
                        <div className="flex justify-between text-xs text-[var(--color-charcoal-light)]">
                          <span>Items Subtotal</span>
                          <span className="tabular-nums">{formatCurrency(redBillTotals.subtotal)}</span>
                        </div>
                        {redBillTotals.hallmarkCharges > 0 && (
                          <div className="flex justify-between text-xs text-[var(--color-charcoal-light)]">
                            <span>Hallmark Charges</span>
                            <span className="tabular-nums">+{formatCurrency(redBillTotals.hallmarkCharges)}</span>
                          </div>
                        )}
                        {redBillTotals.cadCharges > 0 && (
                          <div className="flex justify-between text-xs text-[var(--color-charcoal-light)]">
                            <span>CAD Charges</span>
                            <span className="tabular-nums">+{formatCurrency(redBillTotals.cadCharges)}</span>
                          </div>
                        )}
                        {redBillTotals.totalDiscount > 0 && (
                          <div className="flex justify-between text-xs text-[var(--color-error)]">
                            <span>Total Discount</span>
                            <span className="tabular-nums">-{formatCurrency(redBillTotals.totalDiscount)}</span>
                          </div>
                        )}
                        {isRedGstBill && (
                          <div className="flex justify-between text-xs text-[var(--color-charcoal-light)]">
                            <span>GST (3% — CGST 1.5% + SGST 1.5%)</span>
                            <span className="tabular-nums">{formatCurrency(redBillTotals.totalTax)}</span>
                          </div>
                        )}
                        <div className="flex justify-between font-bold text-[var(--color-charcoal)] border-t border-[var(--color-border)] pt-2">
                          <span>Bill Grand Total</span>
                          <span className="tabular-nums">{formatCurrency(redBillTotalRounded)}</span>
                        </div>
                        <div className="flex justify-between font-semibold text-[var(--color-success)]">
                          <span>Less: Kitty Redemption Adjusted</span>
                          <span className="tabular-nums">-{formatCurrency(kittyAppliedToBill)}</span>
                        </div>
                        {redExtraPaidTotal > 0 && (
                          <div className="flex justify-between font-semibold text-[var(--color-primary)]">
                            <span>Less: Extra Payment Received</span>
                            <span className="tabular-nums">-{formatCurrency(redExtraPaidTotal)}</span>
                          </div>
                        )}
                        <div className="flex justify-between font-bold text-base border-t border-[var(--color-border)] pt-2">
                          <span>Remaining Balance (Udhari)</span>
                          <span className={cn('tabular-nums', redBillBalanceDue > 0 ? 'text-[var(--color-error)]' : 'text-[var(--color-success)]')}>
                            {formatCurrency(redBillBalanceDue)}
                          </span>
                        </div>

                        {redBillTotalRounded < kittyItemCredit && (
                          <div className="p-2.5 rounded bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>
                              Item bill total ({formatCurrency(redBillTotalRounded)}) is less than Kitty Credit ({formatCurrency(kittyItemCredit)}). Cash refunds are not issued — add item value of at least {formatCurrency(kittyItemCredit - redBillTotalRounded)} more
                              {redOpenUdhari.total > 0 ? ' or adjust customer Udhari.' : '.'}
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Extra Payment Rows (when buying more than Kitty Credit) */}
                      {redRemainingAfterKitty > 0 && (
                        <div className="p-4 rounded-lg border border-[var(--color-border)] bg-white space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h4 className="font-semibold text-sm text-[var(--color-charcoal)]">
                                Additional Payment for Balance ({formatCurrency(redRemainingAfterKitty)})
                              </h4>
                              <p className="text-xs text-[var(--color-charcoal-light)]">
                                Record cash/UPI/card for the difference, or leave unpaid to add to Udhari
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              {redBillBalanceDue > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRedExtraPayments((prev) => [
                                      ...prev,
                                      { method: 'cash', amount: redBillBalanceDue, reference: '', notes: '' },
                                    ])
                                  }
                                  className="btn-secondary text-xs py-1 px-2.5"
                                >
                                  Pay Full {formatCurrency(redBillBalanceDue)}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  setRedExtraPayments((prev) => [
                                    ...prev,
                                    { method: 'cash', amount: 0, reference: '', notes: '' },
                                  ])
                                }
                                className="btn-primary text-xs py-1 px-2.5"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                Add Payment
                              </button>
                            </div>
                          </div>

                          {redExtraPayments.length > 0 && (
                            <div className="space-y-2">
                              {redExtraPayments.map((pmt, pIdx) => (
                                <div key={pIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-[var(--color-ivory)] p-2.5 rounded-lg">
                                  <div className="sm:col-span-3">
                                    <select
                                      value={pmt.method}
                                      onChange={(e) =>
                                        setRedExtraPayments((prev) =>
                                          prev.map((row, i) =>
                                            i === pIdx
                                              ? { ...row, method: e.target.value as RedemptionExtraPaymentRow['method'] }
                                              : row
                                          )
                                        )
                                      }
                                      className="input text-xs bg-white"
                                    >
                                      {EXTRA_PAYMENT_METHODS.map((m) => (
                                        <option key={m.value} value={m.value}>{m.label}</option>
                                      ))}
                                    </select>
                                  </div>
                                  <div className="sm:col-span-3">
                                    <input
                                      type="number"
                                      step="0.01"
                                      min={0}
                                      value={pmt.amount}
                                      onChange={(e) =>
                                        setRedExtraPayments((prev) =>
                                          prev.map((row, i) =>
                                            i === pIdx
                                              ? { ...row, amount: parseFloat(e.target.value) || 0 }
                                              : row
                                          )
                                        )
                                      }
                                      placeholder="Amount"
                                      className="input text-xs text-right tabular-nums bg-white"
                                    />
                                  </div>
                                  <div className="sm:col-span-5">
                                    <input
                                      value={pmt.reference}
                                      onChange={(e) =>
                                        setRedExtraPayments((prev) =>
                                          prev.map((row, i) =>
                                            i === pIdx ? { ...row, reference: e.target.value } : row
                                          )
                                        )
                                      }
                                      placeholder="UTR / Ref #"
                                      className="input text-xs bg-white"
                                    />
                                  </div>
                                  <div className="sm:col-span-1 flex justify-end">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setRedExtraPayments((prev) => prev.filter((_, i) => i !== pIdx))
                                      }
                                      className="text-[var(--color-error)] p-1"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Udhari / Biyaj Plan when still unpaid */}
                          {redBillBalanceDue > 0 && (
                            <div className="pt-3 border-t border-[var(--color-border)] space-y-3">
                              <p className="text-xs font-medium text-[var(--color-warning)] flex items-center gap-1.5">
                                <AlertCircle className="w-4 h-4 shrink-0" />
                                {!isRedGstBill && effectivePuraniUdhariAfterAdjust > 0
                                  ? `Remaining ${formatCurrency(redBillBalanceDue)} will be added into existing Udhari (${formatCurrency(effectivePuraniUdhariAfterAdjust)})`
                                  : `Remaining ${formatCurrency(redBillBalanceDue)} will be added to Udhari / Khata`}
                              </p>
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-[var(--color-ivory)] border border-[var(--color-border)]">
                                <div>
                                  <label className="label text-xs">
                                    {redUdhariRepaymentType === 'fixed_date'
                                      ? 'Biyaj % (Flat on Fixed Date)'
                                      : 'Biyaj % (Monthly Interest)'}
                                  </label>
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    step="0.1"
                                    value={redUdhariInterestRate}
                                    onChange={(e) =>
                                      setRedUdhariInterestRate(Math.max(0, parseFloat(e.target.value) || 0))
                                    }
                                    className="input text-xs text-right tabular-nums bg-white"
                                  />
                                </div>
                                <div>
                                  <label className="label text-xs">Repayment Plan</label>
                                  <select
                                    value={redUdhariRepaymentType}
                                    onChange={(e) =>
                                      setRedUdhariRepaymentType(e.target.value as 'fixed_date' | 'monthly_emi')
                                    }
                                    className="input text-xs bg-white"
                                  >
                                    <option value="fixed_date">Fixed Date</option>
                                    <option value="monthly_emi">Monthly EMI</option>
                                  </select>
                                </div>
                                {redUdhariRepaymentType === 'fixed_date' ? (
                                  <div>
                                    <label className="label text-xs">Fixed Due Date *</label>
                                    <input
                                      type="date"
                                      value={redUdhariFixedDate}
                                      onChange={(e) => setRedUdhariFixedDate(e.target.value)}
                                      className="input text-xs bg-white"
                                    />
                                  </div>
                                ) : (
                                  <div>
                                    <label className="label text-xs">EMI Duration (Months) *</label>
                                    <input
                                      type="number"
                                      min={1}
                                      max={120}
                                      value={redUdhariMonths}
                                      onChange={(e) =>
                                        setRedUdhariMonths(Math.max(1, parseInt(e.target.value, 10) || 1))
                                      }
                                      className="input text-xs text-right tabular-nums bg-white"
                                    />
                                  </div>
                                )}
                              </div>
                              <div className="p-2.5 rounded bg-[var(--color-brand-lighter)] border border-[var(--color-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span>
                                  Principal: <strong>{formatCurrency(redUdhariPreview.principal)}</strong> • Biyaj:{' '}
                                  <strong className="text-[var(--color-warning)]">+{formatCurrency(redUdhariPreview.interestAmount)}</strong> • Payable:{' '}
                                  <strong className="text-[var(--color-primary)]">{formatCurrency(redUdhariPreview.totalPayable)}</strong>
                                </span>
                                {redUdhariRepaymentType === 'monthly_emi' && (
                                  <span className="badge-primary">
                                    EMI: {formatCurrency(redUdhariPreview.emiAmount)}/mo × {redUdhariPreview.monthsCount}m
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Notes</label>
                    <textarea {...redRegister('notes')} className="input" rows={2} placeholder="Redemption notes..." />
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-3 border-t border-[var(--color-border)] bg-[var(--color-ivory)]/60 px-4 sm:px-6 py-3.5 shrink-0">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      setShowRedemptionModal(false);
                      setRedemptionMember(null);
                    }}
                    className="btn-secondary"
                  >
                    Cancel
                  </button>
                  <button type="submit" disabled={saving} className="btn-primary">
                    {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                    {saving
                      ? 'Processing...'
                      : includesPurchase
                      ? 'Process Redemption & Create Bill'
                      : 'Adjust Udhari & Close Kitty'}
                  </button>
                </div>
              </form>
            </div>

            {/* Shop Inventory Product Picker Sub-Modal */}
            {redProductPickerIndex >= 0 && (
              <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
                <div className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-2xl w-full max-h-[80vh] flex flex-col">
                  <div className="p-4 border-b border-[var(--color-border)] flex items-center justify-between">
                    <h3 className="text-lg font-heading font-semibold text-[var(--color-charcoal)]">
                      Select Shop Item for Redemption
                    </h3>
                    <button
                      type="button"
                      onClick={() => setRedProductPickerIndex(-1)}
                      className="btn-ghost p-1"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>
                  <div className="p-4 border-b border-[var(--color-border)]">
                    <input
                      type="search"
                      autoFocus
                      value={redProductSearch}
                      onChange={(e) => setRedProductSearch(e.target.value)}
                      placeholder="Search by product code or name..."
                      className="input"
                    />
                  </div>
                  <div className="overflow-y-auto p-4 space-y-2">
                    {filteredModalProducts.length === 0 ? (
                      <p className="text-sm text-center text-[var(--color-charcoal-light)] py-6">
                        No matching products found.
                      </p>
                    ) : (
                      filteredModalProducts.slice(0, 40).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            selectRedemptionProduct(redProductPickerIndex, p);
                            setRedProductPickerIndex(-1);
                            setRedProductSearch('');
                          }}
                          className="w-full text-left p-3 rounded-lg border border-[var(--color-border)] hover:bg-[var(--color-ivory)] flex items-center justify-between gap-4"
                        >
                          <div>
                            <p className="font-medium text-[var(--color-charcoal)]">
                              {p.code} — {p.name}
                            </p>
                            <p className="text-xs text-[var(--color-charcoal-light)]">
                              {p.category} • {p.metal.toUpperCase()} {p.purity} • Net {formatWeight(p.netWeight)}
                            </p>
                          </div>
                          <span className={cn('badge flex-shrink-0', p.status === 'available' ? 'badge-success' : 'badge-neutral')}>
                            {p.status}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })()}
    </MainLayout>
  );
}