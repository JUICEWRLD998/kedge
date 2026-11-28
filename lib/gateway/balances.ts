import { call, gatewayUrl } from './http';
import { Balances, type Balance } from './types';
import { parseUnits } from '@/lib/credit/money';

export const getBalances = async (userId: string): Promise<Balance[]> =>
  (await call(Balances, { method: 'GET', url: gatewayUrl('/balances'), onBehalfOf: userId })).data;

/** Available units of one symbol, exact. Zero when the wallet holds none. */
export function availableUnits(balances: Balance[], symbol: string, decimals: number): bigint {
  const b = balances.find(x => x.symbol === symbol);
  return b ? parseUnits(b.available, decimals) : 0n;
}
