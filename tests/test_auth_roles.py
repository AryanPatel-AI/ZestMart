import re
from datetime import timedelta

import pytest


def test_indian_phone_validation_and_otp_lifecycle(app):
    from zestmart.services.otp import issue_otp, normalize_indian_phone, verify_otp

    assert normalize_indian_phone("+91 98765-43210") == "9876543210"
    assert normalize_indian_phone("09876543210") == "9876543210"
    assert normalize_indian_phone(" 98765 43210 ") == "9876543210"

    for invalid in ("1234567890", "5999999999", "98765", "", "abcdefghij", "+1 9876543210"):
        with pytest.raises(ValueError):
            normalize_indian_phone(invalid)

    with app.app_context():
        code = issue_otp("9876543210")
        assert len(code) == 6
        assert code.isdigit()
        assert verify_otp("9876543210", "000000") is False
        assert verify_otp("9876543210", code) is True
        assert verify_otp("9876543210", code) is False  # single-use


def test_otp_expiry_and_max_attempts_enforced(app):
    from zestmart.models import OtpVerification, db, utcnow
    from zestmart.services.otp import issue_otp, verify_otp

    with app.app_context():
        code = issue_otp("9876500001")
        for _ in range(5):
            assert verify_otp("9876500001", "000000") is False
        # Even the correct code must fail once 5 attempts are exhausted.
        assert verify_otp("9876500001", code) is False

        expired_code = issue_otp("9876500002")
        record = (
            OtpVerification.query.filter_by(phone="9876500002")
            .order_by(OtpVerification.id.desc())
            .first()
        )
        record.expires_at = utcnow() - timedelta(seconds=1)
        db.session.commit()
        assert verify_otp("9876500002", expired_code) is False


def test_dev_console_otp_provider_hides_otp_when_sms_provider_configured(app, monkeypatch):
    from zestmart.models import OtpVerification
    from zestmart.services.otp import DevConsoleOtpProvider

    with app.app_context():
        app.config.pop("SMS_PROVIDER", None)
        monkeypatch.delenv("SMS_PROVIDER", raising=False)
        dev_result = DevConsoleOtpProvider().send_otp("9876511111", "123456")
        assert dev_result.get("dev_otp") == "123456"

    client = app.test_client()
    resp = client.post(
        "/login/otp/send",
        data={"phone": "9876511112"},
        follow_redirects=True,
    )
    assert resp.status_code == 200
    assert b"Demo OTP" in resp.data

    # When SMS_PROVIDER is configured, raw OTP must never be returned or flashed.
    app.config["SMS_PROVIDER"] = "msg91"
    with app.app_context():
        prod_result = DevConsoleOtpProvider().send_otp("9876511113", "654321")
        assert "dev_otp" not in prod_result

    captured_codes: list[str] = []

    class _SpyProvider:
        def send_otp(self, phone: str, code: str) -> dict:
            captured_codes.append(code)
            return {"provider": "msg91", "delivered": True}

    monkeypatch.setattr("zestmart.routes.auth.get_otp_provider", lambda: _SpyProvider())
    resp_prod = client.post(
        "/login/otp/send",
        data={"phone": "9876511114"},
        follow_redirects=True,
    )
    assert resp_prod.status_code == 200
    assert len(captured_codes) == 1
    assert captured_codes[0].encode() not in resp_prod.data
    with app.app_context():
        assert OtpVerification.query.filter_by(phone="9876511114").count() == 1


def test_otp_login_does_not_crash_on_existing_user_and_blocks_wrong_otp(client, app):
    from zestmart.models import User, db
    from zestmart.services.otp import issue_otp

    with app.app_context():
        existing = User(name="Asha", phone="9876543210", role="customer")
        db.session.add(existing)
        db.session.commit()
        existing_id = existing.id
        code = issue_otp("9876543210")

    bad_resp = client.post(
        "/login/otp/verify",
        data={"phone": "9876543210", "otp_code": "000000"},
    )
    assert bad_resp.status_code == 401
    with client.session_transaction() as sess:
        assert "user_id" not in sess

    ok_resp = client.post(
        "/login/otp/verify",
        data={"phone": "+91 98765-43210", "otp_code": code},
    )
    assert ok_resp.status_code == 302
    with client.session_transaction() as sess:
        assert sess.get("user_id") == existing_id
    with app.app_context():
        assert User.query.filter_by(phone="9876543210").count() == 1

    # Brand new mobile number creates customer user only after OTP verification.
    client.get("/logout")
    with app.app_context():
        new_code = issue_otp("9123456789")
    new_resp = client.post(
        "/login/otp/verify",
        data={"phone": "9123456789", "otp_code": new_code},
    )
    assert new_resp.status_code == 302
    with app.app_context():
        created = User.query.filter_by(phone="9123456789").first()
        assert created is not None
        assert created.role == "customer"


def test_register_prevents_duplicate_phone_or_username_and_supports_password_login(client, app):
    from zestmart.models import User

    resp = client.post(
        "/register",
        data={
            "name": "Ravi Kumar",
            "phone": "+91 98111-22233",
            "username": "ravi_k",
            "password": "secret123",
        },
    )
    assert resp.status_code == 302
    with client.session_transaction() as sess:
        assert sess.get("user_id") is not None

    client.get("/logout")
    with client.session_transaction() as sess:
        assert "user_id" not in sess

    dup_phone = client.post(
        "/register",
        data={
            "name": "Ravi Duplicate",
            "phone": "9811122233",
            "username": "ravi_other",
            "password": "secret123",
        },
    )
    assert dup_phone.status_code == 409
    assert b"already exists" in dup_phone.data

    dup_user = client.post(
        "/register",
        data={
            "name": "Ravi Duplicate 2",
            "phone": "9811122244",
            "username": "ravi_k",
            "password": "secret123",
        },
    )
    assert dup_user.status_code == 409
    assert b"already taken" in dup_user.data

    bad_login = client.post(
        "/login",
        data={"username": "ravi_k", "password": "wrongpassword"},
    )
    assert bad_login.status_code == 401

    good_login = client.post(
        "/login",
        data={"username": "ravi_k", "password": "secret123"},
    )
    assert good_login.status_code == 302
    with app.app_context():
        user = User.query.filter_by(username="ravi_k").first()
    with client.session_transaction() as sess:
        assert sess.get("user_id") == user.id


def test_role_guards_enforce_customer_cashier_admin_boundaries():
    from zestmart import create_app
    from zestmart.auth_utils import admin_required, staff_required
    from zestmart.models import User, db

    role_app = create_app(
        {
            "TESTING": True,
            "WTF_CSRF_ENABLED": False,
            "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
            "SECRET_KEY": "role-test-secret",
        }
    )

    @role_app.route("/admin")
    @staff_required
    def _test_admin_home():
        return "admin-home", 200

    @role_app.route("/admin/settings")
    @admin_required
    def _test_admin_settings():
        return "admin-settings", 200

    @role_app.route("/staff/queue")
    @staff_required
    def _test_staff_queue():
        return "staff-queue", 200

    with role_app.app_context():
        customer = User(name="Cust", phone="9900000001", role="customer")
        cashier = User(name="Cashier", username="cashier1", role="cashier")
        cashier.set_password("cash123")
        db.session.add_all([customer, cashier])
        db.session.commit()
        customer_id = customer.id
        cashier_id = cashier.id
        admin_id = User.query.filter_by(role="admin").first().id

    c = role_app.test_client()

    # Unauthenticated redirects: /admin/* -> /admin/login, other -> /login
    r_anon_admin = c.get("/admin")
    assert r_anon_admin.status_code == 302
    assert "/admin/login" in r_anon_admin.headers["Location"]

    r_anon_settings = c.get("/admin/settings")
    assert r_anon_settings.status_code == 302
    assert "/admin/login" in r_anon_settings.headers["Location"]

    r_anon_staff = c.get("/staff/queue")
    assert r_anon_staff.status_code == 302
    assert "/login" in r_anon_staff.headers["Location"]
    assert "/admin/login" not in r_anon_staff.headers["Location"]

    # Customer gets 403 on both staff and admin routes
    with c.session_transaction() as sess:
        sess["user_id"] = customer_id
    assert c.get("/admin").status_code == 403
    assert c.get("/admin/settings").status_code == 403

    # Cashier gets 200 on @staff_required and 403 on @admin_required
    with c.session_transaction() as sess:
        sess["user_id"] = cashier_id
    assert c.get("/admin").status_code == 200
    assert c.get("/admin/settings").status_code == 403

    # Admin gets 200 on both
    with c.session_transaction() as sess:
        sess["user_id"] = admin_id
    assert c.get("/admin").status_code == 200
    assert c.get("/admin/settings").status_code == 200

    with role_app.app_context():
        db.session.remove()
        db.drop_all()


def test_language_toggle_persists_for_guest_and_logged_in_user(client, app):
    from zestmart.models import User, db

    resp = client.get("/lang/hi")
    assert resp.status_code == 302
    with client.session_transaction() as sess:
        assert sess.get("lang") == "hi"
    set_cookie = "\n".join(resp.headers.getlist("Set-Cookie"))
    assert "zestmart_lang=hi" in set_cookie

    with app.app_context():
        user = User(name="Meera", phone="9911223344", role="customer", preferred_lang="en")
        db.session.add(user)
        db.session.commit()
        user_id = user.id

    with client.session_transaction() as sess:
        sess["user_id"] = user_id

    client.get("/lang/hi")
    with app.app_context():
        refreshed = db.session.get(User, user_id)
        assert refreshed.preferred_lang == "hi"


def test_auth_forms_render_and_enforce_csrf():
    from zestmart import create_app
    from zestmart.models import db

    csrf_app = create_app(
        {
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:",
            "SECRET_KEY": "csrf-auth-secret",
        }
    )
    c = csrf_app.test_client()

    login_html = c.get("/login").get_data(as_text=True)
    register_html = c.get("/register").get_data(as_text=True)
    assert 'name="csrf_token"' in login_html
    assert 'name="csrf_token"' in register_html

    # Posting without CSRF token fails with 400
    assert c.post("/login/otp/send", data={"phone": "9876543210"}).status_code == 400

    # Extract rendered CSRF token and verify POST works
    match = re.search(r'name="csrf_token"\s+value="([^"]+)"', login_html)
    assert match is not None
    token = match.group(1)

    ok_send = c.post(
        "/login/otp/send",
        data={"phone": "9876543210", "csrf_token": token},
    )
    assert ok_send.status_code == 302

    with csrf_app.app_context():
        db.session.remove()
        db.drop_all()


def test_next_redirect_preserved_across_otp_password_login_and_register(client):
    # GET /login?next=/orders renders hidden next=/orders in all three forms
    login_html = client.get("/login?next=/orders").get_data(as_text=True)
    assert login_html.count('name="next" value="/orders"') == 3

    reg_html = client.get("/register?next=/orders").get_data(as_text=True)
    assert 'name="next" value="/orders"' in reg_html

    # Unsafe external next URL must not be echoed or followed
    unsafe_html = client.get("/login?next=//evil.com").get_data(as_text=True)
    assert "//evil.com" not in unsafe_html

    # send_otp preserves safe next in redirect to /login?next=/orders
    send_resp = client.post(
        "/login/otp/send",
        data={"phone": "9876543210", "next": "/orders"},
    )
    assert send_resp.status_code == 302
    assert send_resp.headers["Location"] == "/login?next=/orders"

    # Following redirect shows Demo OTP and preserves hidden next="/orders"
    after_send_html = client.get(send_resp.headers["Location"]).get_data(as_text=True)
    assert after_send_html.count('name="next" value="/orders"') == 3
    otp_match = re.search(r"Demo OTP for 9876543210:\s*(\d{6})", after_send_html)
    assert otp_match is not None
    code = otp_match.group(1)

    # verify_otp redirects to /orders
    verify_resp = client.post(
        "/login/otp/verify",
        data={"phone": "9876543210", "otp_code": code, "next": "/orders"},
    )
    assert verify_resp.status_code == 302
    assert verify_resp.headers["Location"].endswith("/orders")

    client.get("/logout")

    # Password login preserves next=/orders
    pwd_resp = client.post(
        "/login",
        data={"username": "admin", "password": "admin123", "next": "/orders"},
    )
    assert pwd_resp.status_code == 302
    assert pwd_resp.headers["Location"].endswith("/orders")

    client.get("/logout")

    # Register preserves next=/orders
    reg_resp = client.post(
        "/register",
        data={
            "name": "Neha",
            "phone": "9899001122",
            "username": "neha_b",
            "password": "password123",
            "next": "/orders",
        },
    )
    assert reg_resp.status_code == 302
    assert reg_resp.headers["Location"].endswith("/orders")

