import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { canTransitionOrder, OrderStatus as SharedOrderStatus } from '@zestmart/shared';
import { DeliveryStatus, OrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

@Injectable()
export class DeliveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  private async getPartnerOrThrow(userId: string) {
    const partner = await this.prisma.deliveryPartner.findUnique({ where: { userId } });
    if (!partner) throw new NotFoundException('Delivery partner profile not found');
    return partner;
  }

  async getOrders(userId: string) {
    const partner = await this.getPartnerOrThrow(userId);
    const deliveries = await this.prisma.delivery.findMany({
      where: { partnerId: partner.id },
      include: {
        order: {
          include: {
            items: true,
            store: { select: { name: true, address: true, latitude: true, longitude: true } },
            user: { select: { name: true, phone: true } },
          },
        },
      },
      orderBy: { assignedAt: 'desc' },
    });
    return { partner, deliveries };
  }

  async acceptOrReject(userId: string, orderId: string, accept: boolean) {
    const partner = await this.getPartnerOrThrow(userId);
    const delivery = await this.prisma.delivery.findFirst({
      where: { orderId, partnerId: partner.id },
    });
    if (!delivery) throw new NotFoundException('Delivery assignment not found');

    const updated = await this.prisma.delivery.update({
      where: { id: delivery.id },
      data: { status: accept ? DeliveryStatus.ACCEPTED : DeliveryStatus.REJECTED },
    });
    this.realtime.emitOrderEvent(orderId, 'delivery.response', { orderId, accepted: accept });
    return updated;
  }

  async updateStatus(userId: string, orderId: string, nextStatus: OrderStatus) {
    const partner = await this.getPartnerOrThrow(userId);
    const delivery = await this.prisma.delivery.findFirst({
      where: { orderId, partnerId: partner.id },
      include: { order: { include: { items: true } } },
    });
    if (!delivery) throw new NotFoundException('Delivery assignment not found');

    if (!canTransitionOrder(delivery.order.status as SharedOrderStatus, nextStatus)) {
      throw new BadRequestException(
        `Cannot transition order from ${delivery.order.status} to ${nextStatus}`,
      );
    }

    const deliveryStatusMap: Partial<Record<OrderStatus, DeliveryStatus>> = {
      PICKED_UP: DeliveryStatus.PICKED_UP,
      OUT_FOR_DELIVERY: DeliveryStatus.OUT_FOR_DELIVERY,
      DELIVERED: DeliveryStatus.DELIVERED,
    };

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.delivery.update({
        where: { id: delivery.id },
        data: {
          status: deliveryStatusMap[nextStatus] ?? delivery.status,
          pickedUpAt: nextStatus === OrderStatus.PICKED_UP ? new Date() : undefined,
          deliveredAt: nextStatus === OrderStatus.DELIVERED ? new Date() : undefined,
        },
      });

      if (nextStatus === OrderStatus.DELIVERED) {
        await tx.deliveryPartner.update({
          where: { id: partner.id },
          data: { earningsPaise: { increment: delivery.payoutPaise } },
        });
        // Commit reserved inventory as deducted
        for (const item of delivery.order.items) {
          if (!item.productId) continue;
          const inv = await tx.storeInventory.findFirst({
            where: {
              storeId: delivery.order.storeId,
              productId: item.productId,
              variantId: item.variantId,
            },
          });
          if (inv) {
            await tx.storeInventory.update({
              where: { id: inv.id },
              data: {
                availableQty: Math.max(0, inv.availableQty - item.quantity),
                reservedQty: Math.max(0, inv.reservedQty - item.quantity),
              },
            });
          }
        }
      }

      return tx.order.update({
        where: { id: orderId },
        data: {
          status: nextStatus,
          statusHistory: {
            create: {
              status: nextStatus,
              note: `Updated by delivery partner`,
              actorId: userId,
            },
          },
        },
      });
    });

    const eventName =
      nextStatus === OrderStatus.PICKED_UP
        ? 'delivery.picked_up'
        : nextStatus === OrderStatus.DELIVERED
          ? 'order.delivered'
          : 'order.status_updated';

    this.realtime.emitOrderEvent(orderId, eventName, { orderId, status: nextStatus });
    return result;
  }

  async updateLocation(userId: string, orderId: string, latitude: number, longitude: number) {
    const partner = await this.getPartnerOrThrow(userId);
    await this.prisma.deliveryPartner.update({
      where: { id: partner.id },
      data: { currentLat: latitude, currentLng: longitude },
    });
    await this.prisma.delivery.updateMany({
      where: { orderId, partnerId: partner.id },
      data: { currentLat: latitude, currentLng: longitude },
    });

    this.realtime.emitOrderEvent(orderId, 'delivery.location_updated', {
      orderId,
      latitude,
      longitude,
    });
    return { updated: true };
  }

  async getEarnings(userId: string) {
    const partner = await this.getPartnerOrThrow(userId);
    const completed = await this.prisma.delivery.findMany({
      where: { partnerId: partner.id, status: DeliveryStatus.DELIVERED },
      include: { order: { select: { orderNumber: true, totalPaise: true, createdAt: true } } },
      orderBy: { deliveredAt: 'desc' },
      take: 30,
    });
    return {
      totalEarningsPaise: partner.earningsPaise,
      completedCount: completed.length,
      isAvailable: partner.isAvailable,
      deliveries: completed,
    };
  }

  async toggleAvailability(userId: string, isAvailable: boolean) {
    const partner = await this.getPartnerOrThrow(userId);
    return this.prisma.deliveryPartner.update({
      where: { id: partner.id },
      data: { isAvailable },
    });
  }
}
