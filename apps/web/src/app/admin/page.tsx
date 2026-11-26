'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Download, Image as ImageIcon, MapPin, Package, Plus, Store, Tag, Trash2, Users } from 'lucide-react';
import { formatPaise, ORDER_TRANSITIONS, OrderStatus } from '@zestmart/shared';
import { toast } from 'sonner';
import { API_URL, apiFetch } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

type Tab =
  | 'overview'
  | 'orders'
  | 'products'
  | 'inventory'
  | 'coupons'
  | 'stores'
  | 'banners'
  | 'customers';

const ORDER_FILTER_TABS = [
  'ALL',
  'PENDING_PAYMENT',
  'CONFIRMED',
  'ACCEPTED',
  'PICKING',
  'PACKED',
  'ASSIGNED',
  'DELIVERED',
  'CANCELLED',
] as const;

export default function AdminDashboardPage() {
  const { user, setLoginOpen } = useAppStore();
  const [tab, setTab] = useState<Tab>('overview');
  const [orderFilter, setOrderFilter] = useState<string>('ALL');
  const [dashboard, setDashboard] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any[]>([]);
  const [partners, setPartners] = useState<any[]>([]);
  const [coupons, setCoupons] = useState<any[]>([]);
  const [stores, setStores] = useState<any[]>([]);
  const [banners, setBanners] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [exporting, setExporting] = useState(false);

  const [newProduct, setNewProduct] = useState({
    name: '',
    brand: '',
    categoryId: '',
    unitLabel: '500 g',
    mrpInr: '50',
    sellingPriceInr: '45',
    availableQty: 50,
    imageUrl: 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=400&q=80',
  });

  const [newCoupon, setNewCoupon] = useState({
    code: '',
    description: '',
    type: 'FLAT' as 'FLAT' | 'PERCENTAGE',
    discountInput: '50',
    minOrderInr: '199',
    maxDiscountInr: '',
    expiresAt: '',
  });

  const [newBanner, setNewBanner] = useState({
    title: '',
    subtitle: '',
    ctaText: 'Shop Now',
    imageUrl: 'https://images.unsplash.com/photo-1542838132-92c53300491e?w=800&q=80',
    linkUrl: '/categories',
    placement: 'HERO',
  });

  const loadAll = useCallback(() => {
    if (!user) return;
    Promise.all([
      apiFetch('/api/admin/dashboard'),
      apiFetch<any[]>('/api/admin/orders'),
      apiFetch<any[]>('/api/admin/products'),
      apiFetch<any[]>('/api/categories'),
      apiFetch<any[]>('/api/admin/inventory'),
      apiFetch<any[]>('/api/admin/delivery-partners'),
      apiFetch<any[]>('/api/admin/coupons'),
      apiFetch<any[]>('/api/admin/stores'),
      apiFetch<any[]>('/api/admin/banners'),
      apiFetch<any[]>('/api/admin/customers'),
    ])
      .then(([d, o, p, c, inv, rp, cp, st, bn, cust]) => {
        setDashboard(d);
        setOrders(o);
        setProducts(p);
        setCategories(c);
        if (c[0] && !newProduct.categoryId) {
          setNewProduct((prev) => ({ ...prev, categoryId: c[0].id }));
        }
        setInventory(inv);
        setPartners(rp);
        setCoupons(cp);
        setStores(st);
        setBanners(bn);
        setCustomers(cust);
      })
      .catch((err) => toast.error(err.message));
  }, [user, newProduct.categoryId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-xl font-extrabold">Admin Authentication Required</h1>
        <p className="mt-1 text-sm text-gray-500">
          Login with your registered Shop Owner mobile number, or create a Shop Owner account.
        </p>
        <div className="mt-4 flex justify-center gap-3">
          <button
            type="button"
            onClick={() => setLoginOpen(true)}
            className="rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-white"
          >
            Login
          </button>
          <Link
            href="/shop-register"
            className="rounded-xl border border-primary px-5 py-2.5 text-sm font-bold text-primary"
          >
            Register Shop Owner
          </Link>
        </div>
      </div>
    );
  }

  if (user.role !== 'ADMIN' && user.role !== 'STAFF') {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center text-sm text-red-600">
        Access denied. Admin or Staff role required.
      </div>
    );
  }

  const handleOrderStatus = async (orderId: string, status: string) => {
    try {
      await apiFetch(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      toast.success(`Order updated to ${status}`);
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleVerifyUpiPayment = async (orderId: string) => {
    try {
      await apiFetch('/api/payments/admin-verify', {
        method: 'POST',
        body: JSON.stringify({ orderId }),
      });
      toast.success('UPI payment verified & order confirmed');
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleAssignRider = async (orderId: string, partnerId: string) => {
    if (!partnerId) return;
    try {
      await apiFetch(`/api/admin/orders/${orderId}/assign`, {
        method: 'POST',
        body: JSON.stringify({ partnerId }),
      });
      toast.success('Delivery partner assigned');
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const mrpPaise = Math.round(Number(newProduct.mrpInr) * 100);
      const sellingPricePaise = Math.round(Number(newProduct.sellingPriceInr) * 100);
      if (!Number.isFinite(mrpPaise) || mrpPaise <= 0 || !Number.isFinite(sellingPricePaise) || sellingPricePaise <= 0) {
        toast.error('Enter valid MRP and selling price in ₹');
        return;
      }
      await apiFetch('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          name: newProduct.name,
          brand: newProduct.brand,
          categoryId: newProduct.categoryId,
          unitLabel: newProduct.unitLabel,
          mrpPaise,
          sellingPricePaise,
          availableQty: newProduct.availableQty,
          imageUrl: newProduct.imageUrl,
        }),
      });
      toast.success('Product created');
      setNewProduct((prev) => ({ ...prev, name: '', brand: '' }));
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleToggleProductActive = async (product: any) => {
    try {
      await apiFetch(`/api/admin/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !product.isActive }),
      });
      toast.success(product.isActive ? 'Product deactivated' : 'Product activated');
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    try {
      await apiFetch(`/api/admin/products/${productId}`, {
        method: 'DELETE',
      });
      toast.success('Product deleted');
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const discountValue =
        newCoupon.type === 'FLAT'
          ? Math.round(Number(newCoupon.discountInput) * 100)
          : Math.round(Number(newCoupon.discountInput));
      const minOrderPaise = Math.round(Number(newCoupon.minOrderInr || 0) * 100);
      const maxDiscountPaise = newCoupon.maxDiscountInr
        ? Math.round(Number(newCoupon.maxDiscountInr) * 100)
        : undefined;

      await apiFetch('/api/admin/coupons', {
        method: 'POST',
        body: JSON.stringify({
          code: newCoupon.code.trim().toUpperCase(),
          description: newCoupon.description.trim(),
          type: newCoupon.type,
          discountValue,
          minOrderPaise,
          maxDiscountPaise,
          expiresAt: newCoupon.expiresAt || undefined,
        }),
      });
      toast.success('Coupon created');
      setNewCoupon({
        code: '',
        description: '',
        type: 'FLAT',
        discountInput: '50',
        minOrderInr: '199',
        maxDiscountInr: '',
        expiresAt: '',
      });
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleCreateBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/banners', {
        method: 'POST',
        body: JSON.stringify(newBanner),
      });
      toast.success('Banner created');
      setNewBanner((prev) => ({ ...prev, title: '', subtitle: '' }));
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleExportCsv = async () => {
    try {
      setExporting(true);
      const token =
        typeof window !== 'undefined' ? localStorage.getItem('zm_token') : null;
      const headers: Record<string, string> = {};
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(`${API_URL}/api/admin/reports/sales.csv`, {
        headers,
        credentials: 'include',
      });
      if (!res.ok) {
        throw new Error(`Failed to export CSV (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'zestmart-sales.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success('Sales CSV downloaded');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to export CSV');
    } finally {
      setExporting(false);
    }
  };

  const handleUpdateStock = async (invId: string, qty: number) => {
    try {
      await apiFetch(`/api/admin/inventory/${invId}`, {
        method: 'PATCH',
        body: JSON.stringify({ availableQty: qty }),
      });
      toast.success('Stock updated');
      loadAll();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-gray-900">ZestMart Admin Console</h1>
          <p className="text-xs text-gray-500">Manage dark stores, catalog, inventory, orders & riders</p>
        </div>
        <button
          type="button"
          disabled={exporting}
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-60"
        >
          <Download className="h-4 w-4 text-primary" />{' '}
          {exporting ? 'Exporting...' : 'Export Sales CSV'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        {(
          ['overview', 'orders', 'products', 'inventory', 'coupons', 'stores', 'banners', 'customers'] as Tab[]
        ).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-xl px-4 py-2 text-xs font-bold capitalize transition ${
              tab === t ? 'bg-primary text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'overview' && dashboard && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <Package className="h-5 w-5 text-primary" />
            <p className="mt-2 text-xs text-gray-500">Total Orders</p>
            <p className="text-2xl font-black">{dashboard.totalOrders}</p>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <Tag className="h-5 w-5 text-primary" />
            <p className="mt-2 text-xs text-gray-500">Gross Revenue</p>
            <p className="text-2xl font-black">{formatPaise(dashboard.totalRevenuePaise)}</p>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <Users className="h-5 w-5 text-primary" />
            <p className="mt-2 text-xs text-gray-500">Customers</p>
            <p className="text-2xl font-black">{dashboard.totalCustomers}</p>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <Store className="h-5 w-5 text-amber-500" />
            <p className="mt-2 text-xs text-gray-500">Low Stock Alerts</p>
            <p className="text-2xl font-black">{dashboard.lowStockCount}</p>
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {ORDER_FILTER_TABS.map((statusTab) => {
              const count =
                statusTab === 'ALL'
                  ? orders.length
                  : orders.filter((o) => o.status === statusTab).length;
              return (
                <button
                  key={statusTab}
                  type="button"
                  onClick={() => setOrderFilter(statusTab)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    orderFilter === statusTab
                      ? 'bg-gray-900 text-white'
                      : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  {statusTab.replace(/_/g, ' ')} ({count})
                </button>
              );
            })}
          </div>

          <div className="space-y-3">
            {orders
              .filter((o) => orderFilter === 'ALL' || o.status === orderFilter)
              .map((order) => {
            const nextStatuses = ORDER_TRANSITIONS[order.status as OrderStatus] || [];
            return (
              <div key={order.id} className="rounded-2xl border border-gray-200 bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-extrabold">
                      #{order.orderNumber} • {order.status}
                    </p>
                    <p className="text-xs text-gray-500">
                      {order.user?.name || order.user?.phone} • {formatPaise(order.totalPaise)} •{' '}
                      {order.paymentMethod}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {order.status === 'PENDING_PAYMENT' && order.paymentMethod === 'UPI_GATEWAY' && (
                      <button
                        type="button"
                        onClick={() => handleVerifyUpiPayment(order.id)}
                        className="rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        Verify UPI ({order.payments?.[0]?.utrNumber || 'UTR'})
                      </button>
                    )}
                    {nextStatuses.map((ns) => (
                      <button
                        key={ns}
                        type="button"
                        onClick={() => handleOrderStatus(order.id, ns)}
                        className="rounded-lg bg-primary px-2.5 py-1 text-[11px] font-bold text-white"
                      >
                        → {ns}
                      </button>
                    ))}

                    <select
                      defaultValue={order.delivery?.partnerId || ''}
                      onChange={(e) => handleAssignRider(order.id, e.target.value)}
                      className="rounded-lg border border-gray-200 px-2 py-1 text-xs"
                    >
                      <option value="">Assign Rider...</option>
                      {partners.map((rp) => (
                        <option key={rp.id} value={rp.id}>
                          {rp.user?.name || rp.user?.phone}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}

      {tab === 'products' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleCreateProduct}
            className="h-fit space-y-3 rounded-2xl border border-gray-200 bg-white p-5"
          >
            <h2 className="flex items-center gap-1.5 text-base font-extrabold">
              <Plus className="h-4 w-4 text-primary" /> Add New Product
            </h2>
            <input
              required
              placeholder="Product Name"
              value={newProduct.name}
              onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })}
              className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm"
            />
            <input
              required
              placeholder="Brand"
              value={newProduct.brand}
              onChange={(e) => setNewProduct({ ...newProduct, brand: e.target.value })}
              className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm"
            />
            <select
              value={newProduct.categoryId}
              onChange={(e) => setNewProduct({ ...newProduct, categoryId: e.target.value })}
              className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <input
              required
              type="url"
              placeholder="Image URL (https://...)"
              value={newProduct.imageUrl}
              onChange={(e) => setNewProduct({ ...newProduct, imageUrl: e.target.value })}
              className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-gray-500">
                  MRP (₹)
                </label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="1"
                  placeholder="MRP (₹)"
                  value={newProduct.mrpInr}
                  onChange={(e) => setNewProduct({ ...newProduct, mrpInr: e.target.value })}
                  className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-gray-500">
                  Selling Price (₹)
                </label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="1"
                  placeholder="Selling Price (₹)"
                  value={newProduct.sellingPriceInr}
                  onChange={(e) =>
                    setNewProduct({ ...newProduct, sellingPriceInr: e.target.value })
                  }
                  className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="Unit (e.g. 500 g)"
                value={newProduct.unitLabel}
                onChange={(e) => setNewProduct({ ...newProduct, unitLabel: e.target.value })}
                className="h-9 rounded-lg border border-gray-200 px-3 text-sm"
              />
              <input
                type="number"
                placeholder="Initial Stock"
                value={newProduct.availableQty}
                onChange={(e) =>
                  setNewProduct({ ...newProduct, availableQty: Number(e.target.value) })
                }
                className="h-9 rounded-lg border border-gray-200 px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              className="h-10 w-full rounded-xl bg-primary text-sm font-bold text-white"
            >
              Create Product
            </button>
          </form>

          <div className="space-y-2 lg:col-span-2">
            {products.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-3"
              >
                <div className="flex items-center gap-3">
                  <img
                    src={p.images?.[0]?.imageUrl}
                    alt={p.name}
                    className="h-11 w-11 rounded-lg object-cover"
                  />
                  <div>
                    <p className="text-sm font-bold">{p.name}</p>
                    <p className="text-xs text-gray-500">
                      {p.category?.name} • {p.unitLabel} •{' '}
                      {formatPaise(p.prices?.[0]?.sellingPricePaise ?? 0)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      p.isActive ? 'bg-green-100 text-primary' : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {p.isActive ? 'ACTIVE' : 'INACTIVE'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleToggleProductActive(p)}
                    className="rounded-lg border border-gray-200 px-2.5 py-1 text-[11px] font-bold text-gray-700 hover:bg-gray-50"
                  >
                    {p.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteProduct(p.id)}
                    aria-label={`Delete ${p.name}`}
                    className="rounded-lg border border-red-200 bg-red-50 p-1.5 text-red-600 hover:bg-red-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'inventory' && (
        <div className="space-y-2">
          {inventory.map((inv) => (
            <div
              key={inv.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-3"
            >
              <div>
                <p className="text-sm font-bold">{inv.product?.name}</p>
                <p className="text-xs text-gray-500">
                  {inv.store?.name} • Reserved: {inv.reservedQty}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold">Stock: {inv.availableQty}</span>
                <button
                  type="button"
                  onClick={() => handleUpdateStock(inv.id, inv.availableQty + 20)}
                  className="rounded-lg bg-primary px-3 py-1 text-xs font-bold text-white"
                >
                  +20 Restock
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'coupons' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleCreateCoupon}
            className="h-fit space-y-3 rounded-2xl border border-gray-200 bg-white p-5"
          >
            <h2 className="flex items-center gap-1.5 text-base font-extrabold">
              <Plus className="h-4 w-4 text-primary" /> Create Coupon
            </h2>
            <input
              required
              placeholder="Code (e.g. ZEST50)"
              value={newCoupon.code}
              onChange={(e) =>
                setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })
              }
              className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm"
            />
            <input
              required
              placeholder="Description"
              value={newCoupon.description}
              onChange={(e) => setNewCoupon({ ...newCoupon, description: e.target.value })}
              className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newCoupon.type}
                onChange={(e) =>
                  setNewCoupon({
                    ...newCoupon,
                    type: e.target.value as 'FLAT' | 'PERCENTAGE',
                  })
                }
                className="h-9 rounded-lg border border-gray-200 px-3 text-sm"
              >
                <option value="FLAT">FLAT (₹)</option>
                <option value="PERCENTAGE">PERCENTAGE (%)</option>
              </select>
              <input
                required
                type="number"
                min="1"
                placeholder={newCoupon.type === 'FLAT' ? 'Discount (₹)' : 'Discount (%)'}
                value={newCoupon.discountInput}
                onChange={(e) =>
                  setNewCoupon({ ...newCoupon, discountInput: e.target.value })
                }
                className="h-9 rounded-lg border border-gray-200 px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min="0"
                placeholder="Min Order (₹)"
                value={newCoupon.minOrderInr}
                onChange={(e) => setNewCoupon({ ...newCoupon, minOrderInr: e.target.value })}
                className="h-9 rounded-lg border border-gray-200 px-3 text-sm"
              />
              <input
                type="number"
                min="0"
                placeholder="Max Discount (₹)"
                value={newCoupon.maxDiscountInr}
                onChange={(e) =>
                  setNewCoupon({ ...newCoupon, maxDiscountInr: e.target.value })
                }
                className="h-9 rounded-lg border border-gray-200 px-3 text-sm"
              />
            </div>
            <input
              type="date"
              value={newCoupon.expiresAt}
              onChange={(e) => setNewCoupon({ ...newCoupon, expiresAt: e.target.value })}
              className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm"
            />
            <button
              type="submit"
              className="h-10 w-full rounded-xl bg-primary text-sm font-bold text-white"
            >
              Create Coupon
            </button>
          </form>

          <div className="grid gap-3 sm:grid-cols-2 lg:col-span-2">
            {coupons.map((c) => (
              <div key={c.id} className="rounded-2xl border border-gray-200 bg-white p-4">
                <div className="flex items-center justify-between">
                  <p className="text-base font-black text-primary">{c.code}</p>
                  <span className="rounded-full bg-green-50 px-2.5 py-0.5 text-[10px] font-bold text-primary">
                    {c.type === 'FLAT'
                      ? `${formatPaise(c.discountValue)} OFF`
                      : `${c.discountValue}% OFF`}
                  </span>
                </div>
                <p className="mt-1 text-xs text-gray-600">{c.description}</p>
                <p className="mt-2 text-[11px] text-gray-400">
                  Min order: {formatPaise(c.minOrderPaise || 0)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'stores' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {stores.map((s) => (
            <div key={s.id} className="rounded-2xl border border-gray-200 bg-white p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Store className="h-4 w-4 text-primary" />
                  <h3 className="text-sm font-extrabold text-gray-900">{s.name}</h3>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                    s.isActive ? 'bg-green-100 text-primary' : 'bg-gray-100 text-gray-500'
                  }`}
                >
                  {s.isActive ? 'ACTIVE' : 'INACTIVE'}
                </span>
              </div>
              <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-600">
                <MapPin className="h-3.5 w-3.5 text-gray-400" />
                {s.city} • Pincode {s.pincode} ({s.code})
              </p>
              <div className="mt-3 flex items-center justify-between border-t border-gray-100 pt-3 text-xs text-gray-500">
                <span>{s.serviceableAreas?.length ?? 0} serviceable areas</span>
                <span className="font-bold text-gray-700">{s._count?.orders ?? 0} orders</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'banners' && (
        <div className="grid gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleCreateBanner}
            className="h-fit space-y-3 rounded-2xl border border-gray-200 bg-white p-5"
          >
            <h2 className="flex items-center gap-1.5 text-base font-extrabold">
              <ImageIcon className="h-4 w-4 text-primary" /> Add Banner
            </h2>
            <input
              required
              placeholder="Title"
              value={newBanner.title}
              onChange={(e) => setNewBanner({ ...newBanner, title: e.target.value })}
              className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm"
            />
            <input
              placeholder="Subtitle"
              value={newBanner.subtitle}
              onChange={(e) => setNewBanner({ ...newBanner, subtitle: e.target.value })}
              className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm"
            />
            <input
              required
              type="url"
              placeholder="Image URL"
              value={newBanner.imageUrl}
              onChange={(e) => setNewBanner({ ...newBanner, imageUrl: e.target.value })}
              className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="CTA Text"
                value={newBanner.ctaText}
                onChange={(e) => setNewBanner({ ...newBanner, ctaText: e.target.value })}
                className="h-9 rounded-lg border border-gray-200 px-3 text-sm"
              />
              <input
                placeholder="Link URL"
                value={newBanner.linkUrl}
                onChange={(e) => setNewBanner({ ...newBanner, linkUrl: e.target.value })}
                className="h-9 rounded-lg border border-gray-200 px-3 text-sm"
              />
            </div>
            <select
              value={newBanner.placement}
              onChange={(e) => setNewBanner({ ...newBanner, placement: e.target.value })}
              className="h-9 w-full rounded-lg border border-gray-200 px-3 text-sm"
            >
              <option value="HERO">HERO</option>
              <option value="PROMO">PROMO</option>
            </select>
            <button
              type="submit"
              className="h-10 w-full rounded-xl bg-primary text-sm font-bold text-white"
            >
              Create Banner
            </button>
          </form>

          <div className="grid gap-3 sm:grid-cols-2 lg:col-span-2">
            {banners.map((b) => (
              <div
                key={b.id}
                className="overflow-hidden rounded-2xl border border-gray-200 bg-white"
              >
                <img
                  src={b.imageUrl}
                  alt={b.title}
                  className="h-28 w-full object-cover"
                />
                <div className="p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-extrabold text-gray-900">{b.title}</p>
                    <span className="rounded bg-gray-100 px-2 py-0.5 text-[10px] font-bold text-gray-600">
                      {b.placement}
                    </span>
                  </div>
                  {b.subtitle && (
                    <p className="mt-1 text-xs text-gray-500">{b.subtitle}</p>
                  )}
                  <p className="mt-2 text-[11px] font-semibold text-primary">
                    {b.ctaText} → {b.linkUrl}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'customers' && (
        <div className="space-y-2">
          {customers.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between rounded-xl border border-gray-200 bg-white p-3 text-sm"
            >
              <div>
                <p className="font-bold">{c.name || 'Customer'}</p>
                <p className="text-xs text-gray-500">{c.phone}</p>
              </div>
              <span className="text-xs font-semibold text-gray-600">
                {c._count?.orders ?? 0} orders
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
