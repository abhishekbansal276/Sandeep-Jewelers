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
  ArrowUpRight,
  ArrowDownLeft,
  Plus,
  Filter,
  MessageSquare,
  X,
  Loader2,
  Download,
} from 'lucide-react';
import { formatCurrency, formatDate } from '@/utils/format';
import { exportToExcel } from '@/utils/export';
import { toast } from 'react-hot-toast';
import { cn } from '@/utils/cn';
import { Customer } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useConfirm } from '@/context/ConfirmContext';
import { addDocument, fetchCollection } from '@/lib/firestore-helpers';
import { Pagination, usePagination } from '@/components/ui/Pagination';

interface LedgerEntry {
  id: string;
  customerId: string;
  customerName?: string;
  customerMobile?: string;
  branchId?: string;
  type: 'credit' | 'debit' | 'adjustment';
  description?: string;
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
  amount: number;
  method: string;
  reference: string;
  date: string;
  notes: string;
}

export default function UdhariPage() {
  const { dataReady, user, branchId, branches } = useAuth();
  const { confirm } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);

  const [activeTab, setActiveTab] = useState<'ledger' | 'dues' | 'customers'>('ledger');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [showPaymentModal, setShowPaymentModal] = useState(false);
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
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<PaymentFormValues>({
    defaultValues: {
      customerId: '',
      amount: 0,
      method: 'cash',
      reference: '',
      date: '',
      notes: '',
    },
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [ledgerData, custData] = await Promise.all([
        fetchCollection<LedgerEntry>('customerLedger'),
        fetchCollection<Customer>('customers'),
      ]);
      setLedgerEntries(ledgerData);
      setCustomers(custData);
    } catch {
      toast.error('Failed to load ledger');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!dataReady) return;
    loadData();
  }, [dataReady]);

  const customerSummaries = useMemo(() => {
    return customers.map((c) => {
      const entries = ledgerEntries.filter((l) => l.customerId === c.id);
      const creditSales = entries
        .filter((e) => e.type === 'credit')
        .reduce((s, e) => s + Number(e.amount), 0);
      const payments = entries
        .filter((e) => e.type === 'debit')
        .reduce((s, e) => s + Number(e.amount), 0);
      const overdue = entries
        .filter((e) => e.type === 'credit' && e.status === 'overdue')
        .reduce((s, e) => s + Number(e.amount), 0);
      const dueSoon = entries
        .filter((e) => e.type === 'credit' && e.status === 'upcoming')
        .reduce((s, e) => s + Number(e.amount), 0);
      const currentOutstanding = Math.max(0, creditSales - payments);
      return {
        id: c.id,
        customer: c.name,
        mobile: c.mobile,
        creditSales,
        payments,
        currentOutstanding,
        overdue,
        dueSoon,
      };
    });
  }, [customers, ledgerEntries]);

  const dueEntries = useMemo(() => {
    const now = nowMs ?? 0;
    return ledgerEntries
      .filter((e) => e.type === 'credit')
      .map((e) => {
        const cust = customers.find((c) => c.id === e.customerId);
        const dueMs = e.dueDate ? new Date(e.dueDate).getTime() : now;
        const diffDays = nowMs !== null ? Math.floor((now - dueMs) / (1000 * 60 * 60 * 24)) : 0;
        const computedStatus =
          e.status === 'completed' ? 'completed' : diffDays > 0 ? 'overdue' : 'upcoming';
        return {
          id: e.id,
          billNumber: e.billNumber || e.referenceId,
          customerName: e.customerName || cust?.name || 'Customer',
          customerMobile: e.customerMobile || cust?.mobile || '',
          principalAmount: e.principalAmount,
          interestRate: e.interestRate,
          interestAmount: e.interestAmount,
          repaymentType: e.repaymentType,
          durationMonths: e.durationMonths,
          emiAmount: e.emiAmount,
          amount: e.amount,
          dueDate: e.dueDate || e.date,
          finalDueDate: e.finalDueDate,
          daysOverdue: Math.max(0, diffDays),
          status: computedStatus,
          lastReminder: e.lastReminder,
        };
      });
  }, [ledgerEntries, customers]);

  const filteredDueEntries = useMemo(() => {
    return dueEntries.filter((entry) => {
      const matchesStatus = filterStatus === 'all' || entry.status === filterStatus;
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        entry.customerName.toLowerCase().includes(q) ||
        entry.billNumber.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [dueEntries, filterStatus, searchQuery]);

  const filteredLedgerEntries = useMemo(() => {
    return ledgerEntries
      .filter((entry) => {
        const cust = customers.find((c) => c.id === entry.customerId);
        const label = `${entry.description || ''} ${entry.customerName || cust?.name || ''}`.toLowerCase();
        const matchesCustomer = !selectedCustomerId || entry.customerId === selectedCustomerId;
        const matchesSearch = !searchQuery || label.includes(searchQuery.toLowerCase());
        const dStr = new Date(entry.date).toISOString().split('T')[0];
        const matchesDate = (!dateRange.from || dStr >= dateRange.from) && (!dateRange.to || dStr <= dateRange.to);
        return matchesCustomer && matchesSearch && matchesDate;
      })
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [ledgerEntries, customers, selectedCustomerId, searchQuery, dateRange]);

  const filteredCustomerSummaries = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return customerSummaries.filter(
      (c) => c.customer.toLowerCase().includes(q) || c.mobile.includes(searchQuery)
    );
  }, [customerSummaries, searchQuery]);

  const ledgerPagination = usePagination(filteredLedgerEntries, 10);
  const duesPagination = usePagination(filteredDueEntries, 10);
  const custSummaryPagination = usePagination(filteredCustomerSummaries, 10);

  const handleOpenPaymentModal = (customerId?: string) => {
    reset({
      customerId: customerId || customers[0]?.id || '',
      amount: 0,
      method: 'cash',
      reference: '',
      date: new Date().toISOString().split('T')[0],
      notes: '',
    });
    setShowPaymentModal(true);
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
    setSaving(true);
    try {
      const cust = customers.find((c) => c.id === data.customerId);
      const summary = customerSummaries.find((s) => s.id === data.customerId);
      const currentBal = summary?.currentOutstanding || 0;
      const amount = Number(data.amount);
      const newBalance = Math.max(0, currentBal - amount);
      const now = new Date();
      const payDate = new Date(data.date);
      const activeBranchId = branchId || branches[0]?.id || 'branch_1';
      const activeBranchName = branches.find((b) => b.id === activeBranchId)?.name || 'Main Branch';

      const paymentId = await addDocument('payments', {
        customerId: data.customerId,
        customerName: cust?.name || 'Customer',
        type: 'udhari',
        amount,
        method: data.method,
        reference: data.reference || '',
        referenceDoc: 'Udhari Collection',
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
        description: `Udhari Payment - ${data.method.toUpperCase()}`,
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
    } catch {
      toast.error('Failed to record payment');
    } finally {
      setSaving(false);
    }
  };

  const handleSendReminder = (dueEntry: (typeof dueEntries)[0]) => {
    const planDetail =
      dueEntry.repaymentType === 'monthly_emi' && dueEntry.emiAmount
        ? ` (EMI: ${formatCurrency(dueEntry.emiAmount)}/mo for ${dueEntry.durationMonths || 1} mos)`
        : dueEntry.repaymentType === 'months' && dueEntry.durationMonths
        ? ` (${dueEntry.durationMonths} months plan)`
        : '';
    const message = `Dear ${dueEntry.customerName}, your payment of ${formatCurrency(
      dueEntry.amount
    )}${planDetail} for ${dueEntry.billNumber} is ${
      dueEntry.daysOverdue > 0
        ? `${dueEntry.daysOverdue} days overdue`
        : `due on ${formatDate(dueEntry.dueDate)}`
    }. Please make the payment at the earliest. - Sandeep Jewellers`;
    const url = `https://wa.me/${dueEntry.customerMobile}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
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

  const getTypeIcon = (type: string) =>
    type === 'credit' ? (
      <ArrowUpRight className="w-4 h-4 text-[var(--color-error)]" />
    ) : (
      <ArrowDownLeft className="w-4 h-4 text-[var(--color-success)]" />
    );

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
              onClick={() => {
                const rows = filteredCustomerSummaries.map((c) => ({
                  Customer: c.customer,
                  Mobile: c.mobile,
                  'Total Credit': c.creditSales,
                  'Total Paid': c.payments,
                  'Current Outstanding': c.currentOutstanding,
                  'Overdue Amount': c.overdue,
                }));
                const ok = exportToExcel(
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
            <nav className="flex gap-1 px-4" role="tablist">
              {[
                { id: 'ledger', label: 'Ledger', icon: CreditCard },
                { id: 'dues', label: 'Due Dates', icon: Calendar },
                { id: 'customers', label: 'Customer Summary', icon: User },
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
                            <th>Date</th>
                            <th>Customer</th>
                            <th>Type</th>
                            <th>Description</th>
                            <th>Biyaj & Plan</th>
                            <th className="text-right">Amount</th>
                            <th className="text-right">Balance</th>
                            <th>Due Date</th>
                            <th>Status</th>
                            <th></th>
                          </tr>
                        </thead>
                        <tbody>
                          {ledgerPagination.paginatedItems.map((entry) => {
                            const cust = customers.find((c) => c.id === entry.customerId);
                            return (
                              <tr key={entry.id}>
                                <td>{formatDate(entry.date)}</td>
                                <td className="font-medium text-[var(--color-charcoal)]">
                                  {entry.customerName || cust?.name || entry.customerId}
                                </td>
                                <td>
                                  <span className="flex items-center gap-1">
                                    {getTypeIcon(entry.type)}
                                    <span
                                      className={cn(
                                        'text-sm font-medium',
                                        entry.type === 'credit'
                                          ? 'text-[var(--color-error)]'
                                          : 'text-[var(--color-success)]'
                                      )}
                                    >
                                      {entry.type === 'credit' ? 'Credit' : 'Payment'}
                                    </span>
                                  </span>
                                </td>
                                <td>{entry.description || entry.notes || entry.referenceId}</td>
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
                                  <div>
                                    {entry.type === 'credit' ? '+' : '-'}
                                    {formatCurrency(entry.amount)}
                                  </div>
                                  {entry.principalAmount && entry.interestAmount ? (
                                    <div className="text-[11px] text-[var(--color-charcoal-light)]">
                                      Prin: {formatCurrency(entry.principalAmount)}
                                    </div>
                                  ) : null}
                                </td>
                                <td className="text-right font-semibold">{formatCurrency(entry.balance)}</td>
                                <td>{entry.dueDate ? formatDate(entry.dueDate) : '-'}</td>
                                <td>
                                  <span className={cn('badge', getStatusBadge(entry.status || 'completed'))}>
                                    {entry.status || 'completed'}
                                  </span>
                                </td>
                                <td>
                                  {entry.type === 'credit' && entry.status !== 'completed' && (
                                    <button
                                      onClick={() => handleOpenPaymentModal(entry.customerId)}
                                      className="text-[var(--color-primary)] hover:underline text-sm font-medium"
                                    >
                                      Pay
                                    </button>
                                  )}
                                </td>
                              </tr>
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
                            <th>Bill / Reference</th>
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
                              </td>
                              <td className="font-mono">{entry.billNumber}</td>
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
                                <div>{formatCurrency(entry.amount)}</div>
                                {entry.principalAmount && entry.interestAmount ? (
                                  <div className="text-[11px] font-normal text-[var(--color-charcoal-light)]">
                                    Prin: {formatCurrency(entry.principalAmount)}
                                  </div>
                                ) : null}
                              </td>
                              <td>{formatDate(entry.dueDate)}</td>
                              <td>
                                {entry.daysOverdue > 0 ? (
                                  <span className="text-[var(--color-error)] font-medium">
                                    {entry.daysOverdue} days overdue
                                  </span>
                                ) : (
                                  <span className="text-[var(--color-charcoal-light)]">Upcoming</span>
                                )}
                              </td>
                              <td>
                                <span className={cn('badge', getStatusBadge(entry.status))}>{entry.status}</span>
                              </td>
                              <td>
                                <button
                                  onClick={() => handleSendReminder(entry)}
                                  className="btn-secondary text-sm"
                                  disabled={entry.status === 'completed'}
                                >
                                  <MessageSquare className="w-4 h-4" />
                                  Remind
                                </button>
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
                                <button
                                  className="btn-ghost p-1.5"
                                  onClick={() => handleOpenPaymentModal(cust.id)}
                                  aria-label="Record payment"
                                >
                                  <CreditCard className="w-4 h-4" />
                                </button>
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
                  <select {...register('customerId', { required: true })} className="input">
                    <option value="">Select Customer</option>
                    {customerSummaries.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.customer} - Outstanding: {formatCurrency(c.currentOutstanding)}
                      </option>
                    ))}
                  </select>
                </div>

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
    </MainLayout>
  );
}
