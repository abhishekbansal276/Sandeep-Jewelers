// Reports Page - Firestore-backed Branch & Consolidated Reports
'use client';

import React, { startTransition, useEffect, useState, useMemo } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import {
  Download,
  FileText,
  BarChart3,
  RefreshCw,
  Building2,
  ShoppingCart,
  CreditCard,
  Package,
  Coins,
  Gavel,
  ClipboardList,
  DollarSign,
  TrendingUp,
  Loader2,
} from 'lucide-react';
import { formatCurrency, formatDate, formatNumber } from '@/utils/format';
import { exportToExcel } from '@/utils/export';
import { toast } from 'react-hot-toast';
import { cn } from '@/utils/cn';
import { useAuth } from '@/context/AuthContext';
import { fetchCollection } from '@/lib/firestore-helpers';
import { Customer, GirviRecord, KittyMember, KittyScheme, Order, Product } from '@/types';
import { Pagination, usePagination } from '@/components/ui/Pagination';

interface BillDoc {
  id: string;
  billNumber: string;
  type: 'gst_invoice' | 'rough_estimate';
  branchId: string;
  customerId: string;
  customerName?: string;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  totalTax: number;
  totalAmount: number;
  balanceDue?: number;
  status: string;
  createdAt: Date;
}

interface PaymentDoc {
  id: string;
  type: string;
  customerName?: string;
  branchId: string;
  branchName?: string;
  method: string;
  amount: number;
  referenceDoc?: string;
  date: Date;
}

interface LedgerDoc {
  id: string;
  customerId: string;
  customerName?: string;
  customerMobile?: string;
  branchId?: string;
  type: 'credit' | 'debit' | 'adjustment';
  amount: number;
  status?: string;
}

const REPORT_TYPES = [
  { id: 'sales', name: 'Sales Report', icon: ShoppingCart, description: 'Bills & payment breakdown' },
  { id: 'gst', name: 'GST Report', icon: FileText, description: 'Invoice register, taxable value & tax breakup' },
  { id: 'udhari', name: 'Udhari Report', icon: CreditCard, description: 'Customer-wise outstanding & overdue balances' },
  { id: 'payments', name: 'Payments Report', icon: DollarSign, description: 'Collections by branch, method & type' },
  { id: 'inventory', name: 'Inventory Report', icon: Package, description: 'Stock by branch, purity, weight & value' },
  { id: 'kitty', name: 'Kitty Report', icon: Coins, description: 'Scheme members, installments & balances' },
  { id: 'girvi', name: 'Girvi Report', icon: Gavel, description: 'Active/overdue pledges, valuation & principal' },
  { id: 'orders', name: 'Orders Report', icon: ClipboardList, description: 'Custom orders, advances & balances' },
  { id: 'branch_summary', name: 'Branch Summary', icon: Building2, description: 'Branch-wise sales, collections & stock' },
  { id: 'daily_closing', name: 'Daily Closing', icon: TrendingUp, description: 'Cash/UPI/card/bank receipts summary' },
];

export default function ReportsPage() {
  const { dataReady, branches } = useAuth();
  const [loading, setLoading] = useState(true);

  const [bills, setBills] = useState<BillDoc[]>([]);
  const [payments, setPayments] = useState<PaymentDoc[]>([]);
  const [ledger, setLedger] = useState<LedgerDoc[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [schemes, setSchemes] = useState<KittyScheme[]>([]);
  const [members, setMembers] = useState<KittyMember[]>([]);
  const [girviRecords, setGirviRecords] = useState<GirviRecord[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);

  const [activeReport, setActiveReport] = useState<string>('sales');
  const [dateRange, setDateRange] = useState<{ from: string; to: string }>({
    from: '',
    to: '',
  });
  const [todayStr, setTodayStr] = useState<string | null>(null);

  useEffect(() => {
    startTransition(() => {
      setDateRange({
        from: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        to: new Date().toISOString().split('T')[0],
      });
      setTodayStr(new Date().toDateString());
    });
  }, []);
  const [selectedBranch, setSelectedBranch] = useState<string>('all');
  const [isGenerating, setIsGenerating] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [previewData, setPreviewData] = useState<Record<string, unknown>[]>([]);
  const [previewColumns, setPreviewColumns] = useState<string[]>([]);
  const [printMode, setPrintMode] = useState(false);
  const [printDate, setPrintDate] = useState('');
  const reportPagination = usePagination(previewData, 15);

  useEffect(() => {
    if (!dataReady) return;
    let active = true;
    async function loadAll() {
      setLoading(true);
      try {
        const [b, p, l, c, pr, ks, km, gr, ord] = await Promise.all([
          fetchCollection<BillDoc>('bills'),
          fetchCollection<PaymentDoc>('payments'),
          fetchCollection<LedgerDoc>('customerLedger'),
          fetchCollection<Customer>('customers'),
          fetchCollection<Product>('products'),
          fetchCollection<KittyScheme>('kittySchemes'),
          fetchCollection<KittyMember>('kittyMembers'),
          fetchCollection<GirviRecord>('girviRecords'),
          fetchCollection<Order>('orders'),
        ]);
        if (!active) return;
        setBills(b);
        setPayments(p);
        setLedger(l);
        setCustomers(c);
        setProducts(pr);
        setSchemes(ks);
        setMembers(km);
        setGirviRecords(gr);
        setOrders(ord);
      } catch {
        toast.error('Failed to load report data');
      } finally {
        if (active) setLoading(false);
      }
    }
    loadAll();
    return () => {
      active = false;
    };
  }, [dataReady]);

  const branchName = (id: string) => branches.find((b) => b.id === id)?.name || id;
  const customerName = (id: string) => customers.find((c) => c.id === id)?.name || id;

  const quickStats = useMemo(() => {
    const todayBills = todayStr
      ? bills.filter((b) => new Date(b.createdAt).toDateString() === todayStr)
      : [];
    const todaySales = todayBills.reduce((s, b) => s + (Number(b.totalAmount) || 0), 0);
    const totalOutstanding = bills.reduce((s, b) => s + (Number(b.balanceDue) || 0), 0);
    const stockValue = products
      .filter((p) => p.status !== 'sold')
      .reduce((s, p) => s + (Number(p.purchaseValue) || 0), 0);
    return {
      todaySales,
      gstToday: todayBills.filter((b) => b.type === 'gst_invoice').length,
      totalOutstanding,
      stockValue,
    };
  }, [bills, products]);

  const handleGenerateReport = async () => {
    setIsGenerating(true);
    let data: Record<string, unknown>[] = [];
    let columns: string[] = [];

    const inDateRange = (d: Date) => {
      const ds = new Date(d).toISOString().split('T')[0];
      return (!dateRange.from || ds >= dateRange.from) && (!dateRange.to || ds <= dateRange.to);
    };
    const inBranch = (bId?: string) => selectedBranch === 'all' || bId === selectedBranch;

    switch (activeReport) {
      case 'sales': {
        columns = ['Bill Number', 'Date', 'Branch', 'Customer', 'Type', 'Total Amount', 'Balance Due'];
        data = bills
          .filter((b) => inDateRange(b.createdAt) && inBranch(b.branchId))
          .map((b) => ({
            'Bill Number': b.billNumber,
            Date: formatDate(b.createdAt),
            Branch: branchName(b.branchId),
            Customer: b.customerName || customerName(b.customerId),
            Type: b.type === 'gst_invoice' ? 'GST Invoice' : 'Estimate',
            'Total Amount': b.totalAmount,
            'Balance Due': b.balanceDue || 0,
          }));
        break;
      }
      case 'gst': {
        columns = ['Bill Number', 'Date', 'Customer', 'Taxable Value', 'CGST', 'SGST', 'IGST', 'Total Tax', 'Total Amount'];
        data = bills
          .filter((b) => b.type === 'gst_invoice' && inDateRange(b.createdAt) && inBranch(b.branchId))
          .map((b) => ({
            'Bill Number': b.billNumber,
            Date: formatDate(b.createdAt),
            Customer: b.customerName || customerName(b.customerId),
            'Taxable Value': b.taxableValue,
            CGST: b.cgst,
            SGST: b.sgst,
            IGST: b.igst,
            'Total Tax': b.totalTax,
            'Total Amount': b.totalAmount,
          }));
        break;
      }
      case 'udhari': {
        columns = ['Customer', 'Mobile', 'Credit Sales', 'Payments', 'Current Outstanding', 'Overdue'];
        data = customers
          .filter((c) => inBranch(c.originatingBranchId))
          .map((c) => {
            const entries = ledger.filter((l) => l.customerId === c.id);
            const credit = entries.filter((e) => e.type === 'credit').reduce((s, e) => s + Number(e.amount), 0);
            const paid = entries.filter((e) => e.type === 'debit').reduce((s, e) => s + Number(e.amount), 0);
            const overdue = entries
              .filter((e) => e.type === 'credit' && e.status === 'overdue')
              .reduce((s, e) => s + Number(e.amount), 0);
            return {
              Customer: c.name,
              Mobile: c.mobile,
              'Credit Sales': credit,
              Payments: paid,
              'Current Outstanding': Math.max(0, credit - paid),
              Overdue: overdue,
            };
          });
        break;
      }
      case 'payments':
      case 'daily_closing': {
        columns = ['Date', 'Type', 'Customer', 'Branch', 'Method', 'Amount', 'Reference'];
        data = payments
          .filter((p) => inDateRange(p.date) && inBranch(p.branchId))
          .map((p) => ({
            Date: formatDate(p.date),
            Type: p.type,
            Customer: p.customerName || '-',
            Branch: p.branchName || branchName(p.branchId),
            Method: p.method.toUpperCase(),
            Amount: p.amount,
            Reference: p.referenceDoc || '-',
          }));
        break;
      }
      case 'inventory': {
        columns = ['Code', 'Name', 'Category', 'Metal', 'Purity', 'Net Wt', 'Purchase Value', 'Status', 'Branch'];
        data = products
          .filter((p) => inBranch(p.currentBranchId))
          .map((p) => ({
            Code: p.code,
            Name: p.name,
            Category: p.category,
            Metal: p.metal.toUpperCase(),
            Purity: p.purity,
            'Net Wt': p.netWeight,
            'Purchase Value': p.purchaseValue,
            Status: p.status,
            Branch: branchName(p.currentBranchId),
          }));
        break;
      }
      case 'kitty': {
        columns = ['Scheme', 'Member', 'Token', 'Paid Installments', 'Total Paid', 'Total Expected', 'Status'];
        data = members
          .filter((m) => {
            const s = schemes.find((sc) => sc.id === m.schemeId);
            return !s || inBranch(s.branchId);
          })
          .map((m) => {
            const s = schemes.find((sc) => sc.id === m.schemeId);
            return {
              Scheme: s?.name || m.schemeId,
              Member: customerName(m.customerId),
              Token: m.tokenNumber,
              'Paid Installments': `${m.paidInstallments}/${m.expectedInstallments}`,
              'Total Paid': m.totalPaid,
              'Total Expected': m.totalExpected,
              Status: m.status,
            };
          });
        break;
      }
      case 'girvi': {
        columns = ['Record ID', 'Customer', 'Branch', 'Valuation', 'Principal', 'Interest Rate', 'Status', 'Due Date'];
        data = girviRecords
          .filter((g) => inBranch(g.branchId))
          .map((g) => ({
            'Record ID': g.id,
            Customer: customerName(g.customerId),
            Branch: branchName(g.branchId),
            Valuation: g.totalValuation,
            Principal: g.principalAmount,
            'Interest Rate': `${g.interestRate}% ${g.interestMethod}`,
            Status: g.status,
            'Due Date': formatDate(g.dueDate),
          }));
        break;
      }
      case 'orders': {
        columns = ['Order Number', 'Customer', 'Branch', 'Estimated Amount', 'Advance Paid', 'Balance Amount', 'Status'];
        data = orders
          .filter((o) => inBranch(o.branchId))
          .map((o) => ({
            'Order Number': o.orderNumber,
            Customer: customerName(o.customerId),
            Branch: branchName(o.branchId),
            'Estimated Amount': o.estimatedAmount,
            'Advance Paid': o.advancePaid + o.additionalPayments,
            'Balance Amount': o.balanceAmount,
            Status: o.status,
          }));
        break;
      }
      case 'branch_summary': {
        columns = ['Branch', 'Bills', 'Sales', 'Collections', 'Outstanding', 'Stock Value'];
        data = branches
          .filter((b) => inBranch(b.id))
          .map((b) => {
            const bBills = bills.filter((bl) => bl.branchId === b.id);
            const bPays = payments.filter((py) => py.branchId === b.id);
            const bProds = products.filter((pr) => pr.currentBranchId === b.id && pr.status !== 'sold');
            return {
              Branch: b.name,
              Bills: bBills.length,
              Sales: bBills.reduce((s, bl) => s + Number(bl.totalAmount || 0), 0),
              Collections: bPays.reduce((s, py) => s + Number(py.amount || 0), 0),
              Outstanding: bBills.reduce((s, bl) => s + Number(bl.balanceDue || 0), 0),
              'Stock Value': bProds.reduce((s, pr) => s + Number(pr.purchaseValue || 0), 0),
            };
          });
        break;
      }
      default:
        break;
    }

    setPreviewData(data);
    setPreviewColumns(columns);
    setShowPreview(true);
    setIsGenerating(false);
    toast.success('Report generated!');
  };

  const getReportConfig = () => REPORT_TYPES.find((r) => r.id === activeReport);

  const handleExportExcel = async () => {
    const cfg = getReportConfig();
    const todayIso = new Date().toISOString().split('T')[0];
    const ok = await exportToExcel(
      previewData,
      `${activeReport}-report-${todayIso}.xlsx`,
      cfg?.name || 'Report'
    );
    if (ok) {
      toast.success(`${cfg?.name || 'Report'} exported to Excel!`);
    } else {
      toast.error('No records available to export');
    }
  };

  const handlePrintReport = () => {
    if (previewData.length === 0) {
      toast.error('No records available to print');
      return;
    }
    setPrintDate(new Date().toLocaleDateString('en-IN'));
    setPrintMode(true);
    const restore = () => setPrintMode(false);
    window.addEventListener('afterprint', restore, { once: true });
    setTimeout(() => {
      window.print();
    }, 150);
  };

  const isCurrencyColumn = (col: string) =>
    /Amount|Value|Sales|Balance|Outstanding|Paid|Expected|Valuation|Principal|CGST|SGST|IGST|Tax|Collections/.test(
      col
    );

  const formatCellValue = (row: Record<string, unknown>, column: string) => {
    const val = row[column];
    if (typeof val === 'number') {
      if (isCurrencyColumn(column)) return formatCurrency(val);
      return formatNumber(val);
    }
    return String(val ?? '-');
  };

  if (printMode) {
    const cfg = getReportConfig();
    const selectedBranchLabel =
      selectedBranch === 'all' ? 'All Branches (Consolidated)' : branchName(selectedBranch);

    return (
      <div className="p-6 sm:p-8 max-w-5xl mx-auto bg-white text-[var(--color-charcoal)]">
        <div className="no-print flex justify-end mb-4">
          <button
            type="button"
            onClick={() => setPrintMode(false)}
            className="btn-secondary btn-sm"
          >
            Back to Reports
          </button>
        </div>
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[var(--color-border)] pb-4 mb-5">
          <div>
            <h1 className="text-2xl font-heading font-bold text-[var(--color-charcoal)]">
              {cfg?.name || 'Report'}
            </h1>
            <p className="text-sm text-[var(--color-charcoal-light)] mt-0.5">
              {cfg?.description}
            </p>
            <p className="text-xs text-[var(--color-charcoal-light)] mt-1">
              Branch: <strong>{selectedBranchLabel}</strong>
              {dateRange.from && dateRange.to ? ` • Period: ${dateRange.from} to ${dateRange.to}` : ''}
            </p>
          </div>
          <div className="text-right text-xs text-[var(--color-charcoal-light)]">
            <p>
              <strong>Printed On:</strong> {printDate}
            </p>
            <p>
              <strong>Total Records:</strong> {previewData.length}
            </p>
          </div>
        </div>

        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b-2 border-[var(--color-border)] bg-[var(--color-cream)]">
              {previewColumns.map((col) => (
                <th
                  key={col}
                  className={cn(
                    'p-2 font-semibold text-[var(--color-charcoal)]',
                    isCurrencyColumn(col) || col === 'Net Wt' ? 'text-right' : 'text-left'
                  )}
                >
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {previewData.map((row, idx) => (
              <tr key={idx} className="border-b border-[var(--color-border)]">
                {previewColumns.map((col) => (
                  <td
                    key={col}
                    className={cn(
                      'p-2',
                      isCurrencyColumn(col) || col === 'Net Wt' ? 'text-right tabular-nums' : 'text-left'
                    )}
                  >
                    {formatCellValue(row, col)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <MainLayout pageLoading={loading} loadingLabel="Reports">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl lg:text-3xl font-heading font-semibold text-[var(--color-charcoal)]">
            Reports
          </h1>
          <p className="text-[var(--color-charcoal-light)] mt-1">
            Branch-wise and consolidated reports
          </p>
        </div>

        <div className="card">
          <div className="card-header">
            <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">Select Report</h2>
          </div>
          <div className="card-body">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {REPORT_TYPES.map((report) => {
                const Icon = report.icon;
                const isActive = activeReport === report.id;
                return (
                  <button
                    key={report.id}
                    onClick={() => {
                      setActiveReport(report.id);
                      setShowPreview(false);
                    }}
                    className={cn(
                      'p-4 rounded-xl border-2 transition-all text-left h-full',
                      isActive
                        ? 'border-[#EAB308] bg-[var(--color-sunshine-whisper)] shadow-[var(--shadow-soft)]'
                        : 'border-[var(--color-border)] bg-white hover:border-[var(--color-graphite)]/30 hover:bg-[var(--color-cloud)]'
                    )}
                  >
                    <div
                      className={cn(
                        'w-10 h-10 rounded-xl flex items-center justify-center mb-3',
                        isActive
                          ? 'bg-[var(--color-graphite-deep)] text-[var(--color-sunshine)]'
                          : 'bg-[var(--color-sunshine-soft)] text-[var(--color-sunshine-ink)]'
                      )}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="font-semibold text-[var(--color-charcoal)]">{report.name}</h3>
                    <p className="text-xs text-[var(--color-charcoal-light)] mt-1">{report.description}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header flex items-center justify-between">
            <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">Filters</h2>
            {showPreview && (
              <div className="flex items-center gap-2">
                <button onClick={handlePrintReport} className="btn-secondary text-sm">
                  <FileText className="w-4 h-4" />
                  Print
                </button>
                <button
                  onClick={handleExportExcel}
                  className="btn-primary text-sm"
                >
                  <Download className="w-4 h-4" />
                  Export Excel
                </button>
              </div>
            )}
          </div>
          <div className="card-body">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              <div>
                <label className="label">Date Range</label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="date"
                    value={dateRange.from}
                    onChange={(e) => setDateRange((prev) => ({ ...prev, from: e.target.value }))}
                    className="input flex-1 min-w-[130px]"
                  />
                  <input
                    type="date"
                    value={dateRange.to}
                    onChange={(e) => setDateRange((prev) => ({ ...prev, to: e.target.value }))}
                    className="input flex-1 min-w-[130px]"
                  />
                </div>
              </div>
              <div>
                <label className="label">Branch</label>
                <select
                  value={selectedBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                  className="input"
                >
                  <option value="all">All Branches (Consolidated)</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Report Type</label>
                <p className="input bg-[var(--color-ivory)]">{getReportConfig()?.name}</p>
              </div>
              <div className="flex items-end">
                <button
                  onClick={handleGenerateReport}
                  disabled={isGenerating || loading}
                  className="btn-primary w-full"
                >
                  {isGenerating ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      Generating...
                    </>
                  ) : (
                    <>
                      <BarChart3 className="w-4 h-4" />
                      Generate Report
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>

        {loading ? (
          <div className="card p-12 flex items-center justify-center gap-2 text-[var(--color-charcoal-light)]">
            <Loader2 className="w-5 h-5 animate-spin text-[var(--color-antique-gold)]" />
            <span>Loading report data...</span>
          </div>
        ) : showPreview ? (
          <div className="card">
            <div className="card-header flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">
                {getReportConfig()?.name} ({previewData.length} records)
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintReport}
                  className="btn-secondary btn-sm"
                >
                  <FileText className="w-4 h-4" />
                  Print
                </button>
                <button
                  type="button"
                  onClick={handleExportExcel}
                  className="btn-secondary btn-sm"
                >
                  <Download className="w-4 h-4" />
                  Export Excel
                </button>
              </div>
            </div>
            <div className="card-body p-0">
              {previewData.length === 0 ? (
                <div className="text-center py-12">
                  <BarChart3 className="w-12 h-12 text-[var(--color-border)] mx-auto mb-4" />
                  <p className="text-[var(--color-charcoal-light)]">No records match the selected filters</p>
                </div>
              ) : (
                <div className="table-container max-h-[600px] overflow-y-auto">
                  <table className="table">
                    <thead className="sticky top-0 z-10">
                      <tr>
                        {previewColumns.map((col) => (
                          <th key={col} className={isCurrencyColumn(col) || col === 'Net Wt' ? 'text-right' : ''}>
                            {col}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {reportPagination.paginatedItems.map((row, idx) => (
                        <tr key={idx}>
                          {previewColumns.map((col) => (
                            <td key={col} className={isCurrencyColumn(col) || col === 'Net Wt' ? 'text-right' : ''}>
                              {formatCellValue(row, col)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <Pagination
                    currentPage={reportPagination.currentPage}
                    totalItems={reportPagination.totalItems}
                    pageSize={reportPagination.pageSize}
                    onPageChange={reportPagination.setCurrentPage}
                    onPageSizeChange={reportPagination.setPageSize}
                    itemLabel="records"
                  />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="card p-5">
              <p className="text-sm text-[var(--color-charcoal-light)]">Today&apos;s Sales</p>
              <p className="text-2xl font-bold text-[var(--color-charcoal)] mt-1">
                {formatCurrency(quickStats.todaySales)}
              </p>
            </div>
            <div className="card p-5">
              <p className="text-sm text-[var(--color-charcoal-light)]">GST Bills Today</p>
              <p className="text-2xl font-bold text-[var(--color-info)] mt-1">{quickStats.gstToday}</p>
            </div>
            <div className="card p-5">
              <p className="text-sm text-[var(--color-charcoal-light)]">Total Outstanding</p>
              <p className="text-2xl font-bold text-[var(--color-warning)] mt-1">
                {formatCurrency(quickStats.totalOutstanding)}
              </p>
            </div>
            <div className="card p-5">
              <p className="text-sm text-[var(--color-charcoal-light)]">Stock Value</p>
              <p className="text-2xl font-bold text-[var(--color-primary)] mt-1">
                {formatCurrency(quickStats.stockValue)}
              </p>
            </div>
          </div>
        )}
      </div>
    </MainLayout>
  );
}
