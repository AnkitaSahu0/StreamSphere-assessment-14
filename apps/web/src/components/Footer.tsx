import Link from 'next/link';

export function Footer() {
  return (
    <footer className="border-t border-white/[0.08] bg-[#07080B] py-12 mt-16">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded bg-[#E5382B] text-white font-display font-bold">
                S
              </span>
              <span className="font-display text-base font-bold text-[#F4F2ED]">
                Stream<span className="text-[#E5382B]">Sphere</span>
              </span>
            </div>
            <p className="mt-3 text-sm text-[#9CA3AF] leading-relaxed">
              Curated premieres, independent cinema, original episodic drama, and studio-grade playback across every screen.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">Discover</h3>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link href="/browse" className="text-[#D1D5DB] hover:text-white transition-colors">
                  All Titles
                </Link>
              </li>
              <li>
                <Link href="/browse?category=film" className="text-[#D1D5DB] hover:text-white transition-colors">
                  Feature Films
                </Link>
              </li>
              <li>
                <Link href="/browse?category=series" className="text-[#D1D5DB] hover:text-white transition-colors">
                  Original Series
                </Link>
              </li>
              <li>
                <Link href="/collections" className="text-[#D1D5DB] hover:text-white transition-colors">
                  Editorial Collections
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">Your Library</h3>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link href="/playlists" className="text-[#D1D5DB] hover:text-white transition-colors">
                  My Playlists
                </Link>
              </li>
              <li>
                <Link href="/history" className="text-[#D1D5DB] hover:text-white transition-colors">
                  Watch History
                </Link>
              </li>
              <li>
                <Link href="/account" className="text-[#D1D5DB] hover:text-white transition-colors">
                  Registered Devices
                </Link>
              </li>
              <li>
                <Link href="/subscriptions" className="text-[#D1D5DB] hover:text-white transition-colors">
                  Membership Plans
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#9CA3AF]">Memberships</h3>
            <p className="mt-3 text-sm text-[#9CA3AF] leading-relaxed">
              Flexible monthly plans from open-access shorts to multi-screen Ultra premiere streaming.
            </p>
            <Link
              href="/subscriptions"
              className="mt-4 inline-flex items-center rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-semibold text-white hover:bg-white/10 transition-colors"
            >
              Compare Membership Tiers
            </Link>
          </div>
        </div>

        <div className="mt-10 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-white/[0.06] pt-6 text-xs text-[#6B7280]">
          <p>© {new Date().getFullYear()} StreamSphere Entertainment. All rights reserved.</p>
          <p>Protected playback & verified subscriber entitlements across all devices.</p>
        </div>
      </div>
    </footer>
  );
}
