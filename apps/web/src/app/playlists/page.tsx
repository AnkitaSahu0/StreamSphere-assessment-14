'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Globe, Lock, Plus, Trash2 } from 'lucide-react';
import { apiFetch, resolveMediaUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface PlaylistRow {
  id: string;
  name: string;
  description: string;
  is_public: boolean;
  item_count: number;
  preview_posters: string[];
}

export default function PlaylistsPage() {
  const { user, loading } = useAuth();
  const qc = useQueryClient();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);

  const playlistsQuery = useQuery({
    queryKey: ['my-playlists', user?.id],
    enabled: Boolean(user),
    queryFn: () => apiFetch<{ playlists: PlaylistRow[] }>('/playlists')
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/playlists', {
        method: 'POST',
        body: JSON.stringify({ name, description, isPublic })
      }),
    onSuccess: () => {
      setName('');
      setDescription('');
      setIsPublic(false);
      void qc.invalidateQueries({ queryKey: ['my-playlists'] });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/playlists/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['my-playlists'] })
  });

  if (!loading && !user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <Bookmark className="mx-auto h-12 w-12 text-[#E5382B]" />
        <h1 className="mt-4 font-display text-2xl font-bold text-white">Sign in to manage your playlists</h1>
        <p className="mt-2 text-sm text-[#9CA3AF]">Organize custom film queues and share public collections.</p>
        <Link href="/auth/login" className="mt-6 inline-block rounded-xl bg-[#E5382B] px-6 py-3 text-sm font-semibold text-white">
          Sign In
        </Link>
      </div>
    );
  }

  const playlists = playlistsQuery.data?.playlists ?? [];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">My Playlists</h1>
          <p className="mt-1 text-sm text-[#9CA3AF]">Curate personal watch queues and shared collections</p>
        </div>
      </div>

      {/* Create Playlist Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length >= 2) createMutation.mutate();
        }}
        className="rounded-2xl border border-white/10 bg-[#111319] p-5 sm:p-6 grid grid-cols-1 md:grid-cols-[1fr_1.4fr_auto_auto] gap-3 items-end"
      >
        <div>
          <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5">Playlist Name</label>
          <input
            type="text"
            required
            minLength={2}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Weekend Noir Queue"
            className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#E5382B]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#9CA3AF] mb-1.5">Description</label>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional notes for this lineup..."
            className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#E5382B]"
          />
        </div>
        <label className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#0B0C10] px-4 py-2.5 text-sm text-[#D1D5DB] cursor-pointer">
          <input
            type="checkbox"
            checked={isPublic}
            onChange={(e) => setIsPublic(e.target.checked)}
            className="accent-[#E5382B]"
          />
          Public
        </label>
        <button
          type="submit"
          disabled={createMutation.isPending}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#E5382B] hover:bg-[#F0493C] px-5 py-2.5 text-sm font-semibold text-white transition-colors"
        >
          <Plus className="h-4 w-4" />
          Create Playlist
        </button>
      </form>

      {playlists.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#111319] p-12 text-center">
          <p className="font-display text-lg font-semibold text-white">No playlists yet</p>
          <p className="mt-1 text-sm text-[#9CA3AF]">Create one above or add titles directly from any film detail page.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {playlists.map((pl) => (
            <div
              key={pl.id}
              className="rounded-2xl border border-white/10 bg-[#111319] overflow-hidden flex flex-col justify-between"
            >
              <Link href={`/playlists/${pl.id}`} className="block group">
                <div className="grid grid-cols-4 h-36 bg-[#0B0C10] border-b border-white/[0.08]">
                  {pl.preview_posters?.length ? (
                    pl.preview_posters.slice(0, 4).map((poster, i) => (
                      <img key={i} src={resolveMediaUrl(poster)} alt="" className="h-full w-full object-cover" />
                    ))
                  ) : (
                    <div className="col-span-4 flex items-center justify-center text-xs text-[#6B7280]">
                      Empty Playlist
                    </div>
                  )}
                </div>
                <div className="p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-bold text-white group-hover:text-[#E5382B] transition-colors truncate">
                      {pl.name}
                    </h2>
                    <span className="inline-flex items-center gap-1 rounded bg-white/[0.06] px-2 py-0.5 text-[11px] text-[#9CA3AF]">
                      {pl.is_public ? <Globe className="h-3 w-3" /> : <Lock className="h-3 w-3" />}
                      {pl.is_public ? 'Public' : 'Private'}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-[#9CA3AF] line-clamp-2">{pl.description || 'Personal collection'}</p>
                </div>
              </Link>
              <div className="px-5 pb-4 flex items-center justify-between text-xs text-[#9CA3AF]">
                <span>{pl.item_count} titles</span>
                <button
                  type="button"
                  onClick={() => deleteMutation.mutate(pl.id)}
                  className="inline-flex items-center gap-1 text-[#E5382B] hover:underline"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
