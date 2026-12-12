import type { StockStatus, TransactionType } from '@/lib/types/inventory';
import { cn } from '@/lib/utils';

const STATUS_CONFIG: Record<
  StockStatus,
  { label: string; dot: string; classes: string }
> = {
  healthy: {
    label: 'In Stock',
    dot: 'bg-[var(--status-green)]',
    classes:
      'bg-[var(--status-green-bg)] text-[var(--status-green)] border-[var(--status-green-border)]',
  },
  low_stock: {
    label: 'Running Low',
    dot: 'bg-[var(--status-amber)]',
    classes:
      'bg-[var(--status-amber-bg)] text-[var(--status-amber-text)] border-[var(--status-amber-border)]',
  },
  critical: {
    label: 'Critical',
    dot: 'bg-[var(--status-orange)]',
    classes:
      'bg-[var(--status-orange-bg)] text-[var(--status-orange-text-strong)] border-[var(--status-orange-border)]',
  },
  out_of_stock: {
    label: 'Out of Stock',
    dot: 'bg-[var(--status-danger)]',
    classes:
      'bg-[var(--status-danger-bg)] text-[var(--status-danger-text-strong)] border-[var(--status-danger-border)]',
  },
  inactive: {
    label: 'Inactive',
    dot: 'bg-[var(--status-neutral-dot)]',
    classes:
      'bg-[var(--status-neutral-bg)] text-[var(--status-neutral-text)] border-[var(--status-neutral-border)]',
  },
};

export function StockStatusBadge({
  status,
  className,
}: {
  status: StockStatus;
  className?: string;
}) {
  const cfg = STATUS_CONFIG[status] ?? STATUS_CONFIG.healthy;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap transition-colors',
        cfg.classes,
        className
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', cfg.dot)} />
      {cfg.label}
    </span>
  );
}

const TX_CONFIG: Record<
  TransactionType,
  { label: string; classes: string }
> = {
  opening: {
    label: 'Opening',
    classes:
      'bg-[var(--accent-soft-bg)] text-[var(--accent-primary)] border-[var(--accent-soft-border)]',
  },
  stock_in: {
    label: 'Stock In',
    classes:
      'bg-[var(--status-green-bg)] text-[var(--status-green)] border-[var(--status-green-border)]',
  },
  stock_out: {
    label: 'Used',
    classes:
      'bg-[var(--status-orange-bg)] text-[var(--status-orange)] border-[var(--status-orange-border)]',
  },
  adjustment_in: {
    label: 'Adj (+)',
    classes:
      'bg-[var(--status-purple-bg)] text-[var(--status-purple)] border-[var(--status-purple-border)]',
  },
  adjustment_out: {
    label: 'Adj (-)',
    classes:
      'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]',
  },
  reversal: {
    label: 'Reversal',
    classes:
      'bg-[var(--status-neutral-bg)] text-[var(--status-neutral-text)] border-[var(--status-neutral-border)]',
  },
};

export function TransactionTypeBadge({
  type,
  className,
}: {
  type: TransactionType;
  className?: string;
}) {
  const cfg = TX_CONFIG[type] ?? TX_CONFIG.stock_in;
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
        cfg.classes,
        className
      )}
    >
      {cfg.label}
    </span>
  );
}
