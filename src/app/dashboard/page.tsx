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
  Loader2,
  ChevronRight,
} from 'lucide-react';
import { formatCurrency, formatNumber, formatTime } from '@/utils/format';
import { cx } from '@/utils/tailwind';
import { useAuth } from '@/context/AuthContext';
import { fetchCollection } from '@/lib/firestore-helpers';
import { Product, GoldRate, Branch } from '@/types';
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
  '24K': 'bg-[var(--color-sunshine)]',
  '22K': 'bg-amber-400',
  '20K': 'bg-amber-500',
  '18K': 'bg-[var(--color-graphite)]',
};

export default function DashboardPage() {
  const { dataReady, branches } = useAuth();
  const [loading, setLoading] = useState(true);
  const [bills, setBills] = useState<BillDoc[]>([]);
  const [payments, setPayments] = useState<PaymentDoc[]>([]);
  const [ledger, setLedger] = useState<LedgerDoc[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [goldRates, setGoldRates] = useState<GoldRate[]>([]);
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
          branchesData,
        ] = await Promise.all([
          fetchCollection<BillDoc>('bills'),
          fetchCollection<PaymentDoc>('payments'),
          fetchCollection<LedgerDoc>('customerLedger'),
          fetchCollection<Product>('products'),
          fetchCollection<GoldRate>('goldRates'),
          branches.length > 0 ? Promise.resolve(branches) : fetchCollection<Branch>('branches'),
        ]);
        if (!active) return;
        setBills(billsData);
        setPayments(paymentsData);
        setLedger(ledgerData);
        setProducts(productsData);
        setGoldRates(ratesData);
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
  }, [dataReady]);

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
    const rate24K = goldRates.find((r) => r.metal === 'gold' && r.purity === '24K' && r.isActive);
    const silverRate = goldRates.find((r) => r.metal === 'silver' && r.isActive);

    return {
      todaySales,
      gstBillsCount,
      totalOutstanding,
      overdueAccounts,
      availableCount: availableProducts.length,
      reservedCount,
      rate22K,
      rate24K,
      silverRate,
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
        weightNum: totalWeight,
        value: formatCurrency(totalValue),
        color: PURITY_COLORS[p] || 'bg-[var(--color-sunshine)]',
      };
    });
  }, [products, goldRates]);

  const totalGoldPurityWeight = useMemo(
    () => goldStockByPurity.reduce((sum, i) => sum + i.weightNum, 0),
    [goldStockByPurity]
  );

  const maxGoldPurityWeight = useMemo(
    () => Math.max(1, ...goldStockByPurity.map((i) => i.weightNum)),
    [goldStockByPurity]
  );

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

  const branchPagination = usePagination(branchComparison, 5);
  const activityPagination = usePagination(recentActivity, 5);

  const statCards = [
    {
      name: "Today's Sales",
      value: formatCurrency(stats.todaySales),
      change: `${bills.length} total bills`,
      changeType: 'positive' as const,
      icon: ShoppingCart,
      iconBg: 'bg-emerald-50 border border-emerald-200/80',
      iconColor: 'text-emerald-600',
      accentBar: 'bg-emerald-500',
    },
    {
      name: 'GST Bills',
      value: String(stats.gstBillsCount),
      change: 'Finalized invoices',
      changeType: 'positive' as const,
      icon: ReceiptText,
      iconBg: 'bg-blue-50 border border-blue-200/80',
      iconColor: 'text-blue-600',
      accentBar: 'bg-blue-500',
    },
    {
      name: 'Total Outstanding',
      value: formatCurrency(stats.totalOutstanding),
      change: 'Credit & dues',
      changeType: stats.totalOutstanding > 0 ? ('negative' as const) : ('neutral' as const),
      icon: Users,
      iconBg: 'bg-amber-50 border border-amber-200/80',
      iconColor: 'text-amber-600',
      accentBar: 'bg-amber-500',
    },
    {
      name: 'Overdue Accounts',
      value: String(stats.overdueAccounts),
      change: stats.overdueAccounts > 0 ? 'Needs follow-up' : 'All clear',
      changeType: stats.overdueAccounts > 0 ? ('negative' as const) : ('positive' as const),
      icon: AlertTriangle,
      iconBg: 'bg-rose-50 border border-rose-200/80',
      iconColor: 'text-rose-600',
      accentBar: 'bg-rose-500',
    },
    {
      name: 'Available Stock',
      value: `${stats.availableCount} items`,
      change: `${stats.reservedCount} reserved`,
      changeType: 'neutral' as const,
      icon: Package,
      iconBg: 'bg-[#131720]',
      iconColor: 'text-[#FFD426]',
      accentBar: 'bg-[#131720]',
    },
    {
      name: 'Gold Rate (22K)',
      value: stats.rate22K ? `${formatCurrency(stats.rate22K.rate)}/g` : 'Not set',
      change: stats.rate22K ? `Updated ${formatTime(stats.rate22K.effectiveDate)}` : 'Add rate',
      changeType: 'neutral' as const,
      icon: Scale,
      iconBg: 'bg-[#FFF6CC] border border-[#FDE68A]',
      iconColor: 'text-[#B45309]',
      accentBar: 'bg-[#FFD426]',
    },
  ];

  const quickActions = [
    {
      title: 'Create New Bill',
      subtitle: 'GST Invoice or Rough Estimate',
      href: '/billing',
      icon: ReceiptText,
      badgeBg: 'bg-gradient-to-br from-[#FFD633] to-[#F5B800] text-[#131720]',
    },
    {
      title: 'Add Stock Item',
      subtitle: 'Tag HUID, weights & photos',
      href: '/inventory',
      icon: Package,
      badgeBg: 'bg-[#131720] text-[#FFD426]',
    },
    {
      title: 'Udhari / Khata',
      subtitle: 'Track dues & record payments',
      href: '/udhari',
      icon: Wallet,
      badgeBg: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    },
    {
      title: 'Girvi / Pledge',
      subtitle: 'Manage pledges & interest',
      href: '/girvi',
      icon: Gavel,
      badgeBg: 'bg-blue-50 text-blue-700 border border-blue-200',
    },
  ];

  return (
    <MainLayout pageLoading={loading} loadingLabel="Dashboard">
      <div className="space-y-6 animate-fade-in">
        {/* Executive Deep Graphite Hero Header */}
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#131720] via-[#19202E] to-[#0F131B] border border-[#2B3447] p-6 sm:p-7 text-white shadow-[var(--shadow-strong)]">
          <div className="absolute -top-24 -right-12 w-80 h-80 rounded-full bg-[#FFD426]/14 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-blue-500/10 blur-3xl pointer-events-none" />
          <div className="relative flex flex-col xl:flex-row xl:items-center xl:justify-between gap-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/[0.07] border border-white/[0.12] text-xs font-medium text-[#E5E9F0]">
                  <span className="w-2 h-2 rounded-full bg-[#FFD426] animate-pulse" />
                  <span>Live Store Pulse</span>
                </span>
                {stats.rate24K && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#FFD426]/12 border border-[#FFD426]/25 text-xs font-semibold text-[#FFE055] tabular-nums">
                    24K: {formatCurrency(stats.rate24K.rate)}/g
                  </span>
                )}
                {stats.rate22K && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/[0.12] text-xs font-semibold text-white tabular-nums">
                    22K: {formatCurrency(stats.rate22K.rate)}/g
                  </span>
                )}
                {stats.silverRate && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/[0.12] text-xs font-medium text-[#CBD5E1] tabular-nums">
                    Silver: {formatCurrency(stats.silverRate.rate)}/g
                  </span>
                )}
              </div>
              <div>
                <h1 className="text-2xl lg:text-3xl font-heading font-semibold !text-white">
                  Dashboard
                </h1>
                <p className="text-[#9AA5B8] text-sm mt-1">
                  Welcome back! Here&apos;s your live showroom performance, bullion stock, and recent activity.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/billing"
                className="btn-primary text-sm px-4 py-2.5 rounded-xl"
              >
                <ReceiptText className="w-4 h-4" />
                Create Bill
              </Link>
              <Link
                href="/inventory"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white/[0.07] text-white border border-white/[0.14] hover:bg-white/[0.12] hover:border-[#FFD426]/40 transition-all"
              >
                <Package className="w-4 h-4 text-[#FFD426]" />
                Inventory
              </Link>
              <Link
                href="/gold-rates"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-white/[0.07] text-white border border-white/[0.14] hover:bg-white/[0.12] hover:border-[#FFD426]/40 transition-all"
              >
                <Scale className="w-4 h-4 text-[#FFD426]" />
                Rates
              </Link>
            </div>
          </div>
        </div>

        {/* Modern Quick Actions Dock */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {quickActions.map((action) => (
            <Link
              key={action.title}
              href={action.href}
              className="group bg-white rounded-2xl border border-[var(--color-border)] p-4 flex items-center justify-between gap-3 shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-medium)] hover:border-[#C9D2E3] hover:-translate-y-0.5 transition-all duration-200"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={cx('w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-2xs', action.badgeBg)}>
                  <action.icon className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--color-graphite-deep)] truncate group-hover:text-black">
                    {action.title}
                  </p>
                  <p className="text-xs text-[var(--color-charcoal-light)] truncate">
                    {action.subtitle}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#98A2B3] group-hover:text-[var(--color-graphite)] group-hover:translate-x-0.5 transition-all shrink-0" />
            </Link>
          ))}
        </div>

        {loading ? (
          <div className="card p-12 flex items-center justify-center gap-3 text-[var(--color-charcoal-light)]">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--color-sunshine-ink)]" />
            <span>Loading dashboard...</span>
          </div>
        ) : (
          <>
            {/* Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-4">
              {statCards.map((stat, index) => (
                <div
                  key={index}
                  className="relative overflow-hidden bg-white rounded-2xl border border-[var(--color-border)] shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-medium)] hover:border-[#CBD4E4] p-5 transition-all duration-200"
                >
                  <div className={cx('absolute top-0 inset-x-0 h-[3px]', stat.accentBar)} />
                  <div className="flex items-start justify-between gap-2 pt-0.5">
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-charcoal-light)] truncate">
                        {stat.name}
                      </p>
                      <p className="text-xl lg:text-2xl font-bold text-[var(--color-graphite-deep)] mt-1.5 truncate tabular-nums">
                        {stat.value}
                      </p>
                      <div className="flex items-center gap-1 mt-1.5">
                        {stat.changeType === 'positive' && (
                          <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600 flex-shrink-0" />
                        )}
                        {stat.changeType === 'negative' && (
                          <ArrowDownRight className="w-3.5 h-3.5 text-rose-600 flex-shrink-0" />
                        )}
                        {stat.changeType === 'neutral' && (
                          <Clock className="w-3.5 h-3.5 text-[var(--color-charcoal-light)] flex-shrink-0" />
                        )}
                        <span
                          className={cx(
                            'text-xs font-medium truncate',
                            stat.changeType === 'positive'
                              ? 'text-emerald-700'
                              : stat.changeType === 'negative'
                              ? 'text-rose-700'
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
                <div className="bg-white rounded-2xl border border-[var(--color-border)] shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-medium)] transition-all duration-200 overflow-hidden">
                  <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--color-border-light)] bg-gradient-to-b from-white to-[#F8FAFC]">
                    <div>
                      <h2 className="text-base font-semibold text-[var(--color-graphite-deep)]">
                        Gold Weight by Purity
                      </h2>
                      <p className="text-xs text-[var(--color-charcoal-light)] mt-0.5 tabular-nums">
                        Total live bullion weight: {formatNumber(totalGoldPurityWeight, 2)} g
                      </p>
                    </div>
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-gradient-to-r from-[#FFD633] to-[#F5B800] text-[#131720] shadow-2xs">
                      In Stock
                    </span>
                  </div>
                  <div className="p-6 space-y-5">
                    {totalGoldPurityWeight > 0 && (
                      <div className="h-2.5 w-full rounded-full bg-[var(--color-cloud-mist)] overflow-hidden flex gap-0.5 p-0.5">
                        {goldStockByPurity.map((item, idx) =>
                          item.weightNum > 0 ? (
                            <div
                              key={idx}
                              className={cx('h-full rounded-full transition-all duration-500', item.color)}
                              style={{ width: `${(item.weightNum / totalGoldPurityWeight) * 100}%` }}
                              title={`${item.purity}: ${item.weight}`}
                            />
                          ) : null
                        )}
                      </div>
                    )}
                    <div className="space-y-4">
                      {goldStockByPurity.map((item, index) => {
                        const pct = Math.min(100, Math.round((item.weightNum / maxGoldPurityWeight) * 100));
                        return (
                          <div
                            key={index}
                            className="pb-4 border-b border-[var(--color-border-light)] last:border-0 last:pb-0 space-y-2"
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-3">
                                <div className={cx('w-3 h-3 rounded-full ring-2 ring-white shadow-2xs', item.color)} />
                                <span className="font-semibold text-sm text-[var(--color-graphite)]">
                                  {item.purity}
                                </span>
                              </div>
                              <div className="text-right">
                                <p className="font-bold text-sm text-[var(--color-graphite-deep)] tabular-nums">
                                  {item.weight}
                                </p>
                                <p className="text-xs text-[var(--color-charcoal-light)] tabular-nums">
                                  {item.value}
                                </p>
                              </div>
                            </div>
                            <div className="h-2 w-full rounded-full bg-[var(--color-cloud-mist)] overflow-hidden">
                              <div
                                className={cx('h-full rounded-full transition-all duration-500', item.color)}
                                style={{ width: `${item.weightNum > 0 ? Math.max(6, pct) : 0}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column */}
              <div className="space-y-6">
                {/* Branch Comparison */}
                <div className="bg-white rounded-2xl border border-[var(--color-border)] shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-medium)] transition-all duration-200 overflow-hidden">
                  <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--color-border-light)] bg-[#FAFBFD]">
                    <h2 className="text-base font-semibold text-[var(--color-graphite-deep)] flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-[var(--color-sunshine-ink)]" />
                      Branch Comparison
                    </h2>
                  </div>
                  <div className="p-0 overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr>
                          <th className="px-4 py-3 text-left text-xs uppercase tracking-wider font-semibold text-[var(--color-charcoal-light)] bg-[#F4F6F9] border-b border-[var(--color-border)]">
                            Branch
                          </th>
                          <th className="px-3 py-3 text-right text-xs uppercase tracking-wider font-semibold text-[var(--color-charcoal-light)] bg-[#F4F6F9] border-b border-[var(--color-border)]">
                            Sales
                          </th>
                          <th className="px-3 py-3 text-right text-xs uppercase tracking-wider font-semibold text-[var(--color-charcoal-light)] bg-[#F4F6F9] border-b border-[var(--color-border)]">
                            Collections
                          </th>
                          <th className="px-4 py-3 text-right text-xs uppercase tracking-wider font-semibold text-[var(--color-charcoal-light)] bg-[#F4F6F9] border-b border-[var(--color-border)]">
                            Due
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {branchPagination.paginatedItems.map((b) => (
                          <tr key={b.id} className="hover:bg-[var(--color-sunshine-whisper)] transition-colors">
                            <td className="px-4 py-3 border-b border-[var(--color-border-light)] font-semibold text-[var(--color-graphite)]">
                              {b.branch}
                            </td>
                            <td className="px-3 py-3 border-b border-[var(--color-border-light)] text-right text-[var(--color-graphite)] tabular-nums">
                              {formatCurrency(b.sales)}
                            </td>
                            <td className="px-3 py-3 border-b border-[var(--color-border-light)] text-right text-[var(--color-graphite)] tabular-nums">
                              {formatCurrency(b.collections)}
                            </td>
                            <td className="px-4 py-3 border-b border-[var(--color-border-light)] text-right text-[var(--color-warning)] font-semibold tabular-nums">
                              {formatCurrency(b.outstanding)}
                            </td>
                          </tr>
                        ))}
                        <tr className="bg-[var(--color-cloud)] font-semibold">
                          <td className="px-4 py-3 border-t border-[var(--color-border)] text-[var(--color-graphite-deep)]">
                            Total
                          </td>
                          <td className="px-3 py-3 border-t border-[var(--color-border)] text-right text-[var(--color-graphite-deep)] tabular-nums">
                            {formatCurrency(branchComparison.reduce((s, b) => s + b.sales, 0))}
                          </td>
                          <td className="px-3 py-3 border-t border-[var(--color-border)] text-right text-[var(--color-graphite-deep)] tabular-nums">
                            {formatCurrency(branchComparison.reduce((s, b) => s + b.collections, 0))}
                          </td>
                          <td className="px-4 py-3 border-t border-[var(--color-border)] text-right text-[var(--color-warning)] tabular-nums">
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
                <div className="bg-white rounded-2xl border border-[var(--color-border)] shadow-[var(--shadow-soft)] hover:shadow-[var(--shadow-medium)] transition-all duration-200 overflow-hidden">
                  <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--color-border-light)] bg-[#FAFBFD]">
                    <h2 className="text-base font-semibold text-[var(--color-graphite-deep)] flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-[var(--color-sunshine-ink)]" />
                      Recent Activity
                    </h2>
                    <Link
                      href="/payments"
                      className="text-xs text-[var(--color-sunshine-ink)] hover:text-[var(--color-graphite)] hover:underline font-semibold"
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
                              'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-green-50 text-[var(--color-success)]',
                            icon: Wallet,
                            iconColor: 'text-green-600',
                            bg: 'bg-green-50',
                          },
                          info: {
                            badge:
                              'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-50 text-[var(--color-info)]',
                            icon: ClipboardList,
                            iconColor: 'text-blue-600',
                            bg: 'bg-blue-50',
                          },
                          warning: {
                            badge:
                              'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-[var(--color-warning)]',
                            icon: Coins,
                            iconColor: 'text-amber-600',
                            bg: 'bg-amber-50',
                          },
                          error: {
                            badge:
                              'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-[var(--color-error)]',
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
                            className="flex items-center justify-between py-3 border-b border-[var(--color-border-light)] last:border-0 px-5 hover:bg-[var(--color-sunshine-whisper)] transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={cx('w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0', config.bg)}
                              >
                                <Icon className={cx('w-4 h-4', config.iconColor)} />
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-sm text-[var(--color-graphite)] truncate">{activity.type}</p>
                                <p className="text-xs text-[var(--color-charcoal-light)] truncate">
                                  {activity.description}
                                </p>
                              </div>
                            </div>
                            <div className="text-right flex-shrink-0 ml-2">
                              <p className="font-bold text-sm text-[var(--color-graphite-deep)] tabular-nums">{activity.amount}</p>
                              <p className="text-[11px] text-[var(--color-charcoal-light)]">{activity.time}</p>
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
