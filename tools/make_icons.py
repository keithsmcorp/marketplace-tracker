"""Draws the app icons (a white map pin on blue) as PNG files. Plain Python, no extra packages.

Run from the repo folder:   py tools\\make_icons.py
"""
import os
import struct
import zlib

BLUE = (31, 95, 139)
WHITE = (255, 255, 255)
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def inside_pin(x, y):
    """Is the point (x, y), each 0..1, on the white pin?"""
    cx, cy, r = 0.5, 0.40, 0.21
    in_circle = (x - cx) ** 2 + (y - cy) ** 2 <= r * r
    # Triangle pointing down from the circle to the tip.
    top, tip, half = 0.46, 0.84, 0.185
    in_triangle = False
    if top <= y <= tip:
        w = half * (tip - y) / (tip - top)
        in_triangle = abs(x - cx) <= w
    in_hole = (x - cx) ** 2 + (y - cy) ** 2 <= 0.085 ** 2
    return (in_circle or in_triangle) and not in_hole


def inside_rounded_square(x, y, radius):
    rx = min(x, 1 - x)
    ry = min(y, 1 - y)
    if rx >= radius or ry >= radius:
        return True
    return (radius - rx) ** 2 + (radius - ry) ** 2 <= radius * radius


def draw(size, rounded):
    """Returns rows of RGBA pixels. 4x4 samples per pixel for smooth edges."""
    n = 4
    rows = []
    for py in range(size):
        row = bytearray()
        for px in range(size):
            bg = pin = 0
            for sy in range(n):
                for sx in range(n):
                    x = (px + (sx + 0.5) / n) / size
                    y = (py + (sy + 0.5) / n) / size
                    if not rounded or inside_rounded_square(x, y, 0.2):
                        bg += 1
                        if inside_pin(x, y):
                            pin += 1
            total = n * n
            alpha = bg / total
            if bg == 0:
                row += bytes((0, 0, 0, 0))
                continue
            t = pin / bg  # share of white within the shape
            color = [round(BLUE[i] * (1 - t) + WHITE[i] * t) for i in range(3)]
            row += bytes(color + [round(alpha * 255)])
        rows.append(bytes(row))
    return rows


def write_png(path, size, rounded):
    rows = draw(size, rounded)
    raw = b"".join(b"\x00" + r for r in rows)

    def chunk(kind, data):
        c = struct.pack(">I", len(data)) + kind + data
        return c + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)
    print("wrote", os.path.relpath(path, ROOT))


if __name__ == "__main__":
    for s in (16, 48, 128):
        write_png(os.path.join(ROOT, "extension", "icons", f"icon-{s}.png"), s, rounded=True)
    # Phone app icons fill the whole square (Android crops them to its own shape).
    for s in (192, 512):
        write_png(os.path.join(ROOT, "web", "icons", f"icon-{s}.png"), s, rounded=False)
