from __future__ import annotations

import os
import uuid
from io import BytesIO

from flask import (
    Blueprint,
    Response,
    abort,
    current_app,
    flash,
    redirect,
    render_template,
    request,
    send_file,
    url_for,
)
from werkzeug.utils import secure_filename

from zestmart.auth_utils import admin_required, current_user, is_safe_next_url, login_user, staff_required
from zestmart.models import Category, Order, Product, StoreSettings, User, db
from zestmart.services.orders import build_whatsapp_order_url, transition_order_status
from zestmart.services.reports import compute_profit_summary, export_orders_csv, export_profit_xlsx

admin_bp = Blueprint("admin", __name__, url_prefix="/admin")

ALLOWED_IMAGE_EXTENSIONS = {"jpg", "jpeg", "png", "webp", "gif"}


def _save_product_image(file_storage) -> str | None:
    """Validate and store an uploaded product image, returning its public URL or None if empty."""
    if file_storage is None or not file_storage.filename:
        return None

    raw_name = file_storage.filename
    ext = raw_name.rsplit(".", 1)[-1].lower() if "." in raw_name else ""
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        abort(400, description="Unsupported image format. Allowed: jpg, jpeg, png, webp, gif.")

    safe_name = secure_filename(raw_name)
    if not safe_name:
        abort(400, description="Invalid image filename.")

    unique_name = f"{uuid.uuid4().hex[:12]}_{safe_name}"
    upload_folder = current_app.config["UPLOAD_FOLDER"]
    os.makedirs(upload_folder, exist_ok=True)
    dest_path = os.path.join(upload_folder, unique_name)
    file_storage.save(dest_path)
    return f"/static/uploads/products/{unique_name}"


@admin_bp.route("/login", methods=["GET", "POST"])
def login():
    user = current_user()
    if user is not None and user.role in ("admin", "cashier"):
        return redirect(url_for("admin.dashboard"))

    next_url = request.form.get("next") or request.args.get("next") or ""
    if not is_safe_next_url(next_url):
        next_url = ""

    if request.method == "POST":
        username = (request.form.get("username") or "").strip()
        password = request.form.get("password") or ""
        candidate = User.query.filter_by(username=username).first()
        if candidate is None or not candidate.check_password(password):
            flash("Invalid staff credentials.", "error")
            return render_template("admin/login.html", next_url=next_url), 401
        if not candidate.is_active or candidate.role not in ("admin", "cashier"):
            abort(403)
        login_user(candidate)
        return redirect(next_url or url_for("admin.dashboard"))

    return render_template("admin/login.html", next_url=next_url)


@admin_bp.route("")
@admin_bp.route("/")
@staff_required
def dashboard():
    pending_orders = Order.query.filter(Order.status.in_(["Placed", "Accepted", "Preparing"])).count()
    low_stock_count = Product.query.filter(
        Product.is_active.is_(True),
        Product.stock_qty <= Product.low_stock_threshold,
    ).count()
    recent_orders = Order.query.order_by(Order.created_at.desc()).limit(10).all()
    return render_template(
        "admin/dashboard.html",
        pending_orders=pending_orders,
        low_stock_count=low_stock_count,
        recent_orders=recent_orders,
    )


@admin_bp.route("/orders")
@staff_required
def orders_list():
    status_filter = (request.args.get("status") or "").strip()
    query = Order.query
    if status_filter:
        query = query.filter_by(status=status_filter)
    orders = query.order_by(Order.created_at.desc()).all()
    settings = StoreSettings.query.first()
    store_name = settings.store_name if settings else "ZestMart"
    wa_links = {
        o.id: build_whatsapp_order_url(
            o,
            url_for("store.track_order", token=o.tracking_token, _external=True),
            store_name,
        )
        for o in orders
    }
    return render_template(
        "admin/orders.html",
        orders=orders,
        status_filter=status_filter,
        wa_links=wa_links,
    )


@admin_bp.route("/orders/<int:order_id>/status", methods=["POST"])
@staff_required
def update_order_status(order_id: int):
    order = db.get_or_404(Order, order_id)
    next_status = request.form.get("status", "")
    reason = request.form.get("reason", "")
    rider_name = request.form.get("rider_name", "")
    try:
        transition_order_status(order, next_status, reason=reason, rider_name=rider_name)
        flash(f"Order {order.order_number} updated to {order.status}.", "success")
    except ValueError as exc:
        flash(str(exc), "error")
    return redirect(url_for("admin.orders_list"))


@admin_bp.route("/orders/<int:order_id>/verify-upi", methods=["POST"])
@staff_required
def verify_upi_payment(order_id: int):
    order = db.get_or_404(Order, order_id)
    order.payment_status = "Paid"
    db.session.commit()
    flash(f"Payment marked Paid for {order.order_number}.", "success")
    return redirect(url_for("admin.orders_list"))


@admin_bp.route("/products")
@staff_required
def products_list():
    products = Product.query.order_by(Product.id.desc()).all()
    return render_template("admin/products.html", products=products)


@admin_bp.route("/products/<int:product_id>/stock", methods=["POST"])
@staff_required
def update_product_stock(product_id: int):
    product = db.get_or_404(Product, product_id)
    try:
        new_stock = int(request.form.get("stock_qty", product.stock_qty))
    except (TypeError, ValueError):
        abort(400, description="Invalid stock quantity.")
    if new_stock < 0:
        abort(400, description="Stock cannot be negative.")
    product.stock_qty = new_stock
    db.session.commit()
    flash(f"Stock updated for {product.name_en}.", "success")
    return redirect(url_for("admin.products_list"))


@admin_bp.route("/products/new", methods=["GET", "POST"])
@admin_required
def create_product():
    categories = Category.query.order_by(Category.sort_order.asc()).all()
    if request.method == "POST":
        image_url = _save_product_image(request.files.get("image")) or ""
        sale_raw = (request.form.get("sale_price") or "").strip()
        product = Product(
            category_id=int(request.form.get("category_id") or categories[0].id),
            name_en=(request.form.get("name_en") or "").strip(),
            name_hi=(request.form.get("name_hi") or "").strip(),
            synonyms=(request.form.get("synonyms") or "").strip(),
            description=(request.form.get("description") or "").strip(),
            unit_label=(request.form.get("unit_label") or "1 unit").strip(),
            cost_price=int(request.form.get("cost_price") or 0),
            mrp=int(request.form.get("mrp") or 0),
            sale_price=int(sale_raw) if sale_raw else None,
            stock_qty=int(request.form.get("stock_qty") or 0),
            low_stock_threshold=int(request.form.get("low_stock_threshold") or 5),
            image_url=image_url,
            is_featured=bool(request.form.get("is_featured")),
            is_active=bool(request.form.get("is_active", "1")),
        )
        db.session.add(product)
        db.session.commit()
        flash(f"Product '{product.name_en}' created.", "success")
        return redirect(url_for("admin.products_list"))
    return render_template("admin/product_form.html", product=None, categories=categories)


@admin_bp.route("/products/<int:product_id>/edit", methods=["GET", "POST"])
@admin_required
def edit_product(product_id: int):
    product = db.get_or_404(Product, product_id)
    categories = Category.query.order_by(Category.sort_order.asc()).all()
    if request.method == "POST":
        uploaded_url = _save_product_image(request.files.get("image"))
        if uploaded_url:
            product.image_url = uploaded_url

        if "category_id" in request.form and request.form.get("category_id"):
            product.category_id = int(request.form["category_id"])
        if "name_en" in request.form:
            product.name_en = (request.form.get("name_en") or "").strip()
        if "name_hi" in request.form:
            product.name_hi = (request.form.get("name_hi") or "").strip()
        if "synonyms" in request.form:
            product.synonyms = (request.form.get("synonyms") or "").strip()
        if "description" in request.form:
            product.description = (request.form.get("description") or "").strip()
        if "unit_label" in request.form:
            product.unit_label = (request.form.get("unit_label") or "1 unit").strip()
        if "cost_price" in request.form:
            product.cost_price = int(request.form.get("cost_price") or 0)
        if "mrp" in request.form:
            product.mrp = int(request.form.get("mrp") or 0)
        if "sale_price" in request.form:
            sale_raw = (request.form.get("sale_price") or "").strip()
            product.sale_price = int(sale_raw) if sale_raw else None
        if "stock_qty" in request.form:
            product.stock_qty = int(request.form.get("stock_qty") or 0)
        if "low_stock_threshold" in request.form:
            product.low_stock_threshold = int(request.form.get("low_stock_threshold") or 5)
        if "is_active" in request.form:
            product.is_active = request.form.get("is_active") in ("1", "true", "on", "yes")
        if "is_featured" in request.form:
            product.is_featured = request.form.get("is_featured") in ("1", "true", "on", "yes")

        db.session.commit()
        flash(f"Product '{product.name_en}' updated.", "success")
        return redirect(url_for("admin.products_list"))
    return render_template("admin/product_form.html", product=product, categories=categories)


@admin_bp.route("/settings", methods=["GET", "POST"])
@admin_required
def store_settings():
    settings = StoreSettings.query.first()
    if settings is None:
        settings = StoreSettings(id=1)
        db.session.add(settings)
        db.session.flush()

    if request.method == "POST":
        settings.store_name = (request.form.get("store_name") or settings.store_name).strip()
        settings.store_address = (request.form.get("store_address") or settings.store_address).strip()
        settings.store_phone = (request.form.get("store_phone") or settings.store_phone).strip()
        settings.upi_id = (request.form.get("upi_id") or settings.upi_id).strip()
        settings.upi_name = (request.form.get("upi_name") or settings.upi_name).strip()
        settings.flat_delivery_fee = int(request.form.get("flat_delivery_fee") or settings.flat_delivery_fee)
        settings.free_delivery_threshold = int(
            request.form.get("free_delivery_threshold") or settings.free_delivery_threshold
        )
        settings.service_radius_km = float(request.form.get("service_radius_km") or settings.service_radius_km)
        settings.opening_hours = (request.form.get("opening_hours") or settings.opening_hours).strip()
        settings.pickup_instructions = (
            request.form.get("pickup_instructions") or settings.pickup_instructions
        ).strip()
        db.session.commit()
        flash("Store settings saved.", "success")
        return redirect(url_for("admin.store_settings"))

    return render_template("admin/settings.html", settings=settings)


@admin_bp.route("/staff", methods=["GET", "POST"])
@admin_required
def staff_management():
    if request.method == "POST":
        action = request.form.get("action", "create")
        if action == "toggle":
            staff_id = int(request.form.get("user_id") or 0)
            staff_user = db.get_or_404(User, staff_id)
            staff_user.is_active = not staff_user.is_active
            db.session.commit()
            flash(f"Updated status for {staff_user.username}.", "success")
            return redirect(url_for("admin.staff_management"))

        username = (request.form.get("username") or "").strip()
        name = (request.form.get("name") or "").strip()
        password = request.form.get("password") or ""
        role = (request.form.get("role") or "cashier").strip().lower()
        if role not in ("cashier", "admin"):
            role = "cashier"

        if not username or not password:
            flash("Username and password are required.", "error")
        elif User.query.filter_by(username=username).first() is not None:
            flash("Username already exists.", "error")
        else:
            new_staff = User(name=name or username, username=username, role=role, is_active=True)
            new_staff.set_password(password)
            db.session.add(new_staff)
            db.session.commit()
            flash(f"Staff account '{username}' created.", "success")
        return redirect(url_for("admin.staff_management"))

    staff_users = User.query.filter(User.role.in_(["admin", "cashier"])).order_by(User.id.asc()).all()
    return render_template("admin/staff.html", staff_users=staff_users)


@admin_bp.route("/reports")
@admin_required
def reports():
    start_date = (request.args.get("start_date") or "").strip() or None
    end_date = (request.args.get("end_date") or "").strip() or None
    summary = compute_profit_summary(start_date=start_date, end_date=end_date)
    return render_template(
        "admin/reports.html",
        summary=summary,
        start_date=start_date or "",
        end_date=end_date or "",
    )


@admin_bp.route("/reports/export.xlsx")
@admin_required
def export_reports_xlsx():
    start_date = (request.args.get("start_date") or "").strip() or None
    end_date = (request.args.get("end_date") or "").strip() or None
    xlsx_bytes = export_profit_xlsx(start_date=start_date, end_date=end_date)
    return send_file(
        BytesIO(xlsx_bytes),
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        as_attachment=True,
        download_name="zestmart_profit_report.xlsx",
    )


@admin_bp.route("/reports/export.csv")
@admin_required
def export_reports_csv():
    start_date = (request.args.get("start_date") or "").strip() or None
    end_date = (request.args.get("end_date") or "").strip() or None
    csv_text = export_orders_csv(start_date=start_date, end_date=end_date)
    return Response(
        csv_text,
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment; filename=zestmart_orders.csv"},
    )
