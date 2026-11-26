'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Loader2, MapPin, Navigation, Search } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

function NewAddressInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isOnboarding = searchParams.get('onboarding') === '1';
  const { user, location, setLocation } = useAppStore();

  const [detecting, setDetecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [areaQuery, setAreaQuery] = useState('');
  const [areaResults, setAreaResults] = useState<any[]>([]);

  const [form, setForm] = useState({
    label: 'Home',
    recipientName: '',
    phone: '',
    houseNo: '',
    building: '',
    street: '',
    landmark: '',
    locality: 'Madhinath',
    city: 'Bareilly',
    pincode: '243001',
    latitude: 28.367,
    longitude: 79.4304,
    isDefault: true,
  });

  // Pre-fill from logged-in user and currently selected location
  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      recipientName: prev.recipientName || user?.name || '',
      phone: prev.phone || (user?.phone ? user.phone.replace(/^\+91/, '') : ''),
      locality: location?.locality?.split(',')[0]?.trim() || prev.locality,
      city: location?.city || prev.city,
      pincode: location?.pincode || prev.pincode,
      latitude: location?.latitude ?? prev.latitude,
      longitude: location?.longitude ?? prev.longitude,
    }));
  }, [user, location]);

  const applyLocationResult = (res: any, lat?: number, lng?: number) => {
    if (!res.serviceable || !res.store) {
      toast.error(res.message || 'This GPS location is outside our delivery area.');
      return;
    }
    const nextLat = lat ?? res.store.latitude;
    const nextLng = lng ?? res.store.longitude;
    const localityName = res.locality?.split(',')[0]?.trim() || res.store.city;

    setForm((prev) => ({
      ...prev,
      locality: localityName,
      city: res.store.city,
      pincode: res.store.pincode,
      latitude: nextLat,
      longitude: nextLng,
    }));

    setLocation({
      serviceable: true,
      estimatedMins: res.estimatedMins,
      locality: res.locality,
      city: res.store.city,
      latitude: nextLat,
      longitude: nextLng,
      storeId: res.store.id,
      storeName: res.store.name,
      pincode: res.store.pincode,
    });

    toast.success(`Address filled from location: ${res.locality}`);
  };

  const handleUseCurrentLocation = () => {
    setDetecting(true);
    const runDetect = async (lat?: number, lng?: number) => {
      try {
        const qs = lat !== undefined && lng !== undefined ? `?lat=${lat}&lng=${lng}` : '';
        const res = await apiFetch<any>(`/api/locations/detect${qs}`);
        applyLocationResult(res, lat, lng);
      } catch (err: any) {
        toast.error(err.message || 'Unable to detect location');
      } finally {
        setDetecting(false);
      }
    };

    if (!navigator.geolocation) {
      runDetect();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => runDetect(pos.coords.latitude, pos.coords.longitude),
      () => runDetect(),
      { timeout: 6000 },
    );
  };

  const handleAreaSearch = async (val: string) => {
    setAreaQuery(val);
    if (val.trim().length < 2) {
      setAreaResults([]);
      return;
    }
    try {
      const res = await apiFetch<{ results: any[] }>(
        `/api/locations/search?q=${encodeURIComponent(val.trim())}`,
      );
      setAreaResults(res.results);
    } catch {
      setAreaResults([]);
    }
  };

  const handlePickArea = async (item: any) => {
    setAreaResults([]);
    setAreaQuery(item.locality);
    setForm((prev) => ({
      ...prev,
      locality: item.locality.split(',')[0]?.trim() || item.locality,
      city: item.city,
      pincode: item.pincode,
      latitude: item.latitude,
      longitude: item.longitude,
    }));
    toast.success(`Selected ${item.locality} (${item.pincode})`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      await apiFetch('/api/addresses', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      toast.success('Delivery address saved!');
      router.push(isOnboarding ? '/' : '/account/addresses');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">
            {isOnboarding ? 'Complete Your Delivery Address' : 'Add Delivery Address'}
          </h1>
          {isOnboarding && (
            <p className="mt-1 text-xs text-gray-500">
              Add your address once for fast doorstep delivery.
            </p>
          )}
        </div>
        {!isOnboarding && (
          <Link href="/checkout" className="text-xs font-bold text-primary hover:underline">
            ← Back to Checkout
          </Link>
        )}
      </div>

      {/* Take address from current location or search */}
      <div className="mt-5 space-y-3 rounded-2xl border border-green-200 bg-green-50/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-xs font-bold text-gray-800">
            <MapPin className="h-4 w-4 text-primary" /> Auto-fill from Location
          </span>
          <button
            type="button"
            disabled={detecting}
            onClick={handleUseCurrentLocation}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white hover:bg-primary/90 disabled:opacity-60"
          >
            {detecting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Navigation className="h-3.5 w-3.5" />
            )}
            Use Current GPS Location
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={areaQuery}
            onChange={(e) => handleAreaSearch(e.target.value)}
            placeholder="Or search area / pincode to auto-fill..."
            className="h-9 w-full rounded-xl border border-gray-200 bg-white pl-9 pr-3 text-xs outline-none focus:border-primary"
          />
          {areaResults.length > 0 && (
            <div className="absolute left-0 right-0 top-10 z-20 max-h-44 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg">
              {areaResults.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePickArea(item)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs hover:bg-green-50"
                >
                  <MapPin className="h-3.5 w-3.5 text-primary" />
                  <span>
                    <strong>{item.locality}</strong> ({item.pincode})
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-4 space-y-4 rounded-2xl border border-gray-200 bg-white p-6"
      >
        <div className="flex gap-2">
          {['Home', 'Work', 'Other'].map((lbl) => (
            <button
              key={lbl}
              type="button"
              onClick={() => setForm({ ...form, label: lbl })}
              className={`rounded-lg px-4 py-1.5 text-xs font-bold ${
                form.label === lbl
                  ? 'bg-primary text-white'
                  : 'border border-gray-200 text-gray-600'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <input
          required
          placeholder="Recipient Full Name"
          value={form.recipientName}
          onChange={(e) => setForm({ ...form, recipientName: e.target.value })}
          className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
        />
        <input
          required
          placeholder="10-digit Mobile Number"
          value={form.phone}
          onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
          className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
        />
        <div className="grid grid-cols-2 gap-3">
          <input
            required
            placeholder="House / Flat No."
            value={form.houseNo}
            onChange={(e) => setForm({ ...form, houseNo: e.target.value })}
            className="h-10 rounded-xl border border-gray-200 px-3 text-sm"
          />
          <input
            placeholder="Building / Apartment"
            value={form.building}
            onChange={(e) => setForm({ ...form, building: e.target.value })}
            className="h-10 rounded-xl border border-gray-200 px-3 text-sm"
          />
        </div>
        <input
          required
          placeholder="Street / Sector"
          value={form.street}
          onChange={(e) => setForm({ ...form, street: e.target.value })}
          className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
        />
        <input
          placeholder="Nearby Landmark"
          value={form.landmark}
          onChange={(e) => setForm({ ...form, landmark: e.target.value })}
          className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
        />
        <div className="grid grid-cols-3 gap-3">
          <input
            required
            placeholder="Locality"
            value={form.locality}
            onChange={(e) => setForm({ ...form, locality: e.target.value })}
            className="h-10 rounded-xl border border-gray-200 px-3 text-sm"
          />
          <input
            required
            placeholder="City"
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
            className="h-10 rounded-xl border border-gray-200 px-3 text-sm"
          />
          <input
            required
            placeholder="Pincode"
            value={form.pincode}
            onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })}
            className="h-10 rounded-xl border border-gray-200 px-3 text-sm"
          />
        </div>

        <div className="flex items-center gap-3">
          <Link
            href={isOnboarding ? '/' : '/account/addresses'}
            className="flex h-11 items-center justify-center rounded-xl border border-gray-200 px-5 text-sm font-bold text-gray-700 hover:bg-gray-50"
          >
            {isOnboarding ? 'Skip for now' : 'Cancel'}
          </Link>
          <button
            type="submit"
            disabled={saving}
            className="flex h-11 flex-1 items-center justify-center rounded-xl bg-primary text-sm font-extrabold text-white hover:bg-primary/90 disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save Address'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function NewAddressPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm">Loading address form...</div>}>
      <NewAddressInner />
    </Suspense>
  );
}
