'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiClient } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

export default function RegisterPage() {
  const router = useRouter();
  const setSession = useAuthStore((s) => s.setSession);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const api = new ApiClient(() => null);
      const data = await api.request<{
        user: { id: string; email?: string } | null;
        session: { access_token: string; refresh_token: string } | null;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password, displayName }),
      });
      if (data.session && data.user) {
        setSession({
          accessToken: data.session.access_token,
          refreshToken: data.session.refresh_token,
          userId: data.user.id,
          email: data.user.email ?? email,
        });
        router.replace('/');
      } else {
        router.replace('/login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Register failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center px-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md rounded-3xl border border-[var(--line)] bg-black/30 p-8 backdrop-blur"
      >
        <div className="font-[var(--font-display)] text-4xl font-extrabold">DimAI</div>
        <p className="mt-2 text-sm text-[var(--muted)]">Create your account</p>
        <label className="mt-6 block text-sm text-[var(--muted)]">Display name</label>
        <input
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg-2)] px-3 py-2 outline-none focus:border-[var(--accent)]"
        />
        <label className="mt-4 block text-sm text-[var(--muted)]">Email</label>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg-2)] px-3 py-2 outline-none focus:border-[var(--accent)]"
        />
        <label className="mt-4 block text-sm text-[var(--muted)]">Password</label>
        <input
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--bg-2)] px-3 py-2 outline-none focus:border-[var(--accent)]"
        />
        {error ? <p className="mt-3 text-sm text-[var(--danger)]">{error}</p> : null}
        <button
          disabled={loading}
          className="mt-6 w-full rounded-xl bg-[var(--accent)] py-2.5 font-semibold text-black disabled:opacity-50"
        >
          {loading ? 'Creating…' : 'Create account'}
        </button>
        <p className="mt-4 text-sm text-[var(--muted)]">
          Already have an account?{' '}
          <Link href="/login" className="text-[var(--accent)] hover:underline">
            Sign in
          </Link>
        </p>
      </form>
    </div>
  );
}
