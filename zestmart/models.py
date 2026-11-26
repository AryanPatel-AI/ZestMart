from datetime import datetime, timezone

from flask_sqlalchemy import SQLAlchemy
from werkzeug.security import check_password_hash, generate_password_hash

db = SQLAlchemy()


def utcnow() -> datetime:
    """Return a naive UTC timestamp without using deprecated datetime.utcnow()."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


ORDER_TRANSITIONS: dict[str, dict[str, set[str]]] = {
    "delivery": {
        "Placed": {"Accepted", "Rejected"},
        "Accepted": {"Preparing", "Rejected"},
        "Preparing": {"Out for Delivery", "Rejected"},
        "Out for Delivery": {"Delivered", "Rejected"},
        "Delivered": set(),
        "Rejected": set(),
    },
    "pickup": {
        "Placed": {"Accepted", "Rejected"},
        "Accepted": {"Preparing", "Rejected"},
        "Preparing": {"Ready for Pickup", "Rejected"},
        "Ready for Pickup": {"Delivered", "Rejected"},
        "Delivered": set(),
        "Rejected": set(),
    },
}


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False, default="")
    phone = db.Column(db.String(15), unique=True, nullable=True, index=True)
    username = db.Column(db.String(80), unique=True, nullable=True, index=True)
    password_hash = db.Column(db.String(255), nullable=True)
    role = db.Column(db.String(20), nullable=False, default="customer")
    preferred_lang = db.Column(db.String(5), nullable=False, default="en")
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    addresses = db.relationship("Address", backref="user", lazy=True)

    def set_password(self, raw_password: str) -> None:
        self.password_hash = generate_password_hash(raw_password)

    def check_password(self, raw_password: str) -> bool:
        if not self.password_hash:
            return False
        return check_password_hash(self.password_hash, raw_password)


class Address(db.Model):
    __tablename__ = "addresses"

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True, index=True)
    label = db.Column(db.String(50), nullable=False, default="Home")
    street = db.Column(db.String(255), nullable=False)
    landmark = db.Column(db.String(255), nullable=False, default="")
    locality = db.Column(db.String(120), nullable=False, default="Bareilly")
    latitude = db.Column(db.Float, nullable=True)
    longitude = db.Column(db.Float, nullable=True)
    is_default = db.Column(db.Boolean, nullable=False, default=False)


class Category(db.Model):
    __tablename__ = "categories"

    id = db.Column(db.Integer, primary_key=True)
    name_en = db.Column(db.String(100), nullable=False)
    name_hi = db.Column(db.String(100), nullable=False, default="")
    slug = db.Column(db.String(100), unique=True, nullable=False, index=True)
    parent_id = db.Column(db.Integer, db.ForeignKey("categories.id"), nullable=True)
    sort_order = db.Column(db.Integer, nullable=False, default=0)
    is_active = db.Column(db.Boolean, nullable=False, default=True)

    products = db.relationship("Product", backref="category", lazy=True)


class Product(db.Model):
    __tablename__ = "products"
    __table_args__ = (
        db.CheckConstraint("stock_qty >= 0", name="ck_products_stock_non_negative"),
    )

    id = db.Column(db.Integer, primary_key=True)
    category_id = db.Column(db.Integer, db.ForeignKey("categories.id"), nullable=False, index=True)
    name_en = db.Column(db.String(150), nullable=False)
    name_hi = db.Column(db.String(150), nullable=False, default="")
    synonyms = db.Column(db.String(300), nullable=False, default="")
    description = db.Column(db.Text, nullable=False, default="")
    unit_label = db.Column(db.String(50), nullable=False, default="1 unit")
    cost_price = db.Column(db.Integer, nullable=False, default=0)
    mrp = db.Column(db.Integer, nullable=False)
    sale_price = db.Column(db.Integer, nullable=True)
    stock_qty = db.Column(db.Integer, nullable=False, default=0)
    low_stock_threshold = db.Column(db.Integer, nullable=False, default=5)
    image_url = db.Column(db.String(500), nullable=False, default="")
    is_featured = db.Column(db.Boolean, nullable=False, default=False)
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    @property
    def effective_price(self) -> int:
        return int(self.sale_price if self.sale_price is not None else self.mrp)

    @property
    def is_in_stock(self) -> bool:
        return bool(self.is_active and self.stock_qty > 0)

    @property
    def is_low_stock(self) -> bool:
        return bool(self.is_active and self.stock_qty <= self.low_stock_threshold)


class CartItem(db.Model):
    __tablename__ = "cart_items"

    id = db.Column(db.Integer, primary_key=True)
    session_key = db.Column(db.String(64), nullable=True, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True, index=True)
    product_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False, index=True)
    quantity = db.Column(db.Integer, nullable=False, default=1)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    product = db.relationship("Product", lazy="joined")


class StoreSettings(db.Model):
    __tablename__ = "store_settings"

    id = db.Column(db.Integer, primary_key=True)
    store_name = db.Column(db.String(120), nullable=False, default="ZestMart")
    store_address = db.Column(
        db.String(300),
        nullable=False,
        default="Civil Lines, Near Patel Chowk, Bareilly, UP 243001",
    )
    store_lat = db.Column(db.Float, nullable=False, default=28.3670)
    store_lng = db.Column(db.Float, nullable=False, default=79.4304)
    store_phone = db.Column(db.String(20), nullable=False, default="9876543210")
    upi_id = db.Column(db.String(120), nullable=False, default="zestmart@upi")
    upi_name = db.Column(db.String(120), nullable=False, default="ZestMart Bareilly")
    flat_delivery_fee = db.Column(db.Integer, nullable=False, default=25)
    free_delivery_threshold = db.Column(db.Integer, nullable=False, default=299)
    service_radius_km = db.Column(db.Float, nullable=False, default=5.0)
    pickup_instructions = db.Column(
        db.String(300),
        nullable=False,
        default="Show your Order Number at the Express Pickup Counter.",
    )
    opening_hours = db.Column(db.String(120), nullable=False, default="7:00 AM – 10:00 PM")


class Order(db.Model):
    __tablename__ = "orders"

    id = db.Column(db.Integer, primary_key=True)
    order_number = db.Column(db.String(40), unique=True, nullable=False, index=True)
    tracking_token = db.Column(db.String(64), unique=True, nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=True, index=True)
    customer_name = db.Column(db.String(120), nullable=False)
    customer_phone = db.Column(db.String(15), nullable=False, index=True)
    fulfillment_type = db.Column(db.String(20), nullable=False, default="delivery")
    delivery_address_text = db.Column(db.String(400), nullable=False, default="")
    delivery_landmark = db.Column(db.String(200), nullable=False, default="")
    delivery_lat = db.Column(db.Float, nullable=True)
    delivery_lng = db.Column(db.Float, nullable=True)
    delivery_instructions = db.Column(db.String(300), nullable=False, default="")
    pickup_slot = db.Column(db.String(80), nullable=False, default="")
    subtotal = db.Column(db.Integer, nullable=False, default=0)
    delivery_fee = db.Column(db.Integer, nullable=False, default=0)
    total_amount = db.Column(db.Integer, nullable=False, default=0)
    payment_method = db.Column(db.String(20), nullable=False, default="COD")
    payment_status = db.Column(db.String(40), nullable=False, default="Pending (COD)")
    payment_ref = db.Column(db.String(120), nullable=False, default="")
    status = db.Column(db.String(30), nullable=False, default="Placed")
    rejection_reason = db.Column(db.String(300), nullable=False, default="")
    assigned_rider_name = db.Column(db.String(120), nullable=False, default="")
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow, index=True)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    items = db.relationship("OrderItem", backref="order", lazy=True, cascade="all, delete-orphan")

    def can_transition_to(self, next_status: str) -> bool:
        """Return True if next_status is a valid state transition for this order."""
        flow = ORDER_TRANSITIONS.get(self.fulfillment_type, ORDER_TRANSITIONS["delivery"])
        return next_status in flow.get(self.status, set())


class OrderItem(db.Model):
    __tablename__ = "order_items"

    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(db.Integer, db.ForeignKey("orders.id"), nullable=False, index=True)
    product_id = db.Column(db.Integer, db.ForeignKey("products.id"), nullable=False, index=True)
    product_name_snapshot = db.Column(db.String(150), nullable=False)
    unit_label_snapshot = db.Column(db.String(50), nullable=False, default="")
    cost_price_snapshot = db.Column(db.Integer, nullable=False, default=0)
    unit_price = db.Column(db.Integer, nullable=False)
    quantity = db.Column(db.Integer, nullable=False)
    line_total = db.Column(db.Integer, nullable=False)

    product = db.relationship("Product", lazy=True)


class OtpVerification(db.Model):
    __tablename__ = "otp_verifications"

    id = db.Column(db.Integer, primary_key=True)
    phone = db.Column(db.String(15), nullable=False, index=True)
    code_hash = db.Column(db.String(255), nullable=False)
    expires_at = db.Column(db.DateTime, nullable=False)
    attempts = db.Column(db.Integer, nullable=False, default=0)
    verified_at = db.Column(db.DateTime, nullable=True)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
