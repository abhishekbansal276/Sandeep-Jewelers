// Payments Page - Firestore-backed Unified Transaction Search & Receipts
'use client';

import React, { startTransition, useEffect, useMemo, useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import {
  Search,
  Download,
  CreditCard,
  DollarSign,
  Coins,
  Gavel,
  ClipboardList,
  User,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Receipt,
  FileText,
  Loader2,
} from 'lucide-react';
import { formatCurrency, formatDate, formatTime } from '@/utils/format';
import { exportToExcel } from '@/utils/export';
import { toast } from 'react-hot-toast';
import { cn } from '@/utils/cn';
import { useAuth } from '@/context/AuthContext';
import { fetchCollection } from '@/lib/firestore-helpers';
import { Pagination, usePagination } from '@/components/ui/Pagination';

interface PaymentItem {
  id: string;
  date: Date;
  type: string;
  customerId?: string;
  customerName?: string;
  branchId: string;
  branchName?: string;
  method: string;
  amount: number;
  reference?: string;
  referenceDoc?: string;
  receivedBy?: string;
  status?: string;
}

const TRANSACTION_TYPES = [
  { value: 'all', label: 'All Types', icon: DollarSign },
  { value: 'sale', label: 'Jewellery Sale', icon: FileText },
  { value: 'udhari', label: 'Udhari Receipt', icon: CreditCard },
  { value: 'kitty', label: 'Kitty Installment', icon: Coins },
  { value: 'kitty_redemption', label: 'Kitty Redemption', icon: Coins },
  { value: 'girvi_principal', label: 'Girvi Principal', icon: Gavel },
  { value: 'girvi_interest', label: 'Girvi Interest', icon: Gavel },
  { value: 'order_advance', label: 'Order Advance', icon: ClipboardList },
  { value: 'customer_advance', label: 'Customer Advance', icon: User },
];

const PAYMENT_METHODS = [
  { value: 'all', label: 'All Methods' },
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'bank_transfer', label: 'Bank Transfer' },
  { value: 'card', label: 'Card' },
  { value: 'cheque', label: 'Cheque' },
  { value: 'credit', label: 'Credit' },
  { value: 'other', label: 'Other' },
];

export default function PaymentsPage() {
  const { dataReady, branches } = useAuth();
  const [loading, setLoading] = useState(true);
  const [payments, setPayments] = useState<PaymentItem[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterMethod, setFilterMethod] = useState('all');
  const [filterBranch, setFilterBranch] = useState('all');
  const [dateRange, setDateRange] = useState<{ from: string; to: string }>({
    from: '',
    to: '',
  });

  useEffect(() => {
    startTransition(() => {
      setDateRange({
        from: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        to: new Date().toISOString().split('T')[0],
      });
    });
  }, []);
  const [selectedPayment, setSelectedPayment] = useState<PaymentItem | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' }>({
    key: 'date',
    direction: 'desc',
  });

  useEffect(() => {
    if (!dataReady) return;
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const data = await fetchCollection<PaymentItem>('payments');
        if (active) setPayments(data);
      } catch {
        toast.error('Failed to load payments');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [dataReady]);

  const filteredPayments = useMemo(() => {
    return payments
      .filter((payment) => {
        const q = searchQuery.toLowerCase();
        const matchesSearch =
          !q ||
          (payment.customerName || '').toLowerCase().includes(q) ||
          (payment.reference || '').toLowerCase().includes(q) ||
          (payment.referenceDoc || '').toLowerCase().includes(q) ||
          payment.id.toLowerCase().includes(q);
        const matchesType = filterType === 'all' || payment.type === filterType;
        const matchesMethod = filterMethod === 'all' || payment.method === filterMethod;
        const matchesBranch = filterBranch === 'all' || payment.branchId === filterBranch;
        const pDateStr = new Date(payment.date).toISOString().split('T')[0];
        const matchesDate = (!dateRange.from || pDateStr >= dateRange.from) && (!dateRange.to || pDateStr <= dateRange.to);
        return matchesSearch && matchesType && matchesMethod && matchesBranch && matchesDate;
      })
      .sort((a, b) => {
        const key = sortConfig.key;
        const aVal =
          key === 'date'
            ? new Date(a.date).getTime()
            : key === 'amount'
            ? Number(a.amount)
            : String((a as unknown as Record<string, unknown>)[key] ?? '');
        const bVal =
          key === 'date'
            ? new Date(b.date).getTime()
            : key === 'amount'
            ? Number(b.amount)
            : String((b as unknown as Record<string, unknown>)[key] ?? '');
        if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
  }, [payments, searchQuery, filterType, filterMethod, filterBranch, dateRange, sortConfig]);

  const handleSort = (key: string) => {
    setSortConfig((prev) => ({
      key,
      direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const getTypeConfig = (type: string) =>
    TRANSACTION_TYPES.find((t) => t.value === type) || { value: type, label: type, icon: DollarSign };

  const getMethodBadge = (method: string) => {
    const badges: Record<string, string> = {
      cash: 'badge-success',
      upi: 'badge-primary',
      bank_transfer: 'badge-info',
      card: 'badge-warning',
      cheque: 'badge-neutral',
      credit: 'badge-error',
      other: 'badge-neutral',
    };
    return badges[method] || 'badge-neutral';
  };

  const totalsByMethod = useMemo(() => {
    const totals: Record<string, number> = {};
    filteredPayments.forEach((p) => {
      totals[p.method] = (totals[p.method] || 0) + Number(p.amount);
    });
    return totals;
  }, [filteredPayments]);

  const stats = useMemo(
    () => ({
      totalTransactions: filteredPayments.length,
      totalAmount: filteredPayments.reduce((s, p) => s + Number(p.amount), 0),
      cashAmount: filteredPayments
        .filter((p) => p.method === 'cash')
        .reduce((s, p) => s + Number(p.amount), 0),
      digitalAmount: filteredPayments
        .filter((p) => ['upi', 'bank_transfer', 'card'].includes(p.method))
        .reduce((s, p) => s + Number(p.amount), 0),
    }),
    [filteredPayments]
  );

  const selectedTypeConfig = selectedPayment ? getTypeConfig(selectedPayment.type) : null;
  const paymentsPagination = usePagination(filteredPayments, 10);

  return (
    <MainLayout pageLoading={loading} loadingLabel="Payments">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-heading font-semibold text-[var(--color-charcoal)]">
              Payments
            </h1>
            <p className="text-[var(--color-charcoal-light)] mt-1">
              Unified transaction search, receipts, and reconciliation
            </p>
          </div>
          <button
            onClick={async () => {
              const rows = filteredPayments.map((p) => ({
                Date: formatDate(p.date),
                Type: p.type,
                Customer: p.customerName || '-',
                Branch: p.branchName || p.branchId,
                Method: p.method.toUpperCase(),
                Amount: Number(p.amount) || 0,
                Reference: p.reference || '-',
                Document: p.referenceDoc || '-',
                Status: p.status || 'completed',
              }));
              const ok = await exportToExcel(
                rows,
                `payments-${new Date().toISOString().split('T')[0]}.xlsx`,
                'Payments'
              );
              if (ok) toast.success('Payments exported to Excel!');
              else toast.error('No payments to export');
            }}
            className="btn-secondary"
          >
            <Download className="w-4 h-4" />
            Export Excel
          </button>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="card p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">Total Transactions</p>
                <p className="text-2xl font-bold text-[var(--color-charcoal)] mt-1">
                  {stats.totalTransactions}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--color-champagne)]">
                <FileText className="w-6 h-6 text-[var(--color-primary)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">Total Amount</p>
                <p className="text-2xl font-bold text-[var(--color-charcoal)] mt-1">
                  {formatCurrency(stats.totalAmount)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--color-champagne)]">
                <DollarSign className="w-6 h-6 text-[var(--color-primary)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">Cash Collections</p>
                <p className="text-2xl font-bold text-[var(--color-success)] mt-1">
                  {formatCurrency(stats.cashAmount)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-green-50">
                <CreditCard className="w-6 h-6 text-[var(--color-success)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">Digital Payments</p>
                <p className="text-2xl font-bold text-[var(--color-info)] mt-1">
                  {formatCurrency(stats.digitalAmount)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-blue-50">
                <CreditCard className="w-6 h-6 text-[var(--color-info)]" />
              </div>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="card">
          <div className="card-body">
            <div className="flex flex-col lg:flex-row gap-4">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-charcoal-light)]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by customer, reference, document..."
                  className="input pl-10"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                  className="input w-full sm:w-auto lg:w-40"
                >
                  {TRANSACTION_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <select
                  value={filterMethod}
                  onChange={(e) => setFilterMethod(e.target.value)}
                  className="input w-full sm:w-auto lg:w-36"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <select
                  value={filterBranch}
                  onChange={(e) => setFilterBranch(e.target.value)}
                  className="input w-full sm:w-auto lg:w-44"
                >
                  <option value="all">All Branches</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
                <div className="flex flex-wrap items-center gap-1 w-full sm:w-auto">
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
          </div>
        </div>

        {/* Breakdown */}
        <div className="card">
          <div className="card-header">
            <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">
              Collection Breakdown by Method
            </h2>
          </div>
          <div className="card-body">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              {PAYMENT_METHODS.filter((m) => m.value !== 'all').map((method) => {
                const amount = totalsByMethod[method.value] || 0;
                const count = filteredPayments.filter((p) => p.method === method.value).length;
                return amount > 0 ? (
                  <div key={method.value} className="p-4 bg-[var(--color-ivory)] rounded-lg text-center">
                    <p className="text-sm text-[var(--color-charcoal-light)]">{method.label}</p>
                    <p className="text-xl font-bold text-[var(--color-charcoal)]">{formatCurrency(amount)}</p>
                    <p className="text-xs text-[var(--color-charcoal-light)]">{count} transactions</p>
                  </div>
                ) : null;
              })}
            </div>
          </div>
        </div>

        {/* Table */}
        <div className="card">
          <div className="card-header flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">
              Transactions ({filteredPayments.length})
            </h2>
          </div>
          <div className="card-body p-0">
            {loading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-[var(--color-charcoal-light)]">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--color-antique-gold)]" />
                <span>Loading payments...</span>
              </div>
            ) : filteredPayments.length === 0 ? (
              <div className="text-center py-12">
                <DollarSign className="w-12 h-12 text-[var(--color-border)] mx-auto mb-4" />
                <p className="text-[var(--color-charcoal-light)]">No transactions found</p>
              </div>
            ) : (
              <div className="table-container max-h-[600px] overflow-y-auto">
                <table className="table">
                  <thead className="sticky top-0 z-10">
                    <tr>
                      <th onClick={() => handleSort('date')} className="cursor-pointer">
                        Date{' '}
                        {sortConfig.key === 'date' &&
                          (sortConfig.direction === 'asc' ? (
                            <ChevronUp className="w-4 h-4 inline" />
                          ) : (
                            <ChevronDown className="w-4 h-4 inline" />
                          ))}
                      </th>
                      <th>Time</th>
                      <th onClick={() => handleSort('type')} className="cursor-pointer">
                        Type
                      </th>
                      <th>Customer</th>
                      <th>Branch</th>
                      <th>Method</th>
                      <th onClick={() => handleSort('amount')} className="cursor-pointer text-right">
                        Amount
                      </th>
                      <th>Reference</th>
                      <th>Ref Doc</th>
                      <th>Status</th>
                      <th className="w-12"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {paymentsPagination.paginatedItems.map((payment) => {
                      const typeConfig = getTypeConfig(payment.type);
                      const branchName =
                        payment.branchName ||
                        branches.find((b) => b.id === payment.branchId)?.name ||
                        payment.branchId;
                      return (
                        <tr key={payment.id}>
                          <td className="font-mono text-sm">{formatDate(payment.date)}</td>
                          <td className="text-sm">{formatTime(payment.date)}</td>
                          <td>
                            <span className="inline-flex items-center gap-1 badge-primary">
                              {React.createElement(typeConfig.icon, { className: 'w-3 h-3' })}
                              <span className="text-xs">{typeConfig.label}</span>
                            </span>
                          </td>
                          <td>
                            <p className="font-medium text-[var(--color-charcoal)]">
                              {payment.customerName || 'Customer'}
                            </p>
                            <p className="text-xs text-[var(--color-charcoal-light)]">
                              {payment.receivedBy || 'Owner'}
                            </p>
                          </td>
                          <td className="text-sm">{branchName}</td>
                          <td>
                            <span className={cn('badge', getMethodBadge(payment.method))}>
                              {payment.method.toUpperCase()}
                            </span>
                          </td>
                          <td className="text-right font-semibold">{formatCurrency(payment.amount)}</td>
                          <td className="font-mono text-sm">{payment.reference || '-'}</td>
                          <td className="font-mono text-sm">{payment.referenceDoc || '-'}</td>
                          <td>
                            <span
                              className={cn(
                                'badge',
                                (payment.status || 'completed') === 'completed'
                                  ? 'badge-success'
                                  : 'badge-warning'
                              )}
                            >
                              {payment.status || 'completed'}
                            </span>
                          </td>
                          <td>
                            <button
                              onClick={() => {
                                setSelectedPayment(payment);
                                setShowReceiptModal(true);
                              }}
                              className="btn-ghost p-1.5"
                              aria-label="View receipt"
                            >
                              <Receipt className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[var(--color-cream)] font-semibold">
                      <td colSpan={6} className="text-right">
                        Total
                      </td>
                      <td className="text-right">{formatCurrency(stats.totalAmount)}</td>
                      <td colSpan={4}></td>
                    </tr>
                  </tfoot>
                </table>
                <Pagination
                  currentPage={paymentsPagination.currentPage}
                  totalItems={paymentsPagination.totalItems}
                  pageSize={paymentsPagination.pageSize}
                  onPageChange={paymentsPagination.setCurrentPage}
                  onPageSizeChange={paymentsPagination.setPageSize}
                  itemLabel="transactions"
                />
              </div>
            )}
          </div>
        </div>

        {/* Receipt Modal */}
        {showReceiptModal && selectedPayment && selectedTypeConfig && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-md w-full max-h-[90vh] overflow-y-auto">
              <div className="p-6" id="receipt-content">
                <div className="text-center mb-6 border-b-2 border-[var(--color-border)] pb-4">
                  <h1 className="text-xl font-heading font-bold text-[var(--color-charcoal)]">
                    Payment Receipt
                  </h1>
                  <p className="text-[var(--color-charcoal-light)]">Sandeep Jewellers</p>
                </div>

                <div className="space-y-3 mb-6">
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="p-3 bg-[var(--color-ivory)] rounded">
                      <p className="text-[var(--color-charcoal-light)]">Receipt No.</p>
                      <p className="font-mono font-semibold">{selectedPayment.id}</p>
                    </div>
                    <div className="p-3 bg-[var(--color-ivory)] rounded">
                      <p className="text-[var(--color-charcoal-light)]">Date & Time</p>
                      <p className="font-medium">
                        {formatDate(selectedPayment.date)} {formatTime(selectedPayment.date)}
                      </p>
                    </div>
                  </div>
                  <div className="p-3 bg-[var(--color-ivory)] rounded">
                    <p className="text-[var(--color-charcoal-light)]">Customer</p>
                    <p className="font-medium">{selectedPayment.customerName || 'Customer'}</p>
                  </div>
                  <div className="p-3 bg-[var(--color-ivory)] rounded">
                    <p className="text-[var(--color-charcoal-light)]">Transaction Type</p>
                    <p className="font-medium flex items-center gap-1">
                      {React.createElement(selectedTypeConfig.icon, { className: 'w-4 h-4' })}
                      {selectedTypeConfig.label}
                    </p>
                  </div>
                  <div className="bg-[var(--color-champagne)] rounded-lg p-4 text-center">
                    <p className="text-sm text-[var(--color-charcoal-light)]">Amount Received</p>
                    <p className="text-3xl font-bold text-[var(--color-primary)]">
                      {formatCurrency(selectedPayment.amount)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="p-4 border-t border-[var(--color-border)] flex justify-center gap-3">
                <button onClick={() => setShowReceiptModal(false)} className="btn-secondary">
                  Close
                </button>
                <button onClick={() => window.print()} className="btn-primary">
                  <FileText className="w-4 h-4" />
                  Print Receipt
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </MainLayout>
  );
}
