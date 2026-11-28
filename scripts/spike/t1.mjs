import { writeFileSync } from 'node:fs';
import { token, users, sendTransfer, USDC } from './lib.mjs';
const tok = await token(); const u = users();
const to = u.book.wallets.find(w => w.chain_family === 'solana').address;
const r = await sendTransfer(tok, 'spike', USDC, '0.5', to);
writeFileSync(new URL('../../evidence/p0/t1.json', import.meta.url), JSON.stringify(r, null, 1));
