'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { House, ArrowDownToLine, Activity, BookOpen, Wallet, Settings, TrendingUp, PiggyBank, KeyRound, LogIn } from 'lucide-react';
import { cn } from '@/lib/utils';
import { usePaper } from './store';
import { MarketPill } from './MarketPill';
import { Assistant } from './Assistant';
import { Logo } from './Logo';

export const NAV = [
  { href: '/', label: 'Home', icon: House },
  { href: '/markets', label: 'Markets', icon: TrendingUp },
  { href: '/borrow', label: 'Borrow', icon: ArrowDownToLine },
  { href: '/earn', label: 'Earn', icon: PiggyBank },
] as const;

export const MORE = [
  { href: '/live', label: 'Live Wallet', icon: KeyRound },
  { href: '/activity', label: 'Activity', icon: Activity },
  { href: '/how', label: 'How it works', icon: BookOpen },
  { href: '/wallet', label: 'Check a wallet', icon: Wallet },
  { href: '/settings', label: 'Settings', icon: Settings },
] as const;

const MOBILE_NAV = [
  { href: '/', label: 'Home', icon: House },
  { href: '/markets', label: 'Markets', icon: TrendingUp },
  { href: '/borrow', label: 'Borrow', icon: ArrowDownToLine },
  { href: '/earn', label: 'Earn', icon: PiggyBank },
  { href: '/live', label: 'Live', icon: KeyRound },
] as const;

const active = (path: string, href: string) => (href === '/' ? path === '/' || path.startsWith('/loans') : path.startsWith(href));

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { status, data } = usePaper();
  const standalone = (status === 'none' && path === '/') || path === '/login';
  if (standalone) return <>{children}</>;
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="hidden lg:flex sticky top-0 h-dvh flex-col border-r bg-card/40 px-3 py-4">
        <Link href="/" className="flex items-center gap-2.5 px-2.5 pb-6 pt-1" aria-label="Kedge home"><Logo /></Link>
        <nav aria-label="Main" className="flex flex-col gap-0.5">
          {NAV.map(n => {
            const on = active(path, n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined}
                className={cn('group flex h-9 items-center gap-3 rounded-md px-2.5 text-base text-muted-foreground transition-colors hover:bg-subtle/60 hover:text-foreground',
                  on && 'bg-subtle text-foreground')}>
                <n.icon className={cn('size-4', on ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground')} strokeWidth={1.75} />
                {n.label}
              </Link>
            );
          })}
        </nav>
        <nav aria-label="More" className="mt-4 flex flex-col gap-0.5 border-t pt-4">
          {MORE.map(n => {
            const on = active(path, n.href);
            return (
              <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined}
                className={cn('group flex h-9 items-center gap-3 rounded-md px-2.5 text-base text-muted-foreground transition-colors hover:bg-subtle/60 hover:text-foreground', on && 'bg-subtle text-foreground')}>
                <n.icon className={cn('size-4', on ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground')} strokeWidth={1.75} />
                {n.label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto grid gap-2">
          <Link href="/login" className="flex h-9 items-center gap-2.5 rounded-md border bg-background px-3 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground">
            <LogIn className="size-3.5" />Sign in / Switch account
          </Link>
          <div className="rounded-lg border bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium"><span className="size-1.5 rounded-full bg-warn" aria-hidden />Paper sandbox</div>
              <Link href="/live" className="text-2xs font-medium text-primary hover:underline">Go live →</Link>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {data ? `Started with $${data.account.startUsd.toLocaleString('en-US')}. ` : ''}Test with paper funds, or trade real stocks on Live Wallet.
            </p>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Clean, breathable header: no bell (alerts live on @kedgesentinel_bot) and theme toggle lives in Settings */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/85 px-3.5 backdrop-blur-md supports-[backdrop-filter]:bg-background/70 sm:gap-3 sm:px-6">
          <Link href="/" className="shrink-0 lg:hidden" aria-label="Kedge home"><Logo compact /></Link>
          <p className="hidden text-sm text-muted-foreground lg:block">
            {path.startsWith('/loans')
              ? <><Link href="/" className="hover:text-foreground">Home</Link><span className="px-1.5 text-muted-foreground/50">/</span><span className="text-foreground">Loan</span></>
              : <span className="text-foreground">{[...NAV, ...MORE].find(n => active(path, n.href))?.label ?? 'Kedge'}</span>}
          </p>
          <div className="ml-auto flex items-center gap-2">
            <MarketPill />
            <Assistant />
            <Link href="/settings" aria-label="Settings" className="grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-subtle hover:text-foreground lg:hidden">
              <Settings className="size-4" />
            </Link>
          </div>
        </header>
        <main id="content" className="mx-auto w-full max-w-[1120px] flex-1 px-4 pb-28 pt-6 sm:px-6 lg:pb-12 lg:pt-8">{children}</main>
      </div>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
        {MOBILE_NAV.map(n => {
          const on = active(path, n.href);
          return (
            <Link key={n.href} href={n.href} aria-current={on ? 'page' : undefined}
              className={cn('flex h-16 flex-col items-center justify-center gap-1 text-2xs font-medium text-muted-foreground', on && 'text-foreground')}>
              <n.icon className={cn('size-5', on && 'text-primary')} strokeWidth={1.75} />
              {n.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
