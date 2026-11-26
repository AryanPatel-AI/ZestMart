'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export default function VerifyOtpPage() {
  const router = useRouter();
  const { setUser, fetchCart } = useAppStore();
  const [phone, setPhone] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const savedPhone = sessionStorage.getItem('zm_otp_phone') || '';
    setPhone(savedPhone);
    setHint(sessionStorage.getItem('zm_otp_hint'));
  }, []);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      const res = await apiFetch<any>('/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ phone, otp }),
      });
      if (res.token) localStorage.setItem('zm_token', res.token);
      setUser(res.user);
      await fetchCart();
      if (res.user?.role === 'CUSTOMER') {
        try {
          const addresses = await apiFetch<any[]>('/api/addresses');
          if (addresses.length === 0) {
            toast.info('Welcome! Please add your delivery address.');
            router.push('/account/addresses/new?onboarding=1');
            return;
          }
        } catch {
          // ignore
        }
      }
      toast.success('Welcome to ZestMart!');
      router.push('/');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-16">
      <div className="w-full rounded-3xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <h1 className="text-2xl font-extrabold text-gray-900">Verify OTP</h1>
        <p className="mt-1 text-sm text-gray-500">Sent to +91 {phone}</p>
        {hint && (
          <div className="mt-3 rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-800">
            {hint}
          </div>
        )}
        <form onSubmit={handleVerify} className="mt-6 space-y-4">
          <input
            type="text"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
            placeholder="000000"
            className="h-12 w-full rounded-xl border border-gray-300 text-center text-lg font-bold tracking-[0.4em] outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={loading || otp.length !== 6}
            className="flex h-11 w-full items-center justify-center rounded-xl bg-primary text-sm font-bold text-white disabled:bg-gray-300"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Verify OTP'}
          </button>
        </form>
      </div>
    </div>
  );
}
