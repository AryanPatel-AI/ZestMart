'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, MapPin, Navigation, Truck, X } from 'lucide-react';
import { formatPaise } from '@zestmart/shared';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export default function DeliveryPartnerPage() {
  const { user, setLoginOpen } = useAppStore();
  const [data, setData] = useState<any>(null);
  const [earnings, setEarnings] = useState<any>(null);

  const load = useCallback(() => {
    if (!user) return;
    Promise.all([
      apiFetch('/api/delivery/orders'),
      apiFetch('/api/delivery/earnings'),
    ])
      .then(([ordersData, earningsData]) => {
        setData(ordersData);
        setEarnings(earningsData);
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleAvailability = async () => {
    const next = !data?.partner?.isAvailable;
    await apiFetch('/api/delivery/availability', {
      method: 'PATCH',
      body: JSON.stringify({ isAvailable: next }),
    });
    toast.success(next ? 'You are now ONLINE' : 'You are now OFFLINE');
    load();
  };

  const respond = async (orderId: string, accept: boolean) => {
    await apiFetch(`/api/delivery/orders/${orderId}/accept`, {
      method: 'POST',
      body: JSON.stringify({ accept }),
    });
    toast.success(accept ? 'Assignment accepted' : 'Assignment rejected');
    load();
  };

  const updateStatus = async (orderId: string, status: string) => {
    try {
      await apiFetch(`/api/delivery/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(`Marked ${status.replace(/_/g, ' ')}`);
      load();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const pushLocation = (orderId: string) => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(async (pos) => {
      await apiFetch(`/api/delivery/orders/${orderId}/location`, {
        method: 'POST',
        body: JSON.stringify({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        }),
      });
      toast.success('Live GPS location updated');
    });
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <Truck className="mx-auto h-12 w-12 text-primary" />
        <h1 className="mt-3 text-xl font-extrabold">Delivery Partner Portal</h1>
        <p className="mt-1 text-sm text-gray-500">Login with your registered rider phone (+918888888888 in dev)</p>
        <button
          type="button"
          onClick={() => setLoginOpen(true)}
          className="mt-4 rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-white"
        >
          Login
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-gray-200 bg-white p-6">
        <div>
          <h1 className="text-2xl font-black text-gray-900">Delivery Partner Dashboard</h1>
          <p className="text-sm text-gray-500">
            {user.name || user.phone} • Completed Deliveries: {earnings?.completedCount ?? 0}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-xs text-gray-500">Total Earnings</p>
            <p className="text-lg font-black text-primary">
              {formatPaise(earnings?.totalEarningsPaise ?? 0)}
            </p>
          </div>
          <button
            type="button"
            onClick={toggleAvailability}
            className={`rounded-xl px-4 py-2 text-xs font-extrabold ${
              data?.partner?.isAvailable
                ? 'bg-primary text-white'
                : 'bg-gray-200 text-gray-700'
            }`}
          >
            {data?.partner?.isAvailable ? 'ONLINE' : 'OFFLINE'}
          </button>
        </div>
      </div>

      <div className="space-y-4">
        <h2 className="text-lg font-extrabold text-gray-900">Assigned Deliveries</h2>
        {!data?.deliveries?.length ? (
          <div className="rounded-2xl border border-gray-200 bg-gray-50 p-8 text-center text-sm text-gray-500">
            No deliveries assigned right now.
          </div>
        ) : (
          data.deliveries.map((d: any) => {
            const addr = d.order.addressSnapshot || {};
            return (
              <div key={d.id} className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-extrabold text-gray-900">
                      Order #{d.order.orderNumber} • {d.order.status}
                    </p>
                    <p className="mt-1 flex items-center gap-1 text-xs text-gray-600">
                      <MapPin className="h-3.5 w-3.5 text-primary" />
                      {addr.houseNo}, {addr.street}, {addr.locality} ({addr.pincode})
                    </p>
                  </div>
                  <span className="rounded-lg bg-green-50 px-3 py-1 text-xs font-bold text-primary">
                    Payout: {formatPaise(d.payoutPaise)}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {d.status === 'ASSIGNED' && (
                    <>
                      <button
                        type="button"
                        onClick={() => respond(d.orderId, true)}
                        className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white"
                      >
                        <Check className="h-3.5 w-3.5" /> Accept
                      </button>
                      <button
                        type="button"
                        onClick={() => respond(d.orderId, false)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-600"
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </button>
                    </>
                  )}
                  {d.order.status === 'ASSIGNED' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(d.orderId, 'PICKED_UP')}
                      className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Mark Picked Up
                    </button>
                  )}
                  {d.order.status === 'PICKED_UP' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(d.orderId, 'OUT_FOR_DELIVERY')}
                      className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Out for Delivery
                    </button>
                  )}
                  {d.order.status === 'OUT_FOR_DELIVERY' && (
                    <button
                      type="button"
                      onClick={() => updateStatus(d.orderId, 'DELIVERED')}
                      className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Confirm Delivered
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => pushLocation(d.orderId)}
                    className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-700"
                  >
                    <Navigation className="h-3.5 w-3.5" /> Share GPS
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
