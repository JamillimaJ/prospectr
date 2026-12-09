"""Envelope encryption for sensitive fields (FR-SEC-008).

Every encrypted value carries its own data key. The data key encrypts the value
with AES-256-GCM, and a key-encryption key held by a key-management service
wraps the data key. Rotating the key-encryption key therefore never touches the
data: each record's small wrapped key is rewrapped, and nothing else changes.

Stored form, five dot-separated parts:

    pe1.<provider>.<wrapped data key>.<nonce>.<ciphertext>

`aad` binds a value to the record it belongs to (for example
"user.totp_secret:<user id>"), so a ciphertext copied onto another row fails to
decrypt.

Two providers exist. `local` keeps versioned keys in the environment and suits a
single host. `vault` uses HashiCorp Vault's transit engine: the key never leaves
Vault, and rotation is one API call.
"""

import base64
import os
from typing import Protocol

import httpx
from cryptography.exceptions import InvalidTag
from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.config.settings import get_settings
from app.shared import breaker

PREFIX = "pe1"
_WRAP_AAD = b"prospectr-data-key"


class CryptoError(Exception):
    """A value could not be encrypted or decrypted."""


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


class KeyProvider(Protocol):
    name: str

    async def wrap(self, data_key: bytes) -> str: ...

    async def unwrap(self, wrapped: str) -> bytes: ...

    def is_current(self, wrapped: str) -> bool: ...

    async def rewrap(self, wrapped: str) -> str: ...


class LocalKeyring:
    """Versioned key-encryption keys from KMS_LOCAL_KEYS ("1:<base64>,2:<base64>").

    The highest version wraps new data keys; older versions stay so existing
    values still open until the rotation job has rewrapped them. With nothing
    configured, version 1 is DATA_ENCRYPTION_KEY, which keeps an existing
    install working without a settings change.
    """

    name = "local"

    def __init__(self, keys: dict[int, bytes]) -> None:
        if not keys:
            raise CryptoError("No key-encryption key is configured")
        self.keys = keys
        self.current = max(keys)

    @classmethod
    def from_settings(cls) -> "LocalKeyring":
        settings = get_settings()
        keys: dict[int, bytes] = {}
        for item in filter(None, (part.strip() for part in settings.kms_local_keys.split(","))):
            version, _, encoded = item.partition(":")
            key = _unb64(encoded)
            if len(key) != 32:
                raise CryptoError(f"KMS_LOCAL_KEYS version {version} must be 32 bytes")
            keys[int(version)] = key
        if not keys:
            keys[1] = _unb64(settings.data_encryption_key)
        return cls(keys)

    async def wrap(self, data_key: bytes) -> str:
        nonce = os.urandom(12)
        sealed = AESGCM(self.keys[self.current]).encrypt(nonce, data_key, _WRAP_AAD)
        return f"v{self.current}:{_b64(nonce + sealed)}"

    async def unwrap(self, wrapped: str) -> bytes:
        version, _, blob = wrapped.partition(":")
        key = self.keys.get(int(version.removeprefix("v")))
        if key is None:
            raise CryptoError(f"Key-encryption key {version} is no longer available")
        raw = _unb64(blob)
        try:
            return AESGCM(key).decrypt(raw[:12], raw[12:], _WRAP_AAD)
        except InvalidTag as exc:
            raise CryptoError("The wrapped data key failed authentication") from exc

    def is_current(self, wrapped: str) -> bool:
        return wrapped.startswith(f"v{self.current}:")

    async def rewrap(self, wrapped: str) -> str:
        return await self.wrap(await self.unwrap(wrapped))


class VaultTransit:
    """HashiCorp Vault transit engine. The key-encryption key never leaves Vault."""

    name = "vault"

    def __init__(self, addr: str, token: str, key: str) -> None:
        self.addr, self.token, self.key = addr.rstrip("/"), token, key
        self.latest: int | None = None

    @classmethod
    def from_settings(cls) -> "VaultTransit":
        settings = get_settings()
        if not settings.vault_addr or not settings.vault_token:
            raise CryptoError("KMS_PROVIDER=vault needs VAULT_ADDR and VAULT_TOKEN")
        return cls(settings.vault_addr, settings.vault_token, settings.vault_transit_key)

    async def _call(self, method: str, path: str, body: dict[str, object] | None = None) -> dict[str, object]:
        async with breaker.guard("kms:vault"):
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.request(
                    method, f"{self.addr}/v1/{path}", json=body, headers={"X-Vault-Token": self.token}
                )
            if response.status_code >= 500:
                raise httpx.HTTPStatusError("Vault is failing", request=response.request, response=response)
        if response.status_code >= 400:
            raise CryptoError(f"Vault refused {path}: HTTP {response.status_code}")
        data: dict[str, object] = response.json().get("data", {}) if response.content else {}
        return data

    async def ensure_key(self) -> None:
        """Enable the transit engine and create the key if either is missing. Idempotent."""
        async with httpx.AsyncClient(timeout=5.0) as client:
            headers = {"X-Vault-Token": self.token}
            mounts = await client.get(f"{self.addr}/v1/sys/mounts", headers=headers)
            if "transit/" not in mounts.json().get("data", mounts.json()):
                await client.post(
                    f"{self.addr}/v1/sys/mounts/transit", json={"type": "transit"}, headers=headers
                )
            await client.post(
                f"{self.addr}/v1/transit/keys/{self.key}", json={"type": "aes256-gcm96"}, headers=headers
            )

    async def latest_version(self) -> int:
        data = await self._call("GET", f"transit/keys/{self.key}")
        self.latest = int(data["latest_version"])  # type: ignore[call-overload]
        return self.latest

    async def rotate(self) -> int:
        await self._call("POST", f"transit/keys/{self.key}/rotate", {})
        return await self.latest_version()

    async def wrap(self, data_key: bytes) -> str:
        data = await self._call(
            "POST", f"transit/encrypt/{self.key}", {"plaintext": base64.b64encode(data_key).decode()}
        )
        return str(data["ciphertext"])

    async def unwrap(self, wrapped: str) -> bytes:
        data = await self._call("POST", f"transit/decrypt/{self.key}", {"ciphertext": wrapped})
        return base64.b64decode(str(data["plaintext"]))

    def is_current(self, wrapped: str) -> bool:
        # Vault ciphertext reads "vault:v<version>:<blob>".
        return self.latest is not None and wrapped.startswith(f"vault:v{self.latest}:")

    async def rewrap(self, wrapped: str) -> str:
        data = await self._call("POST", f"transit/rewrap/{self.key}", {"ciphertext": wrapped})
        return str(data["ciphertext"])


_providers: dict[str, KeyProvider] = {}


def provider(name: str | None = None) -> KeyProvider:
    name = name or get_settings().kms_provider
    if name not in _providers:
        if name == "local":
            _providers[name] = LocalKeyring.from_settings()
        elif name == "vault":
            _providers[name] = VaultTransit.from_settings()
        else:
            raise CryptoError(f"Unknown KMS provider {name!r}")
    return _providers[name]


def use_provider(instance: KeyProvider) -> None:
    """Install a provider instance. Tests use this to point at a throwaway key."""
    _providers[instance.name] = instance


def is_envelope(value: str) -> bool:
    return value.startswith(PREFIX + ".")


async def encrypt(plaintext: str, aad: str) -> str:
    kms = provider()
    data_key = AESGCM.generate_key(bit_length=256)
    nonce = os.urandom(12)
    sealed = AESGCM(data_key).encrypt(nonce, plaintext.encode(), aad.encode())
    wrapped = await kms.wrap(data_key)
    return ".".join((PREFIX, kms.name, _b64(wrapped.encode()), _b64(nonce), _b64(sealed)))


async def decrypt(value: str, aad: str) -> str:
    if not is_envelope(value):
        # Written before envelope encryption existed: one Fernet key for every record.
        try:
            return Fernet(get_settings().data_encryption_key.encode()).decrypt(value.encode()).decode()
        except (InvalidToken, ValueError) as exc:
            raise CryptoError("The value could not be decrypted") from exc
    try:
        _, name, wrapped, nonce, sealed = value.split(".")
    except ValueError as exc:
        raise CryptoError("The value is not in the envelope format") from exc
    data_key = await provider(name).unwrap(_unb64(wrapped).decode())
    try:
        return AESGCM(data_key).decrypt(_unb64(nonce), _unb64(sealed), aad.encode()).decode()
    except InvalidTag as exc:
        raise CryptoError("The value failed authentication, or belongs to another record") from exc


async def needs_rewrap(value: str) -> bool:
    """True when a value is not protected by the current key of the active provider."""
    if not is_envelope(value):
        return True
    _, name, wrapped, _, _ = value.split(".")
    kms = provider()
    if name != kms.name:
        return True
    if isinstance(kms, VaultTransit) and kms.latest is None:
        await kms.latest_version()
    return not kms.is_current(_unb64(wrapped).decode())


async def rewrap(value: str, aad: str) -> str:
    """Bring a value under the current key. The data itself is only re-encrypted
    when it predates envelopes or moves between providers."""
    kms = provider()
    if is_envelope(value):
        prefix, name, wrapped, nonce, sealed = value.split(".")
        if name == kms.name:
            fresh = await kms.rewrap(_unb64(wrapped).decode())
            return ".".join((prefix, name, _b64(fresh.encode()), nonce, sealed))
    return await encrypt(await decrypt(value, aad), aad)
