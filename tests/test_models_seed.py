def test_seed_creates_store_categories_products_and_admin(app):
    from zestmart.models import Category, Product, StoreSettings, User

    with app.app_context():
        settings = StoreSettings.query.first()
        assert settings is not None
        assert settings.store_name == "ZestMart"
        assert settings.store_lat == 28.3670
        assert settings.store_lng == 79.4304
        assert settings.flat_delivery_fee == 25
        assert settings.free_delivery_threshold == 299
        assert settings.service_radius_km == 5.0

        assert Category.query.count() >= 6
        assert Product.query.count() >= 15
        atta = Product.query.filter(Product.name_en.ilike("%Atta%")).first()
        assert atta is not None
        assert atta.cost_price > 0
        assert atta.effective_price <= atta.mrp

        admin = User.query.filter_by(role="admin").first()
        assert admin is not None
        assert admin.username == "admin"
        assert admin.password_hash is not None


def test_seed_defaults_is_idempotent(app):
    from zestmart import seed_defaults
    from zestmart.models import Category, Product, StoreSettings, User

    with app.app_context():
        initial_cats = Category.query.count()
        initial_products = Product.query.count()
        seed_defaults()
        assert StoreSettings.query.count() == 1
        assert Category.query.count() == initial_cats
        assert Product.query.count() == initial_products
        assert User.query.filter_by(role="admin").count() == 1


def test_product_effective_price_and_order_transitions(app):
    from zestmart.models import Order, Product

    discounted = Product(name_en="Test Oil", mrp=180, sale_price=160, cost_price=140, stock_qty=10, category_id=1)
    assert discounted.effective_price == 160

    regular = Product(name_en="Test Salt", mrp=28, sale_price=None, cost_price=20, stock_qty=10, category_id=1)
    assert regular.effective_price == 28

    free_promo = Product(name_en="Test Free Sample", mrp=50, sale_price=0, cost_price=10, stock_qty=5, category_id=1)
    assert free_promo.effective_price == 0

    delivery_order = Order(
        order_number="ZM-20261126-0001",
        tracking_token="tok-delivery",
        customer_name="Asha",
        customer_phone="9876543210",
        fulfillment_type="delivery",
        status="Placed",
    )
    assert delivery_order.can_transition_to("Accepted") is True
    assert delivery_order.can_transition_to("Rejected") is True
    assert delivery_order.can_transition_to("Delivered") is False

    delivery_order.status = "Preparing"
    assert delivery_order.can_transition_to("Out for Delivery") is True
    assert delivery_order.can_transition_to("Ready for Pickup") is False

    pickup_order = Order(
        order_number="ZM-20261126-0002",
        tracking_token="tok-pickup",
        customer_name="Ravi",
        customer_phone="9876543211",
        fulfillment_type="pickup",
        status="Preparing",
    )
    assert pickup_order.can_transition_to("Ready for Pickup") is True
    assert pickup_order.can_transition_to("Out for Delivery") is False

    pickup_order.status = "Rejected"
    assert pickup_order.can_transition_to("Rejected") is False
    assert pickup_order.can_transition_to("Accepted") is False


def test_i18n_translation_helper():
    from zestmart.i18n import t

    assert t("app_name", "en") == "ZestMart"
    assert t("home_delivery", "hi") != "home_delivery"
    assert t("nonexistent_key_xyz", "hi") == "nonexistent_key_xyz"


def test_csrf_validation_enforced_when_enabled():
    from zestmart import create_app

    csrf_app = create_app(
        {
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
            "SECRET_KEY": "csrf-test-secret",
        }
    )

    @csrf_app.route("/_test_post", methods=["POST"])
    def _test_post():
        return "ok", 200

    @csrf_app.route("/_test_token", methods=["GET"])
    def _test_token():
        return csrf_app.jinja_env.globals["csrf_token"]()

    client = csrf_app.test_client()
    assert client.post("/_test_post", data={"x": "1"}).status_code == 400
    token = client.get("/_test_token").get_data(as_text=True)
    assert client.post("/_test_post", data={"csrf_token": token}).status_code == 200
