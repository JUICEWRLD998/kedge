import type { Metadata } from 'next';
import { Wallet } from '@/components/app/Wallet';
export const metadata: Metadata = { title: 'Wallet' };
export default function Page() { return <Wallet />; }
