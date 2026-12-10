import { createHmac } from 'node:crypto';
import { safeEqual } from '../common/crypto.js';

export type PaymentMode = 'NONE' | 'DEPOSIT' | 'FULL';

/** Amount to charge via Pix (cents). 0 = no charge. The deposit is rounded up. */
export function amountToCharge(priceCents: number, mode: PaymentMode, depositPercent: number): number {
  if (mode === 'NONE' || priceCents <= 0) return 0;
  if (mode === 'FULL') return priceCents;
  const pct = Math.min(100, Math.max(1, depositPercent));
  return Math.max(1, Math.ceil((priceCents * pct) / 100));
}

/**
 * Validates the x-signature header of Mercado Pago notifications:
 * "ts=<timestamp>,v1=<hmac>", with an HMAC-SHA256 of the manifest
 * "id:<data.id>;request-id:<x-request-id>;ts:<ts>;" using the secret key.
 */
export function validMercadoPagoSignature(args: {
  signature: string | undefined;
  requestId: string | undefined;
  dataId: string | undefined;
  secret: string;
  now?: Date;
  toleranceSeconds?: number;
}): boolean {
  if (!args.signature || !args.dataId) return false;
  const parts = Object.fromEntries(
    args.signature.split(',').map((p) => {
      const [k, ...v] = p.trim().split('=');
      return [k, v.join('=')];
    }),
  ) as Record<string, string>;
  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1) return false;
  // ! Rejects old notifications (replay). Mercado Pago's ts is in milliseconds.
  const tolerance = args.toleranceSeconds ?? 15 * 60;
  const tsMs = ts.length > 11 ? Number(ts) : Number(ts) * 1000;
  if (!Number.isFinite(tsMs) || Math.abs((args.now ?? new Date()).getTime() - tsMs) > tolerance * 1000) return false;

  // ? The docs ask for the alphanumeric data.id in lowercase; order ids (ORD01...) are also
  // ? accepted as received, so we do not depend on how Mercado Pago built the signature.
  const candidates = /^[a-z0-9]+$/i.test(args.dataId) ? [...new Set([args.dataId.toLowerCase(), args.dataId])] : [args.dataId];
  return candidates.some((id) => {
    let manifest = `id:${id};`;
    if (args.requestId) manifest += `request-id:${args.requestId};`;
    manifest += `ts:${ts};`;
    return safeEqual(v1, createHmac('sha256', args.secret).update(manifest).digest('hex'));
  });
}
