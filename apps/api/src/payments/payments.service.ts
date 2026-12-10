import { BadGatewayException, BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Business, Payment } from '@prisma/client';
import { PrismaService } from '../common/prisma.service.js';
import { env } from '../common/env.js';
import { decryptSecret, encryptSecret } from '../common/crypto.js';
import { AppointmentsService } from '../appointments/appointments.service.js';
import { appointmentInclude, type AppointmentWithRelations } from '../appointments/appointment.mapper.js';
import { MessagingService } from '../messaging/messaging.service.js';
import { firstName } from '../messaging/messages.js';
import { formatLongDateTime } from '../common/dates.js';
import { MercadoPagoClient } from './mercadopago.client.js';
import { amountToCharge } from './payment-rules.js';
import { DEMO_SLUG } from '../demo/demo-data.js';

export type PixProvider = 'MERCADO_PAGO' | 'SIMULATED';

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mp: MercadoPagoClient,
    private readonly appointments: AppointmentsService,
    private readonly messaging: MessagingService,
  ) {}

  /**
   * Access token to talk to Mercado Pago on behalf of the business: the connected account's (OAuth, renewed
   * automatically when close to expiring), the one pasted in the dashboard (manual) or the platform's (MP_ACCESS_TOKEN).
   * None → null (simulated mode).
   */
  async tokenFor(business: Business, now = new Date()): Promise<string | null> {
    if (business.mercadoPagoTokenEnc) {
      try {
        const current = decryptSecret(business.mercadoPagoTokenEnc);
        return (await this.refreshIfNeeded(business, now)) ?? current;
      } catch (error) {
        this.logger.error('Não foi possível decifrar o token do Mercado Pago do negócio', error as Error);
      }
    }
    return env.mpAccessToken || null;
  }

  /** Renews the OAuth token if less than 7 days are left (MP gives 180). Returns the new token, or null if not renewed. */
  private async refreshIfNeeded(business: Business, now: Date): Promise<string | null> {
    if (business.mercadoPagoConnectedVia !== 'OAUTH' || !business.mercadoPagoRefreshTokenEnc || !env.mpOAuthEnabled) return null;
    const expiresAt = business.mercadoPagoTokenExpiresAt?.getTime() ?? 0;
    if (expiresAt - now.getTime() > 7 * 24 * 3600 * 1000) return null;
    try {
      const tokens = await this.mp.refreshToken(decryptSecret(business.mercadoPagoRefreshTokenEnc));
      // ! Conditional: if two requests renew together, only the first one saves (the old refresh_token stops working)
      const saved = await this.prisma.business.updateMany({
        where: { id: business.id, mercadoPagoRefreshTokenEnc: business.mercadoPagoRefreshTokenEnc },
        data: {
          mercadoPagoTokenEnc: encryptSecret(tokens.accessToken),
          mercadoPagoRefreshTokenEnc: encryptSecret(tokens.refreshToken),
          mercadoPagoTokenExpiresAt: tokens.expiresAt,
        },
      });
      if (saved.count) return tokens.accessToken;
      const fresh = await this.prisma.business.findUnique({ where: { id: business.id }, select: { mercadoPagoTokenEnc: true } });
      return fresh?.mercadoPagoTokenEnc ? decryptSecret(fresh.mercadoPagoTokenEnc) : null;
    } catch (error) {
      this.logger.warn(`Não foi possível renovar o acesso do Mercado Pago do negócio ${business.id}: ${(error as Error).message}`);
      return null;
    }
  }

  /** Is there a credential (the business's or the platform's)? Does not decrypt or renew. */
  providerFor(business: Pick<Business, 'mercadoPagoTokenEnc'>): PixProvider {
    return business.mercadoPagoTokenEnc || env.mpAccessToken ? 'MERCADO_PAGO' : 'SIMULATED';
  }

  /**
   * Simulated Pix only works in the demo: in production, a real business without a Mercado Pago token
   * would let the customer "simulate" their own payment and confirm without paying.
   */
  canSimulate(business: Pick<Business, 'slug'>): boolean {
    return env.allowSimulations || business.slug === DEMO_SLUG;
  }

  /** Does the business charge Pix on online bookings? (requires a real provider outside the demo) */
  chargesPix(business: Business): boolean {
    if (business.paymentMode === 'NONE') return false;
    return this.providerFor(business) === 'MERCADO_PAGO' || this.canSimulate(business);
  }

  /** How much this online booking has to pay now (0 = nothing). */
  amountFor(business: Business, priceCents: number): number {
    return amountToCharge(priceCents, business.paymentMode, business.depositPercent);
  }

  /** Creates the Pix charge for an appointment just created as PENDING_PAYMENT. */
  async createForAppointment(a: AppointmentWithRelations, business: Business, amountCents: number): Promise<Payment> {
    const expiresAt = new Date(Date.now() + business.paymentExpiryMinutes * 60_000);
    const token = await this.tokenFor(business);
    try {
      const charge = token
        ? await this.mp.createPix({
            accessToken: token,
            amountCents,
            payerEmail: a.customer.email ?? business.email ?? 'pagador@agendai.app',
            payerFirstName: a.customer.name.split(' ')[0] ?? a.customer.name,
            externalReference: a.id,
            expirationMinutes: business.paymentExpiryMinutes,
            idempotencyKey: a.id,
          })
        : this.mp.simulatedPix(amountCents, a.id);
      return await this.prisma.payment.create({
        data: {
          appointmentId: a.id,
          provider: token ? 'MERCADO_PAGO' : 'SIMULATED',
          providerPaymentId: charge.providerPaymentId,
          amountCents,
          qrCode: charge.qrCode,
          qrCodeBase64: charge.qrCodeBase64,
          ticketUrl: charge.ticketUrl,
          expiresAt,
        },
      });
    } catch (error) {
      // ? Without a charge the slot cannot be held: free it and report it.
      await this.appointments.cancel(a.id, new Date(), ['PENDING_PAYMENT']);
      this.logger.error('Falha ao gerar o Pix', error as Error);
      throw new BadGatewayException('Não foi possível gerar o Pix agora. Tente novamente em instantes.');
    }
  }

  /**
   * Cancels appointments whose Pix expired (frees the slot and notifies the waitlist).
   * Every step is conditional: if the payment is confirmed midway, it wins.
   */
  async expireStale(now = new Date()): Promise<number> {
    const stale = await this.prisma.payment.findMany({
      where: { status: 'PENDING', expiresAt: { lt: now }, appointment: { status: 'PENDING_PAYMENT' } },
      select: { id: true, appointmentId: true },
      take: 100,
    });
    let expired = 0;
    for (const p of stale) {
      const claimed = await this.prisma.payment.updateMany({ where: { id: p.id, status: 'PENDING' }, data: { status: 'EXPIRED' } });
      if (!claimed.count) continue; // ? another process (webhook/parallel expiration) got there first
      await this.cancelAtProvider(p.id);
      await this.appointments.cancel(p.appointmentId, now, ['PENDING_PAYMENT']);
      expired++;
    }
    return expired;
  }

  /** Payment confirmed: marks it as paid and confirms the appointment (idempotent and race-free). */
  async markPaid(payment: Payment, now = new Date()): Promise<void> {
    // ! Marks it as paid, remembering the previous status (EXPIRED decides whether it can be reactivated). If expiration
    // ! changes the status between the read and the write, try again — a payment can never be lost.
    let current: { status: Payment['status'] } | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      current = await this.prisma.payment.findUnique({ where: { id: payment.id }, select: { status: true } });
      if (!current || current.status === 'PAID' || current.status === 'REFUNDED') return; // * repeated notification
      const claimed = await this.prisma.payment.updateMany({
        where: { id: payment.id, status: current.status },
        data: { status: 'PAID', paidAt: now },
      });
      if (claimed.count) break;
      current = null;
    }
    if (!current) {
      this.logger.error(`Não foi possível registrar o pagamento ${payment.id} (status mudando sem parar).`);
      return;
    }
    const confirmed = await this.appointments.confirm(payment.appointmentId, 'PIX', ['PENDING_PAYMENT']);
    if (confirmed) return;
    const appointment = await this.prisma.appointment.findUniqueOrThrow({ where: { id: payment.appointmentId } });
    if (appointment.status !== 'CANCELED') return;
    // * Paid after the appointment was cancelled. If it was the Pix expiration and the slot is still free,
    // * reactivate it; if the customer gave up, the time has passed or someone took the slot, refund the money.
    const canReactivate = current.status === 'EXPIRED' && appointment.startsAt > now;
    if (canReactivate && (await this.appointments.reactivate(appointment.id, 'PIX'))) {
      await this.notifyLatePayment(payment.appointmentId, 'reactivated');
      return;
    }
    await this.refund(payment.id);
  }

  /**
   * Refunds a paid Pix (in full). Simulated: only marks it as refunded.
   * If Mercado Pago refuses, it stays PAID and the case shows up in the dashboard as "Pix a estornar".
   */
  async refund(paymentId: string): Promise<boolean> {
    const payment = await this.prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { appointment: { include: { business: true } } },
    });
    if (payment.status !== 'PAID') return false;
    if (payment.provider === 'MERCADO_PAGO') {
      const token = await this.tokenFor(payment.appointment.business);
      try {
        if (!token || !payment.providerPaymentId) throw new Error('sem access token ou id do pagamento');
        await this.mp.refund(token, payment.providerPaymentId, `refund-${payment.id}`);
      } catch (error) {
        this.logger.error(`Estorno do Pix ${payment.id} falhou — fica pendente no painel`, error as Error);
        return false;
      }
    }
    const done = await this.prisma.payment.updateMany({ where: { id: payment.id, status: 'PAID' }, data: { status: 'REFUNDED' } });
    if (done.count) await this.notifyLatePayment(payment.appointmentId, 'refunded');
    return done.count > 0;
  }

  /** Tells the customer on WhatsApp what happened to the Pix paid after the deadline. */
  private async notifyLatePayment(appointmentId: string, outcome: 'reactivated' | 'refunded'): Promise<void> {
    try {
      const a = await this.prisma.appointment.findUniqueOrThrow({ where: { id: appointmentId }, include: { ...appointmentInclude, business: true } });
      const when = `${formatLongDateTime(a.startsAt, a.business.timezone)}`;
      const text =
        outcome === 'reactivated'
          ? `Olá, ${firstName(a.customer.name)}! Recebemos seu Pix e seu horário de ${a.service.name} em ${a.business.name} está confirmado: ${when}.`
          : `Olá, ${firstName(a.customer.name)}! Seu Pix para ${a.service.name} em ${a.business.name} chegou depois do prazo e o horário não estava mais disponível. Já devolvemos o valor pelo Mercado Pago. Quando quiser, é só agendar de novo: ${env.webOrigin}`;
      await this.messaging.send({ businessId: a.businessId, appointmentId: a.id, customerId: a.customerId, phone: a.customer.whatsapp, kind: 'payment', text });
    } catch (error) {
      this.logger.warn(`Não foi possível avisar o cliente sobre o Pix: ${(error as Error).message}`);
    }
  }

  /**
   * Mercado Pago notification (Orders API, type=order): we never trust the body — we fetch
   * the order from the API with the token of the business that owns the charge.
   */
  async handleNotification(orderId: string): Promise<'paid' | 'canceled' | 'ignored'> {
    const payment = await this.prisma.payment.findUnique({
      where: { providerPaymentId: orderId },
      include: { appointment: { include: { business: true } } },
    });
    if (!payment || payment.provider !== 'MERCADO_PAGO') return 'ignored';
    const token = await this.tokenFor(payment.appointment.business);
    if (!token) return 'ignored';
    const { status, externalReference } = await this.mp.getStatus(token, orderId);
    if (externalReference && externalReference !== payment.appointmentId) return 'ignored';
    if (status === 'processed') {
      await this.markPaid(payment);
      return 'paid';
    }
    // * canceled (cancelled/expired) or failed (declined/expired)
    if ((status === 'canceled' || status === 'failed') && payment.status === 'PENDING') {
      const claimed = await this.prisma.payment.updateMany({ where: { id: payment.id, status: 'PENDING' }, data: { status: 'CANCELED' } });
      if (claimed.count) await this.appointments.cancel(payment.appointmentId, new Date(), ['PENDING_PAYMENT']);
      return 'canceled';
    }
    return 'ignored';
  }

  /** Demo: "pay" a simulated Pix from the customer's link. */
  async simulatePayment(manageToken: string): Promise<void> {
    const payment = await this.prisma.payment.findFirst({ where: { appointment: { manageToken } }, include: { appointment: { include: { business: true } } } });
    if (!payment) throw new NotFoundException('Este agendamento não tem Pix pendente.');
    if (payment.provider !== 'SIMULATED' || !this.canSimulate(payment.appointment.business)) throw new BadRequestException('Só é possível simular pagamentos do modo de demonstração.');
    if (payment.status !== 'PENDING') throw new BadRequestException('Este Pix não está mais pendente.');
    await this.markPaid(payment);
  }

  /** Cancels the pending charge when the appointment is cancelled (and the order on Mercado Pago). */
  async cancelPendingFor(appointmentId: string): Promise<void> {
    const pending = await this.prisma.payment.findMany({ where: { appointmentId, status: 'PENDING' }, select: { id: true } });
    for (const p of pending) {
      const claimed = await this.prisma.payment.updateMany({ where: { id: p.id, status: 'PENDING' }, data: { status: 'CANCELED' } });
      if (claimed.count) await this.cancelAtProvider(p.id);
    }
  }

  /**
   * Cancels the order on Mercado Pago so the QR code stops accepting payment (MP's Pix lasts at
   * least 30 min, sometimes longer than the hold). Best effort: if it fails, a late payment
   * is still handled by markPaid (reactivates or refunds).
   */
  private async cancelAtProvider(paymentId: string): Promise<void> {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId }, include: { appointment: { include: { business: true } } } });
    if (!payment || payment.provider !== 'MERCADO_PAGO' || !payment.providerPaymentId) return;
    const token = await this.tokenFor(payment.appointment.business);
    if (!token) return;
    try {
      await this.mp.cancel(token, payment.providerPaymentId, `cancel-${payment.id}`);
    } catch (error) {
      this.logger.warn(`Não foi possível cancelar a order ${payment.providerPaymentId} no Mercado Pago: ${(error as Error).message}`);
    }
  }
}
