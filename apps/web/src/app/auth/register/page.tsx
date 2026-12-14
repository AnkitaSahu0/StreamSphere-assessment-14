'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Sparkles } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await register(email, password, fullName);
      router.push('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create account.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-10rem)] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#111319] p-7 sm:p-9 shadow-2xl">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#E5382B]">
          <Sparkles className="h-3.5 w-3.5" /> Start Streaming
        </div>
        <h1 className="mt-2 font-display text-3xl font-bold text-white">Create Your Account</h1>
        <p className="mt-1.5 text-sm text-[#9CA3AF]">
          Get instant Free Preview access to documentaries and shorts, or upgrade anytime.
        </p>

        <form onSubmit={handleSubmit} className="mt-7 space-y-4">
          <div>
            <label htmlFor="fullName" className="block text-xs font-medium text-[#D1D5DB] mb-1.5">
              Full Name
            </label>
            <input
              id="fullName"
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full name"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-4 py-3 text-sm text-white placeholder-[#6B7280] focus:outline-none focus:border-[#E5382B]"
            />
          </div>

          <div>
            <label htmlFor="email" className="block text-xs font-medium text-[#D1D5DB] mb-1.5">
              Email Address
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-4 py-3 text-sm text-white placeholder-[#6B7280] focus:outline-none focus:border-[#E5382B]"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-medium text-[#D1D5DB] mb-1.5">
              Password (8+ characters)
            </label>
            <input
              id="password"
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Choose a strong password"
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
            {submitting ? 'Creating Account...' : 'Create Account'}
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#9CA3AF]">
          Already registered?{' '}
          <Link href="/auth/login" className="font-semibold text-white hover:text-[#E5382B]">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
