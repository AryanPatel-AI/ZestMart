import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/auth.decorators';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

@Controller('api/health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Public()
  @Get()
  async check() {
    let dbStatus = 'down';
    let postgisEnabled = false;
    let redisStatus = 'down';

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      dbStatus = 'up';
      const ext = await this.prisma.$queryRaw<Array<{ extname: string }>>`
        SELECT extname FROM pg_extension WHERE extname = 'postgis'
      `;
      postgisEnabled = ext.length > 0;
    } catch {
      dbStatus = 'down';
    }

    try {
      const pong = await this.redis.client.ping();
      redisStatus = pong === 'PONG' ? 'up' : 'down';
    } catch {
      redisStatus = 'down';
    }

    return {
      status: dbStatus === 'up' && redisStatus === 'up' ? 'ok' : 'degraded',
      services: {
        postgres: dbStatus,
        postgis: postgisEnabled ? 'enabled' : 'not_installed',
        redis: redisStatus,
      },
      timestamp: new Date().toISOString(),
    };
  }
}
