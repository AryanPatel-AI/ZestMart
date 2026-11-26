import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { CouponType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  private async resolveStore(storeId?: string) {
    const store = storeId
      ? await this.prisma.store.findUnique({ where: { id: storeId } })
      : await this.prisma.store.findFirst({ where: { isActive: true }, orderBy: { createdAt: 'asc' } });
    if (!store) throw new BadRequestException('No active store found');
    return store;
  }

  async getOrCreateCart(userId: string, storeId?: string) {
    const store = await this.resolveStore(storeId);
    const cart = await this.prisma.cart.upsert({
      where: { userId_storeId: { userId, storeId: store.id } },
      update: {},
      create: { userId, storeId: store.id },
      include: {
        coupon: true,
        items: {
          include: {
            product: {
              include: {
                images: { orderBy: { sortOrder: 'asc' } },
                prices: { where: { storeId: store.id } },
                inventory: { where: { storeId: store.id } },
              },
            },
            variant: true,
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    return this.computeSummary(cart, store);
  }

  computeSummary(cart: any, store: any) {
    let mrpTotalPaise = 0;
    let subtotalPaise = 0;

    const items = cart.items.map((item: any) => {
      const price =
        item.product.prices.find((p: any) => p.variantId === item.variantId) ||
        item.product.prices[0];
      const inv =
        item.product.inventory.find((i: any) => i.variantId === item.variantId) ||
        item.product.inventory[0];

      const mrpPaise = price?.mrpPaise ?? 0;
      const unitPricePaise = price?.sellingPricePaise ?? mrpPaise;
      const availableQty = Math.max(0, (inv?.availableQty ?? 0) - (inv?.reservedQty ?? 0));
      const lineTotalPaise = unitPricePaise * item.quantity;

      mrpTotalPaise += mrpPaise * item.quantity;
      subtotalPaise += lineTotalPaise;

      return {
        id: item.id,
        productId: item.productId,
        variantId: item.variantId,
        name: item.product.name,
        slug: item.product.slug,
        brand: item.product.brand,
        unitLabel: item.variant?.unitLabel || item.product.unitLabel,
        imageUrl:
          item.product.images.find((img: any) => img.isPrimary)?.imageUrl ||
          item.product.images[0]?.imageUrl ||
          '',
        quantity: item.quantity,
        mrpPaise,
        unitPricePaise,
        lineTotalPaise,
        availableQty,
        inStock: availableQty >= item.quantity,
      };
    });

    const productSavingsPaise = Math.max(0, mrpTotalPaise - subtotalPaise);
    let couponDiscountPaise = 0;

    if (cart.coupon && cart.coupon.isActive && cart.coupon.expiresAt > new Date()) {
      if (subtotalPaise >= cart.coupon.minOrderPaise) {
        if (cart.coupon.type === CouponType.FLAT) {
          couponDiscountPaise = cart.coupon.discountValue;
        } else {
          couponDiscountPaise = Math.round((subtotalPaise * cart.coupon.discountValue) / 100);
          if (cart.coupon.maxDiscountPaise) {
            couponDiscountPaise = Math.min(couponDiscountPaise, cart.coupon.maxDiscountPaise);
          }
        }
        couponDiscountPaise = Math.min(couponDiscountPaise, subtotalPaise);
      }
    }

    const deliveryFeePaise =
      items.length === 0 || subtotalPaise >= store.freeDeliveryAbovePaise
        ? 0
        : store.baseDeliveryFeePaise;
    const handlingFeePaise = items.length === 0 ? 0 : store.handlingFeePaise;
    const taxPaise = 0;
    const totalPaise = Math.max(
      0,
      subtotalPaise - couponDiscountPaise + deliveryFeePaise + handlingFeePaise + taxPaise,
    );

    return {
      id: cart.id,
      storeId: store.id,
      storeName: store.name,
      freeDeliveryAbovePaise: store.freeDeliveryAbovePaise,
      coupon: cart.coupon
        ? {
            code: cart.coupon.code,
            description: cart.coupon.description,
            discountPaise: couponDiscountPaise,
          }
        : null,
      items,
      itemCount: items.reduce((sum: number, i: any) => sum + i.quantity, 0),
      mrpTotalPaise,
      subtotalPaise,
      productSavingsPaise,
      couponDiscountPaise,
      deliveryFeePaise,
      handlingFeePaise,
      taxPaise,
      totalPaise,
    };
  }

  async addItem(
    userId: string,
    body: { productId: string; variantId?: string; quantity: number; storeId?: string },
  ) {
    const store = await this.resolveStore(body.storeId);
    const inv = await this.prisma.storeInventory.findFirst({
      where: {
        storeId: store.id,
        productId: body.productId,
        variantId: body.variantId ?? null,
      },
    });
    const available = Math.max(0, (inv?.availableQty ?? 0) - (inv?.reservedQty ?? 0));
    if (available < body.quantity) {
      throw new BadRequestException(`Only ${available} units available in stock`);
    }

    const cart = await this.prisma.cart.upsert({
      where: { userId_storeId: { userId, storeId: store.id } },
      update: {},
      create: { userId, storeId: store.id },
    });

    const existing = await this.prisma.cartItem.findFirst({
      where: {
        cartId: cart.id,
        productId: body.productId,
        variantId: body.variantId ?? null,
      },
    });

    const nextQty = (existing?.quantity ?? 0) + body.quantity;
    if (nextQty > available) {
      throw new BadRequestException(`Only ${available} units available in stock`);
    }

    if (existing) {
      await this.prisma.cartItem.update({
        where: { id: existing.id },
        data: { quantity: nextQty },
      });
    } else {
      await this.prisma.cartItem.create({
        data: {
          cartId: cart.id,
          productId: body.productId,
          variantId: body.variantId ?? null,
          quantity: body.quantity,
        },
      });
    }

    return this.getOrCreateCart(userId, store.id);
  }

  async updateItem(userId: string, itemId: string, quantity: number) {
    if (Number.isNaN(quantity)) {
      throw new BadRequestException('Quantity must be a valid number');
    }
    if (quantity < 0) {
      throw new BadRequestException('Quantity cannot be negative');
    }

    const item = await this.prisma.cartItem.findFirst({
      where: { id: itemId, cart: { userId } },
      include: { cart: true },
    });
    if (!item) throw new NotFoundException('Cart item not found');

    if (quantity === 0) {
      await this.prisma.cartItem.delete({ where: { id: itemId } });
      return this.getOrCreateCart(userId, item.cart.storeId);
    }

    const inv = await this.prisma.storeInventory.findFirst({
      where: {
        storeId: item.cart.storeId,
        productId: item.productId,
        variantId: item.variantId,
      },
    });
    const available = Math.max(0, (inv?.availableQty ?? 0) - (inv?.reservedQty ?? 0));
    if (quantity > available) {
      throw new BadRequestException(`Only ${available} units available in stock`);
    }

    await this.prisma.cartItem.update({ where: { id: itemId }, data: { quantity } });
    return this.getOrCreateCart(userId, item.cart.storeId);
  }

  async removeItem(userId: string, itemId: string) {
    const item = await this.prisma.cartItem.findFirst({
      where: { id: itemId, cart: { userId } },
      include: { cart: true },
    });
    if (!item) throw new NotFoundException('Cart item not found');
    await this.prisma.cartItem.delete({ where: { id: itemId } });
    return this.getOrCreateCart(userId, item.cart.storeId);
  }

  async applyCoupon(userId: string, code: string | null, storeId?: string) {
    const store = await this.resolveStore(storeId);
    const cart = await this.prisma.cart.upsert({
      where: { userId_storeId: { userId, storeId: store.id } },
      update: {},
      create: { userId, storeId: store.id },
    });

    if (!code) {
      await this.prisma.cart.update({ where: { id: cart.id }, data: { couponId: null } });
      return this.getOrCreateCart(userId, store.id);
    }

    const coupon = await this.prisma.coupon.findUnique({
      where: { code: code.trim().toUpperCase() },
    });
    if (!coupon || !coupon.isActive || coupon.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired coupon code');
    }
    if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) {
      throw new BadRequestException('Coupon usage limit reached');
    }

    await this.prisma.cart.update({ where: { id: cart.id }, data: { couponId: coupon.id } });
    return this.getOrCreateCart(userId, store.id);
  }

  async clearCart(userId: string, storeId?: string) {
    const store = await this.resolveStore(storeId);
    const cart = await this.prisma.cart.findUnique({
      where: { userId_storeId: { userId, storeId: store.id } },
    });
    if (cart) {
      await this.prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
      await this.prisma.cart.update({ where: { id: cart.id }, data: { couponId: null } });
    }
    return this.getOrCreateCart(userId, store.id);
  }
}
