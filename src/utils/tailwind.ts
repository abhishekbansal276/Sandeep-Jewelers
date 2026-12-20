// Tailwind CSS class utilities - pre-built class strings for consistent styling
// Use these instead of custom @apply classes which don't work in Tailwind v4

export const classes = {
  // Buttons
  btn: 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-[10px] font-semibold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed',
  btnPrimary: 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-[10px] font-semibold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed bg-gradient-to-br from-[#FFD633] to-[#F5B800] text-[#131720] border border-[#EAB308] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_2px_8px_rgba(245,184,0,0.25)] hover:from-[#FFE055] hover:to-[#FFC400] hover:shadow-[var(--shadow-sunshine)] focus-visible:ring-[var(--color-sunshine)]',
  btnSecondary: 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-[10px] font-semibold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed bg-white text-[var(--color-graphite)] border border-[var(--color-border)] shadow-2xs hover:bg-[var(--color-cloud-mist)] hover:border-[#CBD3E1] focus-visible:ring-[var(--color-border)]',
  btnOutline: 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-[10px] font-semibold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed border-[1.5px] border-[var(--color-graphite)] text-[var(--color-graphite)] hover:bg-[var(--color-graphite)] hover:text-[var(--color-sunshine)] focus-visible:ring-[var(--color-sunshine)]',
  btnGhost: 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-[10px] font-medium transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed text-[var(--color-charcoal-light)] hover:bg-[var(--color-warm-gray)] hover:text-[var(--color-graphite-deep)] focus-visible:ring-[var(--color-warm-gray)]',
  btnDanger: 'inline-flex items-center justify-center gap-2 px-4 py-2 rounded-[10px] font-semibold transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed bg-[var(--color-error)] text-white hover:opacity-90 focus-visible:ring-[var(--color-error)]',

  // Inputs
  input: 'w-full px-3.5 py-2 rounded-[10px] border border-[var(--color-border)] bg-white text-[var(--color-charcoal)] placeholder-[var(--color-placeholder)] transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-sunshine)]/50 focus:border-[#D9A300] disabled:bg-[var(--color-cloud-mist)] disabled:cursor-not-allowed',
  inputError: 'border-[var(--color-error)] focus:ring-[var(--color-error)]',

  // Form
  label: 'block text-sm font-semibold text-[var(--color-text-secondary)] mb-1',
  checkbox: 'w-4 h-4 accent-[var(--color-graphite)] border-[var(--color-border)] rounded focus:ring-2 focus:ring-[var(--color-sunshine)]',

  // Cards
  card: 'card',
  cardHeader: 'card-header',
  cardBody: 'card-body',
  cardFooter: 'card-footer',

  // Tables
  tableContainer: 'table-container',
  table: 'table',
  tableTh: 'px-4 py-3.5 text-left text-[11px] uppercase tracking-wider font-bold text-[var(--color-text-muted)] bg-[#F6F8FB] border-b border-[var(--color-border)]',
  tableTd: 'px-4 py-3.5 border-b border-[var(--color-border-light)] text-[var(--color-text-secondary)]',
  tableTrHover: 'transition-colors duration-150 hover:bg-[var(--color-sunshine-whisper)]',

  // Badges
  badge: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border border-transparent',
  badgePrimary: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FFF6CC] text-[#92400E] border border-[#FDE68A]',
  badgeSuccess: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]',
  badgeWarning: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]',
  badgeError: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FFF1F2] text-[#BE123C] border border-[#FECDD3]',
  badgeInfo: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE]',
  badgeNeutral: 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0]',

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