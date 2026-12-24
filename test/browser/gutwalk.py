"""Checks disabling a robot, walking to it and gutting it.

Scenarios: with the disabled robot far away, the gut sheet offers a walk button and the pull
buttons are disabled; a hostile coming into view interrupts the walk; tapping the robot again
resumes the walk.

Prints what it saw, then `errors [...]` for page errors. Build first (python3 build.py), then
run from the project root:

    python3 test/browser/gutwalk.py
"""
import asyncio, sys
from common import *
from playwright.async_api import async_playwright


async def main():
    """Start a run, disable a distant robot and open its gut sheet, then walk to it."""
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(**p.devices['iPhone 13'])
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.set_default_timeout(5000)
        await setup(pg)
        ev = pg.evaluate
        await pg.click('[data-a="newRun"]')
        await pg.click('[data-a="ncGo"]')
        await pg.click('[data-a="storySkip"]')
        await pg.wait_for_timeout(100)
        await pg.click('[data-a="walkSkip"]')
        await pg.wait_for_timeout(200)
        await ev("Training.active=false;Training.hide()")
        # Set up: remove all other robots, disable a distant 'bail2' (window.TG) and open its sheet
        await ev(
            """(()=>{const p=player();G.bots.filter(b=>!b.isP).forEach(b=>{OCC.delete(idx(b.x,b.y))});G.bots=[p];const c=[];for(let y=p.y-7;y<=p.y+7;y++)for(let x=p.x-7;x<=p.x+7;x++)if(VIS[idx(x,y)]&&Game.isOpen(x,y)&&cheb(x,y,p.x,p.y)>=4&&Game.bfsPath(p.x,p.y,x,y,{known:true}))c.push([x,y]);const s=c[0];const t=spawnBot('bail2',s[0],s[1]);G.fireMode='disable';t.core=0;disableBot(t);window.TG=t;computeFOV();refreshNow();openGut(t);})()"""
        )
        await pg.wait_for_timeout(60)
        print(
            'far: walk button',
            await pg.locator('[data-a^="gutWalk"]').count(),
            'pull buttons disabled',
            await ev("[...document.querySelectorAll('[data-a^=gutPull]')].every(b=>b.disabled)"),
        )
        # Scenario: start the walk
        await pg.click('[data-a^="gutWalk"]')
        await pg.wait_for_timeout(90)
        # A hostile walks into view partway
        await ev(
            """(()=>{const p=player();const c=[];for(let y=p.y-6;y<=p.y+6;y++)for(let x=p.x-6;x<=p.x+6;x++)if(VIS[idx(x,y)]&&Game.isOpen(x,y)&&cheb(x,y,p.x,p.y)>=2)c.push([x,y]);const f=spawnBot('bail1',c[c.length-1][0],c[c.length-1][1]);f.stun=50;computeFOV();refreshNow();})()"""
        )
        await pg.wait_for_timeout(500)
        print(
            'interrupted',
            await ev(
                "JSON.stringify({d:cheb(player().x,player().y,TG.x,TG.y),sheet:!!SHEET,toast:document.getElementById('toast').textContent,walking:!!autoTimer})"
            ),
        )
        # Tapping it again resumes
        await ev("openBot(TG)")
        await pg.wait_for_timeout(50)
        if await pg.locator('[data-a^="gutWalk"]').count():
            await pg.click('[data-a^="gutWalk"]')
        await pg.wait_for_timeout(900)
        print(
            'resumed',
            await ev(
                "JSON.stringify({d:cheb(player().x,player().y,TG.x,TG.y),sheet:!!SHEET,pull:document.querySelectorAll('[data-a^=gutPull]:not([disabled])').length})"
            ),
        )
        print('errors', errs)
        await b.close()


asyncio.run(main())
