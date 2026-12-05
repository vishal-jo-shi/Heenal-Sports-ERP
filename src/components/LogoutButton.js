'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LogoutButton() {
  const router = useRouter();
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const signOut = async () => {
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        cache: 'no-store'
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not sign out.');
      router.replace('/login');
      router.refresh();
    } catch (logoutError) {
      setError(logoutError.message || 'Could not sign out.');
      setSubmitting(false);
    }
  };

  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={signOut}
        disabled={submitting}
        className="app-icon-button rounded-md bg-white px-2 py-1 text-[10px] font-bold text-gray-600 hover:bg-gray-100 disabled:opacity-50"
      >
        {submitting ? 'Signing out…' : 'Sign out'}
      </button>
      {error && <p role="alert" className="mt-1 text-[10px] text-red-600">{error}</p>}
    </div>
  );
}
