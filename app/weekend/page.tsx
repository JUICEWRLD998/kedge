import type { Metadata } from 'next';
import { WeekendPage } from '@/components/app/WhatIf';
export const metadata: Metadata = { title: 'Weekend' };
export default function Page() { return <WeekendPage />; }
