'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Minus, Plus, ShoppingBag, Tag, X } from 'lucide-react';
import { formatPaise } from '@zestmart/shared';
import { toast } from 'sonner';
import { useAppStore } from '@/store/useAppStore';

export function CartDrawer() {
  const { isCartOpen, setCartOpen, cart, user, location, updateCartItem, applyCoupon, setLoginOpen } =
    useAppStore();
  const [couponInput, setCouponInput] = useState('');
  const [updatingItemId, setUpdatingItemId] = useState<string | null>(null);

  if (!isCartOpen) return null;

  const handleUpdateQty = async (itemId: string, quantity: number) => {
    try {
      setUpdatingItemId(itemId);
      await updateCartItem(itemId, quantity);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update quantity');
    } finally {
      setUpdatingItemId(null);
    }
  };

  const handleApplyCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await applyCoupon(couponInput.trim() || null);
      toast.success(couponInput.trim() ? 'Coupon applied!' : 'Coupon removed');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-md flex-col bg-gray-50 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-gray-200 bg-white px-5 py-4">
          <div>
            <h2 className="text-base font-extrabold text-gray-900">My Cart</h2>
            <p className="text-xs text-gray-500">
              Delivery in {location?.estimatedMins ?? 12} minutes
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCartOpen(false)}
            aria-label="Close cart"
            className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 pb-8">
          {!user ? (
            <div className="flex flex-col items-center justify-center rounded-2xl bg-white p-8 text-center">
              <ShoppingBag className="h-12 w-12 text-gray-300" />
              <p className="mt-3 text-sm font-bold text-gray-900">
                Log in to view your cart
              </p>
              <button
                type="button"
                onClick={() => {
                  setCartOpen(false);
                  setLoginOpen(true);
                }}
                className="mt-4 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-white"
              >
                Login with Mobile OTP
              </button>
            </div>
          ) : !cart || cart.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl bg-white p-10 text-center">
              <ShoppingBag className="h-14 w-14 text-gray-300" />
              <p className="mt-3 text-base font-bold text-gray-900">
                Your cart is empty
              </p>
              <p className="mt-1 text-xs text-gray-500">
                Add fresh groceries and daily essentials to get started.
              </p>
            </div>
          ) : (
            <>
              {/* Items */}
              <div className="divide-y divide-gray-100 rounded-2xl bg-white p-3 shadow-sm">
                {cart.items.map((item) => (
                  <div key={item.id} className="flex items-center gap-3 py-3 first:pt-1 last:pb-1">
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="h-14 w-14 rounded-xl border border-gray-100 object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-gray-900">{item.name}</p>
                      <p className="text-xs text-gray-500">{item.unitLabel}</p>
                      <p className="mt-0.5 text-sm font-bold text-gray-900">
                        {formatPaise(item.unitPricePaise)}
                      </p>
                    </div>
                    <div className="flex items-center rounded-lg bg-primary text-white">
                      <button
                        type="button"
                        aria-label="Decrease quantity"
                        disabled={updatingItemId === item.id}
                        onClick={() => handleUpdateQty(item.id, item.quantity - 1)}
                        className="p-1.5 hover:bg-black/10 disabled:opacity-50"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="min-w-[24px] text-center text-xs font-bold">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label="Increase quantity"
                        disabled={updatingItemId === item.id}
                        onClick={() => handleUpdateQty(item.id, item.quantity + 1)}
                        className="p-1.5 hover:bg-black/10 disabled:opacity-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Coupon */}
              <form
                onSubmit={handleApplyCoupon}
                className="flex items-center gap-2 rounded-2xl bg-white p-3 shadow-sm"
              >
                <Tag className="h-4 w-4 shrink-0 text-primary" />
                <input
                  type="text"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                  placeholder={cart.coupon ? `Applied: ${cart.coupon.code}` : 'Coupon code (ZEST50)'}
                  className="flex-1 text-sm outline-none"
                />
                {cart.coupon ? (
                  <button
                    type="button"
                    onClick={() => applyCoupon(null)}
                    className="text-xs font-bold text-red-600"
                  >
                    Remove
                  </button>
                ) : (
                  <button type="submit" className="text-xs font-bold text-primary">
                    Apply
                  </button>
                )}
              </form>

              {/* Bill Summary */}
              <div className="space-y-2 rounded-2xl bg-white p-4 text-xs shadow-sm">
                <h3 className="text-sm font-extrabold text-gray-900">Bill Details</h3>
                <div className="flex justify-between text-gray-600">
                  <span>Items total</span>
                  <span>{formatPaise(cart.subtotalPaise)}</span>
                </div>
                {cart.couponDiscountPaise > 0 && (
                  <div className="flex justify-between font-semibold text-primary">
                    <span>Coupon discount</span>
                    <span>-{formatPaise(cart.couponDiscountPaise)}</span>
                  </div>
                )}
                <div className="flex justify-between text-gray-600">
                  <span>Delivery charge</span>
                  <span>
                    {cart.deliveryFeePaise === 0 ? (
                      <span className="font-semibold text-primary">FREE</span>
                    ) : (
                      formatPaise(cart.deliveryFeePaise)
                    )}
                  </span>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>Handling charge</span>
                  <span>{formatPaise(cart.handlingFeePaise)}</span>
                </div>
                <div className="flex justify-between border-t border-gray-100 pt-2 text-sm font-extrabold text-gray-900">
                  <span>Grand Total</span>
                  <span>{formatPaise(cart.totalPaise)}</span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer CTA */}
        {cart && cart.items.length > 0 && (
          <div className="border-t border-gray-200 bg-white p-4">
            <Link
              href="/checkout"
              onClick={() => setCartOpen(false)}
              className="flex w-full items-center justify-between rounded-xl bg-primary px-5 py-3.5 text-sm font-bold text-white shadow-md hover:bg-primary/90"
            >
              <div>
                <p className="text-base font-extrabold">{formatPaise(cart.totalPaise)}</p>
                <p className="text-[10px] font-medium opacity-90">TOTAL</p>
              </div>
              <span>Proceed to Checkout →</span>
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
