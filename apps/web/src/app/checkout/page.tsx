'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  Plus,
  QrCode,
  ShoppingBag,
  Tag,
  Wallet,
} from 'lucide-react';
import { formatPaise } from '@zestmart/shared';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export default function CheckoutPage() {
  const router = useRouter();
  const { user, cart, fetchCart, applyCoupon, setLoginOpen } = useAppStore();
  const [addresses, setAddresses] = useState<any[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [quote, setQuote] = useState<any>(null);
  const [paymentMethod, setPaymentMethod] = useState<'COD' | 'UPI_GATEWAY'>('UPI_GATEWAY');
  const [couponCode, setCouponCode] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Active UPI payment state after order creation
  const [upiSession, setUpiSession] = useState<any>(null);
  const [utrNumber, setUtrNumber] = useState('');
  const [checkingStatus, setCheckingStatus] = useState(false);

  useEffect(() => {
    if (!user) return;
    apiFetch<any[]>('/api/addresses')
      .then((list) => {
        setAddresses(list);
        const def = list.find((a) => a.isDefault) || list[0];
        if (def) setSelectedAddressId(def.id);
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    if (cart?.coupon?.code) {
      setCouponCode(cart.coupon.code);
    }
  }, [cart?.coupon?.code]);

  useEffect(() => {
    if (!selectedAddressId || !user) return;
    apiFetch('/api/orders/quote', {
      method: 'POST',
      body: JSON.stringify({
        addressId: selectedAddressId,
        couponCode: cart?.coupon?.code || couponCode.trim() || undefined,
      }),
    })
      .then(setQuote)
      .catch((err) => toast.error(err.message));
  }, [selectedAddressId, user, cart?.coupon?.code]);

  const handleApplyCoupon = async () => {
    if (!selectedAddressId) return;
    try {
      const code = couponCode.trim() || null;
      await applyCoupon(code);
      const q = await apiFetch('/api/orders/quote', {
        method: 'POST',
        body: JSON.stringify({
          addressId: selectedAddressId,
          couponCode: code || undefined,
        }),
      });
      setQuote(q);
      toast.success(code ? 'Coupon applied' : 'Coupon removed');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleRemoveCoupon = async () => {
    try {
      await applyCoupon(null);
      setCouponCode('');
      if (selectedAddressId) {
        const q = await apiFetch('/api/orders/quote', {
          method: 'POST',
          body: JSON.stringify({ addressId: selectedAddressId }),
        });
        setQuote(q);
      }
      toast.success('Coupon removed');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handlePlaceOrder = async () => {
    if (!selectedAddressId) {
      toast.error('Please select or add a delivery address');
      return;
    }
    try {
      setSubmitting(true);
      const idempotencyKey = `${user?.id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const order = await apiFetch<any>('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          addressId: selectedAddressId,
          paymentMethod,
          couponCode: couponCode.trim() || undefined,
          notes: notes.trim() || undefined,
          idempotencyKey,
        }),
      });

      if (paymentMethod === 'UPI_GATEWAY') {
        const payInit = await apiFetch<any>('/api/payments/create', {
          method: 'POST',
          body: JSON.stringify({ orderId: order.id }),
        });
        await fetchCart();
        setUpiSession(payInit);
        toast.success('UPI payment request created');
        return;
      }

      await fetchCart();
      toast.success('Order placed successfully!');
      router.push(`/order-success/${order.id}`);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!upiSession) return;
    const trimmedUtr = utrNumber.trim();
    if (!/^[A-Za-z0-9]{10,24}$/.test(trimmedUtr)) {
      toast.error('Enter a valid UTR (10-24 alphanumeric characters)');
      return;
    }
    try {
      setCheckingStatus(true);
      const res = await apiFetch<any>('/api/payments/utr', {
        method: 'POST',
        body: JSON.stringify({ orderId: upiSession.orderId, utrNumber: trimmedUtr }),
      });
      toast.success(res.message);
      router.push(`/orders/${upiSession.orderId}/track`);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleCheckGatewayStatus = async () => {
    if (!upiSession) return;
    try {
      setCheckingStatus(true);
      const res = await apiFetch<any>(`/api/payments/check/${upiSession.orderId}`);
      if (res.verified) {
        toast.success('Payment verified!');
        router.push(`/order-success/${upiSession.orderId}`);
      } else {
        toast.info(res.message || 'Payment still pending');
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setCheckingStatus(false);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-xl font-extrabold">Login required for checkout</h1>
        <button
          type="button"
          onClick={() => setLoginOpen(true)}
          className="mt-4 rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-white"
        >
          Login with Mobile OTP
        </button>
      </div>
    );
  }

  if (upiSession) {
    return (
      <div className="mx-auto max-w-lg px-4 py-12">
        <div className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-green-50 p-3 text-primary">
              <QrCode className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-black text-gray-900">Complete UPI Payment</h1>
              <p className="text-xs text-gray-500">
                Order #{upiSession.orderNumber} • {formatPaise(upiSession.amountPaise)}
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-2xl border border-green-100 bg-green-50/50 p-4 text-sm">
            <p className="text-xs font-semibold text-gray-500">Pay to Merchant UPI ID</p>
            <p className="mt-1 font-mono text-base font-extrabold text-primary">
              {upiSession.merchantUpiId}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href={upiSession.upiIntent}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-white"
              >
                Pay via UPI App <ExternalLink className="h-3.5 w-3.5" />
              </a>
              {upiSession.paymentUrl && (
                <a
                  href={upiSession.paymentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-primary bg-white px-4 py-2.5 text-xs font-bold text-primary"
                >
                  Open UPI Gateway Checkout <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          </div>

          <form onSubmit={handleSubmitUtr} className="mt-5 space-y-3">
            <label className="block text-xs font-bold text-gray-700">
              Already paid? Enter 12-digit UPI UTR / Reference Number
            </label>
            <div className="flex gap-2">
              <input
                required
                minLength={10}
                maxLength={24}
                pattern="[A-Za-z0-9]{10,24}"
                value={utrNumber}
                onChange={(e) => setUtrNumber(e.target.value)}
                placeholder="e.g. 432198765432"
                className="h-10 flex-1 rounded-xl border border-gray-200 px-3 text-sm outline-none focus:border-primary"
              />
              <button
                type="submit"
                disabled={checkingStatus}
                className="rounded-xl bg-gray-900 px-4 text-xs font-bold text-white"
              >
                Submit UTR
              </button>
            </div>
            <p className="text-[11px] text-gray-500">
              Must be 10-24 alphanumeric characters from your UPI app payment receipt.
            </p>
          </form>

          <div className="mt-4 flex items-center justify-between border-t pt-4">
            <button
              type="button"
              onClick={handleCheckGatewayStatus}
              disabled={checkingStatus}
              className="text-xs font-bold text-primary hover:underline"
            >
              Verify Payment Status
            </button>
            <Link
              href={`/orders/${upiSession.orderId}/track`}
              className="text-xs font-semibold text-gray-500 hover:text-gray-900"
            >
              Go to Order Tracking →
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!upiSession && cart && cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <ShoppingBag className="mx-auto h-12 w-12 text-gray-300" />
        <h1 className="mt-4 text-xl font-extrabold text-gray-900">Your cart is empty</h1>
        <p className="mt-1 text-sm text-gray-500">
          Add fresh groceries and daily essentials before checking out.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-white hover:bg-primary/90"
        >
          Browse Groceries
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-2xl font-extrabold text-gray-900">Checkout</h1>
      <div className="mt-6 grid gap-6 md:grid-cols-3">
        <div className="space-y-6 md:col-span-2">
          {/* Delivery Address */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-extrabold">
                <MapPin className="h-4 w-4 text-primary" /> Delivery Address
              </h2>
              <Link
                href="/account/addresses/new"
                className="flex items-center gap-1 text-xs font-bold text-primary"
              >
                <Plus className="h-3.5 w-3.5" /> Add New
              </Link>
            </div>

            {addresses.length === 0 ? (
              <div className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
                No saved addresses found.{' '}
                <Link href="/account/addresses/new" className="font-bold underline">
                  Add a delivery address
                </Link>
              </div>
            ) : (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {addresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => setSelectedAddressId(addr.id)}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      selectedAddressId === addr.id
                        ? 'border-primary bg-green-50/50 ring-2 ring-primary/20'
                        : 'border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold uppercase text-primary">
                        {addr.label}
                      </span>
                      {selectedAddressId === addr.id && (
                        <CheckCircle2 className="h-4 w-4 text-primary" />
                      )}
                    </div>
                    <p className="mt-1 text-sm font-bold text-gray-900">{addr.recipientName}</p>
                    <p className="mt-0.5 text-xs text-gray-600">
                      {addr.houseNo}, {addr.street}, {addr.locality}, {addr.city} - {addr.pincode}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Payment Method */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <h2 className="text-base font-extrabold">Payment Method</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('UPI_GATEWAY')}
                className={`flex items-center gap-3 rounded-xl border p-4 text-left ${
                  paymentMethod === 'UPI_GATEWAY'
                    ? 'border-primary bg-green-50/50 ring-2 ring-primary/20'
                    : 'border-gray-200'
                }`}
              >
                <QrCode className="h-5 w-5 text-primary" />
                <div>
                  <p className="text-sm font-bold">UPI Gateway (Zero Fee)</p>
                  <p className="text-xs text-gray-500">GPay, PhonePe, Paytm, Amazon Pay</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('COD')}
                className={`flex items-center gap-3 rounded-xl border p-4 text-left ${
                  paymentMethod === 'COD'
                    ? 'border-primary bg-green-50/50 ring-2 ring-primary/20'
                    : 'border-gray-200'
                }`}
              >
                <Wallet className="h-5 w-5 text-primary" />
                <div>
                  <p className="text-sm font-bold">Cash on Delivery</p>
                  <p className="text-xs text-gray-500">Pay via cash or UPI at doorstep</p>
                </div>
              </button>
            </div>

            <div className="mt-4">
              <label className="text-xs font-semibold text-gray-600">
                Delivery Instructions (optional)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Leave at door, ring bell once"
                className="mt-1 h-10 w-full rounded-xl border border-gray-200 px-3 text-sm outline-none focus:border-primary"
              />
            </div>
          </div>
        </div>

        {/* Summary */}
        <div className="h-fit space-y-4 rounded-2xl border border-gray-200 bg-white p-5">
          <h2 className="text-base font-extrabold">Bill Summary</h2>

          {cart && cart.items.length > 0 && (
            <div className="max-h-48 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-100 bg-gray-50/60 px-3">
              {cart.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-gray-900">{item.name}</p>
                    <p className="text-[11px] text-gray-500">
                      {item.unitLabel} × {item.quantity}
                    </p>
                  </div>
                  <span className="shrink-0 font-bold text-gray-900">
                    {formatPaise(item.lineTotalPaise)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {cart?.coupon ? (
            <div className="flex items-center justify-between rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-xs">
              <span className="flex items-center gap-1.5 font-bold text-primary">
                <Tag className="h-3.5 w-3.5" /> Applied: {cart.coupon.code}
              </span>
              <button
                type="button"
                onClick={handleRemoveCoupon}
                className="font-bold text-red-600 hover:underline"
              >
                Remove
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <input
                type="text"
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                placeholder="Coupon (ZEST50)"
                className="h-9 flex-1 rounded-lg border border-gray-200 px-2.5 text-xs outline-none"
              />
              <button
                type="button"
                onClick={handleApplyCoupon}
                className="rounded-lg bg-gray-900 px-3 text-xs font-bold text-white"
              >
                Apply
              </button>
            </div>
          )}

          <div className="space-y-2 text-sm text-gray-600">
            <div className="flex justify-between">
              <span>Items ({quote?.itemCount ?? cart?.itemCount ?? 0})</span>
              <span>{formatPaise(quote?.subtotalPaise ?? cart?.subtotalPaise ?? 0)}</span>
            </div>
            {(quote?.couponDiscountPaise ?? 0) > 0 && (
              <div className="flex justify-between font-semibold text-primary">
                <span>Coupon Discount</span>
                <span>-{formatPaise(quote.couponDiscountPaise)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Delivery Fee</span>
              <span>
                {(quote?.deliveryFeePaise ?? cart?.deliveryFeePaise ?? 0) === 0
                  ? 'FREE'
                  : formatPaise(quote?.deliveryFeePaise ?? cart?.deliveryFeePaise ?? 0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Handling Fee</span>
              <span>{formatPaise(quote?.handlingFeePaise ?? cart?.handlingFeePaise ?? 0)}</span>
            </div>
            <div className="flex justify-between border-t pt-2 text-base font-extrabold text-gray-900">
              <span>To Pay</span>
              <span>{formatPaise(quote?.totalPaise ?? cart?.totalPaise ?? 0)}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting || !selectedAddressId}
            onClick={handlePlaceOrder}
            className="flex h-12 w-full items-center justify-center rounded-xl bg-primary text-sm font-extrabold text-white hover:bg-primary/90 disabled:bg-gray-300"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Place Order'}
          </button>
        </div>
      </div>
    </div>
  );
}
