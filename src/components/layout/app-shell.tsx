'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  Check,
  Home,
  LogOut,
  Mail,
  Menu,
  MessageCircle,
  Moon,
  Settings,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { useTheme } from '@/components/theme/theme-provider';
import {
  type AppPageKey,
  canAccessPage,
  ROLE_LABELS,
} from '@/lib/ledger/permissions';
import {
  buildWhatsAppShareUrl,
  resolveAlertRecipients,
} from '@/lib/notifications/whatsapp-links';
import type {
  DataEnvironment,
  NotificationItem,
  StaffMember,
} from '@/lib/types/inventory';
import { cn, formatShortDate } from '@/lib/utils';

const NAV_ITEMS: Array<{
  pageKey: AppPageKey;
  href: string;
  label: string;
  icon: typeof Home;
  matchPrefixes?: string[];
}> = [
  { pageKey: 'overview', href: '/', label: 'Overview', icon: Home },
  {
    pageKey: 'inventory',
    href: '/inventory',
    label: 'My Inventory',
    icon: Boxes,
    matchPrefixes: ['/inventory', '/products'],
  },
  {
    pageKey: 'movement',
    href: '/movement',
    label: 'Stock Movement',
    icon: ArrowLeftRight,
    matchPrefixes: ['/movement', '/stock-in', '/stock-out', '/transactions'],
  },
  { pageKey: 'reports', href: '/reports', label: 'Reports', icon: BarChart3 },
  { pageKey: 'staff', href: '/staff', label: 'Staff', icon: Users },
  { pageKey: 'settings', href: '/settings', label: 'Settings', icon: Settings },
];

interface AppShellProps {
  environment: DataEnvironment;
  activeStaff: StaffMember;
  staffList: StaffMember[];
  initialNotifications?: NotificationItem[];
  children: React.ReactNode;
}

export function AppShell({
  environment,
  activeStaff,
  staffList,
  initialNotifications = [],
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, mounted, toggleTheme, syncStaffPreference } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [notifications, setNotifications] =
    useState<NotificationItem[]>(initialNotifications);
  const bellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNotifications(initialNotifications);
  }, [initialNotifications]);

  useEffect(() => {
    syncStaffPreference(activeStaff.id);
  }, [activeStaff.id, syncStaffPreference]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setBellOpen(false);
      }
    }
    if (bellOpen) {
      document.addEventListener('mousedown', handleOutside);
    }
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [bellOpen]);

  const allowedNavItems = React.useMemo(
    () => NAV_ITEMS.filter((item) => canAccessPage(activeStaff.role, item.pageKey)),
    [activeStaff.role]
  );
  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const alertRecipients = React.useMemo(
    () => resolveAlertRecipients(staffList),
    [staffList]
  );
  const themeTooltip =
    theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode';

  async function updateSession(payload: {
    staffId?: string;
    action?: 'sign_out';
  }) {
    setSwitching(true);
    try {
      if (payload.staffId) {
        syncStaffPreference(payload.staffId);
      }
      await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (payload.action === 'sign_out') {
        setMobileOpen(false);
        router.push('/welcome');
        router.refresh();
        return;
      }
      router.refresh();
    } finally {
      setSwitching(false);
    }
  }

  async function refreshNotifications() {
    const res = await fetch('/api/notifications');
    if (res.ok) {
      const json = (await res.json()) as { notifications: NotificationItem[] };
      setNotifications(json.notifications);
    }
  }

  async function markNotificationRead(id?: string) {
    const res = await fetch('/api/notifications', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(id ? { id } : { all: true }),
    });
    if (res.ok) {
      const json = (await res.json()) as { notifications: NotificationItem[] };
      setNotifications(json.notifications);
    }
  }

  const sidebarBody = (
    <div className="flex h-full flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)]">
      <div className="flex h-[68px] items-center justify-between px-4 border-b border-[var(--border-subtle)]">
        <Link href="/" className="flex items-center gap-3 min-w-0">
          <span className="inline-flex items-center rounded-xl border border-[var(--brand-logo-border)] bg-[var(--brand-logo-bg)] px-1.5 py-1 transition-colors">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/xtreme-cardz-logo.png"
              alt="Xtreme Cardz"
              width={1024}
              height={552}
              className="h-9 w-auto shrink-0 object-contain"
            />
          </span>
          <span className="border-l border-[var(--border-subtle)] pl-2.5 text-[11px] font-medium text-[var(--text-secondary)] leading-tight">
            Stock
            <br />
            Studio
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5">
        <ul className="space-y-1">
          {allowedNavItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/'
                ? pathname === '/'
                : item.matchPrefixes
                  ? item.matchPrefixes.some(
                    (p) => pathname === p || pathname.startsWith(`${p}/`)
                  )
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    'flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150',
                    active
                      ? 'bg-[var(--accent-soft-bg)] text-[var(--accent-primary)] shadow-2xs'
                      : 'text-[var(--text-nav)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  )}
                >
                  <Icon
                    className={cn(
                      'h-[18px] w-[18px] transition-colors',
                      active
                        ? 'text-[var(--accent-primary)]'
                        : 'text-[var(--text-secondary)]'
                    )}
                  />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="m-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft-bg)] text-xs font-semibold text-[var(--accent-primary)]">
              {activeStaff.fullName
                .split(' ')
                .map((n) => n[0])
                .slice(0, 2)
                .join('')}
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                {activeStaff.fullName}
              </div>
              <div className="truncate text-[11px] text-[var(--text-secondary)]">
                {ROLE_LABELS[activeStaff.role]}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={switching}
            onClick={() => updateSession({ action: 'sign_out' })}
            title="Switch Login Portal"
            aria-label="Switch Login Portal"
            data-testid="switch-portal-button"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-transparent text-[var(--text-secondary)] hover:border-[var(--border-subtle)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <aside className="hidden lg:block lg:w-[240px] lg:shrink-0">
        <div className="fixed inset-y-0 left-0 w-[240px] z-30">{sidebarBody}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[var(--overlay-scrim)] backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-[256px] max-w-[82vw] h-full z-10">
            {sidebarBody}
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 flex h-[64px] items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-topbar)] backdrop-blur-sm px-4 sm:px-7">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--status-green)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-green)]" />
              Live Store
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <div
              data-testid="active-staff-badge"
              className="hidden sm:flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
            >
              <span className="h-2 w-2 rounded-full bg-[var(--status-green)]" />
              <span>{activeStaff.fullName}</span>
              <span className="text-[var(--text-muted)]">·</span>
              <span className="text-[var(--text-secondary)]">
                {ROLE_LABELS[activeStaff.role]}
              </span>
            </div>

            <button
              type="button"
              disabled={switching}
              onClick={() => updateSession({ action: 'sign_out' })}
              data-testid="topbar-welcome-button"
              title="Switch Account via Welcome PIN Login"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 sm:px-3 text-xs font-medium text-[var(--text-nav)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] hover:border-[var(--accent-soft-border)] transition-colors"
            >
              <LogOut className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              <span className="hidden md:inline">Switch Account</span>
            </button>

            {/* Theme Toggle Button + Tooltip */}
            <div className="relative group">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={mounted ? themeTooltip : 'Toggle color theme'}
                title={mounted ? themeTooltip : 'Toggle color theme'}
                data-testid="theme-toggle"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-nav)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] hover:border-[var(--accent-soft-border)] transition-colors"
              >
                {!mounted ? (
                  <Moon className="h-4 w-4 opacity-70" />
                ) : theme === 'dark' ? (
                  <Sun className="h-4 w-4 text-[var(--status-orange)]" />
                ) : (
                  <Moon className="h-4 w-4 text-[var(--accent-primary)]" />
                )}
              </button>
              <span
                role="tooltip"
                className="pointer-events-none absolute right-0 top-full mt-2 whitespace-nowrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100 z-40"
              >
                {mounted ? themeTooltip : 'Toggle Theme'}
              </span>
            </div>

            {/* Notifications Bell Popover */}
            <div className="relative" ref={bellRef}>
              <button
                type="button"
                onClick={() => {
                  const next = !bellOpen;
                  setBellOpen(next);
                  if (next) refreshNotifications();
                }}
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-nav)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--status-orange-solid)] px-1 text-[10px] font-semibold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="absolute right-0 mt-2 w-[340px] max-w-[90vw] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-xl z-40 overflow-hidden animate-fade-up">
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
                    <div>
                      <div className="text-sm font-semibold text-[var(--text-primary)]">
                        Store Alerts
                      </div>
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        {notifications.length === 0
                          ? 'Everything looks healthy'
                          : `${unreadCount} unread · ${notifications.length} active`}
                      </div>
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => markNotificationRead()}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-soft-bg)]"
                      >
                        <Check className="h-3 w-3" />
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div className="max-h-[340px] overflow-y-auto divide-y divide-[var(--border-row)]">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[var(--text-secondary)]">
                        No low-stock or out-of-stock alerts right now.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={cn(
                            'p-3.5 transition-colors hover:bg-[var(--bg-hover)]',
                            !n.isRead && 'bg-[var(--accent-soft-bg)]/45'
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={cn(
                                    'h-2 w-2 rounded-full shrink-0',
                                    n.severity === 'critical'
                                      ? 'bg-[var(--status-danger)]'
                                      : 'bg-[var(--status-orange)]'
                                  )}
                                />
                                <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                                  {n.title}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                                {n.message}
                              </p>
                              {n.severity === 'critical' && (
                                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
                                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-card)] px-1.5 py-0.5 text-[var(--text-secondary)]">
                                    <Mail className="h-2.5 w-2.5" />
                                    {n.emailSent ? 'Emailed team' : 'Email pending'}
                                  </span>
                                  {n.whatsappSent ? (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-1.5 py-0.5 text-[var(--status-green)]">
                                      <MessageCircle className="h-2.5 w-2.5" />
                                      WhatsApp sent
                                    </span>
                                  ) : (
                                    alertRecipients.map((recipient) =>
                                      recipient.whatsappE164 ? (
                                        <a
                                          key={recipient.id}
                                          href={buildWhatsAppShareUrl(
                                            recipient.whatsappE164,
                                            `CRITICAL STOCK ALERT: ${n.title}\n${n.message}`
                                          )}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-0.5 rounded-md border border-[var(--status-green-border)] bg-[var(--bg-card)] px-1.5 py-0.5 font-medium text-[var(--status-green)] hover:bg-[var(--status-green-bg)]"
                                        >
                                          <MessageCircle className="h-2.5 w-2.5" />
                                          {recipient.fullName}
                                        </a>
                                      ) : null
                                    )
                                  )}
                                </div>
                              )}
                              <div className="mt-2 flex items-center gap-3 text-[11px]">
                                {n.variantId && (
                                  <Link
                                    href={`/movement?mode=in&variantId=${n.variantId}`}
                                    onClick={() => {
                                      markNotificationRead(n.id);
                                      setBellOpen(false);
                                    }}
                                    className="font-medium text-[var(--accent-primary)] hover:underline"
                                  >
                                    + Add Stock
                                  </Link>
                                )}
                                {n.variantId && (
                                  <Link
                                    href={`/products/${n.variantId}`}
                                    onClick={() => {
                                      markNotificationRead(n.id);
                                      setBellOpen(false);
                                    }}
                                    className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                  >
                                    View item
                                  </Link>
                                )}
                                <span className="ml-auto text-[var(--text-muted)]">
                                  {formatShortDate(n.createdAt)}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-7 max-w-[1280px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
