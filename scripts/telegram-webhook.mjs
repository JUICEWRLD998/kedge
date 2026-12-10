/**
 * One-command Telegram webhook & slash-command registration for Kedge Sentinel.
 * Run after adding TELEGRAM_BOT_TOKEN (and optional TELEGRAM_WEBHOOK_SECRET) to .env.local:
 *   node --env-file=.env.local scripts/telegram-webhook.mjs
 */
const token = process.env.TELEGRAM_BOT_TOKEN;
const baseUrl = (process.env.KEDGE_URL || 'https://kedge-phi.vercel.app').replace(/\/$/, '');
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

if (!token) {
  console.error('Missing TELEGRAM_BOT_TOKEN in environment.');
  process.exit(1);
}

const api = async (method, body) => {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await res.json();
  if (!res.ok || !j.ok) throw new Error(`${method} failed: ${JSON.stringify(j)}`);
  return j.result;
};

const me = await api('getMe', {});
console.log(`Bot verified: @${me.username} (${me.first_name})`);

const webhookUrl = `${baseUrl}/api/telegram/webhook`;
await api('setWebhook', {
  url: webhookUrl,
  ...(secret ? { secret_token: secret } : {}),
  allowed_updates: ['message'],
});
console.log(`Webhook registered: ${webhookUrl}`);

await api('setMyCommands', {
  commands: [
    { command: 'price', description: 'Live anchored price, pool drift & LTV (e.g. /price NVDAX)' },
    { command: 'pool', description: 'Live two-sided Earn Pool TVL, utilization & APY' },
    { command: 'status', description: 'Your linked Kedge loans, LTV & sale lines' },
    { command: 'wallet', description: 'Read-only Solana SPYX balance & borrow power' },
    { command: 'ask', description: 'Ask Kedge (grounded, read-only AI)' },
    { command: 'help', description: 'Show all Kedge Sentinel commands' },
  ],
});
console.log('Slash commands registered.');
console.log(`\nAdd to .env.local and Vercel:\n  TELEGRAM_BOT_USERNAME=${me.username}`);
