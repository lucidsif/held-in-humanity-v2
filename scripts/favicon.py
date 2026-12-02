#!/usr/bin/env python3
"""Generate the site's favicons from the wordmark's brand colours.

Brand: navy #00193e background, cream #f9f6ef "H" (Roboto Bold, Helvetica-ish).
The logo is a horizontal wordmark at public/images/logo.png — unusable as a
32×32 favicon, so the icons are a simple monogram instead.

Outputs (all committed):
  public/favicon-32.png         32×32 (rel="icon", deliberately not in media-dimensions)
  public/apple-touch-icon.png    180×180 (apple-touch-icon)
  public/favicon.ico         32×32 (+16×16) — kills any bare /favicon.ico fetch
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

NAVY = (0x00, 0x19, 0x3E, 255)
CREAM = (0xF9, 0xF6, 0xEF, 255)
FONT_PATH = "/Library/Fonts/Roboto-Bold.ttf"

LOGO = Path("public/images/logo.png")
OUT_32 = Path("public/favicon-32.png")
OUT_180 = Path("public/apple-touch-icon.png")
OUT_ICO = Path("public/favicon.ico")


def draw_glyph(size: int) -> Image.Image:
    img = Image.new("RGBA", (size, size), NAVY)
    # 2-px corner radius on the inner art (the iOS icon gets none; Apple paints
    # the rounded corners itself).
    radius = max(4, size // 6)
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle([0, 0, size - 1, size - 1], radius=radius, fill=NAVY)
    font_px = int(size * 0.62)
    font = ImageFont.truetype(FONT_PATH, font_px)
    # Measure + centre the glyph optically.
    text = "H"
    box = draw.textbbox((0, 0), text, font=font)
    tw, th = box[2] - box[0], box[3] - box[1]
    x = (size - tw) / 2 - box[0]
    y = (size - th) / 2 - box[1] - size * 0.02
    draw.text((x, y), text, font=font, fill=CREAM)
    return img


def main() -> None:
    if not Path(LOGO).is_file():
        raise SystemExit(f"missing wordmark: {LOGO}")
    icon_32 = draw_glyph(32)
    icon_180 = draw_glyph(180)
    icon_32.save(OUT_32)
    icon_180.save(OUT_180)
    icon_180.save(OUT_ICO, format="ICO", sizes=[(32, 32), (16, 16)])
    for p in (OUT_32, OUT_180, OUT_ICO):
        print(f"wrote {p} ({p.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
