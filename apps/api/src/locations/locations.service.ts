import { Injectable } from '@nestjs/common';
import { estimateDeliveryMinutes, haversineDistanceKm } from '@zestmart/shared';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class LocationsService {
  constructor(private readonly prisma: PrismaService) {}

  async searchLocations(q: string) {
    const query = q.trim();
    const areas = await this.prisma.serviceableArea.findMany({
      where: {
        isActive: true,
        store: { isActive: true },
        OR: query
          ? [
              { pincode: { contains: query, mode: 'insensitive' } },
              { locality: { contains: query, mode: 'insensitive' } },
              { store: { city: { contains: query, mode: 'insensitive' } } },
            ]
          : undefined,
      },
      include: { store: true },
      take: 10,
    });

    const results = areas.map((area) => ({
      id: area.id,
      pincode: area.pincode,
      locality: area.locality,
      city: area.store.city,
      latitude: area.store.latitude,
      longitude: area.store.longitude,
      storeId: area.storeId,
      storeName: area.store.name,
    }));

    return { results };
  }

  async validateServiceability(params: {
    latitude?: number;
    longitude?: number;
    pincode?: string;
  }) {
    const stores = await this.prisma.store.findMany({
      where: { isActive: true, isAcceptingOrders: true },
      include: {
        serviceableAreas: { where: { isActive: true } },
        deliveryPartners: { where: { isAvailable: true } },
        _count: {
          select: {
            orders: {
              where: {
                status: { in: ['CONFIRMED', 'ACCEPTED', 'PICKING', 'PACKED', 'ASSIGNED'] },
              },
            },
          },
        },
      },
    });

    let bestMatch: {
      store: (typeof stores)[number];
      distanceKm: number;
      estimatedMins: number;
      matchedLocality: string;
    } | null = null;

    for (const store of stores) {
      const pincodeMatch = params.pincode
        ? store.serviceableAreas.find((a) => a.pincode === params.pincode)
        : undefined;

      const distanceKm =
        params.latitude !== undefined && params.longitude !== undefined
          ? haversineDistanceKm(params.latitude, params.longitude, store.latitude, store.longitude)
          : 1.5;

      const maxRadius =
        pincodeMatch?.deliveryRadiusKm ??
        Math.max(...store.serviceableAreas.map((a) => a.deliveryRadiusKm), 6);

      if (pincodeMatch || (params.latitude !== undefined && distanceKm <= maxRadius)) {
        const estimatedMins = estimateDeliveryMinutes({
          distanceKm,
          storeActiveOrders: store._count.orders,
          availableRiders: store.deliveryPartners.length,
        });

        if (!bestMatch || distanceKm < bestMatch.distanceKm) {
          bestMatch = {
            store,
            distanceKm,
            estimatedMins,
            matchedLocality: pincodeMatch?.locality || `${store.city} (${store.pincode})`,
          };
        }
      }
    }

    if (!bestMatch) {
      return {
        serviceable: false,
        message: 'Sorry, we do not deliver to this location yet.',
        store: null,
      };
    }

    return {
      serviceable: true,
      estimatedMins: bestMatch.estimatedMins,
      distanceKm: bestMatch.distanceKm,
      locality: bestMatch.matchedLocality,
      store: {
        id: bestMatch.store.id,
        name: bestMatch.store.name,
        code: bestMatch.store.code,
        city: bestMatch.store.city,
        pincode: bestMatch.store.pincode,
        baseDeliveryFeePaise: bestMatch.store.baseDeliveryFeePaise,
        freeDeliveryAbovePaise: bestMatch.store.freeDeliveryAbovePaise,
        handlingFeePaise: bestMatch.store.handlingFeePaise,
      },
    };
  }

  async detectLocation(lat?: number, lng?: number) {
    if (lat !== undefined && lng !== undefined) {
      return this.validateServiceability({ latitude: lat, longitude: lng });
    }
    // Fallback to primary active store area when browser coordinates aren't sent
    const defaultArea = await this.prisma.serviceableArea.findFirst({
      where: { isActive: true, store: { isActive: true } },
      include: { store: true },
    });
    if (!defaultArea) {
      return { serviceable: false, store: null };
    }
    return this.validateServiceability({
      latitude: defaultArea.store.latitude,
      longitude: defaultArea.store.longitude,
      pincode: defaultArea.pincode,
    });
  }
}
