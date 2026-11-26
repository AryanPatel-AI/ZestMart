from io import BytesIO
from pathlib import Path

import openpyxl

from zestmart.models import Category, Order, OrderItem, Product, StoreSettings, User, db
from zestmart.services.reports import compute_profit_summary, export_orders_csv, export_profit_xlsx


def _seed_users(app):
    with app.app_context():
        customer = User(name="Cust", username="cust_user", phone="9000000001", role="customer", is_active=True)
        customer.set_password("cust123")
        cashier = User(name="Cashier", username="cashier1", phone="9000000002", role="cashier", is_active=True)
        cashier.set_password("cashier123")
        admin = User.query.filter_by(role="admin").first()
        if admin is None:
            admin = User(name="Owner", username="admin", role="admin", is_active=True)
            admin.set_password("admin123")
            db.session.add(admin)
        db.session.add_all([customer, cashier])
        db.session.commit()
        return customer.id, cashier.id, admin.id


def _login_as(client, username: str, password: str):
    return client.post(
        "/login",
        data={"username": username, "password": password},
        follow_redirects=False,
    )


def test_cashier_permissions_upload_security_and_profit_xlsx_export(client, app, tmp_path):
    app.config["UPLOAD_FOLDER"] = str(tmp_path)
    _seed_users(app)

    with app.app_context():
        cat = Category.query.first()
        product = Product(
            category_id=cat.id,
            name_en="Profit Test Oil",
            name_hi="तेल",
            unit_label="1 L",
            cost_price=100,
            mrp=160,
            sale_price=150,
            stock_qty=20,
            is_active=True,
        )
        db.session.add(product)
        db.session.flush()

        # Delivered order: 2 units -> Revenue = 300, COGS = 200, Gross Profit = 100
        delivered_order = Order(
            order_number="ZM-20261126-P001",
            tracking_token="tok-p001",
            customer_name="=CMD('calc')",
            customer_phone="9876543210",
            fulfillment_type="pickup",
            subtotal=300,
            delivery_fee=0,
            total_amount=300,
            payment_method="UPI",
            payment_status="Awaiting Verification",
            status="Placed",
        )
        db.session.add(delivered_order)
        db.session.flush()
        db.session.add(
            OrderItem(
                order_id=delivered_order.id,
                product_id=product.id,
                product_name_snapshot=product.name_en,
                unit_label_snapshot=product.unit_label,
                cost_price_snapshot=100,
                unit_price=150,
                quantity=2,
                line_total=300,
            )
        )

        # Rejected order should be excluded from profit summary
        rejected_order = Order(
            order_number="ZM-20261126-R001",
            tracking_token="tok-r001",
            customer_name="Rejected Buyer",
            customer_phone="9876543211",
            fulfillment_type="pickup",
            subtotal=150,
            delivery_fee=0,
            total_amount=150,
            payment_method="COD",
            payment_status="Payment Pending (COD)",
            status="Rejected",
        )
        db.session.add(rejected_order)
        db.session.flush()
        db.session.add(
            OrderItem(
                order_id=rejected_order.id,
                product_id=product.id,
                product_name_snapshot=product.name_en,
                unit_label_snapshot=product.unit_label,
                cost_price_snapshot=100,
                unit_price=150,
                quantity=1,
                line_total=150,
            )
        )
        db.session.commit()
        product_id = product.id
        order_id = delivered_order.id

    # 1. Unauthenticated redirects to /admin/login
    resp = client.get("/admin", follow_redirects=False)
    assert resp.status_code == 302
    assert "/admin/login" in resp.headers["Location"]

    # 2. Customer gets 403 on admin routes
    _login_as(client, "cust_user", "cust123")
    assert client.get("/admin").status_code == 403
    assert client.get("/admin/orders").status_code == 403

    # 3. Cashier permissions: allowed on dashboard, orders, stock_qty; 403 on settings/staff/reports/price-edit
    _login_as(client, "cashier1", "cashier123")
    assert client.get("/admin").status_code == 200
    assert client.get("/admin/orders").status_code == 200
    assert client.get("/admin/products").status_code == 200

    # Cashier updates order status
    resp = client.post(
        f"/admin/orders/{order_id}/status",
        data={"status": "Accepted"},
        follow_redirects=False,
    )
    assert resp.status_code == 302
    with app.app_context():
        assert db.session.get(Order, order_id).status == "Accepted"

    # Cashier verifies UPI payment
    resp = client.post(f"/admin/orders/{order_id}/verify-upi", follow_redirects=False)
    assert resp.status_code == 302
    with app.app_context():
        assert db.session.get(Order, order_id).payment_status == "Paid"

    # Cashier adjusts stock_qty only
    resp = client.post(
        f"/admin/products/{product_id}/stock",
        data={"stock_qty": "35"},
        follow_redirects=False,
    )
    assert resp.status_code == 302
    with app.app_context():
        assert db.session.get(Product, product_id).stock_qty == 35

    # Cashier gets 403 on admin-only routes
    assert client.get("/admin/settings").status_code == 403
    assert client.post("/admin/settings", data={"store_name": "Hacked"}).status_code == 403
    assert client.get("/admin/staff").status_code == 403
    assert client.post("/admin/staff", data={"username": "hacker"}).status_code == 403
    assert client.get("/admin/reports").status_code == 403
    assert client.get("/admin/reports/export.xlsx").status_code == 403
    assert client.get("/admin/reports/export.csv").status_code == 403
    assert client.get("/admin/products/new").status_code == 403
    assert client.get(f"/admin/products/{product_id}/edit").status_code == 403
    assert client.post(f"/admin/products/{product_id}/edit", data={"mrp": "1"}).status_code == 403

    # 4. Admin permissions, upload security, and reports
    _login_as(client, "admin", "admin123")
    assert client.get("/admin/settings").status_code == 200
    assert client.get("/admin/staff").status_code == 200
    assert client.get("/admin/reports").status_code == 200

    # Reject .exe upload
    resp = client.post(
        f"/admin/products/{product_id}/edit",
        data={
            "name_en": "Profit Test Oil",
            "category_id": "1",
            "mrp": "160",
            "sale_price": "150",
            "cost_price": "100",
            "stock_qty": "35",
            "image": (BytesIO(b"MZ-bad-binary"), "malware.exe"),
        },
        content_type="multipart/form-data",
    )
    assert resp.status_code == 400
    assert not (tmp_path / "malware.exe").exists()

    # Path traversal in filename is sanitized by secure_filename + UUID prefix inside UPLOAD_FOLDER
    resp = client.post(
        f"/admin/products/{product_id}/edit",
        data={
            "name_en": "Profit Test Oil",
            "category_id": "1",
            "mrp": "160",
            "sale_price": "150",
            "cost_price": "100",
            "stock_qty": "35",
            "image": (BytesIO(b"\x89PNG\r\n\x1a\nfake"), "../../../../evil.png"),
        },
        content_type="multipart/form-data",
        follow_redirects=False,
    )
    assert resp.status_code == 302
    saved_files = list(Path(tmp_path).iterdir())
    assert len(saved_files) == 1
    assert saved_files[0].name.endswith("_evil.png")
    assert len(saved_files[0].name) > len("_evil.png")  # UUID prefix present

    # 5. Profit summary & Excel/CSV export
    with app.app_context():
        summary = compute_profit_summary()
        assert summary["revenue"] == 300
        assert summary["cogs"] == 200
        assert summary["gross_profit"] == 100
        assert summary["order_count"] == 1

    xlsx_resp = client.get("/admin/reports/export.xlsx")
    assert xlsx_resp.status_code == 200
    wb = openpyxl.load_workbook(BytesIO(xlsx_resp.data))
    assert "Monthly_Dashboard" in wb.sheetnames
    assert "Item_Profit_Tracker" in wb.sheetnames

    csv_resp = client.get("/admin/reports/export.csv")
    assert csv_resp.status_code == 200
    csv_text = csv_resp.data.decode("utf-8")
    assert "ZM-20261126-P001" in csv_text
    assert "'=CMD('calc')" in csv_text
