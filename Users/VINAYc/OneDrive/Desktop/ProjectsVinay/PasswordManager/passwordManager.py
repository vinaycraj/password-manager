"""
password_manager.py

Core PasswordManager class: manages encrypted local JSON storage.
"""

import json
import os
import secrets
import string
from typing import Dict, List, Optional

from credentials import Credential
from cryptoUtils import CryptoManager


class VaultLockedError(Exception):
    """Raised when an operation is attempted before unlocking the vault."""


class PasswordManager:
    def __init__(self, data_dir: str = "vault_data"):
        self.data_dir = data_dir
        self.salt_path = os.path.join(data_dir, "salt.bin")
        self.vault_path = os.path.join(data_dir, "vault.enc")

        self._key: Optional[bytes] = None
        self._credentials: Dict[str, Credential] = {}
        self._unlocked = False

        os.makedirs(self.data_dir, exist_ok=True)

    def vault_exists(self) -> bool:
        return os.path.exists(self.vault_path) and os.path.exists(self.salt_path)

    def create_vault(self, master_password: str) -> None:
        if self.vault_exists():
            raise FileExistsError("A vault already exists in this location.")
        salt = CryptoManager.generate_salt()
        with open(self.salt_path, "wb") as f:
            f.write(salt)

        self._key = CryptoManager.derive_key(master_password, salt)
        self._credentials = {}
        self._unlocked = True
        self._save()

    def unlock(self, master_password: str) -> None:
        if not self.vault_exists():
            raise FileNotFoundError("No vault found. Create one first.")

        with open(self.salt_path, "rb") as f:
            salt = f.read()
        key = CryptoManager.derive_key(master_password, salt)

        with open(self.vault_path, "rb") as f:
            token = f.read()

        plaintext = CryptoManager.decrypt(token, key)
        raw = json.loads(plaintext.decode("utf-8"))

        self._key = key
        self._credentials = {
            entry["site"].lower(): Credential.from_dict(entry) for entry in raw
        }
        self._unlocked = True

    def lock(self) -> None:
        self._key = None
        self._credentials = {}
        self._unlocked = False

    @property
    def is_unlocked(self) -> bool:
        return self._unlocked

    def _require_unlocked(self):
        if not self._unlocked or self._key is None:
            raise VaultLockedError("Vault is locked. Unlock it with the master password first.")

    def _save(self) -> None:
        self._require_unlocked()
        payload = json.dumps(
            [cred.to_dict() for cred in self._credentials.values()],
            indent=2,
        ).encode("utf-8")
        token = CryptoManager.encrypt(payload, self._key)

        tmp_path = self.vault_path + ".tmp"
        with open(tmp_path, "wb") as f:
            f.write(token)
        os.replace(tmp_path, self.vault_path)

    def add_credential(self, site: str, username: str, password: str, notes: str = "") -> None:
        self._require_unlocked()
        key = site.lower()
        if key in self._credentials:
            raise ValueError(f"An entry for '{site}' already exists. Use update instead.")
        self._credentials[key] = Credential(site, username, password, notes)
        self._save()

    def get_credential(self, site: str) -> Optional[Credential]:
        self._require_unlocked()
        return self._credentials.get(site.lower())

    def list_credentials(self) -> List[Credential]:
        self._require_unlocked()
        return sorted(self._credentials.values(), key=lambda c: c.site.lower())

    def update_credential(self, site: str, username: str = None,
                           password: str = None, notes: str = None) -> None:
        self._require_unlocked()
        key = site.lower()
        cred = self._credentials.get(key)
        if cred is None:
            raise KeyError(f"No entry found for '{site}'.")

        if username is not None:
            cred.username = username
        if password is not None:
            cred.password = password
        if notes is not None:
            cred.notes = notes
        cred.touch()
        self._save()

    def delete_credential(self, site: str) -> None:
        self._require_unlocked()
        key = site.lower()
        if key not in self._credentials:
            raise KeyError(f"No entry found for '{site}'.")
        del self._credentials[key]
        self._save()

    def search(self, query: str) -> List[Credential]:
        self._require_unlocked()
        query = query.lower()
        return [c for c in self.list_credentials() if query in c.site.lower()]

    @staticmethod
    def generate_password(length: int = 16, use_symbols: bool = True) -> str:
        if length < 4:
            raise ValueError("Password length should be at least 4 characters.")
        alphabet = string.ascii_letters + string.digits
        if use_symbols:
            alphabet += "!@#$%^&*()-_=+"
        return "".join(secrets.choice(alphabet) for _ in range(length))