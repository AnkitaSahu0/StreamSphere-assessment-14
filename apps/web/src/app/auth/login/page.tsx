'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Lock } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(email, password);
      if (user.role === 'viewer') {
        router.push('/');
      } else {
        router.push('/studio');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in. Please verify your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-10rem)] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111319] p-7 sm:p-9 shadow-2xl">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#F59E0B]">
          <Lock className="h-3.5 w-3.5" /> Member Access
        </div>
        <h1 className="mt-2 font-display text-3xl font-bold text-white">Sign in to StreamSphere</h1>
        <p className="mt-1.5 text-sm text-[#9CA3AF]">
          Enter your account email and password to continue watching or access studio tools.
        </p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <div>
            <label htmlFor="email" className="block text-xs font-medium text-[#D1D5DB] mb-1.5">
              Email Address
            </label>
            <input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@streamsphere.tv"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-4 py-3 text-sm text-white placeholder-[#6B7280] focus:outline-none focus:border-[#E5382B]"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-medium text-[#D1D5DB] mb-1.5">
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-4 py-3 text-sm text-white placeholder-[#6B7280] focus:outline-none focus:border-[#E5382B]"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-[#E5382B]/40 bg-[#E5382B]/10 px-4 py-2.5 text-sm text-[#FCA5A5]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#E5382B] hover:bg-[#F0493C] py-3 text-sm font-semibold text-white transition-colors disabled:opacity-60"
          >
            {submitting ? 'Signing In...' : 'Sign In'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#9CA3AF]">
          New to StreamSphere?{' '}
          <Link href="/auth/register" className="font-semibold text-white hover:text-[#E5382B]">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}
