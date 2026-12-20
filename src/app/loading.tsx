import React from 'react';
import { Loader2 } from 'lucide-react';

export default function AppLoading() {
  return (
    <div className="min-h-screen bg-[var(--color-cloud)] text-[var(--color-charcoal)] flex items-center justify-center p-4">
      <div className="bg-white border border-[var(--color-border)] rounded-2xl shadow-[var(--shadow-medium)] px-8 py-6 flex flex-col items-center gap-3 text-center">
        <div className="w-11 h-11 rounded-xl bg-[var(--color-graphite-deep)] flex items-center justify-center shadow-sm">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--color-sunshine)]" />
        </div>
        <p className="text-sm font-medium text-[var(--color-charcoal-light)]">Loading...</p>
      </div>
    </div>
  );
}
