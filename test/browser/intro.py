"""Checks the walkthrough pages and the hands-on training.

Scenarios: stepping through the story and the ten walkthrough pages (checking for overflow,
a demo, and going back); each training step in game (moves, an enemy appearing, firing,
looking, picking up and storing a part, opening the rig and bench, using the lift); training
resuming after a reload; replaying and skipping it from settings; a second run having no
walkthrough; and overflow on a small phone, a landscape phone and a desktop window.

Prints what it saw, then `errors [...]` for page errors (printed twice, the second time after
the extra screen sizes). Build first (python3 build.py), then run from the project root:

    python3 test/browser/intro.py

Screenshots go to test/out/ (w_*.png).
"""
import asyncio, sys
from common import *
from playwright.async_api import async_playwright


async def main():
    """Run the walkthrough and training on an iPhone 13, then check other screen sizes."""
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(**p.devices['iPhone 13'])
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await setup(pg)
        ev = pg.evaluate
        await pg.click('[data-a="newRun"]')
        await pg.click('[data-a="ncGo"]')
        # Scenario: story pages, then the walkthrough pages
        for i in range(3):
            await pg.click('[data-a="storyNext:%d"]' % i)
            await pg.wait_for_timeout(30)
        print('after story walk screen', await pg.locator('.walk').count())
        for i in range(11):
            await pg.wait_for_timeout(60)
            await pg.screenshot(path=SP + f'w_{i}.png')
            over = await ev(
                "(()=>{const s=document.getElementById('screen');return [s.scrollHeight>s.clientHeight, document.documentElement.scrollWidth>innerWidth]})()"
            )
            print('page', i, 'scrolls/overflow', over, await pg.inner_text('.walk-h'))
            if i == 1:
                await pg.click('[data-a="walkDemo:6"]')
                await pg.wait_for_timeout(40)
                print('demo', await pg.inner_text('.walk-cap'))
            if i == 2:
                await pg.click('[data-a="walkBack"]')
                print('back', await pg.inner_text('.walk-h'))
                await pg.click('[data-a="walkNext"]')
            await pg.click('[data-a="walkNext"]')
        await pg.wait_for_timeout(300)
        print(
            'in game',
            await ev(
                "[!!G,!!SHEET,document.getElementById('screen').hidden,Training.active,document.getElementById('train').textContent]"
            ),
        )
        await pg.screenshot(path=SP + 'w_t1.png')
        # Scenario: training steps in game. hl() lists the highlighted elements.
        hl = lambda: ev("[...document.querySelectorAll('.tut-hi')].map(n=>n.id||n.dataset.a)")
        print('step1 hi', await hl())
        hb = await pg.locator('#helm').bounding_box()
        cx, cy = hb['x'] + hb['width'] / 2, hb['y'] + hb['height'] / 2
        d = await ev(
            "(()=>{const p=player();for(let i=0;i<8;i+=2){if(Game.isOpen(p.x+DIRS[i][0],p.y+DIRS[i][1]))return i}return 0})()"
        )
        import math

        a = math.radians(d * 45 - 90)
        dx, dy = math.cos(a), math.sin(a)
        for k, s in enumerate([1, -1, 1, -1]):
            await pg.touchscreen.tap(cx + s * dx * 55, cy + s * dy * 55)
            await pg.wait_for_timeout(260)
        print(
            'after moves',
            await ev("[Training.moved,document.getElementById('train').textContent]"),
            await hl(),
        )
        # Scenario: an enemy appears and training moves on to fighting
        await ev(
            """(()=>{const p=player();const c=[];for(let y=p.y-5;y<=p.y+5;y++)for(let x=p.x-5;x<=p.x+5;x++)if(VIS[idx(x,y)]&&Game.isOpen(x,y)&&cheb(x,y,p.x,p.y)>=3)c.push([x,y]);const b=spawnBot('bail1',c[0][0],c[0][1]);b.aware=30;computeFOV();refreshNow();})()"""
        )
        await pg.wait_for_timeout(150)
        print('enemy', await ev("document.getElementById('train').textContent"), await hl())
        await pg.screenshot(path=SP + 'w_t2.png')
        sb = await pg.locator('#seal').bounding_box()
        await pg.touchscreen.tap(sb['x'] + sb['width'] / 2, sb['y'] + sb['height'] / 2)
        await pg.wait_for_timeout(200)
        print('fired', await ev("[G.stats.volleys,document.getElementById('train').textContent]"))
        await ev(
            "G.bots.filter(b=>!b.isP).forEach(b=>killBot(b,null,'KI'));computeFOV();refreshNow()"
        )
        await pg.wait_for_timeout(100)
        mb = await pg.locator('#map').bounding_box()
        await pg.touchscreen.tap(mb['x'] + 40, mb['y'] + mb['height'] / 2)
        await pg.wait_for_timeout(100)
        await ev("closeTilePop();Training.note('look');refreshNow()")
        await pg.wait_for_timeout(60)
        print('next', await ev("document.getElementById('train').textContent"))
        await ev(
            """(()=>{const p=player();G.map.items=G.map.items.filter(i=>!(i.x==p.x&&i.y==p.y));G.map.items.push({x:p.x,y:p.y,part:makePart('slug',{})});refreshNow();})()"""
        )
        await pg.wait_for_timeout(60)
        print('on part', await ev("document.getElementById('train').textContent"))
        await ev("openItem(itemAt(player().x,player().y))")
        await pg.click('[data-a="itStore"]')
        await pg.wait_for_timeout(100)
        print('stored', await ev("document.getElementById('train').textContent"), await hl())
        await pg.screenshot(path=SP + 'w_t3.png')
        await pg.click('#tabs [data-a="tab:rack"]')
        await pg.wait_for_timeout(50)
        await ev("closeSheet()")
        await pg.wait_for_timeout(50)
        await pg.click('#tabs [data-a="tab:bench"]')
        await pg.wait_for_timeout(50)
        await ev("closeSheet()")
        await pg.wait_for_timeout(50)
        print('lift step', await ev("document.getElementById('train').textContent"), await hl())
        # Scenario: a reload resumes training where it was, then finish it at the lift
        await ev("saveNow()")
        await pg.reload()
        await pg.wait_for_timeout(300)
        await pg.click('[data-a="continue"]')
        await pg.wait_for_timeout(200)
        print('resume', await ev("document.getElementById('train').textContent"))
        await ev(
            """(()=>{const p=player();moveBot(p,G.map.ux,G.map.uy);computeFOV();refreshNow();})()"""
        )
        await pg.wait_for_timeout(60)
        print('at lift', await ev("document.getElementById('train').textContent"))
        await pg.touchscreen.tap(cx, cy)
        await pg.wait_for_timeout(100)
        await pg.click('[data-a="goUp"]')
        await pg.wait_for_timeout(100)
        await pg.click('[data-a="ratSlot:arms"]')
        await pg.click('[data-a="ratSlot:torso"]')
        await pg.click('.optlist [data-a^="ratFw"]')
        await pg.click('[data-a="ratDone"]')
        await pg.wait_for_timeout(200)
        print(
            'done',
            await ev(
                "[Training.active,CFG.seen.trainDone,document.getElementById('train').hidden]"
            ),
            await hl(),
        )
        # Scenario: replay from settings, skip, second run has no walkthrough
        await pg.click('#tabs [data-a="tab:menu"]')
        await pg.wait_for_timeout(50)
        await pg.click('[data-a="trainAgain"]')
        await pg.wait_for_timeout(100)
        print('replay', await ev("[Training.active,document.getElementById('train').textContent]"))
        await pg.click('[data-a="trainSkip"]')
        await pg.wait_for_timeout(60)
        print(
            'skip',
            await ev("[Training.active,document.getElementById('train').hidden]"),
            await hl(),
        )
        await pg.click('#tabs [data-a="tab:menu"]')
        await pg.click('[data-a="walkFromGame"]')
        await pg.wait_for_timeout(60)
        await pg.click('[data-a="walkSkip"]')
        await pg.wait_for_timeout(60)
        print('walk from game returns', await ev("[document.getElementById('screen').hidden,!!G]"))
        await ev("saveNow();showTitle()")
        await pg.click('[data-a="howto"]')
        await pg.wait_for_timeout(50)
        print('howto', await pg.locator('.walk').count())
        await pg.click('[data-a="walkSkip"]')
        await pg.wait_for_timeout(50)
        print('back to title', await pg.locator('.title-wrap').count())
        await pg.click('[data-a="newRun"]')
        await pg.click('[data-a="ncGo"]')
        await pg.click('[data-a="storySkip"]')
        await pg.wait_for_timeout(200)
        print(
            'second run direct',
            await ev("[document.getElementById('screen').hidden,Training.active]"),
        )
        print('errors', errs)
        await ctx.close()
        # Scenario: walkthrough and game screen on other screen sizes; look for overflow
        for name, o in [
            ('se', p.devices['iPhone SE']),
            ('land', p.devices['iPhone 13 landscape']),
            ('desk', {'viewport': {'width': 1280, 'height': 800}}),
        ]:
            c = await b.new_context(**o)
            g = await c.new_page()
            g.on('pageerror', lambda e: errs.append(name + str(e)))
            await setup(g)
            await g.click('[data-a="newRun"]')
            await g.click('[data-a="ncGo"]')
            await g.click('[data-a="storySkip"]')
            await g.wait_for_timeout(60)
            await g.click('[data-a="walkNext"]')
            await g.wait_for_timeout(60)
            await g.screenshot(path=SP + f'w_{name}_d.png')
            await g.click('[data-a="walkSkip"]')
            await g.wait_for_timeout(300)
            await g.screenshot(path=SP + f'w_{name}_g.png')
            print(
                name,
                'overflow',
                await g.evaluate("document.documentElement.scrollWidth>innerWidth"),
            )
            await c.close()
        print('errors', errs)
        await b.close()


asyncio.run(main())
