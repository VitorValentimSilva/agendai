import { Injectable, Logger } from '@nestjs/common';
import { env } from '../common/env.js';
import { randomBytes } from 'node:crypto';

export interface PixCharge {
  providerPaymentId: string;
  qrCode: string;
  qrCodeBase64: string | null;
  ticketUrl: string | null;
}

export interface CreatePixInput {
  accessToken: string;
  amountCents: number;
  payerEmail: string;
  payerFirstName: string;
  externalReference: string;
  /** Pix validity on Mercado Pago (minimum 30 min, required by the API). */
  expirationMinutes: number;
  idempotencyKey: string;
}

/**
 * Order status (Orders API): created, action_required, processing, processed, canceled, failed,
 * refunded, charged_back. status_detail has the detail (e.g. waiting_transfer, accredited, expired).
 */
export interface OrderStatus {
  status: string;
  statusDetail: string | null;
  externalReference: string | null;
}

/** /oauth/token response (authorization code or refresh). */
export interface MercadoPagoOAuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
  userId: string | null;
}

const money = (cents: number) => (cents / 100).toFixed(2);

/**
 * Minimal client of the Mercado Pago Orders API (Checkout Transparente) for Pix.
 * The Payments API (/v1/payments) is being deprecated; the webhook is set up in the dashboard
 * ("Order" event) and notifications arrive with type=order.
 */
@Injectable()
export class MercadoPagoClient {
  private readonly logger = new Logger(MercadoPagoClient.name);
  private readonly base = 'https://api.mercadopago.com';

  async createPix(input: CreatePixInput): Promise<PixCharge> {
    const minutes = Math.min(Math.max(Math.ceil(input.expirationMinutes), 30), 30 * 24 * 60);
    const res = await fetch(`${this.base}/v1/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        'Content-Type': 'application/json',
        'X-Idempotency-Key': input.idempotencyKey,
      },
      body: JSON.stringify({
        type: 'online',
        processing_mode: 'automatic',
        total_amount: money(input.amountCents),
        external_reference: input.externalReference,
        payer: { email: input.payerEmail, first_name: input.payerFirstName },
        transactions: {
          payments: [
            {
              amount: money(input.amountCents),
              payment_method: { id: 'pix', type: 'bank_transfer' },
              expiration_time: `PT${minutes}M`,
            },
          ],
        },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
      errors?: Array<{ message?: string }>;
      transactions?: { payments?: Array<{ payment_method?: { qr_code?: string; qr_code_base64?: string; ticket_url?: string } }> };
    };
    const pm = data.transactions?.payments?.[0]?.payment_method;
    if (!res.ok || !data.id || !pm?.qr_code) {
      const reason = data.errors?.[0]?.message ?? data.message ?? `HTTP ${res.status}`;
      this.logger.warn(`Mercado Pago recusou a order Pix: ${reason}`);
      throw new Error(`Mercado Pago: ${reason}`);
    }
    return {
      providerPaymentId: data.id,
      qrCode: pm.qr_code,
      qrCodeBase64: pm.qr_code_base64 ?? null,
      ticketUrl: pm.ticket_url ?? null,
    };
  }

  async getStatus(accessToken: string, orderId: string): Promise<OrderStatus> {
    const res = await fetch(`${this.base}/v1/orders/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      status?: string;
      status_detail?: string;
      external_reference?: string;
      message?: string;
    };
    if (!res.ok || !data.status) throw new Error(`Mercado Pago: ${data.message ?? `HTTP ${res.status}`}`);
    return { status: data.status, statusDetail: data.status_detail ?? null, externalReference: data.external_reference ?? null };
  }

  // * ---------- OAuth (business accounts connected to the platform application) ----------

  get oauthRedirectUri(): string {
    return `${env.publicApiUrl}/integrations/mercadopago/callback`;
  }

  /** URL where the business owner logs in to Mercado Pago and authorizes the platform. */
  oauthUrl(state: string): string {
    const params = new URLSearchParams({
      client_id: env.mpClientId,
      response_type: 'code',
      platform_id: 'mp',
      state,
      redirect_uri: this.oauthRedirectUri,
    });
    return `https://auth.mercadopago.com/authorization?${params.toString()}`;
  }

  exchangeCode(code: string): Promise<MercadoPagoOAuthTokens> {
    return this.tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: this.oauthRedirectUri });
  }

  /** Renews access (Mercado Pago returns a new access_token AND a new refresh_token). */
  refreshToken(refreshToken: string): Promise<MercadoPagoOAuthTokens> {
    return this.tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken });
  }

  private async tokenRequest(params: Record<string, string>): Promise<MercadoPagoOAuthTokens> {
    const res = await fetch(`${this.base}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: env.mpClientId, client_secret: env.mpClientSecret, ...params }),
      signal: AbortSignal.timeout(15_000),
    });
    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      user_id?: number | string;
      message?: string;
      error?: string;
    };
    if (!res.ok || !data.access_token || !data.refresh_token) {
      throw new Error(`Mercado Pago (OAuth): ${data.message ?? data.error ?? `HTTP ${res.status}`}`);
    }
    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: new Date(Date.now() + (data.expires_in ?? 180 * 24 * 3600) * 1000),
      userId: data.user_id != null ? String(data.user_id) : null,
    };
  }

  /** Full refund (POST /v1/orders/{id}/refund with an empty body). */
  async refund(accessToken: string, orderId: string, idempotencyKey: string): Promise<void> {
    await this.postAction(accessToken, orderId, 'refund', idempotencyKey);
  }

  /** Cancels an order that is not paid yet (status created/action_required). */
  async cancel(accessToken: string, orderId: string, idempotencyKey: string): Promise<void> {
    await this.postAction(accessToken, orderId, 'cancel', idempotencyKey);
  }

  private async postAction(accessToken: string, orderId: string, action: 'refund' | 'cancel', idempotencyKey: string): Promise<void> {
    const res = await fetch(`${this.base}/v1/orders/${encodeURIComponent(orderId)}/${action}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'X-Idempotency-Key': idempotencyKey },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { message?: string; errors?: Array<{ message?: string }> };
      throw new Error(`Mercado Pago (${action === 'refund' ? 'estorno' : 'cancelamento'}): ${data.errors?.[0]?.message ?? data.message ?? `HTTP ${res.status}`}`);
    }
  }

  /** Fake charge for simulated mode (the site draws the QR code from the text). */
  simulatedPix(amountCents: number, reference: string): PixCharge {
    const id = `sim_${randomBytes(6).toString('hex')}`;
    const value = (amountCents / 100).toFixed(2);
    return {
      providerPaymentId: id,
      qrCode: `00020126580014br.gov.bcb.pix0136agendai-demo-${reference.slice(0, 8)}5204000053039865406${value}5802BR5913AGENDAI DEMO6009CAMPINAS62070503***6304SIMU`,
      qrCodeBase64: null,
      ticketUrl: null,
    };
  }
}
