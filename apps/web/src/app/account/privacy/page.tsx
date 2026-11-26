'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';

export default function AccountPrivacyPage() {
  const [marketingOptIn, setMarketingOptIn] = useState(true);

  const toggle = async () => {
    const next = !marketingOptIn;
    setMarketingOptIn(next);
    try {
      await apiFetch('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ marketingOptIn: next }),
      });
      toast.success('Privacy preferences updated');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <h1 className="text-2xl font-extrabold text-gray-900">Account Privacy</h1>
      <div className="mt-6 flex items-center justify-between rounded-2xl border border-gray-200 bg-white p-5">
        <div>
          <p className="font-bold text-gray-900">Promotional Offers & Alerts</p>
          <p className="text-xs text-gray-500">Receive SMS/email updates on deals and discounts</p>
        </div>
        <button
          type="button"
          onClick={toggle}
          className={`rounded-full px-4 py-1.5 text-xs font-bold ${
            marketingOptIn ? 'bg-primary text-white' : 'bg-gray-200 text-gray-700'
          }`}
        >
          {marketingOptIn ? 'Enabled' : 'Disabled'}
        </button>
      </div>
    </div>
  );
}
