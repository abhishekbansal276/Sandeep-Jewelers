// Sidebar Navigation Component - Responsive Desktop Fixed + Mobile Drawer
'use client';

import React, { forwardRef, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  ReceiptText,
  Users,
  CreditCard,
  Package,
  Hammer,
  Scale,
  Coins,
  Gavel,
  ClipboardList,
  Wrench,
  Landmark,
  Settings,
  ChevronLeft,
  ChevronRight,
  BarChart3,
  X,
  Loader2,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { cx } from '@/utils/tailwind';

const navigation = [
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Billing', href: '/billing', icon: ReceiptText },
  { name: 'Customers', href: '/customers', icon: Users },
  { name: 'Udhari / Khata', href: '/udhari', icon: CreditCard },
  { name: 'Inventory', href: '/inventory', icon: Package },
  { name: 'Karigars & Suppliers', href: '/karigars', icon: Hammer },
  { name: 'Gold Rates', href: '/gold-rates', icon: Scale },
  { name: 'Kitty', href: '/kitty', icon: Coins },
  { name: 'Girvi', href: '/girvi', icon: Gavel },
  { name: 'Orders', href: '/orders', icon: ClipboardList },
  { name: 'Repair', href: '/repair', icon: Wrench },
  { name: 'Payments', href: '/payments', icon: Landmark },
  { name: 'Reports', href: '/reports', icon: BarChart3 },
  { name: 'Settings', href: '/settings', icon: Settings },
];

interface SidebarProps {
  collapsed?: boolean;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar = forwardRef<HTMLDivElement, SidebarProps>(
  ({ collapsed = false, mobileOpen = false, onCloseMobile }, ref) => {
    const pathname = usePathname();
    const { branchId, branches, setBranchId } = useAuth();
    const [pendingHref, setPendingHref] = useState<string | null>(null);

    useEffect(() => {
      setPendingHref(null);
    }, [pathname]);

    const sidebarWidth = collapsed ? 'lg:w-16' : 'lg:w-64';

    return (
      <aside
        ref={ref}
        className={cx(
          'no-print fixed left-0 top-0 z-50 h-screen w-64 bg-white border-r border-[var(--color-border)] transition-all duration-300 ease-out flex flex-col',
          sidebarWidth,
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
          'lg:translate-x-0'
        )}
        aria-label="Main navigation"
        style={{ willChange: 'transform, width' }}
      >
        {/* Logo/Brand */}
        <div
          className={cx(
            'flex items-center justify-between h-16 px-4 border-b border-[var(--color-border)] flex-shrink-0',
            collapsed && 'lg:justify-center lg:px-2'
          )}
        >
          <Link
            href="/dashboard"
            className="flex items-center gap-2 min-w-0"
            aria-label="Sandeep Jewellers ERP Home"
            onClick={() => onCloseMobile?.()}
          >
            <div className="w-8 h-8 rounded-lg bg-[var(--color-antique-gold)] flex items-center justify-center flex-shrink-0">
              <span className="text-white font-heading font-bold text-lg">S</span>
            </div>
            <span
              className={cx(
                'font-heading font-semibold text-[var(--color-charcoal)] text-lg truncate',
                collapsed && 'lg:hidden'
              )}
            >
              Sandeep Jewellers
            </span>
          </Link>
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('sidebar:toggle'))}
            className="hidden lg:inline-flex p-1.5 rounded-md text-[var(--color-charcoal-light)] hover:bg-[var(--color-warm-gray)] transition-colors"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
          >
            {collapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
          </button>
          <button
            onClick={() => onCloseMobile?.()}
            className="lg:hidden p-1.5 rounded-md text-[var(--color-charcoal-light)] hover:bg-[var(--color-warm-gray)] transition-colors"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Branch Selector */}
        {branches.length > 0 && (
          <div className={cx('px-4 py-2.5 border-b border-[var(--color-border)] flex-shrink-0', collapsed && 'lg:hidden')}>
            <label
              htmlFor="branch-select"
              className="block text-[11px] font-medium text-[var(--color-charcoal-light)] uppercase tracking-wider mb-1"
            >
              Active Branch
            </label>
            <select
              id="branch-select"
              className="w-full px-2.5 py-1.5 rounded-md border border-[var(--color-border)] bg-white text-[var(--color-charcoal)] transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-antique-gold)] focus:border-transparent text-sm"
              value={branchId || branches[0]?.id || ''}
              onChange={(e) => setBranchId(e.target.value)}
            >
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-2 px-2" aria-label="Main navigation">
          <ul className="space-y-0.5" role="list">
            {navigation.map((item) => {
              const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
              const isNavigating = pendingHref === item.href && !isActive;
              const Icon = item.icon;
              return (
                <li key={item.name}>
                  <Link
                    href={item.href}
                    className={cx(
                      'flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200',
                      isActive || isNavigating
                        ? 'bg-[var(--color-champagne)] text-[var(--color-antique-gold)] shadow-[var(--shadow-soft)]'
                        : 'text-[var(--color-charcoal-light)] hover:bg-[var(--color-warm-gray)] hover:text-[var(--color-charcoal)]',
                      collapsed && 'lg:justify-center lg:px-2'
                    )}
                    aria-current={isActive ? 'page' : undefined}
                    title={collapsed ? item.name : undefined}
                    onClick={() => {
                      if (!isActive) {
                        setPendingHref(item.href);
                        window.dispatchEvent(
                          new CustomEvent('app:navigating', {
                            detail: { href: item.href, label: item.name },
                          })
                        );
                      }
                      onCloseMobile?.();
                    }}
                  >
                    {isNavigating ? (
                      <Loader2 className="w-4 h-4 flex-shrink-0 animate-spin" aria-hidden="true" />
                    ) : (
                      <Icon className="w-4 h-4 flex-shrink-0" aria-hidden="true" />
                    )}
                    <span className={cx('truncate', collapsed && 'lg:hidden')}>{item.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Footer */}
        <div className={cx('px-4 py-3 border-t border-[var(--color-border)] flex-shrink-0', collapsed && 'lg:hidden')}>
          <div className="text-xs text-[var(--color-charcoal-light)] text-center">
            Sandeep Jewellers ERP v1.0
          </div>
        </div>
      </aside>
    );
  }
);

Sidebar.displayName = 'Sidebar';
