import type { ReactNode } from 'react';
import type { Metadata, Viewport } from 'next';
import { Archivo, IBM_Plex_Sans } from 'next/font/google';
import { Header } from '@/components/shell/Header';
import { Providers } from '@/components/shell/Providers';
import '@/styles/globals.css';

// Archivo carries the draft-mark numerals (condensed, heavy). IBM Plex Sans carries every sentence.
const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-archivo', display: 'swap' });
const plex = IBM_Plex_Sans({ subsets: ['latin'], weight: ['400', '500', '600'], variable: '--font-plex', display: 'swap' });

export const metadata: Metadata = {
  title: 'Kedge: keep the shares, get the cash',
  description: 'Borrow dollars against tokenized S&P 500 shares in your True Markets wallet, without selling them.',
};
export const viewport: Viewport = { themeColor: '#0a121b', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${archivo.variable} ${plex.variable}`}>
      <body>
        <Providers>
          <a className="skip" href="#content">Skip to content</a>
          <Header />
          <div id="content" tabIndex={-1}>{children}</div>
        </Providers>
      </body>
    </html>
  );
}
