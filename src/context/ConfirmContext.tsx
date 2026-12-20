'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger' | 'warning';
}

interface ConfirmContextValue {
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const ConfirmContext = createContext<ConfirmContextValue | undefined>(undefined);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((result: boolean) => void) | null>(null);

  const closeWith = useCallback((result: boolean) => {
    setOptions(null);
    const resolve = resolverRef.current;
    resolverRef.current = null;
    if (resolve) resolve(result);
  }, []);

  const confirm = useCallback((opts: ConfirmOptions) => {
    if (resolverRef.current) {
      resolverRef.current(false);
    }
    setOptions(opts);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  useEffect(() => {
    if (!options) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeWith(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [options, closeWith]);

  const variant = options?.variant || 'primary';

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      {options && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0F141E]/60 backdrop-blur-sm p-3 sm:p-4 animate-fade-in"
          onClick={() => closeWith(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
        >
          <div
            className="bg-white rounded-2xl shadow-[var(--shadow-xl)] border border-[var(--color-border)] max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden animate-scale-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[var(--color-border-light)] bg-[#FAFBFD] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={cn(
                    'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
                    variant === 'danger'
                      ? 'bg-[var(--color-error-light)] text-[var(--color-error)] border border-[#FECDD3]'
                      : variant === 'warning'
                      ? 'bg-[var(--color-warning-light)] text-[var(--color-warning)] border border-[#FDE68A]'
                      : 'bg-[var(--color-graphite-deep)] text-[var(--color-sunshine)]'
                  )}
                >
                  {variant === 'primary' ? (
                    <CheckCircle2 className="w-5 h-5" />
                  ) : (
                    <AlertTriangle className="w-5 h-5" />
                  )}
                </div>
                <h3
                  id="confirm-dialog-title"
                  className="text-lg font-heading font-semibold text-[var(--color-charcoal)] truncate"
                >
                  {options.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => closeWith(false)}
                className="p-1 rounded-lg text-[var(--color-charcoal-light)] hover:text-[var(--color-error)] hover:bg-[var(--color-warm-gray)] transition-colors shrink-0"
                aria-label="Close confirmation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-4 overflow-y-auto">
              <p className="text-sm text-[var(--color-text-secondary)] leading-relaxed">
                {options.message}
              </p>
            </div>

            <div className="px-5 py-3.5 border-t border-[var(--color-border-light)] bg-[#FAFBFD] flex flex-wrap justify-end gap-2.5">
              <button
                type="button"
                onClick={() => closeWith(false)}
                className="btn-secondary"
              >
                {options.cancelLabel || 'Cancel'}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => closeWith(true)}
                className={variant === 'danger' ? 'btn-danger' : 'btn-primary'}
              >
                {options.confirmLabel || 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmContextValue {
  const ctx = useContext(ConfirmContext);
  if (!ctx) {
    throw new Error('useConfirm must be used within a ConfirmProvider');
  }
  return ctx;
}
