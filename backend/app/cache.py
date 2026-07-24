"""A minimal in-memory TTL cache.

NHC/ATCF source files update on the order of minutes (advisories every
few hours, model guidance a few times a day), so a short-lived in-memory
cache is enough to keep the app responsive and polite to upstream servers
without needing Redis or a database.
"""
from __future__ import annotations

import time
from typing import Any, Awaitable, Callable, TypeVar

T = TypeVar("T")


class TTLCache:
    def __init__(self) -> None:
        self._store: dict[str, tuple[float, Any]] = {}

    def get(self, key: str) -> Any | None:
        entry = self._store.get(key)
        if entry is None:
            return None
        expires_at, value = entry
        if time.monotonic() > expires_at:
            self._store.pop(key, None)
            return None
        return value

    def set(self, key: str, value: Any, ttl_seconds: float) -> None:
        self._store[key] = (time.monotonic() + ttl_seconds, value)

    async def get_or_set(
        self, key: str, ttl_seconds: float, factory: Callable[[], Awaitable[T]]
    ) -> T:
        cached = self.get(key)
        if cached is not None:
            return cached
        value = await factory()
        self.set(key, value, ttl_seconds)
        return value


cache = TTLCache()
