#!/usr/bin/env python3
"""Generates the iOS home-screen icon from the favicon's motif.

Run: python3 scripts/og-images.py

The brand lives in the SVG favicon: a crimson rounded square with four paper
bars, the shape of an equalizer. The 180x180 touch icon is drawn here from the
same measurements rather than by hand, so a palette change is one edit. The
colours mirror the tokens in apps/web/src/index.css.

The share card is not drawn here: `apps/web/public/og-default-v2.jpeg` is a
designed 1200x630 asset, so this script deliberately leaves it alone.
"""

from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).resolve().parent.parent / "apps" / "web" / "public"

PAPER = "#F7F5F2"
ACCENT = "#9E1B32"

# The equalizer bars, straight out of favicon.svg: (x, y, height) at 48px.
BARS_48 = [(12, 21, 12), (18.4, 15, 21), (24.8, 25, 9), (31.2, 19, 16)]


def draw_bars(draw: ImageDraw.ImageDraw, x: float, y: float, size: float) -> None:
    """Draws the favicon's four bars scaled into a `size` square at (x, y)."""
    scale = size / 48
    bar_width = 3.4 * scale
    radius = bar_width / 2 - 0.5
    for bar_x, bar_y, height in BARS_48:
        left = x + bar_x * scale
        top = y + bar_y * scale
        right = left + bar_width
        bottom = top + height * scale
        draw.rounded_rectangle([left, top, right, bottom], radius=radius, fill=PAPER)


def touch_icon() -> None:
    """180x180 — iOS clips the corners itself, so it wants no transparency."""
    size = 180
    image = Image.new("RGB", (size, size), ACCENT)
    draw = ImageDraw.Draw(image)
    draw_bars(draw, 0, 0, size)
    image.save(OUT / "apple-touch-icon.png", "PNG", optimize=True)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    touch_icon()
    print(f"wrote apple-touch-icon.png ({(OUT / 'apple-touch-icon.png').stat().st_size} bytes)")
