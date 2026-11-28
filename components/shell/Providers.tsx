'use client';
import type { ReactNode } from 'react';
import { MotionConfig } from 'motion/react';

/** Reduced motion is honoured app-wide: Motion drops transform travel and keeps the end state. */
export function Providers({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
