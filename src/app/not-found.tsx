import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Page Not Found',
  description: 'The requested page could not be found on Mausam Vaani.',
};

export default function NotFound() {
  return (
    <main className="min-h-screen bg-background text-on-surface flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-lg rounded-3xl bg-surface-container-lowest border border-outline-variant/60 shadow-sm p-6 sm:p-8 text-center">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary-fixed text-on-primary-fixed-variant">
          <span className="material-symbols-outlined text-[2rem]" aria-hidden="true">
            explore_off
          </span>
        </div>

        <p className="font-mono text-display-sm font-bold text-primary tracking-tight">
          404
        </p>

        <h1 className="font-headline text-headline-lg text-on-surface mt-2">
          पेज नहीं मिला
        </h1>
        <p className="font-headline text-headline-sm text-on-surface-variant mt-1">
          Page not found
        </p>

        <div className="mt-4 space-y-2 text-body-md text-on-surface-variant">
          <p>
            आप जिस पेज को खोज रहे हैं वह उपलब्ध नहीं है या उसका पता बदल गया है।
          </p>
          <p className="text-body-sm">
            The page you are looking for does not exist or may have been moved.
          </p>
        </div>

        <div className="mt-7 flex flex-col items-center gap-3">
          <Link
            href="/"
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 text-label-lg text-on-primary shadow-sm transition-colors hover:bg-primary-container focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          >
            <span className="material-symbols-outlined text-[1.25rem]" aria-hidden="true">
              home
            </span>
            <span>होम पेज पर जाएँ / Back to Home</span>
          </Link>

          <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
            <Link
              href="/?mode=kisan"
              className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant bg-surface-container-low px-4 py-2 text-label-md text-on-surface transition-colors hover:bg-surface-container-high focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              <span className="material-symbols-outlined text-[1.125rem]" aria-hidden="true">
                agriculture
              </span>
              <span>किसान मोड / Kisan</span>
            </Link>

            <Link
              href="/?mode=explorer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-outline-variant bg-surface-container-low px-4 py-2 text-label-md text-on-surface transition-colors hover:bg-surface-container-high focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
            >
              <span className="material-symbols-outlined text-[1.125rem]" aria-hidden="true">
                travel_explore
              </span>
              <span>एक्सप्लोरर / Explorer</span>
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
