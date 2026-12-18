"""Encryption of the tracked players' data (history, profile).

The site and the store branch are public, so when the PLAYER_KEY secret is set, each player
file is encrypted with AES-256-GCM under a key derived from that passphrase (PBKDF2-SHA256),
and named by an opaque id instead of the in-game tag. The app asks for the same passphrase
once per device and decrypts in the browser (WebCrypto, same parameters).
Without PLAYER_KEY nothing changes: files stay readable, named by tag.
"""
import base64
import hashlib
import os

ITERATIONS = 250_000


def key():
    return os.environ.get("PLAYER_KEY") or ""


def enabled():
    return bool(key())


def file_id(tag):
    """Opaque file name for a tag: stable for a given passphrase, says nothing without it."""
    if not enabled():
        return tag
    return hashlib.sha256(f"brawl-coach|{key()}|{tag}".encode()).hexdigest()[:16]


def _derive(salt):
    return hashlib.pbkdf2_hmac("sha256", key().encode(), salt, ITERATIONS, dklen=32)


def is_sealed(obj):
    return isinstance(obj, dict) and obj.get("enc") == "aes-256-gcm"


def seal(data, dumps):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    salt, iv = os.urandom(16), os.urandom(12)
    ct = AESGCM(_derive(salt)).encrypt(iv, dumps(data).encode(), None)  # ciphertext || tag, as WebCrypto expects
    b64 = lambda b: base64.b64encode(b).decode()  # noqa: E731
    return {"enc": "aes-256-gcm", "kdf": "pbkdf2-sha256", "iter": ITERATIONS, "salt": b64(salt), "iv": b64(iv), "ct": b64(ct)}


def open_sealed(obj, loads):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    salt, iv, ct = (base64.b64decode(obj[k]) for k in ("salt", "iv", "ct"))
    dk = hashlib.pbkdf2_hmac("sha256", key().encode(), salt, obj.get("iter", ITERATIONS), dklen=32)
    return loads(AESGCM(dk).decrypt(iv, ct, None).decode())
