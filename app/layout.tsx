import { THEME_INIT } from '@/lib/app/theme';
import type { ReactNode } from 'react';
import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { Providers } from '@/components/app/Providers';
import { Shell } from '@/components/app/Shell';
import '@/styles/app.css';

const geist = Geist({ subsets: ['latin'], variable: '--font-geist', display: 'swap' });
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Kedge — Own US stocks, borrow cash without selling', template: '%s · Kedge' },
  description: 'Buy tokenized US stocks, gold, and T-bills with Anchored Price Protection, borrow USDC without selling, or earn yield funding loans on True Markets.',
};
export const viewport: Viewport = { themeColor: [{ media: '(prefers-color-scheme: dark)', color: '#0d0f12' }, { media: '(prefers-color-scheme: light)', color: '#fafafa' }], width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_INIT }} /></head>
      <body>
        <Providers><Shell>{children}</Shell></Providers>
      </body>
    </html>
  );
}
