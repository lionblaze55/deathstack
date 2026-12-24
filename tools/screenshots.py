#!/usr/bin/env python3
"""Takes the website's screenshots from the built game, at phone size.

    pip install pillow playwright && playwright install chromium
    python3 build.py && python3 tools/screenshots.py

Writes WebP files to site/assets/shots/, and the title screen's skyline to site/assets/skyline.webp
for the front page. card.webp, the one shown when the site is shared and in
the README, is four of them side by side. Each scene is set up through the game's own functions,
on a fixed seed.
"""
import asyncio
import io
import pathlib

from PIL import Image
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / 'site' / 'assets' / 'shots'
VIEW = {'width': 400, 'height': 800}

# Starts a run with the tutorial off and a decent set of parts, two robots nearby.
START = """(() => {
  CFG.hints = false;
  beginGame(Object.assign({}, NEW, { seed: 'NEON', chassis: 'bailiff', density: 'light' }));
  closeSheet(); clearScreen(); Training.active = false; Training.hide();
  const p = player();
  Object.assign(p.slots, { head: 2, torso: 4, arms: 3, legs: 3 });
  for (const id of ['gen_clerk', 'pl_steel', 'hs_sink', 'lg_shin', 'carbine', 'hd_visor']) p.parts.push(makePart(id, {}));
  p.parts[3].integ = 6;
  p.inv = ['pl_vault', 'beam', 'rivet', 'staple', 'wh_cart'].filter(id => PART_DEFS[id]).map(id => makePart(id, {}));
  p.scrap = 64;
  derive(p); p.energy = p.st.eCap; p.heat = 41;
  const spots = [];
  for (let y = p.y - 5; y <= p.y + 5; y++)
    for (let x = p.x - 5; x <= p.x + 5; x++)
      if (VIS[idx(x, y)] && isOpen(x, y) && cheb(x, y, p.x, p.y) >= 3) spots.push([x, y]);
  const put = (kind, i) => { const b = spawnBot(kind, ...spots[i % spots.length]); b.aware = 20; return b; };
  window.foe = put('bail2', 1);
  put('serv1', 7);
  computeFOV(); V.lock = foe.id; refreshNow();
})()"""

SCENES = [
    # name, script to run, how far to scroll the open sheet
    ('title', None, 0),
    ('creator', 'showCreator()', 0),
    ('game', START, 0),
    ('rig', 'openRack()', 190),
    ('robot', "closeSheet(); G.aim = 'legs'; openBot(foe)", 0),
    ('gut', "closeSheet(); foe.disabled = true; foe.rebootAt = G.clock + 8000; openGut(foe)", 0),
    ('bench', "closeSheet(); openBench()", 0),
    ('upgrade', """closeSheet(); (() => { const p = player(); G.bots = [p]; OCC.clear(); OCC.set(idx(p.x, p.y), p);
      moveBot(p, G.map.ux, G.map.uy); Game.ascend(); })()""", 0),
]  # fmt: skip


async def main():
    OUT.mkdir(parents=True, exist_ok=True)
    shots = {}
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport=VIEW, device_scale_factor=1.5, has_touch=True)
        page.on('pageerror', lambda e: print('page error:', e))
        await page.goto('file://' + str(ROOT / 'dist' / 'index.html'))
        await page.wait_for_timeout(400)
        for name, script, scroll in SCENES:
            if script:
                await page.evaluate(script + '; 0')
            await page.wait_for_timeout(300)
            if scroll:
                await page.evaluate(f"document.querySelector('.sheet-b').scrollTop = {scroll}")
            shots[name] = Image.open(io.BytesIO(await page.screenshot())).convert('RGB')
            shots[name].save(OUT / f'{name}.webp', quality=86, method=6)

        # The skyline alone, wide, for behind the website's title.
        wide = await browser.new_page(viewport={'width': 1600, 'height': 820})
        await wide.goto('file://' + str(ROOT / 'dist' / 'index.html'))
        await wide.wait_for_timeout(400)
        await wide.add_style_tag(content='.title-in { visibility: hidden !important; }')
        sky = Image.open(io.BytesIO(await wide.screenshot())).convert('RGB')
        sky.save(OUT.parent / 'skyline.webp', quality=80, method=6)
        await browser.close()

    card = Image.new('RGB', (1200, 630), (8, 6, 15))
    for i, name in enumerate(['title', 'game', 'rig', 'robot']):
        shot = shots[name].resize((275, 550))
        card.paste(shot, (20 + i * 295, 40))
    card.save(OUT / 'card.webp', quality=88, method=6)


if __name__ == '__main__':
    asyncio.run(main())
