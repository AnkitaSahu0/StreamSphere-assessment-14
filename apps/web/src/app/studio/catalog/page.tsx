'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, CheckCircle, Plus, Upload } from 'lucide-react';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatDuration, tierLabel } from '@/lib/format';
import { StudioNav } from '@/components/StudioNav';

interface AdminTitle {
  id: string;
  slug: string;
  title: string;
  category: string;
  release_year: number;
  duration_seconds: number;
  required_tier_rank: number;
  status: string;
  asset_count: number;
}

export default function StudioCatalogPage() {
  const { user, isStaff } = useAuth();
  const qc = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [msg, setMsg] = useState('');

  const [form, setForm] = useState({
    title: '',
    slug: '',
    subtitle: '',
    synopsis: '',
    category: 'film',
    genres: 'Sci-Fi, Thriller',
    releaseYear: 2026,
    durationSeconds: 5400,
    ageRating: 'PG-13',
    director: '',
    requiredTierRank: 1,
    featured: false
  });

  const titlesQuery = useQuery({
    queryKey: ['studio-titles'],
    enabled: Boolean(user && isStaff),
    queryFn: () => apiFetch<{ items: AdminTitle[] }>('/catalog/titles?limit=50')
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch('/catalog/titles', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          genres: form.genres
            .split(',')
            .map((g) => g.trim())
            .filter(Boolean),
          castMembers: []
        })
      }),
    onSuccess: () => {
      setShowCreate(false);
      setMsg('New draft title created. Upload a media asset and publish when ready.');
      setForm({
        title: '',
        slug: '',
        subtitle: '',
        synopsis: '',
        category: 'film',
        genres: 'Sci-Fi, Thriller',
        releaseYear: 2026,
        durationSeconds: 5400,
        ageRating: 'PG-13',
        director: '',
        requiredTierRank: 1,
        featured: false
      });
      void qc.invalidateQueries({ queryKey: ['studio-titles'] });
    },
    onError: (err) => setMsg(err instanceof ApiError ? err.message : 'Unable to create title')
  });

  const publishMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/catalog/titles/${id}/publish`, { method: 'POST' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['studio-titles'] })
  });

  const archiveMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/catalog/titles/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['studio-titles'] })
  });

  return (
    <div>
      <StudioNav />
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-white">Catalog Publishing Desk</h1>
            <p className="mt-1 text-sm text-[#9CA3AF]">Create titles, set tier requirements, and manage publishing status</p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl bg-[#E5382B] hover:bg-[#F0493C] px-4 py-2.5 text-sm font-semibold text-white"
          >
            <Plus className="h-4 w-4" />
            {showCreate ? 'Close Form' : 'New Catalog Title'}
          </button>
        </div>

        {msg && (
          <div className="rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-3 text-sm text-[#FDE68A]">
            {msg}
          </div>
        )}

        {showCreate && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
            className="rounded-2xl border border-white/10 bg-[#111319] p-6 grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            <div>
              <label className="block text-xs text-[#9CA3AF] mb-1">Title</label>
              <input
                required
                value={form.title}
                onChange={(e) => {
                  const t = e.target.value;
                  setForm({
                    ...form,
                    title: t,
                    slug: t
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')
                      .replace(/^-|-$/g, '')
                  });
                }}
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#9CA3AF] mb-1">Slug</label>
              <input
                required
                pattern="[a-z0-9-]+"
                value={form.slug}
                onChange={(e) => setForm({ ...form, slug: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 font-mono-code text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#9CA3AF] mb-1">Director</label>
              <input
                required
                value={form.director}
                onChange={(e) => setForm({ ...form, director: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#9CA3AF] mb-1">Genres (comma-separated)</label>
              <input
                required
                value={form.genres}
                onChange={(e) => setForm({ ...form, genres: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-[#9CA3AF] mb-1">Format</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
              >
                <option value="film">Film</option>
                <option value="series">Series</option>
                <option value="documentary">Documentary</option>
                <option value="short">Short</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#9CA3AF] mb-1">Required Membership Tier</label>
              <select
                value={form.requiredTierRank}
                onChange={(e) => setForm({ ...form, requiredTierRank: Number(e.target.value) })}
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
              >
                <option value={0}>Free</option>
                <option value={1}>Essential</option>
                <option value={2}>Plus</option>
                <option value={3}>Ultra</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs text-[#9CA3AF] mb-1">Synopsis</label>
              <textarea
                required
                minLength={10}
                rows={3}
                value={form.synopsis}
                onChange={(e) => setForm({ ...form, synopsis: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div className="md:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={createMutation.isPending}
                className="rounded-xl bg-[#E5382B] px-6 py-2.5 text-sm font-semibold text-white"
              >
                Save Draft Title
              </button>
            </div>
          </form>
        )}

        <div className="rounded-2xl border border-white/10 bg-[#111319] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/[0.08] bg-[#0D0F14] text-xs uppercase text-[#9CA3AF]">
                <tr>
                  <th className="px-5 py-3.5">Title</th>
                  <th className="px-4 py-3.5">Format</th>
                  <th className="px-4 py-3.5">Runtime</th>
                  <th className="px-4 py-3.5">Tier</th>
                  <th className="px-4 py-3.5">Assets</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {(titlesQuery.data?.items ?? []).map((t) => (
                  <tr key={t.id} className="hover:bg-white/[0.02]">
                    <td className="px-5 py-3.5 font-medium text-white">
                      <Link href={`/title/${t.slug}`} className="hover:text-[#E5382B]">
                        {t.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5 capitalize text-[#9CA3AF]">{t.category}</td>
                    <td className="px-4 py-3.5 font-mono-code text-xs text-[#D1D5DB]">
                      {formatDuration(t.duration_seconds)}
                    </td>
                    <td className="px-4 py-3.5 text-[#F59E0B]">{tierLabel(t.required_tier_rank)}</td>
                    <td className="px-4 py-3.5 font-mono-code text-xs text-white">{t.asset_count}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`rounded px-2 py-0.5 text-xs font-semibold uppercase ${
                          t.status === 'published'
                            ? 'bg-[#10B981]/15 text-[#34D399]'
                            : t.status === 'draft'
                              ? 'bg-[#F59E0B]/15 text-[#FBBF24]'
                              : 'bg-white/10 text-[#9CA3AF]'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right space-x-2">
                      <Link
                        href={`/studio/uploads?titleId=${t.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1 text-xs text-[#D1D5DB] hover:bg-white/10"
                      >
                        <Upload className="h-3 w-3" /> Upload
                      </Link>
                      {t.status !== 'published' && (
                        <button
                          type="button"
                          onClick={() => publishMutation.mutate(t.id)}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#10B981]/20 px-2.5 py-1 text-xs font-semibold text-[#34D399] hover:bg-[#10B981]/30"
                        >
                          <CheckCircle className="h-3 w-3" /> Publish
                        </button>
                      )}
                      {t.status !== 'archived' && (
                        <button
                          type="button"
                          onClick={() => archiveMutation.mutate(t.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E5382B]/30 px-2.5 py-1 text-xs text-[#FCA5A5] hover:bg-[#E5382B]/15"
                        >
                          <Archive className="h-3 w-3" /> Archive
                        </button>
                      )}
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
