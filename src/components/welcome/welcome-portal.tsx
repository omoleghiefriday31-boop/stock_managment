'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Check,
  ChevronRight,
  Loader2,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { useTheme } from '@/components/theme/theme-provider';
import { ROLE_LABELS } from '@/lib/ledger/permissions';
import type { StaffMember } from '@/lib/types/inventory';
import { cn } from '@/lib/utils';

type LoginPortalType = 'admin' | 'staff';
type PortalStep = 'role' | 'profile' | 'entering';

interface WelcomePortalProps {
  staffList: StaffMember[];
  initialStaffId: string;
}

interface ShowcaseSlide {
  src: string;
  alt: string;
  eyebrow: string;
  caption: string;
  objectPosition: string;
  trimSocialChrome?: boolean;
}

const SHOWCASE_SLIDES: ShowcaseSlide[] = [
  {
    src: '/welcome-slide-1.jpg',
    alt: 'Xtreme Cardz signature custom business cards',
    eyebrow: '01 · Craft & Precision',
    caption: 'Smart finishes and bespoke corporate cards, tracked down to every unit.',
    objectPosition: 'center center',
  },
  {
    src: '/welcome-slide-2.jpg',
    alt: 'Xtreme Cardz executive loyalty and membership cards',
    eyebrow: '02 · Executive Editions',
    caption: 'Monitor metal, NFC, RFID, and custom loyalty stock with live low-level alerts.',
    objectPosition: 'center center',
  },
  {
    src: '/welcome-slide-3.jpg',
    alt: 'Xtreme Cardz printed PVC and smart NFC cards',
    eyebrow: '03 · Audit-Ready Operations',
    caption: 'Every receipt, issue, and balance movement attributed in real time.',
    objectPosition: 'center 28%',
    trimSocialChrome: true,
  },
];

const SLIDE_INTERVAL_MS = 6500;

const ADMIN_PORTAL_ROLES = new Set([
  'administrator',
  'inventory_manager',
  'management',
]);

export function WelcomePortal({
  staffList,
  initialStaffId,
}: WelcomePortalProps) {
  const router = useRouter();
  const { theme, mounted, toggleTheme, syncStaffPreference } = useTheme();

  const activeMembers = useMemo(
    () => staffList.filter((m) => m.isActive),
    [staffList]
  );

  const [step, setStep] = useState<PortalStep>('role');
  const [portalType, setPortalType] = useState<LoginPortalType>('admin');
  const [selectedStaffId, setSelectedStaffId] = useState<string>(initialStaffId);
  const [activeSlide, setActiveSlide] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % SHOWCASE_SLIDES.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);

  const adminStaff = useMemo(
    () => activeMembers.filter((m) => ADMIN_PORTAL_ROLES.has(m.role)),
    [activeMembers]
  );
  const storeStaff = useMemo(
    () => activeMembers.filter((m) => !ADMIN_PORTAL_ROLES.has(m.role)),
    [activeMembers]
  );

  const visibleProfiles = useMemo(() => {
    const list = portalType === 'admin' ? adminStaff : storeStaff;
    return list.length > 0 ? list : activeMembers;
  }, [portalType, adminStaff, storeStaff, activeMembers]);

  const selectedMember = useMemo(
    () =>
      visibleProfiles.find((m) => m.id === selectedStaffId) ??
      visibleProfiles[0] ??
      activeMembers[0],
    [visibleProfiles, selectedStaffId, activeMembers]
  );

  function choosePortalType(type: LoginPortalType) {
    setErrorMsg(null);
    setPortalType(type);
    const group = type === 'admin' ? adminStaff : storeStaff;
    const pool = group.length > 0 ? group : activeMembers;
    const keepCurrent = pool.find((m) => m.id === selectedStaffId);
    const nextStaff = keepCurrent ?? pool[0];
    if (nextStaff) {
      setSelectedStaffId(nextStaff.id);
    }
    setStep('profile');
  }

  async function handleEnterWorkspace() {
    if (!selectedMember) return;
    setErrorMsg(null);
    setSubmitting(true);
    setStep('entering');
    try {
      syncStaffPreference(selectedMember.id);
      const res = await fetch('/api/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staffId: selectedMember.id,
          environment: 'production',
          portalEntered: true,
        }),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(err?.error ?? 'Unable to open workspace.');
      }
      router.push('/');
      router.refresh();
    } catch (err) {
      setStep('profile');
      setSubmitting(false);
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not sign into workspace.'
      );
    }
  }

  const themeTooltip =
    theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode';
  const currentSlide = SHOWCASE_SLIDES[activeSlide] ?? SHOWCASE_SLIDES[0];

  return (
    <div className="min-h-screen w-full bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:grid lg:grid-cols-12">
      {/* LEFT STAGE (Desktop 50% Split): Full-bleed 4:5 editorial showcase stage */}
      <aside className="relative hidden overflow-hidden bg-[#0B0E14] lg:col-span-6 lg:flex lg:flex-col lg:justify-between">
        {/* Slowly crossfading showcase photography matching the vertical stage */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {SHOWCASE_SLIDES.map((slide, idx) => {
            const isCurrent = idx === activeSlide;
            return (
              <div
                key={slide.src}
                className={cn(
                  'absolute inset-0 overflow-hidden transition-opacity duration-[1800ms] ease-in-out',
                  isCurrent ? 'opacity-100' : 'opacity-0'
                )}
              >
                <div
                  className={cn(
                    'absolute inset-0 animate-welcome-pan',
                    slide.trimSocialChrome &&
                      '-top-[2%] -left-[4%] h-[112%] w-[108%]'
                  )}
                >
                  <img
                    src={slide.src}
                    alt={slide.alt}
                    style={{ objectPosition: slide.objectPosition }}
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            );
          })}

          {/* Editorial gradient scrims: clear center art, legible top & bottom bars */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(8,10,16,0.52) 0%, rgba(8,10,16,0.08) 32%, rgba(8,10,16,0.14) 64%, rgba(8,10,16,0.88) 100%)',
            }}
          />
        </div>

        {/* Top showcase chrome */}
        <div className="relative z-10 flex items-center justify-between px-8 pt-8 xl:px-10">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-black/40 px-3.5 py-1.5 backdrop-blur-md">
            <span className="h-2 w-2 rounded-full bg-[#34D399] shadow-[0_0_8px_#34D399]" />
            <span className="text-[11px] font-medium tracking-wide text-white/90">
              Live Store Ledger
            </span>
          </div>
          <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-white/65">
            Xtreme Cardz
          </span>
        </div>

        {/* Bottom editorial caption & crisp interactive slide selector */}
        <div className="relative z-10 px-8 pb-8 xl:px-10 xl:pb-10">
          <div className="max-w-md space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#93C5FD]">
              {currentSlide.eyebrow}
            </div>
            <p className="text-base font-medium leading-relaxed text-white/92 xl:text-lg">
              {currentSlide.caption}
            </p>
          </div>

          <div className="mt-6 flex items-center gap-2 border-t border-white/15 pt-5">
            {SHOWCASE_SLIDES.map((slide, idx) => {
              const isCurrent = idx === activeSlide;
              return (
                <button
                  key={slide.src}
                  type="button"
                  aria-label={`Show showcase slide ${idx + 1}`}
                  onClick={() => setActiveSlide(idx)}
                  className={cn(
                    'group relative h-1 flex-1 overflow-hidden rounded-full transition-colors',
                    isCurrent ? 'bg-white/95' : 'bg-white/25 hover:bg-white/45'
                  )}
                />
              );
            })}
            <span className="ml-2 font-mono text-[11px] tabular-nums text-white/70">
              0{activeSlide + 1} / 0{SHOWCASE_SLIDES.length}
            </span>
          </div>
        </div>
      </aside>

      {/* RIGHT STAGE (50% Desktop / Full Mobile): Crisp architectural sign-in surface */}
      <div className="relative flex min-h-screen flex-col justify-between bg-[var(--bg-canvas)] lg:col-span-6">
        {/* Top utility bar */}
        <header className="flex items-center justify-between px-5 pt-5 sm:px-8 sm:pt-6">
          <div className="flex items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-2.5 py-1 text-[11px] font-semibold text-[var(--status-green)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-green)]" />
              Live Store
            </div>
          </div>

          {/* Theme Toggle with accessible tooltip */}
          <div className="relative group">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={mounted ? themeTooltip : 'Toggle color theme'}
              title={mounted ? themeTooltip : 'Toggle color theme'}
              data-testid="welcome-theme-toggle"
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 text-xs font-medium text-[var(--text-nav)] shadow-2xs transition-colors hover:border-[var(--accent-soft-border)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              {!mounted ? (
                <Moon className="h-3.5 w-3.5 opacity-70" />
              ) : theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5 text-[var(--status-orange)]" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              )}
              <span className="hidden sm:inline">
                {!mounted ? 'Theme' : theme === 'dark' ? 'Light' : 'Dark'}
              </span>
            </button>
            <span
              role="tooltip"
              className="pointer-events-none absolute right-0 top-full z-40 mt-2 whitespace-nowrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
            >
              {mounted ? themeTooltip : 'Toggle Theme'}
            </span>
          </div>
        </header>

        {/* Mobile/Tablet compact showcase banner (< lg) */}
        <div className="px-5 pt-4 sm:px-8 lg:hidden">
          <div className="relative mx-auto h-36 max-w-[440px] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[#0B0E14] shadow-sm">
            {SHOWCASE_SLIDES.map((slide, idx) => (
              <img
                key={slide.src}
                src={slide.src}
                alt={slide.alt}
                style={{ objectPosition: slide.objectPosition }}
                className={cn(
                  'absolute inset-0 h-full w-full object-cover transition-opacity duration-[1800ms] ease-in-out',
                  idx === activeSlide ? 'opacity-90' : 'opacity-0'
                )}
              />
            ))}
            <div
              className="absolute inset-0"
              style={{
                background:
                  'linear-gradient(90deg, rgba(9,11,16,0.78) 0%, rgba(9,11,16,0.28) 65%, rgba(9,11,16,0.45) 100%)',
              }}
            />
            <div className="relative z-10 flex h-full flex-col justify-end p-4">
              <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#93C5FD]">
                {currentSlide.eyebrow}
              </span>
              <p className="mt-0.5 line-clamp-2 text-xs font-medium text-white/95">
                {currentSlide.caption}
              </p>
            </div>
          </div>
        </div>

        {/* Center Sign-In Form Region */}
        <main className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center px-5 py-8 sm:px-6">
          <section
            aria-label="Xtreme Cardz Login Portal"
            className="w-full rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-[0_12px_40px_rgba(15,23,42,0.06)] dark:shadow-[0_18px_48px_rgba(0,0,0,0.42)] sm:p-8"
          >
            {/* Brand mark + precise heading hierarchy */}
            <div className="flex items-center justify-between gap-4">
              <div className="inline-flex items-center rounded-xl border border-[var(--brand-logo-border)] bg-[var(--brand-logo-bg)] px-2.5 py-1.5">
                <img
                  src="/xtreme-cardz-logo.png"
                  alt="Xtreme Cardz"
                  className="h-7 w-auto object-contain"
                />
              </div>

              {/* Clean segmented step bars */}
              <div
                aria-label="Login step indicator"
                className="flex items-center gap-1.5"
              >
                {(['role', 'profile', 'entering'] as PortalStep[]).map((s, idx) => {
                  const activeIdx =
                    step === 'role' ? 0 : step === 'profile' ? 1 : 2;
                  return (
                    <span
                      key={s}
                      className={cn(
                        'h-1.5 rounded-full transition-all duration-200',
                        idx <= activeIdx
                          ? 'w-5 bg-[var(--accent-primary)]'
                          : 'w-2 bg-[var(--border-subtle)]'
                      )}
                    />
                  );
                })}
              </div>
            </div>

            <div className="mt-6">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                Inventory Workspace
              </p>
              <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-[26px]">
                Welcome to Xtreme Cardz
              </h1>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--text-secondary)]">
                {step === 'role' &&
                  'Choose how you would like to enter the live store.'}
                {step === 'profile' &&
                  (portalType === 'admin'
                    ? 'Select an administrator or manager profile below.'
                    : 'Select your store officer profile to record receipts and usage.')}
                {step === 'entering' &&
                  'Opening your live inventory workspace...'}
              </p>
            </div>

            {/* Step 1: Tactile Portal Selector Cards */}
            {step === 'role' && (
              <div className="mt-6 space-y-3">
                <button
                  type="button"
                  data-testid="welcome-admin-login"
                  onClick={() => choosePortalType('admin')}
                  className="group flex w-full items-center gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-left transition-all duration-150 hover:border-[var(--accent-primary)] hover:bg-[var(--bg-card)] hover:shadow-[0_8px_24px_rgba(66,99,235,0.10)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/40"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft-bg)] text-[var(--accent-primary)] transition-colors group-hover:bg-[var(--accent-solid-bg)] group-hover:text-white">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        Admin Login
                      </span>
                      <span className="rounded-md bg-[var(--accent-soft-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-primary)]">
                        Full Access
                      </span>
                    </span>
                    <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
                      Catalogue, stock approvals, staff &amp; reports
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--accent-primary)]" />
                </button>

                <button
                  type="button"
                  data-testid="welcome-staff-login"
                  onClick={() => choosePortalType('staff')}
                  className="group flex w-full items-center gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-left transition-all duration-150 hover:border-[var(--status-green)] hover:bg-[var(--bg-card)] hover:shadow-[0_8px_24px_rgba(22,134,83,0.10)] focus:outline-none focus:ring-2 focus:ring-[var(--status-green)]/40"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--status-green-bg)] text-[var(--status-green)] transition-colors group-hover:bg-[var(--status-green-solid)] group-hover:text-white">
                    <Boxes className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        Staff Login
                      </span>
                      <span className="rounded-md bg-[var(--status-green-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--status-green)]">
                        Store Floor
                      </span>
                    </span>
                    <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
                      Stock receipts, material usage &amp; live balances
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--status-green)]" />
                </button>
              </div>
            )}

            {/* Step 2: Profile Selection */}
            {step === 'profile' && (
              <div className="mt-6 space-y-4 animate-fade-up">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setStep('role');
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    All portals
                  </button>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                      portalType === 'admin'
                        ? 'border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-primary)]'
                        : 'border-[var(--status-green-border)] bg-[var(--status-green-bg)] text-[var(--status-green)]'
                    )}
                  >
                    {portalType === 'admin' ? 'Admin Portal' : 'Staff Portal'}
                  </span>
                </div>

                <div className="max-h-[240px] space-y-2 overflow-y-auto pr-0.5">
                  {visibleProfiles.map((member) => {
                    const isSelected = selectedMember?.id === member.id;
                    const initials = member.fullName
                      .split(' ')
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join('');
                    return (
                      <button
                        key={member.id}
                        type="button"
                        data-testid={`profile-option-${member.id}`}
                        onClick={() => setSelectedStaffId(member.id)}
                        className={cn(
                          'flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-all',
                          isSelected
                            ? portalType === 'admin'
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft-bg)] ring-1 ring-[var(--accent-primary)]/25'
                              : 'border-[var(--status-green)] bg-[var(--status-green-bg)] ring-1 ring-[var(--status-green)]/25'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]'
                        )}
                      >
                        <span
                          className={cn(
                            'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
                            isSelected
                              ? portalType === 'admin'
                                ? 'bg-[var(--accent-solid-bg)] text-white'
                                : 'bg-[var(--status-green-solid)] text-white'
                              : 'border border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-primary)]'
                          )}
                        >
                          {initials}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-[var(--text-primary)]">
                            {member.fullName}
                          </span>
                          <span className="block truncate text-[11px] text-[var(--text-secondary)]">
                            {ROLE_LABELS[member.role]}
                            {member.department ? ` · ${member.department}` : ''}
                          </span>
                        </span>
                        {isSelected && (
                          <span
                            className={cn(
                              'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white',
                              portalType === 'admin'
                                ? 'bg-[var(--accent-solid-bg)]'
                                : 'bg-[var(--status-green-solid)]'
                            )}
                          >
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {errorMsg && (
                  <div className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--status-danger-text-strong)]">
                    {errorMsg}
                  </div>
                )}

                <button
                  type="button"
                  disabled={submitting || !selectedMember}
                  data-testid="welcome-enter-workspace"
                  onClick={handleEnterWorkspace}
                  className={cn(
                    'flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-2xs transition-colors disabled:opacity-50',
                    portalType === 'admin'
                      ? 'bg-[var(--accent-solid-bg)] hover:bg-[var(--accent-solid-hover)]'
                      : 'bg-[var(--status-green-solid)] hover:bg-[var(--status-green-solid-hover)]'
                  )}
                >
                  <span>
                    {portalType === 'admin'
                      ? 'Continue to Admin Dashboard'
                      : 'Continue to Staff Portal'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Step 3: Entering State */}
            {step === 'entering' && selectedMember && (
              <div className="mt-6 flex flex-col items-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-5 py-7 text-center animate-fade-up">
                <div
                  className={cn(
                    'flex h-11 w-11 items-center justify-center rounded-xl',
                    portalType === 'admin'
                      ? 'bg-[var(--accent-soft-bg)] text-[var(--accent-primary)]'
                      : 'bg-[var(--status-green-bg)] text-[var(--status-green)]'
                  )}
                >
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
                <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                  Signing in as {selectedMember.fullName}
                </p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {ROLE_LABELS[selectedMember.role]} · Live Store
                </p>
              </div>
            )}

            <div className="mt-6 border-t border-[var(--border-row)] pt-4 text-center text-[11px] text-[var(--text-muted)]">
              Role-scoped permissions · Immutable transaction ledger
            </div>
          </section>
        </main>

        <footer className="px-5 pb-5 text-center text-[11px] text-[var(--text-muted)] sm:px-8">
          Xtreme Cardz Inventory Studio
        </footer>
      </div>
    </div>
  );
}
