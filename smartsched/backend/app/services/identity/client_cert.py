"""Certificate credentials of the Entra client (``private_key_jwt``, RFC 7523) instead of a client secret.

The server makes the key pair (``client_key_generate``): the private key is stored Fernet-encrypted
(``options.client_key_enc``) and never leaves the server; the administrator uploads the certificate in Entra
(Certificates & secrets) and then switches ``client_auth`` to ``certificate``. Until that switch the client secret
stays in use, so making a certificate never interrupts a sign-in. Every token request carries a new assertion, valid
for five minutes, signed with PS256 and naming the certificate by its SHA-256 thumbprint, as Microsoft asks for."""

from __future__ import annotations

import base64
import logging
import secrets
import time
from typing import Any

from cryptography import x509
from cryptography.hazmat.primitives import hashes
from joserfc import jwt
from joserfc.jwk import RSAKey

from app.core.security import decrypt_secret, encrypt_secret
from app.services.identity import saml_crypto

log = logging.getLogger(__name__)

METHOD = "private_key_jwt"
ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer"
#: two years: the longest a client secret lasts in Entra as well
YEARS = 2
TTL_S = 300


def generate(opts: dict[str, Any], common_name: str) -> None:
    key_pem, _ten_years = saml_crypto.generate_keypair(common_name)
    opts["client_key_enc"] = encrypt_secret(key_pem)
    opts["client_certificate"] = saml_crypto.self_signed(key_pem, common_name, years=YEARS)


def in_use(opts: dict[str, Any] | None) -> tuple[str, str] | None:
    """(private key PEM, certificate PEM) when the provider signs in with its certificate, else ``None``."""
    opts = opts or {}
    if opts.get("client_auth") != "certificate" or not (opts.get("client_key_enc") and opts.get("client_certificate")):
        return None
    try:
        return decrypt_secret(opts["client_key_enc"]), str(opts["client_certificate"])
    except ValueError:
        log.warning("the stored client key cannot be decrypted (APP_SECRET changed?)")
        return None


def info(opts: dict[str, Any]) -> dict[str, Any] | None:
    """What the screen shows: subject, end date, fingerprint and the certificate itself (public) for the upload."""
    pem = opts.get("client_certificate")
    out = saml_crypto.cert_info(pem)
    return {**out, "pem": pem} if out is not None else None


def assertion(*, client_id: str, token_endpoint: str, key_pem: str, cert_pem: str) -> str:
    digest = x509.load_pem_x509_certificate(cert_pem.encode("ascii")).fingerprint(hashes.SHA256())
    thumbprint = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
    now = int(time.time())
    claims = {
        "aud": token_endpoint,
        "iss": client_id,
        "sub": client_id,
        "jti": secrets.token_urlsafe(24),
        "iat": now,
        "nbf": now,
        "exp": now + TTL_S,
    }
    header = {"alg": "PS256", "typ": "JWT", "x5t#S256": thumbprint}
    return jwt.encode(header, claims, RSAKey.import_key(key_pem), algorithms=["PS256"])
