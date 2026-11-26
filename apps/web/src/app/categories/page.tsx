'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';

export default function CategoriesPage() {
  const [categories, setCategories] = useState<any[]>([]);

  useEffect(() => {
    apiFetch<any[]>('/api/categories').then(setCategories).catch(() => {});
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8">
      <h1 className="text-2xl font-extrabold text-gray-900">All Categories</h1>
      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {categories.map((cat) => (
          <Link
            key={cat.id}
            href={`/category/${cat.slug}`}
            className="flex flex-col items-center rounded-2xl border border-gray-200 bg-white p-4 text-center transition hover:border-primary hover:shadow-md"
          >
            <img
              src={cat.imageUrl}
              alt={cat.name}
              className="h-24 w-24 rounded-xl object-cover"
            />
            <span className="mt-3 text-sm font-bold text-gray-900">{cat.name}</span>
            <span className="mt-1 text-xs text-gray-500">
              {cat._count?.products ?? 0}{' '}
              {(cat._count?.products ?? 0) === 1 ? 'item' : 'items'}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
