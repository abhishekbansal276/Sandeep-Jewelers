// Repair Management Page - Customer Repair Jobs & Tracking
'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useForm } from 'react-hook-form';
import {
  Wrench,
  Plus,
  Search,
  User,
  UserPlus,
  Eye,
  Edit,
  Trash2,
  CheckCircle,
  Clock,
  PackageCheck,
  X,
  Loader2,
  IndianRupee,
  Download,
} from 'lucide-react';
import { formatCurrency, formatDate, formatWeight } from '@/utils/format';
import { exportToExcel } from '@/utils/export';
import { toast } from 'react-hot-toast';
import { cn } from '@/utils/cn';
import { Customer, Karigar, ProductImage, RepairJob } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useConfirm } from '@/context/ConfirmContext';
import { addDocument, deleteDocument, fetchCollection, updateDocument } from '@/lib/firestore-helpers';
import { Pagination, usePagination } from '@/components/ui/Pagination';
import { KarigarFormModal } from '@/components/karigars/KarigarFormModal';
import { ProductPhotoThumb } from '@/components/products/ProductPhoto';
import { DrivePhotoPickerSection } from '@/components/products/PhotoUploadControl';
import {
  PendingPhotoItem,
  getPrimaryProductImage,
  uploadPendingPhotosToDrive,
} from '@/lib/product-photo';

const CATEGORIES = ['Ring', 'Chain', 'Necklace', 'Earrings', 'Bracelet', 'Bangle', 'Pendant', 'Anklet', 'Coin', 'Other'];
const METALS = ['Gold', 'Silver', 'Platinum', 'Diamond', 'Other'];
const PURITIES = ['24K', '22K', '20K', '18K', '999', '950', '925', '916', '833', '750', '700'];

const REPAIR_STATUSES: { value: RepairJob['status']; label: string; badge: string }[] = [
  { value: 'received', label: 'Received', badge: 'badge-info' },
  { value: 'in_repair', label: 'In Repair', badge: 'badge-warning' },
  { value: 'ready', label: 'Ready', badge: 'badge-primary' },
  { value: 'delivered', label: 'Delivered', badge: 'badge-success' },
  { value: 'cancelled', label: 'Cancelled', badge: 'badge-error' },
];

interface RepairFormValues {
  ticketNumber: string;
  customerId: string;
  branchId: string;
  itemName: string;
  category: string;
  metal: RepairJob['metal'];
  purity: string;
  grossWeight: number;
  netWeight: number;
  issueDescription: string;
  karigarId: string;
  receivedDate: string;
  expectedDeliveryDate: string;
  estimatedCost: number;
  advancePaid: number;
  status: RepairJob['status'];
  notes: string;
}

interface NewCustomerFormValues {
  name: string;
  mobile: string;
  email: string;
  pan: string;
  gstin: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  notes: string;
}

export default function RepairPage() {
  const { dataReady, user, firebaseUser, branches, branchId } = useAuth();
  const { confirm } = useConfirm();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);

  const [repairs, setRepairs] = useState<RepairJob[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [karigars, setKarigars] = useState<Karigar[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | RepairJob['status']>('all');

  const [showRepairModal, setShowRepairModal] = useState(false);
  const [editingRepair, setEditingRepair] = useState<RepairJob | null>(null);
  const [selectedRepair, setSelectedRepair] = useState<RepairJob | null>(null);

  const [showCustomerPicker, setShowCustomerPicker] = useState(false);
  const [customerPickerQuery, setCustomerPickerQuery] = useState('');
  const [showNewCustomerModal, setShowNewCustomerModal] = useState(false);
  const [showKarigarModal, setShowKarigarModal] = useState(false);
  const [modalExistingImages, setModalExistingImages] = useState<ProductImage[]>([]);
  const [modalPendingPhotos, setModalPendingPhotos] = useState<PendingPhotoItem[]>([]);
  const [uploadingPhotoStep, setUploadingPhotoStep] = useState(false);

  const resetModalPhotos = (existing: ProductImage[] = []) => {
    setModalExistingImages(existing);
    setModalPendingPhotos((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      return [];
    });
  };

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<RepairFormValues>({
    defaultValues: {
      ticketNumber: '',
      customerId: '',
      branchId: 'branch_1',
      itemName: '',
      category: '',
      metal: 'gold',
      purity: '',
      grossWeight: 0,
      netWeight: 0,
      issueDescription: '',
      karigarId: '',
      receivedDate: '',
      expectedDeliveryDate: '',
      estimatedCost: 0,
      advancePaid: 0,
      status: 'received',
      notes: '',
    },
  });

  const {
    register: newCustRegister,
    handleSubmit: newCustHandleSubmit,
    reset: newCustReset,
    formState: { errors: newCustErrors },
  } = useForm<NewCustomerFormValues>({
    defaultValues: {
      name: '',
      mobile: '',
      email: '',
      pan: '',
      gstin: '',
      address: '',
      city: '',
      state: '',
      pincode: '',
      notes: '',
    },
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [repData, custData, karData] = await Promise.all([
        fetchCollection<RepairJob>('repairs'),
        fetchCollection<Customer>('customers'),
        fetchCollection<Karigar>('karigars'),
      ]);
      repData.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      custData.sort((a, b) => a.name.localeCompare(b.name));
      setRepairs(repData);
      setCustomers(custData);
      setKarigars(karData);
    } catch {
      toast.error('Failed to load repair records');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!dataReady) return;
    loadData();
  }, [dataReady]);

  const selectedCustomerId = watch('customerId');
  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || null,
    [customers, selectedCustomerId]
  );

  const repairKarigars = useMemo(() => {
    const filtered = karigars.filter(
      (k) =>
        (k.role || 'karigar') !== 'supplier' ||
        (editingRepair?.karigarId && k.id === editingRepair.karigarId)
    );
    return filtered.sort((a, b) => a.name.localeCompare(b.name));
  }, [karigars, editingRepair]);

  const estimatedCostVal = Number(watch('estimatedCost')) || 0;
  const advancePaidVal = Number(watch('advancePaid')) || 0;
  const liveBalance = Math.max(0, estimatedCostVal - advancePaidVal);

  const filteredRepairs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return repairs.filter((r) => {
      const matchesStatus = filterStatus === 'all' || r.status === filterStatus;
      const matchesSearch =
        !q ||
        r.ticketNumber.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.customerMobile.toLowerCase().includes(q) ||
        r.itemName.toLowerCase().includes(q) ||
        r.issueDescription.toLowerCase().includes(q);
      return matchesStatus && matchesSearch;
    });
  }, [repairs, searchQuery, filterStatus]);

  const repairsPagination = usePagination(filteredRepairs, 10);

  const filteredPickerCustomers = useMemo(() => {
    const q = customerPickerQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        (c.city || '').toLowerCase().includes(q)
    );
  }, [customers, customerPickerQuery]);

  const customerPickerPagination = usePagination(filteredPickerCustomers, 8);

  const stats = useMemo(() => {
    const active = repairs.filter((r) => r.status !== 'cancelled');
    return {
      total: repairs.length,
      received: repairs.filter((r) => r.status === 'received').length,
      inRepair: repairs.filter((r) => r.status === 'in_repair').length,
      ready: repairs.filter((r) => r.status === 'ready').length,
      pendingBalance: active
        .filter((r) => r.status !== 'delivered')
        .reduce((sum, r) => sum + (Number(r.balanceAmount) || 0), 0),
    };
  }, [repairs]);

  const generateNextTicketNumber = () => {
    const maxNum = repairs.reduce((max, r) => {
      const match = /^REP-(\d+)$/i.exec(r.ticketNumber || '');
      return match ? Math.max(max, parseInt(match[1], 10)) : max;
    }, 0);
    return `REP-${String(maxNum + 1).padStart(3, '0')}`;
  };

  const handleOpenNewRepair = () => {
    setEditingRepair(null);
    const today = new Date().toISOString().split('T')[0];
    const defaultDue = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const defaultBranch = branchId || branches[0]?.id || 'branch_1';
    reset({
      ticketNumber: generateNextTicketNumber(),
      customerId: '',
      branchId: defaultBranch,
      itemName: '',
      category: '',
      metal: 'gold',
      purity: '',
      grossWeight: 0,
      netWeight: 0,
      issueDescription: '',
      karigarId: '',
      receivedDate: today,
      expectedDeliveryDate: defaultDue,
      estimatedCost: 0,
      advancePaid: 0,
      status: 'received',
      notes: '',
    });
    resetModalPhotos([]);
    setShowRepairModal(true);
  };

  const handleOpenEditRepair = (repair: RepairJob) => {
    setEditingRepair(repair);
    reset({
      ticketNumber: repair.ticketNumber,
      customerId: repair.customerId,
      branchId: repair.branchId,
      itemName: repair.itemName,
      category: repair.category,
      metal: repair.metal,
      purity: repair.purity,
      grossWeight: repair.grossWeight,
      netWeight: repair.netWeight,
      issueDescription: repair.issueDescription,
      karigarId: repair.karigarId || '',
      receivedDate: new Date(repair.receivedDate).toISOString().split('T')[0],
      expectedDeliveryDate: new Date(repair.expectedDeliveryDate).toISOString().split('T')[0],
      estimatedCost: repair.estimatedCost,
      advancePaid: repair.advancePaid,
      status: repair.status,
      notes: repair.notes || '',
    });
    resetModalPhotos(repair.images || []);
    setShowRepairModal(true);
  };

  const handleOpenNewCustomerModal = () => {
    newCustReset({
      name: '',
      mobile: '',
      email: '',
      pan: '',
      gstin: '',
      address: '',
      city: '',
      state: '',
      pincode: '',
      notes: '',
    });
    setShowNewCustomerModal(true);
  };

  const onCreateCustomer = async (data: NewCustomerFormValues) => {
    if (savingCustomer) return;
    const cleanName = data.name.trim();
    const cleanMobile = data.mobile.trim();
    const existing = customers.find((c) => c.mobile.trim() === cleanMobile);
    if (existing) {
      const useExisting = await confirm({
        title: 'Customer Already Exists',
        message: `A customer "${existing.name}" already uses mobile ${cleanMobile}. Select "${existing.name}" for this repair item?`,
        confirmLabel: 'Select Existing Customer',
      });
      if (useExisting) {
        setValue('customerId', existing.id, { shouldValidate: true });
        setShowNewCustomerModal(false);
        toast.success(`Selected ${existing.name}`);
      }
      return;
    }

    const ok = await confirm({
      title: 'Confirm New Customer',
      message: `Create customer "${cleanName}" (${cleanMobile}) and assign to this repair item?`,
      confirmLabel: 'Create Customer',
    });
    if (!ok) return;

    setSavingCustomer(true);
    try {
      const now = new Date();
      const originBranch = branchId || branches[0]?.id || 'branch_1';
      const payload = {
        name: cleanName,
        mobile: cleanMobile,
        email: data.email.trim(),
        pan: data.pan.trim().toUpperCase(),
        gstin: data.gstin.trim().toUpperCase(),
        address: data.address.trim(),
        city: data.city.trim(),
        state: data.state.trim(),
        pincode: data.pincode.trim(),
        notes: data.notes.trim(),
        originatingBranchId: originBranch,
        createdAt: now,
        updatedAt: now,
        createdBy: user?.uid || '',
      };
      const newId = await addDocument('customers', payload);
      const createdCustomer: Customer = {
        id: newId,
        ...payload,
      };
      setCustomers((prev) => [...prev, createdCustomer].sort((a, b) => a.name.localeCompare(b.name)));
      setValue('customerId', newId, { shouldValidate: true });
      setShowNewCustomerModal(false);
      toast.success(`Customer "${cleanName}" added and selected!`);
    } catch {
      toast.error('Failed to add customer');
    } finally {
      setSavingCustomer(false);
    }
  };

  const onSubmitRepair = async (data: RepairFormValues) => {
    if (saving) return;
    const customer = customers.find((c) => c.id === data.customerId);
    if (!customer) {
      toast.error('Please select or add a customer');
      return;
    }

    const ok = await confirm({
      title: editingRepair ? 'Confirm Update Repair' : 'Confirm Add Repair Item',
      message: editingRepair
        ? `Save changes to repair "${data.itemName}" (${data.ticketNumber}) for ${customer.name}?`
        : `Log repair "${data.itemName}" (${data.ticketNumber}) for customer ${customer.name}?`,
      confirmLabel: editingRepair ? 'Update Repair' : 'Create Repair',
    });
    if (!ok) return;

    setSaving(true);
    try {
      const ticketNum = data.ticketNumber.trim() || generateNextTicketNumber();
      let combinedImages = [...modalExistingImages];
      if (modalPendingPhotos.length > 0) {
        setUploadingPhotoStep(true);
        try {
          combinedImages = await uploadPendingPhotosToDrive({
            firebaseUser,
            existingImages: modalExistingImages,
            pendingPhotos: modalPendingPhotos,
            code: ticketNum,
            filePrefix: 'REPAIR',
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

      const now = new Date();
      const karigar = karigars.find((k) => k.id === data.karigarId);
      const estimatedCost = Math.max(0, Number(data.estimatedCost) || 0);
      const advancePaid = Math.max(0, Number(data.advancePaid) || 0);
      const balanceAmount = Math.max(0, estimatedCost - advancePaid);

      const payload = {
        ticketNumber: ticketNum,
        customerId: customer.id,
        customerName: customer.name,
        customerMobile: customer.mobile,
        branchId: data.branchId || branchId || branches[0]?.id || 'branch_1',
        itemName: data.itemName.trim(),
        category: data.category,
        metal: data.metal,
        purity: data.purity,
        grossWeight: Math.max(0, Number(data.grossWeight) || 0),
        netWeight: Math.max(0, Number(data.netWeight) || 0),
        issueDescription: data.issueDescription.trim(),
        karigarId: data.karigarId || '',
        karigarName: karigar?.name || '',
        receivedDate: new Date(data.receivedDate),
        expectedDeliveryDate: new Date(data.expectedDeliveryDate),
        estimatedCost,
        advancePaid,
        balanceAmount,
        status: data.status,
        notes: data.notes.trim(),
        images: combinedImages,
        updatedAt: now,
      };

      if (editingRepair) {
        await updateDocument('repairs', editingRepair.id, payload);
        toast.success('Repair item updated!');
      } else {
        await addDocument('repairs', {
          ...payload,
          createdAt: now,
          createdBy: user?.uid || '',
        });
        toast.success('Repair item added!');
      }

      resetModalPhotos([]);
      setShowRepairModal(false);
      setEditingRepair(null);
      await loadData();
    } catch {
      toast.error('Failed to save repair item');
    } finally {
      setUploadingPhotoStep(false);
      setSaving(false);
    }
  };

  const handleQuickStatusChange = async (repair: RepairJob, nextStatus: RepairJob['status']) => {
    if (updatingStatusId || repair.status === nextStatus) return;
    const statusLabel = REPAIR_STATUSES.find((s) => s.value === nextStatus)?.label || nextStatus;
    const ok = await confirm({
      title: 'Update Repair Status',
      message: `Change status of "${repair.itemName}" (${repair.ticketNumber}) to ${statusLabel}?`,
      confirmLabel: 'Update Status',
    });
    if (!ok) return;

    setUpdatingStatusId(repair.id);
    try {
      const now = new Date();
      await updateDocument('repairs', repair.id, {
        status: nextStatus,
        updatedAt: now,
      });
      toast.success(`Marked as ${statusLabel}`);
      if (selectedRepair?.id === repair.id) {
        setSelectedRepair({ ...repair, status: nextStatus, updatedAt: now });
      }
      await loadData();
    } catch {
      toast.error('Failed to update status');
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleDeleteRepair = async (repair: RepairJob) => {
    if (deletingId) return;
    const ok = await confirm({
      title: 'Delete Repair Record',
      message: `Delete repair "${repair.itemName}" (${repair.ticketNumber}) for ${repair.customerName}? This cannot be undone.`,
      confirmLabel: 'Delete',
      variant: 'danger',
    });
    if (!ok) return;

    setDeletingId(repair.id);
    try {
      await deleteDocument('repairs', repair.id);
      toast.success('Repair record deleted');
      if (selectedRepair?.id === repair.id) setSelectedRepair(null);
      await loadData();
    } catch {
      toast.error('Failed to delete repair record');
    } finally {
      setDeletingId(null);
    }
  };

  const getStatusMeta = (status: RepairJob['status']) =>
    REPAIR_STATUSES.find((s) => s.value === status) || REPAIR_STATUSES[0];

  return (
    <MainLayout pageLoading={loading} loadingLabel="Repair">
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-3xl font-heading font-semibold text-[var(--color-charcoal)]">
              Repair
            </h1>
            <p className="text-[var(--color-charcoal-light)] mt-1">
              Log customer jewellery repairs, assign karigars, and track delivery status
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-auto">
            <button
              type="button"
              onClick={async () => {
                const rows = filteredRepairs.map((r) => ({
                  'Ticket #': r.ticketNumber,
                  Customer: r.customerName,
                  Mobile: r.customerMobile,
                  Item: r.itemName,
                  Category: r.category,
                  Metal: r.metal.toUpperCase(),
                  Purity: r.purity,
                  'Gross Wt (g)': r.grossWeight,
                  'Net Wt (g)': r.netWeight,
                  Issue: r.issueDescription,
                  Karigar: r.karigarName || 'Unassigned',
                  'Received Date': formatDate(r.receivedDate),
                  'Expected Delivery': formatDate(r.expectedDeliveryDate),
                  'Estimated Charge': r.estimatedCost,
                  'Advance Paid': r.advancePaid,
                  Balance: r.balanceAmount,
                  Status: getStatusMeta(r.status).label,
                }));
                const ok = await exportToExcel(
                  rows,
                  `repairs-${new Date().toISOString().split('T')[0]}.xlsx`,
                  'Repairs'
                );
                if (ok) toast.success('Repairs exported to Excel!');
                else toast.error('No repair records to export');
              }}
              className="btn-secondary"
            >
              <Download className="w-4 h-4" />
              Export Excel
            </button>
            <button type="button" onClick={handleOpenNewRepair} className="btn-primary">
              <Plus className="w-4 h-4" />
              Add Repair Item
            </button>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 gap-4">
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Total Repairs</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-charcoal)] mt-1 tabular-nums whitespace-nowrap">
                  {stats.total}
                </p>
              </div>
              <div className="p-2.5 bg-[var(--color-champagne)] rounded-xl shrink-0">
                <Wrench className="w-5 h-5 text-[var(--color-antique-gold)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Received</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-info)] mt-1 tabular-nums whitespace-nowrap">
                  {stats.received}
                </p>
              </div>
              <div className="p-2.5 bg-blue-50 rounded-xl shrink-0">
                <Clock className="w-5 h-5 text-[var(--color-info)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">In Repair</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-warning)] mt-1 tabular-nums whitespace-nowrap">
                  {stats.inRepair}
                </p>
              </div>
              <div className="p-2.5 bg-amber-50 rounded-xl shrink-0">
                <Wrench className="w-5 h-5 text-[var(--color-warning)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Ready for Pickup</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-success)] mt-1 tabular-nums whitespace-nowrap">
                  {stats.ready}
                </p>
              </div>
              <div className="p-2.5 bg-green-50 rounded-xl shrink-0">
                <PackageCheck className="w-5 h-5 text-[var(--color-success)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Pending Balance</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-charcoal)] mt-1 tabular-nums whitespace-nowrap">
                  {formatCurrency(stats.pendingBalance)}
                </p>
              </div>
              <div className="p-2.5 bg-[var(--color-champagne)] rounded-xl shrink-0">
                <IndianRupee className="w-5 h-5 text-[var(--color-antique-gold)]" />
              </div>
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="card p-4">
          <div className="flex flex-col md:flex-row md:items-center gap-3">
            <div className="flex-1 relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-charcoal-light)] pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  repairsPagination.setCurrentPage(1);
                }}
                placeholder="Search by ticket #, customer name, mobile, item, or issue..."
                className="input pl-10"
              />
            </div>
            <select
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value as 'all' | RepairJob['status']);
                repairsPagination.setCurrentPage(1);
              }}
              className="input w-full md:w-52 shrink-0"
            >
              <option value="all">All Statuses</option>
              {REPAIR_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Repairs Table */}
        <div className="card p-0 overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-[var(--color-charcoal-light)] flex items-center justify-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--color-antique-gold)]" />
              Loading repair records...
            </div>
          ) : filteredRepairs.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Wrench className="w-10 h-10 mx-auto text-[var(--color-antique-gold)] opacity-70" />
              <p className="text-[var(--color-charcoal)] font-medium">No repair items found</p>
              <p className="text-sm text-[var(--color-charcoal-light)]">
                Add a customer jewellery repair item to track karigar progress and delivery.
              </p>
              <button type="button" onClick={handleOpenNewRepair} className="btn-primary inline-flex">
                <Plus className="w-4 h-4" />
                Add Repair Item
              </button>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="table">
                  <thead>
                    <tr>
                      <th className="w-16">Photo</th>
                      <th>Ticket #</th>
                      <th>Customer</th>
                      <th>Item & Weight</th>
                      <th>Repair Work / Karigar</th>
                      <th>Due Date</th>
                      <th className="text-right">Charges / Bal.</th>
                      <th>Status</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {repairsPagination.paginatedItems.map((repair) => {
                      const statusMeta = getStatusMeta(repair.status);
                      return (
                        <tr key={repair.id}>
                          <td>
                            <ProductPhotoThumb
                              image={getPrimaryProductImage(repair)}
                              alt={`${repair.ticketNumber} - ${repair.itemName}`}
                              size="sm"
                            />
                          </td>
                          <td>
                            <span className="font-mono font-semibold text-sm text-[var(--color-antique-gold)]">
                              {repair.ticketNumber}
                            </span>
                            <div className="text-xs text-[var(--color-charcoal-light)]">
                              {formatDate(repair.receivedDate)}
                            </div>
                          </td>
                          <td>
                            <div className="font-medium text-[var(--color-charcoal)]">
                              {repair.customerName}
                            </div>
                            <div className="text-xs text-[var(--color-charcoal-light)]">
                              {repair.customerMobile}
                            </div>
                          </td>
                          <td>
                            <div className="font-medium text-[var(--color-charcoal)]">{repair.itemName}</div>
                            <div className="text-xs text-[var(--color-charcoal-light)]">
                              {repair.category} • <span className="capitalize">{repair.metal}</span> {repair.purity} • Net{' '}
                              {formatWeight(repair.netWeight)}
                            </div>
                          </td>
                          <td>
                            <div className="text-sm text-[var(--color-charcoal)] max-w-[220px] truncate" title={repair.issueDescription}>
                              {repair.issueDescription}
                            </div>
                            <div className="text-xs text-[var(--color-charcoal-light)]">
                              {repair.karigarName ? `Karigar: ${repair.karigarName}` : 'Unassigned'}
                            </div>
                          </td>
                          <td>
                            <span className="text-sm text-[var(--color-charcoal)]">
                              {formatDate(repair.expectedDeliveryDate)}
                            </span>
                          </td>
                          <td className="text-right">
                            <div className="text-sm font-medium text-[var(--color-charcoal)]">
                              {formatCurrency(repair.estimatedCost)}
                            </div>
                            <div className="text-xs text-[var(--color-charcoal-light)]">
                              Bal: {formatCurrency(repair.balanceAmount)}
                            </div>
                          </td>
                          <td>
                            <span className={cn('badge', statusMeta.badge)}>{statusMeta.label}</span>
                          </td>
                          <td>
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setSelectedRepair(repair)}
                                className="p-1.5 rounded hover:bg-[var(--color-warm-gray)] text-[var(--color-charcoal-light)] hover:text-[var(--color-charcoal)]"
                                title="View Details"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenEditRepair(repair)}
                                className="p-1.5 rounded hover:bg-[var(--color-warm-gray)] text-[var(--color-charcoal-light)] hover:text-[var(--color-antique-gold)]"
                                title="Edit"
                              >
                                <Edit className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === repair.id}
                                onClick={() => handleDeleteRepair(repair)}
                                className="p-1.5 rounded hover:bg-[var(--color-error-bg)] text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]"
                                title="Delete"
                              >
                                {deletingId === repair.id ? (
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
              <div className="p-4 border-t border-[var(--color-border)]">
                <Pagination
                  currentPage={repairsPagination.currentPage}
                  totalItems={repairsPagination.totalItems}
                  pageSize={repairsPagination.pageSize}
                  onPageChange={repairsPagination.setCurrentPage}
                  onPageSizeChange={repairsPagination.setPageSize}
                  itemLabel="repairs"
                />
              </div>
            </>
          )}
        </div>
      </div>

      {/* Add / Edit Repair Modal */}
      {showRepairModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <form onSubmit={handleSubmit(onSubmitRepair)} className="p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4">
                <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                  {editingRepair ? 'Edit Repair Item' : 'New Repair Item'}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    resetModalPhotos([]);
                    setShowRepairModal(false);
                    setEditingRepair(null);
                  }}
                  className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              {/* Customer Selection Section */}
              <div className="p-4 rounded-lg bg-[var(--color-ivory)] border border-[var(--color-border)] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="label mb-0 flex items-center gap-1.5">
                    <User className="w-4 h-4 text-[var(--color-antique-gold)]" />
                    Customer *
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerPickerQuery('');
                        customerPickerPagination.setCurrentPage(1);
                        setShowCustomerPicker(true);
                      }}
                      className="btn-secondary text-xs px-3 py-1.5 flex items-center gap-1.5"
                    >
                      <Search className="w-3.5 h-3.5" />
                      Find Customer
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenNewCustomerModal}
                      className="btn-primary text-xs px-3 py-1.5 flex items-center gap-1.5"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      New Customer
                    </button>
                  </div>
                </div>

                <select
                  {...register('customerId', { required: 'Please select or add a customer' })}
                  className={cn('input bg-white', errors.customerId && 'input-error')}
                >
                  <option value="">Select existing customer or click New Customer...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.mobile})
                    </option>
                  ))}
                </select>
                {errors.customerId && (
                  <p className="text-xs text-[var(--color-error)]">{errors.customerId.message}</p>
                )}
                {selectedCustomer && (
                  <p className="text-xs text-[var(--color-charcoal-light)]">
                    Selected: <strong className="text-[var(--color-charcoal)]">{selectedCustomer.name}</strong> •{' '}
                    {selectedCustomer.mobile}
                    {selectedCustomer.address ? ` • ${selectedCustomer.address}` : ''}
                  </p>
                )}
              </div>

              {/* Item & Repair Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label">Repair Ticket #</label>
                  <input {...register('ticketNumber')} className="input font-mono" placeholder="REP-001" />
                </div>
                <div>
                  <label className="label">Branch</label>
                  <select {...register('branchId')} className="input">
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="label">Item Name *</label>
                  <input
                    {...register('itemName', { required: 'Item name is required' })}
                    className={cn('input', errors.itemName && 'input-error')}
                    placeholder="e.g. Gold Necklace 22K - Broken Clasp"
                  />
                  {errors.itemName && (
                    <p className="text-xs text-[var(--color-error)] mt-1">{errors.itemName.message}</p>
                  )}
                </div>

                <div>
                  <label className="label">Category *</label>
                  <select
                    {...register('category', { required: 'Category is required' })}
                    className={cn('input', errors.category && 'input-error')}
                  >
                    <option value="">Select</option>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Metal *</label>
                  <select {...register('metal', { required: true })} className="input">
                    {METALS.map((m) => (
                      <option key={m} value={m.toLowerCase()}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="label">Purity *</label>
                  <select
                    {...register('purity', { required: 'Purity is required' })}
                    className={cn('input', errors.purity && 'input-error')}
                  >
                    <option value="">Select</option>
                    {PURITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Status</label>
                  <select {...register('status')} className="input">
                    {REPAIR_STATUSES.map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="label">Gross Weight (g)</label>
                  <input
                    type="number"
                    step="0.001"
                    {...register('grossWeight', { valueAsNumber: true })}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">Net Weight (g)</label>
                  <input
                    type="number"
                    step="0.001"
                    {...register('netWeight', { valueAsNumber: true })}
                    className="input"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="label">Issue / Repair Work Required *</label>
                  <textarea
                    rows={2}
                    {...register('issueDescription', { required: 'Please describe the repair work needed' })}
                    className={cn('input', errors.issueDescription && 'input-error')}
                    placeholder="e.g. Soldering broken chain link, rhodium polish, stone tightening..."
                  />
                  {errors.issueDescription && (
                    <p className="text-xs text-[var(--color-error)] mt-1">{errors.issueDescription.message}</p>
                  )}
                </div>

                <div>
                  <label className="label">Assigned Karigar (Optional)</label>
                  <div className="flex items-center gap-2">
                    <select {...register('karigarId')} className="input flex-1">
                      <option value="">Select Karigar</option>
                      {repairKarigars.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.name}
                          {k.contact ? ` (${k.contact})` : ''}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setShowKarigarModal(true)}
                      className="btn-secondary shrink-0 px-3"
                      title="Quick Add Karigar"
                    >
                      <Plus className="w-4 h-4" />
                      Add
                    </button>
                  </div>
                  {repairKarigars.length === 0 && (
                    <p className="text-xs text-[var(--color-charcoal-light)] mt-1">
                      No karigars found. Click &ldquo;+ Add&rdquo; or add one in Karigars &amp; Suppliers.
                    </p>
                  )}
                </div>
                <div>
                  <label className="label">Received Date</label>
                  <input type="date" {...register('receivedDate')} className="input" />
                </div>

                <div>
                  <label className="label">Expected Delivery Date *</label>
                  <input
                    type="date"
                    {...register('expectedDeliveryDate', { required: 'Expected delivery date is required' })}
                    className={cn('input', errors.expectedDeliveryDate && 'input-error')}
                  />
                </div>
                <div>
                  <label className="label">Estimated Repair Charge (₹)</label>
                  <input
                    type="number"
                    step="1"
                    {...register('estimatedCost', { valueAsNumber: true })}
                    className="input"
                  />
                </div>

                <div>
                  <label className="label">Advance Paid (₹)</label>
                  <input
                    type="number"
                    step="1"
                    {...register('advancePaid', { valueAsNumber: true })}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">Balance Due (₹)</label>
                  <input
                    type="text"
                    value={formatCurrency(liveBalance)}
                    readOnly
                    className="input bg-[var(--color-ivory)] font-semibold"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="label">Notes</label>
                  <input {...register('notes')} className="input" placeholder="Additional customer instructions..." />
                </div>

                <div className="sm:col-span-2">
                  <DrivePhotoPickerSection
                    title="Repair Item Photo"
                    helperText="Take a photo with Camera or Upload from Device to record item condition before repair."
                    existingImages={modalExistingImages}
                    pendingPhotos={modalPendingPhotos}
                    onExistingImagesChange={setModalExistingImages}
                    onPendingPhotosChange={setModalPendingPhotos}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-[var(--color-border)] pt-4">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    resetModalPhotos([]);
                    setShowRepairModal(false);
                    setEditingRepair(null);
                  }}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="btn-primary">
                  {saving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      {uploadingPhotoStep
                        ? 'Uploading photo...'
                        : editingRepair
                          ? 'Updating...'
                          : 'Creating...'}
                    </>
                  ) : editingRepair ? (
                    'Update Repair'
                  ) : (
                    'Add Repair Item'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Existing Customer Picker Modal */}
      {showCustomerPicker && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-xl w-full p-6 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <h3 className="text-lg font-heading font-semibold text-[var(--color-charcoal)]">
                Select Existing Customer
              </h3>
              <button
                type="button"
                onClick={() => setShowCustomerPicker(false)}
                className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-charcoal-light)] pointer-events-none" />
                <input
                  type="text"
                  value={customerPickerQuery}
                  onChange={(e) => {
                    setCustomerPickerQuery(e.target.value);
                    customerPickerPagination.setCurrentPage(1);
                  }}
                  placeholder="Search by customer name or mobile..."
                  className="input pl-10"
                  autoFocus
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowCustomerPicker(false);
                  handleOpenNewCustomerModal();
                }}
                className="btn-primary text-xs px-3 shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                New Customer
              </button>
            </div>

            <div className="overflow-y-auto divide-y divide-[var(--color-border)] flex-1 min-h-0">
              {customerPickerPagination.paginatedItems.length === 0 ? (
                <p className="py-8 text-center text-sm text-[var(--color-charcoal-light)]">
                  No customers match your search.
                </p>
              ) : (
                customerPickerPagination.paginatedItems.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setValue('customerId', c.id, { shouldValidate: true });
                      setShowCustomerPicker(false);
                      toast.success(`Selected ${c.name}`);
                    }}
                    className="w-full py-3 px-2 text-left hover:bg-[var(--color-ivory)] rounded flex items-center justify-between transition-colors"
                  >
                    <div>
                      <p className="font-medium text-sm text-[var(--color-charcoal)]">{c.name}</p>
                      <p className="text-xs text-[var(--color-charcoal-light)]">
                        {c.mobile}
                        {c.city ? ` • ${c.city}` : ''}
                      </p>
                    </div>
                    <span className="text-xs font-medium text-[var(--color-antique-gold)]">Select</span>
                  </button>
                ))
              )}
            </div>

            <Pagination
              currentPage={customerPickerPagination.currentPage}
              totalItems={customerPickerPagination.totalItems}
              pageSize={customerPickerPagination.pageSize}
              onPageChange={customerPickerPagination.setCurrentPage}
              onPageSizeChange={customerPickerPagination.setPageSize}
              itemLabel="customers"
              compact
            />
          </div>
        </div>
      )}

      {/* New Customer Modal */}
      {showNewCustomerModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-2xl w-full max-h-[90vh] overflow-y-auto">
            <form onSubmit={newCustHandleSubmit(onCreateCustomer)} className="p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
                <h3 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                  New Customer
                </h3>
                <button
                  type="button"
                  onClick={() => setShowNewCustomerModal(false)}
                  className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label">Full Name *</label>
                  <input
                    {...newCustRegister('name', { required: 'Customer name is required' })}
                    className={cn('input', newCustErrors.name && 'input-error')}
                    placeholder="Enter customer full name"
                  />
                  {newCustErrors.name && (
                    <p className="text-xs text-[var(--color-error)] mt-1">{newCustErrors.name.message}</p>
                  )}
                </div>
                <div>
                  <label className="label">Mobile Number *</label>
                  <input
                    {...newCustRegister('mobile', {
                      required: 'Mobile number is required',
                      minLength: { value: 10, message: 'Enter a valid mobile number' },
                    })}
                    className={cn('input', newCustErrors.mobile && 'input-error')}
                    placeholder="9876543210"
                  />
                  {newCustErrors.mobile && (
                    <p className="text-xs text-[var(--color-error)] mt-1">{newCustErrors.mobile.message}</p>
                  )}
                </div>
                <div>
                  <label className="label">Email</label>
                  <input type="email" {...newCustRegister('email')} className="input" placeholder="customer@example.com" />
                </div>
                <div>
                  <label className="label">PAN</label>
                  <input {...newCustRegister('pan')} className="input uppercase" placeholder="ABCDE1234F" />
                </div>
                <div className="sm:col-span-2">
                  <label className="label">Address</label>
                  <input {...newCustRegister('address')} className="input" placeholder="Street, area..." />
                </div>
                <div>
                  <label className="label">City</label>
                  <input {...newCustRegister('city')} className="input" placeholder="Mumbai" />
                </div>
                <div>
                  <label className="label">State</label>
                  <input {...newCustRegister('state')} className="input" placeholder="Maharashtra" />
                </div>
                <div>
                  <label className="label">Pincode</label>
                  <input {...newCustRegister('pincode')} className="input" placeholder="400002" />
                </div>
                <div>
                  <label className="label">GSTIN</label>
                  <input {...newCustRegister('gstin')} className="input uppercase" placeholder="27ABCDE1234F1Z5" />
                </div>
                <div className="sm:col-span-2">
                  <label className="label">Notes</label>
                  <input {...newCustRegister('notes')} className="input" placeholder="Preferences or notes..." />
                </div>
              </div>

              <div className="flex justify-end gap-3 border-t border-[var(--color-border)] pt-4">
                <button
                  type="button"
                  disabled={savingCustomer}
                  onClick={() => setShowNewCustomerModal(false)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button type="submit" disabled={savingCustomer} className="btn-primary">
                  {savingCustomer ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    'Create & Select Customer'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Repair Details Modal */}
      {selectedRepair && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-2xl w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-[var(--color-border)] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-semibold text-sm text-[var(--color-antique-gold)]">
                    {selectedRepair.ticketNumber}
                  </span>
                  <span className={cn('badge', getStatusMeta(selectedRepair.status).badge)}>
                    {getStatusMeta(selectedRepair.status).label}
                  </span>
                </div>
                <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)] mt-1">
                  {selectedRepair.itemName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedRepair(null)}
                className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div className="p-3 rounded-lg bg-[var(--color-ivory)]">
                <p className="text-xs text-[var(--color-charcoal-light)]">Customer</p>
                <p className="font-medium text-[var(--color-charcoal)] mt-0.5">{selectedRepair.customerName}</p>
                <p className="text-xs text-[var(--color-charcoal-light)]">{selectedRepair.customerMobile}</p>
              </div>
              <div className="p-3 rounded-lg bg-[var(--color-ivory)]">
                <p className="text-xs text-[var(--color-charcoal-light)]">Item Specs</p>
                <p className="font-medium text-[var(--color-charcoal)] mt-0.5">
                  {selectedRepair.category} • <span className="capitalize">{selectedRepair.metal}</span>{' '}
                  {selectedRepair.purity}
                </p>
                <p className="text-xs text-[var(--color-charcoal-light)]">
                  Gross {formatWeight(selectedRepair.grossWeight)} • Net {formatWeight(selectedRepair.netWeight)}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[var(--color-ivory)] sm:col-span-2">
                <p className="text-xs text-[var(--color-charcoal-light)]">Repair Work Required</p>
                <p className="text-[var(--color-charcoal)] mt-0.5">{selectedRepair.issueDescription}</p>
                {selectedRepair.notes && (
                  <p className="text-xs text-[var(--color-charcoal-light)] mt-1">Notes: {selectedRepair.notes}</p>
                )}
              </div>
              <div className="p-3 rounded-lg bg-[var(--color-ivory)]">
                <p className="text-xs text-[var(--color-charcoal-light)]">Schedule & Karigar</p>
                <p className="text-[var(--color-charcoal)] mt-0.5">
                  Due: <strong>{formatDate(selectedRepair.expectedDeliveryDate)}</strong>
                </p>
                <p className="text-xs text-[var(--color-charcoal-light)]">
                  Karigar: {selectedRepair.karigarName || 'Unassigned'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-[var(--color-ivory)]">
                <p className="text-xs text-[var(--color-charcoal-light)]">Charges</p>
                <p className="text-[var(--color-charcoal)] mt-0.5">
                  Estimated: <strong>{formatCurrency(selectedRepair.estimatedCost)}</strong>
                </p>
                <p className="text-xs text-[var(--color-charcoal-light)]">
                  Advance: {formatCurrency(selectedRepair.advancePaid)} • Balance:{' '}
                  <strong>{formatCurrency(selectedRepair.balanceAmount)}</strong>
                </p>
              </div>
            </div>

            <div className="border-t border-[var(--color-border)] pt-4 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-charcoal-light)]">
                  Repair Item Photos
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedRepair;
                    setSelectedRepair(null);
                    handleOpenEditRepair(target);
                  }}
                  className="text-xs font-medium text-[var(--color-antique-gold)] hover:underline"
                >
                  + Add / Manage Photos
                </button>
              </div>
              {selectedRepair.images && selectedRepair.images.length > 0 ? (
                <div className="flex flex-wrap gap-3">
                  {selectedRepair.images.map((img, i) => (
                    <div key={img.id || img.driveFileId || i}>
                      <ProductPhotoThumb
                        image={img}
                        alt={`${selectedRepair.ticketNumber} - ${selectedRepair.itemName} (${i + 1})`}
                        size="lg"
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--color-charcoal-light)]">
                  No repair photo uploaded for this item.
                </p>
              )}
            </div>

            <div className="border-t border-[var(--color-border)] pt-4 space-y-2">
              <p className="text-xs font-medium text-[var(--color-charcoal-light)]">Update Status</p>
              <div className="flex flex-wrap gap-2">
                {REPAIR_STATUSES.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    disabled={updatingStatusId === selectedRepair.id || selectedRepair.status === s.value}
                    onClick={() => handleQuickStatusChange(selectedRepair, s.value)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors flex items-center gap-1',
                      selectedRepair.status === s.value
                        ? 'bg-[var(--color-sunshine)] text-[var(--color-graphite-deep)] border-[#EAB308] font-semibold'
                        : 'bg-white text-[var(--color-charcoal)] border-[var(--color-border)] hover:bg-[var(--color-cloud)]'
                    )}
                  >
                    {selectedRepair.status === s.value && <CheckCircle className="w-3.5 h-3.5" />}
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
      <KarigarFormModal
        isOpen={showKarigarModal}
        editingKarigar={null}
        onClose={() => setShowKarigarModal(false)}
        onSaved={(saved, isEdit) => {
          setKarigars((prev) =>
            isEdit ? prev.map((k) => (k.id === saved.id ? saved : k)) : [saved, ...prev]
          );
          if (!isEdit) {
            setValue('karigarId', saved.id, { shouldValidate: true });
          }
        }}
      />
    </MainLayout>
  );
}
