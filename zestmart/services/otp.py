from __future__ import annotations

import logging
import os
import re
import secrets
from abc import ABC, abstractmethod
from datetime import timedelta

from flask import current_app, has_app_context
from werkzeug.security import check_password_hash, generate_password_hash

from zestmart.models import OtpVerification, db, utcnow

logger = logging.getLogger(__name__)

INDIAN_PHONE_RE = re.compile(r"^[6-9]\d{9}$")
OTP_EXPIRY_MINUTES = 5
OTP_MAX_ATTEMPTS = 5


def normalize_indian_phone(raw: str) -> str:
    """Normalize and validate an Indian 10-digit mobile number."""
    if not isinstance(raw, str):
        raise ValueError("Please enter a valid 10-digit Indian mobile number.")

    cleaned = raw.strip().replace(" ", "").replace("-", "")
    if cleaned.startswith("+91"):
        cleaned = cleaned[3:]
    elif cleaned.startswith("0"):
        cleaned = cleaned[1:]

    if not INDIAN_PHONE_RE.fullmatch(cleaned):
        raise ValueError("Please enter a valid 10-digit Indian mobile number.")
    return cleaned


def _configured_sms_provider() -> str | None:
    if has_app_context():
        configured = current_app.config.get("SMS_PROVIDER")
        if configured:
            return str(configured)
    env_val = os.environ.get("SMS_PROVIDER")
    return env_val.strip() if env_val and env_val.strip() else None


class OtpProvider(ABC):
    """Abstract adapter for delivering SMS OTP codes."""

    @abstractmethod
    def send_otp(self, phone: str, code: str) -> dict:
        """Deliver a 6-digit OTP to a normalized 10-digit Indian mobile number."""


class DevConsoleOtpProvider(OtpProvider):
    """Local/dev OTP adapter that exposes the OTP only when SMS_PROVIDER is unset."""

    def send_otp(self, phone: str, code: str) -> dict:
        configured = _configured_sms_provider()
        if configured:
            # Never log or expose raw OTP codes when an external SMS provider is configured.
            return {"provider": configured, "delivered": True}

        msg = f"[DEV OTP] Mobile {phone}: {code}"
        if has_app_context():
            current_app.logger.info(msg)
        else:
            logger.info(msg)
        return {"provider": "dev_console", "delivered": True, "dev_otp": code}


def get_otp_provider() -> OtpProvider:
    """Return the active OTP provider adapter."""
    return DevConsoleOtpProvider()


def issue_otp_with_delivery(phone: str, provider: OtpProvider | None = None) -> tuple[str, dict]:
    """Generate, store (hashed), and deliver a 6-digit OTP; return (code, delivery_meta)."""
    normalized = normalize_indian_phone(phone)
    code = f"{secrets.randbelow(1_000_000):06d}"
    now = utcnow()

    # Expire older unverified OTPs so only the newest OTP remains valid.
    OtpVerification.query.filter(
        OtpVerification.phone == normalized,
        OtpVerification.verified_at.is_(None),
        OtpVerification.expires_at > now,
    ).update({"expires_at": now})

    record = OtpVerification(
        phone=normalized,
        code_hash=generate_password_hash(code),
        expires_at=now + timedelta(minutes=OTP_EXPIRY_MINUTES),
        attempts=0,
    )
    db.session.add(record)
    db.session.commit()

    active_provider = provider or get_otp_provider()
    delivery = active_provider.send_otp(normalized, code)
    return code, delivery


def issue_otp(phone: str, provider: OtpProvider | None = None) -> str:
    """Issue and deliver a 6-digit OTP, returning the raw 6-digit code."""
    code, _ = issue_otp_with_delivery(phone, provider=provider)
    return code


def verify_otp(phone: str, code: str) -> bool:
    """Verify the latest OTP for phone, enforcing expiry, 5-attempt cap, and single-use."""
    try:
        normalized = normalize_indian_phone(phone)
    except ValueError:
        return False

    submitted = (code or "").strip()
    if not submitted:
        return False

    record = (
        OtpVerification.query.filter_by(phone=normalized)
        .order_by(OtpVerification.id.desc())
        .first()
    )
    if record is None:
        return False
    if record.verified_at is not None:
        return False

    now = utcnow()
    if record.expires_at < now:
        return False
    if record.attempts >= OTP_MAX_ATTEMPTS:
        return False

    if check_password_hash(record.code_hash, submitted):
        record.verified_at = now
        db.session.commit()
        return True

    record.attempts += 1
    db.session.commit()
    return False
