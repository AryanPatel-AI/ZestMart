from __future__ import annotations

from functools import wraps
from typing import Callable

from flask import abort, redirect, request, session, url_for
from werkzeug.routing import BuildError

from zestmart.i18n import SUPPORTED_LANGS
from zestmart.models import CartItem, User, db


def is_safe_next_url(target: str | None) -> bool:
    """Return True if target is a safe relative application path."""
    if not target or not isinstance(target, str):
        return False
    return target.startswith("/") and not target.startswith("//") and not target.startswith("/\\")


def current_user() -> User | None:
    """Return the active authenticated User for the current session, or None."""
    user_id = session.get("user_id")
    if not user_id:
        return None
    user = db.session.get(User, user_id)
    if user is None or not user.is_active:
        session.pop("user_id", None)
        return None
    return user


def merge_guest_cart_to_user(user_id: int) -> None:
    """Attach any anonymous session cart items to the signed-in user."""
    cart_key = session.get("cart_key")
    if not cart_key:
        return

    guest_items = CartItem.query.filter_by(session_key=cart_key, user_id=None).all()
    if not guest_items:
        return

    existing_by_product = {
        item.product_id: item
        for item in CartItem.query.filter_by(user_id=user_id).all()
    }
    for guest_item in guest_items:
        product = guest_item.product
        existing = existing_by_product.get(guest_item.product_id)

        if product is None or not product.is_active or product.stock_qty <= 0:
            db.session.delete(guest_item)
            if existing is not None:
                db.session.delete(existing)
                existing_by_product.pop(guest_item.product_id, None)
            continue

        max_stock = product.stock_qty
        if existing is not None:
            existing.quantity = min(existing.quantity + guest_item.quantity, max_stock)
            db.session.delete(guest_item)
        else:
            guest_item.user_id = user_id
            guest_item.session_key = None
            guest_item.quantity = max(1, min(guest_item.quantity, max_stock))
            existing_by_product[guest_item.product_id] = guest_item

    session.pop("cart_key", None)
    db.session.commit()


def login_user(user: User) -> None:
    """Sign a user into the current Flask session and sync language/cart."""
    session["user_id"] = user.id
    if user.preferred_lang in SUPPORTED_LANGS:
        session["lang"] = user.preferred_lang
    merge_guest_cart_to_user(user.id)


def logout_user() -> None:
    """Clear authentication keys from the current Flask session."""
    session.pop("user_id", None)
    session.pop("otp_phone", None)


def _login_redirect_url() -> str:
    if request.path.startswith("/admin"):
        try:
            return url_for("admin.login", next=request.path)
        except BuildError:
            return f"/admin/login?next={request.path}"
    try:
        return url_for("auth.login", next=request.path)
    except BuildError:
        return f"/login?next={request.path}"


def staff_required(view: Callable) -> Callable:
    """Allow only authenticated 'admin' or 'cashier' users."""

    @wraps(view)
    def wrapped(*args, **kwargs):
        user = current_user()
        if user is None:
            return redirect(_login_redirect_url())
        if user.role not in ("admin", "cashier"):
            abort(403)
        return view(*args, **kwargs)

    return wrapped


def admin_required(view: Callable) -> Callable:
    """Allow only authenticated 'admin' users."""

    @wraps(view)
    def wrapped(*args, **kwargs):
        user = current_user()
        if user is None:
            return redirect(_login_redirect_url())
        if user.role != "admin":
            abort(403)
        return view(*args, **kwargs)

    return wrapped
