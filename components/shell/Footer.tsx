import { readdirSync } from 'node:fs';
import path from 'node:path';
import Link from 'next/link';
import { Mark } from './Header';
import s from './Footer.module.css';

const REPO = 'https://github.com/JUICEWRLD998/kedge';

function latestRun(): string | null {
  try {
    return readdirSync(path.join(process.cwd(), 'evidence')).filter(f => /^run-[a-z0-9-]+\.json$/.test(f)).sort().pop()?.replace(/\.json$/, '') ?? null;
  } catch { return null; }
}

/** Judge and reference pages live here, never in the product nav. */
export function Footer() {
  const run = latestRun();
  return (
    <footer className={s.footer}>
      <div className={s.inner}>
        <div className={s.brand}>
          <Mark size={20} />
          <span>Kedge</span>
          <span className={s.by}>Built on the True Markets Gateway</span>
        </div>
        <nav className={s.links} aria-label="Footer">
          <Link href="/rules">How it works</Link>
          <Link href="/judges">For judges</Link>
          {run ? <Link href={`/run/${run}`}>Recorded run</Link> : null}
          <a href={REPO} target="_blank" rel="noreferrer">Source code<span className="sr-only"> (opens in a new tab)</span></a>
        </nav>
        <p className={s.legal}>A hackathon build, not a licensed lender. Live loans run only on the builder&apos;s own wallet.</p>
      </div>
    </footer>
  );
}
