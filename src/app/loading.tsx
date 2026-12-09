import React from 'react';
import { Loader2 } from 'lucide-react';

export default function AppLoading() {
  return (
    <div className="min-h-screen bg-[var(--color-ivory)] text-[var(--color-charcoal)] flex items-center justify-center p-4">
      <div className="bg-white border border-[var(--color-border)] rounded-xl shadow-[var(--shadow-soft)] px-8 py-6 flex flex-col items-center gap-3 text-center">
        <Loader2 className="w-8 h-8 animate-spin text-[var(--color-antique-gold)]" />
        <p className="text-sm font-medium text-[var(--color-charcoal-light)]">Loading...</p>
      </div>
    </div>
  );
}
