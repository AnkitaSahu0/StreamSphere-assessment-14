import type { Metadata } from 'next';
import './globals.css';
import { Providers } from '@/lib/providers';
import { AppShell } from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'StreamSphere — Curated Cinema, Original Series & Premiere Streaming',
  description:
    'Discover original cinema, independent documentaries, and acclaimed series with studio-grade streaming and personalized collections.'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans bg-[#08090C] text-[#F4F2ED] selection:bg-[#E5382B] selection:text-white">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
