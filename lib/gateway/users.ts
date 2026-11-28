import { call, accountUrl } from './http';
import { getAuth } from './auth';
import { User } from './types';

/**
 * Create a user with a device signer key (compressed P-256, 66 hex chars). Re-sending is safe, and a 503 is retried by `call`.
 * If the user already has wallets the signer sent is not used, so compare keys on your side.
 */
export async function createUser(a: { externalRefId: string; signerPublicKey: string }) {
  const { orgId } = await getAuth();
  return call(User, {
    method: 'POST',
    url: accountUrl(`/organizations/${orgId}/users`),
    body: { external_ref_id: a.externalRefId, signer_public_key: a.signerPublicKey },
  });
}

export async function getUser(userId: string) {
  const { orgId } = await getAuth();
  return call(User, { method: 'GET', url: accountUrl(`/organizations/${orgId}/users/${userId}`) });
}

export const solanaAddress = (u: User) => u.wallets.find(w => w.chain_family === 'solana')?.address;
