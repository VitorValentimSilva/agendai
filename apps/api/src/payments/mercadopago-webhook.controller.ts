import { Body, Controller, Headers, HttpCode, Post, Query, UnauthorizedException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { env } from '../common/env.js';
import { PaymentsService } from './payments.service.js';
import { validMercadoPagoSignature } from './payment-rules.js';

interface MercadoPagoNotification {
  type?: string;
  action?: string;
  data?: { id?: string | number };
}

@ApiExcludeController()
@Controller('webhooks/mercadopago')
export class MercadoPagoWebhookController {
  constructor(private readonly payments: PaymentsService) {}

  @Post()
  @HttpCode(200)
  async receive(
    @Body() body: MercadoPagoNotification,
    @Query('data.id') queryDataId?: string,
    @Query('type') queryType?: string,
    @Headers('x-signature') signature?: string,
    @Headers('x-request-id') requestId?: string,
  ) {
    const dataId = String(queryDataId ?? body?.data?.id ?? '');
    const type = queryType ?? body?.type;
    // ? With the key configured, the signature is mandatory. Without it we still go on, because
    // ? the status is always fetched from the Mercado Pago API (a forged notification changes nothing).
    if (env.mpWebhookSecret && !validMercadoPagoSignature({ signature, requestId, dataId, secret: env.mpWebhookSecret })) {
      throw new UnauthorizedException('Assinatura inválida.');
    }
    // * Orders API: "Order (Mercado Pago)" event notifications arrive with type=order
    if ((type !== 'order' && type !== 'orders') || !dataId) return { received: true, result: 'ignored' };
    const result = await this.payments.handleNotification(dataId);
    return { received: true, result };
  }
}
