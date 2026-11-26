import { Injectable, NotFoundException } from '@nestjs/common';
import { calculateDiscountPercent } from '@zestmart/shared';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async getCategories() {
    return this.prisma.category.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
      include: {
        _count: { select: { products: { where: { isActive: true } } } },
      },
    });
  }

  async getBanners() {
    return this.prisma.banner.findMany({
      where: { isActive: true },
      orderBy: [{ placement: 'asc' }, { sortOrder: 'asc' }],
    });
  }

  private async resolveStoreId(storeId?: string) {
    if (storeId) return storeId;
    const store = await this.prisma.store.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: 'asc' },
    });
    return store?.id;
  }

  private formatProduct(product: any, storeId?: string) {
    const price = storeId
      ? product.prices?.find((p: any) => p.storeId === storeId && !p.variantId) || product.prices?.[0]
      : product.prices?.[0];
    const inv = storeId
      ? product.inventory?.find((i: any) => i.storeId === storeId && !i.variantId) || product.inventory?.[0]
      : product.inventory?.[0];

    const mrpPaise = price?.mrpPaise ?? 0;
    const sellingPricePaise = price?.sellingPricePaise ?? mrpPaise;
    const availableQty = Math.max(0, (inv?.availableQty ?? 0) - (inv?.reservedQty ?? 0));

    return {
      id: product.id,
      name: product.name,
      slug: product.slug,
      description: product.description,
      brand: product.brand,
      sku: product.sku,
      unitLabel: product.unitLabel,
      taxPercent: product.taxPercent,
      isTrending: product.isTrending,
      isBestSeller: product.isBestSeller,
      category: product.category,
      imageUrl: product.images?.find((img: any) => img.isPrimary)?.imageUrl || product.images?.[0]?.imageUrl || '',
      images: product.images || [],
      variants: product.variants || [],
      mrpPaise,
      sellingPricePaise,
      discountPercent: calculateDiscountPercent(mrpPaise, sellingPricePaise),
      availableQty,
      inStock: availableQty > 0,
    };
  }

  async getProducts(params: {
    storeId?: string;
    categorySlug?: string;
    q?: string;
    trending?: boolean;
    bestSeller?: boolean;
    sort?: string;
    page?: number;
    limit?: number;
  }) {
    const storeId = await this.resolveStoreId(params.storeId);
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(50, Math.max(1, params.limit || 24));

    const where: any = { isActive: true };
    if (params.categorySlug) {
      where.category = { slug: params.categorySlug };
    }
    if (params.trending) where.isTrending = true;
    if (params.bestSeller) where.isBestSeller = true;
    if (params.q) {
      where.OR = [
        { name: { contains: params.q, mode: 'insensitive' } },
        { brand: { contains: params.q, mode: 'insensitive' } },
        { description: { contains: params.q, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where,
        include: {
          category: { select: { id: true, name: true, slug: true } },
          images: { orderBy: { sortOrder: 'asc' } },
          variants: { where: { isActive: true } },
          prices: storeId ? { where: { storeId } } : true,
          inventory: storeId ? { where: { storeId } } : true,
        },
        skip: (page - 1) * limit,
        take: limit,
        orderBy: params.sort === 'name' ? { name: 'asc' } : { createdAt: 'desc' },
      }),
      this.prisma.product.count({ where }),
    ]);

    let formatted = items.map((p) => this.formatProduct(p, storeId));
    if (params.sort === 'price_asc') {
      formatted = formatted.sort((a, b) => a.sellingPricePaise - b.sellingPricePaise);
    } else if (params.sort === 'price_desc') {
      formatted = formatted.sort((a, b) => b.sellingPricePaise - a.sellingPricePaise);
    }

    return {
      items: formatted,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async getProductByIdOrSlug(idOrSlug: string, storeId?: string) {
    const resolvedStoreId = await this.resolveStoreId(storeId);
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
    const product = await this.prisma.product.findFirst({
      where: isUuid ? { id: idOrSlug, isActive: true } : { slug: idOrSlug, isActive: true },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        images: { orderBy: { sortOrder: 'asc' } },
        variants: { where: { isActive: true } },
        prices: resolvedStoreId ? { where: { storeId: resolvedStoreId } } : true,
        inventory: resolvedStoreId ? { where: { storeId: resolvedStoreId } } : true,
        reviews: {
          include: { user: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
      },
    });
    if (!product) throw new NotFoundException('Product not found');
    return {
      ...this.formatProduct(product, resolvedStoreId),
      reviews: product.reviews,
    };
  }
}
