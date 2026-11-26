'use client';

import Link from 'next/link';
import { Clock, Minus, Plus } from 'lucide-react';
import { formatPaise } from '@zestmart/shared';
import { toast } from 'sonner';
import { useAppStore } from '@/store/useAppStore';

export interface ProductCardItem {
  id: string;
  name: string;
  slug: string;
  brand: string;
  unitLabel: string;
  imageUrl: string;
  mrpPaise: number;
  sellingPricePaise: number;
  discountPercent: number;
  availableQty: number;
  inStock: boolean;
}

export function ProductCard({ product }: { product: ProductCardItem }) {
  const { cart, location, addToCart, updateCartItem } = useAppStore();
  const cartItem = cart?.items.find((i) => i.productId === product.id);

  const handleAdd = async () => {
    try {
      await addToCart(product.id, 1);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleStep = async (nextQty: number) => {
    if (!cartItem) return;
    try {
      await updateCartItem(cartItem.id, nextQty);
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="group relative flex flex-col justify-between rounded-2xl border border-gray-200 bg-white p-3 transition hover:border-primary/40 hover:shadow-md">
      {product.discountPercent > 0 && (
        <span className="absolute left-2.5 top-2.5 z-10 rounded-md bg-blue-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
          {product.discountPercent}% OFF
        </span>
      )}

      <div>
        <Link href={`/product/${product.slug}`} className="block overflow-hidden rounded-xl bg-gray-50">
          <img
            src={product.imageUrl || 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=400&q=80'}
            alt={product.name}
            className="h-36 w-full object-cover transition duration-300 group-hover:scale-105"
          />
        </Link>

        <div className="mt-2.5 inline-flex items-center gap-1 rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-bold text-gray-700">
          <Clock className="h-2.5 w-2.5 text-primary" />
          {location?.estimatedMins ?? 12} MINS
        </div>

        <Link href={`/product/${product.slug}`}>
          <h3 className="mt-1.5 line-clamp-2 min-h-[36px] text-sm font-semibold text-gray-900">
            {product.name}
          </h3>
        </Link>
        <p className="mt-1 text-xs text-gray-500">{product.unitLabel}</p>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-extrabold text-gray-900">
            {formatPaise(product.sellingPricePaise)}
          </p>
          {product.mrpPaise > product.sellingPricePaise && (
            <p className="text-[11px] text-gray-400 line-through">
              {formatPaise(product.mrpPaise)}
            </p>
          )}
        </div>

        {!product.inStock ? (
          <span className="rounded-lg border border-gray-200 bg-gray-100 px-2.5 py-1.5 text-[11px] font-bold text-gray-400">
            Out of stock
          </span>
        ) : cartItem ? (
          <div className="flex items-center rounded-lg bg-primary text-white shadow-sm">
            <button
              type="button"
              onClick={() => handleStep(cartItem.quantity - 1)}
              aria-label="Decrease quantity"
              className="px-2 py-1.5 hover:bg-black/10"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[20px] text-center text-xs font-bold">
              {cartItem.quantity}
            </span>
            <button
              type="button"
              onClick={() => handleStep(cartItem.quantity + 1)}
              aria-label="Increase quantity"
              className="px-2 py-1.5 hover:bg-black/10"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleAdd}
            className="rounded-lg border border-primary bg-green-50/70 px-4 py-1.5 text-xs font-extrabold text-primary transition hover:bg-primary hover:text-white"
          >
            ADD
          </button>
        )}
      </div>
    </div>
  );
}
