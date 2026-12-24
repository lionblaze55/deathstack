#!/usr/bin/env python3
"""Draws the app icon: the cyan robot from the game's own sprite painter, on a dark grid.

    pip install pillow playwright && playwright install chromium
    python3 build.py && python3 tools/make_icons.py

Writes the launcher icons (app/src/main/res/mipmap-*), the web app icons (src/icons) and the
website's icon (site/assets). Run it again only if the icon should change.
"""
import asyncio
import pathlib

from PIL import Image, ImageDraw
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
RES = ROOT / 'app' / 'src' / 'main' / 'res'
BACKGROUND, GRID, NEON = (10, 12, 20), (30, 52, 66), (39, 230, 255)
ROBOT = """paintRobot({ body: 'hum', eye: 'visor', c: '#27e6ff', mood: 'angry',
  rig: rigFrom(['carbine', 'leg_bail', 'leg_bail', 'hs_vent'].map(id => PART_DEFS[id])) })"""


async def paint():
    """The robot as a 16x16 grid of '#rrggbb' strings, None where it is see-through."""
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page()
        await page.goto('file://' + str(ROOT / 'dist' / 'index.html'))
        grid = await page.evaluate(ROBOT)
        await browser.close()
        return grid


def color(c):
    c = c.lstrip('#')
    if len(c) == 3:
        c = ''.join(ch * 2 for ch in c)
    return tuple(int(c[i : i + 2], 16) for i in (0, 2, 4)) + (255,)


def background(size):
    img = Image.new('RGBA', (size, size), BACKGROUND + (255,))
    d = ImageDraw.Draw(img)
    for i in range(0, size, max(1, size // 12)):
        d.line([(i, 0), (i, size)], fill=GRID, width=max(1, size // 216))
        d.line([(0, i), (size, i)], fill=GRID, width=max(1, size // 216))
    floor = int(size * 0.74)
    d.line([(int(size * 0.2), floor), (int(size * 0.8), floor)], fill=NEON, width=max(2, size // 108))
    return img


def foreground(grid, size, scale=0.5):
    """The robot standing on the floor line. A scale of 0.5 keeps it in Android's safe zone."""
    small = Image.new('RGBA', (16, 16), (0, 0, 0, 0))
    for y, row in enumerate(grid):
        for x, c in enumerate(row):
            if c and c.startswith('#'):
                small.putpixel((x, y), color(c))
    small = small.crop(small.getbbox())
    k = size * scale / max(small.size)
    robot = small.resize((round(small.width * k), round(small.height * k)), Image.NEAREST)
    img = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    img.alpha_composite(robot, ((size - robot.width) // 2, int(size * 0.74) - robot.height))
    return img


def whole(grid, size, scale=0.5):
    img = background(size)
    img.alpha_composite(foreground(grid, size, scale))
    return img


def main():
    grid = asyncio.run(paint())
    for name, density in {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}.items():
        folder = RES / f'mipmap-{name}'
        folder.mkdir(parents=True, exist_ok=True)
        background(int(108 * density)).save(folder / 'ic_launcher_background.png')
        foreground(grid, int(108 * density)).save(folder / 'ic_launcher_foreground.png')
        whole(grid, int(48 * density), 0.62).save(folder / 'ic_launcher.png')
    (ROOT / 'src' / 'icons').mkdir(exist_ok=True)
    for size in (192, 512):
        whole(grid, size).save(ROOT / 'src' / 'icons' / f'icon-{size}.png')
    assets = ROOT / 'site' / 'assets'
    assets.mkdir(parents=True, exist_ok=True)
    whole(grid, 192, 0.62).save(assets / 'icon.png')
    whole(grid, 64, 0.62).save(assets / 'favicon.png')


if __name__ == '__main__':
    main()
