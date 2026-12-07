import React, { useMemo, useState } from 'react';
import { BarChart3, Coins, TrendingUp } from 'lucide-react';

export interface GrowthBucket {
  dateKey: string;
  label: string;
  signups: number;
  bookings: number;
  revenuePesos: number;
}

export interface CategoryStat {
  id: string;
  name: string;
  servicesCount: number;
  bookingsCount: number;
}

export interface PaymentChartSummary {
  totalApprovedCentavos: number;
  last30dApprovedCentavos: number;
  pendingCentavos: number;
  approvedCount: number;
  pendingCount: number;
  rejectedCount: number;
}

interface AdminAnalyticsChartsProps {
  profileDates: string[];
  bookingDates: string[];
  paymentRecords: Array<{
    amount_centavos: number;
    status: 'pending' | 'approved' | 'rejected';
    created_at: string;
  }>;
  categoryStats: CategoryStat[];
}

function toLocalDateKey(isoOrDate: Date | string): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatShortLabel(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function AdminAnalyticsCharts({
  profileDates,
  bookingDates,
  paymentRecords,
  categoryStats,
}: AdminAnalyticsChartsProps) {
  const [rangeDays, setRangeDays] = useState<14 | 30>(14);
  const [hoveredGrowthIdx, setHoveredGrowthIdx] = useState<number | null>(null);
  const [hoveredRevIdx, setHoveredRevIdx] = useState<number | null>(null);

  const growthSeries = useMemo<GrowthBucket[]>(() => {
    const signupCounts = new Map<string, number>();
    for (const dt of profileDates) {
      const k = toLocalDateKey(dt);
      if (k) signupCounts.set(k, (signupCounts.get(k) ?? 0) + 1);
    }

    const bookingCounts = new Map<string, number>();
    for (const dt of bookingDates) {
      const k = toLocalDateKey(dt);
      if (k) bookingCounts.set(k, (bookingCounts.get(k) ?? 0) + 1);
    }

    const revenueMap = new Map<string, number>();
    for (const p of paymentRecords) {
      if (p.status !== 'approved') continue;
      const k = toLocalDateKey(p.created_at);
      if (k) revenueMap.set(k, (revenueMap.get(k) ?? 0) + p.amount_centavos / 100);
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const buckets: GrowthBucket[] = [];

    for (let i = rangeDays - 1; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const dateKey = toLocalDateKey(d);
      buckets.push({
        dateKey,
        label: formatShortLabel(d),
        signups: signupCounts.get(dateKey) ?? 0,
        bookings: bookingCounts.get(dateKey) ?? 0,
        revenuePesos: revenueMap.get(dateKey) ?? 0,
      });
    }
    return buckets;
  }, [profileDates, bookingDates, paymentRecords, rangeDays]);

  const paymentSummary = useMemo<PaymentChartSummary>(() => {
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    let totalApprovedCentavos = 0;
    let last30dApprovedCentavos = 0;
    let pendingCentavos = 0;
    let approvedCount = 0;
    let pendingCount = 0;
    let rejectedCount = 0;

    for (const p of paymentRecords) {
      if (p.status === 'approved') {
        approvedCount += 1;
        totalApprovedCentavos += p.amount_centavos;
        if (new Date(p.created_at).getTime() >= thirtyDaysAgo) {
          last30dApprovedCentavos += p.amount_centavos;
        }
      } else if (p.status === 'pending') {
        pendingCount += 1;
        pendingCentavos += p.amount_centavos;
      } else {
        rejectedCount += 1;
      }
    }

    return {
      totalApprovedCentavos,
      last30dApprovedCentavos,
      pendingCentavos,
      approvedCount,
      pendingCount,
      rejectedCount,
    };
  }, [paymentRecords]);

  const totalSignupsInRange = growthSeries.reduce((sum, b) => sum + b.signups, 0);
  const totalBookingsInRange = growthSeries.reduce((sum, b) => sum + b.bookings, 0);
  const maxGrowthY = Math.max(
    1,
    ...growthSeries.map((b) => Math.max(b.signups, b.bookings)),
  );

  // Build SVG polyline points (viewBox 560 x 140)
  const svgWidth = 560;
  const svgHeight = 136;
  const padX = 14;
  const padTop = 14;
  const padBottom = 10;
  const plotW = svgWidth - padX * 2;
  const plotH = svgHeight - padTop - padBottom;

  const getX = (idx: number) =>
    growthSeries.length <= 1
      ? padX + plotW / 2
      : padX + (idx / (growthSeries.length - 1)) * plotW;
  const getY = (val: number) => padTop + plotH - (val / maxGrowthY) * plotH;

  const signupPoints = growthSeries.map((b, idx) => `${getX(idx)},${getY(b.signups)}`).join(' ');
  const bookingPoints = growthSeries.map((b, idx) => `${getX(idx)},${getY(b.bookings)}`).join(' ');
  const signupAreaPath =
    growthSeries.length > 0
      ? `M ${getX(0)},${padTop + plotH} L ${signupPoints.replace(/ /g, ' L ')} L ${getX(
          growthSeries.length - 1,
        )},${padTop + plotH} Z`
      : '';

  const revenue14Series = growthSeries.slice(-14);
  const maxRevenue = Math.max(99, ...revenue14Series.map((b) => b.revenuePesos));

  const totalPayments =
    paymentSummary.approvedCount + paymentSummary.pendingCount + paymentSummary.rejectedCount;
  const approvedPct = totalPayments > 0 ? (paymentSummary.approvedCount / totalPayments) * 100 : 0;
  const pendingPct = totalPayments > 0 ? (paymentSummary.pendingCount / totalPayments) * 100 : 0;
  const rejectedPct = totalPayments > 0 ? (paymentSummary.rejectedCount / totalPayments) * 100 : 0;

  const topCategories = categoryStats.slice(0, 6);
  const maxCatScore = Math.max(
    1,
    ...topCategories.map((c) => Math.max(c.servicesCount + c.bookingsCount, c.servicesCount)),
  );

  const activeGrowthPoint =
    hoveredGrowthIdx !== null ? growthSeries[hoveredGrowthIdx] ?? null : null;
  const activeRevPoint = hoveredRevIdx !== null ? revenue14Series[hoveredRevIdx] ?? null : null;

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* 1. Marketplace Growth (14-Day / 30-Day Line + Area Chart) */}
      <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#087F5B]" />
              <h2 className="text-sm font-bold text-slate-900">Marketplace Growth</h2>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {totalSignupsInRange} signups &bull; {totalBookingsInRange} bookings in last {rangeDays}{' '}
              days
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setRangeDays(14)}
              className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                rangeDays === 14 ? 'bg-[#065F46] text-white shadow-xs' : 'text-slate-600'
              }`}
            >
              14D
            </button>
            <button
              type="button"
              onClick={() => setRangeDays(30)}
              className={`rounded-lg px-2.5 py-1 transition cursor-pointer ${
                rangeDays === 30 ? 'bg-[#065F46] text-white shadow-xs' : 'text-slate-600'
              }`}
            >
              30D
            </button>
          </div>
        </div>

        <div className="relative">
          <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <span className="h-2.5 w-2.5 rounded-full bg-[#087F5B]" />
                New Signups
              </span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                Bookings
              </span>
            </div>
            <span className="font-mono text-slate-600 min-h-[16px]">
              {activeGrowthPoint
                ? `${activeGrowthPoint.label}: ${activeGrowthPoint.signups} users, ${activeGrowthPoint.bookings} bookings`
                : 'Hover a day for details'}
            </span>
          </div>

          <svg
            viewBox={`0 0 ${svgWidth} ${svgHeight}`}
            className="w-full h-36 overflow-visible"
            onMouseLeave={() => setHoveredGrowthIdx(null)}
          >
            <defs>
              <linearGradient id="neighborlyGrowthFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10B981" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {/* Horizontal grid lines */}
            {[0, 0.5, 1].map((t) => {
              const y = padTop + plotH * (1 - t);
              return (
                <line
                  key={t}
                  x1={padX}
                  x2={svgWidth - padX}
                  y1={y}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
              );
            })}

            {signupAreaPath ? (
              <path d={signupAreaPath} fill="url(#neighborlyGrowthFill)" />
            ) : null}

            <polyline
              fill="none"
              stroke="#087F5B"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={signupPoints}
            />

            <polyline
              fill="none"
              stroke="#F59E0B"
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="5 3"
              points={bookingPoints}
            />

            {/* Hover hit columns & dots */}
            {growthSeries.map((b, idx) => {
              const x = getX(idx);
              const isHovered = hoveredGrowthIdx === idx;
              const colW = plotW / Math.max(1, growthSeries.length);
              return (
                <g key={b.dateKey}>
                  {isHovered ? (
                    <>
                      <line
                        x1={x}
                        x2={x}
                        y1={padTop}
                        y2={padTop + plotH}
                        stroke="#94A3B8"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                      />
                      <circle cx={x} cy={getY(b.signups)} r="4.5" fill="#087F5B" stroke="#fff" strokeWidth="1.5" />
                      <circle cx={x} cy={getY(b.bookings)} r="4" fill="#F59E0B" stroke="#fff" strokeWidth="1.5" />
                    </>
                  ) : null}
                  <rect
                    x={x - colW / 2}
                    y={0}
                    width={colW}
                    height={svgHeight}
                    fill="transparent"
                    className="cursor-crosshair"
                    onMouseEnter={() => setHoveredGrowthIdx(idx)}
                  />
                </g>
              );
            })}
          </svg>

          <div className="mt-1 flex justify-between text-[10px] font-medium text-slate-400">
            <span>{growthSeries[0]?.label ?? ''}</span>
            <span>{growthSeries[Math.floor(growthSeries.length / 2)]?.label ?? ''}</span>
            <span>{growthSeries[growthSeries.length - 1]?.label ?? ''}</span>
          </div>
        </div>
      </div>

      {/* 2. GCash Pro Revenue & Approvals */}
      <div className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between space-y-4">
        <div>
          <div className="flex items-center gap-2">
            <Coins className="h-4 w-4 text-[#087F5B]" />
            <h2 className="text-sm font-bold text-slate-900">GCash Pro Revenue</h2>
          </div>
          <p className="mt-2 text-2xl font-extrabold text-slate-900 tabular-nums">
            ₱{(paymentSummary.totalApprovedCentavos / 100).toLocaleString('en-PH', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </p>
          <p className="text-xs text-slate-500">
            ₱{(paymentSummary.last30dApprovedCentavos / 100).toLocaleString('en-PH')} in last 30d
            {paymentSummary.pendingCentavos > 0
              ? ` • ₱${(paymentSummary.pendingCentavos / 100).toLocaleString('en-PH')} pending`
              : ''}
          </p>
        </div>

        {/* Mini 14-day approved revenue bars */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-500">
            <span>14D Approved Trend</span>
            <span className="font-mono text-slate-600">
              {activeRevPoint ? `${activeRevPoint.label}: ₱${activeRevPoint.revenuePesos}` : 'Daily ₱'}
            </span>
          </div>
          <div
            className="flex h-16 items-end gap-1 rounded-xl bg-slate-50 px-2 pt-2 pb-1"
            onMouseLeave={() => setHoveredRevIdx(null)}
          >
            {revenue14Series.map((b, idx) => {
              const heightPct = b.revenuePesos > 0 ? Math.max(14, (b.revenuePesos / maxRevenue) * 100) : 6;
              return (
                <div
                  key={b.dateKey}
                  onMouseEnter={() => setHoveredRevIdx(idx)}
                  title={`${b.label}: ₱${b.revenuePesos}`}
                  className={`flex-1 rounded-t transition-all cursor-pointer ${
                    b.revenuePesos > 0
                      ? hoveredRevIdx === idx
                        ? 'bg-[#065F46]'
                        : 'bg-[#10B981]'
                      : 'bg-slate-200'
                  }`}
                  style={{ height: `${heightPct}%` }}
                />
              );
            })}
          </div>
        </div>

        {/* Approval ratio stacked bar + breakdown pills */}
        <div className="space-y-2">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 flex">
            {approvedPct > 0 ? (
              <div className="bg-emerald-600 h-full" style={{ width: `${approvedPct}%` }} />
            ) : null}
            {pendingPct > 0 ? (
              <div className="bg-amber-400 h-full" style={{ width: `${pendingPct}%` }} />
            ) : null}
            {rejectedPct > 0 ? (
              <div className="bg-rose-500 h-full" style={{ width: `${rejectedPct}%` }} />
            ) : null}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-semibold">
            <span className="text-emerald-700">{paymentSummary.approvedCount} Approved</span>
            <span className="text-amber-700">{paymentSummary.pendingCount} Pending</span>
            <span className="text-rose-700">{paymentSummary.rejectedCount} Rejected</span>
          </div>
        </div>
      </div>

      {/* 3. Top Service Categories (Horizontal Bar Chart) */}
      <div className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col justify-between space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[#087F5B]" />
            <h2 className="text-sm font-bold text-slate-900">Top Service Categories</h2>
          </div>
          <span className="text-[11px] font-medium text-slate-400">Listings / Bookings</span>
        </div>

        {topCategories.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-400">No active category data yet.</p>
        ) : (
          <div className="space-y-2.5">
            {topCategories.map((cat) => {
              const combined = cat.servicesCount + cat.bookingsCount;
              const widthPct = Math.max(8, (combined / maxCatScore) * 100);
              return (
                <div key={cat.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-700 truncate">{cat.name}</span>
                    <span className="font-mono text-[11px] text-slate-500 shrink-0">
                      {cat.servicesCount} svc &bull; {cat.bookingsCount} bk
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#065F46] to-[#10B981]"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
