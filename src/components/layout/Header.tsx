// Header Component - Responsive fixed header with CSS breakpoint offsets
'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut, User, Menu, ChevronDown, Building2, Search, X, RefreshCw, Plus } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useConfirm } from '@/context/ConfirmContext';
import { forceSyncAllData } from '@/lib/firestore-helpers';
import { cx } from '@/utils/tailwind';

interface HeaderProps {
  sidebarCollapsed?: boolean;
  onMenuClick?: () => void;
}

export function Header({ sidebarCollapsed = false, onMenuClick }: HeaderProps) {
  const router = useRouter();
  const { user, branches, branchId, logout } = useAuth();
  const { confirm } = useConfirm();
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showMobileSearch, setShowMobileSearch] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [searchText, setSearchText] = useState('');
  const userMenuRef = useRef<HTMLDivElement>(null);

  const activeBranchName =
    branches.find((b) => b.id === branchId)?.name || branches[0]?.name || 'All Branches';

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setShowUserMenu(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchText.trim()) {
      setShowMobileSearch(false);
      router.push(`/customers?q=${encodeURIComponent(searchText.trim())}`);
    }
  };

  return (
    <header
      className={cx(
        'no-print fixed top-0 right-0 left-0 z-40 h-16 bg-white/85 backdrop-blur-xl border-b border-[var(--color-border)] transition-all duration-300 ease-out',
        'shadow-[0_1px_3px_rgba(15,23,42,0.04)]',
        sidebarCollapsed ? 'lg:left-16' : 'lg:left-64'
      )}
    >
      <div className="flex items-center justify-between h-full px-3 sm:px-4 lg:px-6 gap-2 sm:gap-4">
        {/* Mobile menu button + title */}
        <div className="flex items-center gap-2 lg:hidden min-w-0">
          <button
            onClick={onMenuClick}
            className="p-2 rounded-xl text-[var(--color-charcoal)] hover:bg-[var(--color-cloud-mist)] transition-colors flex-shrink-0"
            aria-label="Open menu"
          >
            <Menu className="w-6 h-6" />
          </button>
          <div className="w-7 h-7 rounded-lg bg-[var(--color-graphite-deep)] flex items-center justify-center flex-shrink-0">
            <span className="text-[var(--color-sunshine)] font-heading font-bold text-sm">S</span>
          </div>
          <span className="font-heading font-semibold text-[var(--color-graphite)] truncate text-base">
            Sandeep Jewellers
          </span>
        </div>

        {/* Desktop: Branch indicator + Search */}
        <div className="hidden lg:flex items-center gap-3 flex-1 min-w-0 max-w-3xl">
          <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 bg-[var(--color-graphite)] text-white rounded-xl text-xs font-medium shadow-xs flex-shrink-0">
            <Building2 className="w-3.5 h-3.5 text-[var(--color-sunshine)] flex-shrink-0" />
            <span className="truncate max-w-[170px]">
              {activeBranchName}
            </span>
          </div>

          <div className="flex-1 min-w-0 relative">
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search customers, products, bills, orders... (⌘K)"
              className="w-full pl-10 pr-14 py-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-cloud)] text-[var(--color-charcoal)] placeholder-[var(--color-placeholder)] transition-all duration-200 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-sunshine)]/50 focus:border-[#D9A300] text-sm"
              aria-label="Global search"
            />
            <svg
              className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-charcoal-light)]"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
            <kbd className="absolute right-3 top-1/2 -translate-y-1/2 hidden sm:block px-2 py-0.5 text-[11px] font-medium bg-white border border-[var(--color-border)] rounded-md text-[var(--color-charcoal-light)] shadow-2xs">
              ⌘K
            </kbd>
          </div>
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 flex-shrink-0">
          <Link
            href="/billing"
            className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-br from-[#FFD633] to-[#F5B800] text-[#131720] border border-[#EAB308] text-xs font-semibold shadow-2xs hover:from-[#FFE055] hover:to-[#FFC400] hover:shadow-[var(--shadow-sunshine)] transition-all"
          >
            <Plus className="w-3.5 h-3.5" />
            New Bill
          </Link>

          <button
            type="button"
            onClick={() => setShowMobileSearch((prev) => !prev)}
            className="lg:hidden p-2 rounded-xl text-[var(--color-charcoal-light)] hover:bg-[var(--color-cloud-mist)] transition-colors"
            aria-label={showMobileSearch ? 'Close search' : 'Open search'}
          >
            {showMobileSearch ? <X className="w-5 h-5" /> : <Search className="w-5 h-5" />}
          </button>

          <button
            type="button"
            disabled={syncing}
            onClick={async () => {
              setSyncing(true);
              try {
                await forceSyncAllData();
                window.location.reload();
              } finally {
                setSyncing(false);
              }
            }}
            className="p-2 rounded-xl border border-transparent text-[var(--color-charcoal-light)] hover:bg-[var(--color-cloud-mist)] hover:text-[var(--color-graphite)] hover:border-[var(--color-border)] transition-all"
            title="Sync Latest Data"
            aria-label="Sync Latest Data"
          >
            <RefreshCw className={cx('w-4 h-4', syncing && 'animate-spin text-[var(--color-sunshine-ink)]')} />
          </button>

          <div className="relative" ref={userMenuRef}>
            <button
              onClick={() => setShowUserMenu(!showUserMenu)}
              className="flex items-center gap-2 p-1 pr-2 rounded-xl border border-transparent hover:bg-[var(--color-cloud-mist)] hover:border-[var(--color-border)] transition-all"
              aria-label="User menu"
              aria-expanded={showUserMenu}
            >
              <div className="w-8 h-8 rounded-lg bg-[var(--color-graphite)] flex items-center justify-center flex-shrink-0 shadow-2xs">
                <User className="w-4 h-4 text-[var(--color-sunshine)]" />
              </div>
              <span className="hidden sm:block text-sm font-semibold text-[var(--color-graphite)] max-w-[140px] truncate">
                {user?.displayName || user?.email || 'Owner'}
              </span>
              <ChevronDown
                className={cx(
                  'w-4 h-4 text-[var(--color-charcoal-light)] hidden sm:block transition-transform',
                  showUserMenu && 'rotate-180'
                )}
              />
            </button>

            {showUserMenu && (
              <div
                className="absolute right-0 mt-2 w-60 bg-white rounded-xl border border-[var(--color-border)] shadow-[var(--shadow-strong)] py-1.5 animate-slide-down z-50"
                role="menu"
              >
                <div className="px-4 py-3 border-b border-[var(--color-border-light)] bg-[#FAFBFD] rounded-t-xl">
                  <p className="text-sm font-semibold text-[var(--color-graphite)] truncate">
                    {user?.displayName || 'Owner'}
                  </p>
                  <p className="text-xs text-[var(--color-charcoal-light)] truncate">{user?.email}</p>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-[var(--color-sunshine)] text-[var(--color-graphite-deep)] mt-2">
                    {user?.role || 'owner'}
                  </span>
                </div>
                <div className="py-1">
                  <button
                    onClick={() => {
                      setShowUserMenu(false);
                      router.push('/settings');
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-sm font-medium text-[var(--color-graphite)] hover:bg-[var(--color-cloud)] transition-colors"
                    role="menuitem"
                  >
                    <User className="w-4 h-4 text-[var(--color-charcoal-light)]" />
                    Account & Settings
                  </button>
                </div>
                <hr className="my-1 border-[var(--color-border-light)]" />
                <button
                  onClick={async () => {
                    setShowUserMenu(false);
                    const ok = await confirm({
                      title: 'Confirm Sign Out',
                      message: 'Are you sure you want to sign out of Sandeep Jewellers ERP?',
                      confirmLabel: 'Sign Out',
                      variant: 'danger',
                    });
                    if (ok) {
                      await logout();
                    }
                  }}
                  className="w-full flex items-center gap-2.5 px-4 py-2 text-sm font-medium text-[var(--color-error)] hover:bg-[var(--color-error-light)]/50 transition-colors"
                  role="menuitem"
                >
                  <LogOut className="w-4 h-4" />
                  Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile collapsible global search bar */}
      {showMobileSearch && (
        <div className="lg:hidden border-t border-[var(--color-border)] bg-white px-3 py-2.5 shadow-[var(--shadow-soft)]">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-charcoal-light)] pointer-events-none" />
            <input
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search customers, products, bills..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-cloud)] text-[var(--color-charcoal)] placeholder-[var(--color-placeholder)] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[var(--color-sunshine)]/60 text-sm"
              autoFocus
            />
          </div>
        </div>
      )}
    </header>
  );
}
