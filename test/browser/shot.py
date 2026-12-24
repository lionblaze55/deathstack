"""Takes screenshots of the main screens, in order, for looking at.

Not pass or fail: look at test/out/01_title.png to 07_rack.png. Walks title, creator, story,
game, a few moves on the dial, and the rack tab. Prints the player position and the last log
lines, then the page errors. Build first (python3 build.py), then run from the project root:

    python3 test/browser/shot.py
"""
import asyncio, sys, json
from common import *
from playwright.async_api import async_playwright

OUT = SP


async def main():
    """Walk from the title screen into a run on an iPhone 13, screenshotting each step."""
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(**p.devices['iPhone 13'])
        page = await ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)))
        await setup(page)
        await page.screenshot(path=OUT + '01_title.png')
        await page.click('[data-a="newRun"]')
        await page.wait_for_timeout(100)
        await page.screenshot(path=OUT + '02_creator.png')
        await page.click('[data-a="ncGo"]')
        await page.wait_for_timeout(100)
        await page.screenshot(path=OUT + '03_story.png')
        await page.click('[data-a="storySkip"]')
        await page.wait_for_timeout(600)
        await page.click('[data-a="walkSkip"]')
        await page.wait_for_timeout(200)
        await page.screenshot(path=OUT + '05_game.png')
        box = await page.locator('#helm').bounding_box()
        cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        # Tap the dial five times upward and five times to the right
        for i in range(5):
            await page.touchscreen.tap(cx + 0, cy - 60)
            await page.wait_for_timeout(330)
        for i in range(5):
            await page.touchscreen.tap(cx + 60, cy)
            await page.wait_for_timeout(330)
        await page.wait_for_timeout(300)
        await page.screenshot(path=OUT + '06_moved.png')
        info = await page.evaluate(
            "JSON.stringify({x:player().x,y:player().y,t:G.turns,log:G.log.slice(-3).map(l=>l.text)})"
        )
        print(info)
        await page.click('#tabs [data-a="tab:rack"]')
        await page.wait_for_timeout(100)
        await page.screenshot(path=OUT + '07_rack.png')
        print('errors', errs)
        await b.close()


asyncio.run(main())
