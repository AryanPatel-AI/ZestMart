'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { ProductCard, ProductCardItem } from '@/components/products/ProductCard';

export default function CategoryDetailPage() {
  const params = useParams<{ slug: string }>();
  const { location } = useAppStore();
  const [products, setProducts] = useState<ProductCardItem[]>([]);
  const [sort, setSort] = useState('newest');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const storeParam = location?.storeId ? `&storeId=${location.storeId}` : '';
    setLoading(true);
    apiFetch<{ items: ProductCardItem[] }>(
      `/api/products?category=${params.slug}&sort=${sort}${storeParam}`,
    )
      .then((res) => setProducts(res.items))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [params.slug, sort, location?.storeId]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-extrabold capitalize text-gray-900">
          {String(params.slug).replace(/-/g, ' ')}
        </h1>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="rounded-xl border border-gray-200 px-3 py-2 text-sm font-medium outline-none"
        >
          <option value="newest">Relevance</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="name">Name (A-Z)</option>
        </select>
      </div>

      {loading ? (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-60 animate-pulse rounded-2xl bg-gray-100" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-gray-200 bg-gray-50 p-10 text-center text-sm text-gray-500">
          No products found in this category.
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      )}
    </div>
  );
}
