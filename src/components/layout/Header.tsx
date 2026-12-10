// Header Component - Responsive fixed header with CSS breakpoint offsets
'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut, User, Menu, ChevronDown, Building2, Search, X, RefreshCw } from 'lucide-react';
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
        'no-print fixed top-0 right-0 left-0 z-40 h-16 bg-white border-b border-[var(--color-border)] transition-all duration-300 ease-out',
        'shadow-[var(--shadow-soft)]',
        sidebarCollapsed ? 'lg:left-16' : 'lg:left-64'
      )}
    >
      <div className="flex items-center justify-between h-full px-3 sm:px-4 lg:px-6 gap-2 sm:gap-4">
        {/* Mobile menu button + title */}
        <div className="flex items-center gap-2 lg:hidden min-w-0">
          <button
            onClick={onMenuClick}
            className="p-2 rounded-md text-[var(--color-charcoal-light)] hover:bg-[var(--color-warm-gray)] transition-colors flex-shrink-0"
            aria-label="Open menu"
          >
            <Menu className="w-6 h-6" />
          </button>
          <span className="font-heading font-semibold text-[var(--color-charcoal)] truncate text-base">
            Sandeep Jewellers
          </span>
        </div>

        {/* Desktop: Branch indicator + Search */}
        <div className="hidden lg:flex items-center gap-3 flex-1 min-w-0 max-w-3xl">
          <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 bg-[var(--color-champagne)] rounded-lg text-sm flex-shrink-0">
            <Building2 className="w-4 h-4 text-[var(--color-antique-gold)] flex-shrink-0" />
            <span className="font-medium text-[var(--color-charcoal)] truncate max-w-[170px]">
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
              className="w-full pl-10 pr-14 py-2 rounded-lg border border-[var(--color-border)] bg-white text-[var(--color-charcoal)] placeholder-[var(--color-placeholder)] transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-antique-gold)] focus:border-transparent text-sm"
              aria-label="Global search"
            />
            <svg
              className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-charcoal-light)]"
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
            <kbd className="absolute right-3 top-1/2 -translate-y-1/2 hidden sm:block px-2 py-0.5 text-xs bg-[var(--color-warm-gray)] rounded text-[var(--color-charcoal-light)]">
              ⌘K
            </kbd>
          </div>
        </div>

        {/* Right actions */}
        <div className="flex items-center gap-1 sm:gap-2 flex-shrink-0">
          <button
            type="button"
            onClick={() => setShowMobileSearch((prev) => !prev)}
            className="lg:hidden p-2 rounded-lg text-[var(--color-charcoal-light)] hover:bg-[var(--color-warm-gray)] transition-colors"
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
            className="p-2 rounded-lg text-[var(--color-charcoal-light)] hover:bg-[var(--color-warm-gray)] transition-colors"
            title="Sync Latest Data"
            aria-label="Sync Latest Data"
          >
            <RefreshCw className={cx('w-4 h-4', syncing && 'animate-spin')} />
          </button>

          <div className="relative" ref={userMenuRef}>
            <button
              onClick={() => setShowUserMenu(!showUserMenu)}
              className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-[var(--color-warm-gray)] transition-colors"
              aria-label="User menu"
              aria-expanded={showUserMenu}
            >
              <div className="w-8 h-8 rounded-full bg-[var(--color-champagne)] flex items-center justify-center flex-shrink-0">
                <User className="w-5 h-5 text-[var(--color-antique-gold)]" />
              </div>
              <span className="hidden sm:block text-sm font-medium text-[var(--color-charcoal)] max-w-[140px] truncate">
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
                className="absolute right-0 mt-2 w-56 bg-white rounded-lg border border-[var(--color-border)] shadow-[var(--shadow-strong)] py-1 animate-slide-down z-50"
                role="menu"
              >
                <div className="px-4 py-3 border-b border-[var(--color-border)]">
                  <p className="text-sm font-medium text-[var(--color-charcoal)] truncate">
                    {user?.displayName || 'Owner'}
                  </p>
                  <p className="text-xs text-[var(--color-charcoal-light)] truncate">{user?.email}</p>
                  <p className="text-[11px] uppercase tracking-wider text-[var(--color-antique-gold)] mt-1">
                    {user?.role || 'owner'}
                  </p>
                </div>
                <button
                  onClick={() => {
                    setShowUserMenu(false);
                    router.push('/settings');
                  }}
                  className="w-full flex items-center gap-2 px-4 py-2 text-sm text-[var(--color-charcoal)] hover:bg-[var(--color-warm-gray)]"
                  role="menuitem"
                >
                  <User className="w-4 h-4" />
                  Account & Settings
                </button>
                <hr className="my-1 border-[var(--color-border)]" />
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
                  className="w-full flex items-center gap-2 px-4 py-2 text-sm text-[var(--color-error)] hover:bg-[var(--color-warm-gray)]"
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
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-[var(--color-border)] bg-white text-[var(--color-charcoal)] placeholder-[var(--color-placeholder)] focus:outline-none focus:ring-2 focus:ring-[var(--color-antique-gold)] text-sm"
              autoFocus
            />
          </div>
        </div>
      )}
    </header>
  );
}
