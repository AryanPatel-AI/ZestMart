'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Home, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';

export default function SavedAddressesPage() {
  const [addresses, setAddresses] = useState<any[]>([]);

  const load = () => {
    apiFetch<any[]>('/api/addresses').then(setAddresses).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const setDefault = async (id: string) => {
    await apiFetch(`/api/addresses/${id}/default`, { method: 'PATCH' });
    toast.success('Default address updated');
    load();
  };

  const remove = async (id: string) => {
    await apiFetch(`/api/addresses/${id}`, { method: 'DELETE' });
    toast.success('Address deleted');
    load();
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-extrabold text-gray-900">My Addresses</h1>
        <Link
          href="/account/addresses/new"
          className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white"
        >
          <Plus className="h-4 w-4" /> Add new address
        </Link>
      </div>

      <div className="mt-6 space-y-3">
        {addresses.map((addr) => (
          <div
            key={addr.id}
            className="flex items-start justify-between rounded-2xl border border-gray-200 bg-white p-4"
          >
            <div className="flex items-start gap-3">
              <div className="rounded-xl bg-amber-50 p-2.5 text-amber-600">
                <Home className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-gray-900">{addr.label}</span>
                  {addr.isDefault && (
                    <span className="rounded bg-green-100 px-2 py-0.5 text-[10px] font-bold text-primary">
                      DEFAULT
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-gray-600">
                  {addr.houseNo}, {addr.building ? `${addr.building}, ` : ''}
                  {addr.street}, {addr.locality}, {addr.city} - {addr.pincode}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {!addr.isDefault && (
                <button
                  type="button"
                  onClick={() => setDefault(addr.id)}
                  className="rounded-lg border border-gray-200 px-3 py-1 text-xs font-semibold hover:bg-gray-50"
                >
                  Set Default
                </button>
              )}
              <button
                type="button"
                onClick={() => remove(addr.id)}
                className="p-1.5 text-gray-400 hover:text-red-600"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
