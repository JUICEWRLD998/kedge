'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import s from './Header.module.css';

const LINKS = [
  { href: '/', label: 'Borrow', match: (p: string) => p === '/' || p.startsWith('/loan') },
  { href: '/rules', label: 'Rules', match: (p: string) => p.startsWith('/rules') },
  { href: '/judges', label: 'For judges', match: (p: string) => p.startsWith('/judges') || p.startsWith('/run') },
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
