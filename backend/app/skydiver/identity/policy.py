"""Pure identity rules (architecture A4/A7, data contracts "Account and browser contract").

No FastAPI, SQL, settings or provider imports: everything here is plain values and is
tested without a database.
"""

import hashlib
import ipaddress
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta

PASSWORD_MIN_CHARS = 15
PASSWORD_MAX_CHARS = 128
EMAIL_MAX_CHARS = 254
DISPLAY_NAME_MAX_CHARS = 80

SESSION_LIFETIME = timedelta(days=7)
# Accounts that sign in only through a provider: never matches any password (the
# hasher fails closed on it). Goes away with the legacy credential columns.
NO_PASSWORD = "!provider-only"
MAX_ACTIVE_SESSIONS = 5
ACCOUNT_TOKEN_LIFETIME = timedelta(minutes=30)

# 32 random bytes = 256 bits, URL-safe base64 without padding (43 characters).
SECRET_BYTES = 32


@dataclass(frozen=True)
class ThrottleRule:
    bucket: str
    limit: int
    window: timedelta


LOGIN_PAIR = ThrottleRule("login_pair", 10, timedelta(minutes=15))
LOGIN_IP = ThrottleRule("login_ip", 50, timedelta(minutes=15))
RESET_IDENTIFIER = ThrottleRule("reset_identifier", 3, timedelta(hours=1))
RESET_IP = ThrottleRule("reset_ip", 10, timedelta(hours=1))
REGISTER_IP = ThrottleRule("register_ip", 10, timedelta(hours=1))
REGISTER_IDENTIFIER = ThrottleRule("register_identifier", 3, timedelta(hours=1))
RESET_CONFIRM_IP = ThrottleRule("reset_confirm_ip", 20, timedelta(hours=1))
VERIFY_RESEND_ACCOUNT = ThrottleRule("verify_resend", 3, timedelta(hours=1))
# Emailed codes (design section 6): sends as today's reset limits, checks as login's.
CODE_SEND_ADDRESS = ThrottleRule("code_send_address", 3, timedelta(hours=1))
CODE_SEND_IP = ThrottleRule("code_send_ip", 10, timedelta(hours=1))
CODE_CHECK_PAIR = ThrottleRule("code_check_pair", 10, timedelta(minutes=15))
CODE_CHECK_IP = ThrottleRule("code_check_ip", 50, timedelta(minutes=15))

# A provider user still to delete is retried at most this often (design 3.4).
DELETION_RETRY = timedelta(minutes=1)

# How far ahead of our clock a provider's sign-in time may be (its clock may differ).
SIGN_IN_CLOCK_SKEW = timedelta(seconds=60)


def parse_signed_in_at(raw: str | None) -> int | None:
    """A sign-in time sent by the web server: whole Unix seconds, else None."""
    if raw is None or not raw.isascii() or not raw.isdigit() or len(raw) > 12:
        return None
    return int(raw)


def signed_in_in_time(
    signed_in_at: int | None, cutoff: datetime | None, now: datetime
) -> bool:
    """A provider sign-in counts only with a known time, not in the future and after
    the account's last "sign out everywhere". Times are whole seconds, so a sign-in in
    the same second as the cutoff does not count (fails closed: sign in again)."""
    if signed_in_at is None:
        return False
    if signed_in_at > (now + SIGN_IN_CLOCK_SKEW).timestamp():
        return False
    return cutoff is None or signed_in_at > int(cutoff.timestamp())


def password_problem(password: str) -> str | None:
    """Return a reason code when a *new* password breaks the policy, else None.

    Length counts Unicode code points. The password is never trimmed or normalised,
    and there are no composition rules. Existing shorter credentials still verify
    at login; this applies only to signup, reset and change.
    """
    if len(password) < PASSWORD_MIN_CHARS:
        return "password_too_short"
    if len(password) > PASSWORD_MAX_CHARS:
        return "password_too_long"
    return None


def normalize_email(email: str) -> str:
    """Canonical lookup form: surrounding whitespace removed, case-folded."""
    return email.strip().lower()


def new_secret() -> str:
    return secrets.token_urlsafe(SECRET_BYTES)


def hash_secret(secret: str) -> str:
    """SHA-256 of a high-entropy random secret. Only this digest is stored."""
    return hashlib.sha256(secret.encode("utf-8")).hexdigest()


def credential_marker(password_hash: str) -> str:
    """Fingerprint of the stored password hash a session was created under.

    A password change through *any* code path (including legacy endpoints)
    changes the hash, so sessions carrying the old marker stop validating.
    """
    return hashlib.sha256(password_hash.encode("utf-8")).hexdigest()


def client_bucket(address: str) -> str:
    """Throttle unit for a client address: IPv4 as-is, IPv6 grouped by /64.

    One IPv6 subscriber usually controls a whole /64, so per-address limits on
    IPv6 would be trivially bypassed by rotating addresses.
    """
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return address
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is None:
        return str(ipaddress.IPv6Network(f"{ip}/64", strict=False))
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        return str(ip.ipv4_mapped)
    return str(ip)


def throttle_key(*parts: str) -> str:
    """Opaque key for throttle rows: raw IPs and identifiers are not stored."""
    return hashlib.sha256("\x1f".join(parts).encode("utf-8")).hexdigest()


def session_expiry(created_at: datetime) -> datetime:
    """Absolute expiry; sessions are never extended (no sliding keepalive)."""
    return created_at + SESSION_LIFETIME


def sessions_over_cap[T](active_oldest_first: list[T], incoming: int = 1) -> list[T]:
    """IDs to revoke so that, after adding `incoming` sessions, at most the cap remain."""
    excess = len(active_oldest_first) + incoming - MAX_ACTIVE_SESSIONS
    return active_oldest_first[:excess] if excess > 0 else []
