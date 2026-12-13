'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  ChevronRight,
  Crown,
  Loader2,
  Moon,
  ShieldCheck,
  Sun,
  User,
} from 'lucide-react';
import { useTheme } from '@/components/theme/theme-provider';
import { ROLE_LABELS } from '@/lib/ledger/permissions';
import type { DataEnvironment, StaffMember } from '@/lib/types/inventory';
import { cn } from '@/lib/utils';

type LoginPortalType = 'admin' | 'staff';
type PortalStep = 'role' | 'profile' | 'entering';

interface WelcomePortalProps {
  staffList: StaffMember[];
  initialStaffId: string;
  initialEnvironment: DataEnvironment;
}

interface BackgroundSlide {
  src: string;
  alt: string;
  objectPosition: string;
  trimEdges?: boolean;
}

const BACKGROUND_SLIDES: BackgroundSlide[] = [
  {
    src: '/welcome-slide-1.jpg',
    alt: 'Xtreme Cardz custom business cards showcase',
    objectPosition: 'center 48%',
  },
  {
    src: '/welcome-slide-2.jpg',
    alt: 'Xtreme Cardz premium loyalty and membership cards',
    objectPosition: 'center 42%',
  },
  {
    src: '/welcome-slide-3.jpg',
    alt: 'Xtreme Cardz custom smart NFC cards',
    objectPosition: 'center 38%',
    trimEdges: true,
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
  initialEnvironment,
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
  const [environment, setEnvironment] =
    useState<DataEnvironment>(initialEnvironment);
  const [activeSlide, setActiveSlide] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % BACKGROUND_SLIDES.length);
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
          environment,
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
  const activeDotIndex = step === 'role' ? 0 : step === 'profile' ? 1 : 2;

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#0D1017] px-4 py-10 sm:px-8">
      {/* Slowly crossfading rotating background showcase images */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        {BACKGROUND_SLIDES.map((slide, idx) => {
          const isCurrent = idx === activeSlide;
          return (
            <div
              key={slide.src}
              className={cn(
                'absolute inset-0 overflow-hidden transition-opacity duration-[2000ms] ease-in-out',
                isCurrent ? 'opacity-100' : 'opacity-0'
              )}
            >
              {/* Soft blurred fill ensures seamless edge color on wide/ultrawide screens */}
              <img
                src={slide.src}
                alt=""
                className={cn(
                  'absolute inset-0 h-full w-full scale-110 object-cover blur-2xl transition-opacity duration-500',
                  theme === 'dark' ? 'opacity-45 brightness-75' : 'opacity-65'
                )}
              />

              {/* Crisp foreground slide with slow gentle drift */}
              <div
                className={cn(
                  'absolute inset-0 animate-welcome-pan',
                  slide.trimEdges && '-top-[2%] -left-[4%] h-[112%] w-[108%]'
                )}
              >
                <img
                  src={slide.src}
                  alt={slide.alt}
                  style={{ objectPosition: slide.objectPosition }}
                  className={cn(
                    'h-full w-full object-cover transition-all duration-500',
                    theme === 'dark' ? 'opacity-70 brightness-90' : 'opacity-92'
                  )}
                />
              </div>
            </div>
          );
        })}

        {/* Balanced atmospheric scrim so both photos and centered card stay sharp */}
        <div
          className="absolute inset-0 transition-colors duration-300"
          style={{
            background:
              theme === 'dark'
                ? 'radial-gradient(circle at center, rgba(9,11,16,0.48) 0%, rgba(9,11,16,0.72) 100%)'
                : 'radial-gradient(circle at center, rgba(14,17,28,0.20) 0%, rgba(12,15,24,0.46) 100%)',
          }}
        />
      </div>

      {/* Centered Welcome Portal Card */}
      <main className="relative z-20 flex w-full max-w-[420px] flex-col items-center">
        <section
          aria-label="Xtreme Cardz Login Portal"
          className="w-full rounded-[26px] border border-[var(--border-subtle)] bg-[var(--bg-card)]/94 p-7 shadow-[0_24px_64px_rgba(8,12,28,0.46)] backdrop-blur-xl sm:p-8"
        >
          {/* Logo & Brand Header */}
          <div className="flex flex-col items-center text-center">
            <div className="flex items-center justify-center rounded-2xl border border-[var(--brand-logo-border)] bg-[var(--brand-logo-bg)] px-3.5 py-2 shadow-2xs">
              <img
                src="/xtreme-cardz-logo.png"
                alt="Xtreme Cardz"
                className="h-10 w-auto object-contain"
              />
            </div>

            <div className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
              <Building2 className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              Inventory Management Portal
            </div>

            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-[var(--accent-primary)]">
              Welcome to Xtreme Cardz
            </h1>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {step === 'role' && 'Please select your login type'}
              {step === 'profile' &&
                (portalType === 'admin'
                  ? 'Choose your administrator profile to continue'
                  : 'Choose your store staff profile to continue')}
              {step === 'entering' && 'Opening your inventory workspace...'}
            </p>
          </div>

          {/* Step 1: Role Selection */}
          {step === 'role' && (
            <div className="mt-7 space-y-3.5">
              <button
                type="button"
                data-testid="welcome-admin-login"
                onClick={() => choosePortalType('admin')}
                className="group flex w-full items-center gap-3.5 rounded-2xl bg-gradient-to-r from-[#255BE6] to-[#3B78F8] px-4 py-4 text-left text-white shadow-[0_10px_24px_rgba(37,91,230,0.34)] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(37,91,230,0.44)] active:translate-y-0"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/16 backdrop-blur-xs">
                  <Crown className="h-5 w-5 text-[#FBBF24]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-bold leading-tight">
                    Admin Login
                  </span>
                  <span className="mt-0.5 block text-xs text-white/85">
                    Access admin dashboard
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-white/80 transition-transform group-hover:translate-x-0.5" />
              </button>

              <button
                type="button"
                data-testid="welcome-staff-login"
                onClick={() => choosePortalType('staff')}
                className="group flex w-full items-center gap-3.5 rounded-2xl bg-gradient-to-r from-[#0B9E6E] to-[#12B884] px-4 py-4 text-left text-white shadow-[0_10px_24px_rgba(11,158,110,0.3)] transition-all duration-150 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_rgba(11,158,110,0.4)] active:translate-y-0"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#4F1D7A]/85">
                  <User className="h-5 w-5 text-white" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-bold leading-tight">
                    Staff Login
                  </span>
                  <span className="mt-0.5 block text-xs text-white/85">
                    Access staff portal
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-white/80 transition-transform group-hover:translate-x-0.5" />
              </button>
            </div>
          )}

          {/* Step 2: Profile & Workspace Picker */}
          {step === 'profile' && (
            <div className="mt-6 space-y-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setStep('role');
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Change login type
                </button>
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                    portalType === 'admin'
                      ? 'border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-primary)]'
                      : 'border-[var(--status-green-border)] bg-[var(--status-green-bg)] text-[var(--status-green)]'
                  )}
                >
                  {portalType === 'admin' ? (
                    <Crown className="h-3 w-3" />
                  ) : (
                    <User className="h-3 w-3" />
                  )}
                  {portalType === 'admin' ? 'Admin Portal' : 'Staff Portal'}
                </span>
              </div>

              <div className="max-h-[210px] space-y-2 overflow-y-auto pr-0.5">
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
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft-bg)] shadow-2xs'
                            : 'border-[var(--status-green)] bg-[var(--status-green-bg)] shadow-2xs'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)]'
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold',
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

              {/* Store Environment Switch */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
                <div className="mb-1.5 flex items-center justify-between px-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                    Store Workspace
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {environment === 'production' ? 'Production SQLite' : 'Sample Sandbox'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEnvironment('production')}
                    className={cn(
                      'rounded-lg px-3 py-1.5 text-xs font-semibold transition-all',
                      environment === 'production'
                        ? 'border border-[var(--status-green-border)] bg-[var(--bg-card)] text-[var(--status-green)] shadow-2xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    Live Store
                  </button>
                  <button
                    type="button"
                    onClick={() => setEnvironment('demo')}
                    className={cn(
                      'rounded-lg px-3 py-1.5 text-xs font-semibold transition-all',
                      environment === 'demo'
                        ? 'border border-[var(--status-orange-border)] bg-[var(--bg-card)] text-[var(--status-orange)] shadow-2xs'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    Demo Store
                  </button>
                </div>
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
                  'flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white shadow-sm transition-all disabled:opacity-50',
                  portalType === 'admin'
                    ? 'bg-[var(--accent-solid-bg)] hover:bg-[var(--accent-solid-hover)]'
                    : 'bg-[var(--status-green-solid)] hover:bg-[var(--status-green-solid-hover)]'
                )}
              >
                <span>
                  {portalType === 'admin'
                    ? 'Enter Admin Dashboard'
                    : 'Enter Staff Portal'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {/* Step 3: Entering Confirmation */}
          {step === 'entering' && selectedMember && (
            <div className="mt-7 flex flex-col items-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-5 py-6 text-center">
              <div
                className={cn(
                  'flex h-12 w-12 items-center justify-center rounded-2xl',
                  portalType === 'admin'
                    ? 'bg-[var(--accent-soft-bg)] text-[var(--accent-primary)]'
                    : 'bg-[var(--status-green-bg)] text-[var(--status-green)]'
                )}
              >
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
              <p className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                Signing in as {selectedMember.fullName}
              </p>
              <div className="mt-1 inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--status-green)]" />
                {ROLE_LABELS[selectedMember.role]} ·{' '}
                {environment === 'production' ? 'Live Store' : 'Demo Store'}
              </div>
            </div>
          )}

          {/* 3-Dot Login Step Indicator */}
          <div
            aria-label="Login step indicator"
            className="mt-7 flex items-center justify-center gap-1.5"
          >
            {[0, 1, 2].map((idx) => {
              const isActive = idx === activeDotIndex;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={idx > 0 || step === 'entering'}
                  aria-label={`Step ${idx + 1}`}
                  onClick={() => {
                    if (idx === 0 && step === 'profile') {
                      setStep('role');
                    }
                  }}
                  className={cn(
                    'h-1.5 rounded-full transition-all duration-200',
                    isActive
                      ? 'w-6 bg-[var(--accent-primary)]'
                      : 'w-1.5 bg-[var(--border-subtle)]',
                    idx === 0 &&
                      step === 'profile' &&
                      'cursor-pointer hover:bg-[var(--accent-soft-border)]'
                  )}
                />
              );
            })}
          </div>
        </section>
      </main>

      {/* Subtle bottom-left background slide indicator */}
      <div
        aria-label="Background showcase slides"
        className="fixed bottom-5 left-5 z-30 flex items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-2.5 py-2 backdrop-blur-md"
      >
        {BACKGROUND_SLIDES.map((slide, idx) => (
          <button
            key={slide.src}
            type="button"
            aria-label={`Show background ${idx + 1}`}
            onClick={() => setActiveSlide(idx)}
            className={cn(
              'h-1.5 rounded-full transition-all duration-300',
              idx === activeSlide
                ? 'w-5 bg-white'
                : 'w-1.5 bg-white/45 hover:bg-white/75'
            )}
          />
        ))}
      </div>

      {/* Bottom-right floating circular Theme Toggle */}
      <div className="fixed bottom-5 right-5 z-30 group">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={mounted ? themeTooltip : 'Toggle color theme'}
          title={mounted ? themeTooltip : 'Toggle color theme'}
          data-testid="welcome-theme-toggle"
          className="flex h-11 w-11 items-center justify-center rounded-full bg-[#3B76F6] text-white shadow-[0_8px_24px_rgba(37,91,230,0.45)] transition-all hover:scale-105 hover:bg-[#2B66E6] focus:outline-none focus:ring-2 focus:ring-white/60"
        >
          {!mounted ? (
            <Sun className="h-5 w-5 text-[#FDE047]" />
          ) : theme === 'dark' ? (
            <Sun className="h-5 w-5 text-[#FDE047]" />
          ) : (
            <Moon className="h-5 w-5 text-white" />
          )}
        </button>
        <span
          role="tooltip"
          className="pointer-events-none absolute bottom-full right-0 mb-2 whitespace-nowrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-primary)] opacity-0 shadow-md transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100"
        >
          {mounted ? themeTooltip : 'Toggle Theme'}
        </span>
      </div>
    </div>
  );
}
