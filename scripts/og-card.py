#!/usr/bin/env python3
"""Generate public/og-card.png — 1200x630 share-card image.

Uses the square hero photo (public/media/rainbow-hands-with-fingers-homepage.png)
cover-cropped to a 1200x630 landscape, with a translucent navy band at the bottom
carrying the brand name + tagline. Both strings are the site's public settings —
edit them below if the site's brand changes; they are NOT read from the database
(this is a one-off build script, not a runtime path).

Brand font: Open Sans 700 (OFL, public/fonts/open-sans-latin-700-normal.woff2),
converted to a temp TTF for Pillow.

Run: python3 scripts/og-card.py
"""
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

HERO = "public/media/rainbow-hands-with-fingers-homepage.png"
OUT = "public/og-card.png"
W, H = 1200, 630
NAVY = (0x00, 0x19, 0x3e, 224)  # brand navy at ~88% opacity
MINT = (0xde, 0xfc, 0x9c, 255)
WHITE = (0xff, 0xff, 0xff, 255)

# Public site settings (brand name + tagline as of this card's generation).
SITE_NAME = "Held in Humanity"
SITE_TAGLINE = "Neuro-affirming support and co-advocacy"

FONT_WOFF2 = "public/fonts/open-sans-latin-700-normal.woff2"
FONT_TTF = "/tmp/open-sans-bold.ttf"

def ensure_font_ttf():
    """Convert the repo's OFL WOFF2 to a temp TTF (fontTools), then use it."""
    if os.path.exists(FONT_TTF):
        return FONT_TTF
    sys.path.insert(0, os.path.dirname(__file__))
    import brotli  # noqa: F401  (used implicitly by fontTools woff2 loader)
    from fontTools.ttLib import TTFont

    font = TTFont(FONT_WOFF2)
    font.flavor = None
    font.save(FONT_TTF)
    return FONT_TTF

def main():
    font_path = ensure_font_ttf()

    img = Image.open(HERO).convert("RGB")
    scale = W / img.width
    img = img.resize((W, int(img.height * scale)), Image.LANCZOS)
    crop_y = int(img.height * 0.04)
    img = img.crop((0, crop_y, W, crop_y + H))

    # darken the bottom for a legible band (no full-card vignette)
    overlay = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    band_h = 210
    draw_overlay = ImageDraw.Draw(overlay)
    for y in range(H - band_h, H):
        t = (y - (H - band_h)) / band_h
        draw_overlay.line([(0, y), (W, y)], fill=(0x00, 0x19, 0x3e, int(10 + 90 * t)), width=1)
    img_rgba = img.convert("RGBA")
    img_rgba = Image.alpha_composite(img_rgba, overlay)

    band = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(band).rectangle([0, H - 168, W, H], fill=NAVY)
    img_rgba = Image.alpha_composite(img_rgba, band)

    draw = ImageDraw.Draw(img_rgba)
    font_name = ImageFont.truetype(font_path, 58)
    font_tag = ImageFont.truetype(font_path, 25)
    pad_x = 64
    draw.text((pad_x, H - 132), SITE_NAME, font=font_name, fill=WHITE)
    draw.text((pad_x, H - 66), SITE_TAGLINE, font=font_tag, fill=MINT)

    img_rgba.convert("RGB").save(OUT, "PNG", optimize=True)
    print("wrote", OUT, Image.open(OUT).size)

if __name__ == "__main__":
    main()
