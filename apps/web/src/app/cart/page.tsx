'use client';

import Link from 'next/link';
import { Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { formatPaise } from '@zestmart/shared';
import { useAppStore } from '@/store/useAppStore';

export default function CartPage() {
  const { cart, user, updateCartItem, setLoginOpen } = useAppStore();

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <ShoppingBag className="mx-auto h-14 w-14 text-gray-300" />
        <h1 className="mt-4 text-xl font-extrabold">Please login to view your cart</h1>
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

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <ShoppingBag className="mx-auto h-14 w-14 text-gray-300" />
        <h1 className="mt-4 text-xl font-extrabold">Your cart is empty</h1>
        <Link
          href="/"
          className="mt-4 inline-block rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-white"
        >
          Browse Groceries
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-2xl font-extrabold text-gray-900">Shopping Cart</h1>
      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <div className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white p-4 md:col-span-2">
          {cart.items.map((item) => (
            <div key={item.id} className="flex items-center gap-4 py-4 first:pt-0 last:pb-0">
              <img
                src={item.imageUrl}
                alt={item.name}
                className="h-16 w-16 rounded-xl object-cover"
              />
              <div className="flex-1">
                <p className="font-semibold text-gray-900">{item.name}</p>
                <p className="text-xs text-gray-500">{item.unitLabel}</p>
                <p className="mt-1 font-bold text-gray-900">{formatPaise(item.unitPricePaise)}</p>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center rounded-lg bg-primary text-white">
                  <button
                    type="button"
                    onClick={() => updateCartItem(item.id, item.quantity - 1)}
                    className="p-1.5"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="min-w-[24px] text-center text-xs font-bold">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateCartItem(item.id, item.quantity + 1)}
                    className="p-1.5"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => updateCartItem(item.id, 0)}
                  className="p-1.5 text-gray-400 hover:text-red-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="h-fit space-y-3 rounded-2xl border border-gray-200 bg-white p-5">
          <h2 className="text-base font-extrabold">Order Summary</h2>
          <div className="space-y-2 text-sm text-gray-600">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{formatPaise(cart.subtotalPaise)}</span>
            </div>
            <div className="flex justify-between">
              <span>Delivery Fee</span>
              <span>{cart.deliveryFeePaise === 0 ? 'FREE' : formatPaise(cart.deliveryFeePaise)}</span>
            </div>
            <div className="flex justify-between">
              <span>Handling Fee</span>
              <span>{formatPaise(cart.handlingFeePaise)}</span>
            </div>
            <div className="flex justify-between border-t pt-2 text-base font-extrabold text-gray-900">
              <span>Total</span>
              <span>{formatPaise(cart.totalPaise)}</span>
            </div>
          </div>
          <Link
            href="/checkout"
            className="block w-full rounded-xl bg-primary py-3 text-center text-sm font-bold text-white hover:bg-primary/90"
          >
            Proceed to Checkout
          </Link>
        </div>
      </div>
    </div>
  );
}
