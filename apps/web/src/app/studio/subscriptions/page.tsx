'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, ShieldCheck, ShieldOff } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StudioNav } from '@/components/StudioNav';

interface SupportUser {
  id: string;
  email: string;
  full_name: string;
  role: string;
  plan_id: string | null;
  subscription_status: string | null;
  active_tier_rank: number | null;
  valid_until: string | null;
}

export default function StudioSubscriptionsPage() {
  const { user, isStaff } = useAuth();
  const qc = useQueryClient();
  const [search, setSearch] = useState('');

  const usersQuery = useQuery({
    queryKey: ['support-users', search],
    enabled: Boolean(user && isStaff),
    queryFn: () => apiFetch<{ users: SupportUser[] }>(`/subscriptions/support/users?q=${encodeURIComponent(search)}`)
  });

  const grantMutation = useMutation({
    mutationFn: (payload: { userId: string; planId: string; daysValid: number; reason: string }) =>
      apiFetch('/subscriptions/support/grant-entitlement', {
        method: 'POST',
        body: JSON.stringify(payload)
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['support-users'] })
  });

  const expireMutation = useMutation({
    mutationFn: (userId: string) =>
      apiFetch('/subscriptions/support/expire-user', {
        method: 'POST',
        body: JSON.stringify({ userId, reason: 'Support desk expiration' })
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['support-users'] })
  });

  return (
    <div>
      <StudioNav />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-white">Subscriber Support Console</h1>
            <p className="mt-1 text-sm text-[#9CA3AF]">
              Inspect member entitlements, grant extensions, or revoke lapsed plans
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 text-[#6B7280] absolute left-3 top-3" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search member email or name..."
              className="w-full rounded-xl border border-white/10 bg-[#111319] pl-9 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#E5382B]"
            />
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#111319] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/[0.08] bg-[#0D0F14] text-xs uppercase text-[#9CA3AF]">
                <tr>
                  <th className="px-5 py-3.5">Member</th>
                  <th className="px-4 py-3.5">Role</th>
                  <th className="px-4 py-3.5">Plan</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5">Valid Until</th>
                  <th className="px-5 py-3.5 text-right">Entitlement Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {(usersQuery.data?.users ?? []).map((u) => (
                  <tr key={u.id}>
                    <td className="px-5 py-3.5">
                      <p className="font-medium text-white">{u.full_name}</p>
                      <p className="text-xs text-[#9CA3AF]">{u.email}</p>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[#D1D5DB]">{u.role}</td>
                    <td className="px-4 py-3.5 uppercase font-semibold text-[#F59E0B]">{u.plan_id ?? 'none'}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-semibold uppercase ${
                          u.active_tier_rank !== null
                            ? 'bg-[#10B981]/15 text-[#34D399]'
                            : 'bg-[#E5382B]/15 text-[#FCA5A5]'
                        }`}
                      >
                        {u.active_tier_rank !== null ? 'Active' : u.subscription_status ?? 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-mono-code text-xs text-[#9CA3AF]">
                      {u.valid_until ? new Date(u.valid_until).toLocaleDateString() : '—'}
                    </td>
                    <td className="px-5 py-3.5 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() =>
                          grantMutation.mutate({
                            userId: u.id,
                            planId: 'ultra',
                            daysValid: 30,
                            reason: 'Support Ultra 30-day grant'
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#10B981]/20 px-3 py-1.5 text-xs font-semibold text-[#34D399] hover:bg-[#10B981]/30"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" /> Grant Ultra
                      </button>
                      <button
                        type="button"
                        onClick={() => expireMutation.mutate(u.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E5382B]/40 px-3 py-1.5 text-xs font-semibold text-[#FCA5A5] hover:bg-[#E5382B]/15"
                      >
                        <ShieldOff className="h-3.5 w-3.5" /> Expire
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
