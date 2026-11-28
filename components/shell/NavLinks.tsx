'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import s from './Header.module.css';

// User tasks only. Judge pages and the recorded run are linked from the footer.
const LINKS = [
  { href: '/', label: 'Borrow', match: (p: string) => p === '/' || p.startsWith('/loan') },
  { href: '/rules', label: 'How it works', match: (p: string) => p.startsWith('/rules') },
];

export function NavLinks() {
  const path = usePathname() ?? '/';
  return (
    <nav className={s.nav} aria-label="Main">
      {LINKS.map(l => (
        <Link key={l.href} href={l.href} className={s.link} aria-current={l.match(path) ? 'page' : undefined}>{l.label}</Link>
      ))}
    </nav>
  );
}
