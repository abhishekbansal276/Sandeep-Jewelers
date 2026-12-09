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
} from 'lucide-react';
import { formatCurrency, formatDate, formatNumber } from '@/utils/format';
import { exportToExcel } from '@/utils/export';
import { toast } from 'react-hot-toast';
import { cn } from '@/utils/cn';
import { Customer, KittyScheme, KittyMember, KittyTransaction } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useConfirm } from '@/context/ConfirmContext';
import { addDocument, fetchCollection, updateDocument } from '@/lib/firestore-helpers';
import { Pagination, usePagination } from '@/components/ui/Pagination';

const PAYMENT_METHODS = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'card', label: 'Card' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'other', label: 'Other' },
];

export default function KittyPage() {
  const { dataReady, user, branchId, branches } = useAuth();
  const { confirm } = useConfirm();
  const [schemes, setSchemes] = useState<KittyScheme[]>([]);
  const [members, setMembers] = useState<KittyMember[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<KittyTransaction[]>([]);
  const [loading, setLoading] = useState(true);

  const loadKittyData = async () => {
    setLoading(true);
    try {
      const [sData, mData, cData, tData] = await Promise.all([
        fetchCollection<KittyScheme>('kittySchemes'),
        fetchCollection<KittyMember>('kittyMembers'),
        fetchCollection<Customer>('customers'),
        fetchCollection<KittyTransaction>('kittyTransactions'),
      ]);
      setSchemes(sData);
      setMembers(mData);
      setCustomers(cData);
      setTransactions(tData);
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

  const { register: redRegister, handleSubmit: redHandleSubmit, reset: redReset, formState: { errors: redErrors } } = useForm({
    defaultValues: {
      memberId: '',
      amount: 0,
      method: 'bank_transfer',
      reference: '',
      billId: '',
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

  const handleRedemption = (member: KittyMember) => {
    setRedemptionMember(member);
    const scheme = schemes.find((s) => s.id === member.schemeId);
    const { bonus } = calculateSchemeBonus(member, scheme);
    redReset({
      memberId: member.id,
      amount: member.totalPaid + bonus,
      method: 'bank_transfer',
      reference: '',
      billId: '',
      notes: 'Maturity redemption with bonus',
    });
    setShowRedemptionModal(true);
  };

  const onRedemptionSubmit = async (data: any) => {
    if (!redemptionMember || saving) return;
    const custName = customers.find((c) => c.id === redemptionMember.customerId)?.name || 'member';
    const ok = await confirm({
      title: 'Confirm Process Redemption',
      message: `Process maturity redemption of ${formatCurrency(Number(data.amount) || 0)} for ${custName} (${redemptionMember.tokenNumber})?`,
      confirmLabel: 'Process Redemption',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const now = new Date();
      await addDocument('kittyTransactions', {
        schemeId: redemptionMember.schemeId,
        memberId: redemptionMember.id,
        type: 'redemption',
        amount: Number(data.amount),
        date: now,
        method: data.method,
        reference: data.reference || '',
        billId: data.billId || '',
        notes: data.notes || '',
        createdAt: now,
        createdBy: user?.uid || '',
      });
      await updateDocument('kittyMembers', redemptionMember.id, {
        status: 'closed',
        updatedAt: now,
      });
      toast.success('Redemption processed!');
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
                          <th className="text-right">Total Deposited</th>
                          <th className="text-right">Redeemed Amount</th>
                          <th>Redeemed Date</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {closedRedemptionsPagination.paginatedItems.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="text-center py-8 text-sm text-[var(--color-charcoal-light)]">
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
                            return (
                              <tr key={member.id}>
                                <td>{customer?.name || 'Unknown'}</td>
                                <td className="font-mono">{member.tokenNumber}</td>
                                <td>{scheme?.name || '-'}</td>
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
      {showRedemptionModal && redemptionMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
          <div className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden">
            <form onSubmit={redHandleSubmit(onRedemptionSubmit)} className="flex flex-col min-h-0 max-h-[90vh]">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 sm:px-6 py-4 shrink-0">
                <h2 className="text-lg sm:text-xl font-heading font-semibold text-[var(--color-charcoal)]">Process Redemption</h2>
                <button type="button" onClick={() => { setShowRedemptionModal(false); setRedemptionMember(null); }} className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)] p-1">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-4 sm:px-6 py-4 space-y-4 overflow-y-auto flex-1 min-h-0">
                {(() => {
                  const redScheme = schemes.find((s) => s.id === redemptionMember.schemeId);
                  const { bonus, label } = calculateSchemeBonus(redemptionMember, redScheme);
                  const totalRedeem = redemptionMember.totalPaid + bonus;
                  return (
                    <div className="p-4 bg-[var(--color-ivory)] rounded-lg border border-[var(--color-border)]">
                      <h4 className="font-medium text-[var(--color-charcoal)] mb-2">Redemption Summary</h4>
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <span className="text-[var(--color-charcoal-light)]">Total Deposited</span>
                        <span className="font-medium text-right">{formatCurrency(redemptionMember.totalPaid)}</span>
                        <span className="text-[var(--color-charcoal-light)]">{label}</span>
                        <span className="font-medium text-[var(--color-primary)] text-right">+{formatCurrency(bonus)}</span>
                        <span className="text-[var(--color-charcoal-light)]">Redemption Amount</span>
                        <span className="font-bold text-[var(--color-success)] text-right">{formatCurrency(totalRedeem)}</span>
                      </div>
                    </div>
                  );
                })()}

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Redemption Amount *</label>
                  <input type="number" step="0.01" {...redRegister('amount', { required: true, min: 1 })} className={cn('input font-semibold text-[var(--color-success)]', redErrors.amount && 'input-error')} />
                  {redErrors.amount && <p className="text-sm text-[var(--color-error)] mt-1">{redErrors.amount.message}</p>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Method *</label>
                    <select {...redRegister('method', { required: true })} className="input">
                      {PAYMENT_METHODS.filter(m => m.value !== 'credit').map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Bill Reference (if adjusting against bill)</label>
                  <input {...redRegister('billId')} className="input" placeholder="Bill # to adjust against" />
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Reference / UTR</label>
                  <input {...redRegister('reference')} className="input" placeholder="Transaction reference" />
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Notes</label>
                  <textarea {...redRegister('notes')} className="input" rows={2} defaultValue="Maturity redemption with bonus" />
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-3 border-t border-[var(--color-border)] bg-[var(--color-ivory)]/60 px-4 sm:px-6 py-3.5 shrink-0">
                <button type="button" disabled={saving} onClick={() => { setShowRedemptionModal(false); setRedemptionMember(null); }} className="btn-secondary">Cancel</button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
                  {saving ? 'Processing...' : 'Process Redemption'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </MainLayout>
  );
}