'use client';
import type { ReactNode } from 'react';
import { MotionConfig } from 'motion/react';
import { Toaster } from '@/components/ds/sonner';
import { PaperProvider } from './store';

export function Providers({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <PaperProvider>{children}</PaperProvider>
      <Toaster position="top-center" />
    </MotionConfig>
  );
}
