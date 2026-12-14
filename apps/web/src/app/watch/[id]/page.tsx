'use client';

import React, { use, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Lock,
  Monitor,
  RefreshCw,
  ShieldCheck
} from 'lucide-react';
import { apiFetch, ApiError, getDeviceFingerprint, getDeviceName, resolveMediaUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatTimecode } from '@/lib/format';
import type { CatalogTitle } from '@/components/TitleCard';

interface PlaybackAuthResponse {
  sessionId: string;
  deviceId: string;
  playbackToken: string;
  streamTicket: string;
  expiresAt: string;
  resumePositionSeconds: number;
  selectedQuality: string;
  renditions: Array<{
    qualityLabel: string;
    width: number;
    height: number;
    bitrateKbps: number;
    streamUrl: string;
  }>;
}

export default function WatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, loading: authLoading } = useAuth();
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [title, setTitle] = useState<CatalogTitle | null>(null);
  const [authData, setAuthData] = useState<PlaybackAuthResponse | null>(null);
  const [selectedQuality, setSelectedQuality] = useState<string>('1080p');
  const [errorState, setErrorState] = useState<{ code: string; message: string } | null>(null);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced'>('idle');
  const [lastSyncedPos, setLastSyncedPos] = useState(0);
  const [initializing, setInitializing] = useState(true);

  const tokenRef = useRef<string>('');
  const sessionIdRef = useRef<string>('');

  const startPlaybackSession = useCallback(async () => {
    setInitializing(true);
    setErrorState(null);
    try {
      const titleRes = await apiFetch<{ title: CatalogTitle }>(`/catalog/titles/${id}`);
      setTitle(titleRes.title);

      const pb = await apiFetch<PlaybackAuthResponse>('/playback/authorize', {
        method: 'POST',
        body: JSON.stringify({
          titleId: titleRes.title.id,
          deviceFingerprint: getDeviceFingerprint(),
          deviceName: getDeviceName(),
          platform: 'web'
        })
      });

      setAuthData(pb);
      setSelectedQuality(pb.selectedQuality);
      tokenRef.current = pb.playbackToken;
      sessionIdRef.current = pb.sessionId;
      setLastSyncedPos(pb.resumePositionSeconds);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorState({ code: err.code, message: err.message });
      } else {
        setErrorState({ code: 'PLAYBACK_ERROR', message: 'Unable to start playback session.' });
      }
    } finally {
      setInitializing(false);
    }
  }, [id]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      setInitializing(false);
      return;
    }
    void startPlaybackSession();

    return () => {
      if (sessionIdRef.current) {
        void apiFetch('/playback/end', {
          method: 'POST',
          body: JSON.stringify({ sessionId: sessionIdRef.current })
        }).catch(() => {});
      }
    };
  }, [authLoading, user, startPlaybackSession]);

  const sendHeartbeat = useCallback(async () => {
    if (!tokenRef.current || !videoRef.current) return;
    const pos = Math.floor(videoRef.current.currentTime || 0);
    setSyncStatus('syncing');
    try {
      const res = await apiFetch<{ playbackToken: string; positionSeconds: number }>('/playback/heartbeat', {
        method: 'POST',
        body: JSON.stringify({
          playbackToken: tokenRef.current,
          positionSeconds: pos,
          qualityLabel: selectedQuality
        })
      });
      tokenRef.current = res.playbackToken;
      setLastSyncedPos(res.positionSeconds);
      setSyncStatus('synced');
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorState({ code: err.code, message: err.message });
        videoRef.current?.pause();
      }
      setSyncStatus('idle');
    }
  }, [selectedQuality]);

  useEffect(() => {
    if (!authData) return;
    const interval = setInterval(() => {
      if (videoRef.current && !videoRef.current.paused) {
        void sendHeartbeat();
      }
    }, 8000);
    return () => clearInterval(interval);
  }, [authData, sendHeartbeat]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const vid = videoRef.current;
      if (!vid || ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (vid.paused) void vid.play();
        else vid.pause();
      } else if (e.key.toLowerCase() === 'm') {
        vid.muted = !vid.muted;
      } else if (e.key.toLowerCase() === 'f') {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void vid.requestFullscreen().catch(() => {});
      } else if (e.key === 'ArrowRight') {
        vid.currentTime = Math.min(vid.duration || 9999, vid.currentTime + 10);
      } else if (e.key === 'ArrowLeft') {
        vid.currentTime = Math.max(0, vid.currentTime - 10);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <Lock className="mx-auto h-12 w-12 text-[#E5382B]" />
        <h1 className="mt-4 font-display text-2xl font-bold text-white">Sign in to stream this title</h1>
        <p className="mt-2 text-sm text-[#9CA3AF]">
          Playback sessions are verified against your active membership and registered devices.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/auth/login" className="rounded-xl bg-[#E5382B] px-6 py-3 text-sm font-semibold text-white">
            Sign In
          </Link>
          <Link href="/auth/register" className="rounded-xl border border-white/15 px-6 py-3 text-sm font-semibold text-white">
            Create Account
          </Link>
        </div>
      </div>
    );
  }

  const activeRendition =
    authData?.renditions.find((r) => r.qualityLabel === selectedQuality) ?? authData?.renditions[0];

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#050608] px-4 sm:px-6 lg:px-8 py-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={title ? `/title/${title.slug}` : '/browse'}
            className="inline-flex items-center gap-2 text-sm text-[#9CA3AF] hover:text-white transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            {title ? `Back to ${title.title}` : 'Back to Catalog'}
          </Link>

          {authData && !errorState && (
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-1 text-[#34D399]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Protected Session Active
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#111319] px-3 py-1 text-[#D1D5DB]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#F59E0B]" />
                {syncStatus === 'syncing'
                  ? 'Syncing progress...'
                  : `Synced at ${formatTimecode(lastSyncedPos)}`}
              </span>
            </div>
          )}
        </div>

        {/* Theater Canvas */}
        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black aspect-video shadow-2xl">
          {initializing ? (
            <div className="flex h-full items-center justify-center flex-col gap-3 text-[#9CA3AF]">
              <RefreshCw className="h-8 w-8 animate-spin text-[#E5382B]" />
              <p className="text-sm">Authorizing playback session...</p>
            </div>
          ) : errorState ? (
            <div className="flex h-full items-center justify-center p-6 sm:p-10 text-center">
              <div className="max-w-md space-y-4">
                <AlertTriangle className="mx-auto h-12 w-12 text-[#F59E0B]" />
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white">Playback Blocked</h2>
                <p className="text-sm text-[#D1D5DB] leading-relaxed">{errorState.message}</p>
                <div className="flex flex-wrap justify-center gap-3 pt-2">
                  {(errorState.code === 'SUBSCRIPTION_INACTIVE' || errorState.code === 'TIER_UPGRADE_REQUIRED') && (
                    <Link
                      href="/subscriptions"
                      className="inline-flex items-center gap-2 rounded-xl bg-[#E5382B] px-5 py-2.5 text-sm font-semibold text-white"
                    >
                      <CreditCard className="h-4 w-4" />
                      Manage Membership
                    </Link>
                  )}
                  {errorState.code === 'CONCURRENT_DEVICE_LIMIT' && (
                    <Link
                      href="/account"
                      className="inline-flex items-center gap-2 rounded-xl bg-[#F59E0B] px-5 py-2.5 text-sm font-bold text-black"
                    >
                      <Monitor className="h-4 w-4" />
                      Manage Active Devices
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => void startPlaybackSession()}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-5 py-2.5 text-sm font-medium text-white hover:bg-white/10"
                  >
                    <RefreshCw className="h-4 w-4" />
                    Retry Authorization
                  </button>
                </div>
              </div>
            </div>
          ) : activeRendition ? (
            <video
              ref={videoRef}
              key={activeRendition.streamUrl}
              src={resolveMediaUrl(activeRendition.streamUrl)}
              controls
              autoPlay
              playsInline
              onPause={() => void sendHeartbeat()}
              onEnded={() => void sendHeartbeat()}
              className="h-full w-full object-contain bg-black"
            />
          ) : null}
        </div>

        {/* Stream Controls & Quality Bar */}
        {title && authData && !errorState && (
          <div className="rounded-2xl border border-white/[0.08] bg-[#111319] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-xl font-bold text-white">{title.title}</h1>
              <p className="text-xs text-[#9CA3AF] mt-1">
                Keyboard shortcuts: Space (Play/Pause) · M (Mute) · F (Fullscreen) · ←/→ (Seek 10s)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-[#9CA3AF] mr-1">Quality:</span>
              {authData.renditions.map((r) => (
                <button
                  key={r.qualityLabel}
                  type="button"
                  onClick={() => setSelectedQuality(r.qualityLabel)}
                  className={`rounded-lg px-3 py-1.5 font-mono-code text-xs font-semibold transition-colors ${
                    selectedQuality === r.qualityLabel
                      ? 'bg-[#E5382B] text-white'
                      : 'border border-white/10 bg-[#0B0C10] text-[#D1D5DB] hover:border-white/25'
                  }`}
                >
                  {r.qualityLabel}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
