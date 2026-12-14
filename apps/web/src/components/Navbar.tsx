'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bookmark,
  Clock,
  CreditCard,
  Film,
  Layers,
  LogOut,
  Menu,
  Search,
  Shield,
  Sparkles,
  User,
  X
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { roleDisplayName } from '@/lib/format';

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, subscription, isStaff, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);

  const navLinks = [
    { href: '/', label: 'Home', icon: Sparkles },
    { href: '/browse', label: 'Browse', icon: Film },
    { href: '/collections', label: 'Collections', icon: Layers },
    { href: '/playlists', label: 'Playlists', icon: Bookmark },
    { href: '/history', label: 'History', icon: Clock },
    { href: '/subscriptions', label: 'Memberships', icon: CreditCard }
  ];

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchTerm.trim();
    router.push(q ? `/browse?q=${encodeURIComponent(q)}` : '/browse');
    setMobileOpen(false);
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-50 border-b border-white/[0.08] bg-[#08090C]/95 backdrop-blur-md shadow-[0_4px_24px_rgba(0,0,0,0.45)]">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-7">
          <Link href="/" className="flex items-center gap-2.5 shrink-0">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-[#E5382B] text-white font-display font-extrabold text-lg tracking-tight shadow-sm">
              S
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-[#F4F2ED]">
              Stream<span className="text-[#E5382B]">Sphere</span>
            </span>
          </Link>

          <nav className="hidden lg:flex items-center gap-1">
            {navLinks.map((item) => {
              const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    active
                      ? 'bg-white/10 text-white'
                      : 'text-[#9CA3AF] hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            {isStaff && (
              <Link
                href="/studio"
                className={`ml-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium border transition-colors ${
                  pathname.startsWith('/studio')
                    ? 'border-[#E5382B]/60 bg-[#E5382B]/15 text-[#F4F2ED]'
                    : 'border-white/10 text-[#F59E0B] hover:border-[#F59E0B]/40 hover:bg-[#F59E0B]/10'
                }`}
              >
                <Shield className="h-3.5 w-3.5" />
                Studio
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <form onSubmit={handleSearch} className="hidden md:flex items-center relative">
            <Search className="h-4 w-4 text-[#6B7280] absolute left-3 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search titles, directors..."
              aria-label="Search catalog"
              className="w-52 lg:w-64 rounded-lg border border-white/10 bg-[#111319] pl-9 pr-3 py-1.5 text-sm text-[#F4F2ED] placeholder-[#6B7280] focus:outline-none focus:border-[#E5382B] transition-colors"
            />
          </form>

          {user ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-[#111319] px-3 py-1.5 text-sm hover:border-white/20 transition-colors"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#E5382B]/20 text-[#E5382B] font-semibold text-xs">
                  {user.fullName.charAt(0).toUpperCase()}
                </span>
                <span className="hidden sm:inline max-w-[120px] truncate font-medium text-[#F4F2ED]">
                  {user.fullName}
                </span>
              </button>

              {menuOpen && (
                <div
                  onMouseLeave={() => setMenuOpen(false)}
                  className="absolute right-0 mt-2 w-64 rounded-xl border border-white/10 bg-[#111319] p-2 shadow-2xl"
                >
                  <div className="px-3 py-2 border-b border-white/[0.08]">
                    <p className="text-sm font-semibold text-[#F4F2ED] truncate">{user.fullName}</p>
                    <p className="text-xs text-[#9CA3AF] truncate">{user.email}</p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <span className="inline-flex rounded bg-white/10 px-2 py-0.5 text-[11px] font-medium text-[#F4F2ED]">
                        {roleDisplayName(user.role)}
                      </span>
                      {subscription && (
                        <span className="inline-flex rounded bg-[#F59E0B]/15 px-2 py-0.5 text-[11px] font-medium text-[#F59E0B]">
                          {subscription.plan_name}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="py-1">
                    <Link
                      href="/account"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-[#D1D5DB] hover:bg-white/[0.06] hover:text-white"
                    >
                      <User className="h-4 w-4" />
                      Account & Devices
                    </Link>
                    <Link
                      href="/subscriptions"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-[#D1D5DB] hover:bg-white/[0.06] hover:text-white"
                    >
                      <CreditCard className="h-4 w-4" />
                      Plan & Billing
                    </Link>
                    {isStaff && (
                      <Link
                        href="/studio"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-[#F59E0B] hover:bg-white/[0.06]"
                      >
                        <Shield className="h-4 w-4" />
                        Studio Console
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        setMenuOpen(false);
                        await logout();
                        router.push('/');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-[#E5382B] hover:bg-[#E5382B]/10"
                    >
                      <LogOut className="h-4 w-4" />
                      Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="hidden sm:flex items-center gap-2">
              <Link
                href="/auth/login"
                className="px-3.5 py-1.5 rounded-lg text-sm font-medium text-[#D1D5DB] hover:text-white transition-colors"
              >
                Sign In
              </Link>
              <Link
                href="/auth/register"
                className="px-4 py-1.5 rounded-lg bg-[#E5382B] hover:bg-[#F0493C] text-sm font-semibold text-white transition-colors"
              >
                Start Watching
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="lg:hidden rounded-lg border border-white/10 p-2 text-[#D1D5DB] hover:bg-white/5"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="lg:hidden max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-white/[0.08] bg-[#0C0E13] px-4 py-4 space-y-3">
          <form onSubmit={handleSearch} className="relative">
            <Search className="h-4 w-4 text-[#6B7280] absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search films, series, directors..."
              className="w-full rounded-lg border border-white/10 bg-[#111319] pl-9 pr-3 py-2 text-sm text-[#F4F2ED] placeholder-[#6B7280] focus:outline-none focus:border-[#E5382B]"
            />
          </form>
          <div className="grid grid-cols-2 gap-1.5">
            {navLinks.map((item) => {
              const Icon = item.icon;
              const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium ${
                    active ? 'bg-[#E5382B]/15 text-white border border-[#E5382B]/40' : 'text-[#D1D5DB] bg-white/[0.03]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </Link>
              );
            })}
            {isStaff && (
              <Link
                href="/studio"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/30 col-span-2"
              >
                <Shield className="h-4 w-4" />
                Studio Operations Console
              </Link>
            )}
          </div>
          {!user && (
            <div className="flex gap-2 pt-2 border-t border-white/[0.08]">
              <Link
                href="/auth/login"
                onClick={() => setMobileOpen(false)}
                className="flex-1 text-center rounded-lg border border-white/15 py-2 text-sm font-medium text-white"
              >
                Sign In
              </Link>
              <Link
                href="/auth/register"
                onClick={() => setMobileOpen(false)}
                className="flex-1 text-center rounded-lg bg-[#E5382B] py-2 text-sm font-semibold text-white"
              >
                Start Watching
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
