import type { Metadata } from 'next';
import { Statements } from '@/components/app/Statements';
export const metadata: Metadata = { title: 'Statements' };
export default function Page() { return <Statements />; }
