'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Loader2, Store } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export default function ShopOwnerRegisterPage() {
  const router = useRouter();
  const { setUser } = useAppStore();
  const [step, setStep] = useState<'details' | 'otp'>('details');
  const [devHint, setDevHint] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [form, setForm] = useState({
    phone: '',
    otp: '',
    ownerName: '',
    shopName: '',
    city: 'Bareilly',
    pincode: '243001',
    upiId: '7037458889@amazonpay',
  });

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[6-9]\d{9}$/.test(form.phone.trim())) {
      toast.error('Enter a valid 10-digit mobile number');
      return;
    }
    try {
      setLoading(true);
      const res = await apiFetch<any>('/api/auth/send-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: form.phone.trim() }),
      });
      setDevHint(res.devHint || null);
      setStep('otp');
      toast.success('OTP sent to +91 ' + form.phone.trim());
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      const res = await apiFetch<any>('/api/auth/register-shop-owner', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      if (res.token && typeof window !== 'undefined') {
        localStorage.setItem('zm_token', res.token);
      }
      setUser(res.user);
      toast.success('Shop owner account created! Your mobile number is now Admin.');
      router.push('/admin');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <div className="rounded-3xl border border-gray-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-secondary p-3 text-primary">
            <Store className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-gray-900">Shop Owner Registration</h1>
            <p className="text-xs text-gray-500">
              Your registered mobile number becomes the Admin login for your store.
            </p>
          </div>
        </div>

        {step === 'details' ? (
          <form onSubmit={handleSendOtp} className="mt-6 space-y-4">
            <input
              required
              placeholder="Shop Owner Full Name"
              value={form.ownerName}
              onChange={(e) => setForm({ ...form, ownerName: e.target.value })}
              className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
            />
            <input
              required
              placeholder="Store / Dark Store Name"
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
              className="h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                placeholder="City"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="h-10 rounded-xl border border-gray-200 px-3 text-sm"
              />
              <input
                required
                maxLength={6}
                placeholder="Pincode"
                value={form.pincode}
                onChange={(e) => setForm({ ...form, pincode: e.target.value.replace(/\D/g, '') })}
                className="h-10 rounded-xl border border-gray-200 px-3 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-gray-500">Merchant UPI ID</label>
              <input
                required
                value={form.upiId}
                onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                className="mt-1 h-10 w-full rounded-xl border border-gray-200 px-3 text-sm font-mono"
              />
            </div>
            <div className="flex items-center rounded-xl border border-gray-300 px-3 py-2">
              <span className="mr-2 text-sm font-bold text-gray-700">+91</span>
              <input
                required
                type="tel"
                maxLength={10}
                placeholder="Admin Mobile Number"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '') })}
                className="w-full text-sm outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-primary text-sm font-bold text-white"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Send OTP & Continue'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="mt-6 space-y-4">
            {devHint && (
              <div className="rounded-lg bg-amber-50 p-2.5 text-center text-xs font-semibold text-amber-800">
                {devHint}
              </div>
            )}
            <input
              required
              maxLength={6}
              placeholder="Enter 6-digit OTP"
              value={form.otp}
              onChange={(e) => setForm({ ...form, otp: e.target.value.replace(/\D/g, '') })}
              className="h-12 w-full rounded-xl border border-gray-300 text-center text-lg font-bold tracking-[0.4em]"
            />
            <button
              type="submit"
              disabled={loading || form.otp.length !== 6}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-primary text-sm font-bold text-white disabled:bg-gray-300"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create Shop Owner Admin'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
