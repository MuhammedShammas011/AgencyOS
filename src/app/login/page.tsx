'use client';

import React, { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Lock } from 'lucide-react';

/** Only allow redirects back into this app (no external or protocol-relative URLs). */
function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/login')) return '/';
  return next;
}

function LoginForm() {
  const searchParams = useSearchParams();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Sign-in failed.');
        setIsSubmitting(false);
        return;
      }
      // Full reload so the app loads fresh with the new session.
      window.location.href = safeNext(searchParams.get('next'));
    } catch {
      setError('Could not reach the server.');
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div>
        <label htmlFor="username" className="block text-xs font-medium text-[#555555] mb-1.5">
          Username
        </label>
        <input
          id="username"
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          required
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E6E4DE] bg-white text-[#171717] outline-none focus:border-[#171717] transition-colors"
        />
      </div>
      <div>
        <label htmlFor="password" className="block text-xs font-medium text-[#555555] mb-1.5">
          Password
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full px-3 py-2.5 text-sm rounded-lg border border-[#E6E4DE] bg-white text-[#171717] outline-none focus:border-[#171717] transition-colors"
        />
      </div>

      {error && (
        <p role="alert" className="text-xs text-[#C5221F] bg-[#FCE8E6] border border-[#FAD2CF] rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={isSubmitting}
        className="w-full py-2.5 text-sm font-semibold rounded-lg bg-[#1C1C1A] text-[#D7FF64] hover:bg-[#2F2F2C] disabled:opacity-60 transition-colors cursor-pointer"
      >
        {isSubmitting ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <main className="min-h-screen flex items-center justify-center px-4 bg-[#F7F6F2]">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="w-9 h-9 rounded-lg bg-[#1C1C1A] text-[#D7FF64] flex items-center justify-center">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-[#171717] leading-tight">Agency OS</h1>
            <p className="text-xs text-[#777777]">Sign in to continue</p>
          </div>
        </div>
        <div className="bg-white border border-[#E6E4DE] rounded-xl p-5 shadow-2xs">
          <Suspense fallback={null}>
            <LoginForm />
          </Suspense>
        </div>
        <p className="text-[11px] text-[#999999] mt-4 text-center">
          Forgot your password? Ask the admin to reset it.
        </p>
      </div>
    </main>
  );
}
