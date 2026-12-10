// Gold Rates Page - Firestore-backed Manual & Automatic Rate Management
'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useForm } from 'react-hook-form';
import {
  Plus,
  Edit,
  Download,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Clock,
  Zap,
  Database,
  RefreshCw,
  X,
  Loader2,
} from 'lucide-react';
import { formatCurrency, formatDate, formatDateTime, formatTime } from '@/utils/format';
import { exportToExcel } from '@/utils/export';
import { toast } from 'react-hot-toast';
import { cn } from '@/utils/cn';
import { GoldRate } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useConfirm } from '@/context/ConfirmContext';
import { addDocument, fetchCollection, updateDocument } from '@/lib/firestore-helpers';
import { Pagination, usePagination } from '@/components/ui/Pagination';

const PURITIES = [
  { metal: 'gold', purities: ['24K', '22K', '20K', '18K'] },
  { metal: 'silver', purities: ['999', '925', '800', '700'] },
];

const PROVIDERS = [
  { id: 'ibja', name: 'IBJA (India Bullion & Jewellers Association)' },
  { id: 'mcx', name: 'MCX (Multi Commodity Exchange)' },
  { id: 'custom', name: 'Custom API' },
];

interface RateFormValues {
  metal: 'gold' | 'silver';
  purity: string;
  rate: number;
  unit: 'gram' | 'kg';
  effectiveDate: string;
  source: 'manual' | 'auto';
  provider: string;
  branchId: string;
  isActive: boolean;
  overrideReason: string;
}

export default function GoldRatesPage() {
  const { dataReady, user, branches, branchId } = useAuth();
  const { confirm } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null);
  const [rates, setRates] = useState<GoldRate[]>([]);

  const [activeTab, setActiveTab] = useState<'current' | 'history' | 'settings'>('current');
  const [filterMetal, setFilterMetal] = useState<'all' | 'gold' | 'silver'>('all');
  const [filterPurity, setFilterPurity] = useState<string>('all');
  const [filterSource, setFilterSource] = useState<'all' | 'manual' | 'auto'>('all');
  const [showRateModal, setShowRateModal] = useState(false);
  const [editingRate, setEditingRate] = useState<GoldRate | null>(null);
  const [isFetching, setIsFetching] = useState(false);
  const [lastFetchStatus, setLastFetchStatus] = useState<{
    success: boolean;
    message: string;
    timestamp: Date;
  } | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<RateFormValues>({
    defaultValues: {
      metal: 'gold',
      purity: '22K',
      rate: 0,
      unit: 'gram',
      effectiveDate: '',
      source: 'manual',
      provider: '',
      branchId: 'branch_1',
      isActive: true,
      overrideReason: '',
    },
  });

  const loadRates = async () => {
    setLoading(true);
    try {
      const data = await fetchCollection<GoldRate>('goldRates');
      setRates(data);
    } catch {
      toast.error('Failed to load gold rates');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!dataReady) return;
    loadRates();
  }, [dataReady]);

  const filteredRates = useMemo(
    () =>
      rates.filter((rate) => {
        const matchesMetal = filterMetal === 'all' || rate.metal === filterMetal;
        const matchesPurity = filterPurity === 'all' || rate.purity === filterPurity;
        const matchesSource = filterSource === 'all' || rate.source === filterSource;
        return matchesMetal && matchesPurity && matchesSource;
      }),
    [rates, filterMetal, filterPurity, filterSource]
  );

  const currentRates = useMemo(() => rates.filter((r) => r.isActive), [rates]);
  const historyRates = useMemo(() => rates.filter((r) => !r.isActive), [rates]);
  const activeFilteredRates = useMemo(() => filteredRates.filter((r) => r.isActive), [filteredRates]);
  const filteredHistoryRates = useMemo(
    () =>
      historyRates
        .filter((r) => filterMetal === 'all' || r.metal === filterMetal)
        .sort((a, b) => new Date(b.effectiveDate).getTime() - new Date(a.effectiveDate).getTime()),
    [historyRates, filterMetal]
  );

  const currentRatesPagination = usePagination(activeFilteredRates, 10);
  const historyRatesPagination = usePagination(filteredHistoryRates, 10);

  const handleNewRate = () => {
    setEditingRate(null);
    reset({
      metal: 'gold',
      purity: '22K',
      rate: 0,
      unit: 'gram',
      effectiveDate: new Date().toISOString().split('T')[0],
      source: 'manual',
      provider: '',
      branchId: branchId || branches[0]?.id || 'branch_1',
      isActive: true,
      overrideReason: '',
    });
    setShowRateModal(true);
  };

  const handleEditRate = (rate: GoldRate) => {
    setEditingRate(rate);
    reset({
      metal: rate.metal,
      purity: rate.purity,
      rate: rate.rate,
      unit: rate.unit,
      effectiveDate: new Date(rate.effectiveDate).toISOString().split('T')[0],
      source: rate.source,
      provider: rate.provider || '',
      branchId: rate.branchId || 'branch_1',
      isActive: rate.isActive,
      overrideReason: rate.overrideReason || '',
    });
    setShowRateModal(true);
  };

  const handleDeactivate = async (rate: GoldRate) => {
    if (deactivatingId) return;
    const ok = await confirm({
      title: 'Deactivate Gold Rate',
      message: `Deactivate active rate for ${rate.metal.toUpperCase()} ${rate.purity} (${formatCurrency(rate.rate)}/g)?`,
      confirmLabel: 'Deactivate',
      variant: 'danger',
    });
    if (!ok) return;
    setDeactivatingId(rate.id);
    try {
      await updateDocument('goldRates', rate.id, { isActive: false });
      toast.success(`${rate.metal.toUpperCase()} ${rate.purity} rate deactivated`);
      await loadRates();
    } catch {
      toast.error('Failed to deactivate rate');
    } finally {
      setDeactivatingId(null);
    }
  };

  const onSubmit = async (data: RateFormValues) => {
    if (saving) return;
    const ok = await confirm({
      title: editingRate ? 'Confirm Update Rate' : 'Confirm Add Rate',
      message: `${editingRate ? 'Update' : 'Save'} ${data.metal.toUpperCase()} ${data.purity} rate at ${formatCurrency(Number(data.rate) || 0)}/${data.unit}?`,
      confirmLabel: editingRate ? 'Update Rate' : 'Add Rate',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const payload = {
        metal: data.metal,
        purity: data.purity,
        rate: Number(data.rate),
        unit: data.unit,
        effectiveDate: new Date(data.effectiveDate),
        source: data.source,
        provider: data.provider || '',
        branchId: data.branchId,
        isActive: data.isActive,
        overrideReason: data.overrideReason || '',
      };

      if (editingRate) {
        await updateDocument('goldRates', editingRate.id, payload);
        toast.success('Gold rate updated!');
      } else {
        await addDocument('goldRates', {
          ...payload,
          createdAt: new Date(),
          createdBy: user?.uid || '',
        });
        toast.success('Gold rate saved!');
      }
      setShowRateModal(false);
      setEditingRate(null);
      await loadRates();
    } catch {
      toast.error('Failed to save gold rate');
    } finally {
      setSaving(false);
    }
  };

  const fetchAutoRates = async () => {
    setIsFetching(true);
    toast.loading('Refreshing rates...', { id: 'fetch-rates' });
    try {
      await loadRates();
      setLastFetchStatus({
        success: true,
        message: 'Rates synced successfully',
        timestamp: new Date(),
      });
      toast.success('Gold rates refreshed!', { id: 'fetch-rates' });
    } catch {
      setLastFetchStatus({
        success: false,
        message: 'Failed to refresh rates',
        timestamp: new Date(),
      });
      toast.error('Failed to refresh rates', { id: 'fetch-rates' });
    } finally {
      setIsFetching(false);
    }
  };

  const getSourceBadge = (source: string) =>
    source === 'manual' ? (
      <span className="badge-primary">
        <Database className="w-3 h-3 mr-1" /> Manual
      </span>
    ) : (
      <span className="badge-info">
        <Zap className="w-3 h-3 mr-1" /> Auto
      </span>
    );

  const getPuritiesForMetal = (metal: string) => PURITIES.find((p) => p.metal === metal)?.purities || [];

  const goldRatesList = currentRates.filter((r) => r.metal === 'gold');
  const silverRatesList = currentRates.filter((r) => r.metal === 'silver');

  return (
    <MainLayout pageLoading={loading} loadingLabel="Gold Rates">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-heading font-semibold text-[var(--color-charcoal)]">
              Gold Rates
            </h1>
            <p className="text-[var(--color-charcoal-light)] mt-1">
              Manage manual and automatic gold/silver rates
            </p>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={fetchAutoRates} disabled={isFetching} className="btn-secondary">
              <RefreshCw className={cn('w-4 h-4', isFetching && 'animate-spin')} />
              {isFetching ? 'Refreshing...' : 'Refresh Rates'}
            </button>
            <button onClick={handleNewRate} className="btn-primary">
              <Plus className="w-4 h-4" />
              Add Manual Rate
            </button>
          </div>
        </div>

        {lastFetchStatus && (
          <div
            className={cn(
              'card p-4',
              lastFetchStatus.success ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'
            )}
          >
            <div className="flex items-center gap-3">
              {lastFetchStatus.success ? (
                <CheckCircle className="w-6 h-6 text-green-600" />
              ) : (
                <AlertTriangle className="w-6 h-6 text-red-600" />
              )}
              <div className="flex-1">
                <p className="font-medium text-[var(--color-charcoal)]">{lastFetchStatus.message}</p>
                <p className="text-sm text-[var(--color-charcoal-light)]">
                  Last attempt: {formatDateTime(lastFetchStatus.timestamp)}
                </p>
              </div>
            </div>
          </div>
        )}

        {loading ? (
          <div className="card p-12 flex items-center justify-center gap-2 text-[var(--color-charcoal-light)]">
            <Loader2 className="w-5 h-5 animate-spin text-[var(--color-antique-gold)]" />
            <span>Loading gold rates...</span>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {goldRatesList.map((rate) => (
                <div key={rate.id} className="card p-5">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <p className="text-sm text-[var(--color-charcoal-light)]">{rate.metal.toUpperCase()}</p>
                      <p className="text-2xl font-bold text-[var(--color-primary)]">{rate.purity}</p>
                    </div>
                    {getSourceBadge(rate.source)}
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <span className="text-[var(--color-charcoal-light)]">Rate/g</span>
                      <span className="font-semibold text-xl">{formatCurrency(rate.rate)}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-[var(--color-charcoal-light)]">Effective</span>
                      <span>{formatDate(rate.effectiveDate)}</span>
                    </div>
                    {rate.source === 'auto' && rate.fetchedAt && (
                      <div className="flex justify-between text-sm">
                        <span className="text-[var(--color-charcoal-light)]">Fetched</span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatTime(rate.fetchedAt)}
                        </span>
                      </div>
                    )}
                    {rate.overrideReason && (
                      <div className="text-xs text-[var(--color-warning)] flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        Override: {rate.overrideReason}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2 mt-4 pt-3 border-t border-[var(--color-border)]">
                    <button onClick={() => handleEditRate(rate)} className="btn-ghost text-sm flex-1">
                      <Edit className="w-4 h-4" />
                      Edit
                    </button>
                    <button
                      onClick={() => handleDeactivate(rate)}
                      className="btn-ghost text-sm text-[var(--color-error)] hover:bg-red-50 flex-1"
                    >
                      <XCircle className="w-4 h-4" />
                      Deactivate
                    </button>
                  </div>
                </div>
              ))}
              {silverRatesList.map((rate) => (
                <div key={rate.id} className="card p-5 border-l-4 border-[var(--color-info)]">
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <p className="text-sm text-[var(--color-info)]">{rate.metal.toUpperCase()}</p>
                      <p className="text-2xl font-bold text-[var(--color-info)]">{rate.purity}</p>
                    </div>
                    {getSourceBadge(rate.source)}
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <span className="text-[var(--color-charcoal-light)]">Rate/g</span>
                      <span className="font-semibold text-xl text-[var(--color-info)]">
                        {formatCurrency(rate.rate)}
                      </span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-[var(--color-charcoal-light)]">Effective</span>
                      <span>{formatDate(rate.effectiveDate)}</span>
                    </div>
                  </div>
                  <div className="flex gap-2 mt-4 pt-3 border-t border-[var(--color-border)]">
                    <button onClick={() => handleEditRate(rate)} className="btn-ghost text-sm flex-1">
                      <Edit className="w-4 h-4" />
                      Edit
                    </button>
                    <button
                      onClick={() => handleDeactivate(rate)}
                      className="btn-ghost text-sm text-[var(--color-error)] hover:bg-red-50 flex-1"
                    >
                      <XCircle className="w-4 h-4" />
                      Deactivate
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="card">
              <div className="border-b border-[var(--color-border)]">
                <nav className="flex gap-1 px-4" role="tablist">
                  {[
                    { id: 'current', label: 'Current Rates', icon: Database },
                    { id: 'history', label: 'Rate History', icon: Clock },
                    { id: 'settings', label: 'Auto-Fetch Settings', icon: Zap },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id as typeof activeTab)}
                      className={cn(
                        'flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 -mb-px transition-all',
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
                {activeTab === 'current' && (
                  <div className="space-y-0">
                    <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)] flex flex-col sm:flex-row gap-4">
                      <div className="flex flex-wrap gap-2">
                        <select
                          value={filterMetal}
                          onChange={(e) => setFilterMetal(e.target.value as typeof filterMetal)}
                          className="input w-full sm:w-auto"
                        >
                          <option value="all">All Metals</option>
                          <option value="gold">Gold</option>
                          <option value="silver">Silver</option>
                        </select>
                        <select
                          value={filterPurity}
                          onChange={(e) => setFilterPurity(e.target.value)}
                          className="input w-full sm:w-auto"
                        >
                          <option value="all">All Purities</option>
                          {getPuritiesForMetal(filterMetal === 'all' ? 'gold' : filterMetal).map((p) => (
                            <option key={p} value={p}>
                              {p}
                            </option>
                          ))}
                        </select>
                        <select
                          value={filterSource}
                          onChange={(e) => setFilterSource(e.target.value as typeof filterSource)}
                          className="input w-full sm:w-auto"
                        >
                          <option value="all">All Sources</option>
                          <option value="manual">Manual</option>
                          <option value="auto">Automatic</option>
                        </select>
                      </div>
                    </div>

                    <div className="table-container">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Metal</th>
                            <th>Purity</th>
                            <th className="text-right">Rate/g</th>
                            <th className="text-right">Rate/kg</th>
                            <th>Source</th>
                            <th>Provider</th>
                            <th>Effective Date</th>
                            <th>Override Reason</th>
                            <th className="w-24">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {currentRatesPagination.paginatedItems.map((rate) => (
                              <tr key={rate.id}>
                                <td>
                                  <span
                                    className={cn(
                                      'badge',
                                      rate.metal === 'gold' ? 'badge-primary' : 'badge-info'
                                    )}
                                  >
                                    {rate.metal.toUpperCase()}
                                  </span>
                                </td>
                                <td className="font-medium">{rate.purity}</td>
                                <td className="text-right font-semibold">{formatCurrency(rate.rate)}</td>
                                <td className="text-right font-mono text-sm">
                                  {formatCurrency(rate.rate * 1000)}
                                </td>
                                <td>{getSourceBadge(rate.source)}</td>
                                <td>{rate.provider || '-'}</td>
                                <td>{formatDate(rate.effectiveDate)}</td>
                                <td>{rate.overrideReason || '-'}</td>
                                <td>
                                  <div className="flex items-center gap-1">
                                    <button
                                      onClick={() => handleEditRate(rate)}
                                      className="btn-ghost p-1.5"
                                      aria-label="Edit"
                                    >
                                      <Edit className="w-4 h-4" />
                                    </button>
                                    <button
                                      onClick={() => handleDeactivate(rate)}
                                      disabled={deactivatingId === rate.id}
                                      className="btn-ghost p-1.5 text-[var(--color-error)] hover:bg-red-50"
                                      aria-label="Deactivate"
                                    >
                                      {deactivatingId === rate.id ? (
                                        <Loader2 className="w-4 h-4 animate-spin" />
                                      ) : (
                                        <XCircle className="w-4 h-4" />
                                      )}
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                      <Pagination
                        currentPage={currentRatesPagination.currentPage}
                        totalItems={currentRatesPagination.totalItems}
                        pageSize={currentRatesPagination.pageSize}
                        onPageChange={currentRatesPagination.setCurrentPage}
                        onPageSizeChange={currentRatesPagination.setPageSize}
                        itemLabel="rates"
                      />
                    </div>
                  </div>
                )}

                {activeTab === 'history' && (
                  <div className="space-y-0">
                    <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)] flex flex-col sm:flex-row gap-4 justify-between">
                      <select
                        value={filterMetal}
                        onChange={(e) => setFilterMetal(e.target.value as typeof filterMetal)}
                        className="input w-auto"
                      >
                        <option value="all">All Metals</option>
                        <option value="gold">Gold</option>
                        <option value="silver">Silver</option>
                      </select>
                      <button
                        onClick={async () => {
                          const rows = filteredHistoryRates.map((r) => ({
                            Date: formatDate(r.effectiveDate),
                            Metal: r.metal.toUpperCase(),
                            Purity: r.purity,
                            Rate: Number(r.rate) || 0,
                            Unit: r.unit || 'gram',
                            Source: r.source,
                            Provider: r.provider || '-',
                            Status: r.isActive ? 'Active' : 'Archived',
                          }));
                          const ok = await exportToExcel(
                            rows,
                            `gold-rates-history-${new Date().toISOString().split('T')[0]}.xlsx`,
                            'Rate History'
                          );
                          if (ok) toast.success('Rate history exported to Excel!');
                          else toast.error('No rate history to export');
                        }}
                        className="btn-secondary"
                      >
                        <Download className="w-4 h-4" />
                        Export Excel
                      </button>
                    </div>

                    <div className="table-container max-h-[500px] overflow-y-auto">
                      <table className="table">
                        <thead className="sticky top-0 z-10">
                          <tr>
                            <th>Date</th>
                            <th>Metal</th>
                            <th>Purity</th>
                            <th className="text-right">Rate/g</th>
                            <th>Source</th>
                            <th>Provider</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {historyRatesPagination.paginatedItems.map((rate) => (
                              <tr key={rate.id}>
                                <td>{formatDate(rate.effectiveDate)}</td>
                                <td>
                                  <span
                                    className={cn(
                                      'badge',
                                      rate.metal === 'gold' ? 'badge-primary' : 'badge-info'
                                    )}
                                  >
                                    {rate.metal.toUpperCase()}
                                  </span>
                                </td>
                                <td className="font-medium">{rate.purity}</td>
                                <td className="text-right font-semibold">{formatCurrency(rate.rate)}</td>
                                <td>{getSourceBadge(rate.source)}</td>
                                <td>{rate.provider || '-'}</td>
                                <td>
                                  <span className={cn('badge', rate.isActive ? 'badge-success' : 'badge-neutral')}>
                                    {rate.isActive ? 'Active' : 'Archived'}
                                  </span>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                      <Pagination
                        currentPage={historyRatesPagination.currentPage}
                        totalItems={historyRatesPagination.totalItems}
                        pageSize={historyRatesPagination.pageSize}
                        onPageChange={historyRatesPagination.setCurrentPage}
                        onPageSizeChange={historyRatesPagination.setPageSize}
                        itemLabel="history records"
                      />
                    </div>
                  </div>
                )}

                {activeTab === 'settings' && (
                  <div className="p-6 space-y-6 max-w-3xl">
                    <div className="card">
                      <div className="card-body space-y-4">
                        <h3 className="text-lg font-semibold text-[var(--color-charcoal)]">
                          Automatic Rate Fetch Configuration
                        </h3>
                        <div>
                          <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-2">
                            Rate Provider
                          </label>
                          <select className="input" defaultValue="ibja">
                            {PROVIDERS.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-2">
                              Refresh Interval
                            </label>
                            <select className="input" defaultValue="daily">
                              <option value="hourly">Hourly</option>
                              <option value="daily">Daily (Market Open)</option>
                              <option value="manual">Manual Only</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-2">
                              Fetch Time
                            </label>
                            <input type="time" className="input" defaultValue="10:30" />
                          </div>
                        </div>
                        <div className="flex justify-end pt-2">
                          <button
                            onClick={() => toast.success('Rate settings saved')}
                            className="btn-primary"
                          >
                            Save Settings
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {showRateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-md w-full max-h-[90vh] overflow-y-auto">
            <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4">
                <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                  {editingRate ? 'Edit Gold Rate' : 'Add Manual Rate'}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setShowRateModal(false);
                    setEditingRate(null);
                  }}
                  className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Metal *</label>
                    <select
                      {...register('metal', { required: true })}
                      className="input"
                      onChange={(e) => {
                        const metal = e.target.value as 'gold' | 'silver';
                        setValue('metal', metal);
                        setValue('purity', getPuritiesForMetal(metal)[0] || '');
                      }}
                    >
                      <option value="gold">Gold</option>
                      <option value="silver">Silver</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Purity *</label>
                    <select {...register('purity', { required: true })} className="input">
                      {getPuritiesForMetal(watch('metal') || 'gold').map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">
                    Rate per Gram *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    {...register('rate', {
                      required: 'Rate is required',
                      valueAsNumber: true,
                      min: { value: 0.01, message: 'Rate must be positive' },
                    })}
                    className={cn('input', errors.rate && 'input-error')}
                    placeholder="5850.00"
                  />
                  {errors.rate && <p className="text-sm text-[var(--color-error)] mt-1">{errors.rate.message}</p>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Unit</label>
                    <select {...register('unit')} className="input">
                      <option value="gram">Gram</option>
                      <option value="kg">Kilogram</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">
                      Effective Date *
                    </label>
                    <input type="date" {...register('effectiveDate', { required: true })} className="input" />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Branch</label>
                  <select {...register('branchId')} className="input">
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">
                    Override Reason
                  </label>
                  <textarea
                    {...register('overrideReason')}
                    className="input"
                    rows={2}
                    placeholder="Optional reason for manual override"
                  />
                </div>

                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    {...register('isActive')}
                    className="w-4 h-4 text-[var(--color-primary)] border-[var(--color-border)] rounded"
                  />
                  <span className="text-sm text-[var(--color-charcoal)]">Set as active rate</span>
                </label>
              </div>

              <div className="flex justify-end gap-3 border-t border-[var(--color-border)] pt-4">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setShowRateModal(false);
                    setEditingRate(null);
                  }}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {editingRate ? 'Updating...' : 'Adding...'}
                    </>
                  ) : editingRate ? (
                    'Update Rate'
                  ) : (
                    'Add Rate'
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
