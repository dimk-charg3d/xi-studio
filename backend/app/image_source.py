"""
image_source.py — безопасная загрузка изображений по URL для /api/art/from-url.

Защита от SSRF: только http(s), только публичные IP (any DNS-ответа не
внутренний), ручная обработка редиректов с повторной проверкой каждого hops,
ограничение размера/таймаута, MIME-allowlist и Pillow verify с лимитом
пикселей. Используем только urllib из стандартной библиотеки.
"""

from __future__ import annotations

import io
import ipaddress
import socket
import urllib.parse
import urllib.request
from dataclasses import dataclass
from typing import Any
from urllib.error import HTTPError, URLError

MAX_BYTES = 12 * 1024 * 1024
TIMEOUT = 10.0
MAX_REDIRECTS = 3
MAX_IMAGE_PIXELS = 40_000_000
ALLOWED_MIME = {
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
    "image/gif",
    "image/bmp",
    "image/tiff",
}
REDIRECT_CODES = {301, 302, 303, 307, 308}


class ImageSourceError(ValueError):
    """Отказ загрузки: нарушение политики или битые данные."""


@dataclass
class FetchedImage:
    data: bytes
    content_type: str
    url: str
    host: str
    source: str
    license: str
    width: int
    height: int


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


# ProxyHandler({}) отключает http_proxy/https_proxy: иначе запрос к проверенному
# хосту мог бы уйти через произвольный прокси и минунуть защиту по IP.
_opener = urllib.request.build_opener(_NoRedirect(), urllib.request.ProxyHandler({}))


def _is_public_ip(ip: Any) -> bool:
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return bool(
        ip.is_global
        and not ip.is_private
        and not ip.is_loopback
        and not ip.is_link_local
        and not ip.is_multicast
        and not ip.is_reserved
        and not ip.is_unspecified
    )


def _validate_url(url: str) -> tuple[str, int]:
    parts = urllib.parse.urlsplit(url)
    scheme = parts.scheme.lower()
    if scheme not in ("http", "https"):
        raise ImageSourceError("only http and https URLs are allowed")
    if parts.username or parts.password:
        raise ImageSourceError("URL credentials are not allowed")
    host = parts.hostname
    if not host:
        raise ImageSourceError("URL has no host")
    try:
        port = parts.port or (443 if scheme == "https" else 80)
    except ValueError as exc:
        raise ImageSourceError(f"invalid port: {exc}") from exc

    try:
        literal = ipaddress.ip_address(host.strip("[]"))
    except ValueError:
        literal = None

    if literal is not None:
        addresses = [literal]
    else:
        try:
            infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
        except (socket.gaierror, UnicodeError) as exc:
            raise ImageSourceError(f"cannot resolve host {host!r}: {exc}") from exc
        addresses = []
        for info in infos:
            try:
                addresses.append(ipaddress.ip_address(info[4][0]))
            except ValueError:
                continue
    if not addresses:
        raise ImageSourceError(f"no usable IP addresses for {host!r}")
    for ip in addresses:
        if not _is_public_ip(ip):
            raise ImageSourceError(
                f"SSRF protection: refusing {host!r} -> {ip} (non-public address)"
            )
    return host, port


def _source_info(host: str) -> tuple[str, str]:
    h = host.lower()
    if h.endswith("picsum.photos"):
        return (
            "Picsum Photos",
            "Images are sourced from Unsplash under the Unsplash License; "
            "free to use, attribution appreciated.",
        )
    if h.endswith("unsplash.com"):
        return (
            "Unsplash",
            "Unsplash License: free for commercial and noncommercial use; "
            "attribution appreciated.",
        )
    return (
        host,
        "License unknown — verify usage rights with the source before publishing.",
    )


def _verify_image(data: bytes, content_type: str) -> tuple[int, int]:
    mime = (content_type or "").split(";", 1)[0].strip().lower()
    if mime and mime not in ALLOWED_MIME:
        raise ImageSourceError(f"disallowed MIME type {mime!r}; expected an image")
    if not data:
        raise ImageSourceError("empty response body")
    try:
        from PIL import Image
    except ImportError as exc:  # pragma: no cover — Pillow обязателен в requirements
        raise ImageSourceError("Pillow is not installed") from exc

    old_limit = Image.MAX_IMAGE_PIXELS
    Image.MAX_IMAGE_PIXELS = MAX_IMAGE_PIXELS
    try:
        try:
            image = Image.open(io.BytesIO(data))
        except Exception as exc:
            raise ImageSourceError(f"not a readable image: {exc}") from exc
        width, height = image.size
        if width <= 0 or height <= 0 or width * height > MAX_IMAGE_PIXELS:
            raise ImageSourceError("image dimensions exceed the pixel limit")
        try:
            image.verify()
        except Exception as exc:
            raise ImageSourceError(f"image failed Pillow verification: {exc}") from exc
        finally:
            image.close()
    finally:
        Image.MAX_IMAGE_PIXELS = old_limit
    return width, height


def fetch_image(url: str) -> FetchedImage:
    """Скачать и проверить изображение. Бросает ImageSourceError при отказе."""
    if not isinstance(url, str) or not url.strip():
        raise ImageSourceError("url is required")
    current = url.strip()
    final_host = ""
    for hop in range(MAX_REDIRECTS + 1):
        host, _port = _validate_url(current)
        final_host = host
        req = urllib.request.Request(
            current,
            headers={"User-Agent": "XI-Studio/1.0", "Accept": "image/*"},
        )
        try:
            with _opener.open(req, timeout=TIMEOUT) as resp:
                content_type = resp.headers.get("Content-Type", "")
                length = resp.headers.get("Content-Length")
                if length:
                    try:
                        if int(length) > MAX_BYTES:
                            raise ImageSourceError("image exceeds 12 MB limit")
                    except ValueError:
                        pass
                chunks: list[bytes] = []
                total = 0
                while True:
                    chunk = resp.read(65536)
                    if not chunk:
                        break
                    total += len(chunk)
                    if total > MAX_BYTES:
                        raise ImageSourceError("image exceeds 12 MB limit")
                    chunks.append(chunk)
                data = b"".join(chunks)
        except HTTPError as exc:
            if exc.code in REDIRECT_CODES and hop < MAX_REDIRECTS:
                location = exc.headers.get("Location")
                if not location:
                    raise ImageSourceError("redirect without Location header") from exc
                current = urllib.parse.urljoin(current, location)
                continue
            raise ImageSourceError(f"HTTP {exc.code} while fetching image") from exc
        except URLError as exc:
            raise ImageSourceError(f"network error: {exc.reason}") from exc
        except (TimeoutError, socket.timeout) as exc:
            raise ImageSourceError(f"timeout fetching image: {exc}") from exc

        width, height = _verify_image(data, content_type)
        source, license_note = _source_info(final_host)
        return FetchedImage(
            data=data,
            content_type=content_type,
            url=current,
            host=final_host,
            source=source,
            license=license_note,
            width=width,
            height=height,
        )
    raise ImageSourceError(f"too many redirects (limit {MAX_REDIRECTS})")
