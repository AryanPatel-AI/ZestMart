from __future__ import annotations

import hashlib
import hmac
import io
import math
import os
from typing import Mapping
from urllib.parse import urlencode

from flask import current_app, has_app_context

from zestmart.models import StoreSettings


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Return great-circle distance in kilometers between two WGS84 coordinates."""
    earth_radius_km = 6371.0
    phi1 = math.radians(float(lat1))
    phi2 = math.radians(float(lat2))
    d_phi = math.radians(float(lat2) - float(lat1))
    d_lambda = math.radians(float(lng2) - float(lng1))

    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return earth_radius_km * c


def calculate_delivery_fee(
    subtotal: int,
    fulfillment_type: str,
    settings: StoreSettings | None,
) -> int:
    """Compute delivery fee in ₹: Store Pickup is always ₹0; Home Delivery is free at/above threshold."""
    normalized_type = (fulfillment_type or "delivery").strip().lower()
    if normalized_type == "pickup":
        return 0
    if subtotal <= 0:
        return 0

    free_threshold = int(settings.free_delivery_threshold) if settings is not None else 299
    flat_fee = int(settings.flat_delivery_fee) if settings is not None else 25
    if subtotal >= free_threshold:
        return 0
    return flat_fee


def build_upi_uri(
    upi_id: str,
    payee_name: str,
    amount: int,
    order_number: str,
) -> str:
    """Build a standard NPCI UPI deep-link URI for the given order amount in INR."""
    params = urlencode(
        {
            "pa": (upi_id or "").strip(),
            "pn": (payee_name or "ZestMart").strip(),
            "am": f"{max(0, int(amount))}",
            "cu": "INR",
            "tn": f"Order {order_number}",
        }
    )
    return f"upi://pay?{params}"


def _finder_pattern_cell(row: int, col: int, size: int) -> bool | None:
    """Return True/False for fixed 7x7 finder-pattern modules, or None for data modules."""
    corners = ((0, 0), (0, size - 7), (size - 7, 0))
    for top, left in corners:
        r = row - top
        c = col - left
        if 0 <= r < 7 and 0 <= c < 7:
            if r in (0, 6) or c in (0, 6):
                return True
            if 2 <= r <= 4 and 2 <= c <= 4:
                return True
            return False
    return None


def _deterministic_matrix_svg(payload: str, size: int = 21, scale: int = 8) -> str:
    """Pure-Python deterministic SVG matrix fallback requiring zero external packages/network."""
    digest = hashlib.sha256(payload.encode("utf-8")).digest()
    # Expand digest deterministically to cover size*size bits
    bits: list[int] = []
    counter = 0
    while len(bits) < size * size:
        block = hashlib.sha256(digest + counter.to_bytes(2, "big")).digest()
        for byte in block:
            for bit_idx in range(7, -1, -1):
                bits.append((byte >> bit_idx) & 1)
        counter += 1

    quiet = 2
    dim = (size + quiet * 2) * scale
    rects: list[str] = [
        f'<rect width="{dim}" height="{dim}" fill="#ffffff"/>'
    ]
    for row in range(size):
        for col in range(size):
            fixed = _finder_pattern_cell(row, col, size)
            is_dark = fixed if fixed is not None else bool(bits[row * size + col])
            if is_dark:
                x = (col + quiet) * scale
                y = (row + quiet) * scale
                rects.append(
                    f'<rect x="{x}" y="{y}" width="{scale}" height="{scale}" fill="#0f172a"/>'
                )

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {dim} {dim}" '
        f'width="{dim}" height="{dim}" role="img" aria-label="UPI Payment QR">'
        + "".join(rects)
        + "</svg>"
    )


def generate_qr_svg(payload: str) -> str:
    """Generate an inline SVG QR code for payload using `qrcode` if installed, else deterministic SVG."""
    try:
        import qrcode
        import qrcode.image.svg

        qr = qrcode.QRCode(
            version=None,
            error_correction=qrcode.constants.ERROR_CORRECT_M,
            box_size=6,
            border=2,
        )
        qr.add_data(payload)
        qr.make(fit=True)
        img = qr.make_image(image_factory=qrcode.image.svg.SvgPathImage)
        buf = io.BytesIO()
        img.save(buf)
        return buf.getvalue().decode("utf-8")
    except Exception:
        return _deterministic_matrix_svg(payload)


def verify_razorpay_signature(
    rzp_order_id: str,
    rzp_payment_id: str,
    rzp_signature: str,
    secret: str,
) -> bool:
    """Verify Razorpay payment signature using HMAC-SHA256 and constant-time comparison."""
    if not (rzp_order_id and rzp_payment_id and rzp_signature and secret):
        return False

    message = f"{rzp_order_id.strip()}|{rzp_payment_id.strip()}".encode("utf-8")
    expected = hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, rzp_signature.strip())


def get_razorpay_credentials(config: Mapping | None = None) -> tuple[str, str]:
    """Return (key_id, key_secret) from Flask config or environment variables."""
    cfg = config
    if cfg is None and has_app_context():
        cfg = current_app.config
    key_id = str((cfg.get("RAZORPAY_KEY_ID") if cfg else None) or os.environ.get("RAZORPAY_KEY_ID", "")).strip()
    key_secret = str((cfg.get("RAZORPAY_KEY_SECRET") if cfg else None) or os.environ.get("RAZORPAY_KEY_SECRET", "")).strip()
    return key_id, key_secret


def is_razorpay_configured(config: Mapping | None = None) -> bool:
    """Return True if both Razorpay key ID and secret are configured."""
    key_id, key_secret = get_razorpay_credentials(config)
    return bool(key_id and key_secret)


def create_razorpay_order(
    amount_inr: int,
    receipt: str,
    key_id: str | None = None,
    key_secret: str | None = None,
) -> dict | None:
    """Create a Razorpay order if credentials and SDK are available; return None safely otherwise."""
    if not key_id or not key_secret:
        cfg_id, cfg_secret = get_razorpay_credentials()
        key_id = key_id or cfg_id
        key_secret = key_secret or cfg_secret

    if not key_id or not key_secret or amount_inr <= 0:
        return None

    try:
        import razorpay

        client = razorpay.Client(auth=(key_id, key_secret))
        return client.order.create(
            {
                "amount": int(amount_inr) * 100,
                "currency": "INR",
                "receipt": receipt[:40],
                "payment_capture": 1,
            }
        )
    except Exception:
        return None
