import { Borrow } from '@/components/borrow/Borrow';
import { homeData } from '@/lib/home/data';

export const dynamic = 'force-dynamic';

export default async function Home() {
  return <Borrow data={await homeData()} />;
}
