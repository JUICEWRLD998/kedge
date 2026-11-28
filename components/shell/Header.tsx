import Link from 'next/link';
import { NavLinks } from './NavLinks';
import s from './Header.module.css';

/** The wordmark's glyph is three draft marks with the water at the lowest one: the product's gauge, at 20 px. */
function Mark() {
  return (
    <svg className={s.mark} viewBox="0 0 20 20" aria-hidden="true">
      <rect x="3" y="3" width="9" height="2.6" rx="1.3" fill="currentColor" />
      <rect x="3" y="8.7" width="6" height="2.6" rx="1.3" fill="currentColor" />
      <rect x="3" y="14.4" width="14" height="2.6" rx="1.3" className={s.markWater} />
    </svg>
  );
}

export function Header() {
  return (
    <header className={s.header}>
      <div className={s.inner}>
        <Link href="/" className={s.brand} aria-label="Kedge, borrow">
          <Mark />
          <span className={s.word}>kedge</span>
        </Link>
        <NavLinks />
      </div>
    </header>
  );
}
