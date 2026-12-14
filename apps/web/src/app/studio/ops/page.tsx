'use client';

import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, AlertOctagon, CheckCircle2, FileText, Radio, ShieldOff } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { StudioNav } from '@/components/StudioNav';

interface IncidentFlag {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
  updated_at: string;
}

export default function StudioOpsPage() {
  const { user, isStaff } = useAuth();
  const qc = useQueryClient();

  const readyQuery = useQuery({
    queryKey: ['ops-ready'],
    enabled: Boolean(user && isStaff),
    refetchInterval: 8000,
    queryFn: () =>
      apiFetch<{
        ready: boolean;
        dependencies: {
          database: { ok: boolean };
          cache: { ok: boolean };
          mediaProcessor: { ok: boolean; latencyMs: number };
        };
      }>('/ready')
  });

  const incidentsQuery = useQuery({
    queryKey: ['ops-incidents'],
    enabled: Boolean(user && isStaff),
    queryFn: () => apiFetch<{ incidents: IncidentFlag[] }>('/ops/incidents')
  });

  const sessionsQuery = useQuery({
    queryKey: ['ops-sessions'],
    enabled: Boolean(user && isStaff),
    queryFn: () =>
      apiFetch<{
        sessions: Array<{
          id: string;
          email: string;
          title_name: string;
          device_name: string;
          quality_label: string;
          status: string;
          started_at: string;
        }>;
      }>('/ops/sessions')
  });

  const auditQuery = useQuery({
    queryKey: ['ops-audit'],
    enabled: Boolean(user && isStaff),
    queryFn: () =>
      apiFetch<{
        logs: Array<{
          id: string;
          action: string;
          entity_type: string;
          actor_email: string | null;
          created_at: string;
        }>;
      }>('/ops/audit-logs')
  });

  const toggleIncident = useMutation({
    mutationFn: ({ key, enabled }: { key: string; enabled: boolean }) =>
      apiFetch(`/ops/incidents/${key}`, {
        method: 'POST',
        body: JSON.stringify({ enabled })
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['ops-incidents'] })
  });

  const revokeSession = useMutation({
    mutationFn: (id: string) => apiFetch(`/ops/sessions/${id}/revoke`, { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['ops-sessions'] })
  });

  const deps = readyQuery.data?.dependencies;

  return (
    <div>
      <StudioNav />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Operations & Incident Simulation</h1>
          <p className="mt-1 text-sm text-[#9CA3AF]">
            Monitor service health, terminate live playback sessions, and run controlled incident drills
          </p>
        </div>

        {/* Service Readiness */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {[
            { name: 'Primary Data Store', ok: deps?.database.ok ?? false },
            { name: 'Session & Rate Cache', ok: deps?.cache.ok ?? false },
            {
              name: 'Media & Ranking Engine',
              ok: deps?.mediaProcessor.ok ?? false,
              extra: deps?.mediaProcessor ? `${deps.mediaProcessor.latencyMs} ms` : undefined
            }
          ].map((svc) => (
            <div
              key={svc.name}
              className="rounded-2xl border border-white/10 bg-[#111319] p-5 flex items-center justify-between"
            >
              <div>
                <p className="text-xs uppercase tracking-wider text-[#9CA3AF]">{svc.name}</p>
                <p className="mt-1 font-display text-lg font-bold text-white">
                  {svc.ok ? 'Operational' : 'Degraded'}
                </p>
                {svc.extra && <p className="font-mono-code text-xs text-[#9CA3AF] mt-0.5">{svc.extra}</p>}
              </div>
              {svc.ok ? (
                <CheckCircle2 className="h-7 w-7 text-[#10B981]" />
              ) : (
                <AlertOctagon className="h-7 w-7 text-[#F59E0B]" />
              )}
            </div>
          ))}
        </div>

        {/* Incident Simulation Drills */}
        <section className="rounded-2xl border border-white/10 bg-[#111319] p-6 space-y-4">
          <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
            <Activity className="h-5 w-5 text-[#E5382B]" />
            Controlled Incident Drills
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(incidentsQuery.data?.incidents ?? []).map((inc) => (
              <div
                key={inc.key}
                className={`rounded-xl border p-4 flex items-start justify-between gap-4 ${
                  inc.enabled
                    ? 'border-[#E5382B]/60 bg-[#E5382B]/10'
                    : 'border-white/[0.08] bg-[#0B0C10]'
                }`}
              >
                <div>
                  <p className="font-semibold text-white">{inc.label}</p>
                  <p className="mt-1 text-xs text-[#9CA3AF] leading-relaxed">{inc.description}</p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleIncident.mutate({ key: inc.key, enabled: !inc.enabled })}
                  className={`shrink-0 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    inc.enabled
                      ? 'bg-[#10B981] text-black'
                      : 'border border-[#E5382B]/50 text-[#FCA5A5] hover:bg-[#E5382B]/20'
                  }`}
                >
                  {inc.enabled ? 'Resolve Fault' : 'Simulate Fault'}
                </button>
              </div>
            ))}
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Recent Playback Sessions */}
          <section className="rounded-2xl border border-white/10 bg-[#111319] p-6">
            <h2 className="font-display text-xl font-bold text-white flex items-center gap-2 mb-4">
              <Radio className="h-5 w-5 text-[#10B981]" />
              Playback Session Monitor
            </h2>
            <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
              {(sessionsQuery.data?.sessions ?? []).slice(0, 15).map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B0C10] p-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {s.title_name} · <span className="text-xs text-[#F59E0B]">{s.quality_label}</span>
                    </p>
                    <p className="text-xs text-[#9CA3AF] truncate">
                      {s.email} · {s.device_name} · {s.status}
                    </p>
                  </div>
                  {s.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => revokeSession.mutate(s.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#E5382B]/40 px-2.5 py-1 text-xs text-[#FCA5A5]"
                    >
                      <ShieldOff className="h-3 w-3" /> Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Security Audit Trail */}
          <section className="rounded-2xl border border-white/10 bg-[#111319] p-6">
            <h2 className="font-display text-xl font-bold text-white flex items-center gap-2 mb-4">
              <FileText className="h-5 w-5 text-[#F59E0B]" />
              Security & Action Audit Trail
            </h2>
            <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
              {(auditQuery.data?.logs ?? []).slice(0, 20).map((log) => (
                <div key={log.id} className="rounded-xl border border-white/[0.08] bg-[#0B0C10] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-code text-xs font-semibold text-[#F59E0B]">{log.action}</span>
                    <span className="font-mono-code text-[11px] text-[#6B7280]">
                      {new Date(log.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#9CA3AF]">
                    {log.actor_email ?? 'system'} · {log.entity_type}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
