'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CheckCircle2, MapPin } from 'lucide-react';

export default function OrderSuccessPage() {
  const params = useParams<{ id: string }>();

  return (
    <div className="mx-auto max-w-lg px-4 py-16 text-center">
      <div className="rounded-3xl border border-gray-200 bg-white p-8 shadow-sm">
        <CheckCircle2 className="mx-auto h-16 w-16 text-primary" />
        <h1 className="mt-4 text-2xl font-black text-gray-900">Order Confirmed!</h1>
        <p className="mt-2 text-sm text-gray-600">
          Our dark store team is picking your fresh items right now.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link
            href={`/orders/${params.id}/track`}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-white"
          >
            <MapPin className="h-4 w-4" /> Track Order Live
          </Link>
          <Link
            href="/account/orders"
            className="inline-flex items-center justify-center rounded-xl border border-gray-200 px-6 py-3 text-sm font-bold text-gray-700"
          >
            View All Orders
          </Link>
        </div>
      </div>
    </div>
  );
}
