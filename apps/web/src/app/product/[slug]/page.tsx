'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AlertCircle, Clock, ShieldCheck, Truck } from 'lucide-react';
import { formatPaise } from '@zestmart/shared';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export default function ProductDetailPage() {
  const params = useParams<{ slug: string }>();
  const { location, addToCart } = useAppStore();
  const [product, setProduct] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const storeParam = location?.storeId ? `?storeId=${location.storeId}` : '';
    apiFetch(`/api/products/${params.slug}${storeParam}`)
      .then(setProduct)
      .catch((err) => setError(err?.message || 'Product not found'))
      .finally(() => setLoading(false));
  }, [params.slug, location?.storeId]);

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <div className="h-80 animate-pulse rounded-3xl bg-gray-100" />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <AlertCircle className="mx-auto h-12 w-12 text-red-400" />
        <h1 className="mt-4 text-xl font-extrabold text-gray-900">Product not found</h1>
        <p className="mt-1 text-sm text-gray-500">
          {error || 'This product may be unavailable or removed.'}
        </p>
        <Link
          href="/categories"
          className="mt-5 inline-flex rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-white hover:bg-primary/90"
        >
          Browse Categories
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="grid gap-8 md:grid-cols-2">
        <div className="overflow-hidden rounded-3xl border border-gray-200 bg-gray-50 p-6">
          <img
            src={product.imageUrl}
            alt={product.name}
            className="h-80 w-full rounded-2xl object-cover"
          />
        </div>

        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-primary">
            {product.brand} • {product.category?.name}
          </p>
          <h1 className="mt-1 text-2xl font-black text-gray-900">{product.name}</h1>
          <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-bold text-gray-700">
            <Clock className="h-3.5 w-3.5 text-primary" />
            Delivery in {location?.estimatedMins ?? 12} mins
          </div>

          <div className="mt-5 rounded-2xl border border-gray-200 bg-gray-50/70 p-4">
            <p className="text-xs font-semibold text-gray-500">Pack Size: {product.unitLabel}</p>
            <div className="mt-2 flex items-baseline gap-3">
              <span className="text-2xl font-black text-gray-900">
                {formatPaise(product.sellingPricePaise)}
              </span>
              {product.mrpPaise > product.sellingPricePaise && (
                <span className="text-sm text-gray-400 line-through">
                  MRP {formatPaise(product.mrpPaise)}
                </span>
              )}
              {product.discountPercent > 0 && (
                <span className="rounded bg-blue-600 px-2 py-0.5 text-xs font-bold text-white">
                  {product.discountPercent}% OFF
                </span>
              )}
            </div>

            <button
              type="button"
              disabled={!product.inStock}
              onClick={() =>
                addToCart(product.id, 1)
                  .then(() => toast.success('Added to cart'))
                  .catch((e) => toast.error(e.message))
              }
              className="mt-4 w-full rounded-xl bg-primary py-3 text-sm font-extrabold text-white hover:bg-primary/90 disabled:bg-gray-300"
            >
              {product.inStock ? 'Add to Cart' : 'Out of Stock'}
            </button>
          </div>

          <div className="mt-6 space-y-3 text-sm text-gray-600">
            <p>{product.description}</p>
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <Truck className="h-4 w-4 text-primary" /> Sourced directly from nearest dark store
            </div>
            <div className="flex items-center gap-2 text-xs text-gray-500">
              <ShieldCheck className="h-4 w-4 text-primary" /> 100% quality checked & fresh
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
