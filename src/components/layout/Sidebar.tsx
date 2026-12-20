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

const navigationGroups = [
  {
    title: 'Core',
    items: [
      { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
      { name: 'Billing', href: '/billing', icon: ReceiptText },
      { name: 'Customers', href: '/customers', icon: Users },
      { name: 'Udhari / Khata', href: '/udhari', icon: CreditCard },
    ],
  },
  {
    title: 'Stock & Workshop',
    items: [
      { name: 'Inventory', href: '/inventory', icon: Package },
      { name: 'Karigars & Suppliers', href: '/karigars', icon: Hammer },
      { name: 'Gold Rates', href: '/gold-rates', icon: Scale },
      { name: 'Orders', href: '/orders', icon: ClipboardList },
      { name: 'Repair', href: '/repair', icon: Wrench },
    ],
  },
  {
    title: 'Schemes & Finance',
    items: [
      { name: 'Kitty', href: '/kitty', icon: Coins },
      { name: 'Girvi', href: '/girvi', icon: Gavel },
      { name: 'Payments', href: '/payments', icon: Landmark },
      { name: 'Reports', href: '/reports', icon: BarChart3 },
      { name: 'Settings', href: '/settings', icon: Settings },
    ],
  },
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
          'no-print fixed left-0 top-0 z-50 h-screen w-64 bg-gradient-to-b from-[#131720] via-[#171D29] to-[#10141C] text-white border-r border-[var(--color-graphite-border)] transition-all duration-300 ease-out flex flex-col shadow-[6px_0_32px_rgba(15,23,42,0.18)]',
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
            'flex items-center justify-between h-16 px-4 border-b border-white/[0.08] flex-shrink-0',
            collapsed && 'lg:justify-center lg:px-2'
          )}
        >
          <Link
            href="/dashboard"
            className="flex items-center gap-2.5 min-w-0 group"
            aria-label="Sandeep Jewellers ERP Home"
            onClick={() => onCloseMobile?.()}
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#FFD633] to-[#F5B800] flex items-center justify-center flex-shrink-0 shadow-[0_6px_18px_rgba(255,212,38,0.38)] ring-1 ring-white/30 transition-transform duration-200 group-hover:scale-105">
              <span className="text-[#131720] font-heading font-bold text-lg leading-none">
                S
              </span>
            </div>
            <div className={cx('min-w-0 flex flex-col', collapsed && 'lg:hidden')}>
              <span className="font-heading font-semibold text-white text-[15px] leading-tight truncate">
                Sandeep Jewellers
              </span>
              <span className="text-[10px] uppercase tracking-[0.16em] text-[#FFD633] font-semibold leading-tight mt-0.5">
                Jewellery ERP
              </span>
            </div>
          </Link>
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('sidebar:toggle'))}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-[#8D96A8] hover:text-white hover:bg-white/[0.08] transition-colors"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-expanded={!collapsed}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
          <button
            onClick={() => onCloseMobile?.()}
            className="lg:hidden p-1.5 rounded-lg text-[#8D96A8] hover:text-white hover:bg-white/[0.08] transition-colors"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Branch Selector */}
        {branches.length > 0 && (
          <div className={cx('px-4 py-3 border-b border-white/[0.08] flex-shrink-0', collapsed && 'lg:hidden')}>
            <label
              htmlFor="branch-select"
              className="block text-[10px] font-semibold text-[#7E889B] uppercase tracking-[0.14em] mb-1.5"
            >
              Active Branch
            </label>
            <select
              id="branch-select"
              className="w-full px-2.5 py-2 rounded-xl border border-white/[0.1] bg-white/[0.06] text-white transition-all duration-200 hover:bg-white/[0.09] focus:outline-none focus:ring-2 focus:ring-[#FFD426]/70 focus:border-[#FFD426] text-xs font-medium cursor-pointer"
              value={branchId || branches[0]?.id || ''}
              onChange={(e) => setBranchId(e.target.value)}
            >
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id} className="bg-[#191F2B] text-white">
                  {branch.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4" aria-label="Main navigation">
          {navigationGroups.map((group) => (
            <div key={group.title}>
              <p
                className={cx(
                  'px-3 mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#6E778B]',
                  collapsed && 'lg:hidden'
                )}
              >
                {group.title}
              </p>
              <ul className="space-y-1" role="list">
                {group.items.map((item) => {
                  const isActive = pathname === item.href || pathname.startsWith(item.href + '/');
                  const isNavigating = pendingHref === item.href && !isActive;
                  const Icon = item.icon;
                  return (
                    <li key={item.name}>
                      <Link
                        href={item.href}
                        className={cx(
                          'flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13.5px] transition-all duration-180',
                          isActive || isNavigating
                            ? 'bg-gradient-to-r from-[#FFD633] to-[#F5B800] text-[#131720] font-semibold shadow-[0_6px_18px_-4px_rgba(255,212,38,0.42)]'
                            : 'text-[#B2BAC9] font-medium hover:bg-white/[0.06] hover:text-white',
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
            </div>
          ))}
        </nav>

        {/* Footer */}
        <div className={cx('px-4 py-3 border-t border-white/[0.08] flex-shrink-0', collapsed && 'lg:hidden')}>
          <div className="flex items-center justify-center gap-2 text-[11px] font-medium text-[#7E889B]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#FFD426]" />
            <span>Sandeep Jewellers ERP v1.0</span>
          </div>
        </div>
      </aside>
    );
  }
);

Sidebar.displayName = 'Sidebar';
