// Dashboard Page - Live Firestore Data
'use client';

import React, { startTransition, useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { MainLayout } from '@/components/layout/MainLayout';
import {
  ShoppingCart,
  ReceiptText,
  Users,
  AlertTriangle,
  Package,
  Scale,
  Coins,
  Gavel,
  ClipboardList,
  TrendingUp,
  Building2,
  Wallet,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  Bell,
  Loader2,
} from 'lucide-react';
import { formatCurrency, formatNumber, formatTime } from '@/utils/format';
import { cx } from '@/utils/tailwind';
import { useAuth } from '@/context/AuthContext';
import { fetchCollection } from '@/lib/firestore-helpers';
import { Product, GoldRate, Notification as AppNotification, Branch } from '@/types';
import { Pagination, usePagination } from '@/components/ui/Pagination';

interface BillDoc {
  id: string;
  billNumber: string;
  type: 'gst_invoice' | 'rough_estimate';
  branchId: string;
  customerName?: string;
  totalAmount: number;
  paidAmount?: number;
  balanceDue?: number;
  status: string;
  createdAt: Date;
}

interface PaymentDoc {
  id: string;
  type: string;
  amount: number;
  method: string;
  customerName?: string;
  referenceDoc?: string;
  branchId: string;
  date: Date;
  status?: string;
}

interface LedgerDoc {
  id: string;
  customerId: string;
  type: string;
  amount: number;
  status?: string;
}

const PURITY_COLORS: Record<string, string> = {
  '24K': 'bg-yellow-400',
  '22K': 'bg-amber-500',
  '20K': 'bg-orange-500',
  '18K': 'bg-red-500',
};

export default function DashboardPage() {
  const { dataReady, branches } = useAuth();
  const [loading, setLoading] = useState(true);
  const [bills, setBills] = useState<BillDoc[]>([]);
  const [payments, setPayments] = useState<PaymentDoc[]>([]);
  const [ledger, setLedger] = useState<LedgerDoc[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [goldRates, setGoldRates] = useState<GoldRate[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [allBranches, setAllBranches] = useState<Branch[]>([]);
  const [todayStr, setTodayStr] = useState<string | null>(null);

  useEffect(() => {
    startTransition(() => {
      setTodayStr(new Date().toDateString());
    });
  }, []);

  useEffect(() => {
    if (!dataReady) return;
    let active = true;

    async function loadDashboard() {
      setLoading(true);
      try {
        const [
          billsData,
          paymentsData,
          ledgerData,
          productsData,
          ratesData,
          notifData,
          branchesData,
        ] = await Promise.all([
          fetchCollection<BillDoc>('bills'),
          fetchCollection<PaymentDoc>('payments'),
          fetchCollection<LedgerDoc>('customerLedger'),
          fetchCollection<Product>('products'),
          fetchCollection<GoldRate>('goldRates'),
          fetchCollection<AppNotification>('notifications'),
          branches.length > 0 ? Promise.resolve(branches) : fetchCollection<Branch>('branches'),
        ]);
        if (!active) return;
        setBills(billsData);
        setPayments(paymentsData);
        setLedger(ledgerData);
        setProducts(productsData);
        setGoldRates(ratesData);
        setNotifications(notifData);
        setAllBranches(branchesData);
      } catch {
        // Ignore transient load errors
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDashboard();
    return () => {
      active = false;
    };
  }, [dataReady, branches]);

  const stats = useMemo(() => {
    const todayBills = todayStr
      ? bills.filter((b) => new Date(b.createdAt).toDateString() === todayStr)
      : [];
    const todaySales = todayBills.reduce((s, b) => s + (Number(b.totalAmount) || 0), 0);
    const gstBillsCount = bills.filter((b) => b.type === 'gst_invoice').length;

    const totalOutstanding = bills.reduce((s, b) => s + (Number(b.balanceDue) || 0), 0) +
      ledger
        .filter((l) => l.type === 'credit' && l.status === 'overdue')
        .reduce((s, l) => s + (Number(l.amount) || 0), 0);

    const overdueAccounts = new Set(
      ledger.filter((l) => l.status === 'overdue').map((l) => l.customerId)
    ).size;

    const availableProducts = products.filter((p) => p.status === 'available');
    const reservedCount = products.filter((p) => p.status === 'reserved').length;

    const rate22K = goldRates.find((r) => r.metal === 'gold' && r.purity === '22K' && r.isActive);

    return {
      todaySales,
      gstBillsCount,
      totalOutstanding,
      overdueAccounts,
      availableCount: availableProducts.length,
      reservedCount,
      rate22K,
    };
  }, [bills, ledger, products, goldRates]);

  const goldStockByPurity = useMemo(() => {
    const purities = ['24K', '22K', '20K', '18K'];
    const labelMap: Record<string, string> = {
      '24K': '24K (99.9%)',
      '22K': '22K (91.6%)',
      '20K': '20K (83.3%)',
      '18K': '18K (75.0%)',
    };

    return purities.map((p) => {
      const matching = products.filter(
        (prod) => prod.metal === 'gold' && prod.purity === p && prod.status !== 'sold'
      );
      const totalWeight = matching.reduce((sum, prod) => sum + (Number(prod.netWeight) || 0), 0);
      const activeRate = goldRates.find((r) => r.metal === 'gold' && r.purity === p && r.isActive)?.rate;
      const totalValue = activeRate
        ? Math.round(totalWeight * activeRate)
        : matching.reduce((sum, prod) => sum + (Number(prod.purchaseValue) || 0), 0);

      return {
        purity: labelMap[p] || p,
        weight: `${formatNumber(totalWeight, 2)} g`,
        value: formatCurrency(totalValue),
        color: PURITY_COLORS[p] || 'bg-amber-500',
      };
    });
  }, [products, goldRates]);

  const branchComparison = useMemo(() => {
    return allBranches.map((branch) => {
      const branchBills = bills.filter((b) => b.branchId === branch.id);
      const branchPayments = payments.filter((p) => p.branchId === branch.id);
      const sales = branchBills.reduce((s, b) => s + (Number(b.totalAmount) || 0), 0);
      const collections = branchPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
      const outstanding = branchBills.reduce((s, b) => s + (Number(b.balanceDue) || 0), 0);
      return {
        id: branch.id,
        branch: branch.name.split(' - ')[0],
        sales,
        collections,
        outstanding,
      };
    });
  }, [allBranches, bills, payments]);

  const recentActivity = useMemo(() => {
    return [...payments]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5)
      .map((p) => {
        const typeMap: Record<string, { label: string; statusType: 'success' | 'info' | 'warning' | 'error' }> = {
          sale: { label: 'Bill Payment', statusType: 'success' },
          udhari: { label: 'Udhari Collection', statusType: 'success' },
          kitty: { label: 'Kitty Collection', statusType: 'info' },
          girvi_interest: { label: 'Girvi Interest', statusType: 'warning' },
          girvi_principal: { label: 'Girvi Principal', statusType: 'error' },
          order_advance: { label: 'Order Advance', statusType: 'info' },
        };
        const info = typeMap[p.type] || { label: p.type, statusType: 'success' as const };
        return {
          id: p.id,
          type: info.label,
          description: `${p.customerName || 'Customer'}${p.referenceDoc ? ` (${p.referenceDoc})` : ''}`,
          amount: formatCurrency(p.amount),
          time: formatTime(p.date),
          status: p.method.toUpperCase(),
          statusType: info.statusType,
        };
      });
  }, [payments]);

  const alertsPagination = usePagination(notifications, 5);
  const branchPagination = usePagination(branchComparison, 5);
  const activityPagination = usePagination(recentActivity, 5);

  const statCards = [
    {
      name: "Today's Sales",
      value: formatCurrency(stats.todaySales),
      change: `${bills.length} total bills`,
      changeType: 'positive' as const,
      icon: ShoppingCart,
      iconBg: 'bg-green-100',
      iconColor: 'text-green-600',
    },
    {
      name: 'GST Bills',
      value: String(stats.gstBillsCount),
      change: 'Finalized invoices',
      changeType: 'positive' as const,
      icon: ReceiptText,
      iconBg: 'bg-blue-100',
      iconColor: 'text-blue-600',
    },
    {
      name: 'Total Outstanding',
      value: formatCurrency(stats.totalOutstanding),
      change: 'Credit & dues',
      changeType: stats.totalOutstanding > 0 ? ('negative' as const) : ('neutral' as const),
      icon: Users,
      iconBg: 'bg-amber-100',
      iconColor: 'text-amber-600',
    },
    {
      name: 'Overdue Accounts',
      value: String(stats.overdueAccounts),
      change: stats.overdueAccounts > 0 ? 'Needs follow-up' : 'All clear',
      changeType: stats.overdueAccounts > 0 ? ('negative' as const) : ('positive' as const),
      icon: AlertTriangle,
      iconBg: 'bg-red-100',
      iconColor: 'text-red-600',
    },
    {
      name: 'Available Stock',
      value: `${stats.availableCount} items`,
      change: `${stats.reservedCount} reserved`,
      changeType: 'neutral' as const,
      icon: Package,
      iconBg: 'bg-[var(--color-champagne)]',
      iconColor: 'text-[var(--color-antique-gold)]',
    },
    {
      name: 'Gold Rate (22K)',
      value: stats.rate22K ? `${formatCurrency(stats.rate22K.rate)}/g` : 'Not set',
      change: stats.rate22K ? `Updated ${formatTime(stats.rate22K.effectiveDate)}` : 'Add rate',
      changeType: 'neutral' as const,
      icon: Scale,
      iconBg: 'bg-[var(--color-champagne)]',
      iconColor: 'text-[var(--color-antique-gold)]',
    },
  ];

  return (
    <MainLayout pageLoading={loading} loadingLabel="Dashboard">
      <div className="space-y-6 animate-fade-in">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-heading font-semibold text-[var(--color-charcoal)]">
              Dashboard
            </h1>
            <p className="text-[var(--color-charcoal-light)] mt-1">
              Welcome back! Here&apos;s an overview of your store today.
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm text-[var(--color-charcoal-light)]">
            <span className="flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
              Live
            </span>
            <span>Synced</span>
          </div>
        </div>

        {loading ? (
          <div className="card p-12 flex items-center justify-center gap-3 text-[var(--color-charcoal-light)]">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--color-antique-gold)]" />
            <span>Loading dashboard...</span>
          </div>
        ) : (
          <>
            {/* Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-4">
              {statCards.map((stat, index) => (
                <div
                  key={index}
                  className="bg-white rounded-lg border border-[var(--color-border)] shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-medium)] p-5 transition-shadow duration-300"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-[var(--color-charcoal-light)] truncate">{stat.name}</p>
                      <p className="text-xl lg:text-2xl font-bold text-[var(--color-charcoal)] mt-1 truncate">
                        {stat.value}
                      </p>
                      <div className="flex items-center gap-1 mt-1">
                        {stat.changeType === 'positive' && (
                          <ArrowUpRight className="w-3 h-3 text-green-600 flex-shrink-0" />
                        )}
                        {stat.changeType === 'negative' && (
                          <ArrowDownRight className="w-3 h-3 text-red-600 flex-shrink-0" />
                        )}
                        {stat.changeType === 'neutral' && (
                          <Clock className="w-3 h-3 text-[var(--color-charcoal-light)] flex-shrink-0" />
                        )}
                        <span
                          className={cx(
                            'text-xs font-medium truncate',
                            stat.changeType === 'positive'
                              ? 'text-green-600'
                              : stat.changeType === 'negative'
                              ? 'text-red-600'
                              : 'text-[var(--color-charcoal-light)]'
                          )}
                        >
                          {stat.change}
                        </span>
                      </div>
                    </div>
                    <div className={cx('p-2.5 rounded-xl flex-shrink-0', stat.iconBg)}>
                      <stat.icon className={cx('w-5 h-5', stat.iconColor)} />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Main Content Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left Column */}
              <div className="lg:col-span-2 space-y-6">
                {/* Gold Weight by Purity */}
                <div className="bg-white rounded-lg border border-[var(--color-border)] shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-medium)] transition-all duration-200">
                  <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--color-border)] bg-[var(--color-cream)] rounded-t-lg">
                    <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">Gold Weight by Purity</h2>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--color-champagne)] text-[var(--color-antique-gold)]">
                      In Stock
                    </span>
                  </div>
                  <div className="p-6 space-y-3">
                    {goldStockByPurity.map((item, index) => (
                      <div
                        key={index}
                        className="flex items-center justify-between py-2 border-b border-[var(--color-border)] last:border-0"
                      >
                        <div className="flex items-center gap-3">
                          <div className={cx('w-3 h-3 rounded-full', item.color)} />
                          <span className="font-medium text-[var(--color-charcoal)]">{item.purity}</span>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold text-[var(--color-charcoal)]">{item.weight}</p>
                          <p className="text-sm text-[var(--color-charcoal-light)]">{item.value}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Alerts & Notifications */}
                <div className="bg-white rounded-lg border border-[var(--color-border)] shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-medium)] transition-all duration-200">
                  <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--color-border)] bg-[var(--color-cream)] rounded-t-lg">
                    <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">Alerts & Notifications</h2>
                    <Link
                      href="/udhari"
                      className="text-sm text-[var(--color-antique-gold)] hover:underline font-medium"
                    >
                      View Dues
                    </Link>
                  </div>
                  <div className="p-6 space-y-3">
                    {notifications.length === 0 ? (
                      <p className="text-sm text-[var(--color-charcoal-light)] text-center py-4">
                        No active alerts
                      </p>
                    ) : (
                      alertsPagination.paginatedItems.map((alert) => {
                        const severity =
                          alert.type === 'udhari_due' || alert.type === 'girvi_due'
                            ? 'error'
                            : alert.type === 'kitty_maturity' || alert.type === 'low_stock'
                            ? 'warning'
                            : 'info';
                        const severityConfig = {
                          error: {
                            badge:
                              'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-[var(--color-error)]',
                            icon: AlertTriangle,
                            iconColor: 'text-red-500',
                            bg: 'bg-red-50',
                            iconBg: 'bg-red-100',
                          },
                          warning: {
                            badge:
                              'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-100 text-[var(--color-warning)]',
                            icon: Clock,
                            iconColor: 'text-amber-500',
                            bg: 'bg-amber-50',
                            iconBg: 'bg-amber-100',
                          },
                          info: {
                            badge:
                              'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-[var(--color-info)]',
                            icon: Bell,
                            iconColor: 'text-blue-500',
                            bg: 'bg-blue-50',
                            iconBg: 'bg-blue-100',
                          },
                        };
                        const config = severityConfig[severity];
                        const Icon = config.icon;

                        return (
                          <div key={alert.id} className={cx('flex items-start gap-3 p-3 rounded-lg', config.bg)}>
                            <div className={cx('p-2 rounded-lg', config.iconBg)}>
                              <Icon className={cx('w-5 h-5', config.iconColor)} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="font-medium text-[var(--color-charcoal)]">{alert.title}</p>
                              <p className="text-sm text-[var(--color-charcoal-light)] truncate">{alert.message}</p>
                            </div>
                            <span className={config.badge}>{severity}</span>
                          </div>
                        );
                      })
                    )}
                  </div>
                  <Pagination
                    currentPage={alertsPagination.currentPage}
                    totalItems={alertsPagination.totalItems}
                    pageSize={alertsPagination.pageSize}
                    onPageChange={alertsPagination.setCurrentPage}
                    onPageSizeChange={alertsPagination.setPageSize}
                    pageSizeOptions={[5, 10, 20]}
                    itemLabel="alerts"
                    compact
                  />
                </div>
              </div>

              {/* Right Column */}
              <div className="space-y-6">
                {/* Branch Comparison */}
                <div className="bg-white rounded-lg border border-[var(--color-border)] shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-medium)] transition-all duration-200">
                  <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--color-border)] bg-[var(--color-cream)] rounded-t-lg">
                    <h2 className="text-lg font-semibold text-[var(--color-charcoal)] flex items-center gap-2">
                      <Building2 className="w-5 h-5 text-[var(--color-antique-gold)]" />
                      Branch Comparison
                    </h2>
                  </div>
                  <div className="p-0 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr>
                          <th className="px-3 py-3 text-left font-semibold text-[var(--color-charcoal)] bg-[var(--color-ivory)] border-b border-[var(--color-border)]">
                            Branch
                          </th>
                          <th className="px-3 py-3 text-right font-semibold text-[var(--color-charcoal)] bg-[var(--color-ivory)] border-b border-[var(--color-border)]">
                            Sales
                          </th>
                          <th className="px-3 py-3 text-right font-semibold text-[var(--color-charcoal)] bg-[var(--color-ivory)] border-b border-[var(--color-border)]">
                            Collections
                          </th>
                          <th className="px-3 py-3 text-right font-semibold text-[var(--color-charcoal)] bg-[var(--color-ivory)] border-b border-[var(--color-border)]">
                            Due
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {branchPagination.paginatedItems.map((b) => (
                          <tr key={b.id}>
                            <td className="px-3 py-3 border-b border-[var(--color-border)] font-medium text-[var(--color-charcoal)]">
                              {b.branch}
                            </td>
                            <td className="px-3 py-3 border-b border-[var(--color-border)] text-right text-[var(--color-charcoal)]">
                              {formatCurrency(b.sales)}
                            </td>
                            <td className="px-3 py-3 border-b border-[var(--color-border)] text-right text-[var(--color-charcoal)]">
                              {formatCurrency(b.collections)}
                            </td>
                            <td className="px-3 py-3 border-b border-[var(--color-border)] text-right text-[var(--color-warning)] font-medium">
                              {formatCurrency(b.outstanding)}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-[var(--color-cream)] font-semibold">
                          <td className="px-3 py-3 border-t border-[var(--color-border)] text-[var(--color-charcoal)]">
                            Total
                          </td>
                          <td className="px-3 py-3 border-t border-[var(--color-border)] text-right text-[var(--color-charcoal)]">
                            {formatCurrency(branchComparison.reduce((s, b) => s + b.sales, 0))}
                          </td>
                          <td className="px-3 py-3 border-t border-[var(--color-border)] text-right text-[var(--color-charcoal)]">
                            {formatCurrency(branchComparison.reduce((s, b) => s + b.collections, 0))}
                          </td>
                          <td className="px-3 py-3 border-t border-[var(--color-border)] text-right text-[var(--color-warning)]">
                            {formatCurrency(branchComparison.reduce((s, b) => s + b.outstanding, 0))}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                    <Pagination
                      currentPage={branchPagination.currentPage}
                      totalItems={branchPagination.totalItems}
                      pageSize={branchPagination.pageSize}
                      onPageChange={branchPagination.setCurrentPage}
                      onPageSizeChange={branchPagination.setPageSize}
                      pageSizeOptions={[5, 10, 20]}
                      itemLabel="branches"
                      compact
                    />
                  </div>
                </div>

                {/* Recent Activity */}
                <div className="bg-white rounded-lg border border-[var(--color-border)] shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-medium)] transition-all duration-200">
                  <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--color-border)] bg-[var(--color-cream)] rounded-t-lg">
                    <h2 className="text-lg font-semibold text-[var(--color-charcoal)] flex items-center gap-2">
                      <TrendingUp className="w-5 h-5 text-[var(--color-antique-gold)]" />
                      Recent Activity
                    </h2>
                    <Link
                      href="/payments"
                      className="text-sm text-[var(--color-antique-gold)] hover:underline font-medium"
                    >
                      View All
                    </Link>
                  </div>
                  <div className="p-0">
                    {recentActivity.length === 0 ? (
                      <p className="text-sm text-[var(--color-charcoal-light)] text-center py-6">
                        No recent transactions
                      </p>
                    ) : (
                      activityPagination.paginatedItems.map((activity) => {
                        const statusConfig = {
                          success: {
                            badge:
                              'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-50 text-[var(--color-success)]',
                            icon: Wallet,
                            iconColor: 'text-green-600',
                            bg: 'bg-green-50',
                          },
                          info: {
                            badge:
                              'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-[var(--color-info)]',
                            icon: ClipboardList,
                            iconColor: 'text-blue-600',
                            bg: 'bg-blue-50',
                          },
                          warning: {
                            badge:
                              'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-[var(--color-warning)]',
                            icon: Coins,
                            iconColor: 'text-amber-600',
                            bg: 'bg-amber-50',
                          },
                          error: {
                            badge:
                              'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-50 text-[var(--color-error)]',
                            icon: Gavel,
                            iconColor: 'text-red-600',
                            bg: 'bg-red-50',
                          },
                        };
                        const config = statusConfig[activity.statusType] || statusConfig.success;
                        const Icon = config.icon;

                        return (
                          <div
                            key={activity.id}
                            className="flex items-center justify-between py-3 border-b border-[var(--color-border)] last:border-0 px-6"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={cx('w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0', config.bg)}
                              >
                                <Icon className={cx('w-5 h-5', config.iconColor)} />
                              </div>
                              <div className="min-w-0">
                                <p className="font-medium text-[var(--color-charcoal)] truncate">{activity.type}</p>
                                <p className="text-sm text-[var(--color-charcoal-light)] truncate">
                                  {activity.description}
                                </p>
                              </div>
                            </div>
                            <div className="text-right flex-shrink-0 ml-2">
                              <p className="font-semibold text-[var(--color-charcoal)]">{activity.amount}</p>
                              <p className="text-xs text-[var(--color-charcoal-light)]">{activity.time}</p>
                              <span className={cx(config.badge, 'mt-1')}>{activity.status}</span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                  <Pagination
                    currentPage={activityPagination.currentPage}
                    totalItems={activityPagination.totalItems}
                    pageSize={activityPagination.pageSize}
                    onPageChange={activityPagination.setCurrentPage}
                    onPageSizeChange={activityPagination.setPageSize}
                    pageSizeOptions={[5, 10, 20]}
                    itemLabel="activities"
                    compact
                  />
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </MainLayout>
  );
}
