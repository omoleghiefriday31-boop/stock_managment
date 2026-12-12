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
  Menu,
  RefreshCw,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { ROLE_LABELS } from '@/lib/ledger/permissions';
import type {
  DataEnvironment,
  NotificationItem,
  StaffMember,
} from '@/lib/types/inventory';
import { cn, formatShortDate } from '@/lib/utils';

const NAV_ITEMS = [
  { href: '/', label: 'Overview', icon: Home },
  {
    href: '/inventory',
    label: 'My Inventory',
    icon: Boxes,
    matchPrefixes: ['/inventory', '/products'],
  },
  {
    href: '/movement',
    label: 'Stock Movement',
    icon: ArrowLeftRight,
    matchPrefixes: ['/movement', '/stock-in', '/stock-out', '/transactions'],
  },
  { href: '/reports', label: 'Reports', icon: BarChart3 },
  { href: '/staff', label: 'Staff', icon: Users },
  { href: '/settings', label: 'Settings', icon: Settings },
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

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  async function updateSession(payload: {
    environment?: DataEnvironment;
    staffId?: string;
    action?: 'reset_demo';
  }) {
    setSwitching(true);
    try {
      await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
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
    <div className="flex h-full flex-col bg-white border-r border-[#E7EAF0]">
      <div className="flex h-[68px] items-center justify-between px-4 border-b border-[#E7EAF0]">
        <Link href="/" className="flex items-center gap-3 min-w-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/xtreme-cardz-logo.png"
            alt="Xtreme Cardz"
            width={1024}
            height={552}
            className="h-10 w-auto shrink-0 object-contain"
          />
          <span className="border-l border-[#E7EAF0] pl-2.5 text-[11px] font-medium text-[#748096] leading-tight">
            Stock
            <br />
            Studio
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-lg p-1.5 text-[#748096] hover:bg-[#F7F8FC]"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5">
        <ul className="space-y-1">
          {NAV_ITEMS.map((item) => {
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
                      ? 'bg-[#EEF2FF] text-[#4263EB] shadow-2xs'
                      : 'text-[#526077] hover:bg-[#F7F8FC] hover:text-[#172033]'
                  )}
                >
                  <Icon
                    className={cn(
                      'h-[18px] w-[18px] transition-colors',
                      active ? 'text-[#4263EB]' : 'text-[#748096]'
                    )}
                  />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="m-3 rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] p-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-xs font-semibold text-[#4263EB]">
            {activeStaff.fullName
              .split(' ')
              .map((n) => n[0])
              .slice(0, 2)
              .join('')}
          </div>
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-[#172033]">
              {activeStaff.fullName}
            </div>
            <div className="truncate text-[11px] text-[#748096]">
              {ROLE_LABELS[activeStaff.role]}
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F7F8FC]">
      <aside className="hidden lg:block lg:w-[240px] lg:shrink-0">
        <div className="fixed inset-y-0 left-0 w-[240px] z-30">{sidebarBody}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#172033]/35 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-[256px] max-w-[82vw] h-full z-10">
            {sidebarBody}
          </div>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 flex h-[64px] items-center justify-between gap-3 border-b border-[#E7EAF0] bg-white/95 backdrop-blur-sm px-4 sm:px-7">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-xl border border-[#E7EAF0] p-2 text-[#172033] hover:bg-[#F7F8FC]"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="inline-flex items-center rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] p-1">
              <button
                type="button"
                disabled={switching}
                onClick={() => updateSession({ environment: 'demo' })}
                className={cn(
                  'rounded-lg px-3 py-1 text-xs font-medium transition-all',
                  environment === 'demo'
                    ? 'bg-white text-[#D77A27] shadow-2xs border border-[#FED7AA]'
                    : 'text-[#748096] hover:text-[#172033]'
                )}
              >
                Demo Store
              </button>
              <button
                type="button"
                disabled={switching}
                onClick={() => updateSession({ environment: 'production' })}
                className={cn(
                  'rounded-lg px-3 py-1 text-xs font-medium transition-all',
                  environment === 'production'
                    ? 'bg-white text-[#168653] shadow-2xs border border-[#BDE8D3]'
                    : 'text-[#748096] hover:text-[#172033]'
                )}
              >
                Live Store
              </button>
            </div>

            {environment === 'demo' && (
              <button
                type="button"
                disabled={switching}
                onClick={() => updateSession({ action: 'reset_demo' })}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-[#E7EAF0] bg-white px-2.5 py-1.5 text-xs font-medium text-[#748096] hover:text-[#172033] hover:bg-[#F7F8FC] transition-colors"
                title="Restore sample inventory"
              >
                <RefreshCw className={cn('h-3 w-3', switching && 'animate-spin')} />
                Reset Sample
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <select
              aria-label="Acting staff member"
              disabled={switching}
              value={activeStaff.id}
              onChange={(e) => updateSession({ staffId: e.target.value })}
              className="hidden sm:block rounded-xl border border-[#E7EAF0] bg-[#F7F8FC] px-3 py-1.5 text-xs font-medium text-[#172033] hover:bg-white focus:border-[#4263EB] focus:outline-none transition-colors"
            >
              {staffList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} · {ROLE_LABELS[s.role]}
                </option>
              ))}
            </select>

            {/* Notifications Bell Popover */}
            <div className="relative" ref={bellRef}>
              <button
                type="button"
                onClick={() => {
                  const next = !bellOpen;
                  setBellOpen(next);
                  if (next) refreshNotifications();
                }}
                className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[#E7EAF0] bg-white text-[#526077] hover:bg-[#F7F8FC] hover:text-[#172033] transition-colors"
                aria-label="Notifications"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#D77A27] px-1 text-[10px] font-semibold text-white">
                    {unreadCount}
                  </span>
                )}
              </button>

              {bellOpen && (
                <div className="absolute right-0 mt-2 w-[340px] max-w-[90vw] rounded-2xl border border-[#E7EAF0] bg-white shadow-lg z-40 overflow-hidden animate-fade-up">
                  <div className="flex items-center justify-between border-b border-[#E7EAF0] px-4 py-3">
                    <div>
                      <div className="text-sm font-semibold text-[#172033]">
                        Store Alerts
                      </div>
                      <div className="text-[11px] text-[#748096]">
                        {notifications.length === 0
                          ? 'Everything looks healthy'
                          : `${unreadCount} unread · ${notifications.length} active`}
                      </div>
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => markNotificationRead()}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-[#4263EB] hover:bg-[#EEF2FF]"
                      >
                        <Check className="h-3 w-3" />
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div className="max-h-[340px] overflow-y-auto divide-y divide-[#F1F4FA]">
                    {notifications.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#748096]">
                        No low-stock or out-of-stock alerts right now.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={cn(
                            'p-3.5 transition-colors hover:bg-[#F7F8FC]',
                            !n.isRead && 'bg-[#EEF2FF]/35'
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={cn(
                                    'h-2 w-2 rounded-full shrink-0',
                                    n.severity === 'critical'
                                      ? 'bg-[#DC4444]'
                                      : 'bg-[#D77A27]'
                                  )}
                                />
                                <span className="truncate text-xs font-semibold text-[#172033]">
                                  {n.title}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-[#748096]">
                                {n.message}
                              </p>
                              <div className="mt-2 flex items-center gap-3 text-[11px]">
                                {n.variantId && (
                                  <Link
                                    href={`/movement?mode=in&variantId=${n.variantId}`}
                                    onClick={() => {
                                      markNotificationRead(n.id);
                                      setBellOpen(false);
                                    }}
                                    className="font-medium text-[#4263EB] hover:underline"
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
                                    className="text-[#748096] hover:text-[#172033]"
                                  >
                                    View item
                                  </Link>
                                )}
                                <span className="ml-auto text-[#94A3B8]">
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

        {environment === 'demo' && (
          <div className="border-b border-[#FED7AA] bg-[#FFF7ED] px-4 sm:px-7 py-1.5 text-xs text-[#9A3412] flex items-center justify-between">
            <span>
              <strong>Demo Store Mode:</strong> Browsing sample materials. Switch to <strong>Live Store</strong> anytime for real production inventory.
            </span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-7 max-w-[1280px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
