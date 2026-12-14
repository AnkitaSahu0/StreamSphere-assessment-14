'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CreditCard, ShieldAlert, Sparkles } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatPrice } from '@/lib/format';

interface Plan {
  id: string;
  name: string;
  tagline: string;
  price_cents: number;
  max_resolution: string;
  max_concurrent_devices: number;
  tier_rank: number;
  features_json: string[];
}

export default function SubscriptionsPage() {
  const { user, subscription, entitlement, refreshProfile } = useAuth();
  const qc = useQueryClient();
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const plansQuery = useQuery({
    queryKey: ['plans'],
    queryFn: () => apiFetch<{ plans: Plan[] }>('/subscriptions/plans')
  });

  const meSubQuery = useQuery({
    queryKey: ['my-subscription', user?.id],
    enabled: Boolean(user),
    queryFn: () =>
      apiFetch<{
        invoices: Array<{
          id: string;
          plan_name: string;
          amount_cents: number;
          event_type: string;
          status: string;
          created_at: string;
        }>;
      }>('/subscriptions/me')
  });

  const checkoutMutation = useMutation({
    mutationFn: (planId: string) =>
      apiFetch('/subscriptions/checkout', {
        method: 'POST',
        body: JSON.stringify({
          planId,
          idempotencyKey: `web_chk_${user?.id}_${planId}_${Date.now()}`
        })
      }),
    onSuccess: async () => {
      setFeedback({ type: 'ok', text: 'Membership updated and active immediately.' });
      await refreshProfile();
      await qc.invalidateQueries({ queryKey: ['my-subscription'] });
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Unable to process plan change.'
      });
    }
  });

  const cancelMutation = useMutation({
    mutationFn: () => apiFetch('/subscriptions/cancel', { method: 'POST' }),
    onSuccess: async () => {
      setFeedback({ type: 'ok', text: 'Subscription canceled. Protected playback access has been deactivated.' });
      await refreshProfile();
      await qc.invalidateQueries({ queryKey: ['my-subscription'] });
    }
  });

  const plans = plansQuery.data?.plans ?? [];
  const invoices = meSubQuery.data?.invoices ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 space-y-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-xs font-bold uppercase tracking-widest text-[#F59E0B]">Membership & Billing</span>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-white">Choose Your StreamSphere Plan</h1>
          <p className="mt-1 text-sm text-[#9CA3AF]">
            Upgrade or switch tiers anytime with instant entitlement activation across your devices.
          </p>
        </div>

        {user && subscription && (
          <div className="rounded-xl border border-white/10 bg-[#111319] px-4 py-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="text-[#9CA3AF]">Current Plan:</span>
              <span className="font-bold text-white">{subscription.plan_name}</span>
              <span
                className={`rounded px-2 py-0.5 text-[11px] font-semibold uppercase ${
                  entitlement ? 'bg-[#10B981]/15 text-[#34D399]' : 'bg-[#E5382B]/15 text-[#E5382B]'
                }`}
              >
                {entitlement ? 'Active' : subscription.status}
              </span>
            </div>
            {entitlement && (
              <p className="text-xs text-[#9CA3AF] mt-1">
                Up to {entitlement.max_resolution} · {entitlement.max_concurrent_devices} concurrent screen(s)
              </p>
            )}
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-[#10B981]/40 bg-[#10B981]/10 text-[#34D399]'
              : 'border-[#E5382B]/40 bg-[#E5382B]/10 text-[#FCA5A5]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Plans Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        {plans.map((plan) => {
          const isCurrent = Boolean(entitlement && subscription?.plan_id === plan.id && subscription?.status === 'active');
          const highlight = plan.id === 'plus';

          return (
            <div
              key={plan.id}
              className={`rounded-2xl border p-6 flex flex-col justify-between transition-all ${
                highlight
                  ? 'border-[#E5382B] bg-gradient-to-b from-[#1B0E10] to-[#111319]'
                  : 'border-white/10 bg-[#111319]'
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-xl font-bold text-white">{plan.name}</h2>
                  {highlight && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#E5382B] px-2.5 py-0.5 text-[10px] font-bold uppercase text-white">
                      <Sparkles className="h-3 w-3" /> Popular
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs text-[#9CA3AF] min-h-[34px]">{plan.tagline}</p>

                <div className="mt-5 flex items-baseline gap-1">
                  <span className="font-display text-3xl font-extrabold text-white">
                    {formatPrice(plan.price_cents)}
                  </span>
                  {plan.price_cents > 0 && <span className="text-xs text-[#9CA3AF]">/ month</span>}
                </div>

                <ul className="mt-6 space-y-2.5 text-sm text-[#D1D5DB]">
                  {(plan.features_json ?? []).map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="h-4 w-4 text-[#10B981] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-7">
                {!user ? (
                  <Link
                    href="/auth/register"
                    className="block w-full text-center rounded-xl bg-[#E5382B] hover:bg-[#F0493C] py-2.5 text-sm font-semibold text-white transition-colors"
                  >
                    Create Account
                  </Link>
                ) : isCurrent ? (
                  <button
                    type="button"
                    disabled
                    className="w-full rounded-xl border border-[#10B981]/40 bg-[#10B981]/10 py-2.5 text-sm font-semibold text-[#34D399]"
                  >
                    Active Plan
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={checkoutMutation.isPending}
                    onClick={() => checkoutMutation.mutate(plan.id)}
                    className={`w-full rounded-xl py-2.5 text-sm font-semibold transition-colors ${
                      highlight
                        ? 'bg-[#E5382B] hover:bg-[#F0493C] text-white'
                        : 'border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] text-white'
                    }`}
                  >
                    {checkoutMutation.isPending ? 'Updating...' : `Select ${plan.name}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Cancel & Invoices */}
      {user && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="rounded-2xl border border-white/10 bg-[#111319] p-6 space-y-4">
            <div className="flex items-center gap-2 text-white font-display font-bold text-lg">
              <ShieldAlert className="h-5 w-5 text-[#F59E0B]" />
              Subscription Controls
            </div>
            <p className="text-sm text-[#9CA3AF] leading-relaxed">
              Canceling immediately ends active paid entitlements and terminates protected playback sessions across linked devices.
            </p>
            <button
              type="button"
              disabled={!entitlement || cancelMutation.isPending}
              onClick={() => cancelMutation.mutate()}
              className="rounded-xl border border-[#E5382B]/40 bg-[#E5382B]/10 hover:bg-[#E5382B]/20 px-4 py-2.5 text-sm font-semibold text-[#FCA5A5] disabled:opacity-40"
            >
              Cancel Subscription
            </button>
          </div>

          <div className="lg:col-span-2 rounded-2xl border border-white/10 bg-[#111319] p-6">
            <div className="flex items-center gap-2 text-white font-display font-bold text-lg mb-4">
              <CreditCard className="h-5 w-5 text-[#E5382B]" />
              Billing & Payment Events
            </div>
            {invoices.length === 0 ? (
              <p className="text-sm text-[#9CA3AF]">No billing events recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-white/[0.08] text-xs uppercase text-[#9CA3AF]">
                    <tr>
                      <th className="py-2.5 pr-4">Date</th>
                      <th className="py-2.5 pr-4">Plan</th>
                      <th className="py-2.5 pr-4">Event</th>
                      <th className="py-2.5 pr-4">Amount</th>
                      <th className="py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {invoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className="py-3 pr-4 font-mono-code text-xs text-[#9CA3AF]">
                          {new Date(inv.created_at).toLocaleDateString()}
                        </td>
                        <td className="py-3 pr-4 text-white font-medium">{inv.plan_name}</td>
                        <td className="py-3 pr-4 text-[#D1D5DB]">{inv.event_type}</td>
                        <td className="py-3 pr-4 font-mono-code text-white">{formatPrice(inv.amount_cents)}</td>
                        <td className="py-3">
                          <span className="rounded bg-[#10B981]/15 px-2 py-0.5 text-xs font-medium text-[#34D399]">
                            {inv.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
