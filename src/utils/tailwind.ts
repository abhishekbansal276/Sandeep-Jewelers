// Tailwind CSS class utilities - pre-built class strings for consistent styling
// Use these instead of custom @apply classes which don't work in Tailwind v4

export const classes = {
  // Buttons
  btn: 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed',
  btnPrimary: 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed bg-[var(--color-antique-gold)] text-white hover:bg-[var(--color-gold-accent)] focus-visible:ring-[var(--color-antique-gold)]',
  btnSecondary: 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed bg-[var(--color-champagne)] text-[var(--color-charcoal)] hover:bg-[var(--color-border)] focus-visible:ring-[var(--color-border)]',
  btnOutline: 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed border-2 border-[var(--color-antique-gold)] text-[var(--color-antique-gold)] hover:bg-[var(--color-antique-gold)] hover:text-white focus-visible:ring-[var(--color-antique-gold)]',
  btnGhost: 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed text-[var(--color-charcoal-light)] hover:bg-[var(--color-warm-gray)] focus-visible:ring-[var(--color-warm-gray)]',
  btnDanger: 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed bg-[var(--color-error)] text-white hover:opacity-90 focus-visible:ring-[var(--color-error)]',

  // Inputs
  input: 'w-full px-3 py-2 rounded-md border border-[var(--color-border)] bg-white text-[var(--color-charcoal)] placeholder-[var(--color-placeholder)] transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-antique-gold)] focus:border-transparent disabled:bg-[var(--color-warm-gray)] disabled:cursor-not-allowed',
  inputError: 'border-[var(--color-error)] focus:ring-[var(--color-error)]',

  // Form
  label: 'block text-sm font-medium text-[var(--color-charcoal)] mb-1',
  checkbox: 'w-4 h-4 text-[var(--color-primary)] border-[var(--color-border)] rounded focus:ring-2 focus:ring-[var(--color-primary)]',

  // Cards
  card: 'card',
  cardHeader: 'card-header',
  cardBody: 'card-body',
  cardFooter: 'card-footer',

  // Tables
  tableContainer: 'table-container',
  table: 'table',
  tableTh: 'px-4 py-3.5 text-left text-xs uppercase tracking-wider font-semibold text-[var(--color-charcoal)] bg-[var(--color-cream)] border-b border-[var(--color-border)]',
  tableTd: 'px-4 py-3.5 border-b border-[var(--color-border-light)] text-[var(--color-charcoal-light)]',
  tableTrHover: 'transition-colors duration-150 hover:bg-[var(--color-brand-lighter)]',

  // Badges
  badge: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium',
  badgePrimary: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--color-champagne)] text-[var(--color-antique-gold)]',
  badgeSuccess: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-50 text-[var(--color-success)]',
  badgeWarning: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-50 text-[var(--color-warning)]',
  badgeError: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-50 text-[var(--color-error)]',
  badgeInfo: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-50 text-[var(--color-info)]',
  badgeNeutral: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[var(--color-warm-gray)] text-[var(--color-charcoal-light)]',

  // Common layouts
  flexCenter: 'flex items-center justify-center',
  flexBetween: 'flex items-center justify-between',
  flexGap2: 'flex items-center gap-2',
  flexGap3: 'flex items-center gap-3',
  flexGap4: 'flex items-center gap-4',
} as const;

// Helper to combine classes
export function cx(...classNames: (string | boolean | undefined | null | Record<string, boolean>)[]): string {
  return classNames
    .flatMap((c) => {
      if (typeof c === 'string') return c;
      if (typeof c === 'object' && c !== null) {
        return Object.entries(c)
          .filter(([, v]) => v)
          .map(([k]) => k);
      }
      return [];
    })
    .join(' ');
}