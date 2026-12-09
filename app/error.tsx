'use client';
import { useEffect } from 'react';

/** Any uncaught error in a page. The account is stored on the server, so nothing is lost by reloading. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="mx-auto grid min-h-dvh max-w-md place-items-center px-6 text-center">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Something went wrong</h1>
        <p className="mt-2 text-base text-muted-foreground">Your paper account is stored safely on the server. Nothing was lost. Try again, and if it keeps happening, come back in a minute.</p>
        <button onClick={reset} className="mt-6 inline-flex h-10 items-center rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-transform active:scale-[0.98]">Try again</button>
      </div>
    </main>
  );
}
