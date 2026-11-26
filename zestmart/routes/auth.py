from __future__ import annotations

from urllib.parse import urlparse

from flask import Blueprint, abort, flash, redirect, render_template, request, session, url_for

from zestmart.auth_utils import current_user, is_safe_next_url, login_user, logout_user
from zestmart.i18n import SUPPORTED_LANGS, get_lang
from zestmart.models import User, db
from zestmart.services.otp import (
    get_otp_provider,
    issue_otp_with_delivery,
    normalize_indian_phone,
    verify_otp,
)

auth_bp = Blueprint("auth", __name__)


def _safe_next_value() -> str:
    candidate = request.form.get("next") or request.args.get("next")
    return candidate if is_safe_next_url(candidate) else ""  # type: ignore[return-value]


def _resolve_next_url(default: str = "/") -> str:
    return _safe_next_value() or default


@auth_bp.route("/login", methods=["GET", "POST"])
def login():
    next_url = _safe_next_value()
    if request.method == "POST":
        identifier = (request.form.get("username") or "").strip()
        password = request.form.get("password") or ""

        user = None
        if identifier:
            user = User.query.filter_by(username=identifier).first()
            if user is None:
                try:
                    normalized = normalize_indian_phone(identifier)
                    user = User.query.filter_by(phone=normalized).first()
                except ValueError:
                    user = None

        if user is None or not user.check_password(password):
            flash("Invalid username or password.", "error")
            return (
                render_template("login.html", otp_phone=session.get("otp_phone", ""), next_url=next_url),
                401,
            )

        if not user.is_active:
            flash("This account is disabled. Please contact the store owner.", "error")
            return (
                render_template("login.html", otp_phone=session.get("otp_phone", ""), next_url=next_url),
                403,
            )

        login_user(user)
        flash("Signed in successfully.", "success")
        return redirect(_resolve_next_url("/"))

    return render_template("login.html", otp_phone=session.get("otp_phone", ""), next_url=next_url)


@auth_bp.route("/login/otp/send", methods=["POST"])
def send_otp():
    next_url = _safe_next_value()
    raw_phone = request.form.get("phone", "")
    try:
        phone = normalize_indian_phone(raw_phone)
    except ValueError as exc:
        flash(str(exc), "error")
        return (
            render_template("login.html", otp_phone=session.get("otp_phone", ""), next_url=next_url),
            400,
        )

    _, delivery = issue_otp_with_delivery(phone, provider=get_otp_provider())
    session["otp_phone"] = phone

    dev_otp = delivery.get("dev_otp")
    if dev_otp:
        flash(f"Demo OTP for {phone}: {dev_otp}", "info")
    else:
        flash(f"OTP sent to {phone}.", "info")

    target = url_for("auth.login", next=next_url) if next_url else url_for("auth.login")
    return redirect(target)


@auth_bp.route("/login/otp/verify", methods=["POST"])
def verify_otp_route():
    next_url = _safe_next_value()
    raw_phone = request.form.get("phone") or session.get("otp_phone") or ""
    otp_code = request.form.get("otp_code") or request.form.get("code") or ""

    try:
        phone = normalize_indian_phone(raw_phone)
    except ValueError as exc:
        flash(str(exc), "error")
        return (
            render_template("login.html", otp_phone=session.get("otp_phone", ""), next_url=next_url),
            400,
        )

    # Verify OTP before touching or looking up any User row.
    if not verify_otp(phone, otp_code):
        flash("Invalid or expired OTP. Please try again.", "error")
        return render_template("login.html", otp_phone=phone, next_url=next_url), 401

    user = User.query.filter_by(phone=phone).first()
    if user is None:
        user = User(
            name="",
            phone=phone,
            role="customer",
            preferred_lang=get_lang(),
            is_active=True,
        )
        db.session.add(user)
        db.session.commit()
    elif not user.is_active:
        flash("This account is disabled. Please contact the store owner.", "error")
        return render_template("login.html", otp_phone="", next_url=next_url), 403

    session.pop("otp_phone", None)
    login_user(user)
    flash("Mobile number verified. Welcome to ZestMart!", "success")
    return redirect(_resolve_next_url("/"))


@auth_bp.route("/register", methods=["GET", "POST"])
def register():
    next_url = _safe_next_value()
    if request.method == "POST":
        name = (request.form.get("name") or "").strip()
        raw_phone = (request.form.get("phone") or "").strip()
        username = (request.form.get("username") or "").strip() or None
        password = request.form.get("password") or ""

        phone = None
        if raw_phone:
            try:
                phone = normalize_indian_phone(raw_phone)
            except ValueError as exc:
                flash(str(exc), "error")
                return render_template("register.html", next_url=next_url), 400

        if not phone and not username:
            flash("Please provide a 10-digit mobile number or username.", "error")
            return render_template("register.html", next_url=next_url), 400

        if not password:
            flash("Password is required.", "error")
            return render_template("register.html", next_url=next_url), 400

        if phone and User.query.filter_by(phone=phone).first() is not None:
            flash("An account with this mobile number already exists. Please login with OTP.", "error")
            return render_template("register.html", next_url=next_url), 409

        if username and User.query.filter_by(username=username).first() is not None:
            flash("That username is already taken. Please choose another.", "error")
            return render_template("register.html", next_url=next_url), 409

        user = User(
            name=name or username or phone or "",
            phone=phone,
            username=username,
            role="customer",
            preferred_lang=get_lang(),
            is_active=True,
        )
        user.set_password(password)
        db.session.add(user)
        db.session.commit()

        login_user(user)
        flash("Account created successfully.", "success")
        return redirect(_resolve_next_url("/"))

    return render_template("register.html", next_url=next_url)


@auth_bp.route("/logout", methods=["GET", "POST"])
def logout():
    logout_user()
    flash("You have been logged out.", "info")
    return redirect(url_for("auth.login"))


@auth_bp.route("/lang/<lang_code>")
def set_language(lang_code: str):
    if lang_code not in SUPPORTED_LANGS:
        abort(404)

    session["lang"] = lang_code
    user = current_user()
    if user is not None:
        user.preferred_lang = lang_code
        db.session.commit()

    next_param = request.args.get("next")
    target = "/"
    if is_safe_next_url(next_param):
        target = next_param  # type: ignore[assignment]
    elif request.referrer:
        parsed = urlparse(request.referrer)
        if parsed.path and is_safe_next_url(parsed.path):
            target = f"{parsed.path}?{parsed.query}" if parsed.query else parsed.path

    resp = redirect(target)
    resp.set_cookie("zestmart_lang", lang_code, max_age=30 * 24 * 3600, samesite="Lax")
    return resp
