"""Upload scanning (FR-WEB-033).

A file from a stranger is checked in layers before anything is stored:

1. Type by content, not by name: the leading bytes must match one of a short
   allow-list, and the file's extension must agree with what the bytes say.
2. Active content: macro-enabled Office files and PDFs that carry scripts or
   launch actions are refused.
3. Known-malware signatures: the EICAR test file here, and a full antivirus
   pass through ClamAV when CLAMAV_HOST is set. If ClamAV is configured and
   cannot be reached the upload is refused, never waved through.
"""

import asyncio
import io
import struct
import zipfile
from dataclasses import dataclass, field

from app.config.settings import get_settings

EICAR = rb"X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*"

EXTENSIONS: dict[str, tuple[str, ...]] = {
    "application/pdf": (".pdf",),
    "image/png": (".png",),
    "image/jpeg": (".jpg", ".jpeg"),
    "image/webp": (".webp",),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": (".docx",),
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": (".xlsx",),
    "text/plain": (".txt",),
}
# /OpenAction alone is ordinary (it sets the opening page), so it is not on this list.
_PDF_ACTIVE = (b"/JavaScript", b"/JS ", b"/JS(", b"/JS<", b"/Launch")


@dataclass
class ScanResult:
    clean: bool
    content_type: str = ""
    detail: str = ""
    scanners: list[str] = field(default_factory=list)


def _office_type(data: bytes) -> tuple[str | None, str]:
    """Identify a .docx or .xlsx by its parts, and refuse macros and oversized archives."""
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            names = archive.namelist()
            if sum(info.file_size for info in archive.infolist()) > 200 * 1024 * 1024:
                return None, "The file expands to an unreasonable size"
    except zipfile.BadZipFile:
        return None, "The file is damaged"
    if "[Content_Types].xml" not in names:
        return None, "Zip archives are not accepted"
    if any(name.lower().endswith("vbaproject.bin") for name in names):
        return None, "Files with macros are not accepted"
    if any(name.startswith("word/") for name in names):
        return "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ""
    if any(name.startswith("xl/") for name in names):
        return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", ""
    return None, "Only Word and Excel documents are accepted"


def sniff(data: bytes) -> tuple[str | None, str]:
    """Return (content type, reason it was refused)."""
    if data.startswith(b"%PDF-"):
        if any(marker in data for marker in _PDF_ACTIVE):
            return None, "PDFs that contain scripts or automatic actions are not accepted"
        return "application/pdf", ""
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", ""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", ""
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp", ""
    if data.startswith(b"PK\x03\x04"):
        return _office_type(data)
    if b"\x00" not in data:
        try:
            data.decode("utf-8")
        except UnicodeDecodeError:
            return None, "This file type is not accepted"
        return "text/plain", ""
    return None, "This file type is not accepted"


async def clamav(data: bytes, host: str, port: int) -> tuple[bool, str]:
    """Stream the bytes to clamd (INSTREAM). Returns (clean, clamd's verdict)."""
    async with asyncio.timeout(30):
        reader, writer = await asyncio.open_connection(host, port)
        try:
            writer.write(b"zINSTREAM\0")
            for start in range(0, len(data), 65536):
                chunk = data[start : start + 65536]
                writer.write(struct.pack("!I", len(chunk)) + chunk)
            writer.write(struct.pack("!I", 0))
            await writer.drain()
            verdict = (await reader.read(4096)).decode("utf-8", "replace").strip("\0\n ")
        finally:
            writer.close()
    return verdict.endswith("OK"), verdict


async def scan(name: str, data: bytes) -> ScanResult:
    settings = get_settings()
    result = ScanResult(clean=False, scanners=["content-type", "active-content", "eicar"])
    if not data:
        result.detail = "The file is empty"
        return result
    content_type, reason = sniff(data)
    if content_type is None:
        result.detail = reason
        return result
    result.content_type = content_type
    if not name.lower().endswith(EXTENSIONS[content_type]):
        result.detail = "The file's name does not match its contents"
        return result
    if EICAR in data:
        result.detail = "The file matched a malware signature"
        return result
    if settings.clamav_host:
        result.scanners.append("clamav")
        try:
            clean, verdict = await clamav(data, settings.clamav_host, settings.clamav_port)
        except (OSError, TimeoutError):
            result.detail = "The file could not be scanned. Please try again shortly."
            return result
        if not clean:
            result.detail = f"The antivirus scan refused the file ({verdict})"
            return result
    result.clean = True
    return result
