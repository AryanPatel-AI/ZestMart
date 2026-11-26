'use client';

import { create } from 'zustand';
import { apiFetch } from '@/lib/api';

export interface UserInfo {
  id: string;
  name: string | null;
  phone: string;
  email: string | null;
  role: 'CUSTOMER' | 'ADMIN' | 'STAFF' | 'DELIVERY_PARTNER';
}

export interface SelectedLocation {
  serviceable: boolean;
  estimatedMins: number;
  locality: string;
  city?: string;
  latitude?: number;
  longitude?: number;
  storeId: string;
  storeName: string;
  pincode?: string;
}

export interface CartItemData {
  id: string;
  productId: string;
  variantId?: string | null;
  name: string;
  slug: string;
  brand: string;
  unitLabel: string;
  imageUrl: string;
  quantity: number;
  mrpPaise: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  availableQty: number;
  inStock: boolean;
}

export interface CartSummary {
  id: string;
  storeId: string;
  storeName: string;
  freeDeliveryAbovePaise: number;
  coupon: { code: string; description: string; discountPaise: number } | null;
  items: CartItemData[];
  itemCount: number;
  mrpTotalPaise: number;
  subtotalPaise: number;
  productSavingsPaise: number;
  couponDiscountPaise: number;
  deliveryFeePaise: number;
  handlingFeePaise: number;
  taxPaise: number;
  totalPaise: number;
}

interface AppState {
  user: UserInfo | null;
  authLoaded: boolean;
  location: SelectedLocation | null;
  cart: CartSummary | null;
  isCartOpen: boolean;
  isLoginOpen: boolean;
  isLocationOpen: boolean;
  setCartOpen: (open: boolean) => void;
  setLoginOpen: (open: boolean) => void;
  setLocationOpen: (open: boolean) => void;
  setUser: (user: UserInfo | null) => void;
  setLocation: (loc: SelectedLocation) => void;
  fetchMe: () => Promise<void>;
  fetchCart: () => Promise<void>;
  detectDefaultLocation: () => Promise<void>;
  addToCart: (productId: string, quantity?: number) => Promise<void>;
  updateCartItem: (itemId: string, quantity: number) => Promise<void>;
  applyCoupon: (code: string | null) => Promise<void>;
  logout: () => Promise<void>;
}

export const useAppStore = create<AppState>((set, get) => ({
  user: null,
  authLoaded: false,
  location: null,
  cart: null,
  isCartOpen: false,
  isLoginOpen: false,
  isLocationOpen: false,

  setCartOpen: (open) => set({ isCartOpen: open }),
  setLoginOpen: (open) => set({ isLoginOpen: open }),
  setLocationOpen: (open) => set({ isLocationOpen: open }),
  setUser: (user) => set({ user, authLoaded: true }),

  setLocation: (loc) => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('zm_location', JSON.stringify(loc));
    }
    set({ location: loc });
  },

  fetchMe: async () => {
    try {
      const user = await apiFetch<UserInfo>('/api/auth/me');
      set({ user, authLoaded: true });
      await get().fetchCart();
    } catch {
      set({ user: null, authLoaded: true });
    }
  },

  detectDefaultLocation: async () => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('zm_location');
      if (saved) {
        try {
          set({ location: JSON.parse(saved) });
          return;
        } catch {
          // ignore corrupted storage
        }
      }
    }
    try {
      const res = await apiFetch<any>('/api/locations/detect');
      if (res.serviceable && res.store) {
        get().setLocation({
          serviceable: true,
          estimatedMins: res.estimatedMins,
          locality: res.locality,
          city: res.store.city,
          latitude: res.store.latitude,
          longitude: res.store.longitude,
          storeId: res.store.id,
          storeName: res.store.name,
          pincode: res.store.pincode,
        });
      }
    } catch {
      // ignore initial detection failure
    }
  },

  fetchCart: async () => {
    if (!get().user) return;
    try {
      const storeId = get().location?.storeId;
      const qs = storeId ? `?storeId=${storeId}` : '';
      const cart = await apiFetch<CartSummary>(`/api/cart${qs}`);
      set({ cart });
    } catch {
      // ignore
    }
  },

  addToCart: async (productId, quantity = 1) => {
    if (!get().user) {
      set({ isLoginOpen: true });
      return;
    }
    const storeId = get().location?.storeId;
    const qs = storeId ? `?storeId=${storeId}` : '';
    const cart = await apiFetch<CartSummary>(`/api/cart/items${qs}`, {
      method: 'POST',
      body: JSON.stringify({ productId, quantity }),
    });
    set({ cart });
  },

  updateCartItem: async (itemId, quantity) => {
    const cart = await apiFetch<CartSummary>(`/api/cart/items/${itemId}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    });
    set({ cart });
  },

  applyCoupon: async (code) => {
    const storeId = get().location?.storeId;
    const cart = await apiFetch<CartSummary>('/api/cart/coupon', {
      method: 'POST',
      body: JSON.stringify({ code, storeId }),
    });
    set({ cart });
  },

  logout: async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    if (typeof window !== 'undefined') {
      localStorage.removeItem('zm_token');
    }
    set({ user: null, cart: null });
  },
}));
