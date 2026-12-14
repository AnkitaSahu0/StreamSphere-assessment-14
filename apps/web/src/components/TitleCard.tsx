'use client';

import React from 'react';
import Link from 'next/link';
import { Play, Lock } from 'lucide-react';
import { resolveMediaUrl } from '@/lib/api';
import { formatDuration, tierLabel } from '@/lib/format';

export interface CatalogTitle {
  id: string;
  slug: string;
  title: string;
  subtitle?: string | null;
  synopsis?: string;
  category: string;
  genres: string[];
  release_year: number;
  duration_seconds: number;
  age_rating: string;
  director?: string;
  required_tier_rank: number;
  poster_url?: string | null;
  backdrop_url?: string | null;
  featured?: boolean;
  recommendationReason?: string;
}

export function TitleCard({
  item,
  progressPct,
  userTier = 0
}: {
  item: CatalogTitle;
  progressPct?: number;
  userTier?: number;
}) {
  const locked = item.required_tier_rank > 0 && userTier < item.required_tier_rank;

  return (
    <Link
      href={`/title/${item.slug}`}
      className="group relative flex flex-col overflow-hidden rounded-xl cinema-card transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_20px_40px_-15px_rgba(0,0,0,0.85)]"
    >
      <div className="relative aspect-[2/3] w-full overflow-hidden bg-[#12141C]">
        <img
          src={resolveMediaUrl(item.poster_url)}
          alt={item.title}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08090C] via-transparent to-black/30 opacity-85" />

        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
              item.required_tier_rank === 0
                ? 'bg-[#10B981]/20 text-[#34D399] border border-[#10B981]/30'
                : item.required_tier_rank >= 3
                  ? 'bg-[#F59E0B]/20 text-[#FBBF24] border border-[#F59E0B]/30'
                  : 'bg-black/65 text-[#F4F2ED] border border-white/15'
            }`}
          >
            {locked && <Lock className="h-2.5 w-2.5" />}
            {tierLabel(item.required_tier_rank)}
          </span>

          <span className="shrink-0 whitespace-nowrap rounded bg-black/70 px-1.5 py-0.5 font-mono-code text-[11px] text-[#D1D5DB]">
            {formatDuration(item.duration_seconds)}
          </span>
        </div>

        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#E5382B] text-white shadow-lg">
            <Play className="h-5 w-5 fill-current ml-0.5" />
          </span>
        </div>

        {typeof progressPct === 'number' && progressPct > 0 && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/15">
            <div
              className="h-full bg-[#E5382B]"
              style={{ width: `${Math.min(100, Math.max(4, progressPct))}%` }}
            />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-3.5">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-[#9CA3AF]">
            <span>{item.category}</span>
            <span>•</span>
            <span>{item.release_year}</span>
            <span>•</span>
            <span>{item.age_rating}</span>
          </div>
          <h3 className="mt-1 font-display text-base font-semibold text-[#F4F2ED] group-hover:text-white line-clamp-1">
            {item.title}
          </h3>
          {item.recommendationReason ? (
            <p className="mt-1 text-xs text-[#F59E0B] line-clamp-1">{item.recommendationReason}</p>
          ) : (
            <p className="mt-1 text-xs text-[#9CA3AF] line-clamp-1">{item.genres?.join(' · ')}</p>
          )}
        </div>
      </div>
    </Link>
  );
}
