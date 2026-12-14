'use client';

import React, { use } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, ArrowUp, Play, Trash2 } from 'lucide-react';
import { apiFetch, resolveMediaUrl } from '@/lib/api';
import { formatDuration } from '@/lib/format';
import type { CatalogTitle } from '@/components/TitleCard';

export default function PlaylistDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const qc = useQueryClient();

  const detailQuery = useQuery({
    queryKey: ['playlist-detail', id],
    queryFn: () =>
      apiFetch<{
        playlist: { id: string; name: string; description: string; is_public: boolean };
        items: CatalogTitle[];
      }>(`/playlists/${id}`)
  });

  const reorderMutation = useMutation({
    mutationFn: (titleIds: string[]) =>
      apiFetch(`/playlists/${id}/reorder`, {
        method: 'PUT',
        body: JSON.stringify({ titleIds })
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['playlist-detail', id] })
  });

  const removeMutation = useMutation({
    mutationFn: (titleId: string) => apiFetch(`/playlists/${id}/items/${titleId}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['playlist-detail', id] })
  });

  const playlist = detailQuery.data?.playlist;
  const items = detailQuery.data?.items ?? [];

  const moveItem = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= items.length) return;
    const copy = [...items];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    reorderMutation.mutate(copy.map((c) => c.id));
  };

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <Link href="/playlists" className="inline-flex items-center gap-2 text-sm text-[#9CA3AF] hover:text-white">
        <ArrowLeft className="h-4 w-4" />
        Back to Playlists
      </Link>

      {playlist && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-6">
          <div>
            <h1 className="font-display text-3xl font-bold text-white">{playlist.name}</h1>
            <p className="mt-1 text-sm text-[#9CA3AF]">{playlist.description || `${items.length} curated titles`}</p>
          </div>
          {items[0] && (
            <Link
              href={`/watch/${items[0].id}`}
              className="inline-flex items-center gap-2 rounded-xl bg-[#E5382B] px-5 py-3 text-sm font-semibold text-white"
            >
              <Play className="h-4 w-4 fill-current" />
              Play First Title
            </Link>
          )}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#111319] p-10 text-center">
          <p className="text-white font-medium">This playlist has no titles yet.</p>
          <Link href="/browse" className="mt-3 inline-block text-sm text-[#E5382B] hover:underline">
            Browse Catalog to add titles
          </Link>
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item, idx) => (
            <div
              key={item.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-white/10 bg-[#111319] p-3.5"
            >
              <div className="flex items-center gap-4 min-w-0">
                <span className="font-mono-code text-xs text-[#6B7280] w-5 text-center">{idx + 1}</span>
                <img
                  src={resolveMediaUrl(item.poster_url)}
                  alt={item.title}
                  className="h-16 w-12 rounded-md object-cover shrink-0"
                />
                <div className="min-w-0">
                  <Link href={`/title/${item.slug}`} className="font-display font-bold text-white hover:text-[#E5382B] truncate block">
                    {item.title}
                  </Link>
                  <p className="text-xs text-[#9CA3AF]">
                    {item.category} · {item.release_year} · {formatDuration(item.duration_seconds)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end sm:self-center">
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => moveItem(idx, -1)}
                  aria-label="Move up"
                  className="rounded-lg border border-white/10 p-2 text-[#D1D5DB] hover:bg-white/10 disabled:opacity-30"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={idx === items.length - 1}
                  onClick={() => moveItem(idx, 1)}
                  aria-label="Move down"
                  className="rounded-lg border border-white/10 p-2 text-[#D1D5DB] hover:bg-white/10 disabled:opacity-30"
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
                <Link
                  href={`/watch/${item.id}`}
                  className="rounded-lg bg-[#E5382B] px-3.5 py-2 text-xs font-semibold text-white"
                >
                  Watch
                </Link>
                <button
                  type="button"
                  onClick={() => removeMutation.mutate(item.id)}
                  aria-label="Remove from playlist"
                  className="rounded-lg border border-white/10 p-2 text-[#E5382B] hover:bg-[#E5382B]/15"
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
