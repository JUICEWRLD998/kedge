import Link from 'next/link';
import { NavLinks } from './NavLinks';
import { MarketPill } from './MarketPill';
import s from './Header.module.css';

/** The mark: a rounded tile with a K cut from two strokes. */
export function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg className={s.mark} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect width="24" height="24" rx="7" className={s.markTile} />
      <path d="M8.5 6.5v11M15.8 6.5 10.6 12l5.4 5.5" className={s.markGlyph} />
    </svg>
  );
}

export function Header() {
  return (
    <header className={s.header}>
      <div className={s.inner}>
        <div className={s.left}>
          <Link href="/" className={s.brand} aria-label="Kedge home">
            <Mark />
            <span className={s.word}>Kedge</span>
          </Link>
          <NavLinks />
        </div>
        <MarketPill />
      </div>
    </header>
  );
}
