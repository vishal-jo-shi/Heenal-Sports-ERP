'use client';

import { useRouter } from 'next/navigation';

export default function ErrorPage({ error, reset }) {
  const router = useRouter();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gray-50 p-6">
      <section role="alert" className="w-full max-w-md rounded-xl border border-red-200 bg-white p-6 text-center shadow-sm">
        <p className="text-xs font-black uppercase tracking-widest text-red-600">Application error</p>
        <h1 className="mt-2 text-xl font-black text-gray-900">Something went wrong</h1>
        <p className="mt-2 text-sm leading-relaxed text-gray-600">
          {error?.message || "An unexpected problem stopped this page. Please try again."}
        </p>
        <div className="mt-5 flex flex-col justify-center gap-2 sm:flex-row">
          <button
            type="button"
            onClick={reset}
            className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-blue-700"
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => router.replace('/')}
            className="rounded-lg border border-gray-300 bg-white px-5 py-2.5 text-sm font-bold text-gray-700 hover:bg-gray-50"
          >
            Go to dashboard
          </button>
        </div>
      </section>
    </main>
  );
}
