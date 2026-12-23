#!/usr/bin/env python3
"""Write simple PNG icons for the COMMAND PWA (no third-party deps)."""
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "web" / "public" / "icons"


def png(width: int, height: int, rgba_fn) -> bytes:
    raw = bytearray()
    for y in range(height):
        raw.append(0)
        for x in range(width):
            raw.extend(rgba_fn(x, y, width, height))
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")


def pixel(x, y, w, h):
    nx = (x + 0.5) / w
    ny = (y + 0.5) / h
    # rounded square background
    m = 0.06
    r = 0.18
    cx = min(max(nx, m + r), 1 - m - r)
    cy = min(max(ny, m + r), 1 - m - r)
    inside = (nx - cx) ** 2 + (ny - cy) ** 2 <= r ** 2 or (
        m <= nx <= 1 - m and m + r <= ny <= 1 - m - r
    ) or (m + r <= nx <= 1 - m - r and m <= ny <= 1 - m)
    if not inside:
        return (5, 5, 5, 0)
    # gold ring
    dx, dy = nx - 0.5, ny - 0.5
    d = (dx * dx + dy * dy) ** 0.5
    if 0.28 <= d <= 0.36:
        return (201, 168, 76, 255)
    # inner mark
    if abs(dx) < 0.07 and -0.16 <= dy <= 0.18:
        return (244, 242, 238, 255)
    if -0.02 <= dy <= 0.06 and abs(dx) < 0.16:
        return (244, 242, 238, 255)
    return (10, 10, 10, 255)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for size in (167, 180, 192, 512):
        (OUT / f"icon-{size}.png").write_bytes(png(size, size, pixel))
    (OUT / "apple-touch-icon.png").write_bytes(png(180, 180, pixel))
    (OUT / "apple-touch-icon-ipad.png").write_bytes(png(167, 167, pixel))


if __name__ == "__main__":
    main()
