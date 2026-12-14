'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ChevronRight, Film, Play, Sparkles, Tv } from 'lucide-react';
import { apiFetch, resolveMediaUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { formatDuration, tierLabel } from '@/lib/format';
import { TitleCard, type CatalogTitle } from '@/components/TitleCard';

export default function HomePage() {
  const { user, entitlement } = useAuth();
  const userTier = entitlement?.tier_rank ?? 0;
  const [heroIndex, setHeroIndex] = useState(0);

  const catalogQuery = useQuery({
    queryKey: ['catalog-home'],
    queryFn: () => apiFetch<{ items: CatalogTitle[] }>('/catalog/titles?limit=24&sort=trending')
  });

  const recsQuery = useQuery({
    queryKey: ['recommendations', user?.id ?? 'anon'],
    queryFn: () => apiFetch<{ strategy: string; items: CatalogTitle[] }>('/analytics/recommendations?limit=8')
  });

  const historyQuery = useQuery({
    queryKey: ['history-home', user?.id],
    enabled: Boolean(user),
    queryFn: () =>
      apiFetch<{
        items: Array<
          CatalogTitle & {
            title_id: string;
            position_seconds: number;
            completion_pct: number;
          }
        >;
      }>('/playback/history')
  });

  const allTitles = catalogQuery.data?.items ?? [];
  const featuredList = allTitles.filter((t) => t.featured);
  const heroPool = featuredList.length > 0 ? featuredList : allTitles.slice(0, 3);
  const activeHero = heroPool[heroIndex % Math.max(1, heroPool.length)];
  const recommended = recsQuery.data?.items ?? allTitles.slice(0, 6);
  const continueWatching = (historyQuery.data?.items ?? []).filter((h) => Number(h.completion_pct) < 95);

  return (
    <div className="pb-8">
      {/* Editorial Hero Spotlight */}
      <section className="relative overflow-hidden border-b border-white/[0.08] bg-[#0B0C10]">
        {activeHero ? (
          <div className="relative min-h-[520px] sm:min-h-[580px] flex items-end">
            <img
              src={resolveMediaUrl(activeHero.backdrop_url)}
              alt={activeHero.title}
              className="absolute inset-0 h-full w-full object-cover opacity-55 transition-opacity duration-700"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#08090C] via-[#08090C]/70 to-[#08090C]/30" />
            <div className="absolute inset-0 bg-gradient-to-r from-[#08090C] via-[#08090C]/80 to-transparent" />

            <div className="relative z-10 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
              <div className="max-w-2xl">
                <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold uppercase tracking-wider">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E5382B] px-3 py-1 text-white">
                    <Sparkles className="h-3 w-3" />
                    Spotlight Premiere
                  </span>
                  <span className="rounded-full border border-white/15 bg-black/50 px-3 py-1 text-[#F4F2ED]">
                    {tierLabel(activeHero.required_tier_rank)} Tier
                  </span>
                  <span className="text-[#9CA3AF]">
                    {activeHero.category} · {activeHero.release_year} · {formatDuration(activeHero.duration_seconds)}
                  </span>
                </div>

                <h1 className="mt-4 font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-[1.05]">
                  {activeHero.title}
                </h1>

                {activeHero.subtitle && (
                  <p className="mt-3 text-base sm:text-lg font-medium text-[#F59E0B]">{activeHero.subtitle}</p>
                )}

                <p className="mt-3 text-sm sm:text-base text-[#D1D5DB] leading-relaxed line-clamp-3">
                  {activeHero.synopsis}
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Link
                    href={`/watch/${activeHero.id}`}
                    className="inline-flex items-center gap-2.5 rounded-xl bg-[#E5382B] hover:bg-[#F0493C] px-6 py-3.5 text-sm sm:text-base font-semibold text-white shadow-lg transition-colors"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Watch Now
                  </Link>
                  <Link
                    href={`/title/${activeHero.slug}`}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] hover:bg-white/[0.12] px-5 py-3.5 text-sm sm:text-base font-medium text-white transition-colors"
                  >
                    Details & Cast
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                </div>

                {heroPool.length > 1 && (
                  <div className="mt-8 flex items-center gap-2">
                    {heroPool.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setHeroIndex(idx)}
                        aria-label={`Show spotlight ${item.title}`}
                        className={`h-1.5 rounded-full transition-all ${
                          idx === heroIndex % heroPool.length
                            ? 'w-10 bg-[#E5382B]'
                            : 'w-4 bg-white/25 hover:bg-white/50'
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-7xl px-4 py-24 sm:px-6 lg:px-8">
            <div className="h-72 animate-pulse rounded-2xl bg-white/[0.04]" />
          </div>
        )}
      </section>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-14 mt-10">
        {/* Continue Watching */}
        {user && continueWatching.length > 0 && (
          <section>
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-white">Continue Watching</h2>
                <p className="text-xs sm:text-sm text-[#9CA3AF]">Pick up right where you paused across your devices</p>
              </div>
              <Link href="/history" className="inline-flex items-center gap-1 text-sm font-medium text-[#E5382B] hover:underline">
                Full History <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
              {continueWatching.slice(0, 6).map((item) => (
                <TitleCard
                  key={item.title_id}
                  item={{ ...item, id: item.title_id }}
                  progressPct={Number(item.completion_pct)}
                  userTier={userTier}
                />
              ))}
            </div>
          </section>
        )}

        {/* Personalized Recommendations */}
        <section>
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                {user ? 'Curated For Your Taste' : 'Featured Premieres'}
              </h2>
              <p className="text-xs sm:text-sm text-[#9CA3AF]">
                {user
                  ? 'Ranked from your completed titles and genre preferences'
                  : 'Critically acclaimed selections ready to stream'}
              </p>
            </div>
            <Link href="/browse" className="inline-flex items-center gap-1 text-sm font-medium text-[#E5382B] hover:underline">
              Explore All <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
            {recommended.slice(0, 6).map((item) => (
              <TitleCard key={item.id} item={item} userTier={userTier} />
            ))}
          </div>
        </section>

        {/* Format Showcase Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              title: 'Feature Films',
              desc: 'High-stakes sci-fi, neo-noir thrillers, and festival dramas.',
              href: '/browse?category=film',
              icon: Film,
              accent: 'border-[#E5382B]/30 hover:border-[#E5382B]'
            },
            {
              title: 'Original Series',
              desc: 'Multi-episode serialized mysteries and political dramas.',
              href: '/browse?category=series',
              icon: Tv,
              accent: 'border-[#F59E0B]/30 hover:border-[#F59E0B]'
            },
            {
              title: 'Documentaries',
              desc: 'Craft, ecology, and intimate cinema portraits.',
              href: '/browse?category=documentary',
              icon: Sparkles,
              accent: 'border-[#10B981]/30 hover:border-[#10B981]'
            },
            {
              title: 'Open Shorts',
              desc: 'Concise visual stories available on every membership tier.',
              href: '/browse?category=short',
              icon: Play,
              accent: 'border-sky-500/30 hover:border-sky-400'
            }
          ].map((box) => {
            const Icon = box.icon;
            return (
              <Link
                key={box.title}
                href={box.href}
                className={`group rounded-2xl border bg-[#111319] p-5 transition-all hover:-translate-y-0.5 ${box.accent}`}
              >
                <Icon className="h-6 w-6 text-[#E5382B]" />
                <h3 className="mt-3 font-display text-lg font-bold text-white">{box.title}</h3>
                <p className="mt-1 text-sm text-[#9CA3AF] leading-relaxed">{box.desc}</p>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-white group-hover:text-[#E5382B]">
                  Browse format <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Link>
            );
          })}
        </section>

        {/* Full Catalog Highlight */}
        <section>
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white">Now Streaming</h2>
              <p className="text-xs sm:text-sm text-[#9CA3AF]">Latest releases across every category</p>
            </div>
            <Link href="/collections" className="inline-flex items-center gap-1 text-sm font-medium text-[#E5382B] hover:underline">
              Collections <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4">
            {allTitles.slice(0, 12).map((item) => (
              <TitleCard key={item.id} item={item} userTier={userTier} />
            ))}
          </div>
        </section>

        {/* Membership CTA Banner */}
        <section className="rounded-2xl border border-white/10 bg-gradient-to-r from-[#1A0D0E] via-[#12141C] to-[#111319] p-7 sm:p-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          <div className="max-w-xl">
            <span className="text-xs font-bold uppercase tracking-widest text-[#F59E0B]">Flexible Memberships</span>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-white">
              Unlock Full 1080p Premieres Across Up to 4 Screens
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#9CA3AF]">
              Switch plans anytime, sync your watch progress across devices, and manage active streams from one account center.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              href="/subscriptions"
              className="rounded-xl bg-[#E5382B] hover:bg-[#F0493C] px-6 py-3 text-sm font-semibold text-white transition-colors"
            >
              View Membership Plans
            </Link>
            {!user && (
              <Link
                href="/auth/register"
                className="rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] px-6 py-3 text-sm font-semibold text-white transition-colors"
              >
                Create Free Account
              </Link>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
