import { canTransitionOrder } from '@zestmart/shared';

describe('Order State Machine & Concurrency Rules', () => {
  it('allows valid forward lifecycle transitions', () => {
    expect(canTransitionOrder('PENDING_PAYMENT', 'CONFIRMED')).toBe(true);
    expect(canTransitionOrder('CONFIRMED', 'ACCEPTED')).toBe(true);
    expect(canTransitionOrder('ACCEPTED', 'PICKING')).toBe(true);
    expect(canTransitionOrder('PICKING', 'PACKED')).toBe(true);
    expect(canTransitionOrder('PACKED', 'ASSIGNED')).toBe(true);
    expect(canTransitionOrder('ASSIGNED', 'PICKED_UP')).toBe(true);
    expect(canTransitionOrder('PICKED_UP', 'OUT_FOR_DELIVERY')).toBe(true);
    expect(canTransitionOrder('OUT_FOR_DELIVERY', 'DELIVERED')).toBe(true);
  });

  it('blocks invalid status jumps', () => {
    expect(canTransitionOrder('PENDING_PAYMENT', 'DELIVERED')).toBe(false);
    expect(canTransitionOrder('DELIVERED', 'CANCELLED')).toBe(false);
    expect(canTransitionOrder('REFUNDED', 'CONFIRMED')).toBe(false);
  });
});
