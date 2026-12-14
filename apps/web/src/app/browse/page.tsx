'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Search, SlidersHorizontal } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { TitleCard, type CatalogTitle } from '@/components/TitleCard';

function BrowseContent() {
  const searchParams = useSearchParams();
  const { entitlement } = useAuth();
  const userTier = entitlement?.tier_rank ?? 0;

  const [q, setQ] = useState(searchParams.get('q') ?? '');
  const [category, setCategory] = useState(searchParams.get('category') ?? '');
  const [genre, setGenre] = useState(searchParams.get('genre') ?? '');
  const [tier, setTier] = useState<string>('');
  const [sort, setSort] = useState<'trending' | 'newest' | 'title' | 'duration'>('trending');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setQ(searchParams.get('q') ?? '');
    setCategory(searchParams.get('category') ?? '');
    setGenre(searchParams.get('genre') ?? '');
    setPage(1);
  }, [searchParams]);

  const genresQuery = useQuery({
    queryKey: ['genres'],
    queryFn: () => apiFetch<{ genres: Array<{ name: string; count: number }> }>('/catalog/genres')
  });

  const titlesQuery = useQuery({
    queryKey: ['catalog-browse', q, category, genre, tier, sort, page],
    queryFn: () => {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (category) params.set('category', category);
      if (genre) params.set('genre', genre);
      if (tier !== '') params.set('tier', tier);
      params.set('sort', sort);
      params.set('page', String(page));
      params.set('limit', '12');
      return apiFetch<{
        items: CatalogTitle[];
        pagination: { page: number; totalPages: number; total: number };
      }>(`/catalog/titles?${params.toString()}`);
    }
  });

  const categories = [
    { value: '', label: 'All Formats' },
    { value: 'film', label: 'Films' },
    { value: 'series', label: 'Series' },
    { value: 'documentary', label: 'Documentaries' },
    { value: 'short', label: 'Shorts' }
  ];

  const items = titlesQuery.data?.items ?? [];
  const pagination = titlesQuery.data?.pagination ?? { page: 1, totalPages: 1, total: 0 };

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/[0.08] pb-6">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white">Browse Catalog</h1>
          <p className="mt-1 text-sm text-[#9CA3AF]">
            Search across {pagination.total} published films, series, documentaries, and shorts
          </p>
        </div>

        <div className="relative w-full md:w-80">
          <Search className="h-4 w-4 text-[#6B7280] absolute left-3.5 top-3" />
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Search title, synopsis, director..."
            className="w-full rounded-xl border border-white/10 bg-[#111319] pl-10 pr-4 py-2.5 text-sm text-white placeholder-[#6B7280] focus:outline-none focus:border-[#E5382B]"
          />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="mt-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {categories.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => {
                setCategory(c.value);
                setPage(1);
              }}
              className={`rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors ${
                category === c.value
                  ? 'bg-[#E5382B] text-white'
                  : 'bg-[#111319] text-[#D1D5DB] border border-white/10 hover:border-white/25'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-[#9CA3AF]">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Filters:</span>
          </div>
          <select
            value={genre}
            onChange={(e) => {
              setGenre(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by genre"
            className="rounded-lg border border-white/10 bg-[#111319] px-3 py-2 text-xs sm:text-sm text-white focus:outline-none focus:border-[#E5382B]"
          >
            <option value="">All Genres</option>
            {(genresQuery.data?.genres ?? []).map((g) => (
              <option key={g.name} value={g.name}>
                {g.name} ({g.count})
              </option>
            ))}
          </select>

          <select
            value={tier}
            onChange={(e) => {
              setTier(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by tier"
            className="rounded-lg border border-white/10 bg-[#111319] px-3 py-2 text-xs sm:text-sm text-white focus:outline-none focus:border-[#E5382B]"
          >
            <option value="">All Tiers</option>
            <option value="0">Free Access Only</option>
            <option value="1">Up to Essential</option>
            <option value="2">Up to Plus</option>
            <option value="3">All Including Ultra</option>
          </select>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            aria-label="Sort titles"
            className="rounded-lg border border-white/10 bg-[#111319] px-3 py-2 text-xs sm:text-sm text-white focus:outline-none focus:border-[#E5382B]"
          >
            <option value="trending">Trending</option>
            <option value="newest">Newest Releases</option>
            <option value="title">Title A–Z</option>
            <option value="duration">Longest Runtime</option>
          </select>
        </div>
      </div>

      {/* Results */}
      {titlesQuery.isLoading ? (
        <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-white/[0.04]" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-12 rounded-2xl border border-white/10 bg-[#111319] p-12 text-center">
          <p className="font-display text-xl font-semibold text-white">No matching titles found</p>
          <p className="mt-2 text-sm text-[#9CA3AF]">Try clearing one of your active filters or searching a broader term.</p>
          <button
            type="button"
            onClick={() => {
              setQ('');
              setCategory('');
              setGenre('');
              setTier('');
              setPage(1);
            }}
            className="mt-5 rounded-lg bg-[#E5382B] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <>
          <div className="mt-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
            {items.map((item) => (
              <TitleCard key={item.id} item={item} userTier={userTier} />
            ))}
          </div>

          {pagination.totalPages > 1 && (
            <div className="mt-10 flex items-center justify-center gap-3">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-white/10 bg-[#111319] px-4 py-2 text-sm text-white disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-sm text-[#9CA3AF]">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-white/10 bg-[#111319] px-4 py-2 text-sm text-white disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default function BrowsePage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-7xl px-4 py-12 text-[#9CA3AF]">Loading catalog...</div>}>
      <BrowseContent />
    </Suspense>
  );
}
