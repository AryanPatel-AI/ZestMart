'use client';

import Link from 'next/link';
import { MapPin, Package, Shield, User } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';

export default function AccountPage() {
  const { user, setLoginOpen } = useAppStore();

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-xl font-extrabold">Sign in to view your account</h1>
        <button
          type="button"
          onClick={() => setLoginOpen(true)}
          className="mt-4 rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-white"
        >
          Login
        </button>
      </div>
    );
  }

  const cards = [
    { href: '/account/orders', title: 'My Orders', desc: 'Track, reorder, or cancel orders', icon: Package },
    { href: '/account/addresses', title: 'Saved Addresses', desc: 'Manage Home, Work & delivery pins', icon: MapPin },
    { href: '/account/profile', title: 'Profile', desc: 'Update your name and email', icon: User },
    { href: '/account/privacy', title: 'Account Privacy', desc: 'Manage notifications & data preferences', icon: Shield },
  ];

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <h1 className="text-2xl font-extrabold text-gray-900">My Account</h1>
      <p className="mt-1 text-sm text-gray-500">{user.phone}</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <Link
              key={c.href}
              href={c.href}
              className="flex items-start gap-4 rounded-2xl border border-gray-200 bg-white p-5 transition hover:border-primary hover:shadow-sm"
            >
              <div className="rounded-xl bg-green-50 p-3 text-primary">
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-bold text-gray-900">{c.title}</h2>
                <p className="mt-0.5 text-xs text-gray-500">{c.desc}</p>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
