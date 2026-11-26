'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

export default function ProfilePage() {
  const { user, fetchMe } = useAppStore();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setEmail(user.email || '');
    }
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ name, email }),
      });
      await fetchMe();
      toast.success('Profile updated');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  return (
    <div className="mx-auto max-w-lg px-4 py-8">
      <h1 className="text-2xl font-extrabold text-gray-900">Profile Settings</h1>
      <form
        onSubmit={handleSave}
        className="mt-6 space-y-4 rounded-2xl border border-gray-200 bg-white p-6"
      >
        <div>
          <label className="text-xs font-semibold text-gray-500">Mobile Number</label>
          <input
            disabled
            value={user?.phone || ''}
            className="mt-1 h-10 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 text-sm text-gray-500"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-500">Full Name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-500">Email</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="mt-1 h-10 w-full rounded-xl border border-gray-200 px-3 text-sm"
          />
        </div>
        <button
          type="submit"
          className="h-11 w-full rounded-xl bg-primary text-sm font-bold text-white"
        >
          Save Profile
        </button>
      </form>
    </div>
  );
}
