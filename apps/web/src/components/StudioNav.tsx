'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Activity, BarChart3, Film, UploadCloud, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

export function StudioNav() {
  const pathname = usePathname();
  const { user } = useAuth();

  const items = [
    { href: '/studio', label: 'Analytics Overview', icon: BarChart3, roles: ['content_editor', 'media_ops_engineer', 'subscription_support', 'administrator'] },
    { href: '/studio/catalog', label: 'Catalog Desk', icon: Film, roles: ['content_editor', 'administrator'] },
    { href: '/studio/uploads', label: 'Uploads & Processing', icon: UploadCloud, roles: ['content_editor', 'media_ops_engineer', 'administrator'] },
    { href: '/studio/subscriptions', label: 'Subscriber Support', icon: Users, roles: ['subscription_support', 'administrator'] },
    { href: '/studio/ops', label: 'Operations & Incidents', icon: Activity, roles: ['media_ops_engineer', 'administrator'] }
  ];

  const visible = items.filter((i) => !user || i.roles.includes(user.role));

  return (
    <div className="border-b border-white/[0.08] bg-[#0D0F14]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex items-center gap-2 overflow-x-auto no-scrollbar py-3">
        {visible.map((item) => {
          const Icon = item.icon;
          const active = item.href === '/studio' ? pathname === '/studio' : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors ${
                active
                  ? 'bg-[#E5382B] text-white'
                  : 'bg-white/[0.04] text-[#D1D5DB] hover:bg-white/[0.08] hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
