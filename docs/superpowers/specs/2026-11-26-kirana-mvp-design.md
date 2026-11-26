# ZestMart — Phase 1 MVP Design Spec

**Date:** 2026-11-26  
**App & Target Folder Name:** `ZestMart` (currently `SA-GroceryOnlineStore`; root folder rename to `ZestMart` runs once the build is finished)  
**Target User:** Small general-store (*kirana*) owners and local customers in Bareilly, UP (India)

---

## 1. Intent & Why

Small *kirana* store owners want the convenience of modern quick-commerce (browse/search, quick repeat ordering, Home Delivery vs. Store Pickup, UPI & Cash on Delivery, live order status, and a clean owner dashboard) without paying ₹5–12 lakh for custom multi-platform agency builds or losing margins to aggregator commissions.

The existing repository contains an early Flask + SQLite prototype ([app.py](file:///Users/aryanpatel/CODE/GITHUB/SA-GroceryOnlineStore/app.py)) where [index.html](file:///Users/aryanpatel/CODE/GITHUB/SA-GroceryOnlineStore/templates/index.html) is disconnected from the database (hardcoded products in `$`, client-side fake OTP, alert-only checkout) and [admin.html](file:///Users/aryanpatel/CODE/GITHUB/SA-GroceryOnlineStore/templates/admin.html) is unprotected and read-only. This design upgrades that codebase into a working, single-codebase **Phase 1 MVP** ready for real shop operation at near-zero monthly software cost.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **Single-codebase PWA + Admin Web Portal** built on the existing **Python / Flask / SQLAlchemy / SQLite** stack, installable on Android/iOS home screens (`manifest.webmanifest` + service worker) and comfortable on desktop for store staff.
2. **Zero mandatory paid third-party keys** to launch:
   - **Payments:** Cash on Delivery (`Pending (COD)`) + Store UPI QR / `upi://pay` intent link using the owner's configured UPI ID (with a clean adapter boundary for Razorpay when keys are supplied).
   - **Maps & Address:** Free **OpenStreetMap + Leaflet** map centered on Bareilly (`28.3670, 79.4304`) for dropping/dragging a delivery pin, paired with street + landmark fields.
   - **Guest & Mobile OTP:** Frictionless guest checkout (Name + 10-digit mobile) plus mobile OTP login using an explicit local/demo OTP adapter until an SMS gateway (MSG91/Twilio) is configured.
   - **Customer Contact:** Live order-tracking page with granular statuses + 1-tap `wa.me` WhatsApp status messages from the admin order queue.
3. **Kirana-grade Customer UX:**
   - Supermarket category navigation + **Offers** and **Frequently Bought / Past Purchases** quick reorder.
   - Smart search (typo-tolerant / synonym-friendly matching, e.g., *atta/flour*, *doodh/milk*, *chini/sugar*, plus category/price filters).
   - Upfront single-page checkout clearly presenting **Home Delivery (with ₹X fee / free above ₹Y)** vs. **Store Pickup (Free + preferred slot)** before payment.
   - **English / Hindi** UI toggle (`EN` / `हिन्दी`) for core storefront navigation, labels, and checkout prompts.
4. **Shop-Owner Admin Portal (`/admin`):**
   - Protected login with **Admin** (owner) and **Cashier** (staff) roles.
   - Real-time KPI summary, low-stock alerts, full **Product & Category CRUD** (purchase/cost rate, MRP, sale price, unit/variant label, stock quantity with automatic Out-of-Stock at `0`, local image upload), **Store & Delivery Settings**, **Order Management** state machine (`Placed` → `Accepted` → `Preparing` → `Ready for Pickup` / `Out for Delivery` → `Delivered`, plus `Rejected`), COD settlement marking, and **Monthly Profit & Rate Tracking with CSV / Excel (`.xlsx`) export**.

### Non-Goals (Deferred to Phase 2+)
- Native Android/iOS apps (React Native / Flutter).
- Automated WhatsApp Business API chatbot / broadcast campaigns (Meta BSP).
- Paid CPaaS voice call masking (Exotel / Knowlarity) — handled by role-gated contact views and WhatsApp links in Phase 1.
- Live rider GPS streaming app and multi-store SaaS tenancy.
- In-store POS hardware barcode sync and AI recommendation engine.

### Anti-Goals (Failure Modes to Prevent)
- **Hidden fees at checkout:** Delivery fees and free-delivery threshold must appear in cart/checkout before payment selection.
- **Unprotected admin routes:** Never expose `/admin` or customer PII without authenticated staff roles.
- **Client-side price or cart trust:** Order totals, discounts, delivery fees, and stock deductions must always be computed and validated server-side inside DB transactions.
- **Leaking customer phone/coordinates on public links:** Order tracking URLs must use unguessable order tracking tokens (`tracking_code`) and never leak raw customer phone numbers or exact GPS coordinates publicly.

---

## 3. Constraints & Architectural Calls

*(Items marked **[Default Call]** were proposed as sensible defaults and approved for Phase 1.)*

- **Backend & Storage [Existing + Default Call]:** Python Flask 3 + Flask-SQLAlchemy + SQLite (`instance/database.db`), keeping `requirements.txt` lightweight and runnable via `flask run` / `gunicorn`. Schema migrations or safe startup initialization must preserve existing tables cleanly or migrate cleanly for local dev.
- **Frontend & PWA [Default Call]:** Server-rendered Jinja2 templates enhanced with responsive Tailwind CSS (CDN or compiled CSS) / clean mobile-first CSS, vanilla JS, a `manifest.webmanifest`, app icons, and a service worker caching static assets and an offline fallback page (never caching authenticated checkout/admin POST responses).
- **Currency & Locale [Requirement]:** All prices in Indian Rupees (`₹`), Indian 10-digit mobile validation (`^[6-9]\d{9}$`), Bareilly, UP default map center, and an `EN` / `हिन्दी` dictionary switcher stored in session/cookie.
- **Image Uploads [Default Call]:** Admin product photos saved locally under `static/uploads/products/` with filename sanitization, allowed extensions (`png`, `jpg`, `jpeg`, `webp`), and size limit (e.g. `MAX_CONTENT_LENGTH = 2 MB`), plus support for URL-based images.
- **Security [Default Call]:**
  - CSRF protection on all state-changing forms (Flask-WTF or lightweight token helper).
  - Passwords/PINs hashed with `werkzeug.security`.
  - Environment-configurable `SECRET_KEY` (safe fallback only for local dev) and optional `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET`, `SMS_PROVIDER_KEY`.
  - Role enforcement decorators (`@staff_required`, `@admin_required`).

---

## 4. Data Model (SQLAlchemy Entities)

1. **`User`**
   - `id`, `name`, `phone` (unique, 10-digit, nullable only for legacy username accounts if kept), `username` (nullable/optional for staff login), `password_hash`, `role` (`customer`, `cashier`, `admin`), `preferred_lang` (`en`/`hi`), `created_at`
2. **`Address`**
   - `id`, `user_id` (nullable for guest orders, saved when customer opts in), `label` (`Home`, `Work`, etc.), `street`, `landmark`, `locality`, `latitude`, `longitude`, `is_default`
3. **`Category`**
   - `id`, `name_en`, `name_hi`, `slug` (unique), `parent_id` (nullable self-FK), `sort_order`, `is_active`
4. **`Product`**
   - `id`, `category_id` (FK), `name_en`, `name_hi`, `synonyms` (comma-separated search aliases like `atta,flour,gehu`), `description`, `unit_label` (e.g. `1 kg`, `500 ml`, `1 pack`), `cost_price` (purchase rate per unit in ₹, nullable/default `0` for margin & monthly profit calculation), `mrp` (int rupees), `sale_price` (nullable; effective price is `sale_price or mrp`), `stock_qty` (int, `>= 0`), `low_stock_threshold` (default `5`), `image_url`, `is_featured`, `is_active`, `created_at`
5. **`CartItem`** (server-backed per logged-in user or guest session token)
   - `id`, `session_key` (for guests) / `user_id` (nullable FK), `product_id` (FK), `quantity`, `updated_at`
6. **`StoreSettings`** (singleton row `id=1`)
   - `store_name` (default `"ZestMart"`), `store_address` (Bareilly address), `store_lat`, `store_lng`, `store_phone`, `upi_id`, `upi_name`, `flat_delivery_fee` (default `25`), `free_delivery_threshold` (default `299`), `service_radius_km` (default `5.0`), `pickup_instructions`, `opening_hours`
7. **`Order`**
   - `id`, `order_number` (e.g. `ZM-20261126-0001`), `tracking_token` (random URL-safe token), `user_id` (nullable FK), `customer_name`, `customer_phone`, `fulfillment_type` (`delivery` | `pickup`), `delivery_address_text`, `delivery_landmark`, `delivery_lat`, `delivery_lng`, `delivery_instructions`, `pickup_slot`, `subtotal`, `delivery_fee`, `total_amount`, `payment_method` (`COD` | `UPI` | `RAZORPAY`), `payment_status` (`Pending (COD)` | `Awaiting Verification` | `Paid` | `Refunded`), `payment_ref` (UPI UTR or gateway payment ID), `status` (`Placed` | `Accepted` | `Preparing` | `Ready for Pickup` | `Out for Delivery` | `Delivered` | `Rejected`), `rejection_reason`, `assigned_rider_name`, `created_at`, `updated_at`
8. **`OrderItem`**
   - `id`, `order_id` (FK), `product_id` (FK), `product_name_snapshot`, `unit_label_snapshot`, `cost_price_snapshot` (purchase rate at time of sale for accurate historical monthly profit), `unit_price`, `quantity`, `line_total`
9. **`OtpVerification`** (short-lived OTP store for mobile login/guest verification)
   - `id`, `phone`, `code_hash`, `expires_at`, `attempts`, `verified_at`

---

## 5. Key User & Admin Flows

### 5.1 Customer Storefront & Search
- Home page loads real DB products grouped by category pills (**All**, **Offers**, **Dairy & Eggs**, **Staples & Atta**, **Fruits & Veg**, **Snacks & Beverages**, etc.).
- Signed-in customers see a **Buy Again / Past Purchases** shelf built from their recent `OrderItem`s with 1-tap `Add` buttons.
- Search matches `name_en`, `name_hi`, and `synonyms` (plus simple fuzzy/substring tolerance), and supports filtering by category, in-stock only, and sort (featured / price low-high / high-low).
- Products with `stock_qty == 0` display **Out of Stock** and disable adding to cart.

### 5.2 Cart & Single-Page Checkout
- Persistent cart icon with live badge count; quantity `+` / `-` / remove controls validated against `stock_qty`.
- **Single-page Checkout (`/checkout`)**:
  1. **Fulfillment Selection (shown upfront):** Radio cards:
     - `Home Delivery` — displays `+ ₹{flat_delivery_fee}` (or `Free` if subtotal `>= free_delivery_threshold`, showing "Add ₹X more for free delivery" hint).
     - `Store Pickup (Free)` — displays store address, Bareilly pickup instructions, and pickup time-slot selector (e.g., *Within 30 mins*, *5–6 PM*, *6–7 PM*, *7–8 PM*, or custom note).
  2. **Customer & Address Details:** Name + 10-digit Mobile; if Home Delivery, Street/House No. + Landmark + Delivery Instructions are required, while the interactive Leaflet/OSM map pin (`delivery_lat`/`delivery_lng`, with optional "Use Current Location" button requested only on click) is optional **[Builder-check call]**. If a pin is placed beyond `StoreSettings.service_radius_km` (Haversine distance from store coordinates), show a soft checkout warning rather than hard-blocking **[Builder-check call]**. Logged-in users can pick a saved address or save this new one.
  3. **Payment Method:**
     - **Cash on Delivery (COD)** — creates `Order` on submit with `payment_status = "Pending (COD)"`.
     - **Direct Store UPI (QR / App Intent)** — creates `Order` on submit with `payment_status = "Awaiting Verification"` and immediately shows the post-submit payment screen (also accessible from `/track/<tracking_token>`) containing the dynamic `upi://pay?pa=...&am=...&tn=<order_number>` link, rendered QR code, and an optional 12-digit UTR/Ref submission form **[Builder-check call]**.
     - **Online Gateway (Razorpay)** — shown as a third option *only* when `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are configured; creates the Razorpay order first and creates the local `Order` + decrements stock only inside the verified `/payment/razorpay/verify` callback so abandoned payments never lock inventory **[Builder-check call]**.
  4. **Order Placement:** For COD and Direct UPI, server validates stock, decrements `Product.stock_qty` atomically inside a DB transaction, recalculates subtotal + delivery fee server-side, creates `Order` + `OrderItem`s (snapshotting `cost_price_snapshot` for monthly profit reporting), clears cart, and redirects to `/track/<tracking_token>`.

### 5.3 Order Confirmation, Tracking & Guest/Customer Accounts
- `/track/<tracking_token>` shows order summary, itemized receipt, 5-step progress stepper (different final pre-delivery step for Delivery vs. Pickup), realistic ETA/slot info, and a masked/store contact action ("Call Store" / "Message Store on WhatsApp").
- Logged-in customers also see full history at `/orders` (matching `user_id == current_user.id OR customer_phone == current_user.phone`, because Mobile + OTP verifies phone ownership) with a **Reorder All** button **[Builder-check call]**.
- **OTP & Guest Checkout Rules [Builder-check call]:** Phase 1 implements an abstract `OtpProvider` interface with a `DevConsoleOtpProvider` (displays OTP in an on-screen dev/test banner and server logs when `SMS_PROVIDER` is unset; live MSG91/Twilio HTTP integration deferred until credentials are supplied). Unauthenticated guests never read or modify existing `User` rows; checking "Save my details for next time" on guest checkout stores details in the browser session and offers 1-tap OTP verification to create/link a `User` account (prompting OTP sign-in if the phone already exists).

### 5.4 Shop-Owner Admin Portal (`/admin`)
- Separate login at `/admin/login` (seeded default owner account configured via env or documented dev seed, forced change reminder).
- **Dashboard:** Today's Revenue, Monthly Gross Profit, Pending Orders count, COD Pending collection total, Low-Stock item alerts (`stock_qty <= low_stock_threshold`).
- **Order Queue (`/admin/orders`):** Filter by status (`Placed`, `Accepted`, `Preparing`, etc.), view items/address/map pin link/payment ref, 1-click valid state transitions (`Accept`, `Reject` with reason restoring stock, `Start Preparing`, `Ready for Pickup` / `Out for Delivery` with optional rider name, `Mark Delivered`), `Mark Paid` for COD/UPI verification, and 1-click `WhatsApp Customer` (`wa.me/91...` prefilled with status + tracking link).
- **Catalog & Categories (`/admin/products`):** Create/edit/archive products (including purchase `cost_price`, `mrp`, `sale_price`), upload product images, inline stock quick-edit.
- **Settings (`/admin/settings`, Admin role only):** Edit Store Name, Bareilly address & coordinates, UPI ID, flat delivery fee, free delivery threshold, service radius, pickup slots/instructions.
- **Staff & Role Boundaries (`/admin/staff`, Admin role only) [Builder-check call]:** Create/disable `Cashier` accounts. `Cashier` users can access `/admin` dashboard, `/admin/orders`, and quick-adjust `stock_qty` only on `/admin/products`; `Cashier` users are blocked from creating/deleting products, changing prices/`cost_price`, editing store settings, managing staff, or viewing/exporting `/admin/reports`.
- **Reports & Monthly Profit (`/admin/reports`, Admin role only):** Date-range / monthly revenue, COGS (`cost_price_snapshot * quantity`), gross profit, margin %, top-selling products, and both **CSV** and **Excel (`.xlsx`)** export matching the item purchase/selling rate & monthly profit format.

---

## 6. Left to the Builder

- Exact visual palette, typography, card spacing, and SVG/icon styling (following mobile-first kirana storefront clarity).
- Exact initial Bareilly kirana seed dataset (categories + 15–20 realistic staples/dairy/produce/snacks items with Hindi/English names and synonyms).
- Exact service worker cache strategy (`network-first` for HTML routes, `cache-first` for static assets, offline notice page).
- Automated test suite structure (`pytest` covering auth/roles, cart & stock limits, checkout fee calculation, atomic stock decrement, order state transitions & stock restore on rejection, UPI/COD status, and CSV export).
