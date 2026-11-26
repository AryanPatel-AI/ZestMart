'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';

export default function LoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      toast.error('Enter a valid 10-digit mobile number');
      return;
    }
    try {
      setLoading(true);
      const res = await apiFetch<any>('/api/auth/send-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim() }),
      });
      if (typeof window !== 'undefined') {
        sessionStorage.setItem('zm_otp_phone', phone.trim());
        if (res.devHint) sessionStorage.setItem('zm_otp_hint', res.devHint);
      }
      router.push('/verify-otp');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-16">
      <div className="w-full rounded-3xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-2xl font-black text-primary">
          Z
        </div>
        <h1 className="mt-4 text-2xl font-extrabold text-gray-900">Login to ZestMart</h1>
        <p className="mt-1 text-sm text-gray-500">Enter your mobile number to receive an OTP</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="flex items-center rounded-xl border border-gray-300 px-3.5 py-2.5">
            <span className="mr-2 text-sm font-bold text-gray-700">+91</span>
            <input
              type="tel"
              maxLength={10}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
              placeholder="10-digit mobile number"
              className="w-full text-sm outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading || phone.length !== 10}
            className="flex h-11 w-full items-center justify-center rounded-xl bg-primary text-sm font-bold text-white disabled:bg-gray-300"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Send OTP'}
          </button>
        </form>
      </div>
    </div>
  );
}
