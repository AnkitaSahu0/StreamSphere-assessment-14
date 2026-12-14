'use client';

import React from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Clock, Play, Trash2 } from 'lucide-react';
import { apiFetch, resolveMediaUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatTimecode } from '@/lib/format';

interface HistoryItem {
  title_id: string;
  slug: string;
  title: string;
  category: string;
  release_year: number;
  poster_url: string;
  position_seconds: number;
  duration_seconds: number;
  completion_pct: number;
  completed: boolean;
  last_watched_at: string;
}

export default function HistoryPage() {
  const { user, loading } = useAuth();
  const qc = useQueryClient();

  const historyQuery = useQuery({
    queryKey: ['watch-history', user?.id],
    enabled: Boolean(user),
    queryFn: () => apiFetch<{ items: HistoryItem[] }>('/playback/history')
  });

  const removeMutation = useMutation({
    mutationFn: (titleId: string) => apiFetch(`/playback/history/${titleId}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['watch-history'] })
  });

  if (!loading && !user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <Clock className="mx-auto h-12 w-12 text-[#E5382B]" />
        <h1 className="mt-4 font-display text-2xl font-bold text-white">Sign in to view watch history</h1>
        <p className="mt-2 text-sm text-[#9CA3AF]">Your playback positions sync automatically across sessions.</p>
        <Link href="/auth/login" className="mt-6 inline-block rounded-xl bg-[#E5382B] px-6 py-3 text-sm font-semibold text-white">
          Sign In
        </Link>
      </div>
    );
  }

  const items = historyQuery.data?.items ?? [];

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">Watch History</h1>
        <p className="mt-1 text-sm text-[#9CA3AF]">Resume paused titles or review completed streams</p>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#111319] p-12 text-center">
          <p className="text-white font-medium">No viewing history recorded yet.</p>
          <Link href="/browse" className="mt-3 inline-block text-sm text-[#E5382B] hover:underline">
            Explore Catalog →
          </Link>
        </div>
      ) : (
        <div className="space-y-3.5">
          {items.map((item) => (
            <div
              key={item.title_id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#111319] p-4"
            >
              <div className="flex items-center gap-4 min-w-0 flex-1">
                <img
                  src={resolveMediaUrl(item.poster_url)}
                  alt={item.title}
                  className="h-20 w-14 rounded-lg object-cover shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <Link href={`/title/${item.slug}`} className="font-display text-lg font-bold text-white hover:text-[#E5382B] truncate">
                      {item.title}
                    </Link>
                    {item.completed && (
                      <span className="rounded bg-[#10B981]/15 px-2 py-0.5 text-[11px] font-semibold text-[#34D399]">
                        Completed
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#9CA3AF] mt-0.5">
                    {formatTimecode(item.position_seconds)} / {formatTimecode(item.duration_seconds)} ({Number(item.completion_pct).toFixed(0)}%)
                  </p>
                  <div className="mt-2 h-1.5 w-full max-w-md rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#E5382B]"
                      style={{ width: `${Math.min(100, Number(item.completion_pct))}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5 self-end sm:self-center">
                <Link
                  href={`/watch/${item.title_id}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#E5382B] px-4 py-2 text-xs font-semibold text-white"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Resume
                </Link>
                <button
                  type="button"
                  onClick={() => removeMutation.mutate(item.title_id)}
                  aria-label="Remove history entry"
                  className="rounded-xl border border-white/10 p-2 text-[#9CA3AF] hover:text-[#E5382B] hover:border-[#E5382B]/40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
