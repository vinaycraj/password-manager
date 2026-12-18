"""
crypto_utils.py

Handles key derivation and AES encryption/decryption.
"""

import base64
import os
from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

PBKDF2_ITERATIONS = 480_000
SALT_SIZE_BYTES = 16


class CryptoManager:
    """Derives keys from a master password and encrypts/decrypts vault data."""

    @staticmethod
    def generate_salt() -> bytes:
        return os.urandom(SALT_SIZE_BYTES)

    @staticmethod
    def derive_key(master_password: str, salt: bytes) -> bytes:
        kdf = PBKDF2HMAC(
            algorithm=hashes.SHA256(),
            length=32,
            salt=salt,
            iterations=PBKDF2_ITERATIONS,
        )
        raw_key = kdf.derive(master_password.encode("utf-8"))
        return base64.urlsafe_b64encode(raw_key)

    @staticmethod
    def encrypt(data: bytes, key: bytes) -> bytes:
        f = Fernet(key)
        return f.encrypt(data)

    @staticmethod
    def decrypt(token: bytes, key: bytes) -> bytes:
        f = Fernet(key)
        try:
            return f.decrypt(token)
        except InvalidToken:
            raise ValueError("Incorrect master password or corrupted vault file.")