'use client';

import React, { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Loader2, X } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { cn } from '@/utils/cn';
import { Karigar } from '@/types';
import { addDocument, updateDocument } from '@/lib/firestore-helpers';

interface KarigarFormValues {
  name: string;
  role: 'karigar' | 'supplier' | 'both';
  contact: string;
  address: string;
  itemsSuppliedText: string;
  outstanding: number;
  notes: string;
}

interface KarigarFormModalProps {
  isOpen: boolean;
  editingKarigar: Karigar | null;
  onClose: () => void;
  onSaved: (saved: Karigar, isEdit: boolean) => void;
}

/**
 * Reusable modal to create or edit a Karigar / Supplier record.
 */
export function KarigarFormModal({
  isOpen,
  editingKarigar,
  onClose,
  onSaved,
}: KarigarFormModalProps) {
  const [saving, setSaving] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<KarigarFormValues>({
    defaultValues: {
      name: '',
      role: 'karigar',
      contact: '',
      address: '',
      itemsSuppliedText: '',
      outstanding: 0,
      notes: '',
    },
  });

  useEffect(() => {
    if (!isOpen) return;
    if (editingKarigar) {
      reset({
        name: editingKarigar.name || '',
        role: editingKarigar.role || 'karigar',
        contact: editingKarigar.contact || '',
        address: editingKarigar.address || '',
        itemsSuppliedText: (editingKarigar.itemsSupplied || []).join(', '),
        outstanding: Number(editingKarigar.outstanding) || 0,
        notes: editingKarigar.notes || '',
      });
    } else {
      reset({
        name: '',
        role: 'karigar',
        contact: '',
        address: '',
        itemsSuppliedText: '',
        outstanding: 0,
        notes: '',
      });
    }
  }, [isOpen, editingKarigar, reset]);

  if (!isOpen) return null;

  const handleSave = async (data: KarigarFormValues) => {
    if (saving) return;
    setSaving(true);
    try {
      const now = new Date();
      const itemsSupplied = (data.itemsSuppliedText || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const basePayload = {
        name: data.name.trim(),
        role: data.role,
        contact: data.contact.trim(),
        address: (data.address || '').trim(),
        itemsSupplied,
        outstanding: Math.max(0, Number(data.outstanding) || 0),
        notes: (data.notes || '').trim(),
        updatedAt: now,
      };

      if (editingKarigar) {
        await updateDocument('karigars', editingKarigar.id, basePayload);
        const updated: Karigar = {
          ...editingKarigar,
          ...basePayload,
        };
        toast.success(`${updated.name} updated`);
        onSaved(updated, true);
      } else {
        const newDoc = {
          ...basePayload,
          purchaseHistory: [],
          weightSummary: 0,
          valueSummary: 0,
          createdAt: now,
        };
        const id = await addDocument('karigars', newDoc);
        const created: Karigar = {
          id,
          ...newDoc,
        };
        toast.success(`${created.name} added`);
        onSaved(created, false);
      }
      onClose();
    } catch {
      toast.error(editingKarigar ? 'Failed to update entry' : 'Failed to create entry');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-3 sm:p-4">
      <div className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden">
        <form onSubmit={handleSubmit(handleSave)} className="flex flex-col min-h-0 max-h-[90vh]">
          <div className="flex items-center justify-between border-b border-[var(--color-border)] px-5 py-4 shrink-0">
            <h2 className="text-lg font-heading font-semibold text-[var(--color-charcoal)]">
              {editingKarigar ? 'Edit Karigar / Supplier' : 'New Karigar / Supplier'}
            </h2>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="text-[var(--color-charcoal-light)] hover:text-[var(--color-error)] p-1"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-5 overflow-y-auto space-y-4 flex-1 min-h-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <label className="label">Name *</label>
                <input
                  {...register('name', { required: 'Name is required' })}
                  className={cn('input', errors.name && 'input-error')}
                  placeholder="e.g., Ramesh Gold Karigar or Shree Jewels"
                />
                {errors.name && (
                  <p className="text-xs text-[var(--color-error)] mt-1">{errors.name.message}</p>
                )}
              </div>

              <div>
                <label className="label">Type *</label>
                <select {...register('role', { required: true })} className="input">
                  <option value="karigar">Karigar</option>
                  <option value="supplier">Supplier</option>
                  <option value="both">Both (Karigar & Supplier)</option>
                </select>
              </div>

              <div>
                <label className="label">Contact / Mobile *</label>
                <input
                  {...register('contact', {
                    required: 'Contact number is required',
                    minLength: { value: 10, message: 'Enter valid 10+ digit contact' },
                  })}
                  className={cn('input', errors.contact && 'input-error')}
                  placeholder="9876543210"
                />
                {errors.contact && (
                  <p className="text-xs text-[var(--color-error)] mt-1">{errors.contact.message}</p>
                )}
              </div>

              <div className="sm:col-span-2">
                <label className="label">Items Supplied / Specialization</label>
                <input
                  {...register('itemsSuppliedText')}
                  className="input"
                  placeholder="e.g., Gold Rings, Chains, Necklaces (comma separated)"
                />
              </div>

              <div>
                <label className="label">Outstanding Balance (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  {...register('outstanding', { valueAsNumber: true, min: 0 })}
                  className="input"
                  placeholder="0"
                />
              </div>

              <div>
                <label className="label">Address / Workshop</label>
                <input
                  {...register('address')}
                  className="input"
                  placeholder="Zaveri Bazaar, Mumbai"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="label">Notes</label>
                <textarea
                  {...register('notes')}
                  className="input"
                  rows={2}
                  placeholder="Wastage terms, making rates, bank/UPI details..."
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 border-t border-[var(--color-border)] bg-[var(--color-ivory)]/60 px-5 py-3.5 shrink-0">
            <button type="button" disabled={saving} onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving...
                </>
              ) : editingKarigar ? (
                'Update'
              ) : (
                'Create'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
