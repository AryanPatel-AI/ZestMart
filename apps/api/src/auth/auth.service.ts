import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { createHash, randomInt } from 'crypto';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async sendOtp(phone: string) {
    const rateKey = `otp:rate:${phone}`;
    const cooldownKey = `otp:cooldown:${phone}`;

    const cooldown = await this.redis.client.ttl(cooldownKey);
    if (cooldown > 0) {
      throw new HttpException(
        `Please wait ${cooldown}s before requesting another OTP`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const attemptsToday = await this.redis.client.incr(rateKey);
    if (attemptsToday === 1) {
      await this.redis.client.expire(rateKey, 3600);
    }
    if (attemptsToday > 10) {
      throw new HttpException('Too many OTP requests. Try again in an hour.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const isProd = process.env.NODE_ENV === 'production';
    const devFixed = !isProd ? process.env.DEV_OTP_FIXED_CODE : undefined;
    const otp = devFixed && /^\d{6}$/.test(devFixed) ? devFixed : String(randomInt(100000, 999999));

    const otpHash = createHash('sha256').update(`${phone}:${otp}`).digest('hex');
    await this.redis.client.set(`otp:code:${phone}`, otpHash, 'EX', 300);
    await this.redis.client.set(`otp:tries:${phone}`, '0', 'EX', 300);
    await this.redis.client.set(cooldownKey, '1', 'EX', 30);

    await this.redis.notificationQueue.add('send-otp', { phone });

    if (process.env.SMS_API_KEY) {
      this.logger.log(`Dispatching SMS OTP to ${phone} via configured provider`);
    } else if (!isProd) {
      this.logger.log(`[DEV ONLY] OTP for ${phone}: ${otp}`);
    }

    return {
      message: 'OTP sent successfully',
      expiresInSeconds: 300,
      resendCooldownSeconds: 30,
      ...(!isProd ? { devHint: `Development OTP: ${otp}` } : {}),
    };
  }

  async verifyOtp(params: {
    phone: string;
    otp: string;
    name?: string;
    userAgent?: string;
    ipAddress?: string;
  }) {
    const codeKey = `otp:code:${params.phone}`;
    const triesKey = `otp:tries:${params.phone}`;

    const storedHash = await this.redis.client.get(codeKey);
    if (!storedHash) {
      throw new UnauthorizedException('OTP expired or not requested');
    }

    const tries = await this.redis.client.incr(triesKey);
    if (tries > 5) {
      await this.redis.client.del(codeKey);
      throw new HttpException('Too many invalid OTP attempts. Request a new OTP.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const incomingHash = createHash('sha256')
      .update(`${params.phone}:${params.otp}`)
      .digest('hex');

    if (incomingHash !== storedHash) {
      throw new UnauthorizedException('Invalid OTP');
    }

    await this.redis.client.del(codeKey, triesKey);

    const user = await this.prisma.user.upsert({
      where: { phone: params.phone },
      update: params.name ? { name: params.name } : {},
      create: {
        phone: params.phone,
        name: params.name || 'ZestMart Customer',
      },
    });

    if (!user.isActive) {
      throw new UnauthorizedException('Account is deactivated');
    }

    const secret = process.env.JWT_SECRET || 'zestmart-local-dev-jwt-secret-32chars';
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const token = jwt.sign({ sub: user.id, role: user.role }, secret, { expiresIn: '7d' });
    const tokenHash = createHash('sha256').update(token).digest('hex');

    await this.prisma.userSession.create({
      data: {
        userId: user.id,
        tokenHash,
        userAgent: params.userAgent,
        ipAddress: params.ipAddress,
        expiresAt,
      },
    });

    return {
      token,
      expiresAt,
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        email: user.email,
        role: user.role,
      },
    };
  }

  /**
   * Registers a shop owner via OTP verification and assigns ADMIN role
   * so their registered mobile number acts as the store admin account.
   */
  async registerShopOwner(params: {
    phone: string;
    otp: string;
    ownerName: string;
    shopName: string;
    city: string;
    pincode: string;
    upiId: string;
    userAgent?: string;
    ipAddress?: string;
  }) {
    const codeKey = `otp:code:${params.phone}`;
    const triesKey = `otp:tries:${params.phone}`;

    const storedHash = await this.redis.client.get(codeKey);
    if (!storedHash) {
      throw new UnauthorizedException('OTP expired or not requested');
    }

    const tries = await this.redis.client.incr(triesKey);
    if (tries > 5) {
      await this.redis.client.del(codeKey);
      throw new HttpException('Too many invalid OTP attempts. Request a new OTP.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const incomingHash = createHash('sha256')
      .update(`${params.phone}:${params.otp}`)
      .digest('hex');
    if (incomingHash !== storedHash) {
      throw new UnauthorizedException('Invalid OTP');
    }

    await this.redis.client.del(codeKey, triesKey);

    const { user, store } = await this.prisma.$transaction(async (tx) => {
      const adminUser = await tx.user.upsert({
        where: { phone: params.phone },
        update: { name: params.ownerName, role: UserRole.ADMIN, isActive: true },
        create: {
          phone: params.phone,
          name: params.ownerName,
          role: UserRole.ADMIN,
        },
      });

      const storeCode = `ZM-${params.pincode}-${Date.now().toString().slice(-4)}`;
      const createdStore = await tx.store.create({
        data: {
          name: params.shopName,
          code: storeCode,
          address: `${params.shopName}, ${params.city}`,
          city: params.city,
          pincode: params.pincode,
          latitude: 28.367,
          longitude: 79.4304,
          isAcceptingOrders: true,
          isActive: true,
          serviceableAreas: {
            create: {
              pincode: params.pincode,
              locality: `${params.city} (${params.pincode})`,
              deliveryRadiusKm: 6,
            },
          },
        },
      });

      await tx.platformSetting.upsert({
        where: { key: 'merchant_upi_config' },
        update: { value: { upiId: params.upiId, shopName: params.shopName, ownerPhone: params.phone } },
        create: {
          key: 'merchant_upi_config',
          value: { upiId: params.upiId, shopName: params.shopName, ownerPhone: params.phone },
        },
      });

      return { user: adminUser, store: createdStore };
    });

    const secret = process.env.JWT_SECRET || 'zestmart-local-dev-jwt-secret-32chars';
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const token = jwt.sign({ sub: user.id, role: user.role }, secret, { expiresIn: '7d' });
    const tokenHash = createHash('sha256').update(token).digest('hex');

    await this.prisma.userSession.create({
      data: {
        userId: user.id,
        tokenHash,
        userAgent: params.userAgent,
        ipAddress: params.ipAddress,
        expiresAt,
      },
    });

    return {
      token,
      expiresAt,
      store,
      user: {
        id: user.id,
        name: user.name,
        phone: user.phone,
        email: user.email,
        role: user.role,
      },
    };
  }

  async logout(sessionId: string) {
    await this.prisma.userSession.deleteMany({ where: { id: sessionId } });
    return { message: 'Logged out' };
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        role: true,
        marketingOptIn: true,
        createdAt: true,
        deliveryPartner: {
          select: { id: true, isAvailable: true, vehicleType: true, earningsPaise: true },
        },
      },
    });
    if (!user) throw new BadRequestException('User not found');
    return user;
  }

  async updateProfile(
    userId: string,
    data: { name?: string; email?: string; marketingOptIn?: boolean },
  ) {
    return this.prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        name: true,
        phone: true,
        email: true,
        role: true,
        marketingOptIn: true,
      },
    });
  }
}
