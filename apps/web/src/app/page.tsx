'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { ProductCard, ProductCardItem } from '@/components/products/ProductCard';

export default function HomePage() {
  const { location } = useAppStore();
  const [banners, setBanners] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [trending, setTrending] = useState<ProductCardItem[]>([]);
  const [bestSellers, setBestSellers] = useState<ProductCardItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const storeParam = location?.storeId ? `?storeId=${location.storeId}` : '';
    setLoading(true);
    Promise.all([
      apiFetch<any[]>('/api/banners'),
      apiFetch<any[]>('/api/categories'),
      apiFetch<{ items: ProductCardItem[] }>(`/api/products/trending${storeParam}`),
      apiFetch<{ items: ProductCardItem[] }>(`/api/products/recommended${storeParam}`),
    ])
      .then(([b, c, t, r]) => {
        setBanners(b);
        setCategories(c);
        setTrending(t.items);
        setBestSellers(r.items);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [location?.storeId]);

  const heroBanner = banners.find((b) => b.placement === 'HERO');
  const promoBanners = banners.filter((b) => b.placement === 'PROMO_STRIP');

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-6">
      {/* Hero Banner */}
      {heroBanner ? (
        <div
          className="relative overflow-hidden rounded-3xl p-6 text-white shadow-lg sm:p-10"
          style={{ backgroundColor: heroBanner.bgColor || '#0c831f' }}
        >
          <div className="relative z-10 max-w-xl">
            <span className="inline-block rounded-full bg-secondary px-3 py-1 text-xs font-extrabold text-gray-900">
              EXPRESS {location?.estimatedMins ?? 12} MIN DELIVERY
            </span>
            <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">
              {heroBanner.title}
            </h1>
            <p className="mt-2 text-sm text-white/90 sm:text-base">{heroBanner.subtitle}</p>
            <Link
              href={heroBanner.linkUrl || '/categories'}
              className="mt-5 inline-flex items-center gap-1.5 rounded-xl bg-white px-5 py-2.5 text-sm font-extrabold text-gray-900 shadow hover:bg-gray-100"
            >
              {heroBanner.ctaText || 'Shop Now'} <ChevronRight className="h-4 w-4" />
            </Link>
          </div>
          <img
            src={heroBanner.imageUrl}
            alt={heroBanner.title}
            className="pointer-events-none absolute right-0 top-0 hidden h-full w-1/2 object-cover opacity-35 sm:block"
          />
        </div>
      ) : loading ? (
        <div className="h-56 animate-pulse rounded-3xl bg-gray-100" />
      ) : null}

      {/* Promo Strip */}
      {promoBanners.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-3">
          {promoBanners.map((promo) => (
            <Link
              key={promo.id}
              href={promo.linkUrl || '/categories'}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl p-5 text-white shadow-sm transition hover:shadow-md"
              style={{ backgroundColor: promo.bgColor || '#0f766e' }}
            >
              <div className="relative z-10 max-w-[75%]">
                <h2 className="text-lg font-extrabold leading-snug">{promo.title}</h2>
                <p className="mt-1 text-xs text-white/85">{promo.subtitle}</p>
                <span className="mt-4 inline-block rounded-lg bg-gray-900/85 px-3.5 py-1.5 text-xs font-bold text-white group-hover:bg-gray-900">
                  {promo.ctaText}
                </span>
              </div>
              <img
                src={promo.imageUrl}
                alt={promo.title}
                className="pointer-events-none absolute -bottom-2 -right-2 h-28 w-28 rounded-xl object-cover opacity-80 transition group-hover:scale-105"
              />
            </Link>
          ))}
        </div>
      )}

      {/* Categories Grid */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-extrabold text-gray-900">Shop by Category</h2>
          <Link href="/categories" className="text-sm font-bold text-primary hover:underline">
            see all
          </Link>
        </div>
        {loading ? (
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-6 lg:grid-cols-8">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="h-28 animate-pulse rounded-2xl bg-gray-100" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-6 lg:grid-cols-8">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                href={`/category/${cat.slug}`}
                className="group flex flex-col items-center rounded-2xl border border-gray-100 bg-gray-50/70 p-2.5 text-center transition hover:border-primary/40 hover:bg-green-50/40"
              >
                <img
                  src={cat.imageUrl}
                  alt={cat.name}
                  className="h-16 w-16 rounded-xl object-cover transition group-hover:scale-105"
                />
                <span className="mt-2 line-clamp-2 text-xs font-semibold text-gray-800">
                  {cat.name}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Trending Products */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-extrabold text-gray-900">Trending Near You</h2>
          <Link href="/search" className="text-sm font-bold text-primary hover:underline">
            see all
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {trending.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>

      {/* Best Sellers */}
      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-extrabold text-gray-900">Daily Best Sellers</h2>
          <Link href="/categories" className="text-sm font-bold text-primary hover:underline">
            see all
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {bestSellers.map((product) => (
            <ProductCard key={product.id} product={product} />
          ))}
        </div>
      </section>
    </div>
  );
}
