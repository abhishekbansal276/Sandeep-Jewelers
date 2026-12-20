// Girvi / Gold Pledge Page - Pledge Records, Interest, Repayments
'use client';

import React, { startTransition, useEffect, useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useForm } from 'react-hook-form';
import {
  Plus,
  Edit,
  Trash2,
  Download,
  Eye,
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
  Gavel,
  Scale,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  ArrowUpRight,
  ArrowDownLeft,
  X,
  Loader2,
} from 'lucide-react';
import { formatCurrency, formatDate, formatDateTime, formatNumber, formatWeight } from '@/utils/format';
import { exportToExcel } from '@/utils/export';
import { toast } from 'react-hot-toast';
import { cn } from '@/utils/cn';
import { Customer, GirviRecord, GirviItem, GirviTransaction, ProductImage } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useConfirm } from '@/context/ConfirmContext';
import { addDocument, fetchCollection, updateDocument } from '@/lib/firestore-helpers';
import { Pagination, usePagination } from '@/components/ui/Pagination';
import { ProductPhotoThumb } from '@/components/products/ProductPhoto';
import { DrivePhotoPickerSection } from '@/components/products/PhotoUploadControl';
import {
  PendingPhotoItem,
  getPrimaryProductImage,
  uploadPendingPhotosToDrive,
} from '@/lib/product-photo';

function getGirviRecordImages(record?: GirviRecord | null): ProductImage[] {
  if (!record) return [];
  if (Array.isArray(record.images) && record.images.length > 0) {
    return record.images;
  }
  return (record.items || []).flatMap((item) => item.images || []);
}

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'card', label: 'Card' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
];

const INTEREST_METHODS = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'annual', label: 'Annual' },
  { value: 'daily', label: 'Daily' },
];

const CALCULATION_METHODS = [
  { value: 'simple', label: 'Simple Interest' },
  { value: 'compound', label: 'Compound Interest' },
];

const CALCULATION_BASIS = [
  { value: 'principal', label: 'On Principal' },
  { value: 'reducing', label: 'On Reducing Balance' },
];

export default function GirviPage() {
  const { dataReady, user, firebaseUser, branchId, branches } = useAuth();
  const { confirm } = useConfirm();
  const [records, setRecords] = useState<GirviRecord[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<GirviTransaction[]>([]);

  const [activeTab, setActiveTab] = useState<'records' | 'repayments' | 'due'>('records');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'overdue' | 'closed' | 'redeemed'>('all');
  const [selectedRecord, setSelectedRecord] = useState<GirviRecord | null>(null);
  const [showRecordModal, setShowRecordModal] = useState(false);
  const [editingRecord, setEditingRecord] = useState<GirviRecord | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [paymentRecord, setPaymentRecord] = useState<GirviRecord | null>(null);
  const [paymentType, setPaymentType] = useState<'principal' | 'interest'>('interest');
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [modalExistingImages, setModalExistingImages] = useState<ProductImage[]>([]);
  const [modalPendingPhotos, setModalPendingPhotos] = useState<PendingPhotoItem[]>([]);
  const [uploadingPhotoStep, setUploadingPhotoStep] = useState(false);

  const resetModalPhotos = (existing: ProductImage[] = []) => {
    setModalExistingImages(existing);
    setModalPendingPhotos((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      return [];
    });
  };

  useEffect(() => {
    startTransition(() => {
      setNowMs(Date.now());
    });
  }, []);

  const loadGirviData = async () => {
    setLoading(true);
    try {
      const [recData, custData, txnData] = await Promise.all([
        fetchCollection<GirviRecord>('girviRecords'),
        fetchCollection<Customer>('customers'),
        fetchCollection<GirviTransaction>('girviTransactions'),
      ]);
      setRecords(recData);
      setCustomers(custData);
      setTransactions(txnData);
    } catch {
      toast.error('Failed to load girvi data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!dataReady) return;
    loadGirviData();
  }, [dataReady]);

  const { register: recordRegister, handleSubmit: recordHandleSubmit, reset: recordReset, setValue: recordSetValue, watch: recordWatch, formState: { errors: recordErrors } } = useForm<any>({
    defaultValues: {
      customerId: '',
      branchId: 'branch_1',
      items: [],
      totalValuation: 0,
      principalAmount: 0,
      depositDate: '',
      dueDate: '',
      terms: '',
      interestMethod: 'monthly',
      interestRate: 2,
      calculationMethod: 'simple',
      calculationBasis: 'principal',
      compounding: false,
      gracePeriodDays: 15,
      rounding: 'nearest',
      paymentAllocation: 'interest_first',
      status: 'active',
    },
  });

  const { register: payRegister, handleSubmit: payHandleSubmit, reset: payReset, setValue: paySetValue, formState: { errors: payErrors } } = useForm({
    defaultValues: {
      recordId: '',
      type: 'interest',
      amount: 0,
      method: 'cash',
      reference: '',
      date: '',
      notes: '',
    },
  });

  const handleNewRecord = () => {
    setEditingRecord(null);
    recordReset({
      customerId: '',
      branchId: branchId || branches[0]?.id || 'branch_1',
      items: [],
      totalValuation: 0,
      principalAmount: 0,
      depositDate: '',
      dueDate: '',
      terms: '',
      interestMethod: 'monthly',
      interestRate: 2,
      calculationMethod: 'simple',
      calculationBasis: 'principal',
      compounding: false,
      gracePeriodDays: 15,
      rounding: 'nearest',
      paymentAllocation: 'interest_first',
      status: 'active',
    });
    resetModalPhotos([]);
    setShowRecordModal(true);
  };

  const handleEditRecord = (record: GirviRecord) => {
    setEditingRecord(record);
    recordReset({
      ...record,
      depositDate: new Date(record.depositDate).toISOString().split('T')[0],
      dueDate: new Date(record.dueDate).toISOString().split('T')[0],
    });
    resetModalPhotos(getGirviRecordImages(record));
    setShowRecordModal(true);
  };

  const onRecordSubmit = async (data: any) => {
    if (saving) return;
    const custName = customers.find((c) => c.id === data.customerId)?.name || 'customer';
    const ok = await confirm({
      title: editingRecord ? 'Confirm Update Pledge Record' : 'Confirm Create Pledge Record',
      message: `${editingRecord ? 'Update' : 'Create'} pledge record for ${custName} with principal ${formatCurrency(Number(data.principalAmount) || 0)}?`,
      confirmLabel: editingRecord ? 'Update Record' : 'Create Record',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const now = new Date();
      let combinedImages = [...modalExistingImages];
      if (modalPendingPhotos.length > 0) {
        setUploadingPhotoStep(true);
        try {
          combinedImages = await uploadPendingPhotosToDrive({
            firebaseUser,
            existingImages: modalExistingImages,
            pendingPhotos: modalPendingPhotos,
            code: editingRecord?.id || `GIRVI-${now.getTime()}`,
            filePrefix: 'GIRVI',
          });
        } catch (photoErr) {
          const msg = photoErr instanceof Error ? photoErr.message : 'Photo upload failed';
          toast.error(`Photo upload failed: ${msg}`);
          setUploadingPhotoStep(false);
          setSaving(false);
          return;
        }
        setUploadingPhotoStep(false);
      }

      const baseItems: GirviItem[] =
        Array.isArray(data.items) && data.items.length > 0
          ? data.items.map((item: GirviItem, idx: number) =>
              idx === 0 ? { ...item, images: combinedImages } : item
            )
          : [{
              id: `gi_${now.getTime()}`,
              description: 'Gold Item',
              metal: 'gold',
              purity: '22K',
              grossWeight: 10,
              netWeight: 10,
              images: combinedImages,
              valuation: Number(data.totalValuation),
            }];

      const payload = {
        ...data,
        totalValuation: Number(data.totalValuation),
        principalAmount: Number(data.principalAmount),
        interestRate: Number(data.interestRate),
        gracePeriodDays: Number(data.gracePeriodDays || 15),
        depositDate: new Date(data.depositDate),
        dueDate: new Date(data.dueDate),
        images: combinedImages,
        items: baseItems,
        updatedAt: now,
      };
      if (editingRecord) {
        await updateDocument('girviRecords', editingRecord.id, payload);
        toast.success('Girvi record updated!');
      } else {
        await addDocument('girviRecords', { ...payload, createdAt: now, createdBy: user?.uid || '' });
        toast.success('Girvi record created!');
      }
      resetModalPhotos([]);
      setShowRecordModal(false);
      setEditingRecord(null);
      await loadGirviData();
    } catch {
      toast.error('Failed to save girvi record');
    } finally {
      setUploadingPhotoStep(false);
      setSaving(false);
    }
  };

  const handleRecordPayment = (record: GirviRecord, type: 'principal' | 'interest') => {
    setPaymentRecord(record);
    setPaymentType(type);
    const interestDue = record.principalAmount * (record.interestRate / 100);
    payReset({
      recordId: record.id,
      type,
      amount: type === 'interest' ? interestDue : 0,
      method: 'cash',
      reference: '',
      date: new Date().toISOString().split('T')[0],
      notes: type === 'interest' ? 'Monthly interest payment' : 'Principal repayment',
    });
    setShowPaymentModal(true);
  };

  const onPaymentSubmit = async (data: any) => {
    if (!paymentRecord || saving) return;
    const custName = customers.find((c) => c.id === paymentRecord.customerId)?.name || 'customer';
    const ok = await confirm({
      title: `Confirm ${data.type === 'interest' ? 'Interest' : 'Principal'} Payment`,
      message: `Record ${data.type} payment of ${formatCurrency(Number(data.amount) || 0)} for ${custName} (${paymentRecord.id})?`,
      confirmLabel: 'Record Payment',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const now = new Date();
      const payDate = new Date(data.date);
      const amount = Number(data.amount);
      const cust = customers.find(c => c.id === paymentRecord.customerId);
      const activeBranchId = branchId || branches[0]?.id || 'branch_1';

      await addDocument('girviTransactions', {
        recordId: paymentRecord.id,
        type: data.type,
        amount,
        date: payDate,
        method: data.method,
        reference: data.reference || '',
        notes: data.notes || '',
        createdAt: now,
        createdBy: user?.uid || '',
      });

      await addDocument('payments', {
        customerId: paymentRecord.customerId,
        customerName: cust?.name || 'Customer',
        type: data.type === 'interest' ? 'girvi_interest' : 'girvi_principal',
        amount,
        method: data.method,
        reference: data.reference || '',
        referenceDoc: paymentRecord.id,
        date: payDate,
        branchId: activeBranchId,
        branchName: branches.find(b => b.id === activeBranchId)?.name || 'Main Branch',
        receivedBy: user?.displayName || 'Owner',
        status: 'completed',
        createdAt: now,
      });

      toast.success(`${data.type === 'interest' ? 'Interest' : 'Principal'} payment saved!`);
      setShowPaymentModal(false);
      setPaymentRecord(null);
      await loadGirviData();
    } catch {
      toast.error('Failed to record payment');
    } finally {
      setSaving(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const badges: Record<string, string> = {
      active: 'badge-primary',
      partially_paid: 'badge-info',
      overdue: 'badge-error',
      closed: 'badge-success',
      redeemed: 'badge-success',
    };
    return badges[status] || 'badge-neutral';
  };

  const getStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      active: 'Active',
      partially_paid: 'Partially Paid',
      overdue: 'Overdue',
      closed: 'Closed',
      redeemed: 'Redeemed',
    };
    return labels[status] || status;
  };

  const calculateInterest = (record: GirviRecord) => {
    const monthlyRate = record.interestRate / 100;
    const monthlyInterest = record.principalAmount * monthlyRate;
    const monthsElapsed = nowMs !== null
      ? Math.max(0, Math.floor((nowMs - new Date(record.depositDate).getTime()) / (30 * 24 * 60 * 60 * 1000)))
      : 0;
    const totalInterestAccrued = monthlyInterest * monthsElapsed;
    const paidInterest = transactions
      .filter(t => t.recordId === record.id && t.type === 'interest')
      .reduce((sum, t) => sum + t.amount, 0);
    const paidPrincipal = transactions
      .filter(t => t.recordId === record.id && t.type === 'principal')
      .reduce((sum, t) => sum + t.amount, 0);
    const outstandingPrincipal = record.principalAmount - paidPrincipal;
    const outstandingInterest = totalInterestAccrued - paidInterest;

    return {
      monthlyInterest,
      totalInterestAccrued,
      paidInterest,
      paidPrincipal,
      outstandingPrincipal,
      outstandingInterest,
      totalOutstanding: outstandingPrincipal + outstandingInterest,
      monthsElapsed,
    };
  };

  const filteredRecords = records.filter(record => {
    const customer = customers.find(c => c.id === record.customerId);
    const matchesSearch = customer?.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      customer?.mobile.includes(searchQuery) ||
      record.id.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = filterStatus === 'all' || record.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const activeRecords = records.filter(r => r.status === 'active' || r.status === 'partially_paid');
  const overdueRecords = records.filter(r => r.status === 'overdue');
  const totalPrincipal = records.reduce((sum, r) => sum + r.principalAmount, 0);
  const totalValuation = records.reduce((sum, r) => sum + r.totalValuation, 0);
  const totalOutstandingInterest = activeRecords.reduce((sum, r) => sum + calculateInterest(r).outstandingInterest, 0);

  const sortedTransactions = [...transactions].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );
  const duePledgesList = records
    .filter((r) => r.status === 'active' || r.status === 'partially_paid' || r.status === 'overdue')
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime());
  const selectedRecordTransactions = selectedRecord
    ? sortedTransactions.filter((t) => t.recordId === selectedRecord.id)
    : [];

  const recordsPagination = usePagination(filteredRecords, 10);
  const repaymentsPagination = usePagination(sortedTransactions, 10);
  const dueRecordsPagination = usePagination(duePledgesList, 10);
  const recordTxnsPagination = usePagination(selectedRecordTransactions, 10);

  return (
    <MainLayout pageLoading={loading} loadingLabel="Girvi / Gold Pledge">
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-heading font-semibold text-[var(--color-charcoal)]">Girvi / Gold Pledge</h1>
            <p className="text-[var(--color-charcoal-light)] mt-1">Pledge records, configurable interest, and repayment tracking</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const rows = filteredRecords.map((r) => {
                  const cust = customers.find((c) => c.id === r.customerId);
                  return {
                    'Pledge ID': r.id,
                    Customer: cust?.name || r.customerId,
                    Mobile: cust?.mobile || '',
                    'Deposit Date': formatDate(r.depositDate),
                    'Due Date': formatDate(r.dueDate),
                    Valuation: r.totalValuation,
                    Principal: r.principalAmount,
                    'Interest Rate (%)': r.interestRate,
                    Method: r.interestMethod,
                    Status: getStatusLabel(r.status),
                  };
                });
                const ok = await exportToExcel(
                  rows,
                  `girvi-pledges-${new Date().toISOString().split('T')[0]}.xlsx`,
                  'Girvi Pledges'
                );
                if (ok) toast.success('Girvi records exported to Excel!');
                else toast.error('No records to export');
              }}
              className="btn-secondary"
            >
              <Download className="w-4 h-4" />
              Export Excel
            </button>
            <button onClick={handleNewRecord} className="btn-primary">
              <Plus className="w-4 h-4" />
              New Pledge
            </button>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 gap-4">
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Active Pledges</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-charcoal)] mt-1 tabular-nums whitespace-nowrap">{activeRecords.length}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--color-champagne)] shrink-0">
                <Gavel className="w-5 h-5 text-[var(--color-primary)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Overdue</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-error)] mt-1 tabular-nums whitespace-nowrap">{overdueRecords.length}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-red-50 shrink-0">
                <AlertTriangle className="w-5 h-5 text-[var(--color-error)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Total Principal</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-primary)] mt-1 tabular-nums whitespace-nowrap">{formatCurrency(totalPrincipal)}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--color-champagne)] shrink-0">
                <Coins className="w-5 h-5 text-[var(--color-primary)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Total Valuation</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-charcoal)] mt-1 tabular-nums whitespace-nowrap">{formatCurrency(totalValuation)}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--color-champagne)] shrink-0">
                <Scale className="w-5 h-5 text-[var(--color-primary)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Outstanding Interest</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-warning)] mt-1 tabular-nums whitespace-nowrap">{formatCurrency(totalOutstandingInterest)}</p>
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
                { id: 'records', label: 'Pledge Records', icon: Gavel },
                { id: 'repayments', label: 'Repayments', icon: CreditCard },
                { id: 'due', label: 'Due Dates', icon: Calendar },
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
            {/* Records Tab */}
            {activeTab === 'records' && (
              <div className="space-y-0">
                {/* Filters */}
                <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)] flex flex-col sm:flex-row gap-4">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-charcoal-light)]" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search by customer, record ID..."
                      className="input pl-10"
                    />
                  </div>
                  <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)} className="input w-full sm:w-auto">
                    <option value="all">All Status</option>
                    <option value="active">Active</option>
                    <option value="partially_paid">Partially Paid</option>
                    <option value="overdue">Overdue</option>
                    <option value="closed">Closed</option>
                    <option value="redeemed">Redeemed</option>
                  </select>
                </div>

                {/* Records List */}
                <div className="table-container max-h-[600px] overflow-y-auto">
                  <table className="table">
                    <thead className="sticky top-0 z-10">
                      <tr>
                        <th className="w-16">Photo</th>
                        <th>Record ID</th>
                        <th>Customer</th>
                        <th>Items</th>
                        <th className="text-right">Valuation</th>
                        <th className="text-right">Principal</th>
                        <th>Interest Rate</th>
                        <th>Deposit / Due</th>
                        <th>Status</th>
                        <th className="w-32">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recordsPagination.paginatedItems.map((record) => {
                        const customer = customers.find(c => c.id === record.customerId);
                        const interest = calculateInterest(record);
                        const recordImages = getGirviRecordImages(record);
                        return (
                          <tr key={record.id} className={record.status === 'overdue' ? 'bg-red-50/30' : ''}>
                            <td>
                              <ProductPhotoThumb
                                image={getPrimaryProductImage({ images: recordImages })}
                                alt={`${record.id} - ${customer?.name || 'Pledge Item'}`}
                                size="sm"
                              />
                            </td>
                            <td className="font-mono font-medium">{record.id}</td>
                            <td>
                              <p className="font-medium">{customer?.name}</p>
                              <p className="text-sm text-[var(--color-charcoal-light)]">{customer?.mobile}</p>
                            </td>
                            <td>
                              <div className="space-y-1">
                                {record.items.map((item, i) => (
                                  <div key={item.id} className="text-sm">
                                    <span className="font-medium">{item.description}</span>
                                    <span className="text-[var(--color-charcoal-light)] ml-2">{formatWeight(item.netWeight)} • {item.purity}</span>
                                  </div>
                                ))}
                              </div>
                            </td>
                            <td className="text-right font-medium">{formatCurrency(record.totalValuation)}</td>
                            <td className="text-right font-semibold text-[var(--color-primary)]">{formatCurrency(record.principalAmount)}</td>
                            <td>
                              <div className="text-sm">
                                <span className="font-medium">{record.interestRate}% {record.interestMethod}</span>
                                <div className="text-[var(--color-charcoal-light)]">{record.calculationMethod} on {record.calculationBasis}</div>
                              </div>
                            </td>
                            <td className="text-sm">
                              <div>{formatDate(record.depositDate)}</div>
                              <div className="text-[var(--color-charcoal-light)]">Due: {formatDate(record.dueDate)}</div>
                            </td>
                            <td><span className={cn('badge', getStatusBadge(record.status))}>{getStatusLabel(record.status)}</span></td>
                            <td>
                              <div className="flex items-center gap-1">
                                <button onClick={() => setSelectedRecord(record)} className="btn-ghost p-1.5" aria-label="View details">
                                  <Eye className="w-4 h-4" />
                                </button>
                                <button onClick={() => handleEditRecord(record)} className="btn-ghost p-1.5" aria-label="Edit">
                                  <Edit className="w-4 h-4" />
                                </button>
                                {(record.status === 'active' || record.status === 'partially_paid') && (
                                  <>
                                    <button onClick={() => handleRecordPayment(record, 'interest')} className="btn-ghost p-1.5 text-[var(--color-primary)] hover:bg-[var(--color-champagne)]" aria-label="Collect interest">
                                      <Coins className="w-4 h-4" />
                                    </button>
                                    <button onClick={() => handleRecordPayment(record, 'principal')} className="btn-ghost p-1.5 text-[var(--color-success)] hover:bg-green-50" aria-label="Collect principal">
                                      <ArrowDownLeft className="w-4 h-4" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  <Pagination
                    currentPage={recordsPagination.currentPage}
                    totalItems={recordsPagination.totalItems}
                    pageSize={recordsPagination.pageSize}
                    onPageChange={recordsPagination.setCurrentPage}
                    onPageSizeChange={recordsPagination.setPageSize}
                    itemLabel="pledge records"
                  />
                </div>

                {filteredRecords.length === 0 && (
                  <div className="text-center py-12">
                    <Gavel className="w-12 h-12 text-[var(--color-border)] mx-auto mb-4" />
                    <p className="text-[var(--color-charcoal-light)]">No pledge records found</p>
                  </div>
                )}
              </div>
            )}

            {/* Repayments Tab */}
            {activeTab === 'repayments' && (
              <div className="space-y-0">
                {/* Filters */}
                <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)] flex flex-col sm:flex-row gap-4">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-charcoal-light)]" />
                    <input type="search" placeholder="Search repayments..." className="input pl-10" />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <select className="input w-full sm:w-auto"><option value="all">All Types</option><option value="interest">Interest</option><option value="principal">Principal</option></select>
                    <select className="input w-full sm:w-auto"><option value="all">All Methods</option><option value="cash">Cash</option><option value="upi">UPI</option><option value="bank_transfer">Bank Transfer</option></select>
                  </div>
                </div>

                {/* Repayments Table */}
                <div className="table-container">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Record ID</th>
                        <th>Customer</th>
                        <th>Type</th>
                        <th className="text-right">Amount</th>
                        <th>Method</th>
                        <th>Reference</th>
                        <th>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {repaymentsPagination.paginatedItems.map((txn) => {
                          const record = records.find(r => r.id === txn.recordId);
                          const customer = record ? customers.find(c => c.id === record.customerId) : null;
                          return (
                            <tr key={txn.id}>
                              <td>{formatDate(txn.date)}</td>
                              <td className="font-mono">{txn.recordId}</td>
                              <td>{customer?.name}</td>
                              <td>
                                <span className={cn('badge', txn.type === 'interest' ? 'badge-warning' : 'badge-success')}>
                                  {txn.type === 'interest' ? <ArrowUpRight className="w-3 h-3 mr-1" /> : <ArrowDownLeft className="w-3 h-3 mr-1" />}
                                  {txn.type === 'interest' ? 'Interest' : 'Principal'}
                                </span>
                              </td>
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
                    currentPage={repaymentsPagination.currentPage}
                    totalItems={repaymentsPagination.totalItems}
                    pageSize={repaymentsPagination.pageSize}
                    onPageChange={repaymentsPagination.setCurrentPage}
                    onPageSizeChange={repaymentsPagination.setPageSize}
                    itemLabel="repayments"
                  />
                </div>
              </div>
            )}

            {/* Due Dates Tab */}
            {activeTab === 'due' && (
              <div className="space-y-0">
                <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)]">
                  <h3 className="font-semibold text-[var(--color-charcoal)]">Upcoming & Overdue Payments</h3>
                </div>

                <div className="table-container">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Record ID</th>
                        <th>Customer</th>
                        <th className="text-right">Principal</th>
                        <th className="text-right">Monthly Interest</th>
                        <th className="text-right">Outstanding Interest</th>
                        <th className="text-right">Total Outstanding</th>
                        <th>Due Date</th>
                        <th>Status</th>
                        <th className="w-24">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dueRecordsPagination.paginatedItems.map((record) => {
                          const customer = customers.find(c => c.id === record.customerId);
                          const interest = calculateInterest(record);
                          const isOverdue = nowMs !== null && new Date(record.dueDate).getTime() < nowMs;
                          return (
                            <tr key={record.id} className={isOverdue ? 'bg-red-50/30' : ''}>
                              <td className="font-mono font-medium">{record.id}</td>
                              <td>
                                <p className="font-medium">{customer?.name}</p>
                                <p className="text-sm text-[var(--color-charcoal-light)]">{customer?.mobile}</p>
                              </td>
                              <td className="text-right">{formatCurrency(interest.outstandingPrincipal)}</td>
                              <td className="text-right">{formatCurrency(interest.monthlyInterest)}</td>
                              <td className="text-right text-[var(--color-warning)]">{formatCurrency(interest.outstandingInterest)}</td>
                              <td className="text-right font-semibold text-[var(--color-error)]">{formatCurrency(interest.totalOutstanding)}</td>
                              <td>
                                <div>{formatDate(record.dueDate)}</div>
                                <div className="text-sm text-[var(--color-charcoal-light)]">{record.interestMethod} interest</div>
                              </td>
                              <td>
                                <span className={cn('badge', isOverdue ? 'badge-error' : getStatusBadge(record.status))}>
                                  {isOverdue ? 'OVERDUE' : getStatusLabel(record.status)}
                                </span>
                              </td>
                              <td>
                                <div className="flex flex-col gap-1">
                                  <button onClick={() => handleRecordPayment(record, 'interest')} className="btn-primary text-sm">
                                    <Coins className="w-3 h-3 mr-1" />
                                    Collect Interest
                                  </button>
                                  {interest.outstandingPrincipal > 0 && (
                                    <button onClick={() => handleRecordPayment(record, 'principal')} className="btn-secondary text-sm">
                                      <ArrowDownLeft className="w-3 h-3 mr-1" />
                                      Collect Principal
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                  <Pagination
                    currentPage={dueRecordsPagination.currentPage}
                    totalItems={dueRecordsPagination.totalItems}
                    pageSize={dueRecordsPagination.pageSize}
                    onPageChange={dueRecordsPagination.setCurrentPage}
                    onPageSizeChange={dueRecordsPagination.setPageSize}
                    itemLabel="due records"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Record Detail Modal */}
      {selectedRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4">
                <div>
                  <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">Pledge Record: {selectedRecord.id}</h2>
                  <p className="text-[var(--color-charcoal-light)]">Customer: {customers.find(c => c.id === selectedRecord.customerId)?.name}</p>
                </div>
                <button onClick={() => setSelectedRecord(null)} className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]">
                  <X className="w-6 h-6" />
                </button>
              </div>

              {/* Pledged Items */}
              <div>
                <h3 className="font-semibold text-[var(--color-charcoal)] mb-4">Pledged Items</h3>
                <div className="table-container">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Description</th>
                        <th>Metal/Purity</th>
                        <th className="text-right">Gross Wt</th>
                        <th className="text-right">Net Wt</th>
                        <th>HUID</th>
                        <th className="text-right">Valuation</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedRecord.items.map((item, index) => (
                        <tr key={item.id}>
                          <td className="font-medium">{item.description}</td>
                          <td>{item.metal.toUpperCase()} {item.purity}</td>
                          <td className="text-right">{formatWeight(item.grossWeight)}</td>
                          <td className="text-right font-medium">{formatWeight(item.netWeight)}</td>
                          <td>{item.huid || <span className="text-[var(--color-border)]">-</span>}</td>
                          <td className="text-right font-semibold">{formatCurrency(item.valuation)}</td>
                        </tr>
                      ))}
                      <tr className="bg-[var(--color-cream)] font-semibold">
                        <td colSpan={5} className="text-right">Total Valuation</td>
                        <td className="text-right">{formatCurrency(selectedRecord.totalValuation)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Financial Summary */}
              {(() => {
                const interest = calculateInterest(selectedRecord);
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="card p-4">
                      <p className="text-sm text-[var(--color-charcoal-light)]">Principal Amount</p>
                      <p className="text-xl font-bold text-[var(--color-primary)]">{formatCurrency(interest.outstandingPrincipal)}</p>
                      <p className="text-xs text-[var(--color-charcoal-light)]">Paid: {formatCurrency(interest.paidPrincipal)}</p>
                    </div>
                    <div className="card p-4">
                      <p className="text-sm text-[var(--color-charcoal-light)]">Monthly Interest</p>
                      <p className="text-xl font-bold text-[var(--color-warning)]">{formatCurrency(interest.monthlyInterest)}</p>
                      <p className="text-xs text-[var(--color-charcoal-light)]">Rate: {selectedRecord.interestRate}% {selectedRecord.interestMethod}</p>
                    </div>
                    <div className="card p-4">
                      <p className="text-sm text-[var(--color-charcoal-light)]">Outstanding Interest</p>
                      <p className="text-xl font-bold text-[var(--color-error)]">{formatCurrency(interest.outstandingInterest)}</p>
                      <p className="text-xs text-[var(--color-charcoal-light)]">Accrued: {formatCurrency(interest.totalInterestAccrued)}</p>
                    </div>
                    <div className="card p-4">
                      <p className="text-sm text-[var(--color-charcoal-light)]">Total Outstanding</p>
                      <p className="text-xl font-bold text-[var(--color-charcoal)]">{formatCurrency(interest.totalOutstanding)}</p>
                      <p className="text-xs text-[var(--color-charcoal-light)]">Due: {formatDate(selectedRecord.dueDate)}</p>
                    </div>
                  </div>
                );
              })()}

              {/* Interest Configuration */}
              <div className="border-t border-[var(--color-border)] pt-6">
                <h3 className="font-semibold text-[var(--color-charcoal)] mb-4">Interest Configuration</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
                  <div className="p-3 bg-[var(--color-ivory)] rounded-lg">
                    <p className="text-[var(--color-charcoal-light)]">Method</p>
                    <p className="font-medium capitalize">{selectedRecord.interestMethod}</p>
                  </div>
                  <div className="p-3 bg-[var(--color-ivory)] rounded-lg">
                    <p className="text-[var(--color-charcoal-light)]">Rate</p>
                    <p className="font-medium">{selectedRecord.interestRate}%</p>
                  </div>
                  <div className="p-3 bg-[var(--color-ivory)] rounded-lg">
                    <p className="text-[var(--color-charcoal-light)]">Calculation</p>
                    <p className="font-medium capitalize">{selectedRecord.calculationMethod} on {selectedRecord.calculationBasis}</p>
                  </div>
                  <div className="p-3 bg-[var(--color-ivory)] rounded-lg">
                    <p className="text-[var(--color-charcoal-light)]">Compounding</p>
                    <p className="font-medium">{selectedRecord.compounding ? 'Enabled' : 'Disabled'}</p>
                  </div>
                  <div className="p-3 bg-[var(--color-ivory)] rounded-lg">
                    <p className="text-[var(--color-charcoal-light)]">Grace Period</p>
                    <p className="font-medium">{selectedRecord.gracePeriodDays} days</p>
                  </div>
                  <div className="p-3 bg-[var(--color-ivory)] rounded-lg">
                    <p className="text-[var(--color-charcoal-light)]">Rounding</p>
                    <p className="font-medium capitalize">{selectedRecord.rounding}</p>
                  </div>
                  <div className="p-3 bg-[var(--color-ivory)] rounded-lg">
                    <p className="text-[var(--color-charcoal-light)]">Payment Allocation</p>
                    <p className="font-medium capitalize">{selectedRecord.paymentAllocation.replace('_', ' ')}</p>
                  </div>
                </div>
              </div>

              {/* Terms */}
              <div className="border-t border-[var(--color-border)] pt-6">
                <h3 className="font-semibold text-[var(--color-charcoal)] mb-2">Terms & Conditions</h3>
                <p className="text-[var(--color-charcoal-light)] bg-[var(--color-ivory)] p-4 rounded-lg">{selectedRecord.terms}</p>
              </div>

              {/* Pledged Item Photos */}
              <div className="border-t border-[var(--color-border)] pt-6 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-[var(--color-charcoal)]">Pledged Item Photos</h3>
                  <button
                    type="button"
                    onClick={() => {
                      const target = selectedRecord;
                      setSelectedRecord(null);
                      handleEditRecord(target);
                    }}
                    className="text-xs font-semibold text-[var(--color-antique-gold)] hover:underline"
                  >
                    + Add / Manage Photos
                  </button>
                </div>
                {(() => {
                  const imgs = getGirviRecordImages(selectedRecord);
                  if (imgs.length === 0) {
                    return (
                      <p className="text-xs text-[var(--color-charcoal-light)]">
                        No pledge photos uploaded for this record.
                      </p>
                    );
                  }
                  return (
                    <div className="flex flex-wrap gap-3">
                      {imgs.map((img, i) => (
                        <div key={img.id || img.driveFileId || i}>
                          <ProductPhotoThumb
                            image={img}
                            alt={`${selectedRecord.id} (${i + 1})`}
                            size="lg"
                          />
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>

              {/* Transaction History */}
              <div className="border-t border-[var(--color-border)] pt-6">
                <h3 className="font-semibold text-[var(--color-charcoal)] mb-4">Repayment History</h3>
                <div className="table-container">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Type</th>
                        <th className="text-right">Amount</th>
                        <th>Method</th>
                        <th>Reference</th>
                        <th>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recordTxnsPagination.paginatedItems.map((txn) => (
                          <tr key={txn.id}>
                            <td>{formatDate(txn.date)}</td>
                            <td>
                              <span className={cn('badge', txn.type === 'interest' ? 'badge-warning' : 'badge-success')}>
                                {txn.type === 'interest' ? 'Interest' : 'Principal'}
                              </span>
                            </td>
                            <td className="text-right font-semibold">{formatCurrency(txn.amount)}</td>
                            <td><span className="badge-primary">{txn.method}</span></td>
                            <td>{txn.reference || '-'}</td>
                            <td>{txn.notes || '-'}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                  <Pagination
                    currentPage={recordTxnsPagination.currentPage}
                    totalItems={recordTxnsPagination.totalItems}
                    pageSize={recordTxnsPagination.pageSize}
                    onPageChange={recordTxnsPagination.setCurrentPage}
                    onPageSizeChange={recordTxnsPagination.setPageSize}
                    itemLabel="payments"
                    compact
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Record Modal */}
      {showRecordModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <form onSubmit={recordHandleSubmit(onRecordSubmit)} className="p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4">
                <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                  {editingRecord ? 'Edit Pledge Record' : 'New Pledge Record'}
                </h2>
                <button type="button" onClick={() => { resetModalPhotos([]); setShowRecordModal(false); setEditingRecord(null); }} className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]">
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Customer *</label>
                  <select {...recordRegister('customerId', { required: true })} className={cn('input', recordErrors.customerId && 'input-error')}>
                    <option value="">Select Customer</option>
                    {customers.map(c => <option key={c.id} value={c.id}>{c.name} ({c.mobile})</option>)}
                  </select>
                  {recordErrors.customerId && <p className="text-sm text-[var(--color-error)] mt-1">{String(recordErrors.customerId.message || 'Customer is required')}</p>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Branch</label>
                    <select {...recordRegister('branchId')} className="input">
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
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Status</label>
                    <select {...recordRegister('status')} className="input">
                      <option value="active">Active</option>
                      <option value="partially_paid">Partially Paid</option>
                      <option value="overdue">Overdue</option>
                      <option value="closed">Closed</option>
                      <option value="redeemed">Redeemed</option>
                    </select>
                  </div>
                </div>

                {/* Pledged Items Summary */}
                <div className="border-t border-[var(--color-border)] pt-4">
                  <h3 className="font-semibold text-[var(--color-charcoal)] mb-2">Pledged Items & Terms</h3>
                  <textarea
                    {...recordRegister('terms')}
                    className="input"
                    rows={2}
                    placeholder="Enter pledged jewellery item descriptions, purity, net weight, and terms..."
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Total Valuation *</label>
                    <input type="number" step="0.01" {...recordRegister('totalValuation', { required: true })} className="input" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Principal Amount *</label>
                    <input type="number" step="0.01" {...recordRegister('principalAmount', { required: true })} className="input" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Deposit Date *</label>
                    <input type="date" {...recordRegister('depositDate', { required: true })} className="input" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Due Date *</label>
                    <input type="date" {...recordRegister('dueDate', { required: true })} className="input" />
                  </div>
                </div>

                {/* Interest Configuration */}
                <div className="border-t border-[var(--color-border)] pt-4">
                  <h3 className="font-semibold text-[var(--color-charcoal)] mb-4">Interest Configuration</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Interest Method *</label>
                      <select {...recordRegister('interestMethod', { required: true })} className="input">
                        {INTEREST_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Interest Rate (%) *</label>
                      <input type="number" step="0.01" {...recordRegister('interestRate', { required: true, min: 0 })} className="input" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Calculation Method</label>
                      <select {...recordRegister('calculationMethod')} className="input">
                        {CALCULATION_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Calculation Basis</label>
                      <select {...recordRegister('calculationBasis')} className="input">
                        {CALCULATION_BASIS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="flex items-center gap-2">
                        <input type="checkbox" {...recordRegister('compounding')} className="w-4 h-4 text-[var(--color-primary)] border-[var(--color-border)] rounded" />
                        <span className="text-sm text-[var(--color-charcoal)]">Enable Compounding</span>
                      </label>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Grace Period (days)</label>
                      <input type="number" {...recordRegister('gracePeriodDays')} className="input" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Rounding</label>
                      <select {...recordRegister('rounding')} className="input">
                        <option value="none">None</option>
                        <option value="nearest">Nearest</option>
                        <option value="up">Up</option>
                        <option value="down">Down</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Payment Allocation</label>
                      <select {...recordRegister('paymentAllocation')} className="input">
                        <option value="interest_first">Interest First</option>
                        <option value="principal_first">Principal First</option>
                        <option value="proportional">Proportional</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Terms & Conditions</label>
                  <textarea {...recordRegister('terms')} className="input" rows={3} placeholder="Terms of the pledge agreement..." />
                </div>

                <div>
                  <DrivePhotoPickerSection
                    title="Pledged Item Photos"
                    helperText="Optional: capture with camera or upload photo(s) of the pledged jewellery items."
                    existingImages={modalExistingImages}
                    pendingPhotos={modalPendingPhotos}
                    onExistingImagesChange={setModalExistingImages}
                    onPendingPhotosChange={setModalPendingPhotos}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-[var(--color-border)] pt-4">
                <button type="button" disabled={saving} onClick={() => { resetModalPhotos([]); setShowRecordModal(false); setEditingRecord(null); }} className="btn-secondary">Cancel</button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {uploadingPhotoStep
                        ? 'Uploading photo...'
                        : editingRecord
                          ? 'Updating...'
                          : 'Creating...'}
                    </>
                  ) : (
                    `${editingRecord ? 'Update' : 'Create'} Record`
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {showPaymentModal && paymentRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
          <div className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden">
            <form onSubmit={payHandleSubmit(onPaymentSubmit)} className="flex flex-col min-h-0 max-h-[90vh]">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 sm:px-6 py-4 shrink-0">
                <h2 className="text-lg sm:text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                  Record {paymentType === 'interest' ? 'Interest' : 'Principal'} Payment
                </h2>
                <button type="button" onClick={() => { setShowPaymentModal(false); setPaymentRecord(null); }} className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)] p-1">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-4 sm:px-6 py-4 space-y-4 overflow-y-auto flex-1 min-h-0">
                <div className="p-3.5 bg-[var(--color-ivory)] rounded-lg border border-[var(--color-border-light)] space-y-0.5">
                  <p className="text-sm text-[var(--color-charcoal-light)]">Record: {paymentRecord.id}</p>
                  <p className="font-semibold text-[var(--color-charcoal)]">{customers.find(c => c.id === paymentRecord.customerId)?.name}</p>
                  <p className="text-sm text-[var(--color-charcoal-light)]">Principal: {formatCurrency(paymentRecord.principalAmount)}</p>
                  <p className="text-sm text-[var(--color-charcoal-light)]">Interest: {paymentRecord.interestRate}% {paymentRecord.interestMethod}</p>
                </div>

                <input type="hidden" {...payRegister('recordId')} value={paymentRecord.id} />
                <input type="hidden" {...payRegister('type')} value={paymentType} />

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Amount *</label>
                  <input type="number" step="0.01" {...payRegister('amount', { required: true, min: 1 })} className={cn('input', payErrors.amount && 'input-error')} />
                  {payErrors.amount && <p className="text-sm text-[var(--color-error)] mt-1">{payErrors.amount.message}</p>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Method *</label>
                    <select {...payRegister('method', { required: true })} className="input">
                      {PAYMENT_METHODS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Date *</label>
                    <input type="date" {...payRegister('date', { required: true })} className="input" />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Reference / UTR</label>
                  <input {...payRegister('reference')} className="input" placeholder="Transaction reference" />
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Notes</label>
                  <textarea {...payRegister('notes')} className="input" rows={2} />
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-3 border-t border-[var(--color-border)] bg-[var(--color-ivory)]/60 px-4 sm:px-6 py-3.5 shrink-0">
                <button type="button" disabled={saving} onClick={() => { setShowPaymentModal(false); setPaymentRecord(null); }} className="btn-secondary">Cancel</button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : paymentType === 'interest' ? (
                    <Coins className="w-4 h-4" />
                  ) : (
                    <ArrowDownLeft className="w-4 h-4" />
                  )}
                  {saving ? 'Recording...' : 'Record Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </MainLayout>
  );
}