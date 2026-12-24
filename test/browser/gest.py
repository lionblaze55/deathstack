"""Checks touch controls: the dial, map gestures, weapon chips and target cycling.

Scenarios: dial tap, hold, flick and hub tap and hold; tapping a map tile (popup, then walk);
locking a target by tapping it; firing with the seal button; holding the seal to open the
solution sheet; toggling a weapon chip; swiping the seal to cycle targets; left-handed layout.

Prints positions and counts as it goes, then `errors [...]` for page errors. Build first
(python3 build.py), then run from the project root:

    python3 test/browser/gest.py

Screenshots go to test/out/ (90_ to 95_ prefixes).
"""
import asyncio, sys
from common import *
from playwright.async_api import async_playwright

OUT = SP
# Unused leftover; nothing refers to PTR.
PTR = """(type,x,y)=>{const el=document.getElementById(arguments_id);}"""


async def pe(page, sel, typ, x, y):
    """Dispatch a pointer event of type typ at page coordinates (x, y) on the element sel."""
    await page.evaluate(
        """([sel,typ,x,y])=>{document.querySelector(sel).dispatchEvent(new PointerEvent(typ,{bubbles:true,pointerId:7,clientX:x,clientY:y,pointerType:'touch',isPrimary:true}))}""",
        [sel, typ, x, y],
    )


async def main():
    """Start a run on an iPhone 13 and exercise each gesture in turn."""
    async with async_playwright() as p:
        b = await p.chromium.launch()
        errs = []
        ctx = await b.new_context(**p.devices['iPhone 13'])
        page = await ctx.new_page()
        page.on('pageerror', lambda e: errs.append('PAGEERR ' + str(e)))
        await setup(page)
        await page.click('[data-a="newRun"]')
        await page.click('[data-a="ncCh:bailiff"]')
        await page.fill('#seedInput', 'DEMO7')
        await page.click('[data-a="ncGo"]')
        await page.click('[data-a="storySkip"]')
        await page.wait_for_timeout(500)
        await page.click('[data-a="walkSkip"]')
        ev = page.evaluate
        # pos() returns [x, y, turns] for the player
        pos = lambda: ev("[player().x,player().y,G.turns]")
        hb = await page.locator('#helm').bounding_box()
        cx, cy = hb['x'] + hb['width'] / 2, hb['y'] + hb['height'] / 2
        # Find an open direction
        d = await ev(
            "(()=>{const p=player();for(let i=0;i<8;i+=1){let n=0,x=p.x,y=p.y;while(n<6&&Game.isOpen(x+DIRS[i][0],y+DIRS[i][1])){x+=DIRS[i][0];y+=DIRS[i][1];n++}if(n>=3)return i}return 2})()"
        )
        import math

        a = math.radians(d * 45 - 90)
        dx, dy = math.cos(a), math.sin(a)
        r = hb['width'] / 2 * 0.65
        p0 = await pos()
        # Scenario: dial tap = one step
        await pe(page, '#helm', 'pointerdown', cx + dx * r, cy + dy * r)
        await pe(page, '#helm', 'pointerup', cx + dx * r, cy + dy * r)
        await page.wait_for_timeout(50)
        p1 = await pos()
        print('tap', p0, p1)
        # back
        await pe(page, '#helm', 'pointerdown', cx - dx * r, cy - dy * r)
        await pe(page, '#helm', 'pointerup', cx - dx * r, cy - dy * r)
        await page.wait_for_timeout(50)
        p1b = await pos()
        print('tap back', p1b)
        # hold = walks
        await pe(page, '#helm', 'pointerdown', cx + dx * r, cy + dy * r)
        await page.wait_for_timeout(650)
        await pe(page, '#helm', 'pointerup', cx + dx * r, cy + dy * r)
        p2 = await pos()
        print('hold', p2)
        # flick from hub
        await pe(page, '#helm', 'pointerdown', cx, cy)
        await pe(page, '#helm', 'pointermove', cx - dx * r, cy - dy * r)
        await pe(page, '#helm', 'pointerup', cx - dx * r, cy - dy * r)
        await page.wait_for_timeout(900)
        p3 = await pos()
        print('flick', p3)
        # hub tap = wait
        t0 = (await pos())[2]
        await pe(page, '#helm', 'pointerdown', cx, cy)
        await pe(page, '#helm', 'pointerup', cx, cy)
        await page.wait_for_timeout(50)
        print('hub turns', t0, (await pos())[2], await ev("hubInfo().t"))
        # long hub = rest
        await ev("player().heat=50")
        await pe(page, '#helm', 'pointerdown', cx, cy)
        await page.wait_for_timeout(600)
        await pe(page, '#helm', 'pointerup', cx, cy)
        print('rest heat', await ev("player().heat"), await ev("G.turns"))
        # Scenario: map tap on floor shows popup, second tap walks
        mb = await page.locator('#map').bounding_box()
        tgt = await ev(
            """(()=>{const p=player();for(let r=3;r<7;r++)for(const [a,c] of DIRS){const x=p.x+a*r,y=p.y+c*r;if(VIS[idx(x,y)]&&Game.isOpen(x,y)){const [sx,sy]=tileToScreen(x+.5,y+.5);return [x,y,sx,sy]}}return null})()"""
        )
        print('tile', tgt)
        if tgt:
            await page.touchscreen.tap(mb['x'] + tgt[2], mb['y'] + tgt[3])
            await page.wait_for_timeout(120)
            await page.screenshot(path=OUT + '90_tile.png')
            await page.touchscreen.tap(mb['x'] + tgt[2], mb['y'] + tgt[3])
            await page.wait_for_timeout(900)
            print('walked', await pos())
        # Scenario: real fight: place visible enemies, tap one to lock, press seal
        await ev(
            """(()=>{G.map.mach.forEach(k=>{});const p=player();const c=[];for(let y=p.y-5;y<=p.y+5;y++)for(let x=p.x-5;x<=p.x+5;x++)if(VIS[idx(x,y)]&&Game.isOpen(x,y)&&cheb(x,y,p.x,p.y)>=3)c.push([x,y]);c.slice(0,3).forEach((s,i)=>{const b=spawnBot(['bail1','bail2','lien'][i],s[0],s[1]);b.aware=50;});spawnBot('docket',...c[c.length-1]);computeFOV();refreshNow();})()"""
        )
        await page.wait_for_timeout(350)
        await page.screenshot(path=OUT + '91_lock.png')
        tg = await ev(
            "(()=>{const t=targetsInView()[1]||targetsInView()[0];const [x,y]=tileToScreen(t.x+.5,t.y+.5);return [t.id,x,y]})()"
        )
        await page.touchscreen.tap(mb['x'] + tg[1], mb['y'] + tg[2])
        await page.wait_for_timeout(100)
        print('lock', tg[0], await ev("V.lock"))
        sb = await page.locator('#seal').bounding_box()
        await page.touchscreen.tap(sb['x'] + sb['width'] / 2, sb['y'] + sb['height'] / 2)
        await page.wait_for_timeout(90)
        await page.screenshot(path=OUT + '92_fire.png')
        await page.wait_for_timeout(500)
        await page.touchscreen.tap(sb['x'] + sb['width'] / 2, sb['y'] + sb['height'] / 2)
        await page.wait_for_timeout(500)
        await page.screenshot(path=OUT + '93_after.png')
        print('volleys', await ev("G.stats.volleys"), await ev("G.log.slice(-4).map(l=>l.text)"))
        # hold seal -> solution
        await pe(page, '#seal', 'pointerdown', sb['x'] + 50, sb['y'] + 50)
        await page.wait_for_timeout(600)
        await pe(page, '#seal', 'pointerup', sb['x'] + 50, sb['y'] + 50)
        await page.wait_for_timeout(80)
        await page.screenshot(path=OUT + '94_solution.png')
        print('sheet open', await ev("!!SHEET"))
        await ev("closeSheet()")
        # Scenario: weapon chip toggle
        await page.click('.chip >> nth=0')
        print('chip', await ev("player().parts.filter(q=>q.kind==='weapon').map(q=>q.on)"))
        # Scenario: swipe on the seal cycles the target
        l0 = await ev("V.lock")
        await pe(page, '#seal', 'pointerdown', sb['x'] + 20, sb['y'] + 50)
        await pe(page, '#seal', 'pointermove', sb['x'] + 70, sb['y'] + 50)
        await pe(page, '#seal', 'pointerup', sb['x'] + 70, sb['y'] + 50)
        print('cycled', l0, await ev("V.lock"))
        # Scenario: left-handed layout and ledger skin
        await ev("CFG.hand='left';CFG.skin='ledger';applyCfg();resizeCanvas();refreshNow()")
        await page.wait_for_timeout(200)
        await page.screenshot(path=OUT + '95_lefty.png')
        print('errors', errs)
        await b.close()


asyncio.run(main())
