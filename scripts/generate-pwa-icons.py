"""Builds the PWA icons from existing menu art (no new art is generated).

Background: a square crop of public/assets/menu/arica-coast.webp around the sunset.
Figure: the bust of public/assets/menu/tilin-3d.webp (transparent cutout).
Writes public/icons/icon-192.png, icon-512.png and icon-maskable-512.png (narrower figure, for
the circular crop), and apple-touch-icon.png (180 px).
Usage: python scripts/generate-pwa-icons.py
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
MENU = ROOT / 'public' / 'assets' / 'menu'
OUT = ROOT / 'public' / 'icons'
OUT.mkdir(parents=True, exist_ok=True)

coast = Image.open(MENU / 'arica-coast.webp').convert('RGB')
fighter = Image.open(MENU / 'tilin-3d.webp').convert('RGBA')


def square_background(size: int) -> Image.Image:
    h = coast.height
    left = int(coast.width * 0.42) - h // 2
    left = max(0, min(coast.width - h, left))
    return coast.crop((left, 0, left + h, h)).resize((size, size), Image.LANCZOS)


def bust() -> Image.Image:
    box = fighter.getbbox() or (0, 0, fighter.width, fighter.height)
    x0, y0, x1, y1 = box
    w = x1 - x0
    # Head and shoulders.
    return fighter.crop((x0, y0, x1, y0 + int(w * 0.7)))


def icon(size: int, safe: float) -> Image.Image:
    base = square_background(size).convert('RGBA')
    figure = bust()
    # The bust stands on the bottom edge; `safe` limits its width (maskable icons are cut to a circle).
    scale = size * safe / figure.width
    figure = figure.resize((int(figure.width * scale), int(figure.height * scale)), Image.LANCZOS)
    x = (size - figure.width) // 2
    base.alpha_composite(figure, (x, max(0, size - figure.height)))
    return base.convert('RGB')


icon(192, 0.92).save(OUT / 'icon-192.png', optimize=True)
icon(512, 0.92).save(OUT / 'icon-512.png', optimize=True)
icon(512, 0.72).save(OUT / 'icon-maskable-512.png', optimize=True)
icon(180, 0.92).save(OUT / 'apple-touch-icon.png', optimize=True)
print('Icons written to', OUT)
