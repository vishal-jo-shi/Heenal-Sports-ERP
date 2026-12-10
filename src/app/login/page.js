'use client';

import { useState } from 'react';

function getSafeNextPath() {
  const requestedPath = new URLSearchParams(window.location.search).get('next');
  if (!requestedPath || !requestedPath.startsWith('/') || requestedPath.startsWith('//')) {
    return '/';
  }
  return requestedPath;
}

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async event => {
    event.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ email, password })
      });
      let result = {};
      try {
        result = await response.json();
      } catch {
        result = {};
      }
      if (!response.ok) throw new Error(result.error || 'Could not sign in.');
      window.location.assign(getSafeNextPath());
    } catch (loginError) {
      setError(loginError.message || 'Could not sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-gray-50 p-4">
      <section className="w-full max-w-sm rounded-2xl border bg-white p-7 shadow-sm">
        <div className="mb-6">
          <p className="text-xs font-black uppercase tracking-widest text-blue-600">Heenal Sports</p>
          <h1 className="mt-2 text-2xl font-black text-gray-900">Staff sign in</h1>
          <p className="mt-1 text-sm text-gray-500">Sign in with your authorized Heenal Sports account.</p>
        </div>

        {error && (
          <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block text-sm font-semibold text-gray-700">
            Work email
            <input
              type="email"
              name="email"
              autoComplete="username"
              required
              maxLength={254}
              value={email}
              onChange={event => setEmail(event.target.value)}
              className="mt-1.5 w-full rounded-lg border p-3 text-sm"
            />
          </label>
          <label className="block text-sm font-semibold text-gray-700">
            Password
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              required
              maxLength={256}
              value={password}
              onChange={event => setPassword(event.target.value)}
              className="mt-1.5 w-full rounded-lg border p-3 text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-blue-600 px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="mt-4 text-center text-sm">
          <a href="/forgot-password" className="font-semibold text-blue-600 hover:underline">
            Forgot or need to set your password?
          </a>
        </p>
      </section>
    </main>
  );
}
