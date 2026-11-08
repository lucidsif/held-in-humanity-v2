#!/usr/bin/env python3
"""Side-by-side compare: crop the same y-range from mine + reference,
paste side by side (mine left, red separator, reference right) and save.

Usage: compare.py MINE_REF Y0 Y1 OUT [--w 1280]
Each input is "path" or "path:y0:y1" to override its own range (page
heights drift, so align by band start, not absolute y).
"""
import sys
from PIL import Image


def parse(spec, default_range):
    parts = spec.split(":")
    path = parts[0]
    y0, y1 = default_range
    if len(parts) == 3:
        y0, y1 = int(parts[1]), int(parts[2])
    im = Image.open(path).convert("RGB")
    y1 = min(y1, im.size[1])
    return im.crop((0, y0, im.size[0], y1))


def main():
    mine, y0, y1, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
    ref = sys.argv[5] if len(sys.argv) > 5 else None
    width = 1280
    args = [a for a in sys.argv[5:] if not a.startswith("--")]
    if "--w" in sys.argv:
        width = int(sys.argv[sys.argv.index("--w") + 1])
        args = [a for a in args if a != str(width) and a != "--w"]
    ref = args[0] if args else None
    m = parse(mine, (y0, y1))
    r = parse(ref, (y0, y1)) if ref else None
    h = max(m.size[1], r.size[1] if r else 0)
    w = max(m.size[0], r.size[0] if r else 0)
    canvas = Image.new("RGB", (w * 2 + 8, h), (200, 60, 60))
    canvas.paste(m, (0, 0))
    if r:
        canvas.paste(r, (w + 8, 0))
    scale = min(1.0, 1440 / canvas.size[0])
    if scale < 1:
        canvas = canvas.resize((int(canvas.size[0] * scale), int(canvas.size[1] * scale)))
    canvas.save(out)
    print(out, canvas.size)


if __name__ == "__main__":
    main()
