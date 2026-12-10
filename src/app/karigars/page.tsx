// Karigars & Suppliers Page - Create, Edit, and Delete Karigars & Suppliers
'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import {
  Hammer,
  Plus,
  Search,
  Edit,
  Trash2,
  Download,
  Phone,
  MapPin,
  Wallet,
  Users,
  Loader2,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { cn } from '@/utils/cn';
import { formatCurrency, formatWeight } from '@/utils/format';
import { exportToExcel } from '@/utils/export';
import { Karigar } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useConfirm } from '@/context/ConfirmContext';
import { deleteDocument, fetchCollection } from '@/lib/firestore-helpers';
import { Pagination, usePagination } from '@/components/ui/Pagination';
import { KarigarFormModal } from '@/components/karigars/KarigarFormModal';

const ROLE_LABELS: Record<string, { label: string; badge: string }> = {
  karigar: { label: 'Karigar', badge: 'badge-primary' },
  supplier: { label: 'Supplier', badge: 'badge-info' },
  both: { label: 'Karigar & Supplier', badge: 'badge-success' },
};

export default function KarigarsPage() {
  const { dataReady } = useAuth();
  const { confirm } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [karigars, setKarigars] = useState<Karigar[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'karigar' | 'supplier' | 'both'>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingKarigar, setEditingKarigar] = useState<Karigar | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await fetchCollection<Karigar>('karigars');
      setKarigars(data);
    } catch {
      toast.error('Failed to load karigars & suppliers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!dataReady) return;
    loadData();
  }, [dataReady]);

  const filteredKarigars = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return karigars.filter((k) => {
      const role = k.role || 'karigar';
      const matchesRole = roleFilter === 'all' || role === roleFilter;
      const matchesSearch =
        !q ||
        k.name.toLowerCase().includes(q) ||
        (k.contact || '').toLowerCase().includes(q) ||
        (k.address || '').toLowerCase().includes(q) ||
        (k.itemsSupplied || []).some((item) => item.toLowerCase().includes(q));
      return matchesRole && matchesSearch;
    });
  }, [karigars, searchQuery, roleFilter]);

  const pagination = usePagination(filteredKarigars, 10);

  const handleCreate = () => {
    setEditingKarigar(null);
    setShowModal(true);
  };

  const handleEdit = (k: Karigar) => {
    setEditingKarigar(k);
    setShowModal(true);
  };

  const handleDelete = async (k: Karigar) => {
    if (deletingId) return;
    const ok = await confirm({
      title: 'Delete Karigar / Supplier',
      message: `Are you sure you want to delete "${k.name}"? This action cannot be undone.`,
      confirmLabel: 'Delete',
      variant: 'danger',
    });
    if (!ok) return;

    setDeletingId(k.id);
    try {
      await deleteDocument('karigars', k.id);
      setKarigars((prev) => prev.filter((item) => item.id !== k.id));
      toast.success(`${k.name} deleted`);
    } catch {
      toast.error('Failed to delete entry');
    } finally {
      setDeletingId(null);
    }
  };

  const handleSaved = (saved: Karigar, isEdit: boolean) => {
    setKarigars((prev) =>
      isEdit ? prev.map((k) => (k.id === saved.id ? saved : k)) : [saved, ...prev]
    );
  };

  const totalCount = karigars.length;
  const karigarCount = karigars.filter((k) => (k.role || 'karigar') === 'karigar' || k.role === 'both').length;
  const supplierCount = karigars.filter((k) => k.role === 'supplier' || k.role === 'both').length;
  const totalOutstanding = karigars.reduce((s, k) => s + (Number(k.outstanding) || 0), 0);

  return (
    <MainLayout pageLoading={loading} loadingLabel="Karigars & Suppliers">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-heading font-semibold text-[var(--color-charcoal)]">
              Karigars & Suppliers
            </h1>
            <p className="text-[var(--color-charcoal-light)] mt-1">
              Manage jewellery artisans, suppliers, contact info, and balances
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const rows = filteredKarigars.map((k) => ({
                  Name: k.name,
                  Type: ROLE_LABELS[k.role || 'karigar']?.label || 'Karigar',
                  Contact: k.contact,
                  Address: k.address || '',
                  'Items Supplied': (k.itemsSupplied || []).join(', '),
                  'Weight Summary (g)': k.weightSummary || 0,
                  'Value Summary': k.valueSummary || 0,
                  Outstanding: k.outstanding || 0,
                  Notes: k.notes || '',
                }));
                const ok = await exportToExcel(
                  rows,
                  `karigars-suppliers-${new Date().toISOString().split('T')[0]}.xlsx`,
                  'Karigars & Suppliers'
                );
                if (ok) toast.success('Exported to Excel!');
                else toast.error('No records to export');
              }}
              className="btn-secondary"
            >
              <Download className="w-4 h-4" />
              Export Excel
            </button>
            <button type="button" onClick={handleCreate} className="btn-primary">
              <Plus className="w-4 h-4" />
              Add Karigar / Supplier
            </button>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">Total Registered</p>
                <p className="text-2xl font-bold text-[var(--color-charcoal)] mt-1">{totalCount}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--color-champagne)]">
                <Users className="w-5 h-5 text-[var(--color-antique-gold)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">Karigars</p>
                <p className="text-2xl font-bold text-[var(--color-primary)] mt-1">{karigarCount}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--color-champagne)]">
                <Hammer className="w-5 h-5 text-[var(--color-primary)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">Suppliers</p>
                <p className="text-2xl font-bold text-[var(--color-info)] mt-1">{supplierCount}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-blue-50">
                <MapPin className="w-5 h-5 text-[var(--color-info)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">Total Outstanding</p>
                <p className="text-2xl font-bold text-[var(--color-warning)] mt-1 tabular-nums">
                  {formatCurrency(totalOutstanding)}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50">
                <Wallet className="w-5 h-5 text-[var(--color-warning)]" />
              </div>
            </div>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="card p-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-charcoal-light)] pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, contact, address, or items supplied..."
                className="input pl-10"
              />
            </div>
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as typeof roleFilter)}
              className="input sm:w-52"
            >
              <option value="all">All Types</option>
              <option value="karigar">Karigars</option>
              <option value="supplier">Suppliers</option>
              <option value="both">Both (Karigar & Supplier)</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="card p-0 overflow-hidden">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-[var(--color-charcoal-light)]">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--color-antique-gold)]" />
              <span>Loading karigars & suppliers...</span>
            </div>
          ) : filteredKarigars.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Hammer className="w-10 h-10 mx-auto text-[var(--color-antique-gold)] opacity-70" />
              <p className="font-medium text-[var(--color-charcoal)]">No karigars or suppliers found</p>
              <p className="text-sm text-[var(--color-charcoal-light)]">
                Add your karigars and suppliers to assign them in Inventory, Orders, and Repairs.
              </p>
              <button type="button" onClick={handleCreate} className="btn-primary">
                <Plus className="w-4 h-4" />
                Add Karigar / Supplier
              </button>
            </div>
          ) : (
            <>
              <div className="table-container border-0">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Type</th>
                      <th>Contact & Address</th>
                      <th>Items Supplied</th>
                      <th className="text-right">Total Weight</th>
                      <th className="text-right">Total Value</th>
                      <th className="text-right">Outstanding</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagination.paginatedItems.map((k) => {
                      const roleMeta = ROLE_LABELS[k.role || 'karigar'] || ROLE_LABELS.karigar;
                      return (
                        <tr key={k.id}>
                          <td>
                            <div className="font-medium text-[var(--color-charcoal)]">{k.name}</div>
                            {k.notes && (
                              <div className="text-xs text-[var(--color-charcoal-light)] truncate max-w-[200px]">
                                {k.notes}
                              </div>
                            )}
                          </td>
                          <td>
                            <span className={cn('badge', roleMeta.badge)}>{roleMeta.label}</span>
                          </td>
                          <td>
                            <div className="flex items-center gap-1.5 text-sm text-[var(--color-charcoal)]">
                              <Phone className="w-3.5 h-3.5 text-[var(--color-charcoal-light)]" />
                              {k.contact}
                            </div>
                            {k.address && (
                              <div className="text-xs text-[var(--color-charcoal-light)] mt-0.5">
                                {k.address}
                              </div>
                            )}
                          </td>
                          <td>{k.itemsSupplied?.length ? k.itemsSupplied.join(', ') : '-'}</td>
                          <td className="text-right tabular-nums">{formatWeight(k.weightSummary || 0)}</td>
                          <td className="text-right tabular-nums">{formatCurrency(k.valueSummary || 0)}</td>
                          <td className="text-right font-semibold tabular-nums text-[var(--color-warning)]">
                            {formatCurrency(k.outstanding || 0)}
                          </td>
                          <td>
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => handleEdit(k)}
                                className="btn-ghost p-1.5 text-[var(--color-antique-gold)]"
                                title="Edit"
                              >
                                <Edit className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === k.id}
                                onClick={() => handleDelete(k)}
                                className="btn-ghost p-1.5 text-[var(--color-error)]"
                                title="Delete"
                              >
                                {deletingId === k.id ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Trash2 className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pagination
                currentPage={pagination.currentPage}
                totalItems={pagination.totalItems}
                pageSize={pagination.pageSize}
                onPageChange={pagination.setCurrentPage}
                onPageSizeChange={pagination.setPageSize}
                itemLabel="entries"
              />
            </>
          )}
        </div>
      </div>

      <KarigarFormModal
        isOpen={showModal}
        editingKarigar={editingKarigar}
        onClose={() => setShowModal(false)}
        onSaved={handleSaved}
      />
    </MainLayout>
  );
}
