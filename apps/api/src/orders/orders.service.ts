import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { canTransitionOrder, CANCELLABLE_STATUSES, OrderStatus as SharedOrderStatus } from '@zestmart/shared';
import { OrderStatus, PaymentMethod } from '@prisma/client';
import { CartService } from '../cart/cart.service';
import { LocationsService } from '../locations/locations.service';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cartService: CartService,
    private readonly locationsService: LocationsService,
    private readonly realtime: RealtimeGateway,
    private readonly redis: RedisService,
  ) {}

  async quote(userId: string, addressId: string, couponCode?: string) {
    const address = await this.prisma.address.findFirst({ where: { id: addressId, userId } });
    if (!address) throw new NotFoundException('Delivery address not found');

    const serviceability = await this.locationsService.validateServiceability({
      latitude: address.latitude,
      longitude: address.longitude,
      pincode: address.pincode,
    });
    if (!serviceability.serviceable || !serviceability.store) {
      throw new BadRequestException('Selected address is outside our delivery area');
    }

    if (couponCode !== undefined) {
      await this.cartService.applyCoupon(userId, couponCode || null, serviceability.store.id);
    }

    const cart = await this.cartService.getOrCreateCart(userId, serviceability.store.id);
    return {
      ...cart,
      estimatedMins: serviceability.estimatedMins,
      address,
    };
  }

  async createOrder(
    userId: string,
    body: {
      addressId: string;
      paymentMethod: 'UPI_GATEWAY' | 'COD';
      couponCode?: string;
      notes?: string;
      idempotencyKey: string;
    },
  ) {
    const existingOrder = await this.prisma.order.findUnique({
      where: { idempotencyKey: body.idempotencyKey },
      include: { items: true, payments: true, statusHistory: true },
    });
    if (existingOrder) return existingOrder;

    const address = await this.prisma.address.findFirst({ where: { id: body.addressId, userId } });
    if (!address) throw new NotFoundException('Delivery address not found');

    const serviceability = await this.locationsService.validateServiceability({
      latitude: address.latitude,
      longitude: address.longitude,
      pincode: address.pincode,
    });
    if (!serviceability.serviceable || !serviceability.store) {
      throw new BadRequestException('Selected address is not serviceable');
    }

    const storeId = serviceability.store.id;
    if (body.couponCode) {
      await this.cartService.applyCoupon(userId, body.couponCode, storeId);
    }
    const cartSummary = await this.cartService.getOrCreateCart(userId, storeId);

    if (cartSummary.items.length === 0) {
      throw new BadRequestException('Your cart is empty');
    }

    const initialStatus: OrderStatus =
      body.paymentMethod === 'COD' ? OrderStatus.CONFIRMED : OrderStatus.PENDING_PAYMENT;

    const order = await this.prisma.$transaction(async (tx) => {
      // Atomically reserve inventory for each cart item
      for (const item of cartSummary.items) {
        const inv = await tx.storeInventory.findFirst({
          where: {
            storeId,
            productId: item.productId,
            variantId: item.variantId ?? null,
          },
        });
        if (!inv) {
          throw new BadRequestException(`${item.name} is unavailable at this store`);
        }
        const freeStock = inv.availableQty - inv.reservedQty;
        if (freeStock < item.quantity) {
          throw new BadRequestException(`Insufficient stock for ${item.name}`);
        }
        await tx.storeInventory.update({
          where: { id: inv.id },
          data: {
            reservedQty: { increment: item.quantity },
            movements: {
              create: {
                delta: -item.quantity,
                reason: 'ORDER_RESERVATION',
                referenceId: body.idempotencyKey,
              },
            },
          },
        });
      }

      const orderNumber = `ZM-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

      const created = await tx.order.create({
        data: {
          orderNumber,
          userId,
          storeId,
          addressId: address.id,
          idempotencyKey: body.idempotencyKey,
          status: initialStatus,
          paymentMethod: body.paymentMethod as PaymentMethod,
          subtotalPaise: cartSummary.subtotalPaise,
          discountPaise: cartSummary.couponDiscountPaise,
          deliveryFeePaise: cartSummary.deliveryFeePaise,
          handlingFeePaise: cartSummary.handlingFeePaise,
          taxPaise: cartSummary.taxPaise,
          totalPaise: cartSummary.totalPaise,
          estimatedMins: serviceability.estimatedMins ?? 12,
          addressSnapshot: {
            label: address.label,
            recipientName: address.recipientName,
            phone: address.phone,
            houseNo: address.houseNo,
            building: address.building,
            street: address.street,
            landmark: address.landmark,
            locality: address.locality,
            city: address.city,
            pincode: address.pincode,
            latitude: address.latitude,
            longitude: address.longitude,
          },
          notes: body.notes,
          items: {
            create: cartSummary.items.map((item: any) => ({
              productId: item.productId,
              variantId: item.variantId,
              productName: item.name,
              brand: item.brand,
              unitLabel: item.unitLabel,
              imageUrl: item.imageUrl,
              quantity: item.quantity,
              mrpPaise: item.mrpPaise,
              unitPricePaise: item.unitPricePaise,
              lineTotalPaise: item.lineTotalPaise,
            })),
          },
          statusHistory: {
            create: {
              status: initialStatus,
              note:
                body.paymentMethod === 'COD'
                  ? 'Order confirmed (Cash on Delivery)'
                  : 'Order created, awaiting payment',
              actorId: userId,
            },
          },
          payments: {
            create: {
              gateway: body.paymentMethod,
              amountPaise: cartSummary.totalPaise,
              status: body.paymentMethod === 'COD' ? 'PENDING' : 'PENDING',
            },
          },
        },
        include: { items: true, payments: true, statusHistory: true },
      });

      // Clear user cart
      await tx.cartItem.deleteMany({ where: { cartId: cartSummary.id } });
      await tx.cart.update({ where: { id: cartSummary.id }, data: { couponId: null } });

      return created;
    });

    this.realtime.emitOrderEvent(order.id, 'order.created', {
      orderId: order.id,
      orderNumber: order.orderNumber,
      status: order.status,
      totalPaise: order.totalPaise,
    });
    await this.redis.notificationQueue.add('order-notification', {
      orderNumber: order.orderNumber,
      status: order.status,
    });

    return order;
  }

  listUserOrders(userId: string) {
    return this.prisma.order.findMany({
      where: { userId },
      include: {
        items: true,
        delivery: {
          include: {
            partner: { include: { user: { select: { name: true, phone: true } } } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getOrder(userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: {
        items: true,
        payments: true,
        refunds: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
        store: { select: { name: true, address: true, latitude: true, longitude: true } },
        delivery: {
          include: {
            partner: { include: { user: { select: { name: true, phone: true } } } },
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  async cancelOrder(userId: string, orderId: string, reason = 'Cancelled by customer') {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { items: true, payments: true },
    });
    if (!order) throw new NotFoundException('Order not found');

    if (!CANCELLABLE_STATUSES.includes(order.status as SharedOrderStatus)) {
      throw new BadRequestException(`Order cannot be cancelled in ${order.status} status`);
    }

    if (!canTransitionOrder(order.status as SharedOrderStatus, 'CANCELLED')) {
      throw new BadRequestException('Invalid status transition');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      for (const item of order.items) {
        if (!item.productId) continue;
        const inv = await tx.storeInventory.findFirst({
          where: {
            storeId: order.storeId,
            productId: item.productId,
            variantId: item.variantId,
          },
        });
        if (inv) {
          await tx.storeInventory.update({
            where: { id: inv.id },
            data: {
              reservedQty: Math.max(0, inv.reservedQty - item.quantity),
              movements: {
                create: {
                  delta: item.quantity,
                  reason: 'ORDER_CANCELLED_RELEASE',
                  referenceId: order.id,
                },
              },
            },
          });
        }
      }

      const wasPaid = order.payments.some((p) => p.status === 'CAPTURED');
      const nextStatus = wasPaid ? OrderStatus.REFUND_PENDING : OrderStatus.CANCELLED;

      if (wasPaid) {
        await tx.refund.create({
          data: {
            orderId: order.id,
            amountPaise: order.totalPaise,
            reason,
            status: 'PENDING',
          },
        });
      }

      return tx.order.update({
        where: { id: order.id },
        data: {
          status: nextStatus,
          cancelledReason: reason,
          statusHistory: {
            create: {
              status: nextStatus,
              note: reason,
              actorId: userId,
            },
          },
        },
        include: { statusHistory: true, refunds: true },
      });
    });

    this.realtime.emitOrderEvent(order.id, 'order.cancelled', {
      orderId: order.id,
      status: updated.status,
    });
    return updated;
  }

  async reorder(userId: string, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, userId },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Order not found');

    for (const item of order.items) {
      if (!item.productId) continue;
      try {
        await this.cartService.addItem(userId, {
          productId: item.productId,
          variantId: item.variantId ?? undefined,
          quantity: item.quantity,
          storeId: order.storeId,
        });
      } catch {
        // Skip out-of-stock items gracefully during reorder
      }
    }
    return this.cartService.getOrCreateCart(userId, order.storeId);
  }
}
