import hashlib
import hmac

from zestmart.models import CartItem, Category, Order, Product, StoreSettings, User, db


def _create_product(name: str, mrp: int, stock_qty: int = 10, is_active: bool = True) -> Product:
    category = Category.query.first()
    if category is None:
        category = Category(name_en="Test Cat", slug="test-cat", is_active=True)
        db.session.add(category)
        db.session.flush()
    product = Product(
        category_id=category.id,
        name_en=name,
        mrp=mrp,
        sale_price=None,
        stock_qty=stock_qty,
        is_active=is_active,
    )
    db.session.add(product)
    db.session.commit()
    return product


def test_checkout_ignores_tampered_totals_and_applies_free_delivery_threshold(client, app):
    with app.app_context():
        p150 = _create_product("Atta Pack", mrp=150, stock_qty=10)
        p350 = _create_product("Ghee Jar", mrp=350, stock_qty=10)
        p150_id = p150.id
        p350_id = p350.id

    # 1) Home Delivery under threshold (₹150 < ₹299) with tampered total=1 & delivery_fee=0
    client.post(f"/cart/add/{p150_id}", data={"quantity": "1"})
    resp = client.post(
        "/checkout",
        data={
            "customer_name": "Ramesh Kumar",
            "customer_phone": "+91 9876543210",
            "fulfillment_type": "delivery",
            "delivery_address_text": "12 Civil Lines, Bareilly",
            "delivery_landmark": "Near Patel Chowk",
            "payment_method": "COD",
            "subtotal": "1",
            "delivery_fee": "0",
            "total": "1",
            "total_amount": "1",
        },
        follow_redirects=False,
    )
    assert resp.status_code in (302, 303)

    with app.app_context():
        order = Order.query.order_by(Order.id.desc()).first()
        assert order is not None
        assert order.subtotal == 150
        assert order.delivery_fee == 25
        assert order.total_amount == 175
        assert order.payment_method == "COD"
        assert order.payment_status == "Payment Pending (COD)"
        assert order.customer_phone == "9876543210"

    # 2) Home Delivery >= free_delivery_threshold (₹350 >= ₹299) -> ₹0 delivery fee
    client.post(f"/cart/add/{p350_id}", data={"quantity": "1"})
    resp = client.post(
        "/checkout",
        data={
            "customer_name": "Ramesh Kumar",
            "customer_phone": "9876543210",
            "fulfillment_type": "delivery",
            "delivery_address_text": "12 Civil Lines, Bareilly",
            "payment_method": "COD",
        },
        follow_redirects=False,
    )
    assert resp.status_code in (302, 303)

    with app.app_context():
        order = Order.query.order_by(Order.id.desc()).first()
        assert order.subtotal == 350
        assert order.delivery_fee == 0
        assert order.total_amount == 350

    # 3) Store Pickup always has ₹0 delivery fee even under threshold (₹150)
    client.post(f"/cart/add/{p150_id}", data={"quantity": "1"})
    resp = client.post(
        "/checkout",
        data={
            "customer_name": "Ramesh Kumar",
            "customer_phone": "9876543210",
            "fulfillment_type": "pickup",
            "pickup_slot": "5:00 PM - 6:00 PM",
            "payment_method": "COD",
        },
        follow_redirects=False,
    )
    assert resp.status_code in (302, 303)

    with app.app_context():
        order = Order.query.order_by(Order.id.desc()).first()
        assert order.fulfillment_type == "pickup"
        assert order.subtotal == 150
        assert order.delivery_fee == 0
        assert order.total_amount == 150


def test_checkout_atomic_stock_decrement_and_overstock_rollback(client, app):
    with app.app_context():
        pa = _create_product("Sugar 1kg", mrp=50, stock_qty=10)
        pb = _create_product("Mustard Oil 1L", mrp=160, stock_qty=5)
        pa_id, pb_id = pa.id, pb.id

    client.post(f"/cart/add/{pa_id}", data={"quantity": "2"})
    client.post(f"/cart/add/{pb_id}", data={"quantity": "3"})

    # Simulate concurrent stock drop on Product B before checkout submit
    with app.app_context():
        pb_db = db.session.get(Product, pb_id)
        pb_db.stock_qty = 1
        db.session.commit()

    resp = client.post(
        "/checkout",
        data={
            "customer_name": "Sita Devi",
            "customer_phone": "9811122233",
            "fulfillment_type": "delivery",
            "delivery_address_text": "45 Rajendra Nagar, Bareilly",
            "payment_method": "COD",
        },
        follow_redirects=True,
    )
    assert resp.status_code in (200, 400)

    with app.app_context():
        # No order created, Product A stock untouched (10), Product B stock untouched (1), cart intact
        assert Order.query.count() == 0
        assert db.session.get(Product, pa_id).stock_qty == 10
        assert db.session.get(Product, pb_id).stock_qty == 1
        assert CartItem.query.count() == 2

        # Restock Product B to 5 and retry checkout -> atomic decrement & cart clear
        db.session.get(Product, pb_id).stock_qty = 5
        db.session.commit()

    resp = client.post(
        "/checkout",
        data={
            "customer_name": "Sita Devi",
            "customer_phone": "9811122233",
            "fulfillment_type": "delivery",
            "delivery_address_text": "45 Rajendra Nagar, Bareilly",
            "payment_method": "COD",
        },
        follow_redirects=False,
    )
    assert resp.status_code in (302, 303)

    with app.app_context():
        assert Order.query.count() == 1
        assert db.session.get(Product, pa_id).stock_qty == 8
        assert db.session.get(Product, pb_id).stock_qty == 2
        assert CartItem.query.count() == 0


def test_direct_upi_qr_and_razorpay_signature_verification_and_guest_duplicate_phone(client, app):
    with app.app_context():
        existing_user = User(name="Existing Customer", phone="9876543210", role="customer")
        db.session.add(existing_user)
        db.session.commit()
        existing_user_id = existing_user.id

        prod = _create_product("Basmati Rice", mrp=120, stock_qty=10)
        prod_id = prod.id

    # Guest checkout with an existing User's phone + Direct UPI + Save details
    client.post(f"/cart/add/{prod_id}", data={"quantity": "1"})
    resp = client.post(
        "/checkout",
        data={
            "customer_name": "Guest Buyer",
            "customer_phone": "9876543210",
            "fulfillment_type": "delivery",
            "delivery_address_text": "88 Prem Nagar, Bareilly",
            "delivery_lat": "28.3691",
            "delivery_lng": "79.4321",
            "payment_method": "UPI",
            "save_details": "1",
        },
        follow_redirects=False,
    )
    assert resp.status_code in (302, 303)

    with client.session_transaction() as sess:
        assert sess.get("user_id") is None
        assert sess.get("guest_checkout_details", {}).get("customer_phone") == "9876543210"

    with app.app_context():
        upi_order = Order.query.order_by(Order.id.desc()).first()
        assert upi_order is not None
        assert upi_order.user_id is None
        assert existing_user_id is not None
        assert upi_order.payment_method == "UPI"
        assert upi_order.payment_status == "Awaiting Verification"
        token = upi_order.tracking_token
        order_number = upi_order.order_number

    # Public tracking page renders UPI QR SVG, masks phone, and omits raw lat/lng
    track_resp = client.get(f"/track/{token}")
    assert track_resp.status_code == 200
    html = track_resp.get_data(as_text=True)
    assert order_number in html
    assert "<svg" in html
    assert "upi://pay" in html
    assert "******3210" in html
    assert "9876543210" not in html
    assert "28.3691" not in html
    assert "79.4321" not in html

    # UTR submission on /track/<token>/utr
    utr_resp = client.post(
        f"/track/{token}/utr",
        data={"utr": "UTR412345678901"},
        follow_redirects=True,
    )
    assert utr_resp.status_code == 200
    with app.app_context():
        refreshed = Order.query.filter_by(tracking_token=token).first()
        assert refreshed.payment_ref == "UTR412345678901"
        assert refreshed.payment_status == "Awaiting Verification"

    # Razorpay verification (invalid vs valid signature)
    from zestmart.services.payments import verify_razorpay_signature

    secret = "rzp_test_secret_abc"
    app.config["RAZORPAY_KEY_SECRET"] = secret
    rzp_order_id = "order_Test123"
    rzp_payment_id = "pay_Test456"
    valid_sig = hmac.new(
        secret.encode("utf-8"),
        f"{rzp_order_id}|{rzp_payment_id}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    assert verify_razorpay_signature(rzp_order_id, rzp_payment_id, valid_sig, secret) is True
    assert verify_razorpay_signature(rzp_order_id, rzp_payment_id, "bad_sig", secret) is False

    client.post(f"/cart/add/{prod_id}", data={"quantity": "2"})
    bad_resp = client.post(
        "/payment/razorpay/verify",
        data={
            "razorpay_order_id": rzp_order_id,
            "razorpay_payment_id": rzp_payment_id,
            "razorpay_signature": "tampered_signature",
            "customer_name": "Ramesh",
            "customer_phone": "9812345678",
            "fulfillment_type": "pickup",
        },
    )
    assert bad_resp.status_code == 400
    with app.app_context():
        assert db.session.get(Product, prod_id).stock_qty == 9  # only 1 deducted from UPI order
        assert CartItem.query.count() == 1

    good_resp = client.post(
        "/payment/razorpay/verify",
        data={
            "razorpay_order_id": rzp_order_id,
            "razorpay_payment_id": rzp_payment_id,
            "razorpay_signature": valid_sig,
            "customer_name": "Ramesh",
            "customer_phone": "9812345678",
            "fulfillment_type": "pickup",
        },
        follow_redirects=False,
    )
    assert good_resp.status_code in (200, 302, 303)
    with app.app_context():
        rzp_order = Order.query.order_by(Order.id.desc()).first()
        assert rzp_order.payment_method == "RAZORPAY"
        assert rzp_order.payment_status == "Paid"
        assert rzp_order.payment_ref == rzp_payment_id
        assert db.session.get(Product, prod_id).stock_qty == 7
        assert CartItem.query.count() == 0


def test_haversine_radius_warning_and_orders_history_and_reorder(client, app):
    from zestmart.services.payments import haversine_km

    # ~1.5 km inside Bareilly vs >10 km outside 5 km radius
    with app.app_context():
        settings = StoreSettings.query.first()
        near_km = haversine_km(settings.store_lat, settings.store_lng, settings.store_lat + 0.01, settings.store_lng)
        far_km = haversine_km(settings.store_lat, settings.store_lng, settings.store_lat + 0.15, settings.store_lng)
        assert 0.5 < near_km < 2.0
        assert far_km > settings.service_radius_km

        u1 = User(name="Usha", phone="9800011122", role="customer")
        u2 = User(name="Other", phone="9800099988", role="customer")
        db.session.add_all([u1, u2])
        db.session.commit()
        u1_id, u2_id = u1.id, u2.id
        prod = _create_product("Toor Dal 1kg", mrp=160, stock_qty=5)
        prod_id = prod.id

    with client.session_transaction() as sess:
        sess["user_id"] = u1_id

    client.post(f"/cart/add/{prod_id}", data={"quantity": "2"})
    resp = client.post(
        "/checkout",
        data={
            "customer_name": "Usha",
            "customer_phone": "9800011122",
            "fulfillment_type": "delivery",
            "delivery_address_text": "Far Outskirts, Bareilly",
            "delivery_lat": "28.5200",
            "delivery_lng": "79.4304",
            "payment_method": "COD",
        },
        follow_redirects=True,
    )
    assert resp.status_code == 200
    assert "radius" in resp.get_data(as_text=True).lower()

    orders_resp = client.get("/orders")
    assert orders_resp.status_code == 200
    with app.app_context():
        order = Order.query.filter_by(user_id=u1_id).first()
        assert order is not None
        assert order.order_number in orders_resp.get_data(as_text=True)
        order_id = order.id

    # Reorder adds available stock back to cart
    reorder_resp = client.post(f"/reorder/{order_id}", follow_redirects=False)
    assert reorder_resp.status_code in (302, 303)
    with app.app_context():
        ci = CartItem.query.filter_by(user_id=u1_id, product_id=prod_id).first()
        assert ci is not None
        assert ci.quantity == 2

    # Another user cannot reorder u1's order (IDOR -> 403)
    with client.session_transaction() as sess:
        sess["user_id"] = u2_id
    forbidden_resp = client.post(f"/reorder/{order_id}")
    assert forbidden_resp.status_code == 403
