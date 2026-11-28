import { call, gatewayUrl } from './http';
import { Assets, type Asset } from './types';

/** Listing ids go to orders and quotes. Market data is keyed on economic_asset_id instead (listing ids return 404 there). */
export const listAssets = async (q: { productType?: 'spot' | 'perp'; assetClass?: 'stock' | 'crypto' } = {}): Promise<Asset[]> => {
  const p = new URLSearchParams();
  if (q.productType) p.set('product_type', q.productType);
  if (q.assetClass) p.set('asset_class', q.assetClass); // asset_class=perp is a 400; use product_type
  const qs = p.toString();
  return (await call(Assets, { method: 'GET', url: gatewayUrl(`/assets${qs ? `?${qs}` : ''}`) })).data;
};

export const findBySymbol = (assets: Asset[], symbol: string, chain?: string) =>
  assets.find(a => a.symbol === symbol && (!chain || a.chain === chain));
