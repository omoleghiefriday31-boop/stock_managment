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
import type { MovementBucketPoint } from '@/lib/types/inventory';

export function StockMovementBarChart({
  data,
}: {
  data: MovementBucketPoint[];
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return <div className="h-[270px] w-full rounded-lg bg-[#F8FAFC]" />;
  }

  const hasData = data.some((d) => d.received > 0 || d.issued > 0);
  if (!hasData) {
    return (
      <div className="flex h-[270px] items-center justify-center rounded-lg border border-dashed border-[#E5E7EB] bg-[#F8FAFC] text-sm text-[#64748B]">
        No stock receipts or issues recorded during this date range.
      </div>
    );
  }

  return (
    <div className="h-[270px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: '#64748B', fontSize: 11 }}
            axisLine={{ stroke: '#E5E7EB' }}
            tickLine={false}
            minTickGap={18}
          />
          <YAxis
            tick={{ fill: '#64748B', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#FFFFFF',
              borderColor: '#E5E7EB',
              borderRadius: '8px',
              fontSize: '12px',
              color: '#172033',
              boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
            }}
          />
          <Legend
            wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
            iconType="circle"
          />
          <Bar
            dataKey="received"
            name="Stock Received"
            fill="#8D1435"
            radius={[4, 4, 0, 0]}
            maxBarSize={24}
          />
          <Bar
            dataKey="issued"
            name="Stock Issued"
            fill="#E6A23C"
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
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return <div className="h-[270px] w-full rounded-lg bg-[#F8FAFC]" />;
  }

  const hasData = data.some((d) => d.received > 0 || d.issued > 0);
  if (!hasData) {
    return (
      <div className="flex h-[270px] items-center justify-center rounded-lg border border-dashed border-[#E5E7EB] bg-[#F8FAFC] text-sm text-[#64748B]">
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
              <stop offset="5%" stopColor="#8D1435" stopOpacity={0.16} />
              <stop offset="95%" stopColor="#8D1435" stopOpacity={0} />
            </linearGradient>
            <linearGradient id="receivedGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#16A36A" stopOpacity={0.12} />
              <stop offset="95%" stopColor="#16A36A" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fill: '#64748B', fontSize: 11 }}
            axisLine={{ stroke: '#E5E7EB' }}
            tickLine={false}
          />
          <YAxis
            tick={{ fill: '#64748B', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#FFFFFF',
              borderColor: '#E5E7EB',
              borderRadius: '8px',
              fontSize: '12px',
              color: '#172033',
              boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
            }}
          />
          <Legend
            wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }}
            iconType="circle"
          />
          <Area
            type="monotone"
            dataKey="issued"
            name="Monthly Consumption (Issued)"
            stroke="#8D1435"
            strokeWidth={2}
            fill="url(#issuedGrad)"
          />
          <Area
            type="monotone"
            dataKey="received"
            name="Monthly Replenishment (Received)"
            stroke="#16A36A"
            strokeWidth={2}
            fill="url(#receivedGrad)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
