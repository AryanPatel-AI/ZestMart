'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  LogOut,
  MapPin,
  Package,
  Search,
  Shield,
  ShoppingCart,
  Store,
  Truck,
  User,
} from 'lucide-react';
import { formatPaise } from '@zestmart/shared';
import { useAppStore } from '@/store/useAppStore';
import { apiFetch } from '@/lib/api';

export function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const searchRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);
  const {
    user,
    location,
    cart,
    setCartOpen,
    setLoginOpen,
    setLocationOpen,
    fetchMe,
    detectDefaultLocation,
    logout,
  } = useAppStore();

  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  useEffect(() => {
    setSuggestions([]);
    setAccountMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    const handleMouseDown = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSuggestions([]);
      }
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSuggestions([]);
        setAccountMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    fetchMe();
    detectDefaultLocation();
  }, [fetchMe, detectDefaultLocation]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<{ items: any[] }>(
          `/api/products/search?q=${encodeURIComponent(trimmed)}`,
        );
        setSuggestions(res.items.slice(0, 5));
      } catch {
        setSuggestions([]);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSuggestions([]);
    if (query.trim()) {
      router.push(`/search?q=${encodeURIComponent(query.trim())}`);
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-gray-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 sm:gap-6">
        {/* Logo */}
        <Link href="/" className="flex shrink-0 items-center gap-1.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-secondary font-black text-primary shadow-sm">
            Z
          </div>
          <span className="text-xl font-extrabold tracking-tight text-gray-900">
            zest<span className="text-primary">mart</span>
          </span>
        </Link>

        {/* Delivery Location Selector */}
        <button
          type="button"
          onClick={() => setLocationOpen(true)}
          className="hidden min-w-[190px] max-w-[260px] flex-col items-start rounded-lg px-2 py-1 text-left transition hover:bg-gray-50 md:flex"
        >
          <span className="text-sm font-extrabold text-gray-900">
            Delivery in {location?.estimatedMins ?? 12} minutes
          </span>
          <span className="flex w-full items-center gap-1 text-xs text-gray-500">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
            <span className="truncate">
              {location?.locality || 'Select your delivery location'}
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0" />
          </span>
        </button>

        {/* Search Bar */}
        <div ref={searchRef} className="relative flex-1">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Search "milk", "bread", "tomatoes"...'
              className="h-11 w-full rounded-xl border border-gray-200 bg-gray-50 pl-10 pr-4 text-sm text-gray-900 outline-none transition focus:border-primary focus:bg-white focus:ring-2 focus:ring-primary/15"
            />
          </form>

          {suggestions.length > 0 && (
            <div className="absolute left-0 right-0 top-12 z-50 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg">
              {suggestions.map((item) => (
                <Link
                  key={item.id}
                  href={`/product/${item.slug}`}
                  onClick={() => setSuggestions([])}
                  className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-gray-50"
                >
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="h-9 w-9 rounded-md object-cover"
                  />
                  <div className="flex-1 truncate">
                    <p className="truncate font-medium text-gray-900">{item.name}</p>
                    <p className="text-xs text-gray-500">{item.unitLabel}</p>
                  </div>
                  <span className="font-semibold text-gray-900">
                    {formatPaise(item.sellingPricePaise)}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Account / Login */}
        <div ref={accountRef} className="relative shrink-0">
          {user ? (
            <button
              type="button"
              onClick={() => setAccountMenuOpen((o) => !o)}
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-100"
            >
              <User className="h-4 w-4 text-primary" />
              <span className="hidden sm:inline">Account</span>
              <ChevronDown className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setLoginOpen(true)}
              className="rounded-lg px-3 py-2 text-sm font-semibold text-gray-800 hover:bg-gray-100"
            >
              Login
            </button>
          )}

          {accountMenuOpen && user && (
            <div className="absolute right-0 top-12 z-50 w-64 rounded-2xl border border-gray-200 bg-white p-2 shadow-xl">
              <div className="border-b border-gray-100 px-3 py-2.5">
                <p className="text-sm font-bold text-gray-900">My Account</p>
                <p className="text-xs text-gray-500">{user.phone}</p>
              </div>
              <div className="py-1 text-sm">
                <Link
                  href="/account/orders"
                  onClick={() => setAccountMenuOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-gray-700 hover:bg-gray-50"
                >
                  <Package className="h-4 w-4 text-gray-400" /> My Orders
                </Link>
                <Link
                  href="/account/addresses"
                  onClick={() => setAccountMenuOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-gray-700 hover:bg-gray-50"
                >
                  <MapPin className="h-4 w-4 text-gray-400" /> Saved Addresses
                </Link>
                <Link
                  href="/account/profile"
                  onClick={() => setAccountMenuOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-gray-700 hover:bg-gray-50"
                >
                  <User className="h-4 w-4 text-gray-400" /> Profile & Privacy
                </Link>
                {(user.role === 'ADMIN' || user.role === 'STAFF') && (
                  <Link
                    href="/admin"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 font-semibold text-primary hover:bg-green-50"
                  >
                    <Store className="h-4 w-4" /> Admin Dashboard
                  </Link>
                )}
                {(user.role === 'DELIVERY_PARTNER' || user.role === 'ADMIN') && (
                  <Link
                    href="/delivery"
                    onClick={() => setAccountMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-lg px-3 py-2 font-semibold text-amber-700 hover:bg-amber-50"
                  >
                    <Truck className="h-4 w-4" /> Delivery Partner
                  </Link>
                )}
                <Link
                  href="/account/privacy"
                  onClick={() => setAccountMenuOpen(false)}
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-gray-700 hover:bg-gray-50"
                >
                  <Shield className="h-4 w-4 text-gray-400" /> Account Privacy
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    logout();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-red-600 hover:bg-red-50"
                >
                  <LogOut className="h-4 w-4" /> Log Out
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Cart Button */}
        <button
          type="button"
          onClick={() => setCartOpen(true)}
          className="flex shrink-0 items-center gap-2 rounded-xl bg-primary px-3.5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-primary/90"
        >
          <ShoppingCart className="h-4 w-4" />
          {cart && cart.itemCount > 0 ? (
            <div className="flex flex-col items-start leading-tight">
              <span className="text-[11px] font-medium">{cart.itemCount} items</span>
              <span className="text-xs font-extrabold">{formatPaise(cart.totalPaise)}</span>
            </div>
          ) : (
            <span>My Cart</span>
          )}
        </button>
      </div>

      {/* Mobile Location Bar */}
      <button
        type="button"
        onClick={() => setLocationOpen(true)}
        className="flex w-full items-center justify-between border-t border-gray-100 bg-gray-50 px-4 py-2 text-xs md:hidden"
      >
        <span className="flex items-center gap-1.5 truncate font-medium text-gray-700">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
          {location?.locality || 'Select delivery location'}
        </span>
        <span className="shrink-0 font-bold text-primary">
          {location?.estimatedMins ?? 12} mins
        </span>
      </button>
    </header>
  );
}
