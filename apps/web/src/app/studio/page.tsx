'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Activity, DollarSign, Film, ShieldAlert, Tv, Users } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatPrice, tierLabel } from '@/lib/format';
import { StudioNav } from '@/components/StudioNav';

interface StudioOverview {
  kpis: {
    publishedTitles: number;
    totalTitles: number;
    activePaidSubscribers: number;
    activePlaybackSessions: number;
    totalWatchEvents: number;
    totalRevenueCents: number;
    paymentCount: number;
  };
  topTitles: Array<{
    id: string;
    slug: string;
    title: string;
    category: string;
    required_tier_rank: number;
    viewers: number;
    avg_completion_pct: number;
  }>;
  jobStats: Array<{ status: string; count: number }>;
  categoryBreakdown: Array<{ category: string; watches: number }>;
}

export default function StudioOverviewPage() {
  const { user, isStaff, loading } = useAuth();

  const overviewQuery = useQuery({
    queryKey: ['studio-overview'],
    enabled: Boolean(user && isStaff),
    queryFn: () => apiFetch<StudioOverview>('/analytics/studio/overview')
  });

  if (!loading && (!user || !isStaff)) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <ShieldAlert className="mx-auto h-12 w-12 text-[#E5382B]" />
        <h1 className="mt-4 font-display text-2xl font-bold text-white">Studio Access Required</h1>
        <p className="mt-2 text-sm text-[#9CA3AF]">
          Sign in with an editor, operations, support, or administrator account to open the studio desk.
        </p>
        <Link href="/auth/login" className="mt-6 inline-block rounded-xl bg-[#E5382B] px-6 py-3 text-sm font-semibold text-white">
          Sign In
        </Link>
      </div>
    );
  }

  const data = overviewQuery.data;

  return (
    <div>
      <StudioNav />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Studio Analytics & Telemetry</h1>
          <p className="mt-1 text-sm text-[#9CA3AF]">
            Live catalog engagement, subscriber activity, and media processing throughput
          </p>
        </div>

        {/* KPI Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              label: 'Published Titles',
              value: `${data?.kpis.publishedTitles ?? 0} / ${data?.kpis.totalTitles ?? 0}`,
              icon: Film,
              accent: 'text-[#E5382B]'
            },
            {
              label: 'Paid Subscribers',
              value: String(data?.kpis.activePaidSubscribers ?? 0),
              icon: Users,
              accent: 'text-[#F59E0B]'
            },
            {
              label: 'Live Playback Sessions',
              value: String(data?.kpis.activePlaybackSessions ?? 0),
              icon: Tv,
              accent: 'text-[#10B981]'
            },
            {
              label: 'Captured Billing',
              value: formatPrice(data?.kpis.totalRevenueCents ?? 0),
              icon: DollarSign,
              accent: 'text-sky-400'
            }
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div key={kpi.label} className="rounded-2xl border border-white/10 bg-[#111319] p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wider text-[#9CA3AF]">{kpi.label}</span>
                  <Icon className={`h-5 w-5 ${kpi.accent}`} />
                </div>
                <p className="mt-3 font-display text-3xl font-extrabold text-white">{kpi.value}</p>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Top Titles Table */}
          <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-[#111319] p-6">
            <h2 className="font-display text-xl font-bold text-white mb-4">Top Performing Titles</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-white/[0.08] text-xs uppercase text-[#9CA3AF]">
                  <tr>
                    <th className="py-2.5 pr-4">Title</th>
                    <th className="py-2.5 pr-4">Format</th>
                    <th className="py-2.5 pr-4">Tier</th>
                    <th className="py-2.5 pr-4">Viewers</th>
                    <th className="py-2.5">Avg Completion</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {(data?.topTitles ?? []).map((t) => (
                    <tr key={t.id}>
                      <td className="py-3 pr-4 font-medium text-white">
                        <Link href={`/title/${t.slug}`} className="hover:text-[#E5382B]">
                          {t.title}
                        </Link>
                      </td>
                      <td className="py-3 pr-4 capitalize text-[#9CA3AF]">{t.category}</td>
                      <td className="py-3 pr-4 text-[#F59E0B]">{tierLabel(t.required_tier_rank)}</td>
                      <td className="py-3 pr-4 font-mono-code text-white">{t.viewers}</td>
                      <td className="py-3 font-mono-code text-[#34D399]">{t.avg_completion_pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pipeline & Category Summary */}
          <div className="space-y-6">
            <div className="rounded-2xl border border-white/10 bg-[#111319] p-6">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2 mb-4">
                <Activity className="h-4 w-4 text-[#E5382B]" />
                Media Job Pipeline
              </h2>
              <div className="space-y-2.5">
                {(data?.jobStats ?? []).map((j) => (
                  <div key={j.status} className="flex items-center justify-between text-sm">
                    <span className="capitalize text-[#D1D5DB]">{j.status.replace('_', ' ')}</span>
                    <span className="rounded-md bg-white/[0.06] px-2.5 py-0.5 font-mono-code text-xs text-white">
                      {j.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#111319] p-6">
              <h2 className="font-display text-lg font-bold text-white mb-4">Watches by Format</h2>
              <div className="space-y-3">
                {(data?.categoryBreakdown ?? []).map((c) => (
                  <div key={c.category}>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="capitalize text-[#D1D5DB]">{c.category}</span>
                      <span className="font-mono-code text-white">{c.watches}</span>
                    </div>
                    <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
                      <div
                        className="h-full bg-[#E5382B]"
                        style={{ width: `${Math.min(100, Math.max(12, c.watches * 25))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
