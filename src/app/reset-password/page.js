'use client';

import Link from 'next/link';
import { useState } from 'react';

export default function ResetPasswordPage() {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const updatePassword = async event => {
    event.preventDefault();
    setMessage('');
    setError('');
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/auth/update-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ password })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not update the password.');
      setMessage(result.message);
      setPassword('');
      setConfirmPassword('');
    } catch (updateError) {
      setError(updateError.message || 'Could not update the password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-gray-50 p-4">
      <section className="w-full max-w-sm rounded-2xl border bg-white p-7 shadow-sm">
        <div className="mb-6">
          <p className="text-xs font-black uppercase tracking-widest text-blue-600">Heenal Sports</p>
          <h1 className="mt-2 text-2xl font-black text-gray-900">Choose a password</h1>
          <p className="mt-1 text-sm text-gray-500">Use a strong password with at least 6 characters.</p>
        </div>

        {message && (
          <div role="status" className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
            <p>{message}</p>
            <Link href="/login" className="mt-2 inline-block font-bold text-green-900 underline">Continue to sign in</Link>
          </div>
        )}
        {error && <p role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

        {!message && (
          <form onSubmit={updatePassword} className="space-y-4">
            <label className="block text-sm font-semibold text-gray-700">
              New password
              <input
                type="password"
                name="password"
                autoComplete="new-password"
                required
                minLength={6}
                maxLength={256}
                value={password}
                onChange={event => setPassword(event.target.value)}
                className="mt-1.5 w-full rounded-lg border p-3 text-sm"
              />
            </label>
            <label className="block text-sm font-semibold text-gray-700">
              Confirm password
              <input
                type="password"
                name="confirmPassword"
                autoComplete="new-password"
                required
                minLength={6}
                maxLength={256}
                value={confirmPassword}
                onChange={event => setConfirmPassword(event.target.value)}
                className="mt-1.5 w-full rounded-lg border p-3 text-sm"
              />
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-blue-600 px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Updating…' : 'Save new password'}
            </button>
          </form>
        )}

        <p className="mt-4 text-center text-sm">
          <Link href="/login" className="font-semibold text-blue-600 hover:underline">Back to sign in</Link>
        </p>
      </section>
    </main>
  );
}
