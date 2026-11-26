import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('reports ok when postgres and redis are reachable', async () => {
    const prismaMock = {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([{ '?column?': 1 }])
        .mockResolvedValueOnce([{ extname: 'postgis' }]),
    } as any;
    const redisMock = {
      client: { ping: jest.fn().mockResolvedValue('PONG') },
    } as any;

    const controller = new HealthController(prismaMock, redisMock);
    const res = await controller.check();

    expect(res.status).toBe('ok');
    expect(res.services.postgres).toBe('up');
    expect(res.services.postgis).toBe('enabled');
    expect(res.services.redis).toBe('up');
  });

  it('reports degraded when redis is unreachable', async () => {
    const prismaMock = {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([{ '?column?': 1 }])
        .mockResolvedValueOnce([]),
    } as any;
    const redisMock = {
      client: { ping: jest.fn().mockRejectedValue(new Error('ECONNREFUSED')) },
    } as any;

    const controller = new HealthController(prismaMock, redisMock);
    const res = await controller.check();

    expect(res.status).toBe('degraded');
    expect(res.services.postgres).toBe('up');
    expect(res.services.postgis).toBe('not_installed');
    expect(res.services.redis).toBe('down');
  });
});
