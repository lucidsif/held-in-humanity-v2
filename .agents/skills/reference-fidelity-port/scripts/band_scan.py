#!/usr/bin/env python3
"""Band scan: find full-width section boundaries in a 1:1 screenshot.

Usage: band_scan.py IMAGE [X]
Prints (y_start, colour) runs at column X (default 40) that are > 80px tall.
Use on both the reference and the built page, then align section by section.
"""
import sys
from PIL import Image

PALETTE = {
    "navy": (0, 25, 62),      # #00193e
    "cream": (249, 246, 239), # #f9f6ef
    "white": (255, 255, 255),
}


def classify(p):
    best, bd = "other", 10**9
    for name, c in PALETTE.items():
        d = sum((a - b) ** 2 for a, b in zip(p, c)) ** 0.5
        if d < bd:
            bd, best = d, name
    return best if bd < 30 else "other"


def main():
    im = Image.open(sys.argv[1]).convert("RGB")
    x = int(sys.argv[2]) if len(sys.argv) > 2 else 40
    out, cur = [], None
    for y in range(im.size[1]):
        c = classify(im.getpixel((x, y)))
        if c != cur:
            if cur is not None and y - out[-1][0] > 80:
                out.append((out[-1][0], cur))
            out.append((y, c))
            cur = c
    out.append((im.size[1] - 1, cur))
    print(im.size, "x=", x)
    for start, name in out:
        print(f"{start:6d}  {name}")


if __name__ == "__main__":
    main()
