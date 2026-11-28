import type { ReactNode } from 'react';
import type { Metadata, Viewport } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import { Header } from '@/components/shell/Header';
import { Footer } from '@/components/shell/Footer';
import { Providers } from '@/components/shell/Providers';
import '@/styles/globals.css';

// One family for the whole product, money included; the mono only for hashes and ids.
const geist = Geist({ subsets: ['latin'], variable: '--font-geist', display: 'swap' });
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono', display: 'swap' });

export const metadata: Metadata = {
  title: 'Kedge: borrow against your S&P 500 shares',
  description: 'Borrow dollars against tokenized S&P 500 shares in your True Markets wallet, without selling them.',
};
export const viewport: Viewport = { themeColor: '#14161a', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${geistMono.variable}`}>
      <body>
        <Providers>
          <a className="skip" href="#content">Skip to content</a>
          <Header />
          <div id="content" tabIndex={-1}>{children}</div>
          <Footer />
        </Providers>
      </body>
    </html>
  );
}
