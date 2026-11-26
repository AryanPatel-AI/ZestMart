import os
import secrets
from pathlib import Path

from flask import Flask, abort, request, session

from zestmart.auth_utils import current_user
from zestmart.i18n import get_lang, t
from zestmart.models import Category, Product, StoreSettings, User, db
from zestmart.routes.admin import admin_bp
from zestmart.routes.auth import auth_bp
from zestmart.routes.store import get_cart_summary, store_bp

SEED_CATEGORIES: list[dict] = [
    {"slug": "staples-atta", "name_en": "Staples & Atta", "name_hi": "आटा, दाल और चावल", "sort_order": 1},
    {"slug": "dairy-eggs", "name_en": "Dairy & Eggs", "name_hi": "दूध, दही और अंडे", "sort_order": 2},
    {"slug": "fruits-veg", "name_en": "Fruits & Veg", "name_hi": "फल और ताज़ी सब्ज़ियाँ", "sort_order": 3},
    {"slug": "oils-masala", "name_en": "Oil, Ghee & Masala", "name_hi": "तेल, घी और मसाले", "sort_order": 4},
    {"slug": "snacks-beverages", "name_en": "Snacks & Beverages", "name_hi": "नाश्ता और पेय", "sort_order": 5},
    {"slug": "household-care", "name_en": "Household & Care", "name_hi": "घरेलू और देखभाल", "sort_order": 6},
]

SEED_PRODUCTS: list[dict] = [
    # Staples & Atta
    {
        "category_slug": "staples-atta",
        "name_en": "Aashirvaad Shudh Chakki Atta",
        "name_hi": "आशीर्वाद शुद्ध चक्की आटा",
        "synonyms": "atta,flour,gehu,wheat,chakkiaata",
        "description": "100% whole wheat chakki-ground atta for soft rotis.",
        "unit_label": "5 kg",
        "cost_price": 210,
        "mrp": 265,
        "sale_price": 245,
        "stock_qty": 28,
        "is_featured": True,
    },
    {
        "category_slug": "staples-atta",
        "name_en": "India Gate Basmati Rice",
        "name_hi": "इंडिया गेट बासमती चावल",
        "synonyms": "rice,chawal,basmati,pulao",
        "description": "Aged long-grain aromatic basmati rice.",
        "unit_label": "1 kg",
        "cost_price": 98,
        "mrp": 130,
        "sale_price": 115,
        "stock_qty": 32,
        "is_featured": True,
    },
    {
        "category_slug": "staples-atta",
        "name_en": "Arhar / Toor Dal",
        "name_hi": "अरहर / तूर दाल",
        "synonyms": "dal,toor,arhar,pulses,lentils",
        "description": "Unpolished daily-cooking yellow toor dal.",
        "unit_label": "1 kg",
        "cost_price": 135,
        "mrp": 170,
        "sale_price": 158,
        "stock_qty": 24,
        "is_featured": False,
    },
    # Dairy & Eggs
    {
        "category_slug": "dairy-eggs",
        "name_en": "Amul Taaza Toned Milk",
        "name_hi": "अमूल ताज़ा टोन्ड दूध",
        "synonyms": "milk,doodh,dairy,amul,taaza",
        "description": "Fresh pasteurized toned milk pouch.",
        "unit_label": "1 L",
        "cost_price": 52,
        "mrp": 56,
        "sale_price": None,
        "stock_qty": 40,
        "is_featured": True,
    },
    {
        "category_slug": "dairy-eggs",
        "name_en": "Amul Pasteurised Butter",
        "name_hi": "अमूल मक्खन",
        "synonyms": "butter,makhan,amul,breadspread",
        "description": "Classic salted dairy butter.",
        "unit_label": "100 g",
        "cost_price": 50,
        "mrp": 58,
        "sale_price": 56,
        "stock_qty": 22,
        "is_featured": False,
    },
    {
        "category_slug": "dairy-eggs",
        "name_en": "Farm Fresh Eggs (Tray of 6)",
        "name_hi": "ताज़े अंडे (6 पीस)",
        "synonyms": "eggs,ande,anda,poultry,protein",
        "description": "Clean farm-fresh white eggs.",
        "unit_label": "6 pcs",
        "cost_price": 38,
        "mrp": 48,
        "sale_price": 45,
        "stock_qty": 18,
        "is_featured": False,
    },
    # Fruits & Veg
    {
        "category_slug": "fruits-veg",
        "name_en": "Bareilly Farm Potatoes",
        "name_hi": "बरेली ताज़ा आलू",
        "synonyms": "potato,aloo,alu,sabzi,vegetable",
        "description": "Freshly harvested local UP potatoes.",
        "unit_label": "1 kg",
        "cost_price": 22,
        "mrp": 35,
        "sale_price": 30,
        "stock_qty": 50,
        "is_featured": True,
    },
    {
        "category_slug": "fruits-veg",
        "name_en": "Red Onions",
        "name_hi": "लाल प्याज़",
        "synonyms": "onion,pyaz,pyaaz,kanda,sabzi",
        "description": "Crisp medium-size red onions.",
        "unit_label": "1 kg",
        "cost_price": 30,
        "mrp": 45,
        "sale_price": 40,
        "stock_qty": 45,
        "is_featured": False,
    },
    {
        "category_slug": "fruits-veg",
        "name_en": "Desi Tomatoes",
        "name_hi": "देसी टमाटर",
        "synonyms": "tomato,tamatar,sabzi,salad",
        "description": "Juicy red tomatoes for curries and salads.",
        "unit_label": "500 g",
        "cost_price": 18,
        "mrp": 30,
        "sale_price": 25,
        "stock_qty": 30,
        "is_featured": False,
    },
    # Oil, Ghee & Masala
    {
        "category_slug": "oils-masala",
        "name_en": "Fortune Kachi Ghani Mustard Oil",
        "name_hi": "फॉर्च्यून कच्ची घानी सरसों का तेल",
        "synonyms": "oil,tel,sarson,mustard,cooking oil",
        "description": "Cold-pressed pure mustard oil.",
        "unit_label": "1 L",
        "cost_price": 138,
        "mrp": 175,
        "sale_price": 159,
        "stock_qty": 20,
        "is_featured": True,
    },
    {
        "category_slug": "oils-masala",
        "name_en": "Madhusudan Desi Ghee",
        "name_hi": "मधुसूदन देसी घी",
        "synonyms": "ghee,desi ghee,clarified butter",
        "description": "Rich granular cow and buffalo milk ghee.",
        "unit_label": "500 ml",
        "cost_price": 285,
        "mrp": 340,
        "sale_price": 319,
        "stock_qty": 4,
        "is_featured": False,
    },
    {
        "category_slug": "oils-masala",
        "name_en": "Tata Iodized Salt",
        "name_hi": "टाटा आयोडीन युक्त नमक",
        "synonyms": "salt,namak,tata salt",
        "description": "Vacuum-evaporated iodized crystal salt.",
        "unit_label": "1 kg",
        "cost_price": 21,
        "mrp": 28,
        "sale_price": None,
        "stock_qty": 42,
        "is_featured": False,
    },
    # Snacks & Beverages
    {
        "category_slug": "snacks-beverages",
        "name_en": "Uttam Refined Sugar",
        "name_hi": "उत्तम चीनी",
        "synonyms": "sugar,chini,shakkar,cheeni,sweet",
        "description": "Fine white sulphurless sugar.",
        "unit_label": "1 kg",
        "cost_price": 41,
        "mrp": 52,
        "sale_price": 47,
        "stock_qty": 36,
        "is_featured": False,
    },
    {
        "category_slug": "snacks-beverages",
        "name_en": "Tata Tea Gold",
        "name_hi": "टाटा टी गोल्ड चाय पत्ती",
        "synonyms": "tea,chai,chay,patti,beverages",
        "description": "Assam CTC blend with long aromatic leaves.",
        "unit_label": "250 g",
        "cost_price": 115,
        "mrp": 145,
        "sale_price": 135,
        "stock_qty": 19,
        "is_featured": True,
    },
    {
        "category_slug": "snacks-beverages",
        "name_en": "Parle-G Gold Biscuits",
        "name_hi": "पारले-जी गोल्ड बिस्कुट",
        "synonyms": "biscuit,biscuits,parle,snack,chai",
        "description": "Crispy glucose biscuits family pack.",
        "unit_label": "250 g",
        "cost_price": 22,
        "mrp": 30,
        "sale_price": 28,
        "stock_qty": 45,
        "is_featured": False,
    },
    # Household & Care
    {
        "category_slug": "household-care",
        "name_en": "Surf Excel Easy Wash Detergent",
        "name_hi": "सर्फ़ एक्सेल ईज़ी वॉश पाउडर",
        "synonyms": "detergent,surf,washing powder,kapde,soap",
        "description": "Stain-removing laundry detergent powder.",
        "unit_label": "1 kg",
        "cost_price": 118,
        "mrp": 148,
        "sale_price": 134,
        "stock_qty": 16,
        "is_featured": False,
    },
    {
        "category_slug": "household-care",
        "name_en": "Vim Dishwash Gel Lemon",
        "name_hi": "विम डिशवॉश जेल",
        "synonyms": "vim,dishwash,bartan,liquid",
        "description": "Lemon power grease-cutting dishwash gel.",
        "unit_label": "500 ml",
        "cost_price": 92,
        "mrp": 115,
        "sale_price": 105,
        "stock_qty": 14,
        "is_featured": False,
    },
    {
        "category_slug": "household-care",
        "name_en": "Lifebuoy Total Bath Soap (Pack of 4)",
        "name_hi": "लाइफबॉय साबुन (4 का पैक)",
        "synonyms": "soap,sabun,lifebuoy,bath",
        "description": "Germ-protection family bath soap pack.",
        "unit_label": "4 x 125 g",
        "cost_price": 112,
        "mrp": 140,
        "sale_price": 128,
        "stock_qty": 20,
        "is_featured": False,
    },
]


def generate_csrf_token() -> str:
    """Get or create a per-session CSRF token."""
    token = session.get("_csrf_token")
    if not token:
        token = secrets.token_urlsafe(32)
        session["_csrf_token"] = token
    return token


def seed_defaults() -> None:
    """Idempotently seed StoreSettings, default admin, categories, and Bareilly products."""
    if StoreSettings.query.first() is None:
        db.session.add(
            StoreSettings(
                id=1,
                store_name="ZestMart",
                store_address="Civil Lines, Near Patel Chowk, Bareilly, UP 243001",
                store_lat=28.3670,
                store_lng=79.4304,
                store_phone="9876543210",
                upi_id="zestmart@upi",
                upi_name="ZestMart Bareilly",
                flat_delivery_fee=25,
                free_delivery_threshold=299,
                service_radius_km=5.0,
                pickup_instructions="Show your Order Number at the Express Pickup Counter.",
                opening_hours="7:00 AM – 10:00 PM",
            )
        )

    if User.query.filter_by(role="admin").first() is None:
        admin_password = os.environ.get("ZESTMART_ADMIN_PASSWORD", "admin123")
        admin = User(
            name="ZestMart Owner",
            username="admin",
            phone=None,
            role="admin",
            preferred_lang="en",
            is_active=True,
        )
        admin.set_password(admin_password)
        db.session.add(admin)

    if Category.query.count() == 0:
        for cat_data in SEED_CATEGORIES:
            db.session.add(Category(**cat_data))
        db.session.flush()

    if Product.query.count() == 0:
        cat_by_slug = {c.slug: c.id for c in Category.query.all()}
        for item in SEED_PRODUCTS:
            cat_id = cat_by_slug.get(item["category_slug"])
            if cat_id is None:
                continue
            product_fields = {k: v for k, v in item.items() if k != "category_slug"}
            db.session.add(Product(category_id=cat_id, **product_fields))

    db.session.commit()


def create_app(test_config: dict | None = None) -> Flask:
    """Application factory for ZestMart."""
    project_root = Path(__file__).resolve().parent.parent
    app = Flask(
        __name__,
        template_folder=str(project_root / "templates"),
        static_folder=str(project_root / "static"),
        instance_path=str(project_root / "instance"),
    )

    os.makedirs(app.instance_path, exist_ok=True)
    upload_dir = project_root / "static" / "uploads" / "products"
    os.makedirs(upload_dir, exist_ok=True)

    app.config.from_mapping(
        SECRET_KEY=os.environ.get("SECRET_KEY", "zestmart-dev-secret-change-in-prod"),
        SQLALCHEMY_DATABASE_URI=os.environ.get(
            "DATABASE_URL",
            f"sqlite:///{Path(app.instance_path) / 'database.db'}",
        ),
        SQLALCHEMY_TRACK_MODIFICATIONS=False,
        MAX_CONTENT_LENGTH=2 * 1024 * 1024,
        UPLOAD_FOLDER=str(upload_dir),
        WTF_CSRF_ENABLED=True,
    )

    if test_config is not None:
        app.config.update(test_config)

    db.init_app(app)

    @app.before_request
    def _validate_csrf() -> None:
        if not app.config.get("WTF_CSRF_ENABLED", True):
            return
        if request.method in ("POST", "PUT", "PATCH", "DELETE"):
            expected = session.get("_csrf_token")
            provided = request.form.get("csrf_token") or request.headers.get("X-CSRF-Token")
            if not expected or not provided or not secrets.compare_digest(expected, provided):
                abort(400, description="Invalid or missing CSRF token.")

    @app.context_processor
    def _inject_template_globals() -> dict:
        settings = StoreSettings.query.first()
        user = current_user()
        return {
            "csrf_token": generate_csrf_token,
            "t": t,
            "current_lang": get_lang(),
            "current_user": user,
            "store_settings": settings,
            "cart_summary": get_cart_summary(
                user.id if user is not None else None,
                session.get("cart_key", ""),
            ),
        }

    app.jinja_env.globals["csrf_token"] = generate_csrf_token
    app.jinja_env.globals["t"] = t

    app.register_blueprint(auth_bp)
    app.register_blueprint(store_bp)
    app.register_blueprint(admin_bp)

    with app.app_context():
        db.create_all()
        if not app.config.get("SKIP_SEED"):
            seed_defaults()

    return app
