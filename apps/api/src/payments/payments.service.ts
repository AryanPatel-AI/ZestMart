import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { OrderStatus, PaymentStatus } from '@prisma/client';
import { createHmac, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class PaymentsService {
  private readonly gatewayUrl = (process.env.UPI_GATEWAY_URL || '').replace(/\/$/, '');
  private readonly apiKey = process.env.UPI_GATEWAY_API_KEY || '';
  private readonly apiSecret = process.env.UPI_GATEWAY_API_SECRET || '';
  private readonly webhookSecret = process.env.UPI_GATEWAY_WEBHOOK_SECRET || '';
  private readonly merchantUpiId = process.env.MERCHANT_UPI_ID || '7037458889@amazonpay';
  private readonly merchantName = process.env.MERCHANT_NAME || 'ZestMart';

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
    private readonly redis: RedisService,
  ) {}

  buildUpiIntent(orderNumber: string, amountPaise: number, note?: string) {
    const amountRupees = (amountPaise / 100).toFixed(2);
    const params = new URLSearchParams({
      pa: this.merchantUpiId,
      pn: this.merchantName,
      am: amountRupees,
      cu: 'INR',
      tr: orderNumber,
      tn: (note || `ZestMart Order ${orderNumber}`).slice(0, 50),
    });
    return `upi://pay?${params.toString()}`;
  }

  async createPaymentOrder(userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { payments: true, user: { select: { name: true, phone: true, email: true } } },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== OrderStatus.PENDING_PAYMENT) {
      throw new BadRequestException('Order is not awaiting payment');
    }

    const amountRupees = Number((order.totalPaise / 100).toFixed(2));
    const upiIntent = this.buildUpiIntent(order.orderNumber, order.totalPaise);

    // If self-hosted mynkdev-21/upi-gateway is configured, create a gateway order
    if (this.gatewayUrl && this.apiKey && this.apiSecret) {
      const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
      const resp = await fetch(`${this.gatewayUrl}/api/v1/orders`, {
        method: 'POST',
        headers: {
          'X-Api-Key': this.apiKey,
          'X-Api-Secret': this.apiSecret,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amountRupees,
          client_order_id: order.orderNumber,
          customer_name: order.user.name || undefined,
          customer_email: order.user.email || undefined,
          customer_mobile: order.user.phone,
          note: `Order ${order.orderNumber}`,
          redirect_url: `${appUrl}/orders/${order.id}/track`,
        }),
      });

      const payload: any = await resp.json();
      if (!resp.ok || !payload?.success) {
        throw new BadRequestException(payload?.message || 'UPI Gateway order creation failed');
      }

      const gatewayOrderId = payload.data.order_id;
      if (order.payments[0]) {
        await this.prisma.payment.update({
          where: { id: order.payments[0].id },
          data: {
            gateway: 'UPI_GATEWAY',
            gatewayOrderId,
            upiId: this.merchantUpiId,
          },
        });
      }

      return {
        mode: 'HOSTED_GATEWAY',
        orderId: order.id,
        orderNumber: order.orderNumber,
        gatewayOrderId,
        paymentUrl: payload.data.payment_url,
        upiIntent: payload.data.upi_intent || upiIntent,
        merchantUpiId: this.merchantUpiId,
        amountPaise: order.totalPaise,
        expiresAt: payload.data.expires_at,
      };
    }

    // Direct UPI Intent & QR mode linked to 7037458889@amazonpay
    if (order.payments[0]) {
      await this.prisma.payment.update({
        where: { id: order.payments[0].id },
        data: {
          gateway: 'UPI_GATEWAY',
          gatewayOrderId: order.orderNumber,
          upiId: this.merchantUpiId,
        },
      });
    }

    return {
      mode: 'DIRECT_UPI',
      orderId: order.id,
      orderNumber: order.orderNumber,
      upiIntent,
      merchantUpiId: this.merchantUpiId,
      merchantName: this.merchantName,
      amountPaise: order.totalPaise,
    };
  }

  async submitUtr(userId: string, orderId: string, utrNumber: string) {
    const cleanUtr = utrNumber.trim();
    if (!/^[A-Za-z0-9]{10,24}$/.test(cleanUtr)) {
      throw new BadRequestException('Enter a valid 10-24 character UPI UTR / reference number');
    }

    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { payments: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (order.status !== OrderStatus.PENDING_PAYMENT) {
      throw new BadRequestException('Order is not awaiting payment');
    }

    if (order.payments[0]) {
      await this.prisma.payment.update({
        where: { id: order.payments[0].id },
        data: { utrNumber: cleanUtr },
      });
    }

    return {
      submitted: true,
      utrNumber: cleanUtr,
      message: 'UTR submitted for verification. Payment will be confirmed once verified.',
    };
  }

  async verifyOrderStatusFromGateway(userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { payments: true },
    });
    if (!order) throw new NotFoundException('Order not found');

    if (order.status === OrderStatus.CONFIRMED) {
      return { verified: true, status: order.status };
    }

    if (!this.gatewayUrl || !this.apiKey || !this.apiSecret) {
      return {
        verified: false,
        status: order.status,
        message: 'Awaiting merchant UTR verification or UPI Gateway webhook',
      };
    }

    const lookupId = order.payments[0]?.gatewayOrderId || order.orderNumber;
    const resp = await fetch(`${this.gatewayUrl}/api/v1/orders/${lookupId}`, {
      headers: {
        'X-Api-Key': this.apiKey,
        'X-Api-Secret': this.apiSecret,
      },
    });
    const payload: any = await resp.json();
    if (resp.ok && payload?.data?.status === 'paid') {
      await this.markOrderPaid(order.id, payload.data.utr || payload.data.order_id, payload);
      return { verified: true, status: OrderStatus.CONFIRMED };
    }

    return { verified: false, status: order.status, gatewayStatus: payload?.data?.status };
  }

  async adminVerifyPayment(actorId: string, orderId: string, utrNumber?: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { payments: true },
    });
    if (!order) throw new NotFoundException('Order not found');

    return this.markOrderPaid(order.id, utrNumber || order.payments[0]?.utrNumber || 'ADMIN_VERIFIED', {
      verifiedBy: actorId,
    });
  }

  /**
   * Verifies timestamped HMAC-SHA256 webhook signature from mynkdev-21/upi-gateway:
   * X-Signature: t=<unix-seconds>,v1=<hex-hmac>
   * Rejects timestamps outside a 5-minute (300s) window and deduplicates by event_id.
   */
  async handleWebhook(rawBody: string, signatureHeader: string) {
    if (!this.webhookSecret) {
      throw new BadRequestException('UPI_GATEWAY_WEBHOOK_SECRET is not configured');
    }

    const match = /^t=(\d+),v1=([a-f0-9]{64})$/.exec(signatureHeader.trim());
    if (!match) {
      throw new UnauthorizedException('Malformed X-Signature header');
    }

    const timestamp = Number(match[1]);
    const signatureHex = match[2];
    const nowSeconds = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSeconds - timestamp) > 300) {
      throw new UnauthorizedException('Webhook timestamp outside 5-minute window');
    }

    const expectedHex = createHmac('sha256', this.webhookSecret)
      .update(`${match[1]}.${rawBody}`)
      .digest('hex');

    const a = Buffer.from(expectedHex, 'hex');
    const b = Buffer.from(signatureHex, 'hex');
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    const event = JSON.parse(rawBody);
    const eventId = event.event_id || event.id;
    if (eventId) {
      const dedup = await this.redis.client.set(`upi_webhook:${eventId}`, '1', 'EX', 86400, 'NX');
      if (!dedup) {
        return { received: true, duplicate: true };
      }
    }

    const clientOrderId = event.data?.client_order_id || event.client_order_id;
    const gatewayOrderId = event.data?.order_id || event.order_id;
    const eventType = event.event;

    if (eventType === 'order.paid' && (clientOrderId || gatewayOrderId)) {
      const order = await this.prisma.order.findFirst({
        where: {
          OR: [
            clientOrderId ? { orderNumber: clientOrderId } : undefined,
            gatewayOrderId ? { payments: { some: { gatewayOrderId } } } : undefined,
          ].filter(Boolean) as any,
        },
      });

      if (order) {
        await this.markOrderPaid(
          order.id,
          event.data?.utr || gatewayOrderId || 'UPI_GATEWAY',
          event,
        );
      }
    }

    return { received: true };
  }

  private async markOrderPaid(orderId: string, utrOrRef: string, rawPayload: any) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { payments: true },
    });
    if (!order) throw new NotFoundException('Order not found');

    if (order.payments.some((p) => p.status === PaymentStatus.CAPTURED)) {
      return { verified: true, orderId: order.id, status: order.status };
    }

    await this.prisma.$transaction(async (tx) => {
      if (order.payments[0]) {
        await tx.payment.update({
          where: { id: order.payments[0].id },
          data: {
            gatewayPaymentId: utrOrRef,
            utrNumber: utrOrRef,
            status: PaymentStatus.CAPTURED,
            rawPayload,
          },
        });
      }
      if (order.status === OrderStatus.PENDING_PAYMENT) {
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: OrderStatus.CONFIRMED,
            statusHistory: {
              create: {
                status: OrderStatus.CONFIRMED,
                note: `UPI payment verified (Ref: ${utrOrRef})`,
              },
            },
          },
        });
      }
    });

    this.realtime.emitOrderEvent(order.id, 'order.confirmed', {
      orderId: order.id,
      status: OrderStatus.CONFIRMED,
    });

    return { verified: true, orderId: order.id, status: OrderStatus.CONFIRMED };
  }

  async getPayment(userId: string, id: string) {
    const payment = await this.prisma.payment.findFirst({
      where: { id, order: { userId } },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }

  async processRefund(actorId: string, orderId: string, reason: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');

    return this.prisma.$transaction(async (tx) => {
      const refund = await tx.refund.create({
        data: {
          orderId: order.id,
          amountPaise: order.totalPaise,
          reason,
          status: 'PROCESSED',
        },
      });
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: OrderStatus.REFUNDED,
          statusHistory: {
            create: { status: OrderStatus.REFUNDED, note: reason, actorId },
          },
        },
      });
      return refund;
    });
  }
}
