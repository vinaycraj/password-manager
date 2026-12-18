"""
credentials.py

Defines the Credential class: a single saved login entry.
"""

from datetime import datetime, timezone


class Credential:
    """Represents one saved set of login details."""

    def __init__(self, site: str, username: str, password: str,
                 notes: str = "", created_at: str = None, updated_at: str = None):
        self.site = site
        self.username = username
        self.password = password
        self.notes = notes
        self.created_at = created_at or self._now()
        self.updated_at = updated_at or self.created_at

    @staticmethod
    def _now() -> str:
        return datetime.now(timezone.utc).isoformat(timespec="seconds")

    def touch(self):
        """Update the 'updated_at' timestamp."""
        self.updated_at = self._now()

    def to_dict(self) -> dict:
        """Convert to a plain dict for JSON serialization."""
        return {
            "site": self.site,
            "username": self.username,
            "password": self.password,
            "notes": self.notes,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }

    @classmethod
    def from_dict(cls, data: dict) -> "Credential":
        """Build a Credential from a dict."""
        return cls(
            site=data["site"],
            username=data["username"],
            password=data["password"],
            notes=data.get("notes", ""),
            created_at=data.get("created_at"),
            updated_at=data.get("updated_at"),
        )

    def __repr__(self):
        return f"Credential(site={self.site!r}, username={self.username!r})"