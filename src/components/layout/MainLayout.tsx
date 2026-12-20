// Main Layout Component - Responsive Sidebar/Header without flex overflow
'use client';

import React, { useState, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { cx } from '@/utils/tailwind';
import { useAuth } from '@/context/AuthContext';
import { Loader2, AlertTriangle } from 'lucide-react';

interface MainLayoutProps {
  children: React.ReactNode;
  pageLoading?: boolean;
  loadingLabel?: string;
}

export function MainLayout({ children, pageLoading = false, loadingLabel }: MainLayoutProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { firebaseUser, loading, firestoreError } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [routeLoadingLabel, setRouteLoadingLabel] = useState<string | null>(null);

  useEffect(() => {
    setRouteLoadingLabel(null);
  }, [pathname]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const handleNavigating = (event: Event) => {
      const detail = (event as CustomEvent<{ href?: string; label?: string }>).detail;
      setRouteLoadingLabel(detail?.label || 'page');
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setRouteLoadingLabel(null), 4000);
    };
    window.addEventListener('app:navigating', handleNavigating);
    return () => {
      window.removeEventListener('app:navigating', handleNavigating);
      if (timer) clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth >= 1024) {
        setMobileSidebarOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const handleSidebarToggle = () => {
      setSidebarCollapsed((prev) => !prev);
    };
    window.addEventListener('sidebar:toggle', handleSidebarToggle);
    return () => window.removeEventListener('sidebar:toggle', handleSidebarToggle);
  }, []);

  useEffect(() => {
    if (!loading && !firebaseUser) {
      router.replace('/login');
    }
  }, [loading, firebaseUser, router]);

  if (loading || !firebaseUser) {
    return (
      <div className="min-h-screen bg-[var(--color-cloud)] text-[var(--color-charcoal)] flex items-center justify-center p-4">
        <div className="bg-white border border-[var(--color-border)] rounded-2xl shadow-[var(--shadow-medium)] px-8 py-7 flex flex-col items-center gap-3 text-center">
          <div className="w-11 h-11 rounded-xl bg-[var(--color-graphite-deep)] flex items-center justify-center shadow-sm">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--color-sunshine)]" />
          </div>
          <p className="text-sm font-medium text-[var(--color-charcoal-light)]">
            Checking authentication...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--color-cloud)] text-[var(--color-charcoal)] flex overflow-x-hidden">
      {/* Mobile sidebar overlay */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#14161B]/65 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar */}
      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      {/* Main content area */}
      <main
        className={cx(
          'min-h-screen min-w-0 w-full transition-all duration-300 ease-out flex-1 flex flex-col',
          'bg-[var(--color-ivory)]',
          sidebarCollapsed ? 'lg:ml-16' : 'lg:ml-64'
        )}
      >
        <Header
          sidebarCollapsed={sidebarCollapsed}
          onMenuClick={() => setMobileSidebarOpen(true)}
        />

        {(routeLoadingLabel || pageLoading) && (
          <div
            className={cx(
              'fixed top-16 right-0 left-0 z-30 h-1 bg-[var(--color-graphite)] overflow-hidden transition-all duration-300',
              sidebarCollapsed ? 'lg:left-16' : 'lg:left-64'
            )}
            aria-hidden="true"
          >
            <div className="h-full w-full bg-[var(--color-sunshine)] animate-pulse" />
          </div>
        )}

        <div
          className={cx(
            'flex-1 min-w-0 overflow-y-auto transition-all duration-300 ease-out',
            'pt-20',
            'px-4 sm:px-6 lg:px-8',
            'pb-8'
          )}
        >
          {firestoreError && (
            <div className="mb-4 p-4 rounded-lg border border-[var(--color-warning)] bg-[var(--color-warning-light)] text-[var(--color-charcoal)] flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[var(--color-warning)] flex-shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold">Connection Issue</p>
                <p className="text-[var(--color-charcoal-light)]">
                  Unable to sync store data right now. Please try again or refresh the page.
                </p>
              </div>
            </div>
          )}
          {routeLoadingLabel || pageLoading ? (
            <div className="min-h-[65vh] flex flex-col items-center justify-center p-6 text-center">
              <div className="bg-white border border-[var(--color-border)] rounded-2xl shadow-[var(--shadow-medium)] px-8 py-7 flex flex-col items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-[var(--color-graphite-deep)] flex items-center justify-center shadow-sm">
                  <Loader2 className="w-6 h-6 animate-spin text-[var(--color-sunshine)]" />
                </div>
                <div>
                  <p className="text-base font-semibold text-[var(--color-charcoal)]">
                    Loading {routeLoadingLabel || loadingLabel || 'page'}...
                  </p>
                  <p className="text-xs text-[var(--color-charcoal-light)] mt-1">
                    Please wait while records finish loading
                  </p>
                </div>
              </div>
            </div>
          ) : (
            children
          )}
        </div>
      </main>
    </div>
  );
}
