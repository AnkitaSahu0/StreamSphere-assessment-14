'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Monitor, ShieldOff, Tv, User } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { roleDisplayName } from '@/lib/format';

interface DeviceRow {
  id: string;
  device_name: string;
  platform: string;
  device_fingerprint: string;
  last_seen_at: string;
  revoked_at: string | null;
  active_sessions: number;
}

interface SessionRow {
  id: string;
  title_name: string;
  title_slug: string;
  device_name: string;
  quality_label: string;
  started_at: string;
  expires_at: string;
}

export default function AccountPage() {
  const { user, loading, subscription, entitlement } = useAuth();
  const qc = useQueryClient();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMsg, setPwMsg] = useState('');

  const devicesQuery = useQuery({
    queryKey: ['my-devices', user?.id],
    enabled: Boolean(user),
    queryFn: () => apiFetch<{ devices: DeviceRow[]; activeSessions: SessionRow[] }>('/devices')
  });

  const revokeDevice = useMutation({
    mutationFn: (id: string) => apiFetch(`/devices/${id}/revoke`, { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['my-devices'] })
  });

  const restoreDevice = useMutation({
    mutationFn: (id: string) => apiFetch(`/devices/${id}/restore`, { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['my-devices'] })
  });

  const terminateSession = useMutation({
    mutationFn: (id: string) => apiFetch(`/devices/sessions/${id}/terminate`, { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['my-devices'] })
  });

  const changePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg('');
    try {
      await apiFetch('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword })
      });
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg('Password updated successfully.');
    } catch (err) {
      setPwMsg(err instanceof ApiError ? err.message : 'Unable to update password.');
    }
  };

  if (!loading && !user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <User className="mx-auto h-12 w-12 text-[#E5382B]" />
        <h1 className="mt-4 font-display text-2xl font-bold text-white">Sign in to view your account</h1>
        <Link href="/auth/login" className="mt-6 inline-block rounded-xl bg-[#E5382B] px-6 py-3 text-sm font-semibold text-white">
          Sign In
        </Link>
      </div>
    );
  }

  const devices = devicesQuery.data?.devices ?? [];
  const sessions = devicesQuery.data?.activeSessions ?? [];

  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">Account & Security</h1>
        <p className="mt-1 text-sm text-[#9CA3AF]">Manage profile credentials, active playback streams, and authorized devices</p>
      </div>

      {/* Profile + Change Password */}
      {user && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-white/10 bg-[#111319] p-6 space-y-4">
            <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
              <User className="h-5 w-5 text-[#E5382B]" />
              Member Profile
            </h2>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between py-2 border-b border-white/[0.06]">
                <span className="text-[#9CA3AF]">Full Name</span>
                <span className="font-medium text-white">{user.fullName}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-white/[0.06]">
                <span className="text-[#9CA3AF]">Email</span>
                <span className="font-medium text-white">{user.email}</span>
              </div>
              <div className="flex justify-between py-2 border-b border-white/[0.06]">
                <span className="text-[#9CA3AF]">Account Role</span>
                <span className="font-medium text-[#F59E0B]">{roleDisplayName(user.role)}</span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-[#9CA3AF]">Membership Tier</span>
                <span className="font-medium text-white">
                  {subscription?.plan_name ?? 'Free'} ({entitlement ? `${entitlement.max_concurrent_devices} screens` : 'Inactive'})
                </span>
              </div>
            </div>
          </div>

          <form onSubmit={changePassword} className="rounded-2xl border border-white/10 bg-[#111319] p-6 space-y-4">
            <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-[#F59E0B]" />
              Update Password
            </h2>
            <div>
              <label className="block text-xs text-[#9CA3AF] mb-1">Current Password</label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#E5382B]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#9CA3AF] mb-1">New Password (minimum 8 characters)</label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#E5382B]"
              />
            </div>
            {pwMsg && <p className="text-xs text-[#F59E0B]">{pwMsg}</p>}
            <button
              type="submit"
              className="rounded-xl bg-[#E5382B] hover:bg-[#F0493C] px-5 py-2.5 text-sm font-semibold text-white transition-colors"
            >
              Save New Password
            </button>
          </form>
        </div>
      )}

      {/* Active Playback Sessions */}
      <section className="rounded-2xl border border-white/10 bg-[#111319] p-6">
        <h2 className="font-display text-xl font-bold text-white flex items-center gap-2 mb-4">
          <Tv className="h-5 w-5 text-[#10B981]" />
          Active Playback Sessions ({sessions.length})
        </h2>
        {sessions.length === 0 ? (
          <p className="text-sm text-[#9CA3AF]">No active streams right now.</p>
        ) : (
          <div className="space-y-3">
            {sessions.map((s) => (
              <div
                key={s.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0B0C10] p-4"
              >
                <div>
                  <p className="font-semibold text-white">
                    {s.title_name} <span className="font-mono-code text-xs text-[#F59E0B]">({s.quality_label})</span>
                  </p>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">
                    Playing on {s.device_name} · Started {new Date(s.started_at).toLocaleTimeString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => terminateSession.mutate(s.id)}
                  className="rounded-lg border border-[#E5382B]/40 bg-[#E5382B]/10 px-3.5 py-1.5 text-xs font-semibold text-[#FCA5A5] hover:bg-[#E5382B]/20"
                >
                  End Stream
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Registered Devices */}
      <section className="rounded-2xl border border-white/10 bg-[#111319] p-6">
        <h2 className="font-display text-xl font-bold text-white flex items-center gap-2 mb-4">
          <Monitor className="h-5 w-5 text-[#E5382B]" />
          Registered Devices
        </h2>
        {devices.length === 0 ? (
          <p className="text-sm text-[#9CA3AF]">Devices register automatically when you start watching a title.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {devices.map((d) => (
              <div
                key={d.id}
                className="rounded-xl border border-white/[0.08] bg-[#0B0C10] p-4 flex items-center justify-between gap-4"
              >
                <div>
                  <p className="font-semibold text-white">{d.device_name}</p>
                  <p className="text-xs text-[#9CA3AF]">
                    {d.platform.toUpperCase()} · Last seen {new Date(d.last_seen_at).toLocaleString()}
                  </p>
                  {d.revoked_at && (
                    <span className="mt-1 inline-flex items-center gap-1 text-xs text-[#E5382B]">
                      <ShieldOff className="h-3 w-3" /> Revoked
                    </span>
                  )}
                </div>
                {d.revoked_at ? (
                  <button
                    type="button"
                    onClick={() => restoreDevice.mutate(d.id)}
                    className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10"
                  >
                    Restore
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => revokeDevice.mutate(d.id)}
                    className="rounded-lg border border-[#E5382B]/40 px-3 py-1.5 text-xs font-medium text-[#FCA5A5] hover:bg-[#E5382B]/15"
                  >
                    Revoke Access
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
