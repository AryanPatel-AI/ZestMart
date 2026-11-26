import re

from zestmart import create_app
from zestmart.models import CartItem, Category, Order, OrderItem, Product, User, db


def test_smart_search_matches_hindi_synonyms_and_out_of_stock_blocked(client, app):
    # Storefront renders live DB products in ₹ without legacy hardcoded $ items
    home_resp = client.get("/")
    assert home_resp.status_code == 200
    home_html = home_resp.get_data(as_text=True)
    assert "₹" in home_html
    assert "$" not in home_html
    assert "Aashirvaad Shudh Chakki Atta" in home_html

    # Searching Hindi transliteration synonym 'gehu' or English 'flour' finds Atta
    for term in ("gehu", "flour", "ashirvad"):
        resp = client.get(f"/?q={term}")
        assert resp.status_code == 200
        html = resp.get_data(as_text=True)
        assert "Aashirvaad Shudh Chakki Atta" in html
        assert "Surf Excel" not in html

    # Searching Hindi script matches name_hi
    hi_resp = client.get("/?q=दूध")
    assert hi_resp.status_code == 200
    assert "Amul Taaza Toned Milk" in hi_resp.get_data(as_text=True)

    # Zero-stock and inactive products cannot be added to cart
    with app.app_context():
        cat = Category.query.first()
        oos_product = Product(
            category_id=cat.id,
            name_en="Out Of Stock Sugar",
            name_hi="खत्म चीनी",
            synonyms="oos_sugar",
            mrp=50,
            sale_price=45,
            stock_qty=0,
            is_active=True,
        )
        inactive_product = Product(
            category_id=cat.id,
            name_en="Archived Biscuit",
            name_hi="बंद बिस्कुट",
            synonyms="archived_biscuit",
            mrp=30,
            sale_price=25,
            stock_qty=10,
            is_active=False,
        )
        db.session.add_all([oos_product, inactive_product])
        db.session.commit()
        oos_id = oos_product.id
        inactive_id = inactive_product.id

    # Inactive product is hidden from storefront
    hidden_html = client.get("/?q=Archived").get_data(as_text=True)
    assert "Archived Biscuit" not in hidden_html

    # Adding 0-stock product is blocked with flash error and creates no CartItem
    oos_resp = client.post(f"/cart/add/{oos_id}", data={"quantity": 1}, follow_redirects=True)
    assert oos_resp.status_code == 200
    assert "out of stock" in oos_resp.get_data(as_text=True).lower()
    with app.app_context():
        assert CartItem.query.filter_by(product_id=oos_id).count() == 0

    # Adding inactive product is also blocked
    inactive_resp = client.post(
        f"/cart/add/{inactive_id}", data={"quantity": 1}, follow_redirects=True
    )
    assert inactive_resp.status_code == 200
    with app.app_context():
        assert CartItem.query.filter_by(product_id=inactive_id).count() == 0


def test_storefront_filters_category_offers_in_stock_and_sort(client, app):
    with app.app_context():
        cat = Category.query.filter_by(slug="dairy-eggs").first()
        oos_dairy = Product(
            category_id=cat.id,
            name_en="Empty Paneer Pack",
            mrp=95,
            sale_price=85,
            stock_qty=0,
            is_active=True,
        )
        db.session.add(oos_dairy)
        db.session.commit()

    # Category filter
    cat_html = client.get("/?category=dairy-eggs").get_data(as_text=True)
    assert "Amul Taaza Toned Milk" in cat_html
    assert "Bareilly Farm Potatoes" not in cat_html

    # Offers filter excludes products with no discount (sale_price is None)
    offers_html = client.get("/?offers=1").get_data(as_text=True)
    assert "Aashirvaad Shudh Chakki Atta" in offers_html
    assert "Amul Taaza Toned Milk" not in offers_html

    # In-stock filter excludes 0-stock products
    in_stock_html = client.get("/?category=dairy-eggs&in_stock=1").get_data(as_text=True)
    assert "Amul Taaza Toned Milk" in in_stock_html
    assert "Empty Paneer Pack" not in in_stock_html

    # Sort price_asc vs price_desc
    asc_html = client.get("/?category=dairy-eggs&in_stock=1&sort=price_asc").get_data(as_text=True)
    desc_html = client.get("/?category=dairy-eggs&in_stock=1&sort=price_desc").get_data(as_text=True)
    # Eggs effective_price=45, Milk=56 (and Butter=56)
    assert asc_html.index("Farm Fresh Eggs") < asc_html.index("Amul Taaza Toned Milk")
    assert desc_html.index("Amul Taaza Toned Milk") < desc_html.index("Farm Fresh Eggs")


def test_cart_cannot_exceed_available_stock_and_buy_again_shows_past_items(client, app):
    with app.app_context():
        # Madhusudan Desi Ghee is seeded with stock_qty=4
        ghee = Product.query.filter(Product.name_en.ilike("%Desi Ghee%")).first()
        atta = Product.query.filter(Product.name_en.ilike("%Atta%")).first()
        cat = Category.query.first()
        archived = Product(
            category_id=cat.id,
            name_en="Old Discontinued Tea",
            mrp=100,
            sale_price=90,
            stock_qty=5,
            is_active=False,
        )
        db.session.add(archived)

        customer = User(name="Sita Devi", phone="9876501234", role="customer")
        customer.set_password("pass123")
        db.session.add(customer)
        db.session.flush()

        # Past order matched by user_id
        order1 = Order(
            order_number="ZM-20261120-0001",
            tracking_token="tok-past-1",
            user_id=customer.id,
            customer_name="Sita Devi",
            customer_phone="9876501234",
            status="Delivered",
            subtotal=245,
            total_amount=270,
        )
        # Past order placed as guest before signup matched by verified customer_phone
        order2 = Order(
            order_number="ZM-20261125-0002",
            tracking_token="tok-past-2",
            user_id=None,
            customer_name="Sita Devi",
            customer_phone="9876501234",
            status="Delivered",
            subtotal=409,
            total_amount=409,
        )
        db.session.add_all([order1, order2])
        db.session.flush()

        db.session.add_all(
            [
                OrderItem(
                    order_id=order1.id,
                    product_id=atta.id,
                    product_name_snapshot=atta.name_en,
                    unit_label_snapshot=atta.unit_label,
                    cost_price_snapshot=atta.cost_price,
                    unit_price=atta.effective_price,
                    quantity=1,
                    line_total=atta.effective_price,
                ),
                OrderItem(
                    order_id=order2.id,
                    product_id=ghee.id,
                    product_name_snapshot=ghee.name_en,
                    unit_label_snapshot=ghee.unit_label,
                    cost_price_snapshot=ghee.cost_price,
                    unit_price=ghee.effective_price,
                    quantity=1,
                    line_total=ghee.effective_price,
                ),
                OrderItem(
                    order_id=order2.id,
                    product_id=archived.id,
                    product_name_snapshot=archived.name_en,
                    unit_label_snapshot=archived.unit_label,
                    cost_price_snapshot=0,
                    unit_price=90,
                    quantity=1,
                    line_total=90,
                ),
            ]
        )
        db.session.commit()
        ghee_id = ghee.id
        ghee_stock = ghee.stock_qty
        customer_id = customer.id

    # Log in customer
    with client.session_transaction() as sess:
        sess["user_id"] = customer_id

    # Adding qty > stock_qty caps at stock_qty (or rejects) with flash error
    add_resp = client.post(
        f"/cart/add/{ghee_id}",
        data={"quantity": 10},
        follow_redirects=True,
    )
    assert add_resp.status_code == 200
    add_html = add_resp.get_data(as_text=True)
    assert "stock" in add_html.lower()

    with app.app_context():
        item = CartItem.query.filter_by(user_id=customer_id, product_id=ghee_id).first()
        assert item is None or item.quantity <= ghee_stock
        if item is None:
            # Ensure cart item exists at valid qty so we can also test /cart/update cap & removal
            item = CartItem(user_id=customer_id, product_id=ghee_id, quantity=2)
            db.session.add(item)
            db.session.commit()
        item_id = item.id

    # Updating qty > stock_qty enforces <= stock_qty with flash error
    upd_over = client.post(
        f"/cart/update/{item_id}",
        data={"quantity": 99},
        follow_redirects=True,
    )
    assert upd_over.status_code == 200
    assert "stock" in upd_over.get_data(as_text=True).lower()
    with app.app_context():
        refreshed = db.session.get(CartItem, item_id)
        assert refreshed is not None
        assert refreshed.quantity <= ghee_stock

    # Updating qty to 0 removes the cart item
    upd_zero = client.post(
        f"/cart/update/{item_id}",
        data={"quantity": 0},
        follow_redirects=True,
    )
    assert upd_zero.status_code == 200
    with app.app_context():
        assert db.session.get(CartItem, item_id) is None

    # Buy Again section on / shows active past items ordered by most recent orders
    home_html = client.get("/").get_data(as_text=True)
    assert "Buy Again" in home_html
    buy_again_section = home_html.split("Buy Again", 1)[1].split("</section>", 1)[0]
    assert "Madhusudan Desi Ghee" in buy_again_section
    assert "Aashirvaad Shudh Chakki Atta" in buy_again_section
    assert "Old Discontinued Tea" not in buy_again_section
    # order2 (Ghee) is more recent than order1 (Atta)
    assert buy_again_section.index("Madhusudan Desi Ghee") < buy_again_section.index(
        "Aashirvaad Shudh Chakki Atta"
    )


def test_guest_cart_session_key_and_merge_on_login_drops_stale_items(client, app):
    with app.app_context():
        atta = Product.query.filter(Product.name_en.ilike("%Atta%")).first()
        ghee = Product.query.filter(Product.name_en.ilike("%Desi Ghee%")).first()
        salt = Product.query.filter(Product.name_en.ilike("%Salt%")).first()

        user = User(name="Ramesh", username="ramesh_u", phone="9811199988", role="customer")
        user.set_password("secret123")
        db.session.add(user)
        db.session.flush()

        # User already had 3 units of Ghee (stock_qty=4) in their saved cart
        db.session.add(CartItem(user_id=user.id, product_id=ghee.id, quantity=3))
        db.session.commit()

        atta_id = atta.id
        ghee_id = ghee.id
        salt_id = salt.id
        user_id = user.id

    # Guest adds Atta (2) and Ghee (3) and Salt (1)
    assert client.post(f"/cart/add/{atta_id}", data={"quantity": 2}).status_code == 302
    assert client.post(f"/cart/add/{ghee_id}", data={"quantity": 3}).status_code == 302
    assert client.post(f"/cart/add/{salt_id}", data={"quantity": 1}).status_code == 302

    with client.session_transaction() as sess:
        cart_key = sess.get("cart_key")
        assert cart_key is not None and len(cart_key) >= 16

    # Suppose Salt goes out of stock before the guest logs in
    with app.app_context():
        salt_row = db.session.get(Product, salt_id)
        salt_row.stock_qty = 0
        db.session.commit()

    # Guest logs in -> guest cart merges into user cart, capping Ghee at stock_qty=4 and dropping stale Salt
    login_resp = client.post(
        "/login",
        data={"username": "ramesh_u", "password": "secret123"},
    )
    assert login_resp.status_code == 302

    with app.app_context():
        user_items = {
            item.product_id: item.quantity
            for item in CartItem.query.filter_by(user_id=user_id).all()
        }
        assert user_items.get(atta_id) == 2
        assert user_items.get(ghee_id) == 4  # 3 + 3 capped at stock_qty=4
        assert salt_id not in user_items  # stale 0-stock item deleted, not attached to user
        assert CartItem.query.filter_by(session_key=cart_key).count() == 0


def test_cart_summary_free_delivery_threshold_and_csrf_and_idor(app):
    from zestmart.routes.store import get_cart_summary

    with app.app_context():
        # Empty cart
        empty_summary = get_cart_summary(None, "nonexistent-key")
        assert empty_summary["item_count"] == 0
        assert empty_summary["subtotal"] == 0
        assert empty_summary["delivery_fee"] == 0
        assert empty_summary["total"] == 0

        # Below threshold (299): Salt mrp=28 -> delivery_fee=25
        salt = Product.query.filter(Product.name_en.ilike("%Salt%")).first()
        atta = Product.query.filter(Product.name_en.ilike("%Atta%")).first()  # sale_price=245
        db.session.add(CartItem(session_key="guest-k1", product_id=salt.id, quantity=2))
        db.session.commit()

        low_summary = get_cart_summary(None, "guest-k1")
        assert low_summary["item_count"] == 2
        assert low_summary["subtotal"] == 56
        assert low_summary["delivery_fee"] == 25
        assert low_summary["total"] == 81

        # At/above threshold (299): add Atta (245) -> subtotal=301 -> delivery_fee=0
        db.session.add(CartItem(session_key="guest-k1", product_id=atta.id, quantity=1))
        db.session.commit()

        free_summary = get_cart_summary(None, "guest-k1")
        assert free_summary["subtotal"] == 301
        assert free_summary["delivery_fee"] == 0
        assert free_summary["total"] == 301

    # CSRF & IDOR check on a CSRF-enabled app
    csrf_app = create_app(
        {
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
            "SECRET_KEY": "csrf-store-secret",
        }
    )
    with csrf_app.app_context():
        atta_id = Product.query.filter(Product.name_en.ilike("%Atta%")).first().id
        other_cart = CartItem(session_key="victim-session", product_id=atta_id, quantity=1)
        db.session.add(other_cart)
        db.session.commit()
        other_item_id = other_cart.id

    c = csrf_app.test_client()
    home_html = c.get("/").get_data(as_text=True)
    assert 'name="csrf_token"' in home_html

    # POST /cart/add without CSRF token fails with 400
    assert c.post(f"/cart/add/{atta_id}", data={"quantity": 1}).status_code == 400

    # With CSRF token succeeds
    token = re.search(r'name="csrf_token"\s+value="([^"]+)"', home_html).group(1)
    assert c.post(f"/cart/add/{atta_id}", data={"quantity": 1, "csrf_token": token}).status_code == 302

    cart_html = c.get("/cart").get_data(as_text=True)
    assert "₹" in cart_html
    assert 'name="csrf_token"' in cart_html

    # Cross-session cart update (IDOR) is rejected with 403
    idor_resp = c.post(
        f"/cart/update/{other_item_id}",
        data={"quantity": 0, "csrf_token": token},
    )
    assert idor_resp.status_code == 403
    with csrf_app.app_context():
        assert db.session.get(CartItem, other_item_id) is not None
        db.session.remove()
        db.drop_all()
