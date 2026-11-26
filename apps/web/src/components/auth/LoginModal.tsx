'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowLeft, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export function LoginModal() {
  const router = useRouter();
  const { isLoginOpen, setLoginOpen, setUser, fetchCart } = useAppStore();
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [devHint, setDevHint] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  if (!isLoginOpen) return null;

  const handleSendOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!/^[6-9]\d{9}$/.test(phone.trim())) {
      toast.error('Enter a valid 10-digit Indian mobile number');
      return;
    }
    try {
      setLoading(true);
      const res = await apiFetch<any>('/api/auth/send-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim() }),
      });
      setDevHint(res.devHint || null);
      setCooldown(res.resendCooldownSeconds || 30);
      setStep('otp');
      toast.success('OTP sent to +91 ' + phone.trim());
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp.trim())) {
      toast.error('Enter the 6-digit OTP');
      return;
    }
    try {
      setLoading(true);
      const res = await apiFetch<any>('/api/auth/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ phone: phone.trim(), otp: otp.trim() }),
      });
      if (res.token && typeof window !== 'undefined') {
        localStorage.setItem('zm_token', res.token);
      }
      setUser(res.user);
      await fetchCart();
      setLoginOpen(false);
      setStep('phone');
      setOtp('');

      if (res.user?.role === 'CUSTOMER') {
        try {
          const addresses = await apiFetch<any[]>('/api/addresses');
          if (addresses.length === 0) {
            toast.info('Welcome! Please add your delivery address.');
            router.push('/account/addresses/new?onboarding=1');
            return;
          }
        } catch {
          // ignore address check failure
        }
      }
      toast.success('Logged in successfully');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
      <div className="relative w-full max-w-md rounded-2xl bg-white p-6 text-center shadow-2xl">
        <button
          type="button"
          onClick={() => setLoginOpen(false)}
          aria-label="Close login modal"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"
        >
          <X className="h-5 w-5" />
        </button>

        {step === 'otp' && (
          <button
            type="button"
            onClick={() => setStep('phone')}
            aria-label="Back to phone"
            className="absolute left-4 top-4 rounded-lg p-1.5 text-gray-500 hover:bg-gray-100"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
        )}

        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-2xl font-black text-primary shadow-sm">
          Z
        </div>
        <h2 className="mt-4 text-xl font-extrabold text-gray-900">
          Groceries in minutes
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          {step === 'phone' ? 'Log in or Sign up' : `Enter OTP sent to +91 ${phone}`}
        </p>

        {step === 'phone' ? (
          <form onSubmit={handleSendOtp} className="mt-6 space-y-4">
            <div className="flex items-center rounded-xl border border-gray-300 px-3.5 py-2.5 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/15">
              <span className="mr-2 text-sm font-bold text-gray-700">+91</span>
              <input
                type="tel"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                placeholder="Enter mobile number"
                className="w-full text-sm font-medium text-gray-900 outline-none"
                autoFocus
              />
            </div>
            <button
              type="submit"
              disabled={loading || phone.length !== 10}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-primary text-sm font-bold text-white transition hover:bg-primary/90 disabled:bg-gray-300"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Continue'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp} className="mt-6 space-y-4">
            {devHint && (
              <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                {devHint}
              </div>
            )}
            <input
              type="text"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
              placeholder="Enter 6-digit OTP"
              className="h-12 w-full rounded-xl border border-gray-300 text-center text-lg font-bold tracking-[0.4em] outline-none focus:border-primary"
              autoFocus
            />
            <button
              type="submit"
              disabled={loading || otp.length !== 6}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-primary text-sm font-bold text-white transition hover:bg-primary/90 disabled:bg-gray-300"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Verify & Continue'}
            </button>
            <button
              type="button"
              disabled={cooldown > 0}
              onClick={() => handleSendOtp()}
              className="text-xs font-semibold text-primary disabled:text-gray-400"
            >
              {cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP'}
            </button>
          </form>
        )}

        <p className="mt-5 text-[11px] text-gray-400">
          By continuing, you agree to our{' '}
          <Link
            href="/terms"
            onClick={() => setLoginOpen(false)}
            className="font-semibold text-gray-600 underline hover:text-primary"
          >
            Terms of Service
          </Link>{' '}
          &amp;{' '}
          <Link
            href="/privacy"
            onClick={() => setLoginOpen(false)}
            className="font-semibold text-gray-600 underline hover:text-primary"
          >
            Privacy Policy
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
