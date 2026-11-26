import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { Queue, Worker } from 'bullmq';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  public client!: Redis;
  public notificationQueue!: Queue;
  private notificationWorker?: Worker;

  async onModuleInit() {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
    this.client = new Redis(redisUrl, { maxRetriesPerRequest: null });
    this.client.on('error', (err) => this.logger.error('Redis error', err.message));

    this.notificationQueue = new Queue('zestmart-notifications', {
      connection: { url: redisUrl },
    });

    this.notificationWorker = new Worker(
      'zestmart-notifications',
      async (job) => {
        if (job.name === 'send-otp') {
          this.logger.log(`[BullMQ] OTP job queued for ${job.data.phone}`);
        } else if (job.name === 'order-notification') {
          this.logger.log(`[BullMQ] Order ${job.data.orderNumber} -> ${job.data.status}`);
        }
      },
      { connection: { url: redisUrl } },
    );
  }

  async onModuleDestroy() {
    await this.notificationWorker?.close();
    await this.notificationQueue?.close();
    await this.client?.quit();
  }
}
