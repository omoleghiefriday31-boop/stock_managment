'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Check,
  ChevronRight,
  Cloud,
  Eye,
  EyeOff,
  HardDrive,
  Loader2,
  Lock,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useTheme } from '@/components/theme/theme-provider';
import { isAdminPortalMember, ROLE_LABELS } from '@/lib/ledger/permissions';
import type { StaffMember } from '@/lib/types/inventory';
import { cn } from '@/lib/utils';

type LoginPortalType = 'admin' | 'staff';
type PortalStep = 'role' | 'profile' | 'entering';

interface WelcomePortalProps {
  staffList: StaffMember[];
  initialStaffId: string;
  storageMode: 'cloud' | 'local';
}

interface ShowcaseSlide {
  src: string;
  alt: string;
  eyebrow: string;
  title: string;
  caption: string;
  auraGradient: string;
  objectPosition: string;
  trimSocialChrome?: boolean;
}

const SHOWCASE_SLIDES: ShowcaseSlide[] = [
  {
    src: '/welcome-slide-1.jpg',
    alt: 'Xtreme Cardz custom business cards showcase',
    eyebrow: '01 · Craft & Precision',
    title: 'Signature Card Finishes',
    caption:
      'Every RFID, NFC, and custom corporate variant tracked with exact SKU ledger accuracy.',
    auraGradient:
      'radial-gradient(circle at 30% 25%, rgba(217, 119, 6, 0.28), rgba(66, 99, 235, 0.16) 50%, transparent 76%)',
    objectPosition: 'center center',
  },
  {
    src: '/welcome-slide-2.jpg',
    alt: 'Xtreme Cardz luxury loyalty and membership cards',
    eyebrow: '02 · Executive Editions',
    title: 'Luxury Loyalty & Metal',
    caption:
      'Real-time percentage thresholds surface low-stock risks before client fulfillment slows.',
    auraGradient:
      'radial-gradient(circle at 65% 30%, rgba(234, 88, 12, 0.28), rgba(168, 85, 247, 0.15) 50%, transparent 76%)',
    objectPosition: 'center center',
  },
  {
    src: '/welcome-slide-3.jpg',
    alt: 'Xtreme Cardz printed PVC and smart NFC stock',
    eyebrow: '03 · Immutable Ledger',
    title: 'Every Card Accounted For',
    caption:
      'Staff-attributed stock receipts, material issues, and audit-ready Excel & PDF statements.',
    auraGradient:
      'radial-gradient(circle at 50% 20%, rgba(245, 158, 11, 0.30), rgba(22, 134, 83, 0.16) 52%, transparent 78%)',
    objectPosition: 'center 28%',
    trimSocialChrome: true,
  },
];

const SLIDE_INTERVAL_MS = 6500;

function getInitials(fullName: string): string {
  return fullName
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function WelcomePortal({
  staffList,
  initialStaffId,
  storageMode,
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
  const [pinDigits, setPinDigits] = useState<[string, string, string, string]>([
    '',
    '',
    '',
    '',
  ]);
  const [showPin, setShowPin] = useState(false);
  const pinInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [activeSlide, setActiveSlide] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [tilt, setTilt] = useState<{ rx: number; ry: number }>({
    rx: 0,
    ry: 0,
  });

  useEffect(() => {
    setPinDigits(['', '', '', '']);
    setErrorMsg(null);
  }, [selectedStaffId, portalType]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % SHOWCASE_SLIDES.length);
    }, SLIDE_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, []);

  const adminStaff = useMemo(
    () => activeMembers.filter(isAdminPortalMember),
    [activeMembers]
  );
  const storeStaff = useMemo(
    () => activeMembers.filter((m) => !isAdminPortalMember(m)),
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
    const fullPin = pinDigits.join('');
    if (fullPin.length !== 4) {
      setErrorMsg('Please enter your 4-digit personal PIN to continue.');
      const firstEmpty = pinDigits.findIndex((d) => !d);
      const targetIndex = firstEmpty === -1 ? 0 : firstEmpty;
      pinInputRefs.current[targetIndex]?.focus();
      return;
    }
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
          portalType,
          pin: fullPin,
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
      setPinDigits(['', '', '', '']);
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not sign into workspace.'
      );
      window.setTimeout(() => {
        pinInputRefs.current[0]?.focus();
      }, 40);
    }
  }

  function handleStagePointerMove(e: React.MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({
      rx: Number((-py * 4).toFixed(2)),
      ry: Number((px * 4).toFixed(2)),
    });
  }

  const themeTooltip =
    theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode';
  const currentSlide = SHOWCASE_SLIDES[activeSlide] ?? SHOWCASE_SLIDES[0];
  const greeting = mounted ? getTimeGreeting() : 'Welcome back';

  return (
    <div className="min-h-screen w-full bg-[var(--bg-canvas)] text-[var(--text-primary)] lg:grid lg:grid-cols-12">
      {/* LEFT STAGE (Desktop): Museum-grade 3D Perspective Studio & Interactive Telemetry */}
      <aside className="relative hidden overflow-hidden bg-[#070A10] px-8 py-7 text-white lg:col-span-6 lg:flex lg:flex-col lg:justify-between xl:col-span-7 xl:px-12 xl:py-9">
        {/* Precision architectural dot grid + animated ambient aura */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(rgba(255,255,255,0.12) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
            opacity: 0.25,
          }}
        />
        {SHOWCASE_SLIDES.map((slide, idx) => (
          <div
            key={slide.src}
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-0 transition-opacity duration-[1800ms] ease-in-out',
              idx === activeSlide ? 'opacity-100' : 'opacity-0'
            )}
            style={{ background: slide.auraGradient }}
          />
        ))}

        {/* Top Studio Bar */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1.5 backdrop-blur-md">
            <span className="flex h-2 w-2 rounded-full bg-[#34D399] shadow-[0_0_10px_#34D399]" />
            <span className="text-[11px] font-medium tracking-wide text-white/90">
              {storageMode === 'cloud'
                ? 'Supabase Cloud PostgreSQL'
                : 'Local SQLite Ledger'}
            </span>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-white/75 backdrop-blur-sm">
            {storageMode === 'cloud' ? (
              <Cloud className="h-3.5 w-3.5 text-[#8298FF]" />
            ) : (
              <HardDrive className="h-3.5 w-3.5 text-[#8298FF]" />
            )}
            Production Environment
          </div>
        </div>

        {/* Centerpiece: 3D Specular Showcase Frame + Floating Story HUD */}
        <div
          className="relative z-10 my-auto flex items-center justify-center py-4"
          onMouseMove={handleStagePointerMove}
          onMouseLeave={() => setTilt({ rx: 0, ry: 0 })}
        >
          <div
            className="relative w-full max-w-[400px] xl:max-w-[430px] transition-transform duration-300 ease-out"
            style={{
              transform: `perspective(1200px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
            }}
          >
            {/* Outer specular border frame */}
            <div className="rounded-[30px] bg-gradient-to-b from-white/25 via-white/10 to-white/[0.04] p-[1px] shadow-[0_32px_80px_rgba(0,0,0,0.65)]">
              <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[29px] bg-[#0B0F18]">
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

                {/* Top & bottom subtle optical vignette */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(180deg, rgba(7,10,16,0.22) 0%, transparent 26%, transparent 62%, rgba(7,10,16,0.78) 100%)',
                  }}
                />

                {/* Top-left subtle gallery index badge inside frame */}
                <div className="absolute left-4 top-4 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/45 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/90 backdrop-blur-md">
                  <Sparkles className="h-3 w-3 text-[#FBBF24]" />
                  Xtreme Cardz
                </div>
              </div>
            </div>

            {/* Floating Bottom-Left Story Card */}
            <div className="pointer-events-none absolute -bottom-4 -left-6 max-w-[300px] rounded-2xl border border-white/15 bg-[#0D1320]/90 p-3.5 shadow-[0_20px_48px_rgba(0,0,0,0.5)] backdrop-blur-xl xl:-left-8">
              <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#8298FF]">
                {currentSlide.eyebrow}
              </div>
              <div className="mt-0.5 text-sm font-semibold text-white">
                {currentSlide.title}
              </div>
              <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-white/70">
                {currentSlide.caption}
              </p>
            </div>
          </div>
        </div>

        {/* Bottom Interactive Thumbnail Switcher Rail */}
        <div className="relative z-10 grid grid-cols-3 gap-3 border-t border-white/10 pt-5">
          {SHOWCASE_SLIDES.map((slide, idx) => {
            const isCurrent = idx === activeSlide;
            return (
              <button
                key={slide.src}
                type="button"
                onClick={() => setActiveSlide(idx)}
                className={cn(
                  'group relative overflow-hidden rounded-xl border p-2.5 text-left transition-all',
                  isCurrent
                    ? 'border-white/30 bg-white/[0.09]'
                    : 'border-white/10 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.06]'
                )}
              >
                <div className="flex items-center gap-2.5">
                  <img
                    src={slide.src}
                    alt=""
                    aria-hidden="true"
                    className="h-9 w-9 shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-white/55">
                      0{idx + 1}
                    </div>
                    <div className="truncate text-xs font-medium text-white/95">
                      {slide.title}
                    </div>
                  </div>
                </div>
                <div className="mt-2 h-0.5 w-full overflow-hidden rounded-full bg-white/15">
                  {isCurrent && (
                    <div
                      key={`progress-${activeSlide}`}
                      className="animate-welcome-progress h-full w-full rounded-full bg-[#8298FF]"
                    />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* RIGHT STAGE: Crisp Flagship Portal Console */}
      <div className="relative flex min-h-screen flex-col justify-between bg-[var(--bg-canvas)] lg:col-span-6 xl:col-span-5">
        {/* Top Utility Header */}
        <header className="flex items-center justify-between px-5 pt-5 sm:px-8 sm:pt-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-3 py-1 text-[11px] font-semibold text-[var(--status-green)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-green)]" />
            Live Store Active
          </div>

          {/* Theme Toggle */}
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
                {!mounted ? 'Theme' : theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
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

        {/* Compact Mobile / Tablet Interactive Showcase Banner (< lg) */}
        <div className="px-5 pt-4 sm:px-8 lg:hidden">
          <div className="relative mx-auto h-40 max-w-[460px] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[#070A10] shadow-sm">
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
                  'linear-gradient(90deg, rgba(7,10,16,0.85) 0%, rgba(7,10,16,0.35) 60%, rgba(7,10,16,0.55) 100%)',
              }}
            />
            <div className="relative z-10 flex h-full flex-col justify-between p-4">
              <div className="flex items-center justify-between">
                <span className="rounded-full border border-white/15 bg-black/45 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8298FF] backdrop-blur-sm">
                  {currentSlide.eyebrow}
                </span>
              </div>
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-white">
                    {currentSlide.title}
                  </div>
                  <p className="line-clamp-1 text-[11px] text-white/75">
                    {currentSlide.caption}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {SHOWCASE_SLIDES.map((slide, idx) => (
                    <button
                      key={slide.src}
                      type="button"
                      aria-label={`Slide ${idx + 1}`}
                      onClick={() => setActiveSlide(idx)}
                      className={cn(
                        'h-1.5 rounded-full transition-all',
                        idx === activeSlide ? 'w-4 bg-white' : 'w-1.5 bg-white/45'
                      )}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Center Sign-In Console */}
        <main className="mx-auto flex w-full max-w-[460px] flex-1 flex-col justify-center px-5 py-6 sm:px-6">
          <section
            aria-label="Xtreme Cardz Login Portal"
            className="w-full rounded-[28px] border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-[0_16px_48px_rgba(15,23,42,0.06)] dark:shadow-[0_22px_56px_rgba(0,0,0,0.48)] sm:p-8"
          >
            {/* Brand Header & Step Progress */}
            <div className="flex items-center justify-between gap-4">
              <div className="inline-flex items-center rounded-xl border border-[var(--brand-logo-border)] bg-[var(--brand-logo-bg)] px-2.5 py-1.5">
                <img
                  src="/xtreme-cardz-logo.png"
                  alt="Xtreme Cardz"
                  className="h-7 w-auto object-contain"
                />
              </div>

              <div
                aria-label="Login step indicator"
                className="flex items-center gap-1.5"
              >
                {(['role', 'profile', 'entering'] as PortalStep[]).map(
                  (s, idx) => {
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
                  }
                )}
              </div>
            </div>

            {/* Greeting & Heading */}
            <div className="mt-5">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent-primary)]">
                {greeting}
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-[27px]">
                Welcome to Xtreme Cardz
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)] sm:text-sm">
                {step === 'role' &&
                  'Select your portal below to manage stock receipts, usage, and live store balances.'}
                {step === 'profile' &&
                  (portalType === 'admin'
                    ? 'Choose your profile from the admin portal to open the workspace.'
                    : 'Choose your management or staff profile to enter the operations portal.')}
                {step === 'entering' &&
                  'Establishing your live inventory session...'}
              </p>
            </div>

            {/* Step 1: Role Portal Cards */}
            {step === 'role' && (
              <div className="mt-6 space-y-3">
                <button
                  type="button"
                  data-testid="welcome-admin-login"
                  onClick={() => choosePortalType('admin')}
                  className="group relative flex w-full items-center gap-3.5 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--accent-primary)] hover:bg-[var(--bg-card)] hover:shadow-[0_12px_28px_rgba(66,99,235,0.12)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-primary)]/40"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft-bg)] text-[var(--accent-primary)] transition-colors group-hover:bg-[var(--accent-solid-bg)] group-hover:text-white">
                    <ShieldCheck className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        Admin Login
                      </span>
                      <span className="flex -space-x-1.5">
                        {adminStaff.slice(0, 3).map((m) => (
                          <span
                            key={m.id}
                            className="flex h-5 w-5 items-center justify-center rounded-full border border-[var(--bg-card)] bg-[var(--accent-soft-bg)] text-[9px] font-bold text-[var(--accent-primary)]"
                          >
                            {getInitials(m.fullName)}
                          </span>
                        ))}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
                      Full dashboard · Catalogue, approvals &amp; reports
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--accent-primary)]" />
                </button>

                <button
                  type="button"
                  data-testid="welcome-staff-login"
                  onClick={() => choosePortalType('staff')}
                  className="group relative flex w-full items-center gap-3.5 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--status-green)] hover:bg-[var(--bg-card)] hover:shadow-[0_12px_28px_rgba(22,134,83,0.12)] focus:outline-none focus:ring-2 focus:ring-[var(--status-green)]/40"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--status-green-bg)] text-[var(--status-green)] transition-colors group-hover:bg-[var(--status-green-solid)] group-hover:text-white">
                    <Boxes className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        Staff Login
                      </span>
                      <span className="flex -space-x-1.5">
                        {storeStaff.slice(0, 3).map((m) => (
                          <span
                            key={m.id}
                            className="flex h-5 w-5 items-center justify-center rounded-full border border-[var(--bg-card)] bg-[var(--status-green-bg)] text-[9px] font-bold text-[var(--status-green)]"
                          >
                            {getInitials(m.fullName)}
                          </span>
                        ))}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
                      Management &amp; staff · Reports &amp; store visibility
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--status-green)]" />
                </button>
              </div>
            )}

            {/* Step 2: Profile Selection */}
            {step === 'profile' && (
              <div className="mt-5 space-y-3.5 animate-fade-up">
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

                <div className="max-h-[220px] space-y-2 overflow-y-auto pr-0.5">
                  {visibleProfiles.map((member) => {
                    const isSelected = selectedMember?.id === member.id;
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
                          {getInitials(member.fullName)}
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

                <div
                  className={cn(
                    'rounded-2xl border p-3.5 transition-colors',
                    errorMsg
                      ? 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/35'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
                  )}
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                      <Lock
                        className={cn(
                          'h-3.5 w-3.5',
                          portalType === 'admin'
                            ? 'text-[var(--accent-primary)]'
                            : 'text-[var(--status-green)]'
                        )}
                      />
                      <span>4-Digit Personal PIN</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPin((prev) => !prev)}
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-card)] hover:text-[var(--text-primary)] transition-colors"
                      aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                    >
                      {showPin ? (
                        <>
                          <EyeOff className="h-3 w-3" />
                          <span>Hide</span>
                        </>
                      ) : (
                        <>
                          <Eye className="h-3 w-3" />
                          <span>Show</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="flex items-center justify-center gap-2.5">
                    {[0, 1, 2, 3].map((idx) => (
                      <input
                        key={idx}
                        ref={(el) => {
                          pinInputRefs.current[idx] = el;
                        }}
                        type={showPin ? 'text' : 'password'}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={1}
                        autoComplete="one-time-code"
                        aria-label={`PIN digit ${idx + 1}`}
                        data-testid={`welcome-pin-${idx}`}
                        value={pinDigits[idx]}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, '');
                          if (!raw) {
                            const next: [string, string, string, string] = [
                              ...pinDigits,
                            ] as [string, string, string, string];
                            next[idx] = '';
                            setPinDigits(next);
                            return;
                          }
                          if (raw.length > 1) {
                            const chars = raw.slice(0, 4).split('');
                            setPinDigits([
                              chars[0] ?? pinDigits[0],
                              chars[1] ?? pinDigits[1],
                              chars[2] ?? pinDigits[2],
                              chars[3] ?? pinDigits[3],
                            ]);
                            setErrorMsg(null);
                            const nextFocus = Math.min(3, chars.length);
                            pinInputRefs.current[nextFocus]?.focus();
                            return;
                          }
                          const next: [string, string, string, string] = [
                            ...pinDigits,
                          ] as [string, string, string, string];
                          next[idx] = raw;
                          setPinDigits(next);
                          setErrorMsg(null);
                          if (idx < 3) {
                            pinInputRefs.current[idx + 1]?.focus();
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Backspace' && !pinDigits[idx] && idx > 0) {
                            pinInputRefs.current[idx - 1]?.focus();
                          } else if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleEnterWorkspace();
                          }
                        }}
                        onPaste={(e) => {
                          const pasted = e.clipboardData
                            .getData('text')
                            .replace(/\D/g, '')
                            .slice(0, 4);
                          if (pasted.length > 0) {
                            e.preventDefault();
                            const chars = pasted.split('');
                            setPinDigits([
                              chars[0] ?? '',
                              chars[1] ?? '',
                              chars[2] ?? '',
                              chars[3] ?? '',
                            ]);
                            setErrorMsg(null);
                            const focusIdx = Math.min(3, pasted.length - 1);
                            pinInputRefs.current[focusIdx]?.focus();
                          }
                        }}
                        className={cn(
                          'h-11 w-12 rounded-xl border bg-[var(--bg-card)] text-center text-base font-bold tracking-widest text-[var(--text-primary)] shadow-2xs transition-all focus:outline-none focus:ring-2',
                          portalType === 'admin'
                            ? 'border-[var(--border-subtle)] focus:border-[var(--accent-primary)] focus:ring-[var(--accent-primary)]/20'
                            : 'border-[var(--border-subtle)] focus:border-[var(--status-green)] focus:ring-[var(--status-green)]/20'
                        )}
                      />
                    ))}
                  </div>

                  <p className="mt-2.5 text-center text-[11px] text-[var(--text-secondary)]">
                    Enter personal 4-digit PIN for{' '}
                    <span className="font-semibold text-[var(--text-primary)]">
                      {selectedMember?.fullName ?? 'selected user'}
                    </span>
                    .
                  </p>
                </div>

                {errorMsg && (
                  <div
                    role="alert"
                    data-testid="welcome-pin-error"
                    className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--status-danger-text-strong)]"
                  >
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
                    {selectedMember
                      ? `Continue as ${ROLE_LABELS[selectedMember.role]}`
                      : portalType === 'admin'
                        ? 'Continue to Admin Dashboard'
                        : 'Continue to Staff Portal'}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Step 3: Entering State */}
            {step === 'entering' && selectedMember && (
              <div className="mt-5 flex flex-col items-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-5 py-7 text-center animate-fade-up">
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

            <div className="mt-5 border-t border-[var(--border-row)] pt-3.5 text-center text-[11px] text-[var(--text-muted)]">
              Role-scoped access · Atomic ledger · Excel &amp; PDF reporting
            </div>
          </section>
        </main>

        <footer className="px-5 pb-4 text-center text-[11px] text-[var(--text-muted)] sm:px-8">
          Xtreme Cardz Inventory Studio
        </footer>
      </div>
    </div>
  );
}
