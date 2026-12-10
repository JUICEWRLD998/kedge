import { describe, it, expect } from 'vitest';
import { formatHelpReply, handleTelegramCommand } from '@/lib/telegram/bot';

describe('Kedge Sentinel Telegram bot', () => {
  it('returns clean non-custodial help text listing all read-only commands', () => {
    const r = formatHelpReply();
    expect(r.text).toContain('/price NVDAX');
    expect(r.text).toContain('/pool');
    expect(r.text).toContain('/wallet');
    expect(r.text).toContain('/status');
    expect(r.text).toContain('/ask');
    expect(r.text).toContain('Non-custodial');
    expect(r.buttons?.[0]?.text).toBe('Open Kedge');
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
