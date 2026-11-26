from urllib.parse import parse_qs, urlparse

import pytest

from zestmart.models import CartItem, Category, Order, Product, db
from zestmart.services.orders import (
    build_whatsapp_order_url,
    create_order_from_cart,
    transition_order_status,
)


def _create_sample_product(app, *, stock_qty: int = 10, price: int = 100, cost: int = 70) -> int:
    with app.app_context():
        cat = Category.query.first()
        if cat is None:
            cat = Category(name_en="Test Cat", slug="test-cat")
            db.session.add(cat)
            db.session.flush()
        product = Product(
            category_id=cat.id,
            name_en="Lifecycle Test Atta",
            name_hi="टेस्ट आटा",
            unit_label="1 kg",
            cost_price=cost,
            mrp=price,
            sale_price=price,
            stock_qty=stock_qty,
            is_active=True,
        )
        db.session.add(product)
        db.session.commit()
        return product.id


def _place_order(app, product_id: int, qty: int, *, fulfillment: str = "delivery", payment_method: str = "COD") -> int:
    with app.app_context():
        session_key = f"sess-{fulfillment}-{qty}-{payment_method}"
        db.session.add(CartItem(session_key=session_key, product_id=product_id, quantity=qty))
        db.session.commit()
        order = create_order_from_cart(
            user_id=None,
            session_key=session_key,
            customer_name="Amit Sharma",
            customer_phone="9876543210",
            fulfillment_type=fulfillment,
            delivery_address_text="12 Civil Lines, Bareilly" if fulfillment == "delivery" else "",
            pickup_slot="5:00 PM - 6:00 PM" if fulfillment == "pickup" else "",
            payment_method=payment_method,
        )
        return order.id


def test_order_state_machine_and_single_stock_restore_on_reject(app):
    product_id = _create_sample_product(app, stock_qty=10)

    # 1. Delivery happy path: Placed -> Accepted -> Preparing -> Out for Delivery -> Delivered
    delivery_order_id = _place_order(app, product_id, 3, fulfillment="delivery", payment_method="COD")
    with app.app_context():
        product = db.session.get(Product, product_id)
        assert product.stock_qty == 7

        order = db.session.get(Order, delivery_order_id)
        assert order.status == "Placed"

        # Invalid jump Placed -> Delivered raises ValueError
        with pytest.raises(ValueError):
            transition_order_status(order, "Delivered")

        # Invalid pickup-only state for delivery order
        with pytest.raises(ValueError):
            transition_order_status(order, "Ready for Pickup")

        transition_order_status(order, "Accepted")
        assert order.status == "Accepted"

        transition_order_status(order, "Preparing")
        assert order.status == "Preparing"

        transition_order_status(order, "Out for Delivery", rider_name="Raju")
        assert order.status == "Out for Delivery"
        assert order.assigned_rider_name == "Raju"

        transition_order_status(order, "Delivered")
        assert order.status == "Delivered"
        assert order.payment_status == "Paid"

        # Terminal state cannot transition further
        with pytest.raises(ValueError):
            transition_order_status(order, "Rejected", reason="Too late")

    # 2. Pickup happy path: Placed -> Accepted -> Preparing -> Ready for Pickup -> Delivered
    pickup_order_id = _place_order(app, product_id, 2, fulfillment="pickup", payment_method="UPI")
    with app.app_context():
        product = db.session.get(Product, product_id)
        assert product.stock_qty == 5

        order = db.session.get(Order, pickup_order_id)
        transition_order_status(order, "Accepted")
        transition_order_status(order, "Preparing")

        # Delivery-only state invalid for pickup
        with pytest.raises(ValueError):
            transition_order_status(order, "Out for Delivery")

        transition_order_status(order, "Ready for Pickup")
        assert order.status == "Ready for Pickup"
        transition_order_status(order, "Delivered")
        assert order.status == "Delivered"

    # 3. Rejection restores stock once; rejecting again raises ValueError (no double restore)
    reject_order_id = _place_order(app, product_id, 4, fulfillment="delivery", payment_method="COD")
    with app.app_context():
        product = db.session.get(Product, product_id)
        assert product.stock_qty == 1

        order = db.session.get(Order, reject_order_id)
        transition_order_status(order, "Rejected", reason="Item damaged")
        assert order.status == "Rejected"
        assert order.rejection_reason == "Item damaged"

        db.session.refresh(product)
        assert product.stock_qty == 5

        with pytest.raises(ValueError):
            transition_order_status(order, "Rejected", reason="Duplicate reject")

        db.session.refresh(product)
        assert product.stock_qty == 5


def test_build_whatsapp_order_url(app):
    product_id = _create_sample_product(app, stock_qty=5, price=150)
    order_id = _place_order(app, product_id, 2, fulfillment="delivery", payment_method="COD")

    with app.app_context():
        order = db.session.get(Order, order_id)
        tracking_url = f"https://zestmart.local/track/{order.tracking_token}"
        wa_url = build_whatsapp_order_url(order, tracking_url, "ZestMart")

        parsed = urlparse(wa_url)
        assert parsed.scheme == "https"
        assert parsed.netloc == "wa.me"
        params = parse_qs(parsed.query)
        assert "text" in params
        text = params["text"][0]
        assert order.order_number in text
        assert order.status in text
        assert f"₹{order.total_amount}" in text
        assert tracking_url in text
