import { isOperator } from '@/lib/engine/auth';
import { tick } from '@/lib/engine/tick';
import { sweep } from '@/lib/paper/service';
import { dispatchRiskAlerts } from '@/lib/telegram/bot';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Run by GitHub Actions every 5 minutes and by the operator. Sweeps live & paper loans and dispatches Telegram risk alerts. */
export async function POST(req: Request) {
  if (!isOperator(req)) return Response.json({ error: 'Not allowed.' }, { status: 401 });
  const r = await tick();
  const paper = await sweep(null).catch(() => null);
  const telegram = await dispatchRiskAlerts().catch(() => null);
  const body = JSON.parse(
    JSON.stringify(
      {
        ...r,
        paper: paper ? { checked: paper.length, sold: paper.filter(x => x.action === 'sold').length } : null,
        telegram,
      },
      (_, v) => (typeof v === 'bigint' ? v.toString() : v),
    ),
  );
  return Response.json(body);
}
