import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { canTransitionOrder, OrderStatus as SharedOrderStatus } from '@zestmart/shared';
import { OrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async getDashboard() {
    const [totalOrders, revenueAgg, totalCustomers, lowStockItems, recentOrders, activeStores] =
      await Promise.all([
        this.prisma.order.count(),
        this.prisma.order.aggregate({
          where: { status: { notIn: [OrderStatus.CANCELLED, OrderStatus.REFUNDED] } },
          _sum: { totalPaise: true },
        }),
        this.prisma.user.count({ where: { role: 'CUSTOMER' } }),
        this.prisma.storeInventory.findMany({
          where: { availableQty: { lte: 10 } },
          include: {
            product: { select: { name: true, sku: true } },
            store: { select: { name: true } },
          },
          take: 10,
        }),
        this.prisma.order.findMany({
          take: 10,
          orderBy: { createdAt: 'desc' },
          include: { user: { select: { name: true, phone: true } }, store: { select: { name: true } } },
        }),
        this.prisma.store.count({ where: { isActive: true } }),
      ]);

    return {
      totalOrders,
      totalRevenuePaise: revenueAgg._sum.totalPaise ?? 0,
      totalCustomers,
      activeStores,
      lowStockCount: lowStockItems.length,
      lowStockItems,
      recentOrders,
    };
  }

  listOrders(status?: OrderStatus) {
    return this.prisma.order.findMany({
      where: status ? { status } : undefined,
      include: {
        user: { select: { id: true, name: true, phone: true } },
        store: { select: { id: true, name: true } },
        items: true,
        payments: true,
        delivery: {
          include: { partner: { include: { user: { select: { name: true, phone: true } } } } },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async updateOrderStatus(actorId: string, orderId: string, nextStatus: OrderStatus, note?: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException('Order not found');

    if (!canTransitionOrder(order.status as SharedOrderStatus, nextStatus)) {
      throw new BadRequestException(`Cannot transition from ${order.status} to ${nextStatus}`);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.auditLog.create({
        data: {
          actorId,
          action: 'ORDER_STATUS_UPDATED',
          entityType: 'Order',
          entityId: orderId,
          metadata: { from: order.status, to: nextStatus, note },
        },
      });
      return tx.order.update({
        where: { id: orderId },
        data: {
          status: nextStatus,
          statusHistory: {
            create: { status: nextStatus, note: note || `Updated to ${nextStatus}`, actorId },
          },
        },
        include: { statusHistory: true },
      });
    });

    const eventMap: Partial<Record<OrderStatus, string>> = {
      ACCEPTED: 'order.accepted',
      PICKING: 'order.picking',
      PACKED: 'order.packed',
      DELIVERED: 'order.delivered',
    };
    this.realtime.emitOrderEvent(orderId, eventMap[nextStatus] || 'order.status_updated', {
      orderId,
      status: nextStatus,
    });

    return updated;
  }

  async assignDeliveryPartner(actorId: string, orderId: string, partnerId: string) {
    const [order, partner] = await Promise.all([
      this.prisma.order.findUnique({ where: { id: orderId } }),
      this.prisma.deliveryPartner.findUnique({
        where: { id: partnerId },
        include: { user: { select: { name: true, phone: true } } },
      }),
    ]);
    if (!order) throw new NotFoundException('Order not found');
    if (!partner) throw new NotFoundException('Delivery partner not found');

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.delivery.upsert({
        where: { orderId },
        update: { partnerId, status: 'ASSIGNED' },
        create: { orderId, partnerId, status: 'ASSIGNED' },
      });

      const nextStatus =
        order.status === OrderStatus.PACKED || canTransitionOrder(order.status as SharedOrderStatus, 'ASSIGNED')
          ? OrderStatus.ASSIGNED
          : order.status;

      return tx.order.update({
        where: { id: orderId },
        data: {
          status: nextStatus,
          statusHistory: {
            create: {
              status: nextStatus,
              note: `Assigned to ${partner.user.name || partner.user.phone}`,
              actorId,
            },
          },
        },
        include: { delivery: true },
      });
    });

    this.realtime.emitOrderEvent(orderId, 'delivery.assigned', {
      orderId,
      partnerName: partner.user.name,
      partnerPhone: partner.user.phone,
    });
    this.realtime.emitDeliveryAssignment(partnerId, { orderId, orderNumber: order.orderNumber });
    return updated;
  }

  listProducts() {
    return this.prisma.product.findMany({
      include: {
        category: true,
        images: true,
        prices: true,
        inventory: { include: { store: { select: { id: true, name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createProduct(actorId: string, body: any) {
    const slug =
      body.slug ||
      `${body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString().slice(-4)}`;

    const store = body.storeId
      ? await this.prisma.store.findUnique({ where: { id: body.storeId } })
      : await this.prisma.store.findFirst({ where: { isActive: true } });

    if (!store) throw new BadRequestException('Store not found');

    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          name: body.name,
          slug,
          description: body.description || '',
          brand: body.brand || 'ZestMart',
          categoryId: body.categoryId,
          sku: body.sku || `ZM-${Date.now().toString().slice(-6)}`,
          barcode: body.barcode || null,
          unitLabel: body.unitLabel || '1 pc',
          taxPercent: Number(body.taxPercent || 0),
          isTrending: Boolean(body.isTrending),
          isBestSeller: Boolean(body.isBestSeller),
          isActive: body.isActive !== false,
          images: body.imageUrl
            ? { create: { imageUrl: body.imageUrl, altText: body.name, isPrimary: true } }
            : undefined,
          prices: {
            create: {
              storeId: store.id,
              mrpPaise: Number(body.mrpPaise),
              sellingPricePaise: Number(body.sellingPricePaise),
            },
          },
          inventory: {
            create: {
              storeId: store.id,
              availableQty: Number(body.availableQty ?? 50),
              reservedQty: 0,
            },
          },
        },
        include: { category: true, images: true, prices: true, inventory: true },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          action: 'PRODUCT_CREATED',
          entityType: 'Product',
          entityId: product.id,
          metadata: { name: product.name, sku: product.sku },
        },
      });
      return product;
    });
  }

  async updateProduct(actorId: string, id: string, body: any) {
    const product = await this.prisma.product.findUnique({ where: { id } });
    if (!product) throw new NotFoundException('Product not found');

    const updated = await this.prisma.product.update({
      where: { id },
      data: {
        name: body.name,
        description: body.description,
        brand: body.brand,
        categoryId: body.categoryId,
        unitLabel: body.unitLabel,
        taxPercent: body.taxPercent !== undefined ? Number(body.taxPercent) : undefined,
        isActive: body.isActive,
        isTrending: body.isTrending,
        isBestSeller: body.isBestSeller,
      },
    });

    if (body.mrpPaise !== undefined || body.sellingPricePaise !== undefined) {
      await this.prisma.productPrice.updateMany({
        where: { productId: id },
        data: {
          mrpPaise: body.mrpPaise !== undefined ? Number(body.mrpPaise) : undefined,
          sellingPricePaise:
            body.sellingPricePaise !== undefined ? Number(body.sellingPricePaise) : undefined,
        },
      });
    }

    await this.prisma.auditLog.create({
      data: { actorId, action: 'PRODUCT_UPDATED', entityType: 'Product', entityId: id },
    });
    return updated;
  }

  async deleteProduct(actorId: string, id: string) {
    await this.prisma.product.update({ where: { id }, data: { isActive: false } });
    await this.prisma.auditLog.create({
      data: { actorId, action: 'PRODUCT_DEACTIVATED', entityType: 'Product', entityId: id },
    });
    return { deactivated: true };
  }

  createCategory(body: { name: string; slug?: string; imageUrl: string; parentId?: string }) {
    const slug = body.slug || body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    return this.prisma.category.create({
      data: { name: body.name, slug, imageUrl: body.imageUrl, parentId: body.parentId || null },
    });
  }

  listInventory() {
    return this.prisma.storeInventory.findMany({
      include: {
        store: { select: { id: true, name: true, code: true } },
        product: { select: { id: true, name: true, sku: true, unitLabel: true } },
      },
      orderBy: { availableQty: 'asc' },
    });
  }

  async updateInventory(actorId: string, id: string, availableQty: number, reason = 'ADMIN_ADJUSTMENT') {
    const inv = await this.prisma.storeInventory.findUnique({ where: { id } });
    if (!inv) throw new NotFoundException('Inventory record not found');
    const delta = availableQty - inv.availableQty;

    const updated = await this.prisma.storeInventory.update({
      where: { id },
      data: {
        availableQty,
        movements: { create: { delta, reason, referenceId: actorId } },
      },
    });
    this.realtime.emitInventoryUpdate(inv.storeId, {
      productId: inv.productId,
      availableQty,
    });
    return updated;
  }

  listCustomers() {
    return this.prisma.user.findMany({
      where: { role: 'CUSTOMER' },
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        isActive: true,
        createdAt: true,
        _count: { select: { orders: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  listDeliveryPartners() {
    return this.prisma.deliveryPartner.findMany({
      include: {
        user: { select: { id: true, name: true, phone: true } },
        store: { select: { id: true, name: true } },
        _count: { select: { deliveries: true } },
      },
    });
  }

  listStores() {
    return this.prisma.store.findMany({
      include: { serviceableAreas: true, _count: { select: { orders: true } } },
    });
  }

  listCoupons() {
    return this.prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } });
  }

  createCoupon(body: any) {
    return this.prisma.coupon.create({
      data: {
        code: body.code.trim().toUpperCase(),
        description: body.description,
        type: body.type,
        discountValue: Number(body.discountValue),
        maxDiscountPaise: body.maxDiscountPaise ? Number(body.maxDiscountPaise) : null,
        minOrderPaise: Number(body.minOrderPaise || 0),
        expiresAt: new Date(body.expiresAt || Date.now() + 30 * 86400000),
      },
    });
  }

  listBanners() {
    return this.prisma.banner.findMany({ orderBy: [{ placement: 'asc' }, { sortOrder: 'asc' }] });
  }

  createBanner(body: any) {
    return this.prisma.banner.create({ data: body });
  }

  async getSettings() {
    return this.prisma.platformSetting.findMany();
  }

  async updateSetting(key: string, value: any) {
    return this.prisma.platformSetting.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });
  }

  async exportSalesCsv() {
    const orders = await this.prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { phone: true, name: true } } },
    });
    const header = 'OrderNumber,Date,Customer,Phone,Status,PaymentMethod,TotalINR\n';
    const rows = orders
      .map((o) =>
        [
          o.orderNumber,
          o.createdAt.toISOString(),
          `"${(o.user.name || '').replace(/"/g, '""')}"`,
          o.user.phone,
          o.status,
          o.paymentMethod,
          (o.totalPaise / 100).toFixed(2),
        ].join(','),
      )
      .join('\n');
    return header + rows;
  }
}
