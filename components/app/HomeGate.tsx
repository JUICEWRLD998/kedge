'use client';
import { usePaper } from './store';
import { Onboarding } from './Onboarding';
import { Home } from './Home';
import { Notice } from './ui';

export function HomeGate() {
  const { status } = usePaper();
  if (status === 'none') return <Onboarding />;
  if (status === 'error') return <Notice tone="bad">Kedge can&apos;t reach its server right now. Your account is safe; this page retries every 10 seconds.</Notice>;
  return <Home />;
}
