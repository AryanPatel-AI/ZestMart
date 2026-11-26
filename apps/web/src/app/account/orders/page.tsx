'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, RotateCcw } from 'lucide-react';
import { formatPaise } from '@zestmart/shared';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export default function MyOrdersPage() {
  const router = useRouter();
  const { user, fetchCart, setCartOpen } = useAppStore();
  const [orders, setOrders] = useState<any[]>([]);

  useEffect(() => {
    if (!user) return;
    apiFetch<any[]>('/api/orders').then(setOrders).catch(() => {});
  }, [user]);

  const handleReorder = async (orderId: string) => {
    try {
      await apiFetch(`/api/orders/${orderId}/reorder`, { method: 'POST' });
      await fetchCart();
      setCartOpen(true);
      toast.success('Items added to cart');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-2xl font-extrabold text-gray-900">My Orders</h1>
      <div className="mt-6 space-y-4">
        {orders.length === 0 ? (
          <div className="rounded-2xl border border-gray-200 bg-gray-50 p-10 text-center text-sm text-gray-500">
            You haven&apos;t placed any orders yet.
          </div>
        ) : (
          orders.map((order) => (
            <div
              key={order.id}
              className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="h-5 w-5 text-primary" />
                  <div>
                    <p className="text-sm font-extrabold text-gray-900">
                      {order.status.replace(/_/g, ' ')} • {order.orderNumber}
                    </p>
                    <p className="text-xs text-gray-500">
                      {formatPaise(order.totalPaise)} •{' '}
                      {new Date(order.createdAt).toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleReorder(order.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-bold text-gray-700 hover:bg-gray-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Reorder
                  </button>
                  <Link
                    href={`/orders/${order.id}/track`}
                    onClick={() => router.push(`/orders/${order.id}/track`)}
                    className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white"
                  >
                    Track <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {order.items.map((item: any) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-2 rounded-xl border border-gray-100 bg-gray-50 px-2.5 py-1.5 text-xs"
                  >
                    {item.imageUrl && (
                      <img
                        src={item.imageUrl}
                        alt={item.productName}
                        className="h-7 w-7 rounded object-cover"
                      />
                    )}
                    <span className="font-medium text-gray-800">
                      {item.productName} × {item.quantity}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
