'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Compass } from 'lucide-react';
import { apiFetch } from '@/lib/api';

export default function CollectionsPage() {
  const genresQuery = useQuery({
    queryKey: ['genres'],
    queryFn: () => apiFetch<{ genres: Array<{ name: string; count: number }> }>('/catalog/genres')
  });

  const curated = [
    {
      name: 'Speculative & Orbital Sci-Fi',
      subtitle: 'Deep-space telemetry, glacial anomalies, and quiet architectural futures.',
      filter: '/browse?genre=Sci-Fi',
      accent: 'from-[#1E1012] to-[#0E1118]'
    },
    {
      name: 'Noir & Late-Night Thrillers',
      subtitle: 'Clandestine broadcasts, sleeper trains, and tight 48-hour investigations.',
      filter: '/browse?genre=Thriller',
      accent: 'from-[#1C140A] to-[#0E1118]'
    },
    {
      name: 'Craft & Acoustic Documentaries',
      subtitle: 'Master lens grinders and vanishing soundscapes across continents.',
      filter: '/browse?category=documentary',
      accent: 'from-[#0C1913] to-[#0E1118]'
    },
    {
      name: 'Open-Access Festival Shorts',
      subtitle: 'Concise visual cinema available free to every StreamSphere member.',
      filter: '/browse?tier=0',
      accent: 'from-[#0D1623] to-[#0E1118]'
    }
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 space-y-12">
      <div>
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-[#F59E0B]">
          <Compass className="h-3.5 w-3.5" /> Editorial Directory
        </span>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-white">Collections & Genres</h1>
        <p className="mt-2 max-w-2xl text-sm sm:text-base text-[#9CA3AF]">
          Explore curated thematic spotlights and browse directly by genre across our catalog.
        </p>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {curated.map((c) => (
          <Link
            key={c.name}
            href={c.filter}
            className={`group rounded-2xl border border-white/10 bg-gradient-to-br ${c.accent} p-7 transition-all hover:border-white/25 hover:-translate-y-0.5`}
          >
            <h2 className="font-display text-2xl font-bold text-white group-hover:text-[#E5382B] transition-colors">
              {c.name}
            </h2>
            <p className="mt-2 text-sm text-[#9CA3AF] leading-relaxed">{c.subtitle}</p>
            <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-white">
              Open collection <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </span>
          </Link>
        ))}
      </section>

      <section>
        <h2 className="font-display text-xl sm:text-2xl font-bold text-white mb-5">Browse by Genre</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
          {(genresQuery.data?.genres ?? []).map((g) => (
            <Link
              key={g.name}
              href={`/browse?genre=${encodeURIComponent(g.name)}`}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-[#111319] px-4 py-3.5 hover:border-[#E5382B]/60 transition-colors"
            >
              <span className="font-medium text-sm text-white">{g.name}</span>
              <span className="rounded-md bg-white/[0.06] px-2 py-0.5 font-mono-code text-xs text-[#9CA3AF]">
                {g.count}
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
