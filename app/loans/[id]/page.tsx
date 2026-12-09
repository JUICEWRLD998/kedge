import type { Metadata } from 'next';
import { LoanDetail } from '@/components/app/LoanDetail';
export const metadata: Metadata = { title: 'Loan' };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LoanDetail id={id} />;
}
