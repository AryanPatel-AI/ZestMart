'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { AlertCircle, CheckCircle2, Clock, Package, Truck, XCircle } from 'lucide-react';
import { formatPaise, CANCELLABLE_STATUSES, OrderStatus } from '@zestmart/shared';
import { toast } from 'sonner';
import { API_URL, apiFetch } from '@/lib/api';

const TIMELINE_STEPS = [
  'CONFIRMED',
  'ACCEPTED',
  'PICKING',
  'PACKED',
  'ASSIGNED',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const TERMINAL_BANNER_STATUSES = ['CANCELLED', 'REFUND_PENDING', 'REFUNDED'];

export default function OrderTrackingPage() {
  const params = useParams<{ id: string }>();
  const [order, setOrder] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOrder = useCallback(() => {
    setError(null);
    apiFetch(`/api/orders/${params.id}/tracking`)
      .then((data) => {
        setOrder(data);
        setError(null);
      })
      .catch((err) => {
        setError(err?.message || 'Unable to load order tracking details');
      })
      .finally(() => setLoading(false));
  }, [params.id]);

  useEffect(() => {
    loadOrder();
    const socket = io(API_URL, { withCredentials: true });
    socket.emit('join:order', params.id);
    const onUpdate = () => loadOrder();
    socket.on('order.confirmed', onUpdate);
    socket.on('order.accepted', onUpdate);
    socket.on('order.picking', onUpdate);
    socket.on('order.packed', onUpdate);
    socket.on('delivery.assigned', onUpdate);
    socket.on('delivery.picked_up', onUpdate);
    socket.on('delivery.location_updated', onUpdate);
    socket.on('order.delivered', onUpdate);
    socket.on('order.cancelled', onUpdate);

    return () => {
      socket.disconnect();
    };
  }, [params.id, loadOrder]);

  const handleCancel = async () => {
    try {
      await apiFetch(`/api/orders/${params.id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by customer from tracking page' }),
      });
      toast.success('Order cancelled');
      loadOrder();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <div className="h-64 animate-pulse rounded-3xl bg-gray-100" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <AlertCircle className="mx-auto h-12 w-12 text-red-400" />
        <h1 className="mt-4 text-xl font-extrabold text-gray-900">Order not found</h1>
        <p className="mt-1 text-sm text-gray-500">
          {error || 'We could not find tracking information for this order.'}
        </p>
        <Link
          href="/account/orders"
          className="mt-5 inline-flex rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-white hover:bg-primary/90"
        >
          View My Orders
        </Link>
      </div>
    );
  }

  const currentIdx = TIMELINE_STEPS.indexOf(order.status);
  const canCancel = CANCELLABLE_STATUSES.includes(order.status as OrderStatus);
  const isTerminalBanner = TERMINAL_BANNER_STATUSES.includes(order.status);

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      {isTerminalBanner && (
        <div
          className={`flex items-start gap-3 rounded-2xl border p-4 ${
            order.status === 'CANCELLED'
              ? 'border-red-200 bg-red-50 text-red-800'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="text-sm font-extrabold">
              Order {order.status.replace(/_/g, ' ')}
            </p>
            <p className="mt-0.5 text-xs">
              {order.status === 'CANCELLED'
                ? 'This order has been cancelled.'
                : order.status === 'REFUND_PENDING'
                  ? 'Your refund is being processed and will reflect in your account shortly.'
                  : 'Your refund has been completed.'}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-white p-6">
        <div>
          <p className="text-xs font-bold uppercase text-primary">Order #{order.orderNumber}</p>
          <h1 className="mt-1 text-2xl font-black text-gray-900">
            Status: {order.status.replace(/_/g, ' ')}
          </h1>
          {!isTerminalBanner && (
            <p className="mt-1 flex items-center gap-1.5 text-sm text-gray-500">
              <Clock className="h-4 w-4 text-primary" /> Estimated delivery in {order.estimatedMins} mins
            </p>
          )}
        </div>
        {canCancel && (
          <button
            type="button"
            onClick={handleCancel}
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
          >
            Cancel Order
          </button>
        )}
      </div>

      {/* Live Timeline */}
      {!isTerminalBanner && (
        <div className="rounded-2xl border border-gray-200 bg-white p-6">
          <h2 className="text-base font-extrabold text-gray-900">Live Progress</h2>
          <div className="mt-4 space-y-3">
            {TIMELINE_STEPS.map((step, idx) => {
              const done = currentIdx >= idx;
              return (
                <div key={step} className="flex items-center gap-3">
                  <CheckCircle2
                    className={`h-5 w-5 ${done ? 'text-primary' : 'text-gray-200'}`}
                  />
                  <span
                    className={`text-sm font-semibold ${
                      done ? 'text-gray-900' : 'text-gray-400'
                    }`}
                  >
                    {step.replace(/_/g, ' ')}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Delivery Partner */}
      {order.delivery?.partner && (
        <div className="flex items-center justify-between rounded-2xl border border-gray-200 bg-green-50/40 p-5">
          <div className="flex items-center gap-3">
            <Truck className="h-8 w-8 text-primary" />
            <div>
              <p className="text-sm font-bold text-gray-900">
                {order.delivery.partner.user?.name || 'Delivery Partner'}
              </p>
              <p className="text-xs text-gray-600">{order.delivery.partner.user?.phone}</p>
            </div>
          </div>
          {order.delivery.currentLat && (
            <span className="rounded-lg bg-white px-3 py-1 text-xs font-semibold text-gray-600 shadow-sm">
              GPS: {order.delivery.currentLat.toFixed(4)}, {order.delivery.currentLng?.toFixed(4)}
            </span>
          )}
        </div>
      )}

      {/* Items */}
      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        <h2 className="flex items-center gap-2 text-base font-extrabold">
          <Package className="h-4 w-4 text-primary" /> Items ({order.items.length})
        </h2>
        <div className="mt-4 divide-y divide-gray-100">
          {order.items.map((item: any) => (
            <div key={item.id} className="flex items-center justify-between py-2.5 text-sm">
              <span>
                {item.productName} ({item.unitLabel}) × {item.quantity}
              </span>
              <span className="font-bold">{formatPaise(item.lineTotalPaise)}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-between border-t pt-3 text-base font-extrabold">
          <span>Total Paid</span>
          <span>{formatPaise(order.totalPaise)}</span>
        </div>
      </div>
    </div>
  );
}
