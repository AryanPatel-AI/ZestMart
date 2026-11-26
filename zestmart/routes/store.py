from __future__ import annotations

import difflib
import re
import uuid
from urllib.parse import urlparse

from flask import (
    Blueprint,
    abort,
    flash,
    redirect,
    render_template,
    request,
    session,
    url_for,
)
from sqlalchemy import or_

from zestmart.auth_utils import current_user, is_safe_next_url
from zestmart.models import (
    CartItem,
    Category,
    Order,
    OrderItem,
    Product,
    StoreSettings,
    db,
)

store_bp = Blueprint("store", __name__)

_TOKEN_SPLIT_RE = re.compile(r"[\s,/\-|]+")


def _ensure_cart_key() -> str:
    """Return the persistent guest cart UUID, creating one in session if absent."""
    cart_key = session.get("cart_key")
    if not cart_key:
        cart_key = uuid.uuid4().hex
        session["cart_key"] = cart_key
    return cart_key


def _safe_redirect_target(default_endpoint: str) -> str:
    """Resolve a safe relative redirect target from form/next/referrer or fallback."""
    candidate = request.form.get("next") or request.args.get("next")
    if is_safe_next_url(candidate):
        return candidate  # type: ignore[return-value]
    if request.referrer:
        parsed = urlparse(request.referrer)
        if parsed.path and is_safe_next_url(parsed.path):
            return f"{parsed.path}?{parsed.query}" if parsed.query else parsed.path
    return url_for(default_endpoint)


def _is_truthy_flag(value: str | None) -> bool:
    return (value or "").strip().lower() in {"1", "true", "yes", "on"}


def _score_product_match(product: Product, query: str) -> int:
    """Return relevance score > 0 if product matches query via substring, synonym, or typo-tolerance."""
    q_norm = query.strip().lower()
    if not q_norm:
        return 1

    name_en = (product.name_en or "").lower()
    name_hi = (product.name_hi or "").lower()
    synonyms = (product.synonyms or "").lower()
    cat_en = (product.category.name_en if product.category else "").lower()
    cat_hi = (product.category.name_hi if product.category else "").lower()
    haystack = " ".join(part for part in (name_en, name_hi, synonyms, cat_en, cat_hi) if part)

    if q_norm in name_en or q_norm in name_hi:
        return 100
    if q_norm in synonyms:
        return 85
    if q_norm in haystack:
        return 70

    tokens = [tok for tok in _TOKEN_SPLIT_RE.split(q_norm) if tok]
    if not tokens:
        return 0

    vocab = [
        w
        for w in _TOKEN_SPLIT_RE.split(f"{name_en} {name_hi} {synonyms}")
        if len(w) >= 2
    ]

    total_score = 0
    for tok in tokens:
        if tok in haystack:
            total_score += 40
            continue
        if len(tok) >= 3 and vocab:
            close = difflib.get_close_matches(tok, vocab, n=1, cutoff=0.72)
            if close:
                total_score += 25
                continue
        return 0

    return total_score


def _get_buy_again_products(user, limit: int = 8) -> list[Product]:
    """Return distinct active products ordered by the logged-in user's most recent orders."""
    if user is None:
        return []

    ownership_filter = (
        or_(Order.user_id == user.id, Order.customer_phone == user.phone)
        if user.phone
        else (Order.user_id == user.id)
    )

    rows = (
        OrderItem.query.join(Order, OrderItem.order_id == Order.id)
        .join(Product, OrderItem.product_id == Product.id)
        .filter(ownership_filter, Product.is_active.is_(True))
        .order_by(Order.created_at.desc(), Order.id.desc(), OrderItem.id.desc())
        .all()
    )

    seen_ids: set[int] = set()
    products: list[Product] = []
    for order_item in rows:
        prod = order_item.product
        if prod is None or not prod.is_active or prod.id in seen_ids:
            continue
        seen_ids.add(prod.id)
        products.append(prod)
        if len(products) >= limit:
            break
    return products


def get_cart_summary(user_id: int | None, session_key: str) -> dict:
    """Return active cart line items, item count, subtotal, delivery fee, and total in ₹."""
    settings = StoreSettings.query.first()
    flat_delivery_fee = settings.flat_delivery_fee if settings else 25
    free_threshold = settings.free_delivery_threshold if settings else 299

    if user_id is not None:
        raw_items = (
            CartItem.query.filter_by(user_id=user_id)
            .order_by(CartItem.id.asc())
            .all()
        )
    elif session_key:
        raw_items = (
            CartItem.query.filter_by(session_key=session_key, user_id=None)
            .order_by(CartItem.id.asc())
            .all()
        )
    else:
        raw_items = []

    items: list[dict] = []
    subtotal = 0
    item_count = 0

    for ci in raw_items:
        product = ci.product
        if product is None or not product.is_active or product.stock_qty <= 0:
            continue
        qty = max(1, min(int(ci.quantity), int(product.stock_qty)))
        unit_price = product.effective_price
        line_total = unit_price * qty
        subtotal += line_total
        item_count += qty
        items.append(
            {
                "id": ci.id,
                "cart_item": ci,
                "product": product,
                "product_id": product.id,
                "quantity": qty,
                "unit_price": unit_price,
                "line_total": line_total,
            }
        )

    delivery_fee = 0 if (subtotal == 0 or subtotal >= free_threshold) else flat_delivery_fee
    total = subtotal + delivery_fee
    free_delivery_remaining = max(0, free_threshold - subtotal) if subtotal > 0 else free_threshold

    return {
        "items": items,
        "item_count": item_count,
        "distinct_count": len(items),
        "subtotal": subtotal,
        "delivery_fee": delivery_fee,
        "total": total,
        "flat_delivery_fee": flat_delivery_fee,
        "free_delivery_threshold": free_threshold,
        "free_delivery_remaining": free_delivery_remaining,
    }


@store_bp.route("/")
def index():
    q = (request.args.get("q") or "").strip()
    category_slug = (request.args.get("category") or "").strip()
    offers_only = _is_truthy_flag(request.args.get("offers"))
    in_stock_only = _is_truthy_flag(request.args.get("in_stock"))
    sort = (request.args.get("sort") or "featured").strip()
    if sort not in {"featured", "price_asc", "price_desc"}:
        sort = "featured"

    categories = (
        Category.query.filter_by(is_active=True)
        .order_by(Category.sort_order.asc(), Category.id.asc())
        .all()
    )

    product_query = (
        Product.query.join(Category, Product.category_id == Category.id)
        .filter(Product.is_active.is_(True), Category.is_active.is_(True))
    )

    if category_slug:
        product_query = product_query.filter(Category.slug == category_slug)
    if offers_only:
        product_query = product_query.filter(
            Product.sale_price.isnot(None), Product.sale_price < Product.mrp
        )
    if in_stock_only:
        product_query = product_query.filter(Product.stock_qty > 0)

    candidates = product_query.all()

    if q:
        scored: list[tuple[int, Product]] = []
        for prod in candidates:
            score = _score_product_match(prod, q)
            if score > 0:
                scored.append((score, prod))
        if sort == "price_asc":
            products = [p for _, p in sorted(scored, key=lambda sp: (sp[1].effective_price, sp[1].id))]
        elif sort == "price_desc":
            products = [p for _, p in sorted(scored, key=lambda sp: (-sp[1].effective_price, sp[1].id))]
        else:
            products = [
                p
                for _, p in sorted(
                    scored,
                    key=lambda sp: (-sp[0], not sp[1].is_featured, sp[1].id),
                )
            ]
    else:
        if sort == "price_asc":
            products = sorted(candidates, key=lambda p: (p.effective_price, p.id))
        elif sort == "price_desc":
            products = sorted(candidates, key=lambda p: (-p.effective_price, p.id))
        else:
            products = sorted(candidates, key=lambda p: (not p.is_featured, p.id))

    user = current_user()
    buy_again_products = _get_buy_again_products(user)

    return render_template(
        "index.html",
        categories=categories,
        products=products,
        buy_again_products=buy_again_products,
        q=q,
        selected_category=category_slug,
        offers_only=offers_only,
        in_stock_only=in_stock_only,
        sort=sort,
    )


@store_bp.route("/cart")
def view_cart():
    user = current_user()
    summary = get_cart_summary(
        user.id if user is not None else None,
        session.get("cart_key", ""),
    )
    return render_template("cart.html", cart_summary=summary)


@store_bp.route("/cart/add/<int:product_id>", methods=["POST"])
def add_to_cart(product_id: int):
    product = db.session.get(Product, product_id)
    if product is None:
        abort(404)

    target = _safe_redirect_target("store.index")

    raw_qty = request.form.get("quantity", "1")
    try:
        requested_qty = int(raw_qty)
    except (TypeError, ValueError):
        flash("Please enter a valid quantity.", "error")
        return redirect(target)

    if requested_qty <= 0:
        flash("Quantity must be at least 1.", "error")
        return redirect(target)

    if not product.is_active or product.stock_qty <= 0:
        flash(f"{product.name_en} is currently out of stock.", "error")
        return redirect(target)

    user = current_user()
    if user is not None:
        existing = CartItem.query.filter_by(user_id=user.id, product_id=product.id).first()
        session_key = None
        owner_user_id = user.id
    else:
        session_key = _ensure_cart_key()
        existing = CartItem.query.filter_by(
            session_key=session_key, user_id=None, product_id=product.id
        ).first()
        owner_user_id = None

    current_qty = existing.quantity if existing is not None else 0
    desired_qty = current_qty + requested_qty

    if desired_qty > product.stock_qty:
        capped_qty = product.stock_qty
        if existing is not None:
            existing.quantity = capped_qty
        else:
            db.session.add(
                CartItem(
                    user_id=owner_user_id,
                    session_key=session_key,
                    product_id=product.id,
                    quantity=capped_qty,
                )
            )
        db.session.commit()
        flash(
            f"Only {product.stock_qty} units of {product.name_en} available in stock.",
            "error",
        )
        return redirect(target)

    if existing is not None:
        existing.quantity = desired_qty
    else:
        db.session.add(
            CartItem(
                user_id=owner_user_id,
                session_key=session_key,
                product_id=product.id,
                quantity=desired_qty,
            )
        )
    db.session.commit()
    flash(f"Added {product.name_en} to your cart.", "success")
    return redirect(target)


@store_bp.route("/cart/update/<int:item_id>", methods=["POST"])
def update_cart_item(item_id: int):
    item = db.session.get(CartItem, item_id)
    if item is None:
        abort(404)

    user = current_user()
    session_key = session.get("cart_key", "")
    is_owner = (
        (user is not None and item.user_id == user.id)
        or (user is None and bool(session_key) and item.user_id is None and item.session_key == session_key)
    )
    if not is_owner:
        abort(403)

    target = _safe_redirect_target("store.view_cart")

    raw_qty = request.form.get("quantity", "1")
    try:
        new_qty = int(raw_qty)
    except (TypeError, ValueError):
        flash("Please enter a valid quantity.", "error")
        return redirect(target)

    if new_qty <= 0:
        db.session.delete(item)
        db.session.commit()
        flash("Item removed from cart.", "info")
        return redirect(target)

    product = item.product
    if product is None or not product.is_active or product.stock_qty <= 0:
        db.session.delete(item)
        db.session.commit()
        flash("Item was removed because it is no longer in stock.", "error")
        return redirect(target)

    if new_qty > product.stock_qty:
        item.quantity = product.stock_qty
        db.session.commit()
        flash(
            f"Only {product.stock_qty} units of {product.name_en} available in stock.",
            "error",
        )
        return redirect(target)

    item.quantity = new_qty
    db.session.commit()
    flash("Cart updated.", "success")
    return redirect(target)
