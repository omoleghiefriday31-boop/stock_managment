'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Phone,
  RotateCcw,
  Shield,
} from 'lucide-react';
import {
  isAdminPortalMember,
  ROLE_LABELS,
} from '@/lib/ledger/permissions';
import type { StaffMember, StaffRole } from '@/lib/types/inventory';
import { cn } from '@/lib/utils';

const MIGRATION_017_SQL =
  'ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS pin_hash TEXT;';

const ROLE_SUMMARIES: Array<{
  role: StaffRole;
  badgeClass: string;
  pageSummary: string;
  capabilities: string[];
}> = [
  {
    role: 'administrator',
    badgeClass:
      'bg-[var(--accent-soft-bg)] text-[var(--accent-primary)] border-[var(--accent-soft-border)]',
    pageSummary: 'Overview · My Inventory · Stock Movement · Reports · Staff · Settings',
    capabilities: [
      'Full access across all 6 workspace pages',
      'Set and reset personal 4-digit PINs for every team member',
      'Create, rename, edit, and deactivate categories & products',
      'Approve stock adjustments, reversals, and system settings',
    ],
  },
  {
    role: 'inventory_manager',
    badgeClass:
      'bg-[var(--status-purple-bg)] text-[var(--status-purple)] border-[var(--status-purple-border)]',
    pageSummary: 'Overview · My Inventory · Stock Movement · Reports',
    capabilities: [
      'Signs in through Admin Login with personal 4-digit PIN',
      'Manage product categories, types, and variants',
      'Record stock in, stock out, batches, and generate reports',
      'No access to Staff or Settings pages',
    ],
  },
  {
    role: 'store_officer',
    badgeClass:
      'bg-[var(--status-green-bg)] text-[var(--status-green)] border-[var(--status-green-border)]',
    pageSummary: 'Overview · My Inventory · Stock Movement · Reports',
    capabilities: [
      'Signs in through Admin Login with personal 4-digit PIN',
      'Record authorized stock in and stock out movements',
      'Browse store inventory and view & export reports',
      'No access to Staff or Settings pages',
    ],
  },
  {
    role: 'management',
    badgeClass:
      'bg-[var(--status-orange-bg)] text-[var(--status-orange)] border-[var(--status-orange-border)]',
    pageSummary: 'Overview · Reports',
    capabilities: [
      'Signs in through Staff Login with personal 4-digit PIN',
      'View Overview dashboard and live stock levels',
      'View and export historical Excel & PDF reports',
      'No access to Inventory edits, Stock Movement, Staff, or Settings',
    ],
  },
];

export function StaffDirectoryView({
  initialStaff,
  activeStaffId,
  canManagePins,
  pinStorageReady,
  supabaseConfigured,
}: {
  initialStaff: StaffMember[];
  activeStaffId: string;
  canManagePins: boolean;
  pinStorageReady: boolean;
  supabaseConfigured: boolean;
}) {
  const router = useRouter();
  const [staffList, setStaffList] = useState<StaffMember[]>(initialStaff);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [showPinText, setShowPinText] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);

  function startEditing(member: StaffMember) {
    setEditingStaffId(member.id);
    setPinInput('');
    setShowPinText(false);
    setFeedback(null);
  }

  async function savePin(staffId: string, reset = false) {
    if (!reset && !/^\d{4}$/.test(pinInput)) {
      setFeedback({
        type: 'error',
        message: 'Enter a valid 4-digit number (for example, 4821).',
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/staff/pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staffId,
          pin: reset ? null : pinInput,
          reset,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        staff?: StaffMember;
        error?: string;
      } | null;

      if (!res.ok || !data?.staff) {
        throw new Error(data?.error ?? 'Failed to update team member PIN.');
      }

      const updatedStaff = data.staff;
      setStaffList((prev) =>
        prev.map((m) => (m.id === updatedStaff.id ? updatedStaff : m))
      );
      setEditingStaffId(null);
      setPinInput('');
      setFeedback({
        type: 'success',
        message: reset
          ? `${updatedStaff.fullName}'s PIN has been reset to starter PIN 1234.`
          : `Saved personal 4-digit PIN for ${updatedStaff.fullName}.`,
      });
      router.refresh();
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'Unable to save 4-digit PIN.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function copySql() {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    await navigator.clipboard.writeText(MIGRATION_017_SQL);
    setCopiedSql(true);
    window.setTimeout(() => setCopiedSql(false), 2000);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Staff &amp; Personal PIN Access
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Manage personal 4-digit sign-in PINs and review page access for each team member.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-xs text-[var(--text-secondary)]">
          <Lock className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          <span>New profiles start with PIN 1234 until customized here.</span>
        </div>
      </div>

      {!pinStorageReady && supabaseConfigured && (
        <div className="rounded-2xl border border-[var(--status-orange-border)] bg-[var(--status-orange-bg)] p-4 text-xs space-y-2">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-[var(--status-orange)] shrink-0 mt-0.5" />
            <div className="space-y-1 flex-1 min-w-0">
              <div className="font-semibold text-[var(--text-primary)]">
                One-time cloud database update needed to save custom PINs
              </div>
              <p className="text-[var(--text-secondary)]">
                Starter PIN <strong className="text-[var(--text-primary)]">1234</strong> works right now for everyone. To save custom PINs in Supabase cloud, run this one-line SQL in your Supabase SQL Editor (from{' '}
                <code>supabase/migrations/017_staff_pin_security.sql</code>):
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <code className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[11px] font-mono text-[var(--text-primary)]">
                  {MIGRATION_017_SQL}
                </code>
                <button
                  type="button"
                  onClick={copySql}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                >
                  {copiedSql ? (
                    <>
                      <Check className="h-3 w-3 text-[var(--status-green)]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy SQL</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          data-testid="staff-pin-feedback"
          className={cn(
            'rounded-xl border px-4 py-3 text-xs font-medium',
            feedback.type === 'success'
              ? 'border-[var(--status-green-border)] bg-[var(--status-green-bg)] text-[var(--status-green)]'
              : 'border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-text-strong)]'
          )}
        >
          {feedback.message}
        </div>
      )}

      {/* Team Member Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {staffList.map((member) => {
          const roleMeta = ROLE_SUMMARIES.find((r) => r.role === member.role);
          const isCurrent = member.id === activeStaffId;
          const isEditing = editingStaffId === member.id;
          const isAdminPortal = isAdminPortalMember(member);

          return (
            <div
              key={member.id}
              data-testid={`staff-card-${member.id}`}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 shadow-2xs space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft-bg)] text-xs font-semibold text-[var(--accent-primary)]">
                    {member.fullName
                      .split(' ')
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join('')}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {member.fullName}
                      </span>
                      {isCurrent && (
                        <span className="rounded-full border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-2 py-0.5 text-[10px] font-semibold text-[var(--status-green)]">
                          You
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-[var(--text-secondary)]">
                      {member.department || 'Store Operations'}
                    </div>
                  </div>
                </div>

                <span
                  className={cn(
                    'shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                    isAdminPortal
                      ? 'border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-primary)]'
                      : 'border-[var(--status-green-border)] bg-[var(--status-green-bg)] text-[var(--status-green)]'
                  )}
                >
                  {isAdminPortal ? 'Admin Login' : 'Staff Login'}
                </span>
              </div>

              <div className="space-y-1 text-xs text-[var(--text-secondary)]">
                <div className="flex items-center gap-1.5 truncate">
                  <Mail className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  <span className="truncate">{member.email}</span>
                </div>
                {member.phone && (
                  <div className="flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 shrink-0 opacity-70" />
                    <span className="tabular-nums">{member.phone}</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${roleMeta?.badgeClass ?? ''}`}
                >
                  <Shield className="h-3 w-3" />
                  {ROLE_LABELS[member.role]}
                </span>
                <span className="text-[11px] text-[var(--text-muted)]">
                  {roleMeta?.pageSummary}
                </span>
              </div>

              {/* Personal 4-Digit PIN Controls */}
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <KeyRound className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Personal 4-Digit PIN
                    </span>
                    <span
                      data-testid={`staff-pin-status-${member.id}`}
                      className={cn(
                        'rounded-full border px-2 py-0.5 text-[10px] font-semibold',
                        member.hasCustomPin
                          ? 'border-[var(--status-green-border)] bg-[var(--status-green-bg)] text-[var(--status-green)]'
                          : 'border-[var(--status-orange-border)] bg-[var(--status-orange-bg)] text-[var(--status-orange)]'
                      )}
                    >
                      {member.hasCustomPin
                        ? 'Custom PIN set'
                        : 'Starter PIN (1234)'}
                    </span>
                  </div>

                  {canManagePins && !isEditing && (
                    <button
                      type="button"
                      data-testid={`edit-pin-btn-${member.id}`}
                      onClick={() => startEditing(member)}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-primary)] hover:bg-[var(--bg-hover)] transition-colors"
                    >
                      {member.hasCustomPin ? 'Change PIN' : 'Set Personal PIN'}
                    </button>
                  )}
                </div>

                {isEditing && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <div className="relative flex-1 min-w-[140px]">
                      <input
                        type={showPinText ? 'text' : 'password'}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={4}
                        placeholder="Enter 4 digits"
                        aria-label={`New 4-digit PIN for ${member.fullName}`}
                        data-testid={`staff-pin-input-${member.id}`}
                        value={pinInput}
                        onChange={(e) =>
                          setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void savePin(member.id, false);
                          } else if (e.key === 'Escape') {
                            setEditingStaffId(null);
                            setPinInput('');
                          }
                        }}
                        className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 pr-8 text-xs font-semibold tracking-widest text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPinText((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        aria-label={showPinText ? 'Hide PIN' : 'Show PIN'}
                      >
                        {showPinText ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={saving || pinInput.length !== 4}
                      data-testid={`save-pin-btn-${member.id}`}
                      onClick={() => void savePin(member.id, false)}
                      className="rounded-lg bg-[var(--accent-solid-bg)] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[var(--accent-solid-hover)] disabled:opacity-50 transition-colors"
                    >
                      {saving ? 'Saving...' : 'Save PIN'}
                    </button>

                    {member.hasCustomPin && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void savePin(member.id, true)}
                        title="Reset back to starter PIN 1234"
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setEditingStaffId(null);
                        setPinInput('');
                      }}
                      className="rounded-lg px-2 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Role & Page Access Matrix */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-6 shadow-2xs space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Role &amp; Page Access Rules
          </h2>
          <p className="text-xs text-[var(--text-secondary)]">
            Each member signs in from the Welcome Page with their personal 4-digit PIN and automatically sees only the pages authorized for their role.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {ROLE_SUMMARIES.map((item) => (
            <div
              key={item.role}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${item.badgeClass}`}
                >
                  {ROLE_LABELS[item.role]}
                </span>
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                  {item.pageSummary}
                </span>
              </div>
              <ul className="space-y-1.5">
                {item.capabilities.map((cap) => (
                  <li
                    key={cap}
                    className="flex items-start gap-2 text-xs text-[var(--text-secondary)]"
                  >
                    <Check className="h-3.5 w-3.5 text-[var(--status-green)] shrink-0 mt-0.5" />
                    <span>{cap}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
