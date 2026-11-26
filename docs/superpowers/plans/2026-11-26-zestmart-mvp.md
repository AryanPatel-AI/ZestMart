# ZestMart Phase 1 MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade the existing Flask grocery prototype into **ZestMart**, a mobile-first Bareilly *kirana* PWA with smart search, quick reorder, Home Delivery vs. Store Pickup checkout, COD/Direct UPI (+ optional Razorpay), live order tracking, bilingual `EN`/`हिन्दी` UI, and a role-protected Admin Portal with purchase-rate profit tracking and Excel/CSV exports.

**Architecture:** Refactor the monolithic `app.py` into a clean `zestmart/` Flask application factory package (`models.py`, `i18n.py`, `services/`, `routes/` Blueprints) backed by SQLite via SQLAlchemy, while keeping `app.py` as a thin WSGI entrypoint (`gunicorn app:app`). Server-rendered Jinja2 templates + mobile-first responsive CSS + Leaflet (OpenStreetMap) + a PWA manifest/service worker deliver both the customer storefront and desktop-friendly admin portal from one codebase.

**Tech Stack:** Python 3.14, Flask 3.1, Flask-SQLAlchemy 3.1, SQLAlchemy 2.0, Werkzeug 3.1, Jinja2, `openpyxl` (Excel export), `pytest` (testing), Leaflet + OpenStreetMap (maps), vanilla JS + Service Worker (PWA).

**Spec:** `docs/superpowers/specs/2026-11-26-kirana-mvp-design.md`

---

## Global Constraints

- **Stack:** Python / Flask 3 / Flask-SQLAlchemy / SQLite (`instance/database.db`); keep `app.py` runnable via `python app.py` and `gunicorn app:app`.
- **Brand & Locale:** Store name default `"ZestMart"`, order numbers `ZM-YYYYMMDD-XXXX`, prices in `₹` (Indian Rupees), 10-digit Indian mobile validation `^[6-9]\d{9}$`, Bareilly default center `(28.3670, 79.4304)`, `EN` / `हिन्दी` toggle.
- **Zero Mandatory Paid SaaS Keys:** Default payments (`COD` + `Direct Store UPI`), maps (`Leaflet + OSM`), and OTP (`DevConsoleOtpProvider`) must work with zero API keys; Razorpay (`RAZORPAY_KEY_ID`/`RAZORPAY_KEY_SECRET`) and live SMS are optional adapters.
- **Server-Side Authority:** Totals, delivery fees, free-delivery thresholds, and atomic stock deductions (`stock_qty >= 0`) are computed strictly server-side inside DB transactions.
- **Security & Privacy:** CSRF tokens on all state-changing forms; hashed passwords/PINs (`werkzeug.security`); role decorators (`@staff_required`, `@admin_required`); public `/track/<tracking_token>` never leaks raw customer phone numbers or exact GPS coordinates; uploads restricted to `png`/`jpg`/`jpeg`/`webp` under `2 MB`.
- **Root Folder Rename:** Leave workspace directory as `SA-GroceryOnlineStore` during implementation tasks; rename root folder `SA-GroceryOnlineStore` → `ZestMart` only at final handoff.

---

## Review Focus

1. **Over-stock / concurrent checkout:** Ordering more quantity than `Product.stock_qty` must fail cleanly without creating an `Order`, leaving `stock_qty` and `CartItem` intact.
2. **Duplicate phone on guest checkout / "Save my details":** Checking out as a guest (or requesting account save) with a phone belonging to an existing `User` must not raise `IntegrityError` or leak/overwrite that account without OTP verification.
3. **Client-side price or delivery-fee tampering:** Submitting forged `total`, `unit_price`, or `delivery_fee` form fields at `/checkout` must be ignored; server recalculates from DB `Product` and `StoreSettings`.
4. **Invalid order state transitions & double-rejection:** Rejecting an order restores `Product.stock_qty` once; invalid jumps (e.g. `Placed` → `Delivered`) or rejecting an already `Rejected` order must be blocked.
5. **Cashier privilege escalation & upload traversal:** A `Cashier` accessing `/admin/settings`, `/admin/staff`, `/admin/reports`, or editing product prices/`cost_price` must receive `403`; disallowed extensions or path-traversal filenames on image upload must be rejected/sanitized.

---

## File Structure

- `app.py` — Thin WSGI entrypoint (`from zestmart import create_app; app = create_app()`).
- `requirements.txt` — Add `openpyxl` (and `pytest` for dev/test).
- `zestmart/__init__.py` — `create_app()`, CSRF protection helper, i18n context processor, PWA routes (`/manifest.webmanifest`, `/sw.js`, `/offline`), DB init + Bareilly kirana seed data.
- `zestmart/models.py` — `User`, `Address`, `Category`, `Product`, `CartItem`, `StoreSettings`, `Order`, `OrderItem`, `OtpVerification`.
- `zestmart/i18n.py` — `TRANSLATIONS` dictionary (`en` / `hi`) + `get_lang()` + `t(key, lang)`.
- `zestmart/services/otp.py` — `OtpProvider`, `DevConsoleOtpProvider`, `normalize_indian_phone()`, `issue_otp()`, `verify_otp()`.
- `zestmart/services/payments.py` — `build_upi_uri()`, `generate_qr_svg()`, `verify_razorpay_signature()`, `create_razorpay_order()`.
- `zestmart/services/orders.py` — `haversine_km()`, `calculate_delivery_fee()`, `create_order_from_cart()`, `transition_order_status()`, `build_whatsapp_order_url()`, `VALID_TRANSITIONS`.
- `zestmart/services/reports.py` — `compute_profit_summary()`, `export_orders_csv()`, `export_profit_xlsx()`.
- `zestmart/routes/auth.py` — `/login`, `/login/otp/send`, `/login/otp/verify`, `/register`, `/logout`, `/lang/<lang_code>`.
- `zestmart/routes/store.py` — `/`, `/cart`, `/cart/add/<id>`, `/cart/update/<item_id>`, `/checkout`, `/track/<token>`, `/track/<token>/utr`, `/payment/razorpay/verify`, `/orders`, `/reorder/<order_id>`.
- `zestmart/routes/admin.py` — `/admin/login`, `/admin`, `/admin/orders`, `/admin/orders/<id>/transition`, `/admin/orders/<id>/mark-paid`, `/admin/products`, `/admin/products/save`, `/admin/products/<id>/stock`, `/admin/categories`, `/admin/settings`, `/admin/staff`, `/admin/reports`, `/admin/reports/export.csv`, `/admin/reports/export.xlsx`.
- `templates/` — `base.html`, `index.html`, `cart.html`, `checkout.html`, `track.html`, `orders.html`, `login.html`, `register.html`, `offline.html`, `admin/login.html`, `admin/dashboard.html`, `admin/orders.html`, `admin/products.html`, `admin/settings.html`, `admin/staff.html`, `admin/reports.html`.
- `static/` — `manifest.webmanifest`, `sw.js`, `icons/icon-192.svg`, `icons/icon-512.svg`, `css/style.css`, `js/app.js`.
- `tests/` — `conftest.py`, `test_models_seed.py`, `test_auth_roles.py`, `test_store_cart.py`, `test_checkout_payments.py`, `test_order_lifecycle.py`, `test_admin_reports.py`.

---

### Task 1: Dependencies, App Factory, Database Models & Bareilly Seed Data

**Files:**
- Modify: `requirements.txt`
- Modify: `app.py`
- Create: `zestmart/__init__.py`
- Create: `zestmart/models.py`
- Create: `zestmart/i18n.py`
- Create: `tests/conftest.py`
- Test: `tests/test_models_seed.py`

**Interfaces:**
- Produces:
  - `create_app(test_config: dict | None = None) -> Flask` in `zestmart/__init__.py`
  - `db: SQLAlchemy` and models `User`, `Address`, `Category`, `Product`, `CartItem`, `StoreSettings`, `Order`, `OrderItem`, `OtpVerification` in `zestmart/models.py`
  - `Product.effective_price -> int`, `Order.can_transition_to(next_status: str) -> bool`
  - `seed_defaults() -> None` in `zestmart/__init__.py`
  - `t(key: str, lang: str = "en") -> str` in `zestmart/i18n.py`

- [ ] **Step 1: Write the failing test**

```python
# tests/test_models_seed.py
def test_seed_creates_store_categories_products_and_admin(app):
    from zestmart.models import Category, Product, StoreSettings, User

    with app.app_context():
        settings = StoreSettings.query.first()
        assert settings is not None
        assert settings.store_name == "ZestMart"
        assert settings.flat_delivery_fee == 25
        assert settings.free_delivery_threshold == 299

        assert Category.query.count() >= 6
        assert Product.query.count() >= 15
        atta = Product.query.filter(Product.name_en.ilike("%Atta%")).first()
        assert atta is not None
        assert atta.cost_price > 0
        assert atta.effective_price <= atta.mrp

        admin = User.query.filter_by(role="admin").first()
        assert admin is not None
```

- [ ] **Step 2: Run test to verify it fails**

Run: `./venv/bin/python -m pytest tests/test_models_seed.py -v`
Expected: FAIL (`No module named pytest` before install, or `ModuleNotFoundError: No module named 'zestmart'` after `pytest`/`openpyxl` install).

- [ ] **Step 3: Install `pytest` & `openpyxl` in `venv`, update `requirements.txt`, and implement `zestmart/models.py`, `zestmart/i18n.py`, `zestmart/__init__.py`, `app.py`, `tests/conftest.py`**

Implement `zestmart/models.py` with all 9 SQLAlchemy models from the spec, `create_app(test_config)` with CSRF token generation/validation, `seed_defaults()` seeding 6 kirana categories, 18 Bareilly products (with `cost_price`, `mrp`, `sale_price`, `name_hi`, `synonyms`, `stock_qty`), singleton `StoreSettings` (`"ZestMart"`, Bareilly coords `28.3670, 79.4304`), and seeded dev admin (`admin` / `admin123` configurable via `ZESTMART_ADMIN_PASSWORD`). Keep `app.py` as `from zestmart import create_app; app = create_app()`.

- [ ] **Step 4: Run test to verify it passes**

Run: `./venv/bin/python -m pytest tests/test_models_seed.py -v`
Expected: PASS (`1 passed`)

- [ ] **Step 5: Commit**

```bash
git add requirements.txt app.py zestmart/__init__.py zestmart/models.py zestmart/i18n.py tests/conftest.py tests/test_models_seed.py
git commit -m "feat: scaffold ZestMart app factory, data models, i18n, and Bareilly seed data"
```

---

### Task 2: OTP Service, Mobile/Password Auth, Guest Identity Rules & Role Guards

**Files:**
- Create: `zestmart/services/otp.py`
- Create: `zestmart/routes/auth.py`
- Modify: `zestmart/__init__.py` (register `auth` blueprint and `@staff_required` / `@admin_required` helpers or put guards in `zestmart/auth_utils.py`)
- Create: `zestmart/auth_utils.py`
- Test: `tests/test_auth_roles.py`

**Interfaces:**
- Consumes: `User`, `OtpVerification`, `db` from `zestmart/models.py`
- Produces:
  - `normalize_indian_phone(raw: str) -> str` (raises `ValueError` if not matching `^[6-9]\d{9}$`)
  - `OtpProvider` & `DevConsoleOtpProvider.send_otp(phone: str, code: str) -> dict`
  - `issue_otp(phone: str, provider: OtpProvider | None = None) -> str`
  - `verify_otp(phone: str, code: str) -> bool` (checks expiry, max 5 attempts, marks `verified_at`)
  - `staff_required`, `admin_required`, `current_user()` in `zestmart/auth_utils.py`

- [ ] **Step 1: Write the failing tests (including Review Focus #2: duplicate phone & #5: role guard)**

```python
# tests/test_auth_roles.py
def test_indian_phone_validation_and_otp_lifecycle(app):
    from zestmart.services.otp import normalize_indian_phone, issue_otp, verify_otp
    import pytest

    assert normalize_indian_phone("+91 98765-43210") == "9876543210"
    with pytest.raises(ValueError):
        normalize_indian_phone("1234567890")

    with app.app_context():
        code = issue_otp("9876543210")
        assert len(code) == 6
        assert verify_otp("9876543210", "000000") is False
        assert verify_otp("9876543210", code) is True
        assert verify_otp("9876543210", code) is False  # single-use

def test_otp_login_does_not_crash_on_existing_user_and_roles_enforce_access(client, app):
    # Verify customer cannot reach /admin, cashier cannot reach /admin/settings
    ...
```

- [ ] **Step 2: Run test to verify it fails**

Run: `./venv/bin/python -m pytest tests/test_auth_roles.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'zestmart.services'`)

- [ ] **Step 3: Implement `zestmart/services/otp.py`, `zestmart/auth_utils.py`, and `zestmart/routes/auth.py`**

Implement phone normalization, hashed 6-digit OTP generation (5-min expiry, 5-attempt cap, single-use), `DevConsoleOtpProvider` (flashes/returns demo OTP banner when `SMS_PROVIDER` is unset), `/login` (OTP + legacy username/password), `/register`, `/logout`, `/lang/<lang_code>`, and `@staff_required` / `@admin_required` returning `403` for unauthorized roles (`302` to `/admin/login` when unauthenticated).

- [ ] **Step 4: Run test to verify it passes**

Run: `./venv/bin/python -m pytest tests/test_auth_roles.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add zestmart/services/otp.py zestmart/auth_utils.py zestmart/routes/auth.py tests/test_auth_roles.py
git commit -m "feat: add Indian mobile OTP auth, dev OTP adapter, and role access guards"
```

---

### Task 3: Storefront Catalog, Smart Search, Past Purchases & Server-Backed Cart

**Files:**
- Create: `zestmart/routes/store.py`
- Modify: `zestmart/__init__.py` (register `store` blueprint)
- Test: `tests/test_store_cart.py`

**Interfaces:**
- Consumes: `Product`, `Category`, `CartItem`, `Order`, `OrderItem`, `StoreSettings`
- Produces:
  - `GET /` — renders storefront with category filter, smart search (`name_en`, `name_hi`, `synonyms`, plus fuzzy substring match), in-stock filter, sort, and `buy_again_products` for logged-in customers (matching `user_id` or verified `customer_phone`).
  - `POST /cart/add/<int:product_id>`, `POST /cart/update/<int:item_id>`, `GET /cart`
  - `get_cart_summary(user_id: int | None, session_key: str) -> dict`

- [ ] **Step 1: Write the failing tests (including Review Focus #1: out-of-stock / over-stock cart cap)**

```python
# tests/test_store_cart.py
def test_smart_search_matches_hindi_synonyms_and_out_of_stock_blocked(client, app):
    # Searching 'gehu' or 'flour' finds Atta; product with stock_qty=0 cannot be added to cart
    ...

def test_cart_cannot_exceed_available_stock_and_buy_again_shows_past_items(client, app):
    # Adding qty > stock_qty caps/rejects with flash error; logged-in user sees past order items
    ...
```

- [ ] **Step 2: Run test to verify it fails**

Run: `./venv/bin/python -m pytest tests/test_store_cart.py -v`
Expected: FAIL (`404` or `ModuleNotFoundError`)

- [ ] **Step 3: Implement `zestmart/routes/store.py` (catalog, search, cart routes, guest session cart key)**

Store guest cart under a persistent `session["cart_key"]` UUID; merge guest cart into `user_id` upon login; enforce `0 <= quantity <= product.stock_qty` on add/update; block `stock_qty == 0` or `is_active == False`.

- [ ] **Step 4: Run test to verify it passes**

Run: `./venv/bin/python -m pytest tests/test_store_cart.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add zestmart/routes/store.py zestmart/__init__.py tests/test_store_cart.py
git commit -m "feat: add storefront smart search, past purchases, and stock-validated cart"
```

---

### Task 4: Checkout, Delivery Fee / Haversine Radius, Payments (COD, UPI QR, Razorpay Adapter) & Atomic Order Creation

**Files:**
- Create: `zestmart/services/payments.py`
- Create: `zestmart/services/orders.py`
- Modify: `zestmart/routes/store.py` (add `/checkout`, `/track/<token>`, `/track/<token>/utr`, `/payment/razorpay/verify`, `/orders`, `/reorder/<order_id>`)
- Test: `tests/test_checkout_payments.py`

**Interfaces:**
- Consumes: `CartItem`, `Product`, `Order`, `OrderItem`, `StoreSettings`, `Address`, `normalize_indian_phone`
- Produces:
  - `haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float`
  - `calculate_delivery_fee(subtotal: int, fulfillment_type: str, settings: StoreSettings) -> int`
  - `build_upi_uri(upi_id: str, payee_name: str, amount: int, order_number: str) -> str`
  - `generate_qr_svg(payload: str) -> str`
  - `verify_razorpay_signature(rzp_order_id: str, rzp_payment_id: str, rzp_signature: str, secret: str) -> bool`
  - `create_order_from_cart(...) -> Order` (in `zestmart/services/orders.py`)

- [ ] **Step 1: Write the failing tests (including Review Focus #1, #2, #3)**

```python
# tests/test_checkout_payments.py
def test_checkout_ignores_tampered_totals_and_applies_free_delivery_threshold(client, app):
    # Posting total=1 delivery_fee=0 for a ₹150 Home Delivery order still charges ₹150 + ₹25 = ₹175
    # Posting a ₹350 Home Delivery order waives delivery fee (₹0)
    # Store Pickup always has ₹0 delivery fee
    ...

def test_checkout_atomic_stock_decrement_and_overstock_rollback(client, app):
    # If stock_qty drops below cart qty before submit, order fails cleanly and stock/cart remain intact
    ...

def test_direct_upi_qr_and_razorpay_signature_verification_and_guest_duplicate_phone(client, app):
    # Direct UPI creates Order in Awaiting Verification and accepts UTR on /track/<token>/utr
    # Guest with existing User.phone can place order without crashing or signing into existing account
    # Public /track/<token> masks phone and omits raw coordinates
    ...
```

- [ ] **Step 2: Run test to verify it fails**

Run: `./venv/bin/python -m pytest tests/test_checkout_payments.py -v`
Expected: FAIL

- [ ] **Step 3: Implement `zestmart/services/payments.py`, `zestmart/services/orders.py` (`create_order_from_cart`), and checkout/tracking/reorder routes in `zestmart/routes/store.py`**

Include:
- Pure-Python UPI deep link + QR SVG generator (using `qrcode` if available or lightweight deterministic matrix SVG/QR fallback so zero external network calls are needed).
- Optional Razorpay order creation & HMAC-SHA256 signature verification (`/payment/razorpay/verify`) creating `Order` + decrementing stock only after verified payment.
- Soft warning when dropped pin `haversine_km > settings.service_radius_km`.
- Guest "Save my details" saved in session with 1-tap OTP link prompt (never auto-attaching to existing `User`).
- Public `/track/<tracking_token>` showing masked phone (e.g. `******3210`) and no raw lat/lng exposure.

- [ ] **Step 4: Run test to verify it passes**

Run: `./venv/bin/python -m pytest tests/test_checkout_payments.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add zestmart/services/payments.py zestmart/services/orders.py zestmart/routes/store.py tests/test_checkout_payments.py
git commit -m "feat: add single-page checkout, UPI QR, Razorpay adapter, and tracking routes"
```

---

### Task 5: Order Lifecycle State Machine, Admin Portal, Role Enforcement & Profit Reports (CSV + `.xlsx`)

**Files:**
- Modify: `zestmart/services/orders.py` (add `transition_order_status`, `build_whatsapp_order_url`)
- Create: `zestmart/services/reports.py`
- Create: `zestmart/routes/admin.py`
- Modify: `zestmart/__init__.py` (register `admin` blueprint)
- Test: `tests/test_order_lifecycle.py`
- Test: `tests/test_admin_reports.py`

**Interfaces:**
- Consumes: `Order`, `OrderItem`, `Product`, `Category`, `StoreSettings`, `User`, `staff_required`, `admin_required`
- Produces:
  - `transition_order_status(order: Order, next_status: str, reason: str = "", rider_name: str = "") -> Order`
  - `build_whatsapp_order_url(order: Order, tracking_url: str, store_name: str) -> str`
  - `compute_profit_summary(start_date=None, end_date=None) -> dict`
  - `export_profit_xlsx(start_date=None, end_date=None) -> bytes`
  - `export_orders_csv(start_date=None, end_date=None) -> str`

- [ ] **Step 1: Write the failing tests (including Review Focus #4 & #5)**

```python
# tests/test_order_lifecycle.py & tests/test_admin_reports.py
def test_order_state_machine_and_single_stock_restore_on_reject(app):
    # Placed -> Accepted -> Preparing -> Out for Delivery -> Delivered passes
    # Placed -> Delivered raises ValueError
    # Rejecting restores stock once; rejecting again raises ValueError (no double restore)
    ...

def test_cashier_permissions_upload_security_and_profit_xlsx_export(client, app):
    # Cashier can update order status & adjust stock_qty, gets 403 on /admin/settings, /admin/staff, /admin/reports, price edit
    # Path traversal / .exe upload rejected
    # Admin monthly profit computes Revenue - COGS (cost_price_snapshot * qty) and returns valid .xlsx workbook
    ...
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `./venv/bin/python -m pytest tests/test_order_lifecycle.py tests/test_admin_reports.py -v`
Expected: FAIL

- [ ] **Step 3: Implement `transition_order_status`, `zestmart/services/reports.py`, and `zestmart/routes/admin.py`**

Implement valid transition map for Delivery (`Placed`→`Accepted`→`Preparing`→`Out for Delivery`→`Delivered`) and Pickup (`Placed`→`Accepted`→`Preparing`→`Ready for Pickup`→`Delivered`), stock restoration on `Rejected`, image upload validation (`secure_filename` + extension whitelist + UUID prefix), `Cashier` stock-only endpoint vs `Admin` full product/settings/staff/reports routes, and `openpyxl` `.xlsx` export matching `Monthly_Dashboard` & `Item_Profit_Tracker` columns.

- [ ] **Step 4: Run tests to verify they pass**

Run: `./venv/bin/python -m pytest tests/test_order_lifecycle.py tests/test_admin_reports.py -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add zestmart/services/orders.py zestmart/services/reports.py zestmart/routes/admin.py zestmart/__init__.py tests/test_order_lifecycle.py tests/test_admin_reports.py
git commit -m "feat: add order state machine, admin portal, role permissions, and Excel/CSV profit reports"
```

---

### Task 6: Responsive Bilingual PWA Storefront & Admin Templates + Static Assets

**Files:**
- Modify: `templates/base.html`, `templates/index.html`, `templates/cart.html`, `templates/orders.html`, `templates/login.html`, `templates/register.html`
- Create: `templates/checkout.html`, `templates/track.html`, `templates/offline.html`
- Create: `templates/admin/base_admin.html`, `templates/admin/login.html`, `templates/admin/dashboard.html`, `templates/admin/orders.html`, `templates/admin/products.html`, `templates/admin/settings.html`, `templates/admin/staff.html`, `templates/admin/reports.html`
- Delete obsolete `templates/payment.html` and `templates/admin.html` (after replacing with `admin/dashboard.html` & `checkout.html`/`track.html`)
- Create: `static/manifest.webmanifest`, `static/sw.js`, `static/icons/icon-192.svg`, `static/icons/icon-512.svg`
- Modify: `static/css/style.css`, `static/js/script.js`
- Test: `tests/test_pwa_and_templates.py`

**Interfaces:**
- Consumes: All routes, CSRF helper `csrf_token()`, i18n helper `t(key)`, `StoreSettings`
- Produces: Complete mobile-first customer PWA (installable manifest, service worker, `EN`/`हिन्दी` toggle, category pills, Buy Again shelf, Leaflet map pin checkout, live tracking stepper, UPI QR view) and desktop-friendly Admin Portal UI.

- [ ] **Step 1: Write the failing test**

```python
# tests/test_pwa_and_templates.py
def test_pwa_manifest_service_worker_and_bilingual_rendering(client):
    assert client.get("/manifest.webmanifest").status_code == 200
    assert client.get("/sw.js").status_code == 200
    res = client.get("/")
    assert res.status_code == 200
    assert b"ZestMart" in res.data
    res_hi = client.get("/lang/hi", follow_redirects=True)
    assert res_hi.status_code == 200
```

- [ ] **Step 2: Run test to verify it fails**

Run: `./venv/bin/python -m pytest tests/test_pwa_and_templates.py -v`
Expected: FAIL

- [ ] **Step 3: Build all customer & admin Jinja2 templates, `static/css/style.css`, `static/js/script.js`, PWA `manifest.webmanifest`, `sw.js`, and SVG icons**

Ensure clean accessibility (`aria-label`, semantic buttons/radios, responsive grid, mobile bottom/sticky cart bar), Leaflet CDN map on `/checkout` with graceful manual fallback if offline, and no hardcoded `$` prices or fake client-side products.

- [ ] **Step 4: Run full project test suite & verify everything passes**

Run: `./venv/bin/python -m pytest -v`
Expected: ALL tests pass with 0 warnings/errors.

- [ ] **Step 5: Commit**

```bash
git add templates static tests/test_pwa_and_templates.py
git commit -m "feat: add ZestMart PWA assets, bilingual storefront templates, and admin portal UI"
```

---

### Task 7: Final End-to-End Smoke Verification & Root Folder Rename (`SA-GroceryOnlineStore` → `ZestMart`)

**Files:**
- Modify: `docs/superpowers/specs/2026-11-26-kirana-mvp-design.md` (if any minor doc sync needed)
- Rename: `/Users/aryanpatel/CODE/GITHUB/SA-GroceryOnlineStore` → `/Users/aryanpatel/CODE/GITHUB/ZestMart` (executed as final step after confirming all tests pass)

- [ ] **Step 1: Run full `pytest` suite and Flask app smoke check (`python app.py` / test client walkthrough)**
- [ ] **Step 2: Verify `git status` is clean and all work is committed**
- [ ] **Step 3: Perform the final directory rename (`SA-GroceryOnlineStore` → `ZestMart`) or report exact path change so the user can reopen `ZestMart` in their editor**
