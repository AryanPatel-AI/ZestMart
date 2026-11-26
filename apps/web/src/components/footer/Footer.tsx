import Link from 'next/link';

export function Footer() {
  return (
    <footer className="mt-16 border-t border-gray-200 bg-gray-50">
      <div className="mx-auto grid max-w-7xl grid-cols-2 gap-8 px-4 py-12 md:grid-cols-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary font-black text-primary">
              Z
            </div>
            <span className="text-lg font-extrabold text-gray-900">
              zest<span className="text-primary">mart</span>
            </span>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-gray-500">
            Quick-commerce groceries, farm-fresh produce, dairy, and daily essentials delivered from local dark stores.
          </p>
        </div>

        <div>
          <h4 className="text-sm font-bold text-gray-900">Useful Links</h4>
          <ul className="mt-3 space-y-2 text-xs text-gray-600">
            <li><Link href="/categories" className="hover:text-primary">All Categories</Link></li>
            <li><Link href="/account/orders" className="hover:text-primary">My Orders</Link></li>
            <li><Link href="/account/addresses" className="hover:text-primary">Saved Addresses</Link></li>
            <li><Link href="/contact" className="hover:text-primary">Contact Us</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-sm font-bold text-gray-900">Policies</h4>
          <ul className="mt-3 space-y-2 text-xs text-gray-600">
            <li><Link href="/terms" className="hover:text-primary">Terms of Service</Link></li>
            <li><Link href="/privacy" className="hover:text-primary">Privacy Policy</Link></li>
            <li><Link href="/refund-policy" className="hover:text-primary">Refund & Cancellation</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="text-sm font-bold text-gray-900">Operations Portals</h4>
          <ul className="mt-3 space-y-2 text-xs text-gray-600">
            <li><Link href="/shop-register" className="hover:text-primary">Register Your Shop (Admin)</Link></li>
            <li><Link href="/admin" className="hover:text-primary">Admin & Store Dashboard</Link></li>
            <li><Link href="/delivery" className="hover:text-primary">Delivery Partner App</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-gray-200 py-4 text-center text-xs text-gray-400">
        © {new Date().getFullYear()} ZestMart Quick Commerce. Built with Next.js, NestJS & PostgreSQL.
      </div>
    </footer>
  );
}
