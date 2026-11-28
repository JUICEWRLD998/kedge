import type { ReactNode } from 'react';

export const metadata = { title: 'Kedge: keep the shares, get the cash', description: 'A credit line for holders of tokenized US stocks.' };

// Minimal shell. The designed shell arrives with the UI phase (ui-studio).
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: '#0b1118', color: '#e6edf3', fontFamily: 'system-ui, sans-serif' }}>{children}</body>
    </html>
  );
}
