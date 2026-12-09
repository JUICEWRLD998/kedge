import type { AnchorView } from './service';

/** The anchor as JSON (bigint prices as decimal strings of nano-USD). One shape for the API and the pages. */
export type AnchorJson =
  | ({ ok: true; method: string; priceNano: string; used: string[]; skipped: { name: string; why: string }[] } & Omit<AnchorView, 'anchor'>)
  | ({ ok: false; code: 'R1' | 'R2' | 'R11'; detail: string } & Omit<AnchorView, 'anchor'>);

export function anchorJson(view: AnchorView): AnchorJson {
  const { anchor, ...rest } = view;
  return anchor.ok
    ? { ok: true, method: anchor.method, priceNano: anchor.priceNano.toString(), used: anchor.used, skipped: anchor.skipped, ...rest }
    : { ok: false, code: anchor.code, detail: anchor.detail, ...rest };
}
