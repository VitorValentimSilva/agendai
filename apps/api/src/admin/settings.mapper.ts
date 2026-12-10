import type { Business } from '@prisma/client';
import type { BusinessSettingsDto } from './admin.dto.js';

/** Never returns Mercado Pago tokens (not even encrypted) — only whether they exist and how they were connected. */
export function toSettings(b: Business): BusinessSettingsDto {
  const {
    createdAt: _c,
    updatedAt: _u,
    mercadoPagoTokenEnc,
    mercadoPagoRefreshTokenEnc: _r,
    mercadoPagoTokenExpiresAt,
    mercadoPagoUserId,
    mercadoPagoConnectedVia,
    ...rest
  } = b;
  return {
    ...rest,
    hasMercadoPagoToken: Boolean(mercadoPagoTokenEnc),
    mercadoPago: {
      connected: Boolean(mercadoPagoTokenEnc),
      via: mercadoPagoTokenEnc ? (mercadoPagoConnectedVia === 'OAUTH' ? 'OAUTH' : 'MANUAL') : null,
      userId: mercadoPagoUserId,
      expiresAt: mercadoPagoTokenExpiresAt?.toISOString() ?? null,
    },
  };
}
