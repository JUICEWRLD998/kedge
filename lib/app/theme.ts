'use client';
import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
const KEY = 'kedge-theme';

/** Runs before first paint (inlined in <head>): stored choice, else the OS preference. */
export const THEME_INIT = `try{var t=localStorage.getItem('${KEY}');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.classList.toggle('dark',t==='dark')}catch(e){document.documentElement.classList.add('dark')}`;

function subscribe(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => mo.disconnect();
}
const snap = (): Theme => (document.documentElement.classList.contains('dark') ? 'dark' : 'light');

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, snap, () => 'dark');
}

export function setTheme(t: Theme) {
  document.documentElement.classList.toggle('dark', t === 'dark');
  try { localStorage.setItem(KEY, t); } catch { /* private mode: the choice lasts for this visit */ }
}
