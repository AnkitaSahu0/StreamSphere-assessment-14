import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TitleCard } from '@/components/TitleCard';
import { Footer } from '@/components/Footer';
import { formatDuration, formatPrice, formatTimecode, tierLabel } from '@/lib/format';

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  )
}));

describe('StreamSphere Frontend Components & Helpers', () => {
  it('formats durations, timecodes, prices, and tiers accurately', () => {
    expect(formatDuration(7440)).toBe('2h 4m');
    expect(formatTimecode(125)).toBe('02:05');
    expect(formatPrice(0)).toBe('Free');
    expect(formatPrice(1599)).toBe('$15.99');
    expect(tierLabel(3)).toBe('Ultra');
  });

  it('renders TitleCard with locked state when user tier is below required tier', () => {
    render(
      <TitleCard
        userTier={1}
        progressPct={45}
        item={{
          id: 't-1',
          slug: 'meridian-zero',
          title: 'Meridian Zero',
          category: 'film',
          genres: ['Sci-Fi', 'Mystery'],
          release_year: 2026,
          duration_seconds: 6900,
          age_rating: 'PG-13',
          required_tier_rank: 3,
          poster_url: '/api/v1/cdn/poster/meridian-zero.svg'
        }}
      />
    );

    expect(screen.getByText('Meridian Zero')).toBeInTheDocument();
    expect(screen.getByText('Ultra')).toBeInTheDocument();
    expect(screen.getByText('1h 55m')).toBeInTheDocument();
  });

  it('keeps footer free of any technical stack references', () => {
    const { container } = render(<Footer />);
    const text = container.textContent ?? '';
    expect(text).toContain('StreamSphere');
    expect(text).not.toMatch(/Next\.js|Express|FastAPI|PostgreSQL|Redis|Docker|TypeScript|Tailwind/i);
  });
});
