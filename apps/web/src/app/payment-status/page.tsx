import Link from 'next/link';

export default function PaymentStatusPage() {
  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center">
      <h1 className="text-2xl font-extrabold text-gray-900">Payment Status</h1>
      <p className="mt-2 text-sm text-gray-600">
        Check your recent order status and payment verification in My Orders.
      </p>
      <Link
        href="/account/orders"
        className="mt-5 inline-block rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-white"
      >
        Go to My Orders
      </Link>
    </div>
  );
}
