'use client';

import React, { use, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookmarkPlus, Check, Lock, Play, ShieldCheck } from 'lucide-react';
import { apiFetch, resolveMediaUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatDuration, formatTimecode, tierLabel } from '@/lib/format';
import { TitleCard, type CatalogTitle } from '@/components/TitleCard';

interface TitleDetailResponse {
  title: CatalogTitle & {
    cast_members: string[];
    director: string;
  };
  assets: Array<{
    id: string;
    original_filename: string;
    codec: string;
    renditions: Array<{
      quality_label: string;
      width: number;
      height: number;
      bitrate_kbps: number;
      status: string;
    }>;
  }>;
  progress: {
    position_seconds: number;
    completion_pct: number;
    completed: boolean;
  } | null;
  related: CatalogTitle[];
}

export default function TitleDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { user, entitlement } = useAuth();
  const userTier = entitlement?.tier_rank ?? 0;
  const qc = useQueryClient();

  const [showPlaylistPicker, setShowPlaylistPicker] = useState(false);
  const [playlistFeedback, setPlaylistFeedback] = useState('');

  const detailQuery = useQuery({
    queryKey: ['title-detail', slug, user?.id],
    queryFn: () => apiFetch<TitleDetailResponse>(`/catalog/titles/${slug}`)
  });

  const playlistsQuery = useQuery({
    queryKey: ['my-playlists', user?.id],
    enabled: Boolean(user && showPlaylistPicker),
    queryFn: () => apiFetch<{ playlists: Array<{ id: string; name: string }> }>('/playlists')
  });

  const addToPlaylist = useMutation({
    mutationFn: (playlistId: string) =>
      apiFetch(`/playlists/${playlistId}/items`, {
        method: 'POST',
        body: JSON.stringify({ titleId: detailQuery.data?.title.id })
      }),
    onSuccess: () => {
      setPlaylistFeedback('Added to playlist.');
      void qc.invalidateQueries({ queryKey: ['my-playlists'] });
      setTimeout(() => {
        setShowPlaylistPicker(false);
        setPlaylistFeedback('');
      }, 1200);
    }
  });

  if (detailQuery.isLoading) {
    return (
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
        <div className="h-96 animate-pulse rounded-2xl bg-white/[0.04]" />
      </div>
    );
  }

  const data = detailQuery.data;
  if (!data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20 text-center">
        <h1 className="font-display text-2xl font-bold text-white">Title Not Found</h1>
        <Link href="/browse" className="mt-4 inline-block text-sm text-[#E5382B] hover:underline">
          Return to Catalog
        </Link>
      </div>
    );
  }

  const { title, assets, progress, related } = data;
  const locked = title.required_tier_rank > 0 && userTier < title.required_tier_rank;
  const renditions = assets[0]?.renditions ?? [];

  return (
    <div className="pb-16">
      {/* Backdrop Hero */}
      <section className="relative border-b border-white/[0.08] bg-[#0B0C10]">
        <img
          src={resolveMediaUrl(title.backdrop_url)}
          alt={title.title}
          className="absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08090C] via-[#08090C]/85 to-[#08090C]/50" />

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div className="grid grid-cols-1 md:grid-cols-[240px_1fr] lg:grid-cols-[280px_1fr] gap-8 items-end">
            <div className="hidden md:block overflow-hidden rounded-2xl border border-white/15 shadow-2xl aspect-[2/3]">
              <img src={resolveMediaUrl(title.poster_url)} alt={title.title} className="h-full w-full object-cover" />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold uppercase tracking-wider">
                <span className="rounded-md bg-[#E5382B]/20 border border-[#E5382B]/40 px-2.5 py-1 text-[#F4F2ED]">
                  {title.category}
                </span>
                <span className="rounded-md bg-white/10 px-2.5 py-1 text-[#F59E0B]">
                  {tierLabel(title.required_tier_rank)} Tier
                </span>
                <span className="text-[#9CA3AF]">
                  {title.release_year} · {formatDuration(title.duration_seconds)} · {title.age_rating}
                </span>
              </div>

              <h1 className="mt-4 font-display text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
                {title.title}
              </h1>
              {title.subtitle && <p className="mt-2 text-base sm:text-lg text-[#F59E0B]">{title.subtitle}</p>}

              <p className="mt-4 max-w-2xl text-sm sm:text-base text-[#D1D5DB] leading-relaxed">{title.synopsis}</p>

              <div className="mt-5 flex flex-wrap gap-2">
                {title.genres.map((g) => (
                  <Link
                    key={g}
                    href={`/browse?genre=${encodeURIComponent(g)}`}
                    className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-[#D1D5DB] hover:border-white/30"
                  >
                    {g}
                  </Link>
                ))}
              </div>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl text-sm">
                <div>
                  <span className="text-[#6B7280]">Director: </span>
                  <span className="text-white font-medium">{title.director}</span>
                </div>
                <div>
                  <span className="text-[#6B7280]">Cast: </span>
                  <span className="text-[#D1D5DB]">{title.cast_members?.join(', ') || 'Ensemble Cast'}</span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="mt-8 flex flex-wrap items-center gap-3">
                {locked ? (
                  <Link
                    href="/subscriptions"
                    className="inline-flex items-center gap-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] px-6 py-3.5 text-sm font-bold text-[#08090C] transition-colors"
                  >
                    <Lock className="h-4 w-4" />
                    Upgrade to {tierLabel(title.required_tier_rank)} to Watch
                  </Link>
                ) : (
                  <Link
                    href={`/watch/${title.id}`}
                    className="inline-flex items-center gap-2.5 rounded-xl bg-[#E5382B] hover:bg-[#F0493C] px-7 py-3.5 text-sm sm:text-base font-semibold text-white shadow-lg transition-colors"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    {progress && progress.position_seconds > 10
                      ? `Resume at ${formatTimecode(progress.position_seconds)}`
                      : 'Start Playback'}
                  </Link>
                )}

                {user && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowPlaylistPicker((v) => !v)}
                      className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] px-5 py-3.5 text-sm font-medium text-white transition-colors"
                    >
                      <BookmarkPlus className="h-4 w-4" />
                      Save to Playlist
                    </button>

                    {showPlaylistPicker && (
                      <div className="absolute left-0 mt-2 w-64 rounded-xl border border-white/15 bg-[#111319] p-3 shadow-2xl z-30">
                        <p className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF] mb-2">
                          Choose Playlist
                        </p>
                        {playlistFeedback ? (
                          <p className="flex items-center gap-1.5 text-sm text-[#10B981] py-2">
                            <Check className="h-4 w-4" /> {playlistFeedback}
                          </p>
                        ) : playlistsQuery.isLoading ? (
                          <p className="text-xs text-[#9CA3AF] py-2">Loading playlists...</p>
                        ) : (playlistsQuery.data?.playlists ?? []).length === 0 ? (
                          <Link href="/playlists" className="block text-xs text-[#E5382B] hover:underline py-2">
                            Create a playlist first →
                          </Link>
                        ) : (
                          <div className="space-y-1">
                            {(playlistsQuery.data?.playlists ?? []).map((pl) => (
                              <button
                                key={pl.id}
                                type="button"
                                onClick={() => addToPlaylist.mutate(pl.id)}
                                className="w-full text-left rounded-lg px-3 py-2 text-sm text-[#F4F2ED] hover:bg-white/10"
                              >
                                {pl.name}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Mastering / Playback Formats & Related */}
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 mt-10 space-y-12">
        {renditions.length > 0 && (
          <section className="rounded-2xl border border-white/[0.08] bg-[#111319] p-5 sm:p-6">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-[#10B981]" />
              Available Stream Profiles
            </div>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
              {renditions.map((r) => (
                <div
                  key={r.quality_label}
                  className="flex items-center justify-between rounded-xl border border-white/[0.08] bg-[#0B0C10] px-4 py-3"
                >
                  <div>
                    <p className="font-display font-bold text-white">{r.quality_label}</p>
                    <p className="font-mono-code text-xs text-[#9CA3AF]">
                      {r.width}×{r.height}
                    </p>
                  </div>
                  <span className="rounded bg-white/[0.06] px-2.5 py-1 font-mono-code text-xs text-[#F59E0B]">
                    {r.bitrate_kbps} kbps
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {related.length > 0 && (
          <section>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white mb-5">More on StreamSphere</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
              {related.map((item) => (
                <TitleCard key={item.id} item={item} userTier={userTier} />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
