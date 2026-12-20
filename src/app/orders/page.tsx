// Customer Orders Page - Custom Order Management with Status Workflow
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
  UserPlus,
  Truck,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Clock,
  Filter,
  Search,
  User,
  DollarSign,
  ClipboardList,
  Image as ImageIcon,
  Upload,
  X,
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  RotateCcw,
  Loader2,
} from 'lucide-react';
import { formatCurrency, formatDate, formatDateTime, formatNumber, formatWeight } from '@/utils/format';
import { exportToExcel } from '@/utils/export';
import { toast } from 'react-hot-toast';
import { cn } from '@/utils/cn';
import { Customer, Karigar, Order, ProductImage } from '@/types';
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

const ORDER_STATUSES = [
  { value: 'received', label: 'Order Received', color: 'badge-info' },
  { value: 'design_confirmed', label: 'Design Confirmed', color: 'badge-primary' },
  { value: 'advance_received', label: 'Advance Received', color: 'badge-success' },
  { value: 'in_production', label: 'In Production', color: 'badge-warning' },
  { value: 'quality_check', label: 'Quality Check', color: 'badge-info' },
  { value: 'ready_for_delivery', label: 'Ready for Delivery', color: 'badge-success' },
  { value: 'delivered', label: 'Delivered', color: 'badge-success' },
  { value: 'cancelled', label: 'Cancelled', color: 'badge-error' },
  { value: 'on_hold', label: 'On Hold', color: 'badge-neutral' },
];

const STATUS_FLOW: Order['status'][] = [
  'received',
  'design_confirmed',
  'advance_received',
  'in_production',
  'quality_check',
  'ready_for_delivery',
  'delivered',
];

export default function OrdersPage() {
  const { dataReady, user, firebaseUser, branchId, branches } = useAuth();
  const { confirm } = useConfirm();
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [karigars, setKarigars] = useState<Karigar[]>([]);

  const [activeTab, setActiveTab] = useState<'orders' | 'due' | 'karigar'>('orders');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'received' | 'in_production' | 'ready_for_delivery' | 'delivered' | 'overdue'>('all');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [showStatusModal, setShowStatusModal] = useState<Order | null>(null);
  const [showImageModal, setShowImageModal] = useState<string | null>(null);
  const [modalExistingImages, setModalExistingImages] = useState<ProductImage[]>([]);
  const [modalPendingPhotos, setModalPendingPhotos] = useState<PendingPhotoItem[]>([]);
  const [uploadingPhotoStep, setUploadingPhotoStep] = useState(false);
  const [nowMs, setNowMs] = useState<number | null>(null);

  const resetModalPhotos = (existing: ProductImage[] = []) => {
    setModalExistingImages(existing);
    setModalPendingPhotos((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      return [];
    });
  };
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  useEffect(() => {
    startTransition(() => {
      setNowMs(Date.now());
    });
  }, []);

  const loadOrdersData = async () => {
    setLoading(true);
    try {
      const [ordData, custData, karData] = await Promise.all([
        fetchCollection<Order>('orders'),
        fetchCollection<Customer>('customers'),
        fetchCollection<Karigar>('karigars'),
      ]);
      setOrders(ordData);
      setCustomers(custData);
      setKarigars(karData);
    } catch {
      toast.error('Failed to load orders');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!dataReady) return;
    loadOrdersData();
  }, [dataReady]);

  const { register: orderRegister, handleSubmit: orderHandleSubmit, reset: orderReset, setValue: orderSetValue, watch: orderWatch, formState: { errors: orderErrors } } = useForm<any>({
    defaultValues: {
      customerId: '',
      branchId: 'branch_1',
      bookingDate: '',
      expectedDeliveryDate: '',
      items: [],
      agreedRate: 0,
      makingCharges: 0,
      makingType: 'fixed',
      estimatedAmount: 0,
      advancePaid: 0,
      additionalPayments: 0,
      balanceAmount: 0,
      karigarId: '',
      status: 'received',
      notes: '',
      customerInstructions: '',
      designApproval: false,
    },
  });

  const calculateOrderPricing = (params: {
    items?: Array<{ estimatedWeight?: number }>;
    agreedRate?: number;
    makingCharges?: number;
    makingType?: 'fixed' | 'per_gram' | 'percentage';
    advancePaid?: number;
    additionalPayments?: number;
  }) => {
    const totalWeight = (params.items || []).reduce(
      (s, it) => s + Math.max(0, Number(it?.estimatedWeight) || 0),
      0
    );
    const rate = Math.max(0, Number(params.agreedRate) || 0);
    const metalValue = totalWeight * rate;
    const rawMaking = Math.max(0, Number(params.makingCharges) || 0);
    const makingType: 'fixed' | 'per_gram' | 'percentage' =
      params.makingType === 'per_gram' || params.makingType === 'percentage'
        ? params.makingType
        : 'fixed';

    let makingAmount = rawMaking;
    if (makingType === 'percentage') {
      makingAmount = (metalValue * rawMaking) / 100;
    } else if (makingType === 'per_gram') {
      makingAmount = totalWeight * rawMaking;
    }

    const estimatedAmount = Math.round(metalValue + makingAmount);
    const totalPaid =
      Math.max(0, Number(params.advancePaid) || 0) +
      Math.max(0, Number(params.additionalPayments) || 0);
    const balanceAmount = Math.max(0, estimatedAmount - totalPaid);

    return {
      totalWeight,
      metalValue,
      makingType,
      rawMaking,
      makingAmount,
      estimatedAmount,
      totalPaid,
      balanceAmount,
    };
  };

  const watchedOrderItems = orderWatch('items');
  const watchedAgreedRate = orderWatch('agreedRate');
  const watchedMakingCharges = orderWatch('makingCharges');
  const watchedMakingType = orderWatch('makingType');
  const watchedAdvancePaid = orderWatch('advancePaid');
  const watchedAdditionalPayments = orderWatch('additionalPayments');

  const liveOrderPricing = calculateOrderPricing({
    items: Array.isArray(watchedOrderItems) ? watchedOrderItems : [],
    agreedRate: watchedAgreedRate,
    makingCharges: watchedMakingCharges,
    makingType: watchedMakingType,
    advancePaid: watchedAdvancePaid,
    additionalPayments: watchedAdditionalPayments,
  });

  const handleNewOrder = () => {
    setEditingOrder(null);
    orderReset({
      customerId: '',
      branchId: branchId || branches[0]?.id || 'branch_1',
      bookingDate: new Date().toISOString().split('T')[0],
      expectedDeliveryDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      items: [{
        name: '',
        category: '',
        purity: '',
        estimatedWeight: 0,
        images: [],
        designNotes: '',
      }],
      agreedRate: 0,
      makingCharges: 0,
      makingType: 'fixed',
      estimatedAmount: 0,
      advancePaid: 0,
      additionalPayments: 0,
      balanceAmount: 0,
      karigarId: '',
      status: 'received',
      notes: '',
      customerInstructions: '',
      designApproval: false,
    });
    resetModalPhotos([]);
    setShowOrderModal(true);
  };

  const handleEditOrder = (order: Order) => {
    setEditingOrder(order);
    orderReset({
      ...order,
      makingType: order.makingType || 'fixed',
      bookingDate: new Date(order.bookingDate).toISOString().split('T')[0],
      expectedDeliveryDate: new Date(order.expectedDeliveryDate).toISOString().split('T')[0],
    });
    const existingOrderImages: ProductImage[] = (order.items?.[0]?.images || []).map((img, i) => ({
      ...img,
      isPrimary: i === 0,
    }));
    resetModalPhotos(existingOrderImages);
    setShowOrderModal(true);
  };

  const onOrderSubmit = async (data: any) => {
    if (saving) return;
    const items = Array.isArray(data.items) && data.items.length > 0 ? data.items : [{
      id: `oi_${Date.now()}`,
      name: 'Custom Jewellery Order',
      category: 'Necklace',
      purity: '22K',
      estimatedWeight: 10,
      images: [],
      designNotes: data.customerInstructions || '',
    }];
    const agreedRate = Math.max(0, Number(data.agreedRate || 0));
    const makingCharges = Math.max(0, Number(data.makingCharges || 0));
    const makingType: 'fixed' | 'per_gram' | 'percentage' =
      data.makingType === 'per_gram' || data.makingType === 'percentage' ? data.makingType : 'fixed';
    const advancePaid = Math.max(0, Number(data.advancePaid || 0));
    const additionalPayments = Math.max(0, Number(data.additionalPayments || 0));
    const pricing = calculateOrderPricing({
      items,
      agreedRate,
      makingCharges,
      makingType,
      advancePaid,
      additionalPayments,
    });

    const custName = customers.find((c) => c.id === data.customerId)?.name || 'customer';
    const ok = await confirm({
      title: editingOrder ? 'Confirm Update Order' : 'Confirm Create Order',
      message: `${editingOrder ? 'Update' : 'Create'} custom order for ${custName} (Est. ${formatCurrency(pricing.estimatedAmount)})?`,
      confirmLabel: editingOrder ? 'Update Order' : 'Create Order',
    });
    if (!ok) return;
    setSaving(true);
    try {
      const orderNum =
        editingOrder?.orderNumber ||
        `ORD-${new Date().getFullYear()}-${String(orders.length + 1).padStart(3, '0')}`;
      let combinedImages = [...modalExistingImages];
      if (modalPendingPhotos.length > 0) {
        setUploadingPhotoStep(true);
        try {
          combinedImages = await uploadPendingPhotosToDrive({
            firebaseUser,
            existingImages: modalExistingImages,
            pendingPhotos: modalPendingPhotos,
            code: orderNum,
            filePrefix: 'ORDER',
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

      const itemsWithImages = items.map((it: Record<string, unknown>, idx: number) =>
        idx === 0
          ? {
              ...it,
              images: combinedImages.map((img) => ({
                id: img.id,
                fileName: img.fileName,
                driveFileId: img.driveFileId,
                driveUrl: img.driveUrl,
                mimeType: img.mimeType,
                size: img.size,
                uploadedAt: img.uploadedAt,
                uploadedBy: img.uploadedBy,
              })),
            }
          : it
      );

      const now = new Date();
      const makingAmount = Math.round(pricing.makingAmount);
      const estimatedAmount = pricing.estimatedAmount;
      const balanceAmount = pricing.balanceAmount;

      const payload = {
        customerId: data.customerId,
        branchId: data.branchId || 'branch_1',
        bookingDate: new Date(data.bookingDate),
        expectedDeliveryDate: new Date(data.expectedDeliveryDate),
        items: itemsWithImages,
        agreedRate,
        makingCharges,
        makingType,
        makingAmount,
        estimatedAmount,
        advancePaid,
        additionalPayments,
        balanceAmount,
        karigarId: data.karigarId || '',
        status: data.status || 'received',
        notes: data.notes || '',
        customerInstructions: data.customerInstructions || '',
        designApproval: Boolean(data.designApproval),
        updatedAt: now,
      };

      if (editingOrder) {
        await updateDocument('orders', editingOrder.id, payload);
        toast.success('Order updated!');
      } else {
        await addDocument('orders', {
          ...payload,
          orderNumber: orderNum,
          statusHistory: [{ id: `osh_${Date.now()}`, status: 'received', date: now, updatedBy: user?.uid || '' }],
          createdAt: now,
          createdBy: user?.uid || '',
        });
        toast.success('Order created!');
      }
      resetModalPhotos([]);
      setShowOrderModal(false);
      setEditingOrder(null);
      await loadOrdersData();
    } catch {
      toast.error('Failed to save order');
    } finally {
      setUploadingPhotoStep(false);
      setSaving(false);
    }
  };

  const handleAdvanceStatus = async (order: Order, nextStatus: Order['status'], label: string) => {
    if (updatingStatus) return;
    const ok = await confirm({
      title: 'Confirm Order Status Update',
      message: `Advance order #${order.orderNumber} to "${label}"?`,
      confirmLabel: 'Update Status',
    });
    if (!ok) return;
    setUpdatingStatus(true);
    try {
      const now = new Date();
      const updatedHistory = [
        ...(order.statusHistory || []),
        { id: `osh_${Date.now()}`, status: nextStatus, date: now, updatedBy: user?.uid || '' },
      ];
      await updateDocument('orders', order.id, {
        status: nextStatus,
        statusHistory: updatedHistory,
        updatedAt: now,
      });
      toast.success(`Status updated to ${label}`);
      setShowStatusModal(null);
      await loadOrdersData();
    } catch {
      toast.error('Failed to update order status');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleStatusChange = (order: Order) => {
    setSelectedOrder(order);
    setShowStatusModal(order);
  };

  const getStatusConfig = (status: string) => {
    return ORDER_STATUSES.find(s => s.value === status) || { value: status, label: status, color: 'badge-neutral' };
  };

  const getCurrentStatusIndex = (status: string) => {
    return STATUS_FLOW.indexOf(status as Order['status']);
  };

  const filteredOrders = orders.filter(order => {
    const customer = customers.find(c => c.id === order.customerId);
    const matchesSearch = order.orderNumber.toLowerCase().includes(searchQuery.toLowerCase()) ||
      customer?.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      customer?.mobile.includes(searchQuery);
    const matchesStatus = filterStatus === 'all' || order.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const dueSoonOrders = orders.filter(o => {
    if (nowMs === null) return false;
    const daysUntilDelivery = Math.ceil((new Date(o.expectedDeliveryDate).getTime() - nowMs) / (1000 * 60 * 60 * 24));
    return o.status !== 'delivered' && o.status !== 'cancelled' && daysUntilDelivery <= 7;
  });

  const overdueOrders = orders.filter(o => {
    if (nowMs === null) return false;
    const daysUntilDelivery = Math.ceil((new Date(o.expectedDeliveryDate).getTime() - nowMs) / (1000 * 60 * 60 * 24));
    return o.status !== 'delivered' && o.status !== 'cancelled' && daysUntilDelivery < 0;
  });

  const awaitingApprovalOrders = orders.filter(o => o.status === 'received' && !o.designApproval);

  const urgentOrdersList = [
    ...overdueOrders.map(o => ({ ...o, urgency: 'overdue' as const })),
    ...dueSoonOrders.filter(o => !overdueOrders.includes(o)).map(o => ({ ...o, urgency: 'soon' as const })),
    ...awaitingApprovalOrders.filter(o => !overdueOrders.includes(o) && !dueSoonOrders.includes(o)).map(o => ({ ...o, urgency: 'approval' as const })),
  ];

  const ordersPagination = usePagination(filteredOrders, 10);
  const urgentOrdersPagination = usePagination(urgentOrdersList, 10);
  const karigarsPagination = usePagination(karigars, 5);

  // Summary stats
  const stats = {
    totalOrders: orders.length,
    inProduction: orders.filter(o => o.status === 'in_production').length,
    readyForDelivery: orders.filter(o => o.status === 'ready_for_delivery').length,
    dueSoon: dueSoonOrders.length,
    overdue: overdueOrders.length,
    awaitingApproval: awaitingApprovalOrders.length,
    totalOrderValue: orders.reduce((sum, o) => sum + o.estimatedAmount, 0),
    totalAdvance: orders.reduce((sum, o) => sum + o.advancePaid + o.additionalPayments, 0),
    totalBalance: orders.reduce((sum, o) => sum + o.balanceAmount, 0),
  };

  return (
    <MainLayout pageLoading={loading} loadingLabel="Orders">
      <div className="space-y-6">
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-heading font-semibold text-[var(--color-charcoal)]">Customer Orders</h1>
            <p className="text-[var(--color-charcoal-light)] mt-1">Custom order management with status tracking and delivery scheduling</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const rows = filteredOrders.map((o) => {
                  const cust = customers.find((c) => c.id === o.customerId);
                  return {
                    'Order #': o.orderNumber,
                    Customer: cust?.name || o.customerId,
                    Mobile: cust?.mobile || '',
                    'Booking Date': formatDate(o.bookingDate),
                    'Expected Delivery': formatDate(o.expectedDeliveryDate),
                    'Estimated Amount': o.estimatedAmount,
                    'Advance Paid': o.advancePaid + o.additionalPayments,
                    Balance: o.balanceAmount,
                    Status: getStatusConfig(o.status).label,
                  };
                });
                const ok = await exportToExcel(
                  rows,
                  `orders-${new Date().toISOString().split('T')[0]}.xlsx`,
                  'Orders'
                );
                if (ok) toast.success('Orders exported to Excel!');
                else toast.error('No orders to export');
              }}
              className="btn-secondary"
            >
              <Download className="w-4 h-4" />
              Export Excel
            </button>
            <button onClick={handleNewOrder} className="btn-primary">
              <Plus className="w-4 h-4" />
              New Order
            </button>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="card p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">Total Orders</p>
                <p className="text-2xl font-bold text-[var(--color-charcoal)] mt-1">{stats.totalOrders}</p>
              </div>
              <div className="p-3 rounded-xl bg-[var(--color-champagne)]">
                <ClipboardList className="w-6 h-6 text-[var(--color-primary)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">In Production</p>
                <p className="text-2xl font-bold text-[var(--color-warning)] mt-1">{stats.inProduction}</p>
              </div>
              <div className="p-3 rounded-xl bg-amber-50">
                <Truck className="w-6 h-6 text-[var(--color-warning)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">Ready for Delivery</p>
                <p className="text-2xl font-bold text-[var(--color-success)] mt-1">{stats.readyForDelivery}</p>
              </div>
              <div className="p-3 rounded-xl bg-green-50">
                <CheckCircle className="w-6 h-6 text-[var(--color-success)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm text-[var(--color-charcoal-light)]">Due Soon / Overdue</p>
                <p className="text-2xl font-bold text-[var(--color-error)] mt-1">{stats.dueSoon + stats.overdue}</p>
                <p className="text-xs text-[var(--color-charcoal-light)]">{stats.overdue} overdue</p>
              </div>
              <div className="p-3 rounded-xl bg-red-50">
                <AlertTriangle className="w-6 h-6 text-[var(--color-error)]" />
              </div>
            </div>
          </div>
        </div>

        {/* Financial Summary */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="card p-4">
            <p className="text-sm text-[var(--color-charcoal-light)]">Total Order Value</p>
            <p className="text-xl font-bold text-[var(--color-charcoal)]">{formatCurrency(stats.totalOrderValue)}</p>
          </div>
          <div className="card p-4">
            <p className="text-sm text-[var(--color-charcoal-light)]">Advance Collected</p>
            <p className="text-xl font-bold text-[var(--color-success)]">{formatCurrency(stats.totalAdvance)}</p>
          </div>
          <div className="card p-4">
            <p className="text-sm text-[var(--color-charcoal-light)]">Balance Pending</p>
            <p className="text-xl font-bold text-[var(--color-warning)]">{formatCurrency(stats.totalBalance)}</p>
          </div>
        </div>

        {/* Tabs */}
        <div className="card">
          <div className="border-b border-[var(--color-border)]">
            <nav className="flex gap-1 px-4 overflow-x-auto overflow-y-hidden" role="tablist">
              {[
                { id: 'orders', label: 'All Orders', icon: ClipboardList },
                { id: 'due', label: 'Due Dates', icon: Calendar },
                { id: 'karigar', label: 'Karigar Work', icon: User },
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
            {/* Orders Tab */}
            {activeTab === 'orders' && (
              <div className="space-y-0">
                {/* Filters */}
                <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)] flex flex-col sm:flex-row gap-4">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-charcoal-light)]" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search by order #, customer..."
                      className="input pl-10"
                    />
                  </div>
                  <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value as typeof filterStatus)} className="input w-full sm:w-auto">
                    <option value="all">All Status</option>
                    <option value="received">Received</option>
                    <option value="design_confirmed">Design Confirmed</option>
                    <option value="advance_received">Advance Received</option>
                    <option value="in_production">In Production</option>
                    <option value="quality_check">Quality Check</option>
                    <option value="ready_for_delivery">Ready for Delivery</option>
                    <option value="delivered">Delivered</option>
                    <option value="cancelled">Cancelled</option>
                    <option value="on_hold">On Hold</option>
                  </select>
                </div>

                {/* Orders Table */}
                <div className="table-container max-h-[600px] overflow-y-auto">
                  <table className="table">
                    <thead className="sticky top-0 z-10">
                      <tr>
                        <th>Order #</th>
                        <th>Customer</th>
                        <th>Items</th>
                        <th className="text-right">Estimated</th>
                        <th className="text-right">Advance</th>
                        <th className="text-right">Balance</th>
                        <th>Status</th>
                        <th>Delivery Date</th>
                        <th>Karigar</th>
                        <th className="w-24">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ordersPagination.paginatedItems.map((order) => {
                        const customer = customers.find(c => c.id === order.customerId);
                        const karigar = karigars.find(k => k.id === order.karigarId);
                        const statusConfig = getStatusConfig(order.status);
                        return (
                          <tr key={order.id} className={(nowMs !== null && new Date(order.expectedDeliveryDate).getTime() < nowMs && order.status !== 'delivered') ? 'bg-red-50/30' : ''}>
                            <td className="font-mono font-medium">{order.orderNumber}</td>
                            <td>
                              <p className="font-medium">{customer?.name}</p>
                              <p className="text-sm text-[var(--color-charcoal-light)]">{customer?.mobile}</p>
                            </td>
                            <td>
                              <div className="space-y-1.5">
                                {order.items.map((item) => (
                                  <div key={item.id} className="flex items-center gap-2 text-sm">
                                    <ProductPhotoThumb
                                      image={getPrimaryProductImage(item)}
                                      alt={item.name || order.orderNumber}
                                      size="xs"
                                      showEmptyPlaceholder={false}
                                    />
                                    <div>
                                      <span className="font-medium">{item.name}</span>
                                      <span className="text-[var(--color-charcoal-light)] ml-2">{item.purity} • ~{formatNumber(item.estimatedWeight, 3)}g</span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </td>
                            <td className="text-right font-medium">{formatCurrency(order.estimatedAmount)}</td>
                            <td className="text-right text-[var(--color-success)]">{formatCurrency(order.advancePaid + order.additionalPayments)}</td>
                            <td className="text-right font-semibold text-[var(--color-warning)]">{formatCurrency(order.balanceAmount)}</td>
                            <td>
                              <span className={cn('badge', statusConfig.color)}>
                                {statusConfig.label}
                              </span>
                            </td>
                            <td>
                              <div>{formatDate(order.expectedDeliveryDate)}</div>
                              <div className="text-sm text-[var(--color-charcoal-light)]">
                                {(() => {
                                  const days = nowMs !== null ? Math.ceil((new Date(order.expectedDeliveryDate).getTime() - nowMs) / (1000 * 60 * 60 * 24)) : 0;
                                  if (days < 0) return `${Math.abs(days)} days overdue`;
                                  if (days === 0) return 'Due today';
                                  return `${days} days left`;
                                })()}
                              </div>
                            </td>
                            <td>{karigar?.name || 'Unassigned'}</td>
                            <td>
                              <div className="flex items-center gap-1">
                                <button onClick={() => setSelectedOrder(order)} className="btn-ghost p-1.5" aria-label="View details">
                                  <Eye className="w-4 h-4" />
                                </button>
                                <button onClick={() => handleEditOrder(order)} className="btn-ghost p-1.5" aria-label="Edit">
                                  <Edit className="w-4 h-4" />
                                </button>
                                <button onClick={() => handleStatusChange(order)} className="btn-ghost p-1.5 text-[var(--color-primary)] hover:bg-[var(--color-champagne)]" aria-label="Update status">
                                  <RotateCcw className="w-4 h-4" />
                                </button>
                                {order.status === 'ready_for_delivery' && (
                                  <button onClick={() => toast.success('Marked as delivered')} className="btn-ghost p-1.5 text-[var(--color-success)] hover:bg-green-50" aria-label="Mark delivered">
                                    <CheckCircle className="w-4 h-4" />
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
                    currentPage={ordersPagination.currentPage}
                    totalItems={ordersPagination.totalItems}
                    pageSize={ordersPagination.pageSize}
                    onPageChange={ordersPagination.setCurrentPage}
                    onPageSizeChange={ordersPagination.setPageSize}
                    itemLabel="orders"
                  />
                </div>

                {filteredOrders.length === 0 && (
                  <div className="text-center py-12">
                    <ClipboardList className="w-12 h-12 text-[var(--color-border)] mx-auto mb-4" />
                    <p className="text-[var(--color-charcoal-light)]">No orders found</p>
                  </div>
                )}
              </div>
            )}

            {/* Due Dates Tab */}
            {activeTab === 'due' && (
              <div className="space-y-0">
                {/* Alert Sections */}
                {overdueOrders.length > 0 && (
                  <div className="p-4 border-b border-[var(--color-border)] bg-red-50">
                    <h3 className="font-semibold text-[var(--color-error)] flex items-center gap-2">
                      <AlertTriangle className="w-5 h-5" />
                      Overdue Orders ({overdueOrders.length})
                    </h3>
                  </div>
                )}

                {dueSoonOrders.filter(o => !overdueOrders.includes(o)).length > 0 && (
                  <div className="p-4 border-b border-[var(--color-border)] bg-amber-50">
                    <h3 className="font-semibold text-[var(--color-warning)] flex items-center gap-2">
                      <Clock className="w-5 h-5" />
                      Due Within 7 Days ({dueSoonOrders.filter(o => !overdueOrders.includes(o)).length})
                    </h3>
                  </div>
                )}

                {awaitingApprovalOrders.length > 0 && (
                  <div className="p-4 border-b border-[var(--color-border)] bg-blue-50">
                    <h3 className="font-semibold text-[var(--color-info)] flex items-center gap-2">
                      <AlertTriangle className="w-5 h-5" />
                      Awaiting Design Approval ({awaitingApprovalOrders.length})
                    </h3>
                  </div>
                )}

                {/* Filters */}
                <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)] flex flex-col sm:flex-row gap-4">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-charcoal-light)]" />
                    <input type="search" placeholder="Search orders..." className="input pl-10" />
                  </div>
                </div>

                <div className="table-container">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Order #</th>
                        <th>Customer</th>
                        <th>Items</th>
                        <th>Status</th>
                        <th>Delivery Date</th>
                        <th className="w-24">Days</th>
                        <th className="w-32">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {urgentOrdersPagination.paginatedItems.map((order) => {
                        const customer = customers.find(c => c.id === order.customerId);
                        const days = nowMs !== null ? Math.ceil((new Date(order.expectedDeliveryDate).getTime() - nowMs) / (1000 * 60 * 60 * 24)) : 0;
                        return (
                          <tr key={order.id} className={order.urgency === 'overdue' ? 'bg-red-50/30' : order.urgency === 'soon' ? 'bg-amber-50/30' : ''}>
                            <td className="font-mono font-medium">{order.orderNumber}</td>
                            <td>{customer?.name}</td>
                            <td>
                              {order.items.slice(0, 2).map(item => (
                                <span key={item.id} className="block text-sm">{item.name}</span>
                              ))}
                              {order.items.length > 2 && <span className="text-xs text-[var(--color-charcoal-light)]">+{order.items.length - 2} more</span>}
                            </td>
                            <td><span className={cn('badge', getStatusConfig(order.status).color)}>{getStatusConfig(order.status).label}</span></td>
                            <td>{formatDate(order.expectedDeliveryDate)}</td>
                            <td>
                              {order.urgency === 'overdue' && <span className="text-[var(--color-error)] font-medium">{Math.abs(days)} days overdue</span>}
                              {order.urgency === 'soon' && <span className="text-[var(--color-warning)] font-medium">{days} days left</span>}
                              {order.urgency === 'approval' && <span className="text-[var(--color-info)] font-medium">Awaiting approval</span>}
                            </td>
                            <td>
                              <div className="flex flex-col gap-1">
                                <button onClick={() => setSelectedOrder(order)} className="btn-ghost p-1.5 text-sm">View</button>
                                {order.urgency === 'approval' && (
                                  <button className="btn-primary text-sm">
                                    <CheckCircle className="w-3 h-3 mr-1" />
                                    Approve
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
                    currentPage={urgentOrdersPagination.currentPage}
                    totalItems={urgentOrdersPagination.totalItems}
                    pageSize={urgentOrdersPagination.pageSize}
                    onPageChange={urgentOrdersPagination.setCurrentPage}
                    onPageSizeChange={urgentOrdersPagination.setPageSize}
                    itemLabel="orders"
                  />
                </div>
              </div>
            )}

            {/* Karigar Tab */}
            {activeTab === 'karigar' && (
              <div className="space-y-0">
                <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)]">
                  <h3 className="font-semibold text-[var(--color-charcoal)]">Orders by Karigar</h3>
                </div>

                <div className="p-4 space-y-6">
                  {karigarsPagination.paginatedItems.map(karigar => {
                    const karigarOrders = orders.filter(o => o.karigarId === karigar.id);
                    const inProduction = karigarOrders.filter(o => o.status === 'in_production' || o.status === 'quality_check').length;
                    const pending = karigarOrders.filter(o => o.status === 'received' || o.status === 'design_confirmed' || o.status === 'advance_received').length;
                    const completed = karigarOrders.filter(o => o.status === 'delivered').length;
                    return (
                      <div key={karigar.id} className="card">
                        <div className="card-header flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-[var(--color-champagne)] flex items-center justify-center">
                              <User className="w-5 h-5 text-[var(--color-primary)]" />
                            </div>
                            <div>
                              <h4 className="font-semibold text-[var(--color-charcoal)]">{karigar.name}</h4>
                              <p className="text-sm text-[var(--color-charcoal-light)]">{karigarOrders.length} assigned orders</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-4 text-sm">
                            <span className="text-[var(--color-warning)]">{inProduction} In Production</span>
                            <span className="text-[var(--color-info)]">{pending} Pending</span>
                            <span className="text-[var(--color-success)]">{completed} Delivered</span>
                          </div>
                        </div>
                        <div className="card-body p-0">
                          <div className="table-container">
                            <table className="table">
                              <thead>
                                <tr>
                                  <th>Order #</th>
                                  <th>Customer</th>
                                  <th>Items</th>
                                  <th>Status</th>
                                  <th>Delivery Date</th>
                                  <th className="w-24">Action</th>
                                </tr>
                              </thead>
                              <tbody>
                                {karigarOrders.map(order => {
                                  const customer = customers.find(c => c.id === order.customerId);
                                  return (
                                    <tr key={order.id}>
                                      <td className="font-mono font-medium">{order.orderNumber}</td>
                                      <td>{customer?.name}</td>
                                      <td>{order.items.map(i => i.name).join(', ')}</td>
                                      <td><span className={cn('badge', getStatusConfig(order.status).color)}>{getStatusConfig(order.status).label}</span></td>
                                      <td>{formatDate(order.expectedDeliveryDate)}</td>
                                      <td>
                                        <button onClick={() => setSelectedOrder(order)} className="btn-ghost p-1.5 text-sm">View</button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <Pagination
                  currentPage={karigarsPagination.currentPage}
                  totalItems={karigarsPagination.totalItems}
                  pageSize={karigarsPagination.pageSize}
                  onPageChange={karigarsPagination.setCurrentPage}
                  onPageSizeChange={karigarsPagination.setPageSize}
                  pageSizeOptions={[5, 10, 20]}
                  itemLabel="karigars"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Order Detail Modal */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-4xl w-full max-h-[90vh] overflow-y-auto">
            <div className="p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4">
                <div>
                  <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">{selectedOrder.orderNumber}</h2>
                  <p className="text-[var(--color-charcoal-light)]">Customer: {customers.find(c => c.id === selectedOrder.customerId)?.name}</p>
                </div>
                <button onClick={() => setSelectedOrder(null)} className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]">
                  <X className="w-6 h-6" />
                </button>
              </div>

              {/* Order Items */}
              <div>
                <h3 className="font-semibold text-[var(--color-charcoal)] mb-4">Order Items</h3>
                <div className="space-y-4">
                  {selectedOrder.items.map((item, index) => (
                    <div key={item.id} className="border border-[var(--color-border)] rounded-lg p-4">
                      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                        <div className="md:col-span-2">
                          <h4 className="font-medium text-[var(--color-charcoal)]">{item.name}</h4>
                          <p className="text-sm text-[var(--color-charcoal-light)]">Category: {item.category} • Purity: {item.purity}</p>
                          <p className="text-sm text-[var(--color-charcoal-light)]">Estimated Weight: {formatWeight(item.estimatedWeight)}</p>
                          {item.designNotes && <p className="text-sm text-[var(--color-charcoal-light)] mt-1">Design: {item.designNotes}</p>}
                        </div>
                        <div className="md:col-span-2 flex items-start gap-3">
                          {item.images.length > 0 ? (
                            <div className="flex flex-wrap gap-2">
                              {item.images.map((img, i) => (
                                <ProductPhotoThumb
                                  key={img.id || img.driveFileId || i}
                                  image={img}
                                  alt={`${item.name} (${i + 1})`}
                                  size="md"
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="w-12 h-12 rounded-lg border-2 border-dashed border-[var(--color-border)] flex items-center justify-center shrink-0">
                              <ImageIcon className="w-5 h-5 text-[var(--color-border)]" />
                            </div>
                          )}
                          <button
                            type="button"
                            className="btn-secondary text-xs px-3 py-2 shrink-0"
                            onClick={() => {
                              const ord = selectedOrder;
                              setSelectedOrder(null);
                              handleEditOrder(ord);
                            }}
                          >
                            <Upload className="w-3.5 h-3.5 mr-1" />
                            Manage Photos
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Financial Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="card p-4">
                  <p className="text-sm text-[var(--color-charcoal-light)]">Agreed Rate</p>
                  <p className="text-xl font-bold text-[var(--color-primary)]">{formatCurrency(selectedOrder.agreedRate)}/g</p>
                </div>
                <div className="card p-4">
                  <p className="text-sm text-[var(--color-charcoal-light)]">Making Charges</p>
                  {(() => {
                    const orderPricing = calculateOrderPricing({
                      items: selectedOrder.items,
                      agreedRate: selectedOrder.agreedRate,
                      makingCharges: selectedOrder.makingCharges,
                      makingType: selectedOrder.makingType,
                    });
                    const displayMaking = selectedOrder.makingAmount ?? orderPricing.makingAmount;
                    return (
                      <>
                        <p className="text-xl font-bold text-[var(--color-charcoal)]">{formatCurrency(displayMaking)}</p>
                        <p className="text-xs text-[var(--color-charcoal-light)] mt-0.5">
                          {selectedOrder.makingType === 'percentage'
                            ? `${selectedOrder.makingCharges || 0}% of metal value`
                            : selectedOrder.makingType === 'per_gram'
                            ? `${formatCurrency(selectedOrder.makingCharges || 0)}/g × ${formatWeight(orderPricing.totalWeight)}`
                            : 'Fixed'}
                        </p>
                      </>
                    );
                  })()}
                </div>
                <div className="card p-4">
                  <p className="text-sm text-[var(--color-charcoal-light)]">Estimated Amount</p>
                  <p className="text-xl font-bold text-[var(--color-charcoal)]">{formatCurrency(selectedOrder.estimatedAmount)}</p>
                </div>
                <div className="card p-4">
                  <p className="text-sm text-[var(--color-charcoal-light)]">Advance Paid</p>
                  <p className="text-xl font-bold text-[var(--color-success)]">{formatCurrency(selectedOrder.advancePaid + selectedOrder.additionalPayments)}</p>
                </div>
                <div className="card p-4 lg:col-span-2">
                  <p className="text-sm text-[var(--color-charcoal-light)]">Balance Amount</p>
                  <p className="text-xl font-bold text-[var(--color-warning)]">{formatCurrency(selectedOrder.balanceAmount)}</p>
                </div>
                <div className="card p-4 lg:col-span-2">
                  <p className="text-sm text-[var(--color-charcoal-light)]">Karigar</p>
                  <p className="text-xl font-bold text-[var(--color-charcoal)]">{karigars.find(k => k.id === selectedOrder.karigarId)?.name || 'Unassigned'}</p>
                </div>
              </div>

              {/* Status Timeline */}
              <div className="border-t border-[var(--color-border)] pt-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-semibold text-[var(--color-charcoal)]">Status Timeline</h3>
                  <button onClick={() => handleStatusChange(selectedOrder!)} className="btn-primary text-sm">
                    <RotateCcw className="w-4 h-4 mr-1" />
                    Update Status
                  </button>
                </div>
                <div className="relative pl-4 border-l-2 border-[var(--color-border)]">
                  {selectedOrder.statusHistory
                    .slice()
                    .reverse()
                    .map((history, index) => {
                      const statusConfig = getStatusConfig(history.status);
                      const isCurrent = history.status === selectedOrder.status;
                      return (
                        <div key={history.id} className="relative pb-6 last:pb-0">
                          <div className="absolute left-[-10px] top-0 w-4 h-4 rounded-full border-2 border-white"
                            style={{ backgroundColor: isCurrent ? 'var(--color-primary)' : 'var(--color-success)', borderColor: isCurrent ? 'var(--color-primary)' : 'var(--color-success)' }}
                          />
                          <div className="ml-4">
                            <div className="flex items-center gap-2">
                              <span className={cn('badge', isCurrent ? 'badge-primary' : statusConfig.color)}>{statusConfig.label}</span>
                              <span className="text-sm text-[var(--color-charcoal-light)]">{formatDateTime(history.date)}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  {/* Future statuses */}
                  {STATUS_FLOW
                    .filter(s => !selectedOrder.statusHistory.some(h => h.status === s))
                    .slice(0, 3)
                    .map((status, index) => {
                      const statusConfig = getStatusConfig(status);
                      return (
                        <div key={status} className="relative pb-6 last:pb-0 opacity-40">
                          <div className="absolute left-[-10px] top-0 w-4 h-4 rounded-full border-2 border-[var(--color-border)] bg-white" />
                          <div className="ml-4">
                            <span className={cn('badge', 'badge-neutral')}>{statusConfig.label}</span>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>

              {/* Notes */}
              {(selectedOrder.notes || selectedOrder.customerInstructions) && (
                <div className="border-t border-[var(--color-border)] pt-6 space-y-4">
                  {selectedOrder.customerInstructions && (
                    <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                      <h4 className="font-medium text-[var(--color-info)] mb-1">Customer Instructions</h4>
                      <p className="text-[var(--color-charcoal-light)]">{selectedOrder.customerInstructions}</p>
                    </div>
                  )}
                  {selectedOrder.notes && (
                    <div className="p-4 bg-[var(--color-ivory)] rounded-lg">
                      <h4 className="font-medium text-[var(--color-charcoal)] mb-1">Internal Notes</h4>
                      <p className="text-[var(--color-charcoal-light)]">{selectedOrder.notes}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Design Approval */}
              {!selectedOrder.designApproval && selectedOrder.status === 'received' && (
                <div className="border-t border-[var(--color-border)] pt-6">
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg">
                    <h4 className="font-medium text-[var(--color-warning)] mb-2 flex items-center gap-2">
                      <AlertTriangle className="w-5 h-5" />
                      Design Approval Pending
                    </h4>
                    <p className="text-[var(--color-charcoal-light)] mb-3">Customer needs to approve the design before production can begin.</p>
                    <button className="btn-primary">
                      <CheckCircle className="w-4 h-4 mr-1" />
                      Mark Design Approved
                    </button>
                  </div>
                </div>
              )}

              {/* Convert to Bill */}
              {['ready_for_delivery', 'delivered'].includes(selectedOrder.status) && selectedOrder.balanceAmount > 0 && (
                <div className="border-t border-[var(--color-border)] pt-6">
                  <button className="btn-primary">
                    <ArrowRight className="w-4 h-4 mr-1" />
                    Convert to GST Invoice
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Status Update Modal */}
      {showStatusModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
          <div className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-md w-full max-h-[90vh] overflow-y-auto">
            <div className="p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4">
                <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">Update Order Status</h2>
                <button disabled={updatingStatus} onClick={() => setShowStatusModal(null)} className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]">
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="space-y-3">
                {STATUS_FLOW.map((status, index) => {
                  const statusConfig = getStatusConfig(status);
                  const currentIndex = getCurrentStatusIndex(showStatusModal.status);
                  const isCurrent = index === currentIndex;
                  const isPast = index < currentIndex;
                  const isNext = index === currentIndex + 1;
                  const isFuture = index > currentIndex + 1;

                  return (
                    <button
                      key={status}
                      onClick={() => {
                        if (isNext) {
                          handleAdvanceStatus(showStatusModal, status, statusConfig.label);
                        } else if (isCurrent) {
                          setShowStatusModal(null);
                        }
                      }}
                      disabled={isPast || isFuture || updatingStatus}
                      className={cn(
                        'w-full text-left p-4 rounded-lg border-2 transition-all flex items-center gap-3',
                        isCurrent && 'border-[#EAB308] bg-[var(--color-sunshine-whisper)]',
                        isNext && 'border-[var(--color-success)] hover:bg-green-50',
                        isPast && 'border-[var(--color-border)] bg-[var(--color-cloud)]',
                        isFuture && 'border-[var(--color-border)] opacity-50 cursor-not-allowed'
                      )}
                    >
                      <div className={cn(
                        'w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0',
                        isCurrent && 'bg-[var(--color-sunshine)] text-[var(--color-graphite-deep)]',
                        isPast && 'bg-[var(--color-success)] text-white',
                        isNext && 'border-2 border-[var(--color-success)] text-[var(--color-success)] bg-white',
                        isFuture && 'border-2 border-[var(--color-border)] text-[var(--color-charcoal-light)] bg-white'
                      )}>
                        {updatingStatus && isNext ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : isPast ? (
                          <CheckCircle className="w-5 h-5" />
                        ) : isCurrent ? (
                          <RotateCcw className="w-5 h-5" />
                        ) : (
                          <ChevronRight className="w-5 h-5" />
                        )}
                      </div>
                      <div className="flex-1">
                        <p className="font-medium text-[var(--color-charcoal)]">{statusConfig.label}</p>
                        <p className="text-sm text-[var(--color-charcoal-light)]">
                          {isCurrent ? 'Current status' : isPast ? 'Completed' : isNext ? 'Click to update' : 'Future step'}
                        </p>
                      </div>
                      {isNext && <ArrowRight className="w-5 h-5 text-[var(--color-success)]" />}
                    </button>
                  );
                })}
              </div>

              <div className="pt-4 border-t border-[var(--color-border)]">
                <label className="flex items-start gap-2">
                  <input type="checkbox" className="w-4 h-4 mt-0.5 text-[var(--color-primary)] border-[var(--color-border)] rounded" />
                  <span className="text-sm text-[var(--color-charcoal)]">Send WhatsApp notification to customer</span>
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Order Modal */}
      {showOrderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <form onSubmit={orderHandleSubmit(onOrderSubmit)} className="p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4">
                <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                  {editingOrder ? 'Edit Order' : 'New Custom Order'}
                </h2>
                <button type="button" onClick={() => { resetModalPhotos([]); setShowOrderModal(false); setEditingOrder(null); }} className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]">
                  <X className="w-6 h-6" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Customer *</label>
                  <select {...orderRegister('customerId', { required: true })} className={cn('input', orderErrors.customerId && 'input-error')}>
                    <option value="">Select Customer</option>
                    {customers.map(c => <option key={c.id} value={c.id}>{c.name} ({c.mobile})</option>)}
                  </select>
                  {orderErrors.customerId && <p className="text-sm text-[var(--color-error)] mt-1">{String(orderErrors.customerId.message || 'Customer is required')}</p>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Booking Date *</label>
                    <input type="date" {...orderRegister('bookingDate', { required: true })} className="input" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Expected Delivery *</label>
                    <input type="date" {...orderRegister('expectedDeliveryDate', { required: true })} className="input" />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Branch</label>
                  <select {...orderRegister('branchId')} className="input">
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

                {/* Order Item Details */}
                <div className="border-t border-[var(--color-border)] pt-4 space-y-3">
                  <h3 className="font-semibold text-[var(--color-charcoal)]">Order Item Details</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Item Name</label>
                      <input {...orderRegister('items.0.name')} className="input" placeholder="e.g. Custom Gold Bridal Necklace" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Category</label>
                      <input {...orderRegister('items.0.category')} className="input" placeholder="e.g. Necklace, Ring" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Purity & Est. Weight (g)</label>
                      <div className="grid grid-cols-2 gap-2">
                        <input {...orderRegister('items.0.purity')} className="input" placeholder="22K" />
                        <input type="number" step="0.001" {...orderRegister('items.0.estimatedWeight', { valueAsNumber: true })} className="input" placeholder="0.000" />
                      </div>
                    </div>
                  </div>
                  <DrivePhotoPickerSection
                    title="Design / Reference Photo"
                    helperText="Take a photo with Camera or Upload from Device for design reference."
                    existingImages={modalExistingImages}
                    pendingPhotos={modalPendingPhotos}
                    onExistingImagesChange={setModalExistingImages}
                    onPendingPhotosChange={setModalPendingPhotos}
                    showPrimaryToggle={false}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Agreed Rate/g *</label>
                    <input type="number" step="0.01" min={0} {...orderRegister('agreedRate', { required: true })} className="input text-right tabular-nums" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Making Charges *</label>
                    <div className="flex gap-2">
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        {...orderRegister('makingCharges', { required: true })}
                        className="input flex-1 min-w-0 text-right tabular-nums"
                        placeholder="0.00"
                      />
                      <select
                        {...orderRegister('makingType')}
                        className="input w-28 shrink-0"
                      >
                        <option value="fixed">Fixed</option>
                        <option value="per_gram">₹/g</option>
                        <option value="percentage">%</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Live Order Calculation Summary */}
                <div className="p-3.5 rounded-lg bg-[var(--color-ivory)] border border-[var(--color-border)] space-y-1.5 text-sm">
                  <div className="flex justify-between text-xs text-[var(--color-charcoal-light)]">
                    <span>
                      Metal Value ({formatWeight(liveOrderPricing.totalWeight)} × {formatCurrency(Number(watchedAgreedRate) || 0)}/g)
                    </span>
                    <span className="font-medium text-[var(--color-charcoal)] tabular-nums">
                      {formatCurrency(liveOrderPricing.metalValue)}
                    </span>
                  </div>
                  <div className="flex justify-between text-xs text-[var(--color-charcoal-light)]">
                    <span>
                      Making Charges (
                      {liveOrderPricing.makingType === 'percentage'
                        ? `${liveOrderPricing.rawMaking}%`
                        : liveOrderPricing.makingType === 'per_gram'
                        ? `${formatCurrency(liveOrderPricing.rawMaking)}/g × ${formatWeight(liveOrderPricing.totalWeight)}`
                        : 'Fixed'}
                      )
                    </span>
                    <span className="font-medium text-[var(--color-charcoal)] tabular-nums">
                      +{formatCurrency(liveOrderPricing.makingAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-[var(--color-charcoal)] border-t border-[var(--color-border)] pt-1.5">
                    <span>Estimated Total</span>
                    <span className="text-[var(--color-primary)] tabular-nums">
                      {formatCurrency(liveOrderPricing.estimatedAmount)}
                    </span>
                  </div>
                  {liveOrderPricing.totalPaid > 0 && (
                    <div className="flex justify-between text-xs text-[var(--color-success)]">
                      <span>Advance + Additional Payments</span>
                      <span className="font-medium tabular-nums">-{formatCurrency(liveOrderPricing.totalPaid)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-[var(--color-charcoal-light)]">Estimated Balance</span>
                    <span className={cn('tabular-nums', liveOrderPricing.balanceAmount > 0 ? 'text-[var(--color-warning)]' : 'text-[var(--color-success)]')}>
                      {formatCurrency(liveOrderPricing.balanceAmount)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Advance Paid</label>
                    <input type="number" step="0.01" {...orderRegister('advancePaid')} className="input" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Additional Payments</label>
                    <input type="number" step="0.01" {...orderRegister('additionalPayments')} className="input" />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Karigar</label>
                  <select {...orderRegister('karigarId')} className="input">
                    <option value="">Unassigned</option>
                    {karigars.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Customer Instructions</label>
                  <textarea {...orderRegister('customerInstructions')} className="input" rows={2} placeholder="Design preferences, special requirements..." />
                </div>

                <div>
                  <label className="block text-sm font-medium text-[var(--color-charcoal)] mb-1">Internal Notes</label>
                  <textarea {...orderRegister('notes')} className="input" rows={2} placeholder="Internal notes for production team..." />
                </div>

                <div className="flex items-center gap-2">
                  <input type="checkbox" {...orderRegister('designApproval')} className="w-4 h-4 text-[var(--color-primary)] border-[var(--color-border)] rounded" />
                  <span className="text-sm text-[var(--color-charcoal)]">Design Approved by Customer</span>
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-[var(--color-border)] pt-4">
                <button type="button" disabled={saving} onClick={() => { resetModalPhotos([]); setShowOrderModal(false); setEditingOrder(null); }} className="btn-secondary">Cancel</button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {uploadingPhotoStep
                        ? 'Uploading photo...'
                        : editingOrder
                          ? 'Updating...'
                          : 'Creating...'}
                    </>
                  ) : (
                    `${editingOrder ? 'Update' : 'Create'} Order`
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Image Preview Modal */}
      {showImageModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4" onClick={() => setShowImageModal(null)}>
          <div className="relative max-w-4xl max-h-[90vh]">
            <button onClick={() => setShowImageModal(null)} className="absolute top-4 right-4 z-10 p-2 bg-white/20 rounded-full text-white hover:bg-white/30">
              <X className="w-6 h-6" />
            </button>
            <img src={showImageModal} alt="Order design" className="max-w-full max-h-[80vh] object-contain" />
          </div>
        </div>
      )}
    </MainLayout>
  );
}