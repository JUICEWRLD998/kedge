import { describe, it, expect } from 'vitest';
import { formatHelpReply, gaugeBar, handleTelegramCommand } from '@/lib/telegram/bot';

describe('Kedge Sentinel Telegram bot', () => {
  it('returns structured non-custodial help card with interactive keyboard rows', () => {
    const r = formatHelpReply();
    expect(r.text).toContain('KEDGE SENTINEL');
    expect(r.text).toContain('/menu');
    expect(r.text).toContain('/price NVDAX');
    expect(r.text).toContain('/pool');
    expect(r.text).toContain('Zero key custody');
    expect(r.rows?.flat().some(b => b.callback_data === 'markets')).toBe(true);
    expect(r.rows?.flat().some(b => b.callback_data === 'pool')).toBe(true);
  });

  it('renders clean 10-block monospace gauge bars', () => {
    expect(gaugeBar(0, 10_000)).toBe('░░░░░░░░░░');
    expect(gaugeBar(5_000, 10_000)).toBe('█████░░░░░');
    expect(gaugeBar(10_000, 10_000)).toBe('██████████');
  });

  it('rejects unsupported symbols cleanly on /price', async () => {
    const r = await handleTelegramCommand({ chatId: '123', text: '/price NOTAREALSTOCK' });
    expect(r.text).toContain('NOTAREALSTOCK');
    expect(r.text).toContain('SPYX');
  });

  it('validates Solana address format on /wallet without touching RPC', async () => {
    const r = await handleTelegramCommand({ chatId: '123', text: '/wallet bad-address' });
    expect(r.text).toContain('valid Solana address');
  });

  it('requires a question after /ask', async () => {
    const r = await handleTelegramCommand({ chatId: '123', text: '/ask' });
    expect(r.text).toContain('/ask');
  });
});
