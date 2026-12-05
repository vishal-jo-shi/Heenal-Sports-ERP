'use client';

import Link from 'next/link';
import { useState } from 'react';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const requestReset = async event => {
    event.preventDefault();
    setSubmitting(true);
    setMessage('');
    setError('');

    try {
      const response = await fetch('/api/auth/request-password-reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ email })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not request a password reset.');
      setMessage(result.message);
    } catch (requestError) {
      setError(requestError.message || 'Could not request a password reset.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-gray-50 p-4">
      <section className="w-full max-w-sm rounded-2xl border bg-white p-7 shadow-sm">
        <div className="mb-6">
          <p className="text-xs font-black uppercase tracking-widest text-blue-600">Heenal Sports</p>
          <h1 className="mt-2 text-2xl font-black text-gray-900">Set or reset password</h1>
          <p className="mt-1 text-sm text-gray-500">
            Enter your invited staff email and we&apos;ll send a secure password link if the account is eligible.
          </p>
          <p className="mt-2 text-xs text-gray-500">
            If a previous password link expired or did not work, request a new one here.
          </p>
        </div>

        {message && <p role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{message}</p>}
        {error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        <form onSubmit={requestReset} className="space-y-4">
          <label className="block text-sm font-semibold text-gray-700">
            Work email
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onChange={event => setEmail(event.target.value)}
              className="mt-1.5 w-full rounded-lg border p-3 text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-blue-600 px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Sending…' : 'Send password link'}
          </button>
        </form>

        <p className="mt-4 text-center text-sm">
          <Link href="/login" className="font-semibold text-blue-600 hover:underline">Back to sign in</Link>
        </p>
      </section>
    </main>
  );
}
