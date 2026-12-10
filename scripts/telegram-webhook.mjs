/**
 * One-command Telegram webhook, slash-command menu & bot profile setup for Kedge Sentinel.
 * Run: node --env-file=.env.local scripts/telegram-webhook.mjs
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
  allowed_updates: ['message', 'callback_query'],
});
console.log(`Webhook registered: ${webhookUrl} (message + callback_query)`);

await api('setMyCommands', {
  commands: [
    { command: 'menu', description: 'Open the interactive Kedge Sentinel dashboard' },
    { command: 'price', description: 'Live markets board or single ticker (e.g. /price NVDAX)' },
    { command: 'pool', description: 'Live two-sided Earn Pool TVL, utilization & APY' },
    { command: 'status', description: 'Your linked loans, LTV gauges & sale lines' },
    { command: 'wallet', description: 'Read-only Solana SPYX balance & borrow power' },
    { command: 'ask', description: 'Ask Kedge (grounded, read-only AI)' },
    { command: 'help', description: 'Show all Kedge Sentinel commands' },
  ],
});

await api('setMyShortDescription', {
  short_description: '24/7 non-custodial watchtower & live price terminal for Kedge on True Markets.',
});

await api('setMyDescription', {
  description:
    'Kedge Sentinel is the 24/7 non-custodial watchtower for Kedge.\n\n' +
    '• Live perp-anchored prices & weekend pool drift across 12 tokenized US stocks & gold\n' +
    '• Automatic 5-minute margin alerts before your loan hits its sale line\n' +
    '• Live two-sided Earn Pool TVL, utilization & saver APY\n' +
    '• Zero key custody — Sentinel never holds keys or executes trades in chat.',
});

console.log('Slash commands, short description, and profile description updated.');
