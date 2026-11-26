'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { ProductCard, ProductCardItem } from '@/components/products/ProductCard';

function SearchResultsInner() {
  const searchParams = useSearchParams();
  const q = searchParams.get('q') || '';
  const { location } = useAppStore();
  const [items, setItems] = useState<ProductCardItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const storeParam = location?.storeId ? `&storeId=${location.storeId}` : '';
    setLoading(true);
    apiFetch<{ items: ProductCardItem[] }>(
      `/api/products/search?q=${encodeURIComponent(q)}${storeParam}`,
    )
      .then((res) => setItems(res.items))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [q, location?.storeId]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <h1 className="text-xl font-extrabold text-gray-900">
        {q ? `Search results for "${q}"` : 'All Products'}
      </h1>
      {loading ? (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-60 animate-pulse rounded-2xl bg-gray-100" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-gray-200 bg-gray-50 p-10 text-center text-sm text-gray-500">
          No matching products found.
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {items.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm">Loading search...</div>}>
      <SearchResultsInner />
    </Suspense>
  );
}
