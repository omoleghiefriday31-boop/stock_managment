import type { StockStatus, TransactionType } from '@/lib/types/inventory';
import { cn } from '@/lib/utils';

const STATUS_CONFIG: Record<
  StockStatus,
  { label: string; dot: string; classes: string }
> = {
  healthy: {
    label: 'In Stock',
    dot: 'bg-[#168653]',
    classes: 'bg-[#ECFDF5] text-[#168653] border-[#BDE8D3]',
  },
  low_stock: {
    label: 'Running Low',
    dot: 'bg-[#D99B26]',
    classes: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  },
  critical: {
    label: 'Critical',
    dot: 'bg-[#D77A27]',
    classes: 'bg-[#FFF7ED] text-[#C25E0E] border-[#FED7AA]',
  },
  out_of_stock: {
    label: 'Out of Stock',
    dot: 'bg-[#DC4444]',
    classes: 'bg-[#FEF2F2] text-[#C82828] border-[#FECACA]',
  },
  inactive: {
    label: 'Inactive',
    dot: 'bg-[#94A3B8]',
    classes: 'bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]',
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
    classes: 'bg-[#EEF2FF] text-[#4263EB] border-[#D3DCFA]',
  },
  stock_in: {
    label: 'Stock In',
    classes: 'bg-[#ECFDF5] text-[#168653] border-[#BDE8D3]',
  },
  stock_out: {
    label: 'Used',
    classes: 'bg-[#FFF7ED] text-[#D77A27] border-[#FED7AA]',
  },
  adjustment_in: {
    label: 'Adj (+)',
    classes: 'bg-[#F3EFFE] text-[#8055CC] border-[#DDD2FA]',
  },
  adjustment_out: {
    label: 'Adj (-)',
    classes: 'bg-[#FEF2F2] text-[#DC4444] border-[#FECACA]',
  },
  reversal: {
    label: 'Reversal',
    classes: 'bg-[#F1F5F9] text-[#64748B] border-[#E2E8F0]',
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
