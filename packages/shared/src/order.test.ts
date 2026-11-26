import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canTransitionOrder,
  formatPaise,
  calculateDiscountPercent,
  estimateDeliveryMinutes,
  haversineDistanceKm,
} from './order.ts';

test('order state machine enforces valid transitions', () => {
  assert.equal(canTransitionOrder('PENDING_PAYMENT', 'CONFIRMED'), true);
  assert.equal(canTransitionOrder('CONFIRMED', 'DELIVERED'), false);
  assert.equal(canTransitionOrder('OUT_FOR_DELIVERY', 'DELIVERED'), true);
  assert.equal(canTransitionOrder('DELIVERED', 'CANCELLED'), false);
  assert.equal(canTransitionOrder('CANCELLED', 'REFUND_PENDING'), true);
});

test('currency and discount helpers format paise accurately', () => {
  assert.equal(formatPaise(47500), '₹475');
  assert.equal(formatPaise(47550), '₹475.50');
  assert.equal(calculateDiscountPercent(20000, 15000), 25);
  assert.equal(calculateDiscountPercent(10000, 12000), 0);
});

test('delivery estimation scales with distance and workload', () => {
  const fast = estimateDeliveryMinutes({
    distanceKm: 1.2,
    storeActiveOrders: 2,
    availableRiders: 3,
  });
  const busy = estimateDeliveryMinutes({
    distanceKm: 4.5,
    storeActiveOrders: 16,
    availableRiders: 0,
  });
  assert.ok(fast >= 10 && fast <= 15);
  assert.ok(busy > fast);
  assert.ok(haversineDistanceKm(28.367, 79.43, 28.377, 79.44) > 0);
});
