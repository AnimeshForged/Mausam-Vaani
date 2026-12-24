'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';

interface ErrorPageProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function ErrorPage({ error, reset }: ErrorPageProps) {
  useEffect(() => {
    console.error('App error boundary caught:', error);
  }, [error]);

  return (
    <main className="min-h-screen bg-background text-on-surface flex items-center justify-center px-4 py-12">
      <div
        role="alert"
        aria-live="assertive"
        className="w-full max-w-lg rounded-3xl bg-surface-container-lowest border border-outline-variant/60 shadow-sm p-6 sm:p-8 text-center"
      >
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-error-container text-on-error-container">
          <span className="material-symbols-outlined text-[2rem]" aria-hidden="true">
            cloud_off
          </span>
        </div>

        <p className="font-mono text-label-sm uppercase tracking-wider text-error mb-2">
          Mausam Vaani • मौसम वाणी
        </p>

        <h1 className="font-headline text-headline-lg text-on-surface">
          कुछ गलत हो गया
        </h1>
        <p className="font-headline text-headline-sm text-on-surface-variant mt-1">
          Something went wrong
        </p>

        <div className="mt-4 space-y-2 text-body-md text-on-surface-variant">
          <p>
            इस पेज को लोड करते समय एक तकनीकी समस्या आ गई। कृपया दोबारा प्रयास करें या होम पेज पर वापस जाएँ।
          </p>
          <p className="text-body-sm">
            An unexpected error occurred while loading this page. Please try again or return to the home page.
          </p>
        </div>

        {error.digest && (
          <p className="mt-4 inline-block rounded-lg bg-surface-container px-3 py-1 font-mono text-label-sm text-on-surface-variant">
            Ref: {error.digest}
          </p>
        )}

        <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-label-lg text-on-primary shadow-sm transition-colors hover:bg-primary-container focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">
              refresh
            </span>
            <span>पुनः प्रयास करें / Try Again</span>
          </button>

          <Link
            href="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-outline-variant bg-surface-container-low px-5 py-3 text-label-lg text-on-surface transition-colors hover:bg-surface-container-high focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">
              home
            </span>
            <span>होम पेज / Home</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
