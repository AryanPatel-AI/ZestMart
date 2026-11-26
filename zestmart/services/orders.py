from __future__ import annotations

import secrets
from urllib.parse import quote

from zestmart.models import (
    CartItem,
    Order,
    OrderItem,
    Product,
    StoreSettings,
    db,
    utcnow,
)
from zestmart.services.otp import normalize_indian_phone
from zestmart.services.payments import calculate_delivery_fee, haversine_km


class OrderCreationError(ValueError):
    """Raised when checkout validation or atomic stock allocation fails."""


def mask_phone(phone: str) -> str:
    """Mask a phone number for public tracking pages, e.g. '9876543210' -> '******3210'."""
    cleaned = (phone or "").strip()
    if len(cleaned) <= 4:
        return "*" * len(cleaned)
    return ("*" * (len(cleaned) - 4)) + cleaned[-4:]


def generate_order_number() -> str:
    """Generate a unique order number in the format ZM-YYYYMMDD-XXXX."""
    date_part = utcnow().strftime("%Y%m%d")
    for _ in range(10):
        suffix = secrets.token_hex(2).upper()
        candidate = f"ZM-{date_part}-{suffix}"
        if Order.query.filter_by(order_number=candidate).first() is None:
            return candidate
    return f"ZM-{date_part}-{secrets.token_hex(4).upper()}"


def check_delivery_radius_warning(
    delivery_lat: float | None,
    delivery_lng: float | None,
    settings: StoreSettings | None,
) -> tuple[bool, float | None]:
    """Return (is_outside_radius, distance_km) when coordinates and store settings exist."""
    if delivery_lat is None or delivery_lng is None or settings is None:
        return False, None
    dist = haversine_km(settings.store_lat, settings.store_lng, delivery_lat, delivery_lng)
    return dist > float(settings.service_radius_km), round(dist, 2)


def _fetch_cart_items(user_id: int | None, session_key: str) -> list[CartItem]:
    if user_id is not None:
        return (
            CartItem.query.filter_by(user_id=user_id)
            .order_by(CartItem.id.asc())
            .all()
        )
    if session_key:
        return (
            CartItem.query.filter_by(session_key=session_key, user_id=None)
            .order_by(CartItem.id.asc())
            .all()
        )
    return []


def create_order_from_cart(
    *,
    user_id: int | None,
    session_key: str,
    customer_name: str,
    customer_phone: str,
    fulfillment_type: str = "delivery",
    delivery_address_text: str = "",
    delivery_landmark: str = "",
    delivery_lat: float | None = None,
    delivery_lng: float | None = None,
    delivery_instructions: str = "",
    pickup_slot: str = "",
    payment_method: str = "COD",
    payment_status: str | None = None,
    payment_ref: str = "",
    order_number: str | None = None,
) -> Order:
    """
    Atomically validate cart items & stock, recompute server-side totals from live DB prices,
    decrement stock_qty, create Order + OrderItems, and clear the cart.
    Rolls back cleanly if any item is inactive or under-stocked.
    """
    clean_name = (customer_name or "").strip()
    if not clean_name:
        raise OrderCreationError("Please enter your full name.")

    try:
        normalized_phone = normalize_indian_phone(customer_phone)
    except ValueError as exc:
        raise OrderCreationError(str(exc)) from exc

    normalized_fulfillment = (fulfillment_type or "delivery").strip().lower()
    if normalized_fulfillment not in {"delivery", "pickup"}:
        raise OrderCreationError("Please choose Home Delivery or Store Pickup.")

    clean_address = (delivery_address_text or "").strip()
    if normalized_fulfillment == "delivery" and not clean_address:
        raise OrderCreationError("Please enter your delivery address.")

    normalized_method = (payment_method or "COD").strip().upper()
    if normalized_method not in {"COD", "UPI", "RAZORPAY"}:
        raise OrderCreationError("Invalid payment method selected.")

    cart_items = _fetch_cart_items(user_id, session_key)
    if not cart_items:
        raise OrderCreationError("Your cart is empty.")

    default_payment_status = {
        "COD": "Payment Pending (COD)",
        "UPI": "Awaiting Verification",
        "RAZORPAY": "Paid",
    }[normalized_method]
    resolved_payment_status = payment_status or default_payment_status

    settings = StoreSettings.query.first()

    try:
        subtotal = 0
        order_items_to_create: list[OrderItem] = []

        for ci in cart_items:
            product = db.session.get(Product, ci.product_id)
            if product is None:
                raise OrderCreationError("One of the items in your cart is no longer available.")
            db.session.refresh(product)

            if not product.is_active:
                raise OrderCreationError(f"{product.name_en} is currently unavailable.")

            qty = int(ci.quantity)
            if qty <= 0:
                raise OrderCreationError("Invalid cart quantity.")

            if product.stock_qty < qty:
                raise OrderCreationError(
                    f"Only {product.stock_qty} units of {product.name_en} available in stock."
                )

            product.stock_qty -= qty
            unit_price = product.effective_price
            line_total = unit_price * qty
            subtotal += line_total

            order_items_to_create.append(
                OrderItem(
                    product_id=product.id,
                    product_name_snapshot=product.name_en,
                    unit_label_snapshot=product.unit_label,
                    cost_price_snapshot=product.cost_price,
                    unit_price=unit_price,
                    quantity=qty,
                    line_total=line_total,
                )
            )

        delivery_fee = calculate_delivery_fee(subtotal, normalized_fulfillment, settings)
        total_amount = subtotal + delivery_fee

        order = Order(
            order_number=order_number or generate_order_number(),
            tracking_token=secrets.token_urlsafe(16),
            # Never auto-attach guest orders to an existing User by duplicate phone.
            user_id=user_id,
            customer_name=clean_name,
            customer_phone=normalized_phone,
            fulfillment_type=normalized_fulfillment,
            delivery_address_text=clean_address if normalized_fulfillment == "delivery" else "",
            delivery_landmark=(delivery_landmark or "").strip() if normalized_fulfillment == "delivery" else "",
            delivery_lat=delivery_lat if normalized_fulfillment == "delivery" else None,
            delivery_lng=delivery_lng if normalized_fulfillment == "delivery" else None,
            delivery_instructions=(delivery_instructions or "").strip(),
            pickup_slot=(pickup_slot or "").strip() if normalized_fulfillment == "pickup" else "",
            subtotal=subtotal,
            delivery_fee=delivery_fee,
            total_amount=total_amount,
            payment_method=normalized_method,
            payment_status=resolved_payment_status,
            payment_ref=(payment_ref or "").strip(),
            status="Placed",
        )
        db.session.add(order)
        db.session.flush()

        for oi in order_items_to_create:
            oi.order_id = order.id
            db.session.add(oi)

        for ci in cart_items:
            db.session.delete(ci)

        db.session.commit()
        return order
    except Exception:
        db.session.rollback()
        raise


def transition_order_status(
    order: Order,
    next_status: str,
    reason: str = "",
    rider_name: str = "",
) -> Order:
    """
    Transition an order to next_status enforcing ORDER_TRANSITIONS.
    Restores Product.stock_qty once when transitioning to 'Rejected'.
    Raises ValueError on invalid transitions.
    """
    target_status = (next_status or "").strip()
    if not order.can_transition_to(target_status):
        raise ValueError(f"Cannot transition order from '{order.status}' to '{target_status}'.")

    if target_status == "Rejected":
        for item in order.items:
            product = db.session.get(Product, item.product_id)
            if product is not None:
                product.stock_qty += int(item.quantity)
        if reason and reason.strip():
            order.rejection_reason = reason.strip()

    if rider_name and rider_name.strip():
        order.assigned_rider_name = rider_name.strip()

    if target_status == "Delivered" and order.payment_method == "COD":
        order.payment_status = "Paid"

    order.status = target_status
    db.session.commit()
    return order


def build_whatsapp_order_url(order: Order, tracking_url: str, store_name: str) -> str:
    """Build a WhatsApp click-to-chat URL with order summary and tracking link."""
    digits = "".join(ch for ch in (order.customer_phone or "") if ch.isdigit())
    wa_phone = f"91{digits[-10:]}" if len(digits) >= 10 else ""
    message = (
        f"Namaste from {store_name}! "
        f"Order {order.order_number} status: {order.status}. "
        f"Total: ₹{order.total_amount}. "
        f"Track here: {tracking_url}"
    )
    encoded = quote(message, safe="")
    if wa_phone:
        return f"https://wa.me/{wa_phone}?text={encoded}"
    return f"https://wa.me/?text={encoded}"
