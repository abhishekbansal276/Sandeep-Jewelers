// Customers Page - Customer Master with Firestore CRUD, Profile, History
'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useForm } from 'react-hook-form';
import {
  Search,
  UserPlus,
  User,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  FileText,
  Coins,
  Gavel,
  ClipboardList,
  Edit,
  Download,
  Filter,
  X,
  ChevronDown,
  ChevronUp,
  Loader2,
} from 'lucide-react';
import { formatCurrency, formatDate } from '@/utils/format';
import { exportToExcel } from '@/utils/export';
import { toast } from 'react-hot-toast';
import { cx, classes } from '@/utils/tailwind';
import { Customer } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useConfirm } from '@/context/ConfirmContext';
import { addDocument, fetchCollection, updateDocument } from '@/lib/firestore-helpers';
import { Pagination, usePagination } from '@/components/ui/Pagination';

interface BillRecord {
  id: string;
  billNumber: string;
  customerId: string;
  branchId: string;
  totalAmount: number;
  balanceDue?: number;
  status: string;
  createdAt: Date;
}

interface PaymentRecord {
  id: string;
  customerId?: string;
  type: string;
  amount: number;
  method: string;
  referenceDoc?: string;
  branchName?: string;
  date: Date;
  status?: string;
}

const TRANSACTION_TYPES = [
  { value: 'all', label: 'All' },
  { value: 'sale', label: 'Sales' },
  { value: 'payment', label: 'Payments' },
  { value: 'kitty', label: 'Kitty' },
  { value: 'girvi', label: 'Girvi' },
  { value: 'order', label: 'Orders' },
];

export default function CustomersPage() {
  const { dataReady, user, branches, branchId } = useAuth();
  const { confirm } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [bills, setBills] = useState<BillRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [isFormMode, setIsFormMode] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' }>({
    key: 'name',
    direction: 'asc',
  });
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [duplicateCustomers, setDuplicateCustomers] = useState<Customer[]>([]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<Customer>({
    defaultValues: {
      name: '',
      mobile: '',
      address: '',
      city: '',
      state: '',
      pincode: '',
      pan: '',
      aadhaar: '',
      email: '',
      gstin: '',
      originatingBranchId: 'branch_1',
      notes: '',
    },
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [custData, billsData, payData] = await Promise.all([
        fetchCollection<Customer>('customers'),
        fetchCollection<BillRecord>('bills'),
        fetchCollection<PaymentRecord>('payments'),
      ]);
      setCustomers(custData);
      setBills(billsData);
      setPayments(payData);
    } catch {
      toast.error('Failed to load customers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!dataReady) return;
    loadData();
  }, [dataReady]);

  const customerTotals = useMemo(() => {
    const map: Record<string, { sales: number; outstanding: number }> = {};
    for (const c of customers) {
      const cBills = bills.filter((b) => b.customerId === c.id);
      map[c.id] = {
        sales: cBills.reduce((s, b) => s + (Number(b.totalAmount) || 0), 0),
        outstanding: cBills.reduce((s, b) => s + (Number(b.balanceDue) || 0), 0),
      };
    }
    return map;
  }, [customers, bills]);

  const filteredCustomers = useMemo(() => {
    return customers
      .filter((customer) => {
        const q = searchQuery.toLowerCase();
        const matchesSearch =
          !q ||
          customer.name.toLowerCase().includes(q) ||
          customer.mobile.includes(searchQuery) ||
          customer.email?.toLowerCase().includes(q) ||
          customer.address?.toLowerCase().includes(q);
        return matchesSearch;
      })
      .sort((a, b) => {
        const aVal = String(a[sortConfig.key as keyof Customer] ?? '');
        const bVal = String(b[sortConfig.key as keyof Customer] ?? '');
        if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
  }, [customers, searchQuery, sortConfig]);

  const handleSort = (key: string) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const handleSearch = () => {
    const matches = customers.filter(
      (c) =>
        c.mobile.includes(searchQuery) || c.name.toLowerCase().includes(searchQuery.toLowerCase())
    );
    if (matches.length > 1 && searchQuery) {
      setDuplicateCustomers(matches);
      setShowDuplicateModal(true);
    }
  };

  const handleSelectCustomer = (customer: Customer) => {
    setSelectedCustomer(customer);
    setEditingCustomer(null);
    setIsFormMode(false);
    setShowCustomerModal(true);
  };

  const handleNewCustomer = () => {
    setEditingCustomer(null);
    setSelectedCustomer(null);
    setIsFormMode(true);
    reset({
      name: '',
      mobile: '',
      address: '',
      city: '',
      state: '',
      pincode: '',
      pan: '',
      aadhaar: '',
      email: '',
      gstin: '',
      originatingBranchId: branchId || branches[0]?.id || 'branch_1',
      notes: '',
    });
    setShowCustomerModal(true);
  };

  const handleEditCustomer = (customer: Customer) => {
    setEditingCustomer(customer);
    setIsFormMode(true);
    reset(customer);
    setShowCustomerModal(true);
  };

  const onSubmit = async (data: Customer) => {
    if (saving) return;
    const ok = await confirm({
      title: editingCustomer ? 'Confirm Update Customer' : 'Confirm Create Customer',
      message: editingCustomer
        ? `Save changes to customer "${data.name}" (${data.mobile})?`
        : `Add new customer "${data.name}" (${data.mobile})?`,
      confirmLabel: editingCustomer ? 'Update Customer' : 'Create Customer',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const now = new Date();
      if (editingCustomer) {
        const updated: Record<string, unknown> = {
          name: data.name,
          mobile: data.mobile,
          email: data.email || '',
          pan: data.pan || '',
          aadhaar: data.aadhaar || '',
          gstin: data.gstin || '',
          address: data.address || '',
          city: data.city || '',
          state: data.state || '',
          pincode: data.pincode || '',
          originatingBranchId: data.originatingBranchId || 'branch_1',
          notes: data.notes || '',
          updatedAt: now,
        };
        await updateDocument('customers', editingCustomer.id, updated);
        toast.success('Customer updated!');
      } else {
        await addDocument('customers', {
          name: data.name,
          mobile: data.mobile,
          email: data.email || '',
          pan: data.pan || '',
          aadhaar: data.aadhaar || '',
          gstin: data.gstin || '',
          address: data.address || '',
          city: data.city || '',
          state: data.state || '',
          pincode: data.pincode || '',
          originatingBranchId: data.originatingBranchId || branchId || 'branch_1',
          notes: data.notes || '',
          createdAt: now,
          updatedAt: now,
          createdBy: user?.uid || '',
        });
        toast.success('Customer created!');
      }
      setShowCustomerModal(false);
      setEditingCustomer(null);
      setIsFormMode(false);
      await loadData();
    } catch {
      toast.error('Failed to save customer');
    } finally {
      setSaving(false);
    }
  };

  const selectedCustomerTxns = useMemo(() => {
    if (!selectedCustomer) return [];
    const custBills = bills
      .filter((b) => b.customerId === selectedCustomer.id)
      .map((b) => ({
        id: b.id,
        type: 'sale',
        description: `Bill #${b.billNumber}`,
        amount: b.totalAmount,
        date: b.createdAt,
        status: b.balanceDue === 0 ? 'paid' : 'pending',
        branch: branches.find((br) => br.id === b.branchId)?.name || b.branchId,
      }));
    const custPayments = payments
      .filter((p) => p.customerId === selectedCustomer.id)
      .map((p) => ({
        id: p.id,
        type: p.type.includes('kitty')
          ? 'kitty'
          : p.type.includes('girvi')
          ? 'girvi'
          : p.type.includes('order')
          ? 'order'
          : 'payment',
        description: `${p.type.replace('_', ' ')} (${p.method.toUpperCase()})${
          p.referenceDoc ? ` - ${p.referenceDoc}` : ''
        }`,
        amount: p.amount,
        date: p.date,
        status: p.status || 'completed',
        branch: p.branchName || 'Main Branch',
      }));

    return [...custBills, ...custPayments]
      .filter((t) => filterType === 'all' || t.type === filterType)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [selectedCustomer, bills, payments, branches, filterType]);

  const customersPagination = usePagination(filteredCustomers, 10);
  const customerTxnsPagination = usePagination(selectedCustomerTxns, 10);

  const getStatusBadge = (status: string) => {
    const badges: Record<string, string> = {
      paid: classes.badgeSuccess,
      completed: classes.badgeSuccess,
      pending: classes.badgeWarning,
      overdue: classes.badgeError,
      cancelled: classes.badgeNeutral,
    };
    return badges[status] || classes.badgeNeutral;
  };

  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'sale':
        return <FileText className="w-4 h-4 text-[var(--color-info)]" />;
      case 'payment':
        return <CreditCard className="w-4 h-4 text-[var(--color-success)]" />;
      case 'kitty':
        return <Coins className="w-4 h-4 text-[var(--color-primary)]" />;
      case 'girvi':
        return <Gavel className="w-4 h-4 text-[var(--color-warning)]" />;
      case 'order':
        return <ClipboardList className="w-4 h-4 text-[var(--color-primary)]" />;
      default:
        return <FileText className="w-4 h-4" />;
    }
  };

  const customerStats = selectedCustomer
    ? {
        totalSales: customerTotals[selectedCustomer.id]?.sales || 0,
        totalOutstanding: customerTotals[selectedCustomer.id]?.outstanding || 0,
        totalTransactions: selectedCustomerTxns.length,
      }
    : null;

  return (
    <MainLayout pageLoading={loading} loadingLabel="Customers">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-heading font-semibold text-[var(--color-charcoal)]">
              Customers
            </h1>
            <p className="text-[var(--color-charcoal-light)] mt-1">
              Manage customer master, search, and view transaction history
            </p>
          </div>
          <button onClick={handleNewCustomer} className={cx(classes.btnPrimary)}>
            <UserPlus className="w-4 h-4" />
            New Customer
          </button>
        </div>

        <div className="card">
          <div className="card-body">
            <div className="flex flex-col sm:flex-row gap-4">
              <div className="relative flex-1 min-w-0">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-charcoal-light)]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                  placeholder="Search by name, mobile, email, address... (Enter to check duplicates)"
                  className="input pl-11 pr-9"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]"
                    aria-label="Clear search"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Filter className="w-5 h-5 text-[var(--color-charcoal-light)] shrink-0" />
                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                  className="input w-full sm:w-auto"
                >
                  {TRANSACTION_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">
              Customer List ({filteredCustomers.length})
            </h2>
            <button
              onClick={async () => {
                const rows = filteredCustomers.map((c) => ({
                  Name: c.name,
                  Mobile: c.mobile,
                  Email: c.email || '',
                  PAN: c.pan || '',
                  GSTIN: c.gstin || '',
                  Address: c.address || '',
                  City: c.city || '',
                  State: c.state || '',
                  Pincode: c.pincode || '',
                  Notes: c.notes || '',
                  'Created Date': formatDate(c.createdAt),
                }));
                const ok = await exportToExcel(
                  rows,
                  `customers-${new Date().toISOString().split('T')[0]}.xlsx`,
                  'Customers'
                );
                if (ok) toast.success('Customer list exported to Excel!');
                else toast.error('No customers to export');
              }}
              className="btn-secondary btn-sm"
            >
              <Download className="w-4 h-4" />
              Export Excel
            </button>
          </div>
          <div className="card-body p-0">
            {loading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-[var(--color-charcoal-light)]">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--color-antique-gold)]" />
                <span>Loading customers...</span>
              </div>
            ) : filteredCustomers.length === 0 ? (
              <div className="text-center py-12 px-4">
                <User className="w-12 h-12 text-[var(--color-border)] mx-auto mb-4" />
                <p className="text-[var(--color-charcoal-light)]">No customers found</p>
                <p className="text-sm text-[var(--color-charcoal-light)]">
                  Try adjusting your search or add a new customer
                </p>
              </div>
            ) : (
              <div className="table-container border-0 rounded-none rounded-b-xl">
                <table className="table">
                  <thead>
                    <tr>
                      <th
                        onClick={() => handleSort('name')}
                        className="cursor-pointer select-none hover:text-[var(--color-primary)]"
                      >
                        <span className="inline-flex items-center gap-1">
                          Name
                          {sortConfig.key === 'name' &&
                            (sortConfig.direction === 'asc' ? (
                              <ChevronUp className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                            ))}
                        </span>
                      </th>
                      <th
                        onClick={() => handleSort('mobile')}
                        className="cursor-pointer select-none hover:text-[var(--color-primary)]"
                      >
                        <span className="inline-flex items-center gap-1">
                          Mobile
                          {sortConfig.key === 'mobile' &&
                            (sortConfig.direction === 'asc' ? (
                              <ChevronUp className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5 text-[var(--color-primary)]" />
                            ))}
                        </span>
                      </th>
                      <th className="hidden sm:table-cell">City / State</th>
                      <th className="hidden lg:table-cell">PAN / GSTIN</th>
                      <th className="text-right">Outstanding</th>
                      <th className="text-right">Total Sales</th>
                      <th className="text-right w-20">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {customersPagination.paginatedItems.map((customer) => {
                      const totals = customerTotals[customer.id] || { sales: 0, outstanding: 0 };
                      const location = [customer.city, customer.state].filter(Boolean).join(', ');
                      const initials = customer.name
                        .split(' ')
                        .filter(Boolean)
                        .slice(0, 2)
                        .map((part) => part[0]?.toUpperCase() || '')
                        .join('');

                      return (
                        <tr
                          key={customer.id}
                          className="cursor-pointer"
                          onClick={() => handleSelectCustomer(customer)}
                        >
                          <td>
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="w-8 h-8 rounded-full bg-[var(--color-champagne)] text-[var(--color-antique-gold)] font-semibold text-xs flex items-center justify-center shrink-0">
                                {initials || 'C'}
                              </span>
                              <div className="min-w-0">
                                <div className="font-medium text-[var(--color-charcoal)] whitespace-nowrap">
                                  {customer.name}
                                </div>
                                {location && (
                                  <div className="text-xs text-[var(--color-charcoal-light)] sm:hidden truncate">
                                    {location}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap">
                            <div className="flex items-center gap-1.5 text-[var(--color-charcoal)] tabular-nums">
                              <Phone className="w-3.5 h-3.5 text-[var(--color-charcoal-light)] shrink-0" />
                              <span>{customer.mobile}</span>
                            </div>
                          </td>
                          <td className="hidden sm:table-cell">
                            {location ? (
                              <div className="flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                                <MapPin className="w-3.5 h-3.5 text-[var(--color-charcoal-light)] shrink-0" />
                                <span>{location}</span>
                              </div>
                            ) : (
                              <span className="text-[var(--color-charcoal-light)]">—</span>
                            )}
                          </td>
                          <td className="hidden lg:table-cell">
                            {customer.pan || customer.gstin ? (
                              <div className="space-y-0.5 text-xs">
                                {customer.pan && (
                                  <div>
                                    <span className="text-[var(--color-charcoal-light)] font-medium">PAN:</span>{' '}
                                    <span className="font-mono text-[var(--color-charcoal)]">{customer.pan}</span>
                                  </div>
                                )}
                                {customer.gstin && (
                                  <div>
                                    <span className="text-[var(--color-charcoal-light)] font-medium">GSTIN:</span>{' '}
                                    <span className="font-mono text-[var(--color-charcoal)]">{customer.gstin}</span>
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-[var(--color-charcoal-light)]">—</span>
                            )}
                          </td>
                          <td
                            className={`text-right font-medium tabular-nums whitespace-nowrap ${
                              totals.outstanding > 0
                                ? 'text-[var(--color-warning)]'
                                : 'text-[var(--color-charcoal-light)]'
                            }`}
                          >
                            {formatCurrency(totals.outstanding)}
                          </td>
                          <td className="text-right font-semibold text-[var(--color-charcoal)] tabular-nums whitespace-nowrap">
                            {formatCurrency(totals.sales)}
                          </td>
                          <td className="text-right">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleEditCustomer(customer);
                              }}
                              className="inline-flex items-center justify-center p-2 rounded-lg text-[var(--color-charcoal-light)] hover:text-[var(--color-antique-gold)] hover:bg-[var(--color-champagne)] transition-colors"
                              aria-label={`Edit ${customer.name}`}
                              title="Edit customer"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <Pagination
                  currentPage={customersPagination.currentPage}
                  totalItems={customersPagination.totalItems}
                  pageSize={customersPagination.pageSize}
                  onPageChange={customersPagination.setCurrentPage}
                  onPageSizeChange={customersPagination.setPageSize}
                  itemLabel="customers"
                />
              </div>
            )}
          </div>
        </div>

        {showDuplicateModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-2xl w-full max-h-[80vh] overflow-y-auto">
              <div className="p-6 border-b border-[var(--color-border)]">
                <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                  Matching Customers
                </h2>
              </div>
              <div className="p-6 space-y-4">
                {duplicateCustomers.map((customer) => (
                  <div key={customer.id} className="border border-[var(--color-border)] rounded-lg p-4">
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="font-semibold text-[var(--color-charcoal)]">{customer.name}</h3>
                        <p className="text-sm text-[var(--color-charcoal-light)]">Mobile: {customer.mobile}</p>
                        <p className="text-sm text-[var(--color-charcoal-light)]">
                          {customer.city}, {customer.state}
                        </p>
                      </div>
                      <button
                        onClick={() => {
                          setShowDuplicateModal(false);
                          handleSelectCustomer(customer);
                        }}
                        className={cx(classes.btnPrimary, 'text-sm')}
                      >
                        Open
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="p-6 border-t border-[var(--color-border)] flex justify-end">
                <button onClick={() => setShowDuplicateModal(false)} className={cx(classes.btnSecondary)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {showCustomerModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-4xl w-full max-h-[90vh] overflow-y-auto">
              {isFormMode ? (
                <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-6">
                  <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4">
                    <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                      {editingCustomer ? 'Edit Customer' : 'New Customer'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCustomerModal(false);
                        setEditingCustomer(null);
                        setIsFormMode(false);
                      }}
                      className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]"
                    >
                      <X className="w-6 h-6" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Name *</label>
                      <input
                        {...register('name', { required: 'Name is required' })}
                        className={cx(classes.input, errors.name && classes.inputError)}
                      />
                      {errors.name && <p className="text-sm text-[var(--color-error)] mt-1">{errors.name.message}</p>}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Mobile *</label>
                      <input
                        {...register('mobile', {
                          required: 'Mobile is required',
                          minLength: { value: 10, message: 'Invalid mobile' },
                        })}
                        className={cx(classes.input, errors.mobile && classes.inputError)}
                        placeholder="9876543210"
                      />
                      {errors.mobile && (
                        <p className="text-sm text-[var(--color-error)] mt-1">{errors.mobile.message}</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Email</label>
                      <input
                        {...register('email', {
                          pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Invalid email' },
                        })}
                        className={cx(classes.input, errors.email && classes.inputError)}
                        placeholder="customer@email.com"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">PAN</label>
                      <input {...register('pan')} className={cx(classes.input)} placeholder="ABCDE1234F" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">
                        Aadhaar (Masked)
                      </label>
                      <input {...register('aadhaar')} className={cx(classes.input)} placeholder="XXXX XXXX 1234" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">GSTIN</label>
                      <input {...register('gstin')} className={cx(classes.input)} placeholder="27ABCDE1234F1Z5" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Branch</label>
                      <select {...register('originatingBranchId')} className={cx(classes.input)}>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Address</label>
                      <textarea {...register('address')} className={cx(classes.input)} rows={2} placeholder="Full address" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">City</label>
                      <input {...register('city')} className={cx(classes.input)} placeholder="Mumbai" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">State</label>
                      <input {...register('state')} className={cx(classes.input)} placeholder="Maharashtra" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Pincode</label>
                      <input {...register('pincode')} className={cx(classes.input)} placeholder="400001" />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Notes</label>
                      <textarea {...register('notes')} className={cx(classes.input)} rows={3} placeholder="Additional notes..." />
                    </div>
                  </div>

                  <div className="flex justify-end gap-3 border-t border-[var(--color-border)] pt-4">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setShowCustomerModal(false);
                        setEditingCustomer(null);
                        setIsFormMode(false);
                      }}
                      className={cx(classes.btnSecondary)}
                    >
                      Cancel
                    </button>
                    <button type="submit" disabled={saving} className={cx(classes.btnPrimary)}>
                      {saving ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          {editingCustomer ? 'Updating...' : 'Creating...'}
                        </>
                      ) : editingCustomer ? (
                        'Update Customer'
                      ) : (
                        'Create Customer'
                      )}
                    </button>
                  </div>
                </form>
              ) : selectedCustomer ? (
                <div className="p-6 space-y-6">
                  <div className="flex items-start justify-between border-b border-[var(--color-border)] pb-4">
                    <div className="flex items-center gap-4">
                      <div className="w-16 h-16 rounded-full bg-[var(--color-champagne)] flex items-center justify-center">
                        <User className="w-8 h-8 text-[var(--color-primary)]" />
                      </div>
                      <div>
                        <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                          {selectedCustomer.name}
                        </h2>
                        <p className="text-[var(--color-charcoal-light)]">
                          Customer since {formatDate(selectedCustomer.createdAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button onClick={() => handleEditCustomer(selectedCustomer)} className={cx(classes.btnSecondary)}>
                        <Edit className="w-4 h-4" />
                        Edit
                      </button>
                      <button onClick={() => setShowCustomerModal(false)} className={cx(classes.btnGhost)}>
                        <X className="w-5 h-5" />
                      </button>
                    </div>
                  </div>

                  {customerStats && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="p-4 bg-[var(--color-ivory)] rounded-lg">
                        <p className="text-sm text-[var(--color-charcoal-light)]">Total Sales</p>
                        <p className="text-xl font-bold text-[var(--color-charcoal)]">
                          {formatCurrency(customerStats.totalSales)}
                        </p>
                      </div>
                      <div className="p-4 bg-[var(--color-ivory)] rounded-lg">
                        <p className="text-sm text-[var(--color-charcoal-light)]">Outstanding</p>
                        <p className="text-xl font-bold text-[var(--color-warning)]">
                          {formatCurrency(customerStats.totalOutstanding)}
                        </p>
                      </div>
                      <div className="p-4 bg-[var(--color-ivory)] rounded-lg">
                        <p className="text-sm text-[var(--color-charcoal-light)]">Transactions</p>
                        <p className="text-xl font-bold text-[var(--color-charcoal)]">
                          {customerStats.totalTransactions}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-3">
                    <h3 className="font-semibold text-[var(--color-charcoal)]">Contact Information</h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex items-center gap-3 p-3 bg-[var(--color-ivory)] rounded-lg">
                        <Phone className="w-5 h-5 text-[var(--color-primary)]" />
                        <div>
                          <p className="text-sm text-[var(--color-charcoal-light)]">Mobile</p>
                          <p className="font-medium">{selectedCustomer.mobile}</p>
                        </div>
                      </div>
                      {selectedCustomer.email && (
                        <div className="flex items-center gap-3 p-3 bg-[var(--color-ivory)] rounded-lg">
                          <Mail className="w-5 h-5 text-[var(--color-primary)]" />
                          <div>
                            <p className="text-sm text-[var(--color-charcoal-light)]">Email</p>
                            <p className="font-medium">{selectedCustomer.email}</p>
                          </div>
                        </div>
                      )}
                      {selectedCustomer.address && (
                        <div className="flex items-center gap-3 p-3 bg-[var(--color-ivory)] rounded-lg sm:col-span-2">
                          <MapPin className="w-5 h-5 text-[var(--color-primary)]" />
                          <div>
                            <p className="text-sm text-[var(--color-charcoal-light)]">Address</p>
                            <p className="font-medium">
                              {[selectedCustomer.address, selectedCustomer.city, selectedCustomer.state, selectedCustomer.pincode]
                                .filter(Boolean)
                                .join(', ')}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="font-semibold text-[var(--color-charcoal)] mb-3">Transaction History</h3>
                    {selectedCustomerTxns.length === 0 ? (
                      <p className="text-sm text-[var(--color-charcoal-light)] py-4">No transactions recorded yet.</p>
                    ) : (
                      <div className="table-container">
                        <table className="table">
                          <thead>
                            <tr>
                              <th>Date</th>
                              <th>Type</th>
                              <th>Description</th>
                              <th className="text-right">Amount</th>
                              <th>Status</th>
                              <th>Branch</th>
                            </tr>
                          </thead>
                          <tbody>
                            {customerTxnsPagination.paginatedItems.map((txn) => (
                              <tr key={txn.id}>
                                <td className="whitespace-nowrap">{formatDate(txn.date)}</td>
                                <td>
                                  <span className="inline-flex items-center gap-1.5">
                                    {getTypeIcon(txn.type)}
                                    <span className="text-sm capitalize">{txn.type}</span>
                                  </span>
                                </td>
                                <td>{txn.description}</td>
                                <td className="text-right font-medium tabular-nums whitespace-nowrap">{formatCurrency(txn.amount)}</td>
                                <td>
                                  <span className={cx(classes.badge, getStatusBadge(txn.status))}>{txn.status}</span>
                                </td>
                                <td className="whitespace-nowrap">{txn.branch}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <Pagination
                          currentPage={customerTxnsPagination.currentPage}
                          totalItems={customerTxnsPagination.totalItems}
                          pageSize={customerTxnsPagination.pageSize}
                          onPageChange={customerTxnsPagination.setCurrentPage}
                          onPageSizeChange={customerTxnsPagination.setPageSize}
                          itemLabel="transactions"
                          compact
                        />
                      </div>
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </MainLayout>
  );
}
