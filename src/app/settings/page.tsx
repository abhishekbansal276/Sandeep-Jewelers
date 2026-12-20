// Settings Page - Firestore-backed Branches, Shop, Tax, and Numbering Settings
'use client';

import React, { useEffect, useState } from 'react';
import { MainLayout } from '@/components/layout/MainLayout';
import { useForm } from 'react-hook-form';
import {
  Building2,
  Store,
  CreditCard,
  Hash,
  AlertTriangle,
  Edit,
  Trash2,
  Plus,
  Save,
  FileText,
  ClipboardList,
  Coins,
  Gavel,
  X,
  Loader2,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { cn } from '@/utils/cn';
import { BillTemplateId, Branch, NumberSequence } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useConfirm } from '@/context/ConfirmContext';
import { addDocument, deleteDocument, fetchCollection, fetchDoc, saveDocument, updateDocument } from '@/lib/firestore-helpers';
import { Pagination, usePagination } from '@/components/ui/Pagination';
import { formatSequentialBillNumber } from '@/lib/billing-helpers';

const STATES = [
  { code: '35', name: 'Andaman and Nicobar Islands' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '18', name: 'Assam' },
  { code: '10', name: 'Bihar' },
  { code: '04', name: 'Chandigarh' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: '07', name: 'Delhi' },
  { code: '30', name: 'Goa' },
  { code: '24', name: 'Gujarat' },
  { code: '06', name: 'Haryana' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '20', name: 'Jharkhand' },
  { code: '29', name: 'Karnataka' },
  { code: '32', name: 'Kerala' },
  { code: '38', name: 'Ladakh' },
  { code: '31', name: 'Lakshadweep' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '27', name: 'Maharashtra' },
  { code: '14', name: 'Manipur' },
  { code: '17', name: 'Meghalaya' },
  { code: '15', name: 'Mizoram' },
  { code: '13', name: 'Nagaland' },
  { code: '21', name: 'Odisha' },
  { code: '34', name: 'Puducherry' },
  { code: '03', name: 'Punjab' },
  { code: '08', name: 'Rajasthan' },
  { code: '11', name: 'Sikkim' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '36', name: 'Telangana' },
  { code: '16', name: 'Tripura' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '19', name: 'West Bengal' },
];

interface ShopForm {
  name: string;
  tagline?: string;
  defaultBillTemplate?: BillTemplateId;
  website?: string;
  address: string;
  phone: string;
  email: string;
  bankDetails?: {
    bankName?: string;
    accountName?: string;
    accountNumber?: string;
    ifsc?: string;
    branch?: string;
    upiId?: string;
  };
  invoiceFooter?: string;
  terms?: string;
}

interface TaxForm {
  gstRates: {
    gold: { cgst: number; sgst: number; igst: number };
    silver: { cgst: number; sgst: number; igst: number };
    diamond: { cgst: number; sgst: number; igst: number };
    making: { cgst: number; sgst: number; igst: number };
  };
  placeOfSupply: string;
}

export default function SettingsPage() {
  const { dataReady, refreshBranches } = useAuth();
  const { confirm } = useConfirm();
  const [loading, setLoading] = useState(true);
  const [savingBranch, setSavingBranch] = useState(false);
  const [deletingBranchId, setDeletingBranchId] = useState<string | null>(null);
  const [savingShop, setSavingShop] = useState(false);
  const [savingTax, setSavingTax] = useState(false);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [sequences, setSequences] = useState<NumberSequence[]>([]);
  const [seqEdits, setSeqEdits] = useState<
    Record<string, { prefix: string; nextNumber: number | string }>
  >({});
  const [savingSeqKey, setSavingSeqKey] = useState<string | null>(null);
  const branchesPagination = usePagination(branches, 10);

  const displaySequences: Array<
    Omit<NumberSequence, 'id' | 'updatedAt'> & { id?: string; updatedAt?: Date }
  > = React.useMemo(() => {
    const list: Array<
      Omit<NumberSequence, 'id' | 'updatedAt'> & { id?: string; updatedAt?: Date }
    > = [...sequences];

    for (const branch of branches) {
      for (const series of ['gst_invoice', 'rough_estimate'] as const) {
        const exists = list.some((s) => s.branchId === branch.id && s.series === series);
        if (!exists) {
          list.push({
            branchId: branch.id,
            series,
            prefix:
              series === 'gst_invoice'
                ? branch.invoicePrefix ?? ''
                : branch.estimatePrefix ?? '',
            lastNumber: 0,
          });
        }
      }
    }

    const orderRank: Record<string, number> = {
      gst_invoice: 1,
      rough_estimate: 2,
      order: 3,
      kitty_token: 4,
      girvi: 5,
      payment: 6,
    };
    return list.sort((a, b) => {
      if (a.branchId !== b.branchId) return a.branchId.localeCompare(b.branchId);
      return (orderRank[a.series] || 99) - (orderRank[b.series] || 99);
    });
  }, [branches, sequences]);

  const sequencesPagination = usePagination(displaySequences, 10);

  const [activeTab, setActiveTab] = useState<'branches' | 'shop' | 'tax' | 'numbering'>('branches');
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [editingBranch, setEditingBranch] = useState<Branch | null>(null);

  const {
    register: branchRegister,
    handleSubmit: branchHandleSubmit,
    reset: branchReset,
    setValue: branchSetValue,
    formState: { errors: branchErrors },
  } = useForm<Partial<Branch>>({
    defaultValues: {
      name: '',
      address: '',
      city: '',
      state: 'Maharashtra',
      stateCode: '27',
      phone: '',
      email: '',
      gstin: '',
      invoicePrefix: 'GST',
      estimatePrefix: 'EST',
      isActive: true,
    },
  });

  const { register: shopRegister, handleSubmit: shopHandleSubmit, reset: shopReset } = useForm<ShopForm>();
  const { register: taxRegister, handleSubmit: taxHandleSubmit, reset: taxReset } = useForm<TaxForm>();

  const loadSettingsData = async () => {
    setLoading(true);
    try {
      const [branchData, seqData, shopDoc, taxDoc] = await Promise.all([
        fetchCollection<Branch>('branches'),
        fetchCollection<NumberSequence>('numberSequences'),
        fetchDoc<ShopForm>('shops', 'shop_1'),
        fetchDoc<TaxForm>('settings', 'tax_config'),
      ]);
      setBranches(branchData);
      setSequences(seqData);
      const nextDrafts: Record<string, { prefix: string; nextNumber: number | string }> = {};
      for (const branch of branchData) {
        for (const series of ['gst_invoice', 'rough_estimate'] as const) {
          const matched = seqData.find((s) => s.branchId === branch.id && s.series === series);
          nextDrafts[`${branch.id}:${series}`] = {
            prefix: matched
              ? matched.prefix ?? ''
              : series === 'gst_invoice'
              ? branch.invoicePrefix ?? ''
              : branch.estimatePrefix ?? '',
            nextNumber: (Number(matched?.lastNumber) || 0) + 1,
          };
        }
      }
      for (const s of seqData) {
        nextDrafts[`${s.branchId}:${s.series}`] = {
          prefix: s.prefix ?? '',
          nextNumber: (Number(s.lastNumber) || 0) + 1,
        };
      }
      setSeqEdits(nextDrafts);
      if (shopDoc) shopReset(shopDoc);
      if (taxDoc) taxReset(taxDoc);
    } catch {
      toast.error('Failed to load settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!dataReady) return;
    loadSettingsData();
  }, [dataReady]);

  const handleNewBranch = () => {
    setEditingBranch(null);
    branchReset({
      name: '',
      address: '',
      city: '',
      state: 'Maharashtra',
      stateCode: '27',
      phone: '',
      email: '',
      gstin: '',
      invoicePrefix: 'GST',
      estimatePrefix: 'EST',
      isActive: true,
    });
    setShowBranchModal(true);
  };

  const handleEditBranch = (branch: Branch) => {
    setEditingBranch(branch);
    branchReset(branch);
    setShowBranchModal(true);
  };

  const onBranchSubmit = async (data: Partial<Branch>) => {
    if (savingBranch) return;
    const ok = await confirm({
      title: editingBranch ? 'Confirm Update Branch' : 'Confirm Create Branch',
      message: editingBranch
        ? `Save changes to branch "${data.name}"?`
        : `Create new branch "${data.name}"?`,
      confirmLabel: editingBranch ? 'Update Branch' : 'Create Branch',
    });
    if (!ok) return;
    setSavingBranch(true);
    try {
      const now = new Date();
      if (editingBranch) {
        await updateDocument('branches', editingBranch.id, { ...data, updatedAt: now });
        const invPref = (data.invoicePrefix || '').trim();
        const estPref = (data.estimatePrefix || '').trim();
        const invSeq = sequences.find(
          (s) => s.branchId === editingBranch.id && s.series === 'gst_invoice'
        );
        const estSeq = sequences.find(
          (s) => s.branchId === editingBranch.id && s.series === 'rough_estimate'
        );
        if (invSeq) {
          await updateDocument('numberSequences', invSeq.id, { prefix: invPref, updatedAt: now });
        }
        if (estSeq) {
          await updateDocument('numberSequences', estSeq.id, { prefix: estPref, updatedAt: now });
        }
        toast.success('Branch updated!');
      } else {
        const newBranchId = await addDocument('branches', { ...data, createdAt: now, updatedAt: now });
        await addDocument('numberSequences', {
          branchId: newBranchId,
          series: 'gst_invoice',
          prefix: (data.invoicePrefix || '').trim(),
          lastNumber: 0,
          updatedAt: now,
        });
        await addDocument('numberSequences', {
          branchId: newBranchId,
          series: 'rough_estimate',
          prefix: (data.estimatePrefix || '').trim(),
          lastNumber: 0,
          updatedAt: now,
        });
        toast.success('Branch created!');
      }
      setShowBranchModal(false);
      setEditingBranch(null);
      await loadSettingsData();
      await refreshBranches();
    } catch {
      toast.error('Failed to save branch');
    } finally {
      setSavingBranch(false);
    }
  };

  const isMainBranch = (branch: Branch) =>
    branch.id === 'branch_1' || branch.name.trim().toLowerCase().startsWith('main branch');

  const handleDeleteBranch = async (branch: Branch) => {
    if (deletingBranchId) return;
    if (isMainBranch(branch)) {
      toast.error('Main Branch cannot be deleted');
      return;
    }
    if (branches.length <= 1) {
      toast.error('At least one branch must remain');
      return;
    }
    const ok = await confirm({
      title: 'Delete Branch',
      message: `Are you sure you want to delete "${branch.name}"? This action cannot be undone.`,
      confirmLabel: 'Delete Branch',
      variant: 'danger',
    });
    if (!ok) return;
    setDeletingBranchId(branch.id);
    try {
      await deleteDocument('branches', branch.id);
      toast.success(`Branch "${branch.name}" deleted`);
      await loadSettingsData();
      await refreshBranches();
    } catch {
      toast.error('Failed to delete branch');
    } finally {
      setDeletingBranchId(null);
    }
  };

  const handleSaveSequence = async (seq: {
    id?: string;
    branchId: string;
    series: NumberSequence['series'];
    prefix: string;
    lastNumber: number;
  }) => {
    const key = `${seq.branchId}:${seq.series}`;
    if (savingSeqKey) return;
    const draft = seqEdits[key] || {
      prefix: seq.prefix ?? '',
      nextNumber: (Number(seq.lastNumber) || 0) + 1,
    };
    const cleanPrefix = (draft.prefix || '').trim();
    const nextNum = Math.floor(Number(draft.nextNumber) || 0);
    if (nextNum < 1) {
      toast.error('Next number must be at least 1');
      return;
    }
    const newLastNumber = nextNum - 1;
    const branchName = branches.find((b) => b.id === seq.branchId)?.name || seq.branchId;
    const preview = formatSequentialBillNumber(cleanPrefix, nextNum);

    const ok = await confirm({
      title: 'Confirm Update Numbering Series',
      message: `Set "${seq.series}" for ${branchName} to continue from "${preview}" (Prefix: ${cleanPrefix || 'None'}, Next #: ${nextNum})?`,
      confirmLabel: 'Save Numbering',
    });
    if (!ok) return;

    setSavingSeqKey(key);
    try {
      const now = new Date();
      if (seq.id) {
        await updateDocument('numberSequences', seq.id, {
          prefix: cleanPrefix,
          lastNumber: newLastNumber,
          updatedAt: now,
        });
      } else {
        await addDocument('numberSequences', {
          branchId: seq.branchId,
          series: seq.series,
          prefix: cleanPrefix,
          lastNumber: newLastNumber,
          updatedAt: now,
        });
      }

      if (seq.series === 'gst_invoice') {
        await updateDocument('branches', seq.branchId, {
          invoicePrefix: cleanPrefix,
          updatedAt: now,
        });
      } else if (seq.series === 'rough_estimate') {
        await updateDocument('branches', seq.branchId, {
          estimatePrefix: cleanPrefix,
          updatedAt: now,
        });
      }

      toast.success(`Updated! Next bill number: ${preview}`);
      await loadSettingsData();
    } catch {
      toast.error('Failed to save numbering series');
    } finally {
      setSavingSeqKey(null);
    }
  };

  const onShopSubmit = async (data: ShopForm) => {
    if (savingShop) return;
    const ok = await confirm({
      title: 'Confirm Save Shop Details',
      message: `Update shop details for "${data.name}"?`,
      confirmLabel: 'Save Shop Details',
    });
    if (!ok) return;
    setSavingShop(true);
    try {
      await saveDocument('shops', 'shop_1', { ...data, updatedAt: new Date() });
      toast.success('Shop details saved!');
    } catch {
      toast.error('Failed to save shop details');
    } finally {
      setSavingShop(false);
    }
  };

  const onTaxSubmit = async (data: TaxForm) => {
    if (savingTax) return;
    const ok = await confirm({
      title: 'Confirm Save Tax Configuration',
      message: 'Save updated GST & tax configuration?',
      confirmLabel: 'Save Tax Configuration',
    });
    if (!ok) return;
    setSavingTax(true);
    try {
      await saveDocument('settings', 'tax_config', { ...data, updatedAt: new Date() });
      toast.success('Tax configuration saved!');
    } catch {
      toast.error('Failed to save tax configuration');
    } finally {
      setSavingTax(false);
    }
  };

  return (
    <MainLayout pageLoading={loading} loadingLabel="Settings">
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl lg:text-3xl font-heading font-semibold text-[var(--color-charcoal)]">
            Settings
          </h1>
          <p className="text-[var(--color-charcoal-light)] mt-1">
            Configure branches, shop details, tax, and numbering series
          </p>
        </div>

        <div className="card">
          <div className="border-b border-[var(--color-border)]">
            <nav className="flex gap-1 px-4 overflow-x-auto overflow-y-hidden" role="tablist">
              {[
                { id: 'branches', label: 'Branches', icon: Building2 },
                { id: 'shop', label: 'Shop Details', icon: Store },
                { id: 'tax', label: 'Tax & GST', icon: CreditCard },
                { id: 'numbering', label: 'Numbering Series', icon: Hash },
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
                <span>Loading settings...</span>
              </div>
            ) : (
              <>
                {activeTab === 'branches' && (
                  <div className="p-6 space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">Branch Management</h2>
                      <button onClick={handleNewBranch} className="btn-primary">
                        <Plus className="w-4 h-4" />
                        Add Branch
                      </button>
                    </div>

                    <div className="table-container">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Branch Name</th>
                            <th>Address</th>
                            <th>City / State</th>
                            <th>Contact</th>
                            <th>GSTIN</th>
                            <th>Prefixes</th>
                            <th>Status</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {branchesPagination.paginatedItems.map((branch) => (
                            <tr key={branch.id}>
                              <td className="font-medium">{branch.name}</td>
                              <td>{branch.address}</td>
                              <td>
                                {branch.city}, {branch.state}
                              </td>
                              <td>
                                <div className="text-sm">{branch.phone}</div>
                                <div className="text-xs text-[var(--color-charcoal-light)]">{branch.email}</div>
                              </td>
                              <td className="font-mono text-sm">{branch.gstin}</td>
                              <td>
                                <span className="badge-primary">{branch.invoicePrefix}</span>
                                <span className="badge-primary ml-1">{branch.estimatePrefix}</span>
                              </td>
                              <td>
                                {branch.isActive ? (
                                  <span className="badge-success">Active</span>
                                ) : (
                                  <span className="badge-neutral">Inactive</span>
                                )}
                              </td>
                              <td>
                                <div className="flex items-center gap-1">
                                  <button
                                    onClick={() => handleEditBranch(branch)}
                                    disabled={deletingBranchId === branch.id}
                                    className="btn-ghost p-1.5"
                                    aria-label="Edit branch"
                                    title="Edit branch"
                                  >
                                    <Edit className="w-4 h-4" />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteBranch(branch)}
                                    disabled={deletingBranchId === branch.id || isMainBranch(branch) || branches.length <= 1}
                                    className="btn-ghost p-1.5 text-[var(--color-error)] hover:bg-red-50 disabled:opacity-40"
                                    aria-label="Delete branch"
                                    title={
                                      isMainBranch(branch)
                                        ? 'Main Branch cannot be deleted'
                                        : branches.length <= 1
                                        ? 'At least one branch is required'
                                        : 'Delete branch'
                                    }
                                  >
                                    {deletingBranchId === branch.id ? (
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
                        currentPage={branchesPagination.currentPage}
                        totalItems={branchesPagination.totalItems}
                        pageSize={branchesPagination.pageSize}
                        onPageChange={branchesPagination.setCurrentPage}
                        onPageSizeChange={branchesPagination.setPageSize}
                        itemLabel="branches"
                      />
                    </div>
                  </div>
                )}

                {activeTab === 'shop' && (
                  <form onSubmit={shopHandleSubmit(onShopSubmit)} className="p-6 space-y-6 max-w-3xl">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="label">Shop Name *</label>
                        <input {...shopRegister('name')} className="input" />
                      </div>
                      <div>
                        <label className="label">Invoice Tagline</label>
                        <input
                          {...shopRegister('tagline')}
                          className="input"
                          placeholder="FINE GOLD • PLATINUM • DIAMOND STUDIO"
                        />
                      </div>
                      <div>
                        <label className="label">Default Bill PDF Template</label>
                        <select {...shopRegister('defaultBillTemplate')} className="input">
                          <option value="midnight_navy">Midnight Navy &amp; Gold</option>
                          <option value="royal_maroon">Royal Maroon &amp; Ivory</option>
                        </select>
                      </div>
                      <div>
                        <label className="label">Website</label>
                        <input {...shopRegister('website')} className="input" />
                      </div>
                      <div>
                        <label className="label">Phone</label>
                        <input {...shopRegister('phone')} className="input" />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="label">Address *</label>
                        <textarea {...shopRegister('address')} className="input" rows={2} />
                      </div>
                      <div>
                        <label className="label">Email</label>
                        <input {...shopRegister('email')} className="input" type="email" />
                      </div>
                      <div>
                        <label className="label">Bank Name</label>
                        <input {...shopRegister('bankDetails.bankName')} className="input" placeholder="e.g. HDFC Bank" />
                      </div>
                      <div>
                        <label className="label">Bank Branch</label>
                        <input {...shopRegister('bankDetails.branch')} className="input" placeholder="e.g. Main Market Branch" />
                      </div>
                      <div>
                        <label className="label">Account Holder Name</label>
                        <input {...shopRegister('bankDetails.accountName')} className="input" placeholder="e.g. Sandeep Jewellers" />
                      </div>
                      <div>
                        <label className="label">Account Number</label>
                        <input {...shopRegister('bankDetails.accountNumber')} className="input" />
                      </div>
                      <div>
                        <label className="label">IFSC Code</label>
                        <input {...shopRegister('bankDetails.ifsc')} className="input" />
                      </div>
                      <div>
                        <label className="label">UPI ID</label>
                        <input {...shopRegister('bankDetails.upiId')} className="input" placeholder="yourshop@upi" />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="label">Invoice Footer</label>
                        <textarea
                          {...shopRegister('invoiceFooter')}
                          className="input"
                          rows={2}
                          placeholder="e.g., Thank you for shopping with us! Visit again."
                        />
                        <p className="text-xs text-[var(--color-charcoal-light)] mt-1">
                          Shown at the bottom of both GST Invoices and Rough Bills.
                        </p>
                      </div>
                      <div className="sm:col-span-2">
                        <label className="label">Terms & Conditions</label>
                        <textarea
                          {...shopRegister('terms')}
                          className="input"
                          rows={3}
                          placeholder="e.g., 1. Goods once sold will not be taken back.&#10;2. Subject to local jurisdiction."
                        />
                        <p className="text-xs text-[var(--color-charcoal-light)] mt-1">
                          Shown on both GST Tax Invoices and Rough Bills (preview &amp; PDF).
                        </p>
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button type="submit" disabled={savingShop} className="btn-primary">
                        {savingShop ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                        {savingShop ? 'Saving...' : 'Save Shop Details'}
                      </button>
                    </div>
                  </form>
                )}

                {activeTab === 'tax' && (
                  <form onSubmit={taxHandleSubmit(onTaxSubmit)} className="p-6 space-y-6 max-w-4xl">
                    {[
                      { category: 'Gold Jewellery', key: 'gold' as const, hsn: '7113' },
                      { category: 'Silver Jewellery', key: 'silver' as const, hsn: '7113' },
                      { category: 'Diamond Jewellery', key: 'diamond' as const, hsn: '7102' },
                      { category: 'Making Charges', key: 'making' as const, hsn: '9988' },
                    ].map((item) => (
                      <div key={item.key} className="card p-4">
                        <div className="mb-3">
                          <h3 className="font-semibold text-[var(--color-charcoal)]">{item.category}</h3>
                          <p className="text-sm text-[var(--color-charcoal-light)]">HSN: {item.hsn}</p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div>
                            <label className="label">CGST (%)</label>
                            <input
                              type="number"
                              step="0.01"
                              {...taxRegister(`gstRates.${item.key}.cgst`, { valueAsNumber: true })}
                              className="input"
                            />
                          </div>
                          <div>
                            <label className="label">SGST (%)</label>
                            <input
                              type="number"
                              step="0.01"
                              {...taxRegister(`gstRates.${item.key}.sgst`, { valueAsNumber: true })}
                              className="input"
                            />
                          </div>
                          <div>
                            <label className="label">IGST (%)</label>
                            <input
                              type="number"
                              step="0.01"
                              {...taxRegister(`gstRates.${item.key}.igst`, { valueAsNumber: true })}
                              className="input"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                    <div className="max-w-sm">
                      <label className="label">Place of Supply State Code</label>
                      <select {...taxRegister('placeOfSupply')} className="input">
                        {STATES.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.code} - {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg flex items-start gap-2">
                      <AlertTriangle className="w-5 h-5 text-[var(--color-warning)] flex-shrink-0 mt-0.5" />
                      <p className="text-sm text-[var(--color-charcoal-light)]">
                        Verify GST rates with your tax advisor before finalizing invoices.
                      </p>
                    </div>
                    <div className="flex justify-end">
                      <button type="submit" disabled={savingTax} className="btn-primary">
                        {savingTax ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                        {savingTax ? 'Saving...' : 'Save Tax Configuration'}
                      </button>
                    </div>
                  </form>
                )}

                {activeTab === 'numbering' && (
                  <div className="p-6 space-y-4">
                    <div>
                      <h2 className="text-lg font-semibold text-[var(--color-charcoal)]">
                        Document Numbering Series
                      </h2>
                      <p className="text-xs text-[var(--color-charcoal-light)] mt-1">
                        Set an optional prefix and the <strong>Next Number</strong> to continue billing from. Format: <code>PREFIX-NUMBER</code> when prefix is provided, or <code>NUMBER</code> only when prefix is blank.
                      </p>
                    </div>
                    <div className="table-container">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Branch</th>
                            <th>Series</th>
                            <th>Prefix (Optional)</th>
                            <th>Continue From (Next #)</th>
                            <th>Next Bill Preview</th>
                            <th className="text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sequencesPagination.paginatedItems.map((seq) => {
                            const key = `${seq.branchId}:${seq.series}`;
                            const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
                              gst_invoice: FileText,
                              rough_estimate: FileText,
                              order: ClipboardList,
                              kitty_token: Coins,
                              girvi: Gavel,
                              payment: CreditCard,
                            };
                            const seriesLabelMap: Record<string, string> = {
                              gst_invoice: 'GST Invoice',
                              rough_estimate: 'Rough Estimate',
                              order: 'Custom Order',
                              kitty_token: 'Kitty Token',
                              girvi: 'Girvi Record',
                              payment: 'Payment Receipt',
                            };
                            const Icon = iconMap[seq.series] || FileText;
                            const draft = seqEdits[key] || {
                              prefix: seq.prefix ?? '',
                              nextNumber: (Number(seq.lastNumber) || 0) + 1,
                            };
                            const previewNum = Math.max(
                              1,
                              Math.floor(Number(draft.nextNumber) || 1)
                            );
                            const preview = formatSequentialBillNumber(draft.prefix, previewNum);

                            return (
                              <tr key={seq.id || key}>
                                <td className="font-medium">
                                  {branches.find((b) => b.id === seq.branchId)?.name || seq.branchId}
                                </td>
                                <td>
                                  <div className="flex items-center gap-2 font-medium">
                                    <Icon className="w-4 h-4 text-[var(--color-primary)] shrink-0" />
                                    <span>{seriesLabelMap[seq.series] || seq.series}</span>
                                  </div>
                                </td>
                                <td>
                                  <input
                                    type="text"
                                    value={draft.prefix}
                                    onChange={(e) =>
                                      setSeqEdits((prev) => ({
                                        ...prev,
                                        [key]: { ...draft, prefix: e.target.value },
                                      }))
                                    }
                                    placeholder="None (Number only)"
                                    className="input font-mono text-sm w-40 !py-1.5"
                                  />
                                </td>
                                <td>
                                  <input
                                    type="number"
                                    min={1}
                                    step={1}
                                    value={draft.nextNumber}
                                    onChange={(e) =>
                                      setSeqEdits((prev) => ({
                                        ...prev,
                                        [key]: {
                                          ...draft,
                                          nextNumber:
                                            e.target.value === ''
                                              ? ''
                                              : Math.max(0, parseInt(e.target.value, 10) || 0),
                                        },
                                      }))
                                    }
                                    className="input font-mono text-sm text-right w-28 !py-1.5"
                                  />
                                </td>
                                <td>
                                  <span className="badge badge-primary font-mono">{preview}</span>
                                </td>
                                <td className="text-right">
                                  <button
                                    type="button"
                                    disabled={savingSeqKey === key}
                                    onClick={() => handleSaveSequence(seq)}
                                    className="btn-primary text-xs py-1.5 px-3"
                                  >
                                    {savingSeqKey === key ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Save className="w-3.5 h-3.5" />
                                    )}
                                    Save
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      <Pagination
                        currentPage={sequencesPagination.currentPage}
                        totalItems={sequencesPagination.totalItems}
                        pageSize={sequencesPagination.pageSize}
                        onPageChange={sequencesPagination.setCurrentPage}
                        onPageSizeChange={sequencesPagination.setPageSize}
                        itemLabel="series"
                      />
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {showBranchModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="bg-white rounded-lg shadow-[var(--shadow-strong)] max-w-2xl w-full max-h-[90vh] overflow-y-auto">
              <form onSubmit={branchHandleSubmit(onBranchSubmit)} className="p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-[var(--color-border)] pb-4">
                  <h2 className="text-xl font-heading font-semibold text-[var(--color-charcoal)]">
                    {editingBranch ? 'Edit Branch' : 'Add New Branch'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setShowBranchModal(false);
                      setEditingBranch(null);
                    }}
                    className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)]"
                  >
                    <X className="w-6 h-6" />
                  </button>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="label">Branch Name *</label>
                    <input
                      {...branchRegister('name', { required: 'Branch name is required' })}
                      className={cn('input', branchErrors.name && 'input-error')}
                    />
                  </div>
                  <div>
                    <label className="label">Address *</label>
                    <textarea {...branchRegister('address', { required: true })} className="input" rows={2} />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="label">City *</label>
                      <input {...branchRegister('city', { required: true })} className="input" />
                    </div>
                    <div>
                      <label className="label">State *</label>
                      <select
                        {...branchRegister('state', {
                          required: true,
                          onChange: (e) => {
                            const matched = STATES.find((s) => s.name === e.target.value);
                            if (matched) {
                              branchSetValue('stateCode', matched.code, { shouldValidate: true });
                            }
                          },
                        })}
                        className="input"
                      >
                        {STATES.map((s) => (
                          <option key={s.code} value={s.name}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="label">State Code *</label>
                      <input {...branchRegister('stateCode', { required: true })} className="input font-mono" />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="label">Phone</label>
                      <input {...branchRegister('phone')} className="input" />
                    </div>
                    <div>
                      <label className="label">Email</label>
                      <input {...branchRegister('email')} className="input" type="email" />
                    </div>
                  </div>
                  <div>
                    <label className="label">GSTIN</label>
                    <input {...branchRegister('gstin')} className="input font-mono" />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="label">Invoice Prefix (Optional)</label>
                      <input {...branchRegister('invoicePrefix')} className="input font-mono" placeholder="Leave blank for number only" />
                    </div>
                    <div>
                      <label className="label">Estimate Prefix (Optional)</label>
                      <input {...branchRegister('estimatePrefix')} className="input font-mono" placeholder="Leave blank for number only" />
                    </div>
                  </div>
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      {...branchRegister('isActive')}
                      className="w-4 h-4 text-[var(--color-primary)] border-[var(--color-border)] rounded"
                    />
                    <span className="text-sm text-[var(--color-charcoal)]">Active Branch</span>
                  </label>
                </div>

                <div className="flex justify-end gap-3 border-t border-[var(--color-border)] pt-4">
                  <button
                    type="button"
                    disabled={savingBranch}
                    onClick={() => {
                      setShowBranchModal(false);
                      setEditingBranch(null);
                    }}
                    className="btn-secondary"
                  >
                    Cancel
                  </button>
                  <button type="submit" disabled={savingBranch} className="btn-primary">
                    {savingBranch ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {editingBranch ? 'Updating...' : 'Creating...'}
                      </>
                    ) : editingBranch ? (
                      'Update Branch'
                    ) : (
                      'Create Branch'
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </MainLayout>
  );
}
