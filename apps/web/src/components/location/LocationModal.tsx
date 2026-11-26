'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, Loader2, MapPin, Navigation, Search, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export function LocationModal() {
  const { isLocationOpen, setLocationOpen, setLocation, fetchCart } = useAppStore();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isLocationOpen) return;
    setErrorMsg(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLocationOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLocationOpen, setLocationOpen]);

  if (!isLocationOpen) return null;

  const handleDetect = () => {
    setErrorMsg(null);
    setLoading(true);
    const fallbackDetect = async () => {
      try {
        const res = await apiFetch<any>('/api/locations/detect');
        if (!res.serviceable || !res.store) {
          const msg = res.message || 'Location is not serviceable yet.';
          setErrorMsg(msg);
          toast.error(msg);
          return;
        }
        setLocation({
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
        await fetchCart();
        toast.success(`Delivering to ${res.locality} in ${res.estimatedMins} mins`);
        setLocationOpen(false);
      } catch (err: any) {
        const msg = err?.message || 'Unable to detect location';
        setErrorMsg(msg);
        toast.error(msg);
      } finally {
        setLoading(false);
      }
    };

    if (!navigator.geolocation) {
      fallbackDetect();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => validateCoords(pos.coords.latitude, pos.coords.longitude),
      () => fallbackDetect(),
      { timeout: 6000 },
    );
  };

  const validateCoords = async (latitude?: number, longitude?: number, pincode?: string) => {
    try {
      setErrorMsg(null);
      setLoading(true);
      const res = await apiFetch<any>('/api/locations/validate', {
        method: 'POST',
        body: JSON.stringify({ latitude, longitude, pincode }),
      });
      if (!res.serviceable || !res.store) {
        const msg = res.message || 'Location is not serviceable yet.';
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      setLocation({
        serviceable: true,
        estimatedMins: res.estimatedMins,
        locality: res.locality,
        city: res.store.city,
        latitude: latitude ?? res.store.latitude,
        longitude: longitude ?? res.store.longitude,
        storeId: res.store.id,
        storeName: res.store.name,
        pincode: res.store.pincode,
      });
      await fetchCart();
      toast.success(`Delivering to ${res.locality} in ${res.estimatedMins} mins`);
      setLocationOpen(false);
    } catch (err: any) {
      const msg = err?.message || 'Unable to validate location';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = async (val: string) => {
    setQuery(val);
    if (val.trim().length < 2) {
      setResults([]);
      return;
    }
    try {
      const res = await apiFetch<{ results: any[] }>(
        `/api/locations/search?q=${encodeURIComponent(val.trim())}`,
      );
      setResults(res.results);
    } catch {
      setResults([]);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setLocationOpen(false);
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
    >
      <div className="relative w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
        <button
          type="button"
          onClick={() => setLocationOpen(false)}
          aria-label="Close location modal"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
        >
          <X className="h-5 w-5" />
        </button>

        <h2 className="text-lg font-bold text-gray-900">Change Location</h2>
        <p className="mt-1 text-sm text-gray-500">
          Provide your delivery location to see real-time store stock and delivery time.
        </p>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
          <button
            type="button"
            disabled={loading}
            onClick={handleDetect}
            className="flex shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Navigation className="h-4 w-4" />
            )}
            Detect my location
          </button>

          <span className="text-center text-xs font-semibold text-gray-400">OR</span>

          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setErrorMsg(null);
                handleSearch(e.target.value);
              }}
              placeholder="Search city, area or pincode (e.g. 243001)"
              className="h-10 w-full rounded-xl border border-gray-200 pl-9 pr-3 text-sm outline-none focus:border-primary"
            />
          </div>
        </div>

        {errorMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {results.length > 0 && (
          <div className="mt-4 max-h-60 divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-100">
            {results.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => validateCoords(item.latitude, item.longitude, item.pincode)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm hover:bg-green-50/60"
              >
                <MapPin className="h-4 w-4 shrink-0 text-primary" />
                <div>
                  <p className="font-semibold text-gray-900">{item.locality}</p>
                  <p className="text-xs text-gray-500">
                    {item.city} • Pincode {item.pincode}
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
