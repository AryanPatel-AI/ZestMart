import type { Metadata } from 'next';
import { Toaster } from 'sonner';
import './globals.css';
import { Navbar } from '@/components/header/Navbar';
import { Footer } from '@/components/footer/Footer';
import { CartDrawer } from '@/components/cart/CartDrawer';
import { LoginModal } from '@/components/auth/LoginModal';
import { LocationModal } from '@/components/location/LocationModal';

export const metadata: Metadata = {
  title: 'ZestMart — Groceries & Daily Essentials in Minutes',
  description:
    'Quick-commerce grocery delivery platform with live store inventory, OTP login, Razorpay checkout, and real-time order tracking.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white text-gray-900 antialiased">
        <Navbar />
        <main className="min-h-[70vh]">{children}</main>
        <Footer />
        <CartDrawer />
        <LoginModal />
        <LocationModal />
        <Toaster position="top-center" richColors />
      </body>
    </html>
  );
}
