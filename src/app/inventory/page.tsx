// Inventory Page - Stock, Movements & Karigars
'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useForm } from 'react-hook-form';
import {
  Search,
  Plus,
  Eye,
  Edit,
  Trash2,
  Package,
  Truck,
  AlertTriangle,
  CheckCircle,
  RotateCcw,
  Barcode,
  User,
  X,
  Loader2,
  Info,
  Copy,
  Download,
} from 'lucide-react';
import { formatCurrency, formatDate, formatWeight } from '@/utils/format';
import { exportToExcel } from '@/utils/export';
import { toast } from 'react-hot-toast';
import { cn } from '@/utils/cn';
import { Karigar, Product, ProductImage, StockMovement } from '@/types';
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
const PURITIES = ['24K', '22K', '20K', '18K', '999', '916', '833', '750', '700'];
const STATUSES = ['available', 'reserved', 'sold', 'returned', 'damaged', 'transferred'];

interface ProductFormValues {
  code: string;
  name: string;
  category: string;
  metal: Product['metal'];
  purity: string;
  grossWeight: number;
  stoneWeight: number;
  netWeight: number;
  huid: string;
  hallmarkStatus: 'verified' | 'pending' | 'not_applicable';
  purchaseDate: string;
  purchaseRate: number;
  purchaseValue: number;
  supplierId: string;
  sourceBranchId: string;
  status: Product['status'];
  currentBranchId: string;
}

export default function InventoryPage() {
  const { dataReady, user, firebaseUser, branches, branchId } = useAuth();
  const { confirm } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [transferring, setTransferring] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [karigars, setKarigars] = useState<Karigar[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);

  const [activeTab, setActiveTab] = useState<'products' | 'movements' | 'transfers' | 'karigars'>('products');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterMetal, setFilterMetal] = useState('all');
  const [filterPurity, setFilterPurity] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferProductId, setTransferProductId] = useState('');
  const [transferToBranch, setTransferToBranch] = useState('');
  const [showFindProductModal, setShowFindProductModal] = useState(false);
  const [findProductQuery, setFindProductQuery] = useState('');
  const [showKarigarModal, setShowKarigarModal] = useState(false);
  const [editingKarigar, setEditingKarigar] = useState<Karigar | null>(null);
  const [selectCreatedSupplierOnSave, setSelectCreatedSupplierOnSave] = useState(false);
  const [modalExistingImages, setModalExistingImages] = useState<ProductImage[]>([]);
  const [modalPendingPhotos, setModalPendingPhotos] = useState<PendingPhotoItem[]>([]);
  const [uploadingPhotoStep, setUploadingPhotoStep] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<ProductFormValues>({
    defaultValues: {
      code: '',
      name: '',
      category: '',
      metal: 'gold',
      purity: '',
      grossWeight: 0,
      stoneWeight: 0,
      netWeight: 0,
      huid: '',
      hallmarkStatus: 'verified',
      purchaseDate: '',
      purchaseRate: 0,
      purchaseValue: 0,
      supplierId: '',
      sourceBranchId: 'branch_1',
      status: 'available',
      currentBranchId: 'branch_1',
    },
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [prodData, karigarData, movementData] = await Promise.all([
        fetchCollection<Product>('products'),
        fetchCollection<Karigar>('karigars'),
        fetchCollection<StockMovement>('stockMovements'),
      ]);
      setProducts(prodData);
      setKarigars(karigarData);
      setMovements(movementData);
    } catch {
      toast.error('Failed to load inventory');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!dataReady) return;
    loadData();
  }, [dataReady]);

  const filteredProducts = useMemo(() => {
    return products.filter((product) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        product.code.toLowerCase().includes(q) ||
        product.name.toLowerCase().includes(q) ||
        product.huid?.toLowerCase().includes(q);
      const matchesCategory = filterCategory === 'all' || product.category === filterCategory;
      const matchesMetal = filterMetal === 'all' || product.metal === filterMetal.toLowerCase();
      const matchesPurity = filterPurity === 'all' || product.purity === filterPurity;
      const matchesStatus = filterStatus === 'all' || product.status === filterStatus;
      return matchesSearch && matchesCategory && matchesMetal && matchesPurity && matchesStatus;
    });
  }, [products, searchQuery, filterCategory, filterMetal, filterPurity, filterStatus]);

  const productsPagination = usePagination(filteredProducts, 10);
  const movementsPagination = usePagination(movements, 10);
  const karigarsPagination = usePagination(karigars, 10);

  const findProductsFiltered = useMemo(() => {
    const q = findProductQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (!q) return true;
      return (
        p.code.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        (p.huid || '').toLowerCase().includes(q)
      );
    });
  }, [products, findProductQuery]);

  const findProductsPagination = usePagination(findProductsFiltered, 8);

  const handleDeleteKarigar = async (karigar: Karigar) => {
    if (deletingId) return;
    const ok = await confirm({
      title: 'Delete Karigar / Supplier',
      message: `Are you sure you want to delete "${karigar.name}"? This action cannot be undone.`,
      confirmLabel: 'Delete',
      variant: 'danger',
    });
    if (!ok) return;
    setDeletingId(karigar.id);
    try {
      await deleteDocument('karigars', karigar.id);
      setKarigars((prev) => prev.filter((k) => k.id !== karigar.id));
      toast.success(`${karigar.name} deleted`);
    } catch {
      toast.error('Failed to delete entry');
    } finally {
      setDeletingId(null);
    }
  };

  const handleFindProductForModal = () => {
    setFindProductQuery((watch('code') || '').trim());
    setShowFindProductModal(true);
  };

  const resetModalPhotos = (existing: ProductImage[] = []) => {
    setModalExistingImages(existing);
    setModalPendingPhotos((prev) => {
      prev.forEach((item) => URL.revokeObjectURL(item.previewUrl));
      return [];
    });
  };

  const handleCopyFromProduct = (product: Product) => {
    setEditingProduct(null);
    const defaultBranch = branchId || branches[0]?.id || product.currentBranchId || 'branch_1';
    const currentTypedCode = (watch('code') || '').trim();
    const nextCode =
      currentTypedCode && currentTypedCode.toLowerCase() !== product.code.toLowerCase() ? currentTypedCode : '';
    reset({
      code: nextCode,
      name: product.name,
      category: product.category,
      metal: product.metal,
      purity: product.purity,
      grossWeight: product.grossWeight,
      stoneWeight: product.stoneWeight,
      netWeight: product.netWeight,
      huid: '',
      hallmarkStatus: product.hallmarkStatus || 'verified',
      purchaseDate: new Date().toISOString().split('T')[0],
      purchaseRate: product.purchaseRate,
      purchaseValue: product.purchaseValue,
      supplierId: product.supplierId || '',
      sourceBranchId: defaultBranch,
      status: 'available',
      currentBranchId: defaultBranch,
    });
    resetModalPhotos(product.images || []);
    setShowFindProductModal(false);
    toast.success(`Copied details from ${product.code}. Enter a new Product Code.`);
  };

  const handleLoadForRestock = (product: Product) => {
    handleEditProduct(product);
    setShowFindProductModal(false);
    toast.success(`Loaded ${product.code} for editing / restocking`);
  };

  const handleNewProduct = () => {
    setEditingProduct(null);
    const defaultBranch = branchId || branches[0]?.id || 'branch_1';
    reset({
      code: '',
      name: '',
      category: '',
      metal: 'gold',
      purity: '',
      grossWeight: 0,
      stoneWeight: 0,
      netWeight: 0,
      huid: '',
      hallmarkStatus: 'verified',
      purchaseDate: new Date().toISOString().split('T')[0],
      purchaseRate: 0,
      purchaseValue: 0,
      supplierId: '',
      sourceBranchId: defaultBranch,
      status: 'available',
      currentBranchId: defaultBranch,
    });
    resetModalPhotos([]);
    setShowProductModal(true);
  };

  const handleEditProduct = (product: Product) => {
    setEditingProduct(product);
    reset({
      code: product.code,
      name: product.name,
      category: product.category,
      metal: product.metal,
      purity: product.purity,
      grossWeight: product.grossWeight,
      stoneWeight: product.stoneWeight,
      netWeight: product.netWeight,
      huid: product.huid || '',
      hallmarkStatus: product.hallmarkStatus || 'verified',
      purchaseDate: new Date(product.purchaseDate).toISOString().split('T')[0],
      purchaseRate: product.purchaseRate,
      purchaseValue: product.purchaseValue,
      supplierId: product.supplierId || '',
      sourceBranchId: product.sourceBranchId,
      status: product.status,
      currentBranchId: product.currentBranchId,
    });
    resetModalPhotos(product.images || []);
    setShowProductModal(true);
  };

  const handleDeleteProduct = async (product: Product) => {
    if (deletingId) return;
    const ok = await confirm({
      title: 'Delete Product',
      message: `Are you sure you want to delete "${product.name}" (${product.code}) from inventory? This cannot be undone.`,
      confirmLabel: 'Delete',
      variant: 'danger',
    });
    if (!ok) return;
    setDeletingId(product.id);
    try {
      await deleteDocument('products', product.id);
      toast.success(`${product.name} removed from inventory`);
      await loadData();
    } catch {
      toast.error('Failed to delete product');
    } finally {
      setDeletingId(null);
    }
  };

  const onSubmit = async (data: ProductFormValues) => {
    if (saving) return;
    if (!data.supplierId) {
      toast.error('Please select a Karigar / Supplier');
      return;
    }
    const ok = await confirm({
      title: editingProduct ? 'Confirm Update Product' : 'Confirm Create Product',
      message: editingProduct
        ? `Save changes to "${data.name}" (${data.code})?`
        : `Add new product "${data.name}" (${data.code}) to inventory?`,
      confirmLabel: editingProduct ? 'Update Product' : 'Create Product',
    });
    if (!ok) return;
    setSaving(true);
    try {
      let combinedImages = [...modalExistingImages];
      if (modalPendingPhotos.length > 0) {
        setUploadingPhotoStep(true);
        try {
          combinedImages = await uploadPendingPhotosToDrive({
            firebaseUser,
            existingImages: modalExistingImages,
            pendingPhotos: modalPendingPhotos,
            code: data.code,
            filePrefix: 'PRODUCT',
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

      const grossWeight = Number(data.grossWeight) || 0;
      const stoneWeight = Number(data.stoneWeight || 0);
      const netWeight =
        data.netWeight !== undefined && data.netWeight !== null && !Number.isNaN(Number(data.netWeight))
          ? Math.max(0, Number(data.netWeight))
          : Math.max(0, grossWeight - stoneWeight);
      const purchaseValue = Math.round(netWeight * Number(data.purchaseRate));
      const now = new Date();

      const payload = {
        code: data.code,
        name: data.name,
        category: data.category,
        metal: data.metal,
        purity: data.purity,
        grossWeight: Number(data.grossWeight),
        stoneWeight: Number(data.stoneWeight || 0),
        netWeight,
        huid: data.huid || '',
        hallmarkStatus: data.hallmarkStatus,
        purchaseDate: new Date(data.purchaseDate),
        purchaseRate: Number(data.purchaseRate),
        purchaseValue,
        supplierId: data.supplierId || '',
        sourceBranchId: data.sourceBranchId,
        currentBranchId: data.currentBranchId,
        status: data.status,
        images: combinedImages,
        updatedAt: now,
      };

      if (editingProduct) {
        await updateDocument('products', editingProduct.id, payload);
        toast.success('Product updated!');
      } else {
        const newId = await addDocument('products', {
          ...payload,
          createdAt: now,
          createdBy: user?.uid || '',
        });
        await addDocument('stockMovements', {
          productId: newId,
          type: 'purchase',
          quantity: 1,
          weight: Number(data.grossWeight),
          toBranchId: data.currentBranchId,
          status: 'completed',
          notes: `Added ${data.name} (${data.code})`,
          createdAt: now,
          createdBy: user?.uid || '',
        });
        toast.success('Product added!');
      }

      resetModalPhotos([]);
      setShowProductModal(false);
      setEditingProduct(null);
      await loadData();
    } catch {
      toast.error('Failed to save product');
    } finally {
      setUploadingPhotoStep(false);
      setSaving(false);
    }
  };

  const handleBranchTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (transferring) return;
    const product = products.find((p) => p.id === transferProductId);
    if (!product || !transferToBranch) {
      toast.error('Select a product and destination branch');
      return;
    }
    const targetBranchName = branches.find((b) => b.id === transferToBranch)?.name || transferToBranch;
    const ok = await confirm({
      title: 'Confirm Branch Transfer',
      message: `Transfer "${product.name}" (${product.code}) to ${targetBranchName}?`,
      confirmLabel: 'Confirm Transfer',
    });
    if (!ok) return;
    setTransferring(true);
    try {
      const now = new Date();
      await updateDocument('products', product.id, {
        currentBranchId: transferToBranch,
        updatedAt: now,
      });
      await addDocument('stockMovements', {
        productId: product.id,
        type: 'transfer_out',
        quantity: 1,
        weight: product.netWeight,
        fromBranchId: product.currentBranchId,
        toBranchId: transferToBranch,
        status: 'completed',
        notes: `Transferred ${product.code} to ${branches.find((b) => b.id === transferToBranch)?.name || transferToBranch}`,
        createdAt: now,
        createdBy: user?.uid || '',
      });
      toast.success('Branch transfer completed!');
      setShowTransferModal(false);
      setTransferProductId('');
      setTransferToBranch('');
      await loadData();
    } catch {
      toast.error('Failed to transfer product');
    } finally {
      setTransferring(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const badges: Record<string, string> = {
      available: 'badge-success',
      reserved: 'badge-warning',
      sold: 'badge-neutral',
      returned: 'badge-info',
      damaged: 'badge-error',
      transferred: 'badge-info',
    };
    return badges[status] || 'badge-neutral';
  };

  const getStatusLabel = (status: string) => {
    const labels: Record<string, string> = {
      available: 'Available',
      reserved: 'Reserved',
      sold: 'Sold',
      returned: 'Returned',
      damaged: 'Damaged',
      transferred: 'Transferred',
    };
    return labels[status] || status;
  };

  const stats = useMemo(
    () => ({
      totalItems: products.length,
      availableItems: products.filter((p) => p.status === 'available').length,
      reservedItems: products.filter((p) => p.status === 'reserved').length,
      totalGoldWeight: products
        .filter((p) => p.metal === 'gold' && p.status !== 'sold')
        .reduce((sum, p) => sum + (Number(p.netWeight) || 0), 0),
      totalSilverWeight: products
        .filter((p) => p.metal === 'silver' && p.status !== 'sold')
        .reduce((sum, p) => sum + (Number(p.netWeight) || 0), 0),
      totalValue: products
        .filter((p) => p.status !== 'sold')
        .reduce((sum, p) => sum + (Number(p.purchaseValue) || 0), 0),
    }),
    [products]
  );

  return (
    <MainLayout pageLoading={loading} loadingLabel="Inventory">
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-heading font-semibold text-[var(--color-charcoal)]">
              Inventory
            </h1>
            <p className="text-[var(--color-charcoal-light)] mt-1">
              Manage stock, product codes, HUID, and stock movements
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const rows = filteredProducts.map((p) => ({
                  Code: p.code,
                  Name: p.name,
                  Category: p.category,
                  Metal: p.metal.toUpperCase(),
                  Purity: p.purity,
                  'Gross Wt (g)': p.grossWeight,
                  'Stone Wt (g)': p.stoneWeight,
                  'Net Wt (g)': p.netWeight,
                  'Purchase Rate/g': p.purchaseRate,
                  'Purchase Value': p.purchaseValue,
                  HUID: p.huid || '',
                  Status: getStatusLabel(p.status),
                  Branch: branches.find((b) => b.id === p.currentBranchId)?.name || p.currentBranchId,
                }));
                const ok = await exportToExcel(
                  rows,
                  `inventory-${new Date().toISOString().split('T')[0]}.xlsx`,
                  'Inventory'
                );
                if (ok) toast.success('Inventory exported to Excel!');
                else toast.error('No products to export');
              }}
              className="btn-secondary"
            >
              <Download className="w-4 h-4" />
              Export Excel
            </button>
            {activeTab === 'products' && (
              <button onClick={handleNewProduct} className="btn-primary">
                <Plus className="w-4 h-4" />
                Add Product
              </button>
            )}
            {activeTab === 'karigars' && (
              <button
                type="button"
                onClick={() => {
                  setEditingKarigar(null);
                  setSelectCreatedSupplierOnSave(false);
                  setShowKarigarModal(true);
                }}
                className="btn-primary"
              >
                <Plus className="w-4 h-4" />
                Add Karigar / Supplier
              </button>
            )}
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-4">
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Total Items</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-charcoal)] mt-1 tabular-nums whitespace-nowrap">{stats.totalItems}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--color-champagne)] shrink-0">
                <Package className="w-5 h-5 text-[var(--color-primary)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Available</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-success)] mt-1 tabular-nums whitespace-nowrap">{stats.availableItems}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-green-50 shrink-0">
                <CheckCircle className="w-5 h-5 text-[var(--color-success)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Reserved</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-warning)] mt-1 tabular-nums whitespace-nowrap">{stats.reservedItems}</p>
              </div>
              <div className="p-2.5 rounded-xl bg-amber-50 shrink-0">
                <AlertTriangle className="w-5 h-5 text-[var(--color-warning)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Gold Weight</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-primary)] mt-1 tabular-nums whitespace-nowrap">
                  {formatWeight(stats.totalGoldWeight)}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--color-champagne)] shrink-0">
                <Package className="w-5 h-5 text-[var(--color-primary)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Silver Weight</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-info)] mt-1 tabular-nums whitespace-nowrap">
                  {formatWeight(stats.totalSilverWeight)}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-blue-50 shrink-0">
                <Package className="w-5 h-5 text-[var(--color-info)]" />
              </div>
            </div>
          </div>
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm text-[var(--color-charcoal-light)] truncate">Stock Value</p>
                <p className="text-xl sm:text-2xl font-bold text-[var(--color-charcoal)] mt-1 tabular-nums whitespace-nowrap">
                  {formatCurrency(stats.totalValue)}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-[var(--color-champagne)] shrink-0">
                <Package className="w-5 h-5 text-[var(--color-primary)]" />
              </div>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="card">
          <div className="border-b border-[var(--color-border)]">
            <nav className="flex gap-1 px-4 overflow-x-auto overflow-y-hidden" role="tablist">
              {[
                { id: 'products', label: 'Products', icon: Package },
                { id: 'movements', label: 'Stock Movements', icon: RotateCcw },
                { id: 'transfers', label: 'Branch Transfers', icon: Truck },
                { id: 'karigars', label: 'Karigars', icon: User },
              ].map((tab) => (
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
            {loading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-[var(--color-charcoal-light)]">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--color-antique-gold)]" />
                <span>Loading inventory...</span>
              </div>
            ) : (
              <>
                {activeTab === 'products' && (
                  <div className="space-y-0">
                    <div className="p-4 border-b border-[var(--color-border)] bg-[var(--color-ivory)]">
                      <div className="flex flex-col sm:flex-row gap-4">
                        <div className="relative flex-1">
                          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-charcoal-light)]" />
                          <input
                            type="search"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Search by code, name, HUID..."
                            className="input pl-10"
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <select
                            value={filterCategory}
                            onChange={(e) => setFilterCategory(e.target.value)}
                            className="input w-full sm:w-auto"
                          >
                            <option value="all">All Categories</option>
                            {CATEGORIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                          <select
                            value={filterMetal}
                            onChange={(e) => setFilterMetal(e.target.value)}
                            className="input w-full sm:w-auto"
                          >
                            <option value="all">All Metals</option>
                            {METALS.map((m) => (
                              <option key={m} value={m.toLowerCase()}>
                                {m}
                              </option>
                            ))}
                          </select>
                          <select
                            value={filterPurity}
                            onChange={(e) => setFilterPurity(e.target.value)}
                            className="input w-full sm:w-auto"
                          >
                            <option value="all">All Purities</option>
                            {PURITIES.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                          <select
                            value={filterStatus}
                            onChange={(e) => setFilterStatus(e.target.value)}
                            className="input w-full sm:w-auto"
                          >
                            <option value="all">All Status</option>
                            {STATUSES.map((s) => (
                              <option key={s} value={s}>
                                {getStatusLabel(s)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="table-container max-h-[600px] overflow-y-auto">
                      <table className="table">
                        <thead className="sticky top-0 z-10">
                          <tr>
                            <th className="w-10">#</th>
                            <th className="w-16">Photo</th>
                            <th className="w-28">Code</th>
                            <th>Name</th>
                            <th>Category</th>
                            <th>Metal/Purity</th>
                            <th className="text-right">Gross Wt</th>
                            <th className="text-right">Net Wt</th>
                            <th>HUID</th>
                            <th className="text-right">Rate</th>
                            <th className="text-right">Value</th>
                            <th>Status</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {productsPagination.paginatedItems.map((product, index) => (
                            <tr key={product.id}>
                              <td className="font-medium">
                                {(productsPagination.currentPage - 1) * productsPagination.pageSize + index + 1}
                              </td>
                              <td>
                                <ProductPhotoThumb
                                  image={getPrimaryProductImage(product)}
                                  alt={`${product.code} - ${product.name}`}
                                  size="sm"
                                />
                              </td>
                              <td className="font-mono text-sm font-medium">{product.code}</td>
                              <td className="font-medium text-[var(--color-charcoal)]">{product.name}</td>
                              <td>
                                <span className="badge-primary">{product.category}</span>
                              </td>
                              <td>
                                <span className="badge-neutral">
                                  {product.metal.toUpperCase()} {product.purity}
                                </span>
                              </td>
                              <td className="text-right font-mono">{formatWeight(product.grossWeight)}</td>
                              <td className="text-right font-mono font-medium">
                                {formatWeight(product.netWeight)}
                              </td>
                              <td>
                                {product.huid ? (
                                  <span className="font-mono text-xs badge-primary">{product.huid}</span>
                                ) : (
                                  <span className="text-[var(--color-border)] text-sm">-</span>
                                )}
                              </td>
                              <td className="text-right">{formatCurrency(product.purchaseRate)}/g</td>
                              <td className="text-right font-medium">{formatCurrency(product.purchaseValue)}</td>
                              <td>
                                <span className={cn('badge', getStatusBadge(product.status))}>
                                  {getStatusLabel(product.status)}
                                </span>
                              </td>
                              <td>
                                <div className="flex items-center gap-1">
                                  <button
                                    onClick={() => setSelectedProduct(product)}
                                    className="btn-ghost p-1.5"
                                    aria-label="View details"
                                  >
                                    <Eye className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => handleEditProduct(product)}
                                    className="btn-ghost p-1.5"
                                    aria-label="Edit"
                                  >
                                    <Edit className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteProduct(product)}
                                    disabled={deletingId === product.id}
                                    className="btn-ghost p-1.5 text-[var(--color-error)] hover:bg-red-50"
                                    aria-label="Delete"
                                  >
                                    {deletingId === product.id ? (
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                      <Trash2 className="w-4 h-4" />
                                    )}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <Pagination
                        currentPage={productsPagination.currentPage}
                        totalItems={productsPagination.totalItems}
                        pageSize={productsPagination.pageSize}
                        onPageChange={productsPagination.setCurrentPage}
                        onPageSizeChange={productsPagination.setPageSize}
                        itemLabel="products"
                      />
                    </div>
                  </div>
                )}

                {activeTab === 'movements' && (
                  <div className="table-container">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Date</th>
                          <th>Product</th>
                          <th>Type</th>
                          <th className="text-right">Qty</th>
                          <th className="text-right">Weight</th>
                          <th>Notes</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {movementsPagination.paginatedItems.map((movement) => {
                          const prod = products.find((p) => p.id === movement.productId);
                          return (
                            <tr key={movement.id}>
                              <td>{formatDate(movement.createdAt)}</td>
                              <td>
                                <div className="flex items-center gap-2">
                                  <ProductPhotoThumb
                                    image={getPrimaryProductImage(prod)}
                                    alt={prod?.name || movement.productId}
                                    size="xs"
                                    showEmptyPlaceholder={false}
                                  />
                                  <div>
                                    <p className="font-medium">{prod?.name || movement.productId}</p>
                                    <p className="text-xs text-[var(--color-charcoal-light)]">{prod?.code || ''}</p>
                                  </div>
                                </div>
                              </td>
                              <td>
                                <span className="badge-primary">{movement.type}</span>
                              </td>
                              <td className="text-right">{movement.quantity}</td>
                              <td className="text-right">{formatWeight(movement.weight)}</td>
                              <td>{movement.notes || '-'}</td>
                              <td>
                                <span
                                  className={cn(
                                    'badge',
                                    movement.status === 'completed' ? 'badge-success' : 'badge-warning'
                                  )}
                                >
                                  {movement.status}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                    <Pagination
                      currentPage={movementsPagination.currentPage}
                      totalItems={movementsPagination.totalItems}
                      pageSize={movementsPagination.pageSize}
                      onPageChange={movementsPagination.setCurrentPage}
                      onPageSizeChange={movementsPagination.setPageSize}
                      itemLabel="movements"
                    />
                  </div>
                )}

                {activeTab === 'transfers' && (
                  <div className="p-6 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-lg font-semibold text-[var(--color-charcoal)]">Branch Transfers</h3>
                        <p className="text-sm text-[var(--color-charcoal-light)]">
                          Transfer inventory items between branches and log stock movements.
                        </p>
                      </div>
                      <button onClick={() => setShowTransferModal(true)} className="btn-primary">
                        <Truck className="w-4 h-4" />
                        Transfer Item
                      </button>
                    </div>
                  </div>
                )}

                {activeTab === 'karigars' && (
                  <div className="table-container">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Name</th>
                          <th>Type</th>
                          <th>Contact</th>
                          <th>Items Supplied</th>
                          <th className="text-right">Total Weight</th>
                          <th className="text-right">Total Value</th>
                          <th className="text-right">Outstanding</th>
                          <th className="text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {karigarsPagination.paginatedItems.length === 0 ? (
                          <tr>
                            <td colSpan={8} className="text-center py-8 text-sm text-[var(--color-charcoal-light)]">
                              No karigars or suppliers added yet. Click &ldquo;Add Karigar / Supplier&rdquo; above to create one.
                            </td>
                          </tr>
                        ) : (
                          karigarsPagination.paginatedItems.map((karigar) => (
                            <tr key={karigar.id}>
                              <td className="font-medium">{karigar.name}</td>
                              <td>
                                <span className="badge badge-neutral capitalize">
                                  {karigar.role === 'both'
                                    ? 'Both'
                                    : karigar.role || 'karigar'}
                                </span>
                              </td>
                              <td>{karigar.contact}</td>
                              <td>{karigar.itemsSupplied?.join(', ') || '-'}</td>
                              <td className="text-right">{formatWeight(karigar.weightSummary || 0)}</td>
                              <td className="text-right">{formatCurrency(karigar.valueSummary || 0)}</td>
                              <td className="text-right text-[var(--color-warning)]">
                                {formatCurrency(karigar.outstanding || 0)}
                              </td>
                              <td>
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingKarigar(karigar);
                                      setSelectCreatedSupplierOnSave(false);
                                      setShowKarigarModal(true);
                                    }}
                                    className="btn-ghost p-1.5 text-[var(--color-antique-gold)]"
                                    title="Edit Karigar / Supplier"
                                  >
                                    <Edit className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={deletingId === karigar.id}
                                    onClick={() => handleDeleteKarigar(karigar)}
                                    className="btn-ghost p-1.5 text-[var(--color-error)]"
                                    title="Delete Karigar / Supplier"
                                  >
                                    {deletingId === karigar.id ? (
                                      <Loader2 className="w-4 h-4 animate-spin" />
                                    ) : (
                                      <Trash2 className="w-4 h-4" />
                                    )}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                    <Pagination
                      currentPage={karigarsPagination.currentPage}
                      totalItems={karigarsPagination.totalItems}
                      pageSize={karigarsPagination.pageSize}
                      onPageChange={karigarsPagination.setCurrentPage}
                      onPageSizeChange={karigarsPagination.setPageSize}
                      itemLabel="karigars"
                    />
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Product Detail Modal */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
          <div className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <h3 className="text-lg font-heading font-semibold text-[var(--color-charcoal)]">
                {selectedProduct.name}
              </h3>
              <button onClick={() => setSelectedProduct(null)} className="btn-ghost p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div className="p-3 bg-[var(--color-ivory)] rounded">
                <p className="text-[var(--color-charcoal-light)]">Code</p>
                <p className="font-mono font-semibold">{selectedProduct.code}</p>
              </div>
              <div className="p-3 bg-[var(--color-ivory)] rounded">
                <p className="text-[var(--color-charcoal-light)]">HUID</p>
                <p className="font-mono font-semibold">{selectedProduct.huid || '-'}</p>
              </div>
              <div className="p-3 bg-[var(--color-ivory)] rounded">
                <p className="text-[var(--color-charcoal-light)]">Net Weight</p>
                <p className="font-semibold">{formatWeight(selectedProduct.netWeight)}</p>
              </div>
              <div className="p-3 bg-[var(--color-ivory)] rounded">
                <p className="text-[var(--color-charcoal-light)]">Purchase Value</p>
                <p className="font-semibold">{formatCurrency(selectedProduct.purchaseValue)}</p>
              </div>
            </div>
            <div className="border-t border-[var(--color-border)] pt-3 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-charcoal-light)]">
                  Product Photos
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedProduct;
                    setSelectedProduct(null);
                    handleEditProduct(target);
                  }}
                  className="text-xs font-medium text-[var(--color-antique-gold)] hover:underline"
                >
                  + Add / Manage Photos
                </button>
              </div>
              {selectedProduct.images && selectedProduct.images.length > 0 ? (
                <div className="flex flex-wrap gap-3">
                  {selectedProduct.images.map((img, i) => (
                    <div key={img.id || img.driveFileId || i} className="relative">
                      <ProductPhotoThumb
                        image={img}
                        alt={`${selectedProduct.code} - ${selectedProduct.name} (${i + 1})`}
                        size="lg"
                      />
                      {img.isPrimary && (
                        <span className="mt-1 block text-[10px] text-center font-medium text-[var(--color-antique-gold)]">
                          Primary
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[var(--color-charcoal-light)]">
                  No photo uploaded for this product.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Branch Transfer Modal */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
          <form
            onSubmit={handleBranchTransfer}
            className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-md w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <h3 className="text-lg font-heading font-semibold text-[var(--color-charcoal)]">
                Transfer Stock Between Branches
              </h3>
              <button type="button" onClick={() => setShowTransferModal(false)} className="btn-ghost p-1">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="label">Product</label>
              <select
                className="input"
                value={transferProductId}
                onChange={(e) => setTransferProductId(e.target.value)}
                required
              >
                <option value="">Select Product</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} - {p.name} ({branches.find((b) => b.id === p.currentBranchId)?.name || p.currentBranchId})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Destination Branch</label>
              <select
                className="input"
                value={transferToBranch}
                onChange={(e) => setTransferToBranch(e.target.value)}
                required
              >
                <option value="">Select Branch</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={transferring}
                onClick={() => setShowTransferModal(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button type="submit" disabled={transferring} className="btn-primary">
                {transferring ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Transferring...
                  </>
                ) : (
                  'Confirm Transfer'
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Product Modal */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-3xl w-full max-h-[90vh] overflow-y-auto">
            <form onSubmit={handleSubmit(onSubmit)} className="p-6 space-y-6">
              <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4">
                <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                  {editingProduct ? 'Edit Product' : 'New Product'}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    resetModalPhotos([]);
                    setShowProductModal(false);
                    setEditingProduct(null);
                  }}
                  className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>

              {!editingProduct && (
                <div className="rounded-md bg-[var(--color-ivory)] border border-[var(--color-border)] px-3.5 py-2.5 text-xs text-[var(--color-charcoal-light)] flex items-start gap-2">
                  <Info className="w-4 h-4 text-[var(--color-gold-dark)] shrink-0 mt-0.5" />
                  <span>
                    Adding or restocking inventory here. To sell an item to a customer, create a bill on the{' '}
                    <strong className="text-[var(--color-charcoal)]">Billing</strong> page (which automatically marks the item Sold). Use{' '}
                    <strong className="text-[var(--color-charcoal)]">Find</strong> to load an existing item for restocking or copy its details.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label">Product Code *</label>
                  <div className="flex gap-2">
                    <input
                      {...register('code', { required: 'Product code is required' })}
                      className={cn('input flex-1', errors.code && 'input-error')}
                      placeholder="GRC-008"
                    />
                    <button
                      type="button"
                      onClick={handleFindProductForModal}
                      className="btn-secondary px-3 flex items-center gap-1.5 shrink-0"
                      title="Find existing product to restock or copy"
                    >
                      <Search className="w-4 h-4" />
                      Find
                    </button>
                  </div>
                </div>
                <div>
                  <label className="label">HUID</label>
                  <div className="flex gap-2">
                    <input {...register('huid')} className="input flex-1" placeholder="HUID123456789" />
                    <span className="btn-secondary">
                      <Barcode className="w-4 h-4" />
                    </span>
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="label">Product Name *</label>
                  <input
                    {...register('name', { required: 'Name is required' })}
                    className={cn('input', errors.name && 'input-error')}
                    placeholder="Gold Ring 22K - Classic"
                  />
                </div>
                <div>
                  <label className="label">Category *</label>
                  <select {...register('category', { required: true })} className="input">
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
                  <select {...register('purity', { required: true })} className="input">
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
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {getStatusLabel(s)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Gross Weight (g) *</label>
                  <input
                    type="number"
                    step="0.001"
                    {...register('grossWeight', {
                      required: true,
                      valueAsNumber: true,
                      onChange: (e) => {
                        const gross = parseFloat(e.target.value) || 0;
                        const stone = Number(watch('stoneWeight')) || 0;
                        const net = Number(Math.max(0, gross - stone).toFixed(3));
                        setValue('netWeight', net, { shouldValidate: true });
                        setValue('purchaseValue', Math.round(net * (Number(watch('purchaseRate')) || 0)));
                      },
                    })}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">Stone Weight (g)</label>
                  <input
                    type="number"
                    step="0.001"
                    {...register('stoneWeight', {
                      valueAsNumber: true,
                      onChange: (e) => {
                        const stone = parseFloat(e.target.value) || 0;
                        const gross = Number(watch('grossWeight')) || 0;
                        const net = Number(Math.max(0, gross - stone).toFixed(3));
                        setValue('netWeight', net, { shouldValidate: true });
                        setValue('purchaseValue', Math.round(net * (Number(watch('purchaseRate')) || 0)));
                      },
                    })}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">Net Weight (g)</label>
                  <input
                    type="number"
                    step="0.001"
                    {...register('netWeight', {
                      valueAsNumber: true,
                      onChange: (e) => {
                        const net = Math.max(0, parseFloat(e.target.value) || 0);
                        const stone = Number(watch('stoneWeight')) || 0;
                        const currentGross = Number(watch('grossWeight')) || 0;
                        if (currentGross === 0 || currentGross < net + stone) {
                          setValue('grossWeight', Number((net + stone).toFixed(3)), { shouldValidate: true });
                        }
                        setValue('purchaseValue', Math.round(net * (Number(watch('purchaseRate')) || 0)));
                      },
                    })}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">Purchase Rate/g *</label>
                  <input
                    type="number"
                    step="0.01"
                    {...register('purchaseRate', {
                      required: true,
                      valueAsNumber: true,
                      onChange: (e) => {
                        const rate = parseFloat(e.target.value) || 0;
                        const net = Number(watch('netWeight')) || 0;
                        setValue('purchaseValue', Math.round(rate * net));
                      },
                    })}
                    className="input"
                  />
                </div>
                <div>
                  <label className="label">Karigar / Supplier *</label>
                  <div className="flex items-center gap-2">
                    <select
                      {...register('supplierId', { required: 'Karigar / Supplier is required' })}
                      className={cn('input flex-1', errors.supplierId && 'input-error')}
                    >
                      <option value="">Select</option>
                      {karigars.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingKarigar(null);
                        setSelectCreatedSupplierOnSave(true);
                        setShowKarigarModal(true);
                      }}
                      className="btn-secondary shrink-0 px-3"
                      title="Quick Add Karigar / Supplier"
                    >
                      <Plus className="w-4 h-4" />
                      Add
                    </button>
                  </div>
                  {errors.supplierId && (
                    <p className="text-xs text-[var(--color-error)] mt-1">{errors.supplierId.message}</p>
                  )}
                  {karigars.length === 0 && (
                    <p className="text-xs text-[var(--color-charcoal-light)] mt-1">
                      Click &ldquo;+ Add&rdquo; or use the Karigars &amp; Suppliers tab to create one.
                    </p>
                  )}
                </div>
                <div>
                  <label className="label">Branch</label>
                  <select {...register('currentBranchId')} className="input">
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Optional Product Photos (Google Drive) */}
                <div className="sm:col-span-2">
                  <DrivePhotoPickerSection
                    title="Product Photo"
                    helperText="Take a photo with Camera or Upload from Device. Shown in Inventory, Product Search, and Billing."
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
                    setShowProductModal(false);
                    setEditingProduct(null);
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
                        : editingProduct
                          ? 'Updating...'
                          : 'Creating...'}
                    </>
                  ) : editingProduct ? (
                    'Update Product'
                  ) : (
                    'Create Product'
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Find Product Modal (for Restocking or Copying Previously Purchased Items) */}
      {showFindProductModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-2xl w-full p-6 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-3">
              <div>
                <h3 className="text-lg font-heading font-semibold text-[var(--color-charcoal)]">
                  Find Product in Inventory
                </h3>
                <p className="text-xs text-[var(--color-charcoal-light)]">
                  Load an existing item to restock/update its status, or copy its details for a new purchase.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFindProductModal(false)}
                className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-charcoal-light)]" />
              <input
                type="text"
                value={findProductQuery}
                onChange={(e) => {
                  setFindProductQuery(e.target.value);
                  findProductsPagination.setCurrentPage(1);
                }}
                placeholder="Search by product code, name, or HUID..."
                className="input pl-9"
                autoFocus
              />
            </div>

            <div className="overflow-y-auto divide-y divide-[var(--color-border)] flex-1 min-h-0">
              {findProductsPagination.paginatedItems.length === 0 ? (
                <p className="py-8 text-center text-sm text-[var(--color-charcoal-light)]">
                  No matching products found.
                </p>
              ) : (
                findProductsPagination.paginatedItems.map((p) => (
                  <div
                    key={p.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <ProductPhotoThumb
                        image={getPrimaryProductImage(p)}
                        alt={`${p.code} - ${p.name}`}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-semibold text-[var(--color-gold-dark)]">
                            {p.code}
                          </span>
                          <span className="font-medium text-sm text-[var(--color-charcoal)] truncate">
                            {p.name}
                          </span>
                          <span
                            className={cn(
                              'badge text-[10px] capitalize',
                              p.status === 'available'
                                ? 'badge-success'
                                : p.status === 'sold'
                                  ? 'badge-error'
                                  : 'badge-warning'
                            )}
                          >
                            {p.status}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--color-charcoal-light)] mt-0.5">
                          {p.category} • {p.metal} {p.purity} • Net {formatWeight(p.netWeight)} • Rate{' '}
                          {formatCurrency(p.purchaseRate)}/g
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoadForRestock(p)}
                        className="btn-secondary text-xs px-2.5 py-1.5"
                      >
                        Load / Restock
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopyFromProduct(p)}
                        className="btn-primary text-xs px-2.5 py-1.5 flex items-center gap-1"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copy Details
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <Pagination
              currentPage={findProductsPagination.currentPage}
              totalItems={findProductsPagination.totalItems}
              pageSize={findProductsPagination.pageSize}
              onPageChange={findProductsPagination.setCurrentPage}
              onPageSizeChange={findProductsPagination.setPageSize}
              itemLabel="products"
              compact
            />
          </div>
        </div>
      )}
      <KarigarFormModal
        isOpen={showKarigarModal}
        editingKarigar={editingKarigar}
        onClose={() => {
          setShowKarigarModal(false);
          setSelectCreatedSupplierOnSave(false);
        }}
        onSaved={(saved, isEdit) => {
          setKarigars((prev) =>
            isEdit ? prev.map((k) => (k.id === saved.id ? saved : k)) : [saved, ...prev]
          );
          if (!isEdit && selectCreatedSupplierOnSave) {
            setValue('supplierId', saved.id, { shouldValidate: true });
          }
          setSelectCreatedSupplierOnSave(false);
        }}
      />
    </MainLayout>
  );
}
