'use client';

import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTheme } from '@/components/theme/theme-provider';
import type { MovementBucketPoint } from '@/lib/types/inventory';

export function StockMovementBarChart({
  data,
}: {
  data: MovementBucketPoint[];
}) {
  const { theme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const isDark = theme === 'dark';
  const gridColor = isDark ? '#242D3D' : '#E7EAF0';
  const tickColor = isDark ? '#9AA6B7' : '#748096';
  const tooltipBg = isDark ? '#1A2230' : '#FFFFFF';
  const tooltipBorder = isDark ? '#293241' : '#E7EAF0';
  const tooltipText = isDark ? '#F1F5F9' : '#172033';
  const greenColor = isDark ? '#42C98A' : '#168653';
  const orangeColor = isDark ? '#F0B45D' : '#D77A27';

  if (!mounted) {
    return <div className="h-[270px] w-full rounded-lg bg-[var(--bg-elevated)]" />;
  }

  const hasData = data.some((d) => d.received > 0 || d.issued > 0);
  if (!hasData) {
    return (
      <div className="flex h-[270px] items-center justify-center rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-sm text-[var(--text-secondary)]">
        No stock receipts or issues recorded during this date range.
      </div>
    );
  }

  return (
    <div className="h-[270px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: tickColor, fontSize: 11 }}
            axisLine={{ stroke: gridColor }}
            tickLine={false}
            minTickGap={18}
          />
          <YAxis
            tick={{ fill: tickColor, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: tooltipBg,
              borderColor: tooltipBorder,
              borderRadius: '10px',
              fontSize: '12px',
              color: tooltipText,
              boxShadow: isDark
                ? '0 10px 28px rgba(0, 0, 0, 0.45)'
                : '0 6px 18px rgba(15, 23, 42, 0.08)',
            }}
          />
          <Legend
            wrapperStyle={{ fontSize: '12px', paddingTop: '8px', color: tickColor }}
            iconType="circle"
          />
          <Bar
            dataKey="received"
            name="Stock Received"
            fill={greenColor}
            radius={[4, 4, 0, 0]}
            maxBarSize={24}
          />
          <Bar
            dataKey="issued"
            name="Stock Issued"
            fill={orangeColor}
            radius={[4, 4, 0, 0]}
            maxBarSize={24}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MonthlyConsumptionAreaChart({
  data,
}: {
  data: MovementBucketPoint[];
}) {
  const { theme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const isDark = theme === 'dark';
  const gridColor = isDark ? '#242D3D' : '#E7EAF0';
  const tickColor = isDark ? '#9AA6B7' : '#748096';
  const tooltipBg = isDark ? '#1A2230' : '#FFFFFF';
  const tooltipBorder = isDark ? '#293241' : '#E7EAF0';
  const tooltipText = isDark ? '#F1F5F9' : '#172033';
  const greenColor = isDark ? '#42C98A' : '#168653';
  const orangeColor = isDark ? '#F0B45D' : '#D77A27';

  if (!mounted) {
    return <div className="h-[270px] w-full rounded-lg bg-[var(--bg-elevated)]" />;
  }

  const hasData = data.some((d) => d.received > 0 || d.issued > 0);
  if (!hasData) {
    return (
      <div className="flex h-[270px] items-center justify-center rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-sm text-[var(--text-secondary)]">
        No monthly consumption trend recorded yet.
      </div>
    );
  }

  return (
    <div className="h-[270px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="issuedGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={orangeColor} stopOpacity={0.22} />
              <stop offset="95%" stopColor={orangeColor} stopOpacity={0} />
            </linearGradient>
            <linearGradient id="receivedGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={greenColor} stopOpacity={0.18} />
              <stop offset="95%" stopColor={greenColor} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: tickColor, fontSize: 11 }}
            axisLine={{ stroke: gridColor }}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: tickColor, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: tooltipBg,
              borderColor: tooltipBorder,
              borderRadius: '10px',
              fontSize: '12px',
              color: tooltipText,
              boxShadow: isDark
                ? '0 10px 28px rgba(0, 0, 0, 0.45)'
                : '0 6px 18px rgba(15, 23, 42, 0.08)',
            }}
          />
          <Legend
            wrapperStyle={{ fontSize: '12px', paddingTop: '8px', color: tickColor }}
            iconType="circle"
          />
          <Area
            type="monotone"
            dataKey="issued"
            name="Monthly Consumption (Issued)"
            stroke={orangeColor}
            strokeWidth={2}
            fill="url(#issuedGrad)"
          />
          <Area
            type="monotone"
            dataKey="received"
            name="Monthly Replenishment (Received)"
            stroke={greenColor}
            strokeWidth={2}
            fill="url(#receivedGrad)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
