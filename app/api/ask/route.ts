import { ask, type Msg } from '@/lib/ai/ask';
import { allowAsk } from '@/lib/ai/limit';
import { accountIdFrom } from '@/lib/session/paper';
import { hashIp } from '@/lib/paper/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const ip = (req: Request) => (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';

/** POST { question, history? }: Ask Kedge. Read-only tools, answers checked against tool results, rate limited per account and network. Never opens a loan. */
export async function POST(req: Request) {
  const id = accountIdFrom(req);
  if (!id) return Response.json({ ok: false, message: 'Open a paper account first.' }, { status: 401 });
  let b: any; try { b = await req.json(); } catch { return Response.json({ ok: false, message: 'Send JSON.' }, { status: 400 }); }
  const question = typeof b?.question === 'string' ? b.question.trim() : '';
  if (!question) return Response.json({ ok: false, message: 'Ask a question.' }, { status: 400 });
  if (question.length > 400) return Response.json({ ok: false, message: 'Keep the question under 400 characters.' }, { status: 400 });
  const history: Msg[] = Array.isArray(b?.history)
    ? b.history.filter((m: any) => (m?.role === 'user' || m?.role === 'assistant') && typeof m?.content === 'string').slice(-6).map((m: any) => ({ role: m.role, content: String(m.content).slice(0, 600) }))
    : [];
  try {
    if (!(await allowAsk(id, hashIp(ip(req))))) return Response.json({ ok: false, message: "That's the limit of questions for today. Everything else in Kedge still works." }, { status: 429 });
    const a = await ask({ question, history, ctx: { accountId: id } });
    return Response.json({ ok: true, answer: a.answer, draft: a.draft, tools: a.tools.map(t => t.name), facts: a.results, model: a.model });
  } catch {
    return Response.json({ ok: false, message: 'The assistant could not answer right now. Try again in a minute.' }, { status: 502 });
  }
}
